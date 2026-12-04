-- ============================================================================
-- VOXACT — Complete Supabase PostgreSQL Schema
-- ============================================================================
-- Matches the existing VOXACT React/TypeScript frontend and Edge Functions:
--   - src/components/LoginScreen.tsx
--   - src/dashboards/{Admin,User,Parent,Child}Dashboard.tsx
--   - src/lib/{actions,activity,types}.ts
--   - supabase/functions/{enqueue-command,device-agent}/index.ts
--
-- Safe to run in a fresh Supabase project's SQL Editor (and idempotent on
-- re-runs). Does NOT modify Supabase Auth or require service_role in frontend.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. app_users (demo accounts & roles: admin, user, parent, child)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.app_users (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  email text UNIQUE NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'user', 'parent', 'child')),
  domain text NOT NULL DEFAULT 'personal'
    CHECK (domain IN ('hospital', 'industry', 'construction', 'family', 'personal')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.app_users FROM anon, authenticated;
GRANT SELECT ON public.app_users TO anon, authenticated;

DROP POLICY IF EXISTS "Anyone can view demo users" ON public.app_users;
CREATE POLICY "Anyone can view demo users"
  ON public.app_users FOR SELECT
  TO anon, authenticated
  USING (true);

-- ----------------------------------------------------------------------------
-- 2. tasks (admin & parent task assignments)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  domain text NOT NULL DEFAULT 'personal'
    CHECK (domain IN ('hospital', 'industry', 'construction', 'family', 'personal')),
  assigned_to uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_progress', 'completed')),
  created_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT tasks_assigned_to_fkey
    FOREIGN KEY (assigned_to) REFERENCES public.app_users(id) ON DELETE CASCADE
);

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.tasks FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.tasks TO anon, authenticated;

DROP POLICY IF EXISTS "Anyone can view tasks" ON public.tasks;
CREATE POLICY "Anyone can view tasks"
  ON public.tasks FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Anyone can insert tasks" ON public.tasks;
CREATE POLICY "Anyone can insert tasks"
  ON public.tasks FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Anyone can update tasks" ON public.tasks;
CREATE POLICY "Anyone can update tasks"
  ON public.tasks FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- ----------------------------------------------------------------------------
-- 3. emergency_alerts (SOS alerts raised by users & triaged by admin)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.emergency_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  user_name text NOT NULL,
  location text NOT NULL DEFAULT 'Unspecified',
  message text NOT NULL DEFAULT 'Emergency help requested',
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'acknowledged', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  acknowledged_at timestamptz
);

ALTER TABLE public.emergency_alerts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.emergency_alerts FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.emergency_alerts TO anon, authenticated;

DROP POLICY IF EXISTS "Anyone can view alerts" ON public.emergency_alerts;
CREATE POLICY "Anyone can view alerts"
  ON public.emergency_alerts FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Anyone can raise alerts" ON public.emergency_alerts;
CREATE POLICY "Anyone can raise alerts"
  ON public.emergency_alerts FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Anyone can update alerts" ON public.emergency_alerts;
CREATE POLICY "Anyone can update alerts"
  ON public.emergency_alerts FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- ----------------------------------------------------------------------------
-- 4. issue_reports (industrial, construction, hospital & general issues)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.issue_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  user_name text NOT NULL,
  category text NOT NULL DEFAULT 'other'
    CHECK (category IN ('machine_failure', 'safety_hazard', 'accident', 'equipment', 'other')),
  domain text NOT NULL DEFAULT 'industry'
    CHECK (domain IN ('hospital', 'industry', 'construction', 'family', 'personal')),
  description text NOT NULL,
  severity text NOT NULL DEFAULT 'medium'
    CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'investigating', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.issue_reports ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.issue_reports FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.issue_reports TO anon, authenticated;

DROP POLICY IF EXISTS "Anyone can view issue reports" ON public.issue_reports;
CREATE POLICY "Anyone can view issue reports"
  ON public.issue_reports FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Anyone can create issue reports" ON public.issue_reports;
CREATE POLICY "Anyone can create issue reports"
  ON public.issue_reports FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Anyone can update issue reports" ON public.issue_reports;
CREATE POLICY "Anyone can update issue reports"
  ON public.issue_reports FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- ----------------------------------------------------------------------------
