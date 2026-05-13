from fastapi import APIRouter, Depends, HTTPException, Query, status
from core.database import get_conn
from core.dependencies import get_current_user, get_current_staff
from models.emergency import EmergencyRequest, UpdateEmergencyStatus
from models.common import Response
from repositories import emergency_repo

router = APIRouter(prefix="/emergency", tags=["emergency"])


@router.post("", response_model=Response)
async def create_request(
    body: EmergencyRequest,
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    req = await emergency_repo.create(conn, str(current_user["id"]), body.model_dump())
    return Response(data=req)


@router.get("", response_model=Response)
async def list_active(
    staff: dict = Depends(get_current_staff),
    conn=Depends(get_conn),
):
    data = await emergency_repo.get_active(conn)
    return Response(data=data)


@router.get("/all", response_model=Response)
async def list_all(
    staff: dict = Depends(get_current_staff),
    conn=Depends(get_conn),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    """Get all emergency requests including resolved ones"""
    data = await emergency_repo.get_all(conn, limit, offset)
    return Response(data=data)


@router.get("/stats", response_model=Response)
async def get_stats(
    staff: dict = Depends(get_current_staff),
    conn=Depends(get_conn),
):
    """Get emergency statistics for dashboard"""
    stats = await emergency_repo.get_stats(conn)
    return Response(data=stats)


@router.get("/pilgrims", response_model=Response)
async def get_tracked_pilgrims(
    staff: dict = Depends(get_current_staff),
    conn=Depends(get_conn),
):
    """Get all pilgrims with their latest location for tracking"""
    pilgrims = await emergency_repo.get_tracked_pilgrims(conn)
    return Response(data=pilgrims)


@router.put("/{req_id}", response_model=Response)
async def update_status(
    req_id: str,
    body: UpdateEmergencyStatus,
    staff: dict = Depends(get_current_staff),
    conn=Depends(get_conn),
):
    req = await emergency_repo.get_by_id(conn, req_id)
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="request_not_found")
    updated = await emergency_repo.update_status(
        conn, req_id, str(staff["staff_id"]), body.status, body.response_notes
    )
    return Response(data=updated)
