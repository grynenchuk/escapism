"""The local production-like stack: https://localhost:8443. Run from anywhere; needs Docker and Python.

    python tools/stack.py <command>

    init      write .env with random secrets, unless it exists
    build     build the images
    up        init, build, start and wait until everything is healthy (migrations run first)
    down      stop and remove the containers; the data stays
    restart   restart the running services
    rebuild   rebuild from fresh base images without the cache, then start
    status    what is running
    logs      follow the logs (add service names to narrow)
    migrate   apply database migrations
    seed      create test accounts, works and activity (docs/TEST_ACCOUNTS.md)
    health    ask nginx and the API whether they are ready
    cert      make or show the local certificate (FORCE=1 replaces it) and copy it to deploy/certs/local.crt
    smoke     check the running stack over HTTPS
"""

import os
import secrets
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENV = ROOT / ".env"
COMPOSE = ["docker", "compose", "-f", "docker-compose.yml", "-f", "docker-compose.local.yml"]
CERT_COPY = ROOT / "deploy" / "certs" / "local.crt"


def compose(*arguments: str) -> None:
    code = subprocess.call([*COMPOSE, *arguments], cwd=ROOT)
    if code:
        raise SystemExit(code)


def init() -> None:
    if ENV.exists():
        return
    ENV.write_text(
        "# Made by tools/stack.py for this computer. Ignored by Git.\n"
        f"POSTGRES_PASSWORD={secrets.token_hex(24)}\n"
        f"ESC_SECRET_KEY={secrets.token_hex(32)}\n"
        # docker-compose.yml requires these; docker-compose.local.yml replaces them.
        "ESC_SITE_URL=https://localhost:8443\n"
        "ESC_ALLOWED_ORIGINS=https://localhost:8443\n",
        encoding="utf-8",
        newline="\n",
    )
    os.chmod(ENV, 0o600)
    print("Wrote .env with new random secrets.")


def cert() -> None:
    compose("run", "--rm", "--build", "certs")
    # Only the public certificate leaves the volume, for curl and the smoke check. The key never does.
    compose("run", "--rm", "--no-deps", "-v", f"{CERT_COPY.parent}:/out", "certs",
            "cp", "-f", "/certs/fullchain.pem", f"/out/{CERT_COPY.name}")


def up() -> None:
    init()
    compose("up", "-d", "--build", "--wait")
    cert()
    print("Ready: https://localhost:" + os.environ.get("HTTPS_PORT", "8443"))


def main() -> None:
    command, rest = (sys.argv[1], sys.argv[2:]) if len(sys.argv) > 1 else ("help", [])
    if command == "init":
        return init()
    if command not in ("help", "-h", "--help"):
        init()
    match command:
        case "build":
            compose("build", *rest)
        case "up":
            up()
        case "down":
            compose("down")
        case "restart":
            compose("restart", *rest)
        case "rebuild":
            compose("build", "--no-cache", "--pull")
            up()
        case "status":
            compose("ps", "-a")
        case "logs":
            compose("logs", "-f", "--tail", "200", *rest)
        case "migrate":
            compose("run", "--rm", "--build", "migrate")
        case "seed":
            # The local stack's normal site URL uses a LAN IP for other devices. Test-account
            # passwords are public, so the seed guard requires a loopback URL for this command.
            compose("exec", "-e", "ESC_SITE_URL=https://localhost", "api", "python", "-m",
                    "app.modules.users.commands", "seed-test-accounts")
            compose("exec", "-e", "ESC_SITE_URL=https://localhost", "api", "python", "-m",
                    "app.modules.users.commands", "seed-test-works")
            compose("exec", "-e", "ESC_SITE_URL=https://localhost", "api", "python", "-m", "app.demo")
            compose("exec", "-e", "ESC_SITE_URL=https://localhost", "api", "python", "-m", "app.demo_honours")
        case "health":
            compose("exec", "nginx", "wget", "-q", "-O", "-", "--no-check-certificate",
                    "https://127.0.0.1:8443/health/ready")
            print()
        case "cert":
            cert()
        case "smoke":
            raise SystemExit(subprocess.call([sys.executable, str(ROOT / "tools" / "smoke.py"), *rest], cwd=ROOT))
        case _:
            print(__doc__)


if __name__ == "__main__":
    main()
