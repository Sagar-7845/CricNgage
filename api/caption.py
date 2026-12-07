"""Vercel serverless function: short cricket-commentary captions for Catch-up Moments.

POST /api/caption   { "match": "CSK v MI", "moments": [ { "id", "k", "ball", ... } ] }
  -> { "captions": { "<id>": "<at most 12 words>" }, "source": "ai" | "fallback" }
GET  /api/caption            -> { "configured": true | false }            (never shows the key)
GET  /api/caption?probe=1    -> also makes one tiny live Gemini call and says whether it worked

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
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlparse

MAX_WORDS = 12
MAX_MOMENTS = 16
MAX_BODY = 16 * 1024
GEMINI_TIMEOUT = 3.5
DEFAULT_MODEL = "gemini-2.5-flash"
ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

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


def call_gemini(match, moments, key, model, opener=urllib.request.urlopen, timeout=GEMINI_TIMEOUT):
    config = {"temperature": 0.9, "maxOutputTokens": 800, "responseMimeType": "application/json"}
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
    with opener(req, timeout=timeout) as res:
        data = json.loads(res.read().decode("utf-8"))
    text = data["candidates"][0]["content"]["parts"][0]["text"]
    parsed = json.loads(text)
    if not isinstance(parsed, dict):
        raise ValueError("unexpected reply")
    return parsed


def caption_batch(payload, env=None, opener=urllib.request.urlopen):
    """The whole job: sanitize, ask Gemini once, keep only captions that pass the checks."""
    env = os.environ if env is None else env
    match, moments = sanitize(payload)
    key = env.get("GEMINI_API_KEY", "").strip()
    if not key:
        return {"captions": {}, "source": "fallback", "reason": "not-configured"}
    try:
        reply = call_gemini(match, moments, key, env.get("GEMINI_MODEL", DEFAULT_MODEL), opener)
    except Exception as exc:  # timeout, network, bad key, bad JSON: all just mean "use the templates"
        return {"captions": {}, "source": "fallback", "reason": type(exc).__name__}
    by_id = {m["id"]: m for m in moments}
    captions = {i: c.strip() for i, c in reply.items() if i in by_id and valid_caption(c, by_id[i])}
    return {"captions": captions, "source": "ai" if captions else "fallback", "reason": "ok" if captions else "rejected"}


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
            out["reason"] = r.get("reason")
            out["model"] = os.environ.get("GEMINI_MODEL", DEFAULT_MODEL)
        self._send(200, out)

    def do_POST(self):
        try:
            length = int(self.headers.get("content-length", "0"))
            if length <= 0 or length > MAX_BODY:
                return self._send(413 if length > MAX_BODY else 400, {"error": "bad size"})
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            self._send(200, caption_batch(payload))
        except (ValueError, json.JSONDecodeError):
            self._send(400, {"error": "bad request"})

    def log_message(self, *args):  # no request logging: nothing about the request is kept
        pass