-- 5. action_requests (parent-child permission requests)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.action_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  child_name text NOT NULL,
  action text NOT NULL
    CHECK (action IN ('extra_screen_time', 'new_app_install', 'later_bedtime', 'device_unmute')),
  reason text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'denied')),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.action_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.action_requests FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.action_requests TO anon, authenticated;

DROP POLICY IF EXISTS "Anyone can view action requests" ON public.action_requests;
CREATE POLICY "Anyone can view action requests"
  ON public.action_requests FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Anyone can create action requests" ON public.action_requests;
CREATE POLICY "Anyone can create action requests"
  ON public.action_requests FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Anyone can decide action requests" ON public.action_requests;
CREATE POLICY "Anyone can decide action requests"
  ON public.action_requests FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- ----------------------------------------------------------------------------
-- 6. device_commands (Windows Python agent queue — Edge Functions only)
-- ----------------------------------------------------------------------------
-- Browser clients (anon / authenticated) have NO privileges and NO RLS policies
-- on this table. Commands can ONLY be enqueued, listed, polled, and
-- acknowledged through the `enqueue-command` and `device-agent` Edge Functions
-- using `service_role`.
CREATE TABLE IF NOT EXISTS public.device_commands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id text NOT NULL,
  command_type text NOT NULL CHECK (command_type IN ('VOLUME_UP', 'VOLUME_DOWN')),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'delivered', 'completed', 'failed', 'expired')),
  requested_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  result_note text,
  acknowledged_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '2 minutes'),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.device_commands ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.device_commands FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.device_commands TO service_role;

-- ----------------------------------------------------------------------------
-- 7. activity_log (append-only audit feed)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor text NOT NULL,
  action text NOT NULL,
  detail text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.activity_log ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.activity_log FROM anon, authenticated;
GRANT SELECT, INSERT ON public.activity_log TO anon, authenticated;

DROP POLICY IF EXISTS "Anyone can view activity" ON public.activity_log;
CREATE POLICY "Anyone can view activity"
  ON public.activity_log FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Anyone can add activity" ON public.activity_log;
CREATE POLICY "Anyone can add activity"
  ON public.activity_log FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- ----------------------------------------------------------------------------
-- 8. Indexes
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_tasks_assigned_to ON public.tasks (assigned_to);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON public.tasks (status);
CREATE INDEX IF NOT EXISTS idx_tasks_domain ON public.tasks (domain);
CREATE INDEX IF NOT EXISTS idx_alerts_status ON public.emergency_alerts (status);
CREATE INDEX IF NOT EXISTS idx_alerts_user_id ON public.emergency_alerts (user_id);
CREATE INDEX IF NOT EXISTS idx_reports_status ON public.issue_reports (status);
CREATE INDEX IF NOT EXISTS idx_reports_user_id ON public.issue_reports (user_id);
CREATE INDEX IF NOT EXISTS idx_action_requests_child_id ON public.action_requests (child_id);
CREATE INDEX IF NOT EXISTS idx_commands_device_status ON public.device_commands (device_id, status);
CREATE INDEX IF NOT EXISTS idx_commands_created ON public.device_commands (created_at);
CREATE INDEX IF NOT EXISTS idx_activity_created ON public.activity_log (created_at);

-- ----------------------------------------------------------------------------
-- 9. Seed demo accounts (matches src/components/LoginScreen.tsx)
-- ----------------------------------------------------------------------------
INSERT INTO public.app_users (id, name, email, role, domain) VALUES
  ('11111111-1111-1111-1111-111111111111', 'Dr. Sarah Admin', 'admin@voxact.demo', 'admin', 'hospital'),
  ('22222222-2222-2222-2222-222222222222', 'Alex Worker',     'user@voxact.demo',   'user',  'industry'),
  ('33333333-3333-3333-3333-333333333333', 'Priya Parent',    'parent@voxact.demo', 'parent','family'),
  ('44444444-4444-4444-4444-444444444444', 'Sam Child',       'child@voxact.demo',  'child', 'family')
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 10. Enable Supabase Realtime for browser-subscribed tables
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  tbl text;
  realtime_tables text[] := ARRAY[
    'tasks',
    'emergency_alerts',
    'issue_reports',
    'action_requests',
    'activity_log'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY realtime_tables LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
      END IF;
    END LOOP;
  END IF;
END $$;
