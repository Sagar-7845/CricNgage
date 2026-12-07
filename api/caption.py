"""Vercel serverless function: short cricket-commentary captions for Catch-up Moments.

POST /api/caption   { "match": "CSK v MI", "moments": [ { "id", "k", "ball", ... } ] }
  -> { "captions": { "<id>": "<at most 12 words>" }, "source": "ai" | "fallback" }
GET  /api/caption            -> { "configured": true | false }            (never shows the key)
GET  /api/caption?probe=1    -> also makes one tiny live Gemini call and says whether it worked,
                                with the model used, the HTTP status and Google's error message
                                (the key is never included)

Model: GEMINI_MODEL if set; otherwise the flash models the key can see that support generateContent
(from the ListModels endpoint, remembered for 6 hours per warm instance), newest first. If one is busy
(503, 429, 5xx) or missing (404) the next is tried inside the same 3.5 second budget, and a busy model
is skipped for 5 minutes.

The Gemini key is read from the GEMINI_API_KEY environment variable on the server only. All
moments of one catch-up arrive in ONE request. The Gemini call times out after 3.5 seconds; on any
problem (no key, timeout, error, a caption that fails the checks) the answer is "fallback" with
no captions, and the browser uses its own prewritten templates. Standard library only.

Nothing personal is sent: the browser sends only match facts (player names from the public
ball-by-ball data, scores, overs). Every field is whitelisted and trimmed here as well.
"""
import json
import os
import re
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlparse

MAX_WORDS = 12
MAX_MOMENTS = 16
MAX_BODY = 16 * 1024
GEMINI_TIMEOUT = 3.5
DEFAULT_MODEL = "gemini-2.5-flash"  # only used if the model list cannot be read
BASE = "https://generativelanguage.googleapis.com/v1beta"
ENDPOINT = BASE + "/models/{model}:generateContent"
LIST_ENDPOINT = BASE + "/models?pageSize=1000"
MODEL_TTL = 6 * 60 * 60
_model_cache = {"models": None, "at": 0.0}

# The only fields a moment may carry. Anything else is dropped.
ALLOWED = ("id", "k", "ball", "inn", "score", "need", "batter", "bowler", "how", "made", "runs", "wickets",
           "over", "towards", "shift", "chance", "final", "outcome", "sub", "points", "feature")
KINDS = {"wicket", "six", "four", "fifty", "hundred", "over", "swing", "review", "room"}

SYSTEM = (
    "You write live cricket commentary captions. For each moment write ONE caption of at most 12 words, "
    "energetic and punchy, like a TV commentator. Use ONLY the facts given for that moment. Never add a "
    "name, number, team, score or event that is not in the facts. No emoji, no hashtags, no quotes. "
    "Reply with a JSON object mapping each moment id to its caption."
)


def clean_text(value, limit=60):
    text = re.sub(r"[^\w\s/.,'’()-]", "", str(value))[:limit].strip()
    return text


def sanitize(payload):
    """Validate and trim a request. Returns (match, moments) or raises ValueError."""
    if not isinstance(payload, dict) or not isinstance(payload.get("moments"), list):
        raise ValueError("moments must be a list")
    moments = []
    for raw in payload["moments"][:MAX_MOMENTS]:
        if not isinstance(raw, dict) or raw.get("k") not in KINDS:
            continue
        m = {}
        for key in ALLOWED:
            if key in raw and raw[key] is not None:
                v = raw[key]
                m[key] = v if isinstance(v, (int, float)) and not isinstance(v, bool) else clean_text(v)
        if m.get("id") and re.fullmatch(r"[A-Za-z0-9-]{1,60}", str(m["id"])):
            moments.append(m)
    if not moments:
        raise ValueError("no usable moments")
    return clean_text(payload.get("match", ""), 40), moments


def tokens(moment):
    """Every word and number that appears in a moment's facts (lower case)."""
    out = set()
    for v in moment.values():
        out.update(re.findall(r"[\w’']+", str(v).lower()))
    return out


def valid_caption(text, moment):
    """At most 12 words, one line, and nothing invented: every number, and every capitalised word
    after the first, must come from the moment's own facts."""
    if not isinstance(text, str):
        return False
    text = text.strip()
    ws = text.split()
    if not ws or len(ws) > MAX_WORDS or "\n" in text:
        return False
    facts = tokens(moment)
    for i, w in enumerate(ws):
        bare = re.sub(r"[^\w’']", "", w)
        if not bare:
            continue
        if bare.isdigit() and bare.lower() not in facts:
            return False
        if i > 0 and bare[0].isupper() and bare.lower() not in facts and bare.lower() not in COMMON:
            return False
    return True


# Capitalised words a caption may use without them being facts (sentence starts after a full stop, cricket words).
COMMON = {"six", "four", "wicket", "out", "fifty", "hundred", "century", "i", "dot", "over", "review", "umpire", "third"}


def prompt_for(match, moments):
    return json.dumps({"match": match, "moments": moments}, separators=(",", ":"))


class GeminiError(Exception):
    """A failed Gemini call, with the HTTP status (None for a network error) and Google's message."""

    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


