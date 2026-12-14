"""Checks a running local stack from outside, over HTTPS, the way a browser or an attacker would.

    python tools/stack.py up && python tools/stack.py seed && python tools/stack.py smoke

It signs in as the test accounts, so it works only where they exist. It changes nothing but sessions.
"""

import http.cookiejar
import json
import os
import ssl
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
HTTPS = f"https://localhost:{os.environ.get('HTTPS_PORT', '8443')}"
HTTP = f"http://localhost:{os.environ.get('HTTP_PORT', '8080')}"
# Verification stays on: the certificate must be valid for "localhost".
TLS = ssl.create_default_context(cafile=str(ROOT / "deploy" / "certs" / "local.crt"))
ACCOUNTS = json.loads((ROOT / "backend/app/modules/users/test_accounts.json").read_text(encoding="utf-8"))

failures: list[str] = []


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_: Any, **__: Any) -> None:
        return None


class Browser:
    def __init__(self) -> None:
        self.cookies = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPSHandler(context=TLS), urllib.request.HTTPCookieProcessor(self.cookies), NoRedirect
        )

    def ask(self, method: str, url: str, body: Any = None, headers: dict[str, str] | None = None) -> Any:
        sent = {"Origin": HTTPS, "X-Requested-With": "escapism", "Content-Type": "application/json"}
        sent.update(headers or {})
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(url if "://" in url else HTTPS + url, data, sent, method=method)
        try:
            response = self.opener.open(request, timeout=20)
        except urllib.error.HTTPError as error:
            response = error
        raw = response.read()
        kind = response.headers.get("Content-Type", "")
        parsed = json.loads(raw) if raw and kind.startswith("application/json") else raw.decode("utf-8", "replace")
        return response.status, parsed, response.headers


def check(name: str, ok: bool, seen: Any = "") -> None:
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + ("" if ok else f"  -> {seen}"))
    if not ok:
        failures.append(name)


def main() -> None:
    visitor = Browser()

    status, _, headers = visitor.ask("GET", f"{HTTP}/sign-in")
    check("HTTP redirects to HTTPS", status == 301 and headers["Location"] == f"{HTTPS}/sign-in", headers["Location"])
    status, page, headers = visitor.ask("GET", "/")
    check("the site is served over verified TLS", status == 200 and 'id="root"' in page, status)
    for name in ("Content-Security-Policy", "X-Frame-Options", "X-Content-Type-Options", "Referrer-Policy"):
        check(f"header {name} is sent once", len(headers.get_all(name) or []) == 1, headers.get_all(name))
    check("no HSTS on localhost", headers.get("Strict-Transport-Security") is None)
    status, page, _ = visitor.ask("GET", "/account")
    check("an application address opens the application (SPA fallback)", status == 200 and 'id="root"' in page, status)
    status, _, _ = visitor.ask("GET", "/assets/missing.js")
    check("a missing asset is 404, not the page", status == 404, status)
    status, ready, _ = visitor.ask("GET", "/health/ready")
    check("the API reaches PostgreSQL and Redis", ready == {"status": "ok", "database": "ok", "redis": "ok"}, ready)
    status, _, headers = visitor.ask("GET", "/api/v1/me")
    check("a visitor gets 401 from /me", status == 401, status)
    check("API responses are not cached", headers.get("Cache-Control") == "no-store", headers.get("Cache-Control"))
    for path in ("/api/v1/admin/users", "/api/v1/admin/audit", "/api/v1/me/sessions"):
        status, _, _ = visitor.ask("GET", path)
        check(f"a visitor gets 401 from {path}", status == 401, status)
    status, _, _ = visitor.ask("POST", "/api/v1/auth/login", {"email": "a@example.com", "password": "x"},
                               {"Origin": "https://evil.example"})
    check("a change from another origin is refused", status == 403, status)
    status, _, _ = visitor.ask("POST", "/api/v1/auth/login", {"email": "x" * 2_000_000, "password": "x"})
    check("an oversized request is refused", status == 413, status)

    people: dict[str, tuple[Browser, dict[str, Any]]] = {}
    for account in ACCOUNTS:
        browser = Browser()
        status, me, _ = browser.ask(
            "POST", "/api/v1/auth/login", {"email": account["email"], "password": account["password"]}
        )
        ok = status == 200 and sorted(me["roles"]) == sorted(account["roles"])
        check(f"{account['key']} signs in with exactly its roles", ok, (status, me))
        if status == 429:
            raise SystemExit("Too many sign-ins in 15 minutes. Wait, or restart the redis service.")
        if not ok:
            raise SystemExit("Run `python tools/stack.py seed` first.")
        people[account["key"]] = browser, me
    cookies = {c.name: c for c in people["reader"][0].cookies}
    check("session cookies are Secure and HttpOnly",
          all(cookies[n].secure and cookies[n].has_nonstandard_attr("HttpOnly") for n in ("esc_access", "esc_refresh")))

    may_view = {"moderator", "administrator", "super_administrator"}
    may_audit = {"administrator", "super_administrator"}
    reader_id = people["reader"][1]["id"]
    for key, (browser, me) in people.items():
        status, _, _ = browser.ask("GET", "/api/v1/admin/users")
        check(f"{key}: list of users is {'allowed' if key in may_view else 'refused'}",
              status == (200 if key in may_view else 403), status)
        status, _, _ = browser.ask("GET", "/api/v1/admin/audit")
        check(f"{key}: audit log is {'allowed' if key in may_audit else 'refused'}",
              status == (200 if key in may_audit else 403), status)
        if key not in may_audit:
            status, _, _ = browser.ask("PUT", f"/api/v1/admin/users/{reader_id}/roles", {"roles": ["editor"]})
            check(f"{key}: cannot change roles", status == 403, status)
            status, _, _ = browser.ask("PUT", f"/api/v1/admin/users/{reader_id}/suspension", {"reason": "перевірка"})
            check(f"{key}: cannot suspend", status == 403, status)

    reader, author = people["reader"][0], people["author"][0]
    status, _, _ = reader.ask("PATCH", "/api/v1/me", {"roles": ["administrator"]})
    check("a role cannot be added through the profile", status == 422, status)
    admin = people["administrator"][0]
    status, _, _ = admin.ask("PUT", f"/api/v1/admin/users/{reader_id}/roles", {"roles": ["administrator"]})
    check("an administrator cannot appoint administrators", status == 403, status)
    status, _, _ = admin.ask(
        "PUT", f"/api/v1/admin/users/{people['super_administrator'][1]['id']}/suspension", {"reason": "перевірка"}
    )
    check("an administrator cannot touch a higher rank", status == 403, status)

    # Another person's session (IDOR): the request is accepted and does nothing to them.
    _, sessions, _ = author.ask("GET", "/api/v1/me/sessions")
    theirs = next(item["id"] for item in sessions if item["current"])
    reader.ask("DELETE", f"/api/v1/me/sessions/{theirs}")
    status, _, _ = author.ask("GET", "/api/v1/me")
    check("one person cannot end another's session", status == 200, status)

    status, after, _ = people["super_administrator"][0].ask("GET", f"/api/v1/admin/users/{reader_id}")
    check("after all refused attempts the reader is unchanged in the database",
          (after["roles"], after["status"]) == (["reader"], "active"), after)

    for browser, _ in people.values():
        browser.ask("POST", "/api/v1/auth/logout")
    status, _, _ = reader.ask("GET", "/api/v1/me")
    check("signing out ends the session", status == 401, status)

    print(f"\n{len(failures)} failed")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
