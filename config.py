from fastapi import APIRouter, Depends, Query
from core.database import get_conn
from core.dependencies import get_current_user, require_permission
from models.common import Response
from repositories import poi_repo

router = APIRouter(prefix="/pois", tags=["pois"])


@router.get("", response_model=Response)
async def list_pois(
    gender: str | None = Query(None),
    q: str | None = Query(None),
    conn=Depends(get_conn),
):
    if q:
        data = await poi_repo.search(conn, q)
    else:
        data = await poi_repo.get_all(conn, gender)
    return Response(data=data)


@router.get("/{poi_id}", response_model=Response)
async def get_poi(poi_id: str, conn=Depends(get_conn)):
    poi = await poi_repo.get_by_id(conn, poi_id)
    return Response(data=poi)


@router.post("", response_model=Response)
async def create_poi(
    body: dict,
    staff: dict = Depends(require_permission("manage_pois")),
    conn=Depends(get_conn),
):
    poi = await poi_repo.create(conn, body, str(staff["user"]["id"]))
    return Response(data=poi)


@router.put("/{poi_id}", response_model=Response)
async def update_poi(
    poi_id: str,
    body: dict,
    staff: dict = Depends(require_permission("manage_pois")),
    conn=Depends(get_conn),
):
    poi = await poi_repo.update(conn, poi_id, body)
    return Response(data=poi)


@router.delete("/{poi_id}", response_model=Response)
async def delete_poi(
    poi_id: str,
    staff: dict = Depends(require_permission("manage_pois")),
    conn=Depends(get_conn),
):
    await poi_repo.delete(conn, poi_id)
    return Response(message="deleted")