def redact(text, key):
    text = str(text)
    if len(key or "") >= 8:  # real keys are long; a short test value would mangle ordinary words
        text = text.replace(key, "***")
    return re.sub(r"AIza[0-9A-Za-z_-]{20,}", "***", text)[:400]


def explain(exc, key):
    """Turn any exception from a Gemini request into a GeminiError with a safe message."""
    if isinstance(exc, GeminiError):
        return exc
    if isinstance(exc, urllib.error.HTTPError):
        try:
            message = json.loads(exc.read().decode("utf-8"))["error"]["message"]
        except Exception:
            message = exc.reason or "HTTP error"
        return GeminiError(exc.code, redact(message, key))
    if isinstance(exc, urllib.error.URLError):
        return GeminiError(None, redact(f"network: {exc.reason}", key))
    if isinstance(exc, TimeoutError):
        return GeminiError(None, "timed out")
    return GeminiError(None, redact(f"{type(exc).__name__}: {exc}", key))


# Names that are flash models but not for writing text.
_NOT_TEXT = ("image", "tts", "audio", "live", "embedding", "vision", "native", "robotics", "computer", "imagen", "veo")


def rank_model(name):
    """Sort key for a model name: newer version first, then stable over preview/experimental, then full over lite."""
    m = re.search(r"gemini-(\d+(?:\.\d+)?)-flash", name)
    version = float(m.group(1)) if m else 0.0
    unstable = any(w in name for w in ("preview", "exp", "-0", "latest"))
    return (version, not unstable, "lite" not in name)


def choose_models(models):
    """Every flash model that supports generateContent, best first (newest, then stable, then full)."""
    names = []
    for m in models:
        name = str(m.get("name", "")).split("/")[-1]
        if "flash" not in name or any(w in name for w in _NOT_TEXT) or name in names:
            continue
        if "generateContent" in (m.get("supportedGenerationMethods") or []):
            names.append(name)
    return sorted(names, key=rank_model, reverse=True)


def choose_model(models):
    """The single best flash model, or None."""
    ranked = choose_models(models)
    return ranked[0] if ranked else None


def list_models(key, opener=urllib.request.urlopen, timeout=GEMINI_TIMEOUT):
    req = urllib.request.Request(LIST_ENDPOINT, method="GET", headers={"x-goog-api-key": key})
    try:
        with opener(req, timeout=timeout) as res:
            return json.loads(res.read().decode("utf-8")).get("models", [])
    except Exception as exc:
        raise explain(exc, key)


# Models that answered "busy" are skipped for a few minutes, so a spike in demand on the newest
# model does not slow every request down.
COOLDOWN = 5 * 60
BUSY = (429, 500, 502, 503, 504)
_cooling = {}
_good = {"model": None}  # the model that last answered: tried first next time
PROBE_BUDGET = 8.5  # the probe may take longer than a real request, to show what is slow


def pick_models(key, env, opener=urllib.request.urlopen, now=time.time):
    """-> (models to try in order, source, note). GEMINI_MODEL wins (and is the only one tried);
    otherwise the cached or freshly listed flash models, best first, with busy ones moved to the back."""
    forced = env.get("GEMINI_MODEL", "").strip()
    if forced:
        return [forced], "env", None
    note = None
    if _model_cache["models"] and now() - _model_cache["at"] < MODEL_TTL:
        ranked, source = _model_cache["models"], "auto"
    else:
        try:
            ranked = choose_models(list_models(key, opener))
        except GeminiError as err:
            ranked, note = [], f"model list failed: {err.status} {err.message}"
        if ranked:
            _model_cache.update(models=ranked, at=now())
            source = "auto"
        else:
            note = note or "no flash model with generateContent found"
            ranked, source = [DEFAULT_MODEL], "default"
    ready = [m for m in ranked if _cooling.get(m, 0) <= now()]
    cooling = [m for m in ranked if m not in ready]
    if _good["model"] in ready:
        ready.remove(_good["model"])
        ready.insert(0, _good["model"])
    return ready + cooling, source, note


def pick_model(key, env, opener=urllib.request.urlopen, now=time.time):
    """The first model pick_models would try: (model, source, note)."""
    models, source, note = pick_models(key, env, opener, now)
    return models[0], source, note


def forget_model():
    _model_cache.update(models=None, at=0.0)
    _cooling.clear()
    _good.update(model=None)


def model_version(name):
    m = re.search(r"gemini-(\d+(?:\.\d+)?)", name)
    return float(m.group(1)) if m else 0.0


def thinking_for(model):
    """Captions need no deliberation, and thinking makes the call slow: turn it right down.
    Gemini 2.5 takes a token budget, Gemini 3 and later take a level; older models have neither."""
    v = model_version(model)
    if "pro" in model:
        return None
    if v >= 3:
        return {"thinkingLevel": "minimal"}
    if v >= 2.5:
        return {"thinkingBudget": 0}
    return None


