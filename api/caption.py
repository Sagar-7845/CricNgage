"""Vercel serverless function: short cricket-commentary captions for Catch-up Moments.

POST /api/caption   { "match": "CSK v MI", "moments": [ { "id", "k", "ball", ... } ] }
  -> { "captions": { "<id>": "<at most 12 words>" }, "source": "ai" | "fallback" }
GET  /api/caption            -> { "configured": true | false }            (never shows the key)
GET  /api/caption?probe=1    -> also makes one tiny live Gemini call and says whether it worked,
                                with the model used, the HTTP status and Google's error message
                                (the key is never included)

Model: GEMINI_MODEL if set; otherwise the newest "flash" model that the key can see and that
supports generateContent (from the ListModels endpoint, remembered for 6 hours per warm instance).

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
_model_cache = {"model": None, "at": 0.0}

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
    if key:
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


def choose_model(models):
    """The newest flash model that supports generateContent, from a ListModels reply. None if there is none."""
    best = None
    for m in models:
        name = str(m.get("name", "")).split("/")[-1]
        if "flash" not in name or any(w in name for w in _NOT_TEXT):
            continue
        if "generateContent" not in (m.get("supportedGenerationMethods") or []):
            continue
        if best is None or rank_model(name) > rank_model(best):
            best = name
    return best


def list_models(key, opener=urllib.request.urlopen, timeout=GEMINI_TIMEOUT):
    req = urllib.request.Request(LIST_ENDPOINT, method="GET", headers={"x-goog-api-key": key})
    try:
        with opener(req, timeout=timeout) as res:
            return json.loads(res.read().decode("utf-8")).get("models", [])
    except Exception as exc:
        raise explain(exc, key)


def pick_model(key, env, opener=urllib.request.urlopen, now=time.time):
    """-> (model, source, note). GEMINI_MODEL wins; else the cached or freshly listed newest flash model."""
    forced = env.get("GEMINI_MODEL", "").strip()
    if forced:
        return forced, "env", None
    if _model_cache["model"] and now() - _model_cache["at"] < MODEL_TTL:
        return _model_cache["model"], "auto", None
    try:
        chosen = choose_model(list_models(key, opener))
    except GeminiError as err:
        return DEFAULT_MODEL, "default", f"model list failed: {err.status} {err.message}"
    if not chosen:
        return DEFAULT_MODEL, "default", "no flash model with generateContent found"
    _model_cache.update(model=chosen, at=now())
    return chosen, "auto", None


def forget_model():
    _model_cache.update(model=None, at=0.0)


def call_gemini(match, moments, key, model, opener=urllib.request.urlopen, timeout=GEMINI_TIMEOUT):
    config = {"temperature": 0.9, "maxOutputTokens": 1500, "responseMimeType": "application/json"}
    if model.startswith("gemini-2.5"):
        config["thinkingConfig"] = {"thinkingBudget": 0}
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
        raise explain(exc, key)
    try:
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text)
    except Exception:
        reason = (data.get("promptFeedback") or {}).get("blockReason") if isinstance(data, dict) else None
        raise GeminiError(200, f"no usable answer{f' (blocked: {reason})' if reason else ''}")
    if not isinstance(parsed, dict):
        raise GeminiError(200, "answer was not a JSON object")
    return parsed


def caption_batch(payload, env=None, opener=urllib.request.urlopen):
    """The whole job: sanitize, pick a model, ask Gemini once, keep only captions that pass the checks.
    The result also carries `model`, `status` and `error` for the probe; the POST handler leaves them out."""
    env = os.environ if env is None else env
    match, moments = sanitize(payload)
    key = env.get("GEMINI_API_KEY", "").strip()
    if not key:
        return {"captions": {}, "source": "fallback", "reason": "not-configured"}
    model, model_source, note = pick_model(key, env, opener)
    try:
        reply = call_gemini(match, moments, key, model, opener)
    except GeminiError as err:
        if err.status == 404 and model_source == "auto":
            forget_model()  # the remembered model is gone: choose again next time
        return {"captions": {}, "source": "fallback", "reason": "HTTPError" if err.status else "NetworkError", "model": model, "model_source": model_source, "status": err.status, "error": err.message, "note": note}
    by_id = {m["id"]: m for m in moments}
    captions = {i: c.strip() for i, c in reply.items() if i in by_id and valid_caption(c, by_id[i])}
    return {"captions": captions, "source": "ai" if captions else "fallback", "reason": "ok" if captions else "rejected", "model": model, "model_source": model_source, "note": note}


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
            r = caption_batch(sample)
            out["live"] = "ok" if r["source"] == "ai" else "failed"
            for k in ("reason", "model", "model_source", "status", "error", "note"):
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
