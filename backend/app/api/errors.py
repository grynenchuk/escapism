"""Turns every failure into the one error format the API promises."""

import logging
from http import HTTPStatus

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException

from app.api.cookies import clear_session
from app.core.errors import AppError

logger = logging.getLogger(__name__)


class ErrorBody(BaseModel):
    code: str  # for programs
    message: str  # for people, in Ukrainian
    fields: dict[str, str] = {}
    request_id: str | None = None


class ErrorResponse(BaseModel):
    error: ErrorBody


MESSAGES = {
    404: "Не знайдено.",
    405: "Ця дія тут недоступна.",
    413: "Файл або запит завеликий.",
}
FIELD_MESSAGES = {
    "missing": "Заповни це поле.",
    "extra_forbidden": "Невідоме поле.",
    "string_too_short": "Закороткий текст.",
    "string_too_long": "Задовгий текст.",
}


def _respond(request: Request, status: int, body: ErrorBody) -> JSONResponse:
    body.request_id = request.scope.get("state", {}).get("request_id")
    return JSONResponse(ErrorResponse(error=body).model_dump(), status)


async def _app_error(request: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, AppError)
    response = _respond(
        request, error.status, ErrorBody(code=error.code, message=error.message, fields=error.fields)
    )
    if getattr(error, "clear_session", False):
        clear_session(response)
    return response


async def _validation_error(request: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, RequestValidationError)
    fields: dict[str, str] = {}
    for item in error.errors():
        # ("body", "title") becomes "title"; ("body",) alone means the whole request was unreadable.
        name = ".".join(str(part) for part in item["loc"][1:])
        if name:
            fields.setdefault(name, FIELD_MESSAGES.get(item["type"], "Перевір це значення."))
    return _respond(request, 422, ErrorBody(code="invalid", message="Перевір введені дані.", fields=fields))


async def _http_error(request: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, HTTPException)
    status = error.status_code
    code = HTTPStatus(status).phrase.lower().replace(" ", "_").replace("-", "_")
    message = MESSAGES.get(status, "Не вдалося виконати запит.")
    response = _respond(request, status, ErrorBody(code=code, message=message))
    response.headers.update(error.headers or {})
    return response


async def _unexpected_error(request: Request, error: Exception) -> JSONResponse:
    # Details go to the log only. The request ID connects the two.
    logger.error("unhandled error", exc_info=error)
    return _respond(request, 500, ErrorBody(code="internal", message="Сталася помилка. Спробуй ще раз."))


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, _app_error)
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.add_exception_handler(HTTPException, _http_error)
    app.add_exception_handler(Exception, _unexpected_error)