def call_gemini(match, moments, key, model, opener=urllib.request.urlopen, timeout=GEMINI_TIMEOUT, thinking=True):
    config = {"temperature": 0.9, "maxOutputTokens": 1500, "responseMimeType": "application/json"}
    think = thinking_for(model) if thinking else None
    if think:
        config["thinkingConfig"] = think
    body = json.dumps({
        "systemInstruction": {"parts": [{"text": SYSTEM}]},
        "contents": [{"role": "user", "parts": [{"text": prompt_for(match, moments)}]}],
        "generationConfig": config,
    }).encode("utf-8")
    req = urllib.request.Request(
        ENDPOINT.format(model=model), data=body, method="POST",
        headers={"content-type": "application/json", "x-goog-api-key": key},
    )
    try:
        with opener(req, timeout=timeout) as res:
            data = json.loads(res.read().decode("utf-8"))
    except Exception as exc:
        err = explain(exc, key)
        if think and err.status == 400 and "think" in err.message.lower():
            # this model does not accept that thinking setting: ask again without it
            return call_gemini(match, moments, key, model, opener, timeout, thinking=False)
        raise err
    try:
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text)
    except Exception:
        reason = (data.get("promptFeedback") or {}).get("blockReason") if isinstance(data, dict) else None
        raise GeminiError(200, f"no usable answer{f' (blocked: {reason})' if reason else ''}")
    if not isinstance(parsed, dict):
        raise GeminiError(200, "answer was not a JSON object")
    return parsed


def caption_batch(payload, env=None, opener=urllib.request.urlopen, clock=time.monotonic, budget=GEMINI_TIMEOUT, per_try=2.2):
    """The whole job: sanitize, pick models, ask Gemini once, keep only captions that pass the checks.
    If a model is busy (503, 429, 5xx) or gone (404), the next best flash model is tried, all within
    one 3.5 second budget. The result also carries `model`, `status`, `error` and `tried` for the probe;
    the POST handler leaves them out."""
    env = os.environ if env is None else env
    match, moments = sanitize(payload)
    key = env.get("GEMINI_API_KEY", "").strip()
    if not key:
        return {"captions": {}, "source": "fallback", "reason": "not-configured"}
    models, source, note = pick_models(key, env, opener)
    deadline = clock() + budget
    tried = []
    reply = None
    last = None
    model = models[0]
    for i, model in enumerate(models[:3]):
        left = deadline - clock()
        if left < 0.4:
            break
        # leave time for a second try when a first one hangs
        timeout = left if i == len(models[:3]) - 1 else min(left, per_try)
        try:
            reply = call_gemini(match, moments, key, model, opener, timeout)
            tried.append({"model": model, "status": 200})
            _good["model"] = model
            break
        except GeminiError as err:
            last = err
            tried.append({"model": model, "status": err.status, "error": err.message})
            if err.status in BUSY or err.status is None:  # busy, or too slow: rest it for a while
                _cooling[model] = time.time() + COOLDOWN
                if _good["model"] == model:
                    _good["model"] = None
            elif err.status == 404 and source == "auto":
                _model_cache.update(models=None, at=0.0)  # the list changed: look again next time
            elif err.status not in (None, 200):
                break  # a bad key or request will fail the same way on every model
    if reply is None:
        out = {"captions": {}, "source": "fallback", "reason": "HTTPError" if last and last.status else "NetworkError", "model": model, "model_source": source, "tried": tried, "note": note}
        if last:
            out["status"], out["error"] = last.status, last.message
        return out
    by_id = {m["id"]: m for m in moments}
    captions = {i: c.strip() for i, c in reply.items() if i in by_id and valid_caption(c, by_id[i])}
    return {"captions": captions, "source": "ai" if captions else "fallback", "reason": "ok" if captions else "rejected", "model": model, "model_source": source, "tried": tried, "note": note}


class handler(BaseHTTPRequestHandler):  # the name Vercel looks for
    def _send(self, status, body):
        data = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("cache-control", "no-store")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        configured = bool(os.environ.get("GEMINI_API_KEY", "").strip())
        out = {"configured": configured}
        if configured and parse_qs(urlparse(self.path).query).get("probe"):
            sample = {"match": "Test", "moments": [{"id": "probe", "k": "six", "batter": "Samson", "bowler": "Bumrah"}]}
            r = caption_batch(sample, budget=PROBE_BUDGET, per_try=4.0)
            out["live"] = "ok" if r["source"] == "ai" else "failed"
            for k in ("reason", "model", "model_source", "status", "error", "note", "tried"):
                if r.get(k) is not None:
                    out[k] = r[k]
        self._send(200, out)

    def do_POST(self):
        try:
            length = int(self.headers.get("content-length", "0"))
            if length <= 0 or length > MAX_BODY:
                return self._send(413 if length > MAX_BODY else 400, {"error": "bad size"})
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            r = caption_batch(payload)
            self._send(200, {k: r[k] for k in ("captions", "source", "reason")})
        except (ValueError, json.JSONDecodeError):
            self._send(400, {"error": "bad request"})

    def log_message(self, *args):  # no request logging: nothing about the request is kept
        pass
