from fastapi import APIRouter, Depends
from core.database import get_conn
from core.dependencies import get_current_user
from models.user import UpdateProfileRequest, LocationUpdate
from models.common import Response
from repositories import user_repo

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=Response)
async def get_profile(
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    staff = await user_repo.get_staff_info(conn, str(current_user["id"]))
    data = {**current_user, "is_staff": staff is not None}
    if staff:
        data["staff"] = {
            "staff_id": str(staff["id"]),
            "department": staff.get("department"),
            "badge_number": staff.get("badge_number"),
            "full_name": staff.get("full_name"),
            "rank": staff.get("rank"),
            "region": staff.get("region"),
            "is_on_duty": staff.get("is_on_duty", False),
            "permissions": staff.get("permissions", []),
        }
    return Response(data=data)


@router.put("/me", response_model=Response)
async def update_profile(
    body: UpdateProfileRequest,
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    fields = body.model_dump(exclude_none=True)
    # Handle push_token separately - save to user_devices table
    push_token = fields.pop("push_token", None)
    if push_token:
        await user_repo.save_push_token(conn, str(current_user["id"]), push_token, "mobile")

    if not fields:
        return Response(data=current_user)
    updated = await user_repo.update_profile(conn, str(current_user["id"]), fields)
    return Response(data=updated)


@router.post("/me/location", response_model=Response)
async def update_location(
    body: LocationUpdate,
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    await user_repo.upsert_location(conn, str(current_user["id"]), body.model_dump())
    return Response(message="location_updated")


@router.get("/me/location", response_model=Response)
async def get_location(
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    loc = await user_repo.get_latest_location(conn, str(current_user["id"]))
    return Response(data=loc)
