"""
Groups API - Complete Group Management System
===============================================
Features:
- Group CRUD operations
- Member management with location tracking
- Alert system (haptic & message notifications)
- Location sharing permissions
- Real-time location updates
"""
from fastapi import APIRouter, Depends, HTTPException, status
from core.database import get_conn
from core.dependencies import get_current_user
from models.group import (
    CreateGroupRequest, JoinGroupRequest, SendMessageRequest,
    SendAlertRequest, UpdateLocationRequest, LocationSharingRequest
)
from models.common import Response
from repositories import group_repo
from services import notification_service
from datetime import datetime

router = APIRouter(prefix="/groups", tags=["groups"])


@router.get("", response_model=Response)
async def my_groups(
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    data = await group_repo.get_user_groups(conn, str(current_user["id"]))
    return Response(data=data)


@router.post("", response_model=Response)
async def create_group(
    body: CreateGroupRequest,
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    group = await group_repo.create(conn, body.name, str(current_user["id"]))
    return Response(data=group)


@router.post("/join", response_model=Response)
async def join_group(
    body: JoinGroupRequest,
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    group = await group_repo.get_by_code(conn, body.code)
    if not group:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="group_not_found")
    await group_repo.join(conn, str(group["id"]), str(current_user["id"]))
    return Response(data=group)


@router.get("/{group_id}/members", response_model=Response)
async def get_members(
    group_id: str,
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    if not await group_repo.is_member(conn, group_id, str(current_user["id"])):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="not_member")
    members = await group_repo.get_members_with_location(conn, group_id)
    return Response(data=members)


@router.delete("/{group_id}/leave", response_model=Response)
async def leave_group(
    group_id: str,
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    await group_repo.leave(conn, group_id, str(current_user["id"]))
    return Response(message="left_group")


@router.post("/{group_id}/messages", response_model=Response)
async def send_message(
    group_id: str,
    body: SendMessageRequest,
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    if not await group_repo.is_member(conn, group_id, str(current_user["id"])):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="not_member")
    msg = await group_repo.add_message(conn, group_id, str(current_user["id"]), body.content, body.type)
    return Response(data=msg)


@router.get("/{group_id}/messages", response_model=Response)
async def get_messages(
    group_id: str,
    limit: int = 50,
    offset: int = 0,
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    if not await group_repo.is_member(conn, group_id, str(current_user["id"])):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="not_member")
    msgs = await group_repo.get_messages(conn, group_id, limit, offset)
    return Response(data=msgs)


# ============================================================================
# ALERTS SYSTEM - Haptic & Message Notifications
# ============================================================================

@router.post("/{group_id}/alerts", response_model=Response)
async def send_alert(
    group_id: str,
    body: SendAlertRequest,
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    """
    Send alert to all group members.
    Only group creator can send alerts.
    Types: 'haptic' - vibration alert, 'message' - text notification
    """
    user_id = str(current_user["id"])

    # Verify membership
    if not await group_repo.is_member(conn, group_id, user_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="not_member")

    # Only creator can send alerts
    group = await group_repo.get_by_id(conn, group_id)
    if not group or str(group.get("owner_id")) != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="only_creator_can_send_alerts")

    # Get all members except sender
    members = await group_repo.get_members_with_location(conn, group_id)
    member_ids = [m["user_id"] for m in members if str(m["user_id"]) != user_id]

    if not member_ids:
        return Response(message="no_members_to_notify")

    # Save alert to database
    alert = await group_repo.add_alert(
        conn, group_id, user_id,
        current_user.get("name", "Unknown"),
        body.type, body.message
    )

    # Send push notifications to all members
    for member_id in member_ids:
        await notification_service.send_push_notification(
            conn=conn,
            user_id=str(member_id),
            title="تنبيه مجموعة" if body.type == "haptic" else "رسالة مجموعة",
            body=body.message or ("تنبيه اهتزاز من منشئ المجموعة" if body.type == "haptic" else "رسالة جديدة"),
            data={
                "type": "group_alert",
                "group_id": group_id,
                "alert_type": body.type,
                "from_name": current_user.get("name", "Unknown"),
            }
        )

    return Response(data=alert, message="alert_sent")


@router.get("/{group_id}/alerts", response_model=Response)
async def get_alerts(
    group_id: str,
    limit: int = 50,
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    """Get alerts for current user in the group"""
    user_id = str(current_user["id"])

    if not await group_repo.is_member(conn, group_id, user_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="not_member")

    alerts = await group_repo.get_alerts_for_user(conn, group_id, user_id, limit)
    return Response(data=alerts)


@router.post("/{group_id}/alerts/{alert_id}/ack", response_model=Response)
async def acknowledge_alert(
    group_id: str,
    alert_id: str,
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    """Mark alert as acknowledged (for haptic feedback tracking)"""
    user_id = str(current_user["id"])

    if not await group_repo.is_member(conn, group_id, user_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="not_member")

    await group_repo.acknowledge_alert(conn, alert_id, user_id)
    return Response(message="acknowledged")


# ============================================================================
# LOCATION TRACKING - Real-time Updates & Sharing
# ============================================================================

@router.post("/{group_id}/location", response_model=Response)
async def update_location(
    group_id: str,
    body: UpdateLocationRequest,
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    """
    Update current user's location in the group.
    Stores location in user_locations table with group context.
    """
    user_id = str(current_user["id"])

    if not await group_repo.is_member(conn, group_id, user_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="not_member")

    # Update user location
    location = await group_repo.update_user_location(
        conn, user_id, group_id,
        body.lat, body.lng, body.floor,
        body.accuracy, body.heading
    )

    return Response(data=location)


@router.get("/{group_id}/locations", response_model=Response)
async def get_member_locations(
    group_id: str,
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    """
    Get locations of all members based on sharing permissions.
    Creator sees all locations.
    Members see only locations shared with them.
    """
    user_id = str(current_user["id"])

    if not await group_repo.is_member(conn, group_id, user_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="not_member")

    # Get group to check if current user is creator
    group = await group_repo.get_by_id(conn, group_id)
    is_creator = group and str(group.get("owner_id")) == user_id

    # Get all members with their locations
    members = await group_repo.get_members_with_location(conn, group_id)

    # Get sharing preferences for all members
    sharing_prefs = await group_repo.get_location_sharing_settings(conn, group_id)

    # Filter locations based on permissions
    visible_locations = []
    for member in members:
        member_id = str(member["user_id"])

        # Always visible to self
        if member_id == user_id:
            visible_locations.append(member)
            continue

        # Creator sees all
        if is_creator:
            visible_locations.append(member)
            continue

        # Check if member shares location with current user
        prefs = sharing_prefs.get(member_id, {})
        if prefs.get("share_with_all", False):
            visible_locations.append(member)
        elif user_id in prefs.get("share_with", []):
            visible_locations.append(member)

    return Response(data=visible_locations)


@router.post("/{group_id}/location-sharing", response_model=Response)
async def update_location_sharing(
    group_id: str,
    body: LocationSharingRequest,
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    """
    Update location sharing preferences for current user.
    share_with_all: true - share with all members
    share_with: [user_ids] - share only with specific members
    """
    user_id = str(current_user["id"])

    if not await group_repo.is_member(conn, group_id, user_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="not_member")

    await group_repo.update_location_sharing(
        conn, group_id, user_id,
        body.share_with_all, body.share_with
    )

    return Response(message="sharing_settings_updated")


@router.get("/{group_id}/location-sharing", response_model=Response)
async def get_location_sharing(
    group_id: str,
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
):
    """Get current user's location sharing settings"""
    user_id = str(current_user["id"])

    if not await group_repo.is_member(conn, group_id, user_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="not_member")

    settings = await group_repo.get_user_sharing_settings(conn, group_id, user_id)
    return Response(data=settings)
