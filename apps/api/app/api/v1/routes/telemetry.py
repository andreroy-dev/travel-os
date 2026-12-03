from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser
from app.core.observability import report_client_error

router = APIRouter()


class ClientErrorIn(BaseModel):
    message: str = Field(min_length=1, max_length=500)
    stack: str | None = Field(default=None, max_length=8000)
    app_version: str | None = Field(default=None, max_length=40)


@router.post("/client-errors", status_code=202)
def client_error(payload: ClientErrorIn, user: CurrentUser) -> dict:
    """The phone app reports a crash or caught error. Nothing is stored; it is logged and tracked."""
    report_client_error(user.id, payload.message, payload.stack, payload.app_version)
    return {"ok": True}
