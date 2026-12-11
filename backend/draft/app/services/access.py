from app.core.errors import Forbidden
from app.domain.permissions import Permission
from app.models import User


def require(user: User, *permissions: Permission) -> None:
    """Every privileged service operation starts here, whichever route or worker called it."""
    if not user.permissions.issuperset(permissions):
        raise Forbidden()
