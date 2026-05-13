"""
Notification Service - Push Notifications for Groups
=====================================================
Handles sending push notifications to users via FCM (Firebase Cloud Messaging)
or other push notification providers.
"""
import os
import aiohttp
from typing import Optional
import json
import logging
import asyncpg
from repositories import user_repo

logger = logging.getLogger(__name__)

# FCM Configuration
FCM_SERVER_KEY = os.getenv("FCM_SERVER_KEY", "")
FCM_API_URL = "https://fcm.googleapis.com/fcm/send"

# Expo Push Notification API (for React Native apps)
EXPO_PUSH_API = "https://exp.host/--/api/v2/push/send"


async def send_push_notification(
    conn: asyncpg.Connection,
    user_id: str,
    title: str,
    body: str,
    data: Optional[dict] = None,
    priority: str = "high"
) -> bool:
    """
    Send push notification to a user.

    Args:
        conn: Database connection
        user_id: The target user ID
        title: Notification title
        body: Notification body/message
        data: Additional data payload
        priority: Message priority (high/normal)

    Returns:
        bool: True if sent successfully, False otherwise
    """
    try:
        # Get all push tokens for the user
        push_tokens = await _get_user_push_tokens(conn, user_id)

        if not push_tokens:
            logger.warning(f"No push tokens found for user {user_id}")
            return False

        # Send to all devices
        success = False
        for push_token in push_tokens:
            # Send via Expo Push API (commonly used with React Native)
            if push_token.startswith("ExponentPushToken"):
                result = await _send_expo_notification(
                    push_token, title, body, data, priority
                )
                success = success or result

            # Send via FCM (Firebase)
            elif FCM_SERVER_KEY:
                result = await _send_fcm_notification(
                    push_token, title, body, data, priority
                )
                success = success or result

        if success:
            logger.info(f"Notification sent to user {user_id}: {title}")
        return success

    except Exception as e:
        logger.error(f"Failed to send notification to {user_id}: {e}")
        return False


async def send_group_alert(
    conn: asyncpg.Connection,
    group_id: str,
    sender_id: str,
    sender_name: str,
    alert_type: str,
    message: Optional[str] = None,
    member_ids: list[str] = None
) -> dict:
    """
    Send alert to all group members.

    Args:
        conn: Database connection
        group_id: The group ID
        sender_id: The alert sender ID
        sender_name: Name of sender
        alert_type: 'haptic' or 'message'
        message: Optional message text
        member_ids: List of member IDs to notify

    Returns:
        dict: Summary of sent/failed notifications
    """
    results = {"sent": 0, "failed": 0, "total": len(member_ids) if member_ids else 0}

    if not member_ids:
        return results

    title = "تنبيه مجموعة" if alert_type == "haptic" else "رسالة مجموعة"
    body = message or ("تنبيه اهتزاز من منشئ المجموعة" if alert_type == "haptic" else "رسالة جديدة")

    data = {
        "type": "group_alert",
        "group_id": group_id,
        "alert_type": alert_type,
        "from_name": sender_name,
        "from_id": sender_id,
    }

    for member_id in member_ids:
        success = await send_push_notification(
            conn=conn,
            user_id=member_id,
            title=title,
            body=body,
            data=data,
            priority="high" if alert_type == "haptic" else "normal"
        )

        if success:
            results["sent"] += 1
        else:
            results["failed"] += 1

    return results


async def _get_user_push_tokens(conn: asyncpg.Connection, user_id: str) -> list[str]:
    """Get user's push notification tokens from database"""
    return await user_repo.get_user_push_tokens(conn, user_id)


async def _send_expo_notification(
    push_token: str,
    title: str,
    body: str,
    data: Optional[dict] = None,
    priority: str = "high"
) -> bool:
    """Send notification via Expo Push API"""
    try:
        payload = {
            "to": push_token,
            "title": title,
            "body": body,
            "data": data or {},
            "priority": priority,
            "sound": "default",
            "vibrate": True,
        }

        async with aiohttp.ClientSession() as session:
            async with session.post(
                EXPO_PUSH_API,
                json=payload,
                headers={
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                }
            ) as response:
                if response.status == 200:
                    result = await response.json()
                    return result.get("data", {}).get("status") == "ok"
                else:
                    logger.error(f"Expo push failed: {response.status}")
                    return False

    except Exception as e:
        logger.error(f"Expo notification error: {e}")
        return False


async def _send_fcm_notification(
    push_token: str,
    title: str,
    body: str,
    data: Optional[dict] = None,
    priority: str = "high"
) -> bool:
    """Send notification via Firebase Cloud Messaging"""
    try:
        if not FCM_SERVER_KEY:
            logger.warning("FCM_SERVER_KEY not configured")
            return False

        payload = {
            "to": push_token,
            "priority": priority,
            "notification": {
                "title": title,
                "body": body,
                "sound": "default",
            },
            "data": data or {},
        }

        async with aiohttp.ClientSession() as session:
            async with session.post(
                FCM_API_URL,
                json=payload,
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"key={FCM_SERVER_KEY}",
                }
            ) as response:
                if response.status == 200:
                    result = await response.json()
                    return result.get("success", 0) > 0
                else:
                    logger.error(f"FCM push failed: {response.status}")
                    return False

    except Exception as e:
        logger.error(f"FCM notification error: {e}")
        return False


# ============================================================================
# Helper Functions
# ============================================================================

async def save_push_token(conn: asyncpg.Connection, user_id: str, push_token: str, device_type: str = "unknown") -> bool:
    """
    Save user's push notification token to database.

    Args:
        conn: Database connection
        user_id: The user ID
        push_token: The push token (Expo or FCM)
        device_type: Device type (ios/android/web)

    Returns:
        bool: True if saved successfully
    """
    try:
        result = await user_repo.save_push_token(conn, user_id, push_token, device_type)
        if result:
            logger.info(f"Push token saved for user {user_id}: {device_type}")
        return result
    except Exception as e:
        logger.error(f"Failed to save push token: {e}")
        return False


async def remove_push_token(conn: asyncpg.Connection, user_id: str, push_token: str) -> bool:
    """
    Remove a push token (e.g., on logout).

    Args:
        conn: Database connection
        user_id: The user ID
        push_token: The token to remove

    Returns:
        bool: True if removed successfully
    """
    try:
        result = await user_repo.remove_push_token(conn, user_id, push_token)
        if result:
            logger.info(f"Push token removed for user {user_id}")
        return result
    except Exception as e:
        logger.error(f"Failed to remove push token: {e}")
        return False
