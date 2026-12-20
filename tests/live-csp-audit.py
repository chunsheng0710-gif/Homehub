# Post-Live read-only acceptance for deployment dep-dcjgbus0916s73ann6jg (feb34e98).
import re
import time
import urllib.request
import urllib.error
from html.parser import HTMLParser

BASE = "https://arelvoni.onrender.com"
class Document(HTMLParser):
    def __init__(self):
        super().__init__()
        self.nonces = []
        self.meta = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "script" and a.get("type", "").lower() in ("", "module", "text/javascript", "application/javascript", "importmap"):
            self.nonces.append(a.get("nonce"))
        if tag == "meta" and a.get("property") == "csp-nonce":
            self.meta.append(a.get("content"))

seen = set()
failures = []
for path in ("/", "/login", "/buy", "/rent", "/", "/login"):
    started = time.monotonic()
    try:
        with urllib.request.urlopen(urllib.request.Request(BASE + path, headers={"User-Agent": "ARELVONI-read-only-release-verification/1.0", "Cache-Control": "no-cache"}), timeout=90) as r:
            assert r.status == 200, f"HTTP {r.status}"
            assert r.url.startswith(BASE + "/"), "Unexpected redirect"
            h = r.headers
            csp = ", ".join(h.get_all("Content-Security-Policy", []))
            found = re.findall(r"'nonce-([A-Za-z0-9+/]{32})'", csp)
            assert found and len(set(found)) == 1, "missing or inconsistent nonce"
            nonce = found[0]
            assert nonce not in seen, "reused response nonce"
            seen.add(nonce)
            policies = [p.strip() for p in csp.split(",")]
            scripts = [d.strip().split() for p in policies for d in p.split(";") if d.strip().startswith("script-src ")]
            assert scripts and all("'unsafe-eval'" not in d and "'unsafe-inline'" not in d for d in scripts)
            assert any("'strict-dynamic'" in d and "'nonce-" + nonce + "'" in d for d in scripts)
            for directive in ("base-uri 'self'", "object-src 'none'", "frame-ancestors 'none'", "form-action 'self'", "script-src-attr 'none'"):
                assert directive in csp, "missing " + directive
            assert h.get("X-Content-Type-Options", "").lower() == "nosniff"
            assert h.get("X-Frame-Options", "").upper() == "DENY"
            assert h.get("Referrer-Policy", "").lower() == "no-referrer"
            assert "max-age=31536000" in h.get("Strict-Transport-Security", "")
            assert all(x in h.get("Permissions-Policy", "") for x in ("camera=()", "microphone=()", "geolocation=()"))
            assert all(x in h.get("Cache-Control", "").lower() for x in ("private", "no-store"))
            html = r.read().decode("utf-8")
            assert "公開測試準備中" in html, "new Beta footer missing"
            assert "照片上傳尚未開放" in html, "photo lock notice missing"
            assert "物件詢問需登入並同意提供內容" in html, "updated inquiry notice missing"
            assert "所有物件皆為虛構" not in html, "obsolete sample disclaimer present"
            print(f"PASS BETA {path}: new footer, photo lock and inquiry notices", flush=True)
            doc = Document()
            doc.feed(html)
            assert doc.nonces and all(x == nonce for x in doc.nonces), "SSR script nonce mismatch"
            assert doc.meta == [nonce], "missing or mismatched client nonce"
            print(f"PASS {path}: HTTP 200, TLS, CSP, unique nonce, SSR script match, HSTS, framing, referrer, permissions, private no-store; {time.monotonic()-started:.2f}s", flush=True)
    except urllib.error.HTTPError as e:
        failures.append(f"{path}: HTTP {e.code}")
        print(f"FAIL {path}: HTTP {e.code}", flush=True)
    except Exception as e:
        failures.append(f"{path}: {type(e).__name__}: {e}")
        print(f"FAIL {path}: {type(e).__name__}: {e}", flush=True)
    time.sleep(2)
assert not failures, f"{len(failures)} failed requests"
print("PASS 6/6 live HTTPS requests; no HTTP 502 in this sample; no production writes")
