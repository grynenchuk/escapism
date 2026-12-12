"""Signing in with Google (OpenID Connect, authorization code with PKCE)."""

from dataclasses import dataclass
from typing import Protocol
from urllib.parse import urlencode

import httpx

from app.core.errors import AppError

AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN = "https://oauth2.googleapis.com/token"
USERINFO = "https://openidconnect.googleapis.com/v1/userinfo"


class GoogleError(AppError):
    status, code = 400, "google_failed"


@dataclass(frozen=True)
class GoogleAccount:
    sub: str
    email: str
    email_verified: bool
    name: str


class Google(Protocol):
    def authorization_url(self, state: str, challenge: str, redirect_uri: str) -> str: ...

    async def account(self, code: str, verifier: str, redirect_uri: str) -> GoogleAccount: ...


@dataclass
class GoogleClient:
    client_id: str
    client_secret: str
    timeout: float = 10

    def authorization_url(self, state: str, challenge: str, redirect_uri: str) -> str:
        query = {
            "client_id": self.client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "prompt": "select_account",
        }
        return f"{AUTHORIZE}?{urlencode(query)}"

    async def account(self, code: str, verifier: str, redirect_uri: str) -> GoogleAccount:
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                token = await client.post(
                    TOKEN,
                    data={
                        "code": code,
                        "code_verifier": verifier,
                        "client_id": self.client_id,
                        "client_secret": self.client_secret,
                        "redirect_uri": redirect_uri,
                        "grant_type": "authorization_code",
                    },
                )
                token.raise_for_status()
                info = await client.get(
                    USERINFO, headers={"Authorization": f"Bearer {token.json()['access_token']}"}
                )
                info.raise_for_status()
                data = info.json()
        except (httpx.HTTPError, KeyError, ValueError) as error:
            raise GoogleError("Не вдалося увійти через Google. Спробуй ще раз.") from error
        return GoogleAccount(
            sub=str(data["sub"]),
            email=str(data.get("email", "")),
            email_verified=bool(data.get("email_verified")),
            name=str(data.get("name") or data.get("given_name") or ""),
        )
