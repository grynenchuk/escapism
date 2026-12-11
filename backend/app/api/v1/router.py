from fastapi import APIRouter

from app.api.errors import ErrorResponse

# Modules add their routers here, starting in Phase 2. Every endpoint documents the shared error format.
router = APIRouter(prefix="/api/v1", responses={"default": {"model": ErrorResponse}})
