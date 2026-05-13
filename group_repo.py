from pydantic import BaseModel
from typing import Any


class Response(BaseModel):
    success: bool = True
    data: Any = None
    message: str = "ok"


class PaginatedResponse(BaseModel):
    success: bool = True
    data: list[Any]
    total: int
    page: int
    limit: int
