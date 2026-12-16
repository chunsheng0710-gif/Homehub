import base64
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest

GUARD = Path(__file__).resolve().parents[1] / "scripts/check-public-keys.py"
PUBLIC = "sb_publishable_fixture_only"

def jwt(role):
    payload = base64.urlsafe_b64encode(json.dumps({"role": role}).encode()).decode().rstrip("=")
    return "fixture." + payload + ".fixture"

class PublicKeyGuardTest(unittest.TestCase):
    def check(self, browser, server, allowed):
        env = dict(os.environ, VITE_SUPABASE_PUBLISHABLE_KEY=browser,
                   SUPABASE_PUBLISHABLE_KEY=server)
        result = subprocess.run([sys.executable, str(GUARD)], env=env,
                                capture_output=True, text=True)
        self.assertEqual(result.returncode == 0, allowed)
        if not allowed:
            self.assertIn("Unsafe or missing public Supabase key", result.stderr)
            for key in (browser, server):
                if key:
                    self.assertNotIn(key, result.stderr)

    def test_public(self):
        self.check(PUBLIC, PUBLIC, True)
        self.check(jwt("anon"), PUBLIC, True)

    def test_reject(self):
        for bad in ("", "sb_publishable_", "sb_secret_fixture", jwt("service_role"),
                    jwt("authenticated"), "malformed", "a.b.c"):
            with self.subTest(bad=bad):
                self.check(bad, PUBLIC, False)
                self.check(PUBLIC, bad, False)

if __name__ == "__main__":
    unittest.main()
