"""Errors raised by services. The API layer turns them into HTTP responses; messages are shown to users."""


class AppError(Exception):
    status = 400
    code = "bad_request"

    def __init__(self, message: str, code: str | None = None, fields: dict[str, str] | None = None):
        super().__init__(message)
        self.message = message
        # Messages for particular fields of a form, by their API names.
        self.fields = fields or {}
        if code:
            self.code = code


class NotAuthenticated(AppError):
    status, code = 401, "not_authenticated"

    def __init__(self, message: str = "Увійди, щоб продовжити."):
        super().__init__(message)


class Forbidden(AppError):
    status, code = 403, "forbidden"

    def __init__(self, message: str = "Для цієї дії бракує прав.", code: str | None = None):
        super().__init__(message, code)


class NotFound(AppError):
    status, code = 404, "not_found"

    def __init__(self, message: str = "Не знайдено."):
        super().__init__(message)


class Conflict(AppError):
    status, code = 409, "conflict"


class Invalid(AppError):
    status, code = 422, "invalid"


class RateLimited(AppError):
    status, code = 429, "rate_limited"

    def __init__(self, message: str = "Забагато спроб. Спробуй трохи згодом."):
        super().__init__(message)
