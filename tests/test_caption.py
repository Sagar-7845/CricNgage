"""Tests for api/caption.py. Run:  python -m unittest discover -s tests -v
They never call Gemini: the network is replaced, and the key is faked or absent."""
import io
import json
import os
import sys
import threading
import unittest
import urllib.error
import urllib.request
from http.server import HTTPServer

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "api"))
import caption  # noqa: E402

SIX = {"id": "six-12", "k": "six", "ball": "2.3", "inn": 1, "batter": "Samson", "bowler": "Bumrah", "score": "40/1 after 2.3 overs"}
WK = {"id": "wicket-30", "k": "wicket", "ball": "5.1", "inn": 1, "batter": "Gaikwad", "bowler": "Hosein", "how": "caught", "made": 22}


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def gemini_reply(mapping):
    body = {"candidates": [{"content": {"parts": [{"text": json.dumps(mapping)}]}}]}
    return lambda req, timeout=None: FakeResponse(json.dumps(body).encode())


class Sanitize(unittest.TestCase):
    def test_keeps_only_allowed_fields_and_kinds(self):
        match, ms = caption.sanitize({"match": "CSK v MI", "moments": [dict(SIX, nickname="Sagar", email="a@b.c"), {"id": "x", "k": "bogus"}]})
        self.assertEqual(len(ms), 1)
        self.assertNotIn("nickname", ms[0])
        self.assertNotIn("email", ms[0])
        self.assertEqual(match, "CSK v MI")

    def test_rejects_garbage(self):
        for bad in (None, {}, {"moments": "x"}, {"moments": []}, {"moments": [{"k": "six"}]}):
            with self.assertRaises(ValueError):
                caption.sanitize(bad)


class Validation(unittest.TestCase):
    def test_word_limit(self):
        self.assertTrue(caption.valid_caption("Samson launches Bumrah into the stands!", SIX))
        self.assertFalse(caption.valid_caption("one two three four five six seven eight nine ten eleven twelve thirteen", SIX))

    def test_no_invented_numbers_or_names(self):
        self.assertFalse(caption.valid_caption("Samson smashes a 112 metre six!", SIX))
        self.assertFalse(caption.valid_caption("Samson hits Malinga for six!", SIX))
        self.assertTrue(caption.valid_caption("Samson hits it, 40 for 1 now!", SIX))


class Batch(unittest.TestCase):
    def test_no_key_falls_back_without_calling_out(self):
        def boom(*a, **k):
            raise AssertionError("must not call the network without a key")
        r = caption.caption_batch({"match": "A v B", "moments": [SIX]}, env={}, opener=boom)
        self.assertEqual(r["source"], "fallback")
        self.assertEqual(r["captions"], {})

    def test_good_reply_is_used_and_bad_ones_dropped(self):
        reply = gemini_reply({"six-12": "Samson sends Bumrah into the stands!", "wicket-30": "Gaikwad out for 99 runs!"})
        r = caption.caption_batch({"match": "A v B", "moments": [SIX, WK]}, env={"GEMINI_API_KEY": "k", "GEMINI_MODEL": "m"}, opener=reply)
        self.assertEqual(r["source"], "ai")
        self.assertIn("six-12", r["captions"])
        self.assertNotIn("wicket-30", r["captions"])  # invented number rejected

    def test_one_request_for_the_whole_batch(self):
        calls = []

        def opener(req, timeout=None):
            calls.append((req.full_url, req.headers.get("X-goog-api-key"), timeout))
            return gemini_reply({"six-12": "Samson goes big!"})(req, timeout)

        caption.caption_batch({"match": "A v B", "moments": [SIX, WK]}, env={"GEMINI_API_KEY": "secret", "GEMINI_MODEL": "m"}, opener=opener)
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][1], "secret")  # sent as a header, never in the URL
        self.assertNotIn("secret", calls[0][0])
        self.assertLessEqual(calls[0][2], 4)

    def test_timeout_and_errors_fall_back(self):
        def slow(req, timeout=None):
            raise TimeoutError("slow")
        r = caption.caption_batch({"match": "A v B", "moments": [SIX]}, env={"GEMINI_API_KEY": "k", "GEMINI_MODEL": "m"}, opener=slow)
        self.assertEqual((r["source"], r["captions"]), ("fallback", {}))
        r = caption.caption_batch({"match": "A v B", "moments": [SIX]}, env={"GEMINI_API_KEY": "k", "GEMINI_MODEL": "m"}, opener=lambda *a, **k: FakeResponse(b"not json"))
        self.assertEqual(r["source"], "fallback")


