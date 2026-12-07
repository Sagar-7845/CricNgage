"""Tests for api/caption.py. Run:  python -m unittest discover -s tests -v
They never call Gemini: the network is replaced, and the key is faked or absent."""
import io
import json
import os
import sys
import threading
import unittest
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
        r = caption.caption_batch({"match": "A v B", "moments": [SIX, WK]}, env={"GEMINI_API_KEY": "k"}, opener=reply)
        self.assertEqual(r["source"], "ai")
        self.assertIn("six-12", r["captions"])
        self.assertNotIn("wicket-30", r["captions"])  # invented number rejected

    def test_one_request_for_the_whole_batch(self):
        calls = []

        def opener(req, timeout=None):
            calls.append((req.full_url, req.headers.get("X-goog-api-key"), timeout))
            return gemini_reply({"six-12": "Samson goes big!"})(req, timeout)

        caption.caption_batch({"match": "A v B", "moments": [SIX, WK]}, env={"GEMINI_API_KEY": "secret"}, opener=opener)
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][1], "secret")  # sent as a header, never in the URL
        self.assertNotIn("secret", calls[0][0])
        self.assertLessEqual(calls[0][2], 4)

    def test_timeout_and_errors_fall_back(self):
        def slow(req, timeout=None):
            raise TimeoutError("slow")
        r = caption.caption_batch({"match": "A v B", "moments": [SIX]}, env={"GEMINI_API_KEY": "k"}, opener=slow)
        self.assertEqual((r["source"], r["captions"]), ("fallback", {}))
        r = caption.caption_batch({"match": "A v B", "moments": [SIX]}, env={"GEMINI_API_KEY": "k"}, opener=lambda *a, **k: FakeResponse(b"not json"))
        self.assertEqual(r["source"], "fallback")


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
