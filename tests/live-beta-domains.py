# Recheck legacy deployment dep-dcjfqpdbedkc73ffifdg and public domains.
"""Read-only public domain checks; synthetic parameters only, no accounts or writes."""
import urllib.request
import urllib.error
from urllib.parse import urlsplit
from concurrent.futures import ThreadPoolExecutor

CANONICAL = "https://arelvoni.onrender.com"
OLD = "https://homehub-tw.onrender.com"
BRANDS = ("arelvoni.com", "www.arelvoni.com")
ALLOWED = {"arelvoni.onrender.com", *BRANDS}
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def request(url, method="GET"):
    opener = urllib.request.build_opener(NoRedirect)
    req = urllib.request.Request(url, method=method, headers={
        "User-Agent": "ARELVONI-read-only-beta-acceptance/1.0",
        "Cache-Control": "no-cache",
    })
    try:
        with opener.open(req, timeout=90) as res:
            return res.status, res.headers, res.read(2000000)
    except urllib.error.HTTPError as res:
        with res:
            return res.code, res.headers, b""

def old_case(path, expected, method="GET"):
    try:
        status, headers, _ = request(OLD + path, method)
        assert status == 302, f"HTTP {status}"
        assert headers.get("Location") == CANONICAL + expected + "#", "unexpected or unsafe Location"
        assert "no-store" in headers.get("Cache-Control", "").lower()
        assert headers.get("Referrer-Policy", "").lower() == "no-referrer"
        return f"PASS OLD {method} {path.split('?')[0]}: 302, fixed destination, stripped query, fragment reset, no-store"
    except Exception as e:
        return f"FAIL OLD {method} {path.split('?')[0]}: {type(e).__name__}: {e}"

def brand_case(host):
    try:
        url = "https://" + host + "/"
        for _ in range(5):
            status, headers, body = request(url)
            if status == 200:
                assert b"ARELVONI" in body, "brand missing from HTML"
                assert headers.get("Strict-Transport-Security"), "missing HSTS"
                assert headers.get("Content-Security-Policy"), "missing CSP"
                return f"PASS BRAND {host}: HTTPS 200, branded HTML, HSTS/CSP at {urlsplit(url).hostname}"
            assert status in (301, 302, 303, 307, 308), f"HTTP {status}"
            target = urlsplit(headers.get("Location", ""))
            assert target.scheme == "https" and target.hostname in ALLOWED and not target.username and not target.password and not target.query, "redirect outside approved destinations"
            url = target.geturl()
        raise AssertionError("redirect loop or too many hops")
    except Exception as e:
        return f"FAIL BRAND {host}: {type(e).__name__}: {e}"

cases = [
    ("/", "/"),
    ("/buy?code=synthetic-only&next=https%3A%2F%2Fexample.invalid", "/buy"),
    ("/rent", "/rent"),
    ("/login?code=synthetic-only", "/login"),
    ("/auth?code=synthetic-only", "/"),
    ("/reset-password?code=synthetic-only", "/"),
    ("/property/12345678-1234-4234-8234-000000000001", "/property/12345678-1234-4234-8234-000000000001"),
]
results = []
# Warm the legacy service first without concurrent cold starts.
results.append(old_case(*cases[0]))
for case in cases[1:]:
    results.append(old_case(*case))
results.append(old_case("/login?code=synthetic-only", "/login", "HEAD"))
with ThreadPoolExecutor(max_workers=2) as pool:
    results.extend(pool.map(brand_case, BRANDS))
for result in results:
    print(result, flush=True)
assert all(result.startswith("PASS ") for result in results), "One or more domain checks failed; inspect individual results"
