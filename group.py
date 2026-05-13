-- ============================================================================
-- Missing tables for push notifications and group alerts
-- Run this in Supabase SQL Editor
-- ============================================================================

-- 1. User Devices (push notification tokens)
CREATE TABLE IF NOT EXISTS public.user_devices (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    push_token TEXT NOT NULL,
    device_type TEXT DEFAULT 'unknown',
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id, push_token)
);

-- 2. Group Alert Views (acknowledgements)
CREATE TABLE IF NOT EXISTS public.group_alert_views (
    alert_id UUID NOT NULL REFERENCES public.group_alerts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    acknowledged_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (alert_id, user_id)
);

-- 3. Group Member Locations (real-time tracking per group)
CREATE TABLE IF NOT EXISTS public.group_member_locations (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    floor INT DEFAULT 0,
    accuracy DOUBLE PRECISION,
    heading DOUBLE PRECISION,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(group_id, user_id)
);

-- 4. Group Location Sharing settings
CREATE TABLE IF NOT EXISTS public.group_location_sharing (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    share_with_all BOOLEAN DEFAULT false,
    share_with UUID[] DEFAULT '{}',
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(group_id, user_id)
);

-- Enable RLS
ALTER TABLE public.user_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_alert_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_member_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_location_sharing ENABLE ROW LEVEL SECURITY;

-- Policies for service_role (backend uses service_role key, so full access)
CREATE POLICY "service_role_all" ON public.user_devices FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "service_role_all" ON public.group_alert_views FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "service_role_all" ON public.group_member_locations FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "service_role_all" ON public.group_location_sharing FOR ALL USING (true) WITH CHECK (true);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_user_devices_user_id ON public.user_devices(user_id);
CREATE INDEX IF NOT EXISTS idx_group_alert_views_alert_id ON public.group_alert_views(alert_id);
CREATE INDEX IF NOT EXISTS idx_group_member_locations_group ON public.group_member_locations(group_id);
CREATE INDEX IF NOT EXISTS idx_group_location_sharing_group ON public.group_location_sharing(group_id);
