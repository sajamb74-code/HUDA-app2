-- ============================================================================
-- Group System Tables - Alerts, Location Tracking, and Sharing
-- ============================================================================

-- ============================================================================
-- 1. Group Alerts Table - Stores alerts sent by creator to members
-- ============================================================================
CREATE TABLE IF NOT EXISTS group_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sender_name TEXT NOT NULL,
    type VARCHAR(20) NOT NULL CHECK (type IN ('haptic', 'message')),
    message TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_group_alerts_group_id ON group_alerts(group_id);
CREATE INDEX idx_group_alerts_created_at ON group_alerts(created_at);

COMMENT ON TABLE group_alerts IS 'Alerts sent by group creator to all members';

-- ============================================================================
-- 2. Group Alert Views Table - Tracks which users acknowledged alerts
-- ============================================================================
CREATE TABLE IF NOT EXISTS group_alert_views (
    alert_id UUID NOT NULL REFERENCES group_alerts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    acknowledged_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    PRIMARY KEY (alert_id, user_id)
);

CREATE INDEX idx_group_alert_views_user_id ON group_alert_views(user_id);

COMMENT ON TABLE group_alert_views IS 'Tracks which users have acknowledged/viewed alerts';

-- ============================================================================
-- 3. Group Member Locations Table - Stores member locations within group context
-- ============================================================================
CREATE TABLE IF NOT EXISTS group_member_locations (
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    floor INTEGER DEFAULT 0,
    accuracy DOUBLE PRECISION,
    heading DOUBLE PRECISION,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    PRIMARY KEY (group_id, user_id)
);

CREATE INDEX idx_group_member_locations_group_id ON group_member_locations(group_id);
CREATE INDEX idx_group_member_locations_updated_at ON group_member_locations(updated_at);

COMMENT ON TABLE group_member_locations IS 'Stores member locations within each group context';

-- ============================================================================
-- 4. Group Location Sharing Table - Stores location sharing preferences
-- ============================================================================
CREATE TABLE IF NOT EXISTS group_location_sharing (
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    share_with_all BOOLEAN DEFAULT false,
    share_with UUID[] DEFAULT ARRAY[]::UUID[],
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    PRIMARY KEY (group_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_group_location_sharing_group_id ON group_location_sharing(group_id);

COMMENT ON TABLE group_location_sharing IS 'Stores location sharing preferences for each member';

-- ============================================================================
-- 5. User Devices Table - Stores push notification tokens
-- ============================================================================
CREATE TABLE IF NOT EXISTS user_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    push_token TEXT NOT NULL,
    device_type VARCHAR(20) DEFAULT 'unknown',
    is_active BOOLEAN DEFAULT true,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, push_token)
);

CREATE INDEX IF NOT EXISTS idx_user_devices_user_id ON user_devices(user_id);
CREATE INDEX IF NOT EXISTS idx_user_devices_push_token ON user_devices(push_token);

COMMENT ON TABLE user_devices IS 'Stores user push notification tokens for FCM/Expo';

-- ============================================================================
-- Update existing groups table to ensure owner_id is set correctly
-- ============================================================================

-- Add owner_id column if not exists (should already exist but for safety)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'groups' AND column_name = 'owner_id'
    ) THEN
        ALTER TABLE groups ADD COLUMN owner_id UUID REFERENCES users(id);
    END IF;
END $$;

-- Ensure all existing groups have an owner set from group_members
UPDATE groups g
SET owner_id = gm.user_id
FROM group_members gm
WHERE g.id = gm.group_id AND gm.role = 'owner' AND g.owner_id IS NULL;

-- ============================================================================
-- Add helpful comments
-- ============================================================================

COMMENT ON COLUMN groups.owner_id IS 'The user who created the group (creator)';

-- ============================================================================
-- Success message
-- ============================================================================
DO $$
BEGIN
    RAISE NOTICE 'Group system tables created successfully!';
END $$;
</thinking>

Now let me create the notification service that's referenced in the API:

<function_calls>
<invoke name="write_to_file">
<parameter name="TargetFile">c:\ReactProject\huda\backend\services\notification_service.py