def models_reply(names, methods=("generateContent",)):
    body = {"models": [{"name": f"models/{n}", "supportedGenerationMethods": list(methods)} for n in names]}
    return json.dumps(body).encode()


def http_error(code, message):
    return urllib.error.HTTPError("https://x", code, "err", {}, io.BytesIO(json.dumps({"error": {"code": code, "message": message}}).encode()))


class ModelChoice(unittest.TestCase):
    def setUp(self):
        caption.forget_model()

    def test_picks_newest_flash_that_can_generate(self):
        models = [
            {"name": "models/gemini-2.0-flash", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-2.5-flash", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-3-flash", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-3-flash-preview", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-9-flash-embed", "supportedGenerationMethods": ["embedContent"]},
            {"name": "models/gemini-2.5-flash-image", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-2.5-pro", "supportedGenerationMethods": ["generateContent"]},
        ]
        self.assertEqual(caption.choose_model(models), "gemini-3-flash")  # newest, stable over preview, not image/embedding/pro

    def test_prefers_full_over_lite_and_stable_over_preview_at_the_same_version(self):
        names = ["gemini-2.5-flash-lite", "gemini-2.5-flash-preview-05-20", "gemini-2.5-flash"]
        self.assertEqual(caption.choose_model([{"name": f"models/{n}", "supportedGenerationMethods": ["generateContent"]} for n in names]), "gemini-2.5-flash")
        self.assertIsNone(caption.choose_model([{"name": "models/gemini-2.5-pro", "supportedGenerationMethods": ["generateContent"]}]))

    def test_lists_once_then_remembers(self):
        urls = []

        def opener(req, timeout=None):
            urls.append(req.full_url)
            return FakeResponse(models_reply(["gemini-2.5-flash", "gemini-3-flash"]))

        now = [1000.0]
        self.assertEqual(caption.pick_model("k", {}, opener, lambda: now[0])[:2], ("gemini-3-flash", "auto"))
        self.assertEqual(caption.pick_models("k", {}, opener, lambda: now[0])[0], ["gemini-3-flash", "gemini-2.5-flash"])
        self.assertEqual(caption.pick_model("k", {}, opener, lambda: now[0] + 60)[:2], ("gemini-3-flash", "auto"))
        self.assertEqual(len(urls), 1)
        self.assertTrue(urls[0].endswith("/models?pageSize=1000"))
        caption.pick_model("k", {}, opener, lambda: now[0] + caption.MODEL_TTL + 1)  # expired: asks again
        self.assertEqual(len(urls), 2)

    def test_gemini_model_overrides_without_listing(self):
        def boom(*a, **k):
            raise AssertionError("must not list models when GEMINI_MODEL is set")
        self.assertEqual(caption.pick_model("k", {"GEMINI_MODEL": "gemini-x"}, boom), ("gemini-x", "env", None))

    def test_falls_back_to_the_default_when_the_list_fails(self):
        def denied(req, timeout=None):
            raise http_error(403, "API key not valid")
        model, source, note = caption.pick_model("k", {}, denied)
        self.assertEqual((model, source), (caption.DEFAULT_MODEL, "default"))
        self.assertIn("403", note)

    def test_a_missing_chosen_model_is_forgotten(self):
        calls = []

        def opener(req, timeout=None):
            calls.append(req.full_url)
            if "generateContent" in req.full_url:
                raise http_error(404, "models/gemini-3-flash is not found")
            return FakeResponse(models_reply(["gemini-3-flash"]))

        r = caption.caption_batch({"match": "A v B", "moments": [SIX]}, env={"GEMINI_API_KEY": "k"}, opener=opener)
        self.assertEqual(r["status"], 404)
        self.assertIsNone(caption._model_cache["models"])


class BusyModels(unittest.TestCase):
    def setUp(self):
        caption.forget_model()

    def opener(self, busy):
        calls = []

        def opener(req, timeout=None):
            calls.append(req.full_url)
            if req.full_url.endswith("pageSize=1000"):
                return FakeResponse(models_reply(["gemini-3.8-flash", "gemini-3-flash", "gemini-2.5-flash"]))
            if any(f"/{m}:" in req.full_url for m in busy):
                raise http_error(503, "This model is currently experiencing high demand.")
            return gemini_reply({"six-12": "Samson sends Bumrah into the stands!"})(req, timeout)

        return opener, calls

    def test_a_busy_newest_model_falls_back_to_the_next_one(self):
        opener, calls = self.opener(["gemini-3.8-flash"])
        r = caption.caption_batch({"match": "A v B", "moments": [SIX]}, env={"GEMINI_API_KEY": "k"}, opener=opener)
        self.assertEqual(r["source"], "ai")
        self.assertEqual(r["model"], "gemini-3-flash")
        self.assertEqual([t["status"] for t in r["tried"]], [503, 200])

    def test_a_busy_model_is_skipped_on_the_next_request(self):
        opener, calls = self.opener(["gemini-3.8-flash"])
        caption.caption_batch({"match": "A v B", "moments": [SIX]}, env={"GEMINI_API_KEY": "k"}, opener=opener)
        n = len(calls)
        r = caption.caption_batch({"match": "A v B", "moments": [SIX]}, env={"GEMINI_API_KEY": "k"}, opener=opener)
        self.assertEqual(len(calls) - n, 1)  # straight to the model that worked: no list, no busy retry
        self.assertEqual(r["model"], "gemini-3-flash")

    def test_all_busy_gives_up_with_the_last_status(self):
        opener, _ = self.opener(["gemini-3.8-flash", "gemini-3-flash", "gemini-2.5-flash"])
        r = caption.caption_batch({"match": "A v B", "moments": [SIX]}, env={"GEMINI_API_KEY": "k"}, opener=opener)
        self.assertEqual((r["source"], r["status"]), ("fallback", 503))
        self.assertEqual(len(r["tried"]), 3)

    def test_a_bad_key_does_not_try_other_models(self):
        def opener(req, timeout=None):
            if req.full_url.endswith("pageSize=1000"):
                return FakeResponse(models_reply(["gemini-3-flash", "gemini-2.5-flash"]))
            raise http_error(403, "API key not valid")
        r = caption.caption_batch({"match": "A v B", "moments": [SIX]}, env={"GEMINI_API_KEY": "k"}, opener=opener)
        self.assertEqual(len(r["tried"]), 1)
        self.assertEqual(r["status"], 403)

    def test_a_forced_model_is_the_only_one_tried(self):
        opener, calls = self.opener(["gemini-x"])
        r = caption.caption_batch({"match": "A v B", "moments": [SIX]}, env={"GEMINI_API_KEY": "k", "GEMINI_MODEL": "gemini-x"}, opener=opener)
        self.assertEqual(len(r["tried"]), 1)
        self.assertEqual(r["status"], 503)


class Slow(unittest.TestCase):
    def setUp(self):
        caption.forget_model()

    def test_thinking_is_turned_down_per_model_family(self):
        self.assertEqual(caption.thinking_for("gemini-2.5-flash"), {"thinkingBudget": 0})
        self.assertEqual(caption.thinking_for("gemini-3-flash"), {"thinkingLevel": "minimal"})
        self.assertEqual(caption.thinking_for("gemini-3.8-flash"), {"thinkingLevel": "minimal"})
        self.assertIsNone(caption.thinking_for("gemini-2.0-flash"))
        self.assertIsNone(caption.thinking_for("gemini-3-pro"))

    def test_the_request_asks_for_minimal_thinking(self):
        seen = []

        def opener(req, timeout=None):
            seen.append(json.loads(req.data)["generationConfig"].get("thinkingConfig"))
            return gemini_reply({"six-12": "Samson goes big!"})(req, timeout)

        caption.call_gemini("A v B", [SIX], "k", "gemini-3-flash", opener)
        self.assertEqual(seen, [{"thinkingLevel": "minimal"}])

    def test_a_model_that_rejects_the_thinking_setting_is_asked_again_without_it(self):
        seen = []

        def opener(req, timeout=None):
            cfg = json.loads(req.data)["generationConfig"]
            seen.append("thinkingConfig" in cfg)
            if "thinkingConfig" in cfg:
                raise http_error(400, "Thinking level is not supported for this model")
            return gemini_reply({"six-12": "Samson goes big!"})(req, timeout)

        r = caption.call_gemini("A v B", [SIX], "k", "gemini-3-flash", opener)
        self.assertEqual(seen, [True, False])
        self.assertIn("six-12", r)

    def test_a_slow_model_is_skipped_next_time_and_a_good_one_is_tried_first(self):
        def opener(req, timeout=None):
            if req.full_url.endswith("pageSize=1000"):
                return FakeResponse(models_reply(["gemini-3.8-flash", "gemini-3.7-flash", "gemini-2.5-flash"]))
            if "gemini-3.8" in req.full_url or "gemini-3.7" in req.full_url:
                raise TimeoutError("slow")
            return gemini_reply({"six-12": "Samson goes big!"})(req, timeout)

        r = caption.caption_batch({"match": "A v B", "moments": [SIX]}, env={"GEMINI_API_KEY": "k"}, opener=opener)
        self.assertEqual((r["source"], r["model"]), ("ai", "gemini-2.5-flash"))
        self.assertEqual([t["status"] for t in r["tried"]], [None, None, 200])
        again = caption.caption_batch({"match": "A v B", "moments": [SIX]}, env={"GEMINI_API_KEY": "k"}, opener=opener)
        self.assertEqual([t["model"] for t in again["tried"]], ["gemini-2.5-flash"])

    def test_the_probe_gets_a_longer_budget_than_a_real_request(self):
        self.assertGreater(caption.PROBE_BUDGET, caption.GEMINI_TIMEOUT)
        self.assertLess(caption.PROBE_BUDGET, 10)  # inside Vercel's default 10 second limit


class ProbeDetail(unittest.TestCase):
    def setUp(self):
        caption.forget_model()

    def test_reports_status_and_googles_message_but_never_the_key(self):
        def opener(req, timeout=None):
            if "generateContent" in req.full_url:
                raise http_error(400, "API key AIzaSyFAKEFAKEFAKEFAKEFAKEFAKE1234 is not valid. secret1234 rejected")
            return FakeResponse(models_reply(["gemini-2.5-flash"]))

        r = caption.caption_batch({"match": "T", "moments": [SIX]}, env={"GEMINI_API_KEY": "secret1234"}, opener=opener)
        self.assertEqual(r["source"], "fallback")
        self.assertEqual(r["status"], 400)
        self.assertEqual(r["model"], "gemini-2.5-flash")
        self.assertIn("not valid", r["error"])
        self.assertNotIn("secret1234", json.dumps(r))
        self.assertNotIn("AIza", json.dumps(r))

    def test_network_error_has_no_status(self):
        def down(req, timeout=None):
            raise urllib.error.URLError("dns failure")
        r = caption.caption_batch({"match": "T", "moments": [SIX]}, env={"GEMINI_API_KEY": "k", "GEMINI_MODEL": "m"}, opener=down)
        self.assertIsNone(r["status"])
        self.assertIn("dns failure", r["error"])


class LocalServer(unittest.TestCase):
    """The real handler over HTTP on this machine, with no key set: the fallback path end to end."""

    def setUp(self):
        self._saved = os.environ.pop("GEMINI_API_KEY", None)
        self.server = HTTPServer(("127.0.0.1", 0), caption.handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_port}/api/caption"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        if self._saved is not None:
            os.environ["GEMINI_API_KEY"] = self._saved

    def post(self, body):
        req = urllib.request.Request(self.url, data=json.dumps(body).encode(), headers={"content-type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def test_post_without_key_returns_fallback(self):
        status, body = self.post({"match": "A v B", "moments": [SIX, WK]})
        self.assertEqual(status, 200)
        self.assertEqual(body["source"], "fallback")
        self.assertEqual(body["captions"], {})

    def test_bad_request_is_400(self):
        self.assertEqual(self.post({"nope": 1})[0], 400)

    def test_get_reports_not_configured_and_never_the_key(self):
        with urllib.request.urlopen(self.url, timeout=5) as r:
            body = json.loads(r.read())
        self.assertEqual(body, {"configured": False})


if __name__ == "__main__":
    unittest.main()
