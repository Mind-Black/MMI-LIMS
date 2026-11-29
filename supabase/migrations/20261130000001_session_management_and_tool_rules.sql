-- Session management (Finish Early), Slot Watch / Waitlist, License Expiry / Recertification,
-- and Per-Tool Booking Quotas / Rules.

-- ============================================================================
-- SECTION A: License Expiry & Recertification (user_tool_licenses)
-- ============================================================================

CREATE TABLE public.user_tool_licenses (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tool_id bigint NOT NULL REFERENCES public.tools(id) ON DELETE CASCADE,
  level text NOT NULL CHECK (level IN ('level_1', 'level_2', 'level_3')),
  granted_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tool_id)
);

CREATE INDEX idx_user_tool_licenses_tool ON public.user_tool_licenses (tool_id);
CREATE INDEX idx_user_tool_licenses_expires ON public.user_tool_licenses (expires_at) WHERE expires_at IS NOT NULL;

ALTER TABLE public.user_tool_licenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_tool_licenses FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_tool_licenses FROM PUBLIC, anon;
GRANT SELECT ON public.user_tool_licenses TO authenticated;

CREATE POLICY user_tool_licenses_select
  ON public.user_tool_licenses
  FOR SELECT
  TO authenticated
  USING (
    (select auth.uid()) = user_id
    OR public.is_admin((select auth.uid()))
    OR public.is_tool_responsible((select auth.uid()), tool_id)
  );

-- Backfill existing licenses with expires_at = NULL so active users are not disrupted on rollout.
INSERT INTO public.user_tool_licenses (user_id, tool_id, level, granted_at, expires_at, updated_at)
SELECT
  p.id,
  x.key::bigint,
  x.value #>> '{}',
  COALESCE(p.updated_at, now()),
  NULL,
  now()
FROM public.profiles p
CROSS JOIN LATERAL jsonb_each(
  CASE WHEN jsonb_typeof(p.licenses) = 'object' THEN p.licenses ELSE '{}'::jsonb END
) x
WHERE x.key ~ '^[0-9]+$'
  AND (x.value #>> '{}') IN ('level_1', 'level_2', 'level_3')
  AND EXISTS (SELECT 1 FROM public.tools t WHERE t.id = x.key::bigint)
ON CONFLICT (user_id, tool_id) DO NOTHING;

-- Keep profiles.licenses JSONB synchronized with user_tool_licenses (and vice-versa for legacy callers).
CREATE OR REPLACE FUNCTION public.enforce_profile_update_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'Authenticated identity required' USING ERRCODE = '42501';
  END IF;

  IF OLD.is_super_admin THEN
    IF NEW.access_level IS DISTINCT FROM 'admin'
       OR NEW.is_approved IS DISTINCT FROM true
       OR NEW.is_super_admin IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Unauthorized: super-admin privileges cannot be revoked' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin THEN
    IF NOT (
      auth.uid() IS NULL
      AND NEW.is_super_admin = true
      AND NEW.access_level = 'admin'
      AND NEW.is_approved = true
    ) THEN
      RAISE EXCEPTION 'Unauthorized: cannot modify is_super_admin' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF auth.uid() IS NULL THEN
    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
  END IF;

  IF public.is_admin(auth.uid()) THEN
    IF NEW.access_level IS DISTINCT FROM OLD.access_level THEN
      IF OLD.id = auth.uid() THEN
        RAISE EXCEPTION 'Unauthorized: cannot modify your own access_level' USING ERRCODE = '42501';
      END IF;
      IF NEW.access_level = 'admin' AND NOT NEW.is_approved THEN
        RAISE EXCEPTION 'User must be approved before being granted admin access' USING ERRCODE = '22023';
      END IF;
      IF OLD.access_level = 'admin' AND NEW.access_level <> 'admin' THEN
        IF NOT EXISTS (
          SELECT 1
          FROM public.profiles
          WHERE access_level = 'admin'
            AND is_approved = true
            AND id <> OLD.id
        ) THEN
          RAISE EXCEPTION 'Cannot remove the last administrator' USING ERRCODE = '22023';
        END IF;
      END IF;
    ELSIF NEW.access_level = 'admin' AND NOT NEW.is_approved THEN
      IF OLD.is_approved THEN
        RAISE EXCEPTION 'Cannot unapprove an administrator; revoke admin access first' USING ERRCODE = '22023';
      END IF;
    END IF;

    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
  END IF;

  -- Non-admin self-service edit rules
  IF NEW.access_level IS DISTINCT FROM OLD.access_level THEN
    RAISE EXCEPTION 'Unauthorized: cannot modify access_level' USING ERRCODE = '42501';
  END IF;
  IF NEW.is_approved IS DISTINCT FROM OLD.is_approved THEN
    RAISE EXCEPTION 'Unauthorized: cannot modify is_approved' USING ERRCODE = '42501';
  END IF;
  IF NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION 'Unauthorized: cannot modify email' USING ERRCODE = '42501';
  END IF;
  IF NEW.licenses IS DISTINCT FROM OLD.licenses
     AND current_setting('mmi.syncing_licenses', true) IS DISTINCT FROM 'true'
     AND (
       NOT public.is_approved_user(auth.uid()) OR EXISTS (
         SELECT 1
         FROM (
           SELECT key FROM jsonb_each(OLD.licenses)
           UNION
           SELECT key FROM jsonb_each(NEW.licenses)
         ) keys
         WHERE OLD.licenses->keys.key IS DISTINCT FROM NEW.licenses->keys.key
           AND NOT public.is_tool_responsible(auth.uid(), keys.key::bigint)
       )
     ) THEN
    RAISE EXCEPTION 'Unauthorized: cannot modify licenses' USING ERRCODE = '42501';
  END IF;
  IF NEW.projects IS DISTINCT FROM OLD.projects THEN
    RAISE EXCEPTION 'Unauthorized: cannot modify projects' USING ERRCODE = '42501';
  END IF;

  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_profile_update_rules() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_profiles_licenses_from_table()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_legacy jsonb;
  v_active jsonb;
  v_merged jsonb;
BEGIN
  IF current_setting('mmi.syncing_licenses', true) = 'true' THEN
    RETURN NULL;
  END IF;

  v_user_id := COALESCE(NEW.user_id, OLD.user_id);
  IF v_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  PERFORM set_config('mmi.syncing_licenses', 'true', true);

  -- Preserve any legacy unmapped tool keys stored on profiles.licenses.
  SELECT COALESCE(
    (
      SELECT jsonb_object_agg(x.key, x.value)
      FROM public.profiles p
      CROSS JOIN LATERAL jsonb_each(
        CASE WHEN jsonb_typeof(p.licenses) = 'object' THEN p.licenses ELSE '{}'::jsonb END
      ) x
      WHERE p.id = v_user_id
        AND NOT EXISTS (SELECT 1 FROM public.tools t WHERE t.id::text = x.key)
    ),
    '{}'::jsonb
  ) INTO v_legacy;

  SELECT COALESCE(
    jsonb_object_agg(utl.tool_id::text, to_jsonb(utl.level)),
    '{}'::jsonb
  )
  INTO v_active
  FROM public.user_tool_licenses utl
  WHERE utl.user_id = v_user_id;

  v_merged := COALESCE(v_legacy, '{}'::jsonb) || COALESCE(v_active, '{}'::jsonb);

  UPDATE public.profiles
  SET licenses = v_merged
  WHERE id = v_user_id
    AND licenses IS DISTINCT FROM v_merged;

  PERFORM set_config('mmi.syncing_licenses', 'false', true);
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_profiles_licenses_from_table() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER tr_sync_profiles_licenses
  AFTER INSERT OR UPDATE OR DELETE ON public.user_tool_licenses
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_profiles_licenses_from_table();

CREATE OR REPLACE FUNCTION public.sync_table_from_profiles_licenses()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('mmi.syncing_licenses', true) = 'true' THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.licenses IS NOT DISTINCT FROM OLD.licenses THEN
    RETURN NULL;
  END IF;

  PERFORM set_config('mmi.syncing_licenses', 'true', true);

  DELETE FROM public.user_tool_licenses utl
  WHERE utl.user_id = NEW.id
    AND NOT (COALESCE(NEW.licenses, '{}'::jsonb) ? utl.tool_id::text);

  INSERT INTO public.user_tool_licenses (user_id, tool_id, level, granted_at, expires_at, updated_at)
  SELECT
    NEW.id,
    x.key::bigint,
    x.value #>> '{}',
    now(),
    NULL,
    now()
  FROM jsonb_each(
    CASE WHEN jsonb_typeof(NEW.licenses) = 'object' THEN NEW.licenses ELSE '{}'::jsonb END
  ) x
  WHERE x.key ~ '^[0-9]+$'
    AND (x.value #>> '{}') IN ('level_1', 'level_2', 'level_3')
    AND EXISTS (SELECT 1 FROM public.tools t WHERE t.id = x.key::bigint)
  ON CONFLICT (user_id, tool_id) DO UPDATE SET
    level = EXCLUDED.level,
    updated_at = now()
  WHERE public.user_tool_licenses.level IS DISTINCT FROM EXCLUDED.level;

  PERFORM set_config('mmi.syncing_licenses', 'false', true);
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_table_from_profiles_licenses() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER tr_sync_table_from_profiles_licenses
  AFTER INSERT OR UPDATE OF licenses ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_table_from_profiles_licenses();

-- Effective access level factoring in expiration:
-- - Expired level_3 downgrades to level_2 (requires Tool Responsible confirmation)
-- - Expired level_2 blocks booking ('none')
-- - Expired level_1 remains 'level_1'
CREATE OR REPLACE FUNCTION public.get_effective_tool_access_level(
  p_user_id uuid,
  p_tool_id bigint
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row record;
  v_fallback text;
BEGIN
  IF p_user_id IS NULL OR p_tool_id IS NULL THEN
    RETURN 'none';
  END IF;

  IF auth.uid() IS NOT NULL
     AND auth.uid() <> p_user_id
     AND NOT public.is_approved_user(auth.uid()) THEN
    RAISE EXCEPTION 'Approved account required' USING ERRCODE = '42501';
  END IF;

  SELECT level, expires_at INTO v_row
  FROM public.user_tool_licenses
  WHERE user_id = p_user_id AND tool_id = p_tool_id;

  IF NOT FOUND THEN
    SELECT public.get_tool_access_level(licenses, p_tool_id) INTO v_fallback
    FROM public.profiles
    WHERE id = p_user_id;
    RETURN COALESCE(v_fallback, 'none');
  END IF;

  IF v_row.expires_at IS NOT NULL AND v_row.expires_at <= now() THEN
    IF v_row.level = 'level_3' THEN
      RETURN 'level_2';
    ELSIF v_row.level = 'level_2' THEN
      RETURN 'none';
    END IF;
  END IF;

  RETURN v_row.level;
END;
$$;

REVOKE ALL ON FUNCTION public.get_effective_tool_access_level(uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_effective_tool_access_level(uuid, bigint) TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_booking_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid := auth.uid();
  admin boolean;
  manager boolean;
  level text;
  profile public.profiles;
  tool public.tools;
BEGIN
  IF actor IS NULL THEN
    IF current_setting('role', true) IN ('anon', 'authenticated') THEN
      RAISE EXCEPTION 'Authenticated identity required' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  admin := public.is_admin(actor);
  IF NOT public.is_approved_user(actor) THEN
    RAISE EXCEPTION 'Approved account required' USING ERRCODE = '42501';
  END IF;

  manager := admin OR public.is_tool_responsible(actor, NEW.tool_id);
  IF TG_OP = 'UPDATE' AND (NEW.user_id <> OLD.user_id OR NEW.tool_id <> OLD.tool_id) THEN
    RAISE EXCEPTION 'Booking owner and tool are immutable' USING ERRCODE = '42501';
  END IF;
  IF NEW.user_id <> actor AND NOT manager THEN
    RAISE EXCEPTION 'Not booking owner' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO STRICT profile FROM public.profiles WHERE id = NEW.user_id;
  SELECT * INTO STRICT tool FROM public.tools WHERE id = NEW.tool_id;

  IF NOT admin AND tool.status <> 'up' THEN
    RAISE EXCEPTION 'Tool is unavailable' USING ERRCODE = '22023';
  END IF;
  IF NOT profile.is_approved AND NOT admin THEN
    RAISE EXCEPTION 'Booking owner is not approved' USING ERRCODE = '42501';
  END IF;

  level := public.get_effective_tool_access_level(NEW.user_id, NEW.tool_id);
  IF NOT admin AND tool.license_req AND level IN ('none', 'level_1') THEN
    RAISE EXCEPTION 'User lacks required booking license' USING ERRCODE = '42501';
  END IF;
  IF NOT admin AND cardinality(profile.projects) > 0 AND NOT NEW.project = ANY(profile.projects) THEN
    RAISE EXCEPTION 'Unassigned project' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NOT admin AND NEW.starts_at < now() - interval '5 minutes' THEN
      RAISE EXCEPTION 'Cannot book in the past' USING ERRCODE = '22023';
    END IF;
    NEW.status := CASE
      WHEN tool.license_req AND level = 'level_2' AND NOT admin THEN 'pending_approval'
      ELSE 'confirmed'
    END;
    NEW.confirmed_by := NULL;
    NEW.confirmed_at := NULL;
  ELSE
    IF NOT admin AND OLD.ends_at <= now() THEN
      RAISE EXCEPTION 'Cannot modify ended booking' USING ERRCODE = '42501';
    END IF;
    IF NOT admin AND OLD.starts_at <= now() THEN
      IF NEW.starts_at <> OLD.starts_at THEN
        RAISE EXCEPTION 'Cannot alter start time of ongoing booking' USING ERRCODE = '42501';
      END IF;
      IF NEW.ends_at <= now() THEN
        RAISE EXCEPTION 'Cannot end ongoing booking in the past' USING ERRCODE = '22023';
      END IF;
    ELSIF NOT admin AND NEW.starts_at < now() - interval '5 minutes' THEN
      RAISE EXCEPTION 'Cannot move booking into past' USING ERRCODE = '22023';
    END IF;

    IF NOT manager AND (
      NEW.status IS DISTINCT FROM OLD.status
      OR NEW.confirmed_by IS DISTINCT FROM OLD.confirmed_by
      OR NEW.confirmed_at IS DISTINCT FROM OLD.confirmed_at
    ) THEN
      RAISE EXCEPTION 'Only tool managers can review bookings' USING ERRCODE = '42501';
    END IF;

    IF NEW.starts_at <> OLD.starts_at OR NEW.ends_at <> OLD.ends_at OR NEW.project <> OLD.project THEN
      IF tool.license_req
         AND level = 'level_2'
         AND NOT manager
         AND current_setting('mmi.early_finish', true) IS DISTINCT FROM 'true' THEN
        NEW.status := 'pending_approval';
        NEW.confirmed_by := NULL;
        NEW.confirmed_at := NULL;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_booking_rules() FROM PUBLIC, anon, authenticated;

-- Additive RPC supporting explicit/default expiry while preserving the 3-arg set_user_tool_license signature.
CREATE OR REPLACE FUNCTION public.set_user_tool_license_with_expiry(
  p_user_id uuid,
  p_tool_id bigint,
  p_level text,
  p_expires_at timestamptz DEFAULT NULL,
  p_use_default_expiry boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_licenses jsonb;
  v_row public.user_tool_licenses;
  v_expires timestamptz;
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.is_approved_user(auth.uid())
     OR NOT (public.is_admin(auth.uid()) OR public.is_tool_responsible(auth.uid(), p_tool_id)) THEN
    RAISE EXCEPTION 'Tool manager required' USING ERRCODE = '42501';
  END IF;

  IF p_level IS NULL OR p_level NOT IN ('none', 'level_1', 'level_2', 'level_3') THEN
    RAISE EXCEPTION 'Invalid access level' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_level = 'none' THEN
    DELETE FROM public.user_tool_licenses
    WHERE user_id = p_user_id AND tool_id = p_tool_id;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.tools WHERE id = p_tool_id) THEN
      RAISE EXCEPTION 'Tool not found' USING ERRCODE = '22023';
    END IF;

    v_expires := COALESCE(
      p_expires_at,
      CASE WHEN p_level = 'level_3' AND p_use_default_expiry THEN now() + interval '1 year' ELSE NULL END
    );

    INSERT INTO public.user_tool_licenses (user_id, tool_id, level, granted_at, expires_at, granted_by, updated_at)
    VALUES (p_user_id, p_tool_id, p_level, now(), v_expires, auth.uid(), now())
    ON CONFLICT (user_id, tool_id) DO UPDATE SET
      level = EXCLUDED.level,
      granted_at = now(),
      expires_at = EXCLUDED.expires_at,
      granted_by = auth.uid(),
      updated_at = now()
    RETURNING * INTO v_row;
  END IF;

  SELECT p.licenses INTO v_licenses FROM public.profiles p WHERE p.id = p_user_id;

  RETURN jsonb_build_object(
    'licenses', COALESCE(v_licenses, '{}'::jsonb),
    'license', CASE WHEN p_level = 'none' THEN NULL ELSE to_jsonb(v_row) END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.set_user_tool_license(
  p_user_id uuid,
  p_tool_id bigint,
  p_level text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN public.set_user_tool_license_with_expiry(p_user_id, p_tool_id, p_level, NULL, true);
END;
$$;

REVOKE ALL ON FUNCTION public.set_user_tool_license_with_expiry(uuid, bigint, text, timestamptz, boolean), public.set_user_tool_license(uuid, bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_user_tool_license_with_expiry(uuid, bigint, text, timestamptz, boolean), public.set_user_tool_license(uuid, bigint, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.recertify_user_tool_license(
  p_user_id uuid,
  p_tool_id bigint,
  p_expires_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.user_tool_licenses;
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.is_approved_user(auth.uid())
     OR NOT (public.is_admin(auth.uid()) OR public.is_tool_responsible(auth.uid(), p_tool_id)) THEN
    RAISE EXCEPTION 'Tool manager required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.user_tool_licenses
  SET
    granted_at = now(),
    expires_at = COALESCE(p_expires_at, now() + interval '1 year'),
    granted_by = auth.uid(),
    updated_at = now()
  WHERE user_id = p_user_id AND tool_id = p_tool_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'License not found for user and tool' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object('license', to_jsonb(v_row));
END;
$$;

REVOKE ALL ON FUNCTION public.recertify_user_tool_license(uuid, bigint, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recertify_user_tool_license(uuid, bigint, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.approve_training_request(
  p_request_id bigint,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.training_requests;
BEGIN
  SELECT * INTO STRICT r FROM public.training_requests WHERE id = p_request_id FOR UPDATE;
  IF auth.uid() IS NULL
     OR NOT public.is_approved_user(auth.uid())
     OR NOT (public.is_admin(auth.uid()) OR public.is_tool_responsible(auth.uid(), r.tool_id)) THEN
    RAISE EXCEPTION 'Tool manager required' USING ERRCODE = '42501';
  END IF;
  IF r.status <> 'pending' THEN
    RAISE EXCEPTION 'Request already reviewed' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = r.user_id FOR UPDATE;

  -- Do not downgrade an existing supervised or independent license on training approval.
  INSERT INTO public.user_tool_licenses (user_id, tool_id, level, granted_at, expires_at, granted_by, updated_at)
  VALUES (r.user_id, r.tool_id, 'level_1', now(), NULL, auth.uid(), now())
  ON CONFLICT (user_id, tool_id) DO NOTHING;

  UPDATE public.training_requests
  SET status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), notes = left(p_notes, 2000)
  WHERE id = r.id;

  RETURN jsonb_build_object('success', true, 'request_id', r.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.edit_profile_assignment(
  p_user_id uuid,
  p_kind text,
  p_value text,
  p_add boolean
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.profiles;
  v_tool_id bigint;
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Admin required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO STRICT p FROM public.profiles WHERE id = p_user_id FOR UPDATE;

  IF p_kind = 'license' THEN
    IF p_value !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'Invalid assignment' USING ERRCODE = '22023';
    END IF;
    v_tool_id := p_value::bigint;
    IF p_add THEN
      IF NOT EXISTS (SELECT 1 FROM public.tools WHERE id = v_tool_id) THEN
        RAISE EXCEPTION 'Invalid assignment' USING ERRCODE = '22023';
      END IF;
      INSERT INTO public.user_tool_licenses (user_id, tool_id, level, granted_at, expires_at, granted_by, updated_at)
      VALUES (p_user_id, v_tool_id, 'level_3', now(), now() + interval '1 year', auth.uid(), now())
      ON CONFLICT (user_id, tool_id) DO UPDATE SET
        level = 'level_3',
        granted_at = now(),
        expires_at = EXCLUDED.expires_at,
        granted_by = auth.uid(),
        updated_at = now();
    ELSE
      DELETE FROM public.user_tool_licenses WHERE user_id = p_user_id AND tool_id = v_tool_id;
    END IF;
    SELECT * INTO STRICT p FROM public.profiles WHERE id = p_user_id;
    RETURN p;
  ELSIF p_kind = 'project' AND length(trim(p_value)) BETWEEN 1 AND 100 THEN
    IF p_add THEN
      p.projects := ARRAY(SELECT DISTINCT unnest(p.projects || ARRAY[trim(p_value)]));
    ELSE
      p.projects := array_remove(p.projects, p_value);
    END IF;
    UPDATE public.profiles SET projects = p.projects WHERE id = p_user_id RETURNING * INTO p;
    RETURN p;
  ELSE
    RAISE EXCEPTION 'Invalid assignment' USING ERRCODE = '22023';
  END IF;
END;
$$;


-- ============================================================================
-- SECTION B: Per-Tool Booking Quotas & Rules
-- ============================================================================

ALTER TABLE public.tools
  ADD COLUMN IF NOT EXISTS max_hours_per_booking numeric(5,2) CHECK (max_hours_per_booking IS NULL OR max_hours_per_booking > 0),
  ADD COLUMN IF NOT EXISTS max_advance_days integer CHECK (max_advance_days IS NULL OR max_advance_days >= 1),
  ADD COLUMN IF NOT EXISTS cooldown_minutes integer CHECK (cooldown_minutes IS NULL OR cooldown_minutes >= 0),
  ADD COLUMN IF NOT EXISTS turnaround_minutes integer CHECK (turnaround_minutes IS NULL OR turnaround_minutes >= 0);

CREATE OR REPLACE FUNCTION public.enforce_tool_booking_quotas(
  p_actor_id uuid,
  p_booking_user_id uuid,
  p_tool_id bigint,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_ignore_ids bigint[] DEFAULT '{}'
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_tool record;
  v_duration_hours numeric;
  v_start_date date;
  v_max_date date;
BEGIN
  IF p_actor_id IS NULL THEN
    RETURN;
  END IF;

  IF public.is_admin(p_actor_id) OR public.is_tool_responsible(p_actor_id, p_tool_id) THEN
    RETURN;
  END IF;

  SELECT
    max_hours_per_booking,
    max_advance_days,
    cooldown_minutes,
    turnaround_minutes
  INTO STRICT v_tool
  FROM public.tools
  WHERE id = p_tool_id;

  IF v_tool.max_hours_per_booking IS NOT NULL THEN
    v_duration_hours := EXTRACT(EPOCH FROM (p_ends_at - p_starts_at)) / 3600.0;
    IF v_duration_hours > v_tool.max_hours_per_booking THEN
      RAISE EXCEPTION 'Booking duration (% hours) exceeds the maximum of % hours per booking for this equipment',
        round(v_duration_hours, 2), v_tool.max_hours_per_booking
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_tool.max_advance_days IS NOT NULL THEN
    v_start_date := (p_starts_at AT TIME ZONE 'Europe/Vilnius')::date;
    v_max_date := (now() AT TIME ZONE 'Europe/Vilnius')::date + v_tool.max_advance_days;
    IF v_start_date > v_max_date THEN
      RAISE EXCEPTION 'Booking date (%) exceeds the maximum advance window of % days for this equipment',
        v_start_date, v_tool.max_advance_days
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_tool.cooldown_minutes IS NOT NULL AND v_tool.cooldown_minutes > 0 THEN
    IF EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.tool_id = p_tool_id
        AND b.user_id = p_booking_user_id
        AND b.status IN ('confirmed', 'pending_approval')
        AND NOT (b.id = ANY(COALESCE(p_ignore_ids, '{}'::bigint[])))
        AND tstzrange(
              b.starts_at - make_interval(mins => v_tool.cooldown_minutes),
              b.ends_at + make_interval(mins => v_tool.cooldown_minutes),
              '()'
            ) && tstzrange(p_starts_at, p_ends_at, '[)')
    ) THEN
      RAISE EXCEPTION 'Per-user cooldown requires at least % minutes between your bookings on this equipment',
        v_tool.cooldown_minutes
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_tool.turnaround_minutes IS NOT NULL AND v_tool.turnaround_minutes > 0 THEN
    IF EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.tool_id = p_tool_id
        AND b.status IN ('confirmed', 'pending_approval')
        AND NOT (b.id = ANY(COALESCE(p_ignore_ids, '{}'::bigint[])))
        AND tstzrange(
              b.starts_at - make_interval(mins => v_tool.turnaround_minutes),
              b.ends_at + make_interval(mins => v_tool.turnaround_minutes),
              '()'
            ) && tstzrange(p_starts_at, p_ends_at, '[)')
    ) THEN
      RAISE EXCEPTION 'Equipment turnaround requires at least % minutes between bookings on this equipment',
        v_tool.turnaround_minutes
        USING ERRCODE = '22023';
    END IF;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_tool_booking_quotas(uuid, uuid, bigint, timestamptz, timestamptz, bigint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enforce_tool_booking_quotas(uuid, uuid, bigint, timestamptz, timestamptz, bigint[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_bookings(p_ranges jsonb)
RETURNS SETOF public.bookings
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  item jsonb;
  r public.bookings;
  v_tool_id bigint;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_ranges) <> 'array' OR jsonb_array_length(p_ranges) NOT BETWEEN 1 AND 336 THEN
    RAISE EXCEPTION 'Invalid ranges' USING ERRCODE = '22023';
  END IF;

  -- Serialize concurrent quota/cooldown checks per tool in deterministic order.
  FOR v_tool_id IN
    SELECT DISTINCT (elem->>'tool_id')::bigint AS tid
    FROM jsonb_array_elements(p_ranges) elem
    ORDER BY tid
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('tool_quota:' || v_tool_id::text, 0));
  END LOOP;

  FOR item IN SELECT * FROM jsonb_array_elements(p_ranges) LOOP
    INSERT INTO public.bookings(tool_id, user_id, tool_name, user_name, project, date, time, end_time)
    VALUES(
      (item->>'tool_id')::bigint,
      auth.uid(),
      '',
      '',
      item->>'project',
      (item->>'date')::date,
      (item->>'time')::time,
      (item->>'end_time')::time
    )
    RETURNING * INTO r;

    PERFORM public.enforce_tool_booking_quotas(
      auth.uid(),
      r.user_id,
      r.tool_id,
      r.starts_at,
      r.ends_at,
      ARRAY[r.id]
    );

    RETURN NEXT r;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_booking_group(
  p_old_ids bigint[],
  p_date date,
  p_start_time time,
  p_end_time time,
  p_project text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  b public.bookings;
  result public.bookings;
  n integer;
BEGIN
  IF cardinality(p_old_ids) IS NULL
     OR cardinality(p_old_ids) = 0
     OR cardinality(p_old_ids) <> (SELECT count(DISTINCT x) FROM unnest(p_old_ids) x) THEN
    RAISE EXCEPTION 'Invalid booking IDs' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.bookings WHERE id = ANY(p_old_ids) ORDER BY id FOR UPDATE;
  SELECT count(*) INTO n FROM public.bookings WHERE id = ANY(p_old_ids);
  IF n <> cardinality(p_old_ids) THEN
    RAISE EXCEPTION 'Booking unavailable' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO b FROM public.bookings WHERE id = p_old_ids[1];
  IF EXISTS (
    SELECT 1 FROM public.bookings
    WHERE id = ANY(p_old_ids) AND (user_id <> b.user_id OR tool_id <> b.tool_id)
  ) THEN
    RAISE EXCEPTION 'Mixed booking group' USING ERRCODE = '22023';
  END IF;

  IF b.user_id <> auth.uid()
     AND NOT public.is_admin(auth.uid())
     AND NOT public.is_tool_responsible(auth.uid(), b.tool_id) THEN
    RAISE EXCEPTION 'Not owner' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('tool_quota:' || b.tool_id::text, 0));

  DELETE FROM public.bookings WHERE id = ANY(p_old_ids) AND id <> b.id;

  UPDATE public.bookings
  SET date = p_date, time = p_start_time, end_time = p_end_time, project = p_project
  WHERE id = b.id
  RETURNING * INTO result;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking update denied' USING ERRCODE = '42501';
  END IF;

  PERFORM public.enforce_tool_booking_quotas(
    auth.uid(),
    result.user_id,
    result.tool_id,
    result.starts_at,
    result.ends_at,
    ARRAY[result.id]
  );

  RETURN to_jsonb(result);
END;
$$;


-- ============================================================================
-- SECTION C: Slot Watch / Waitlist (slot_watches) & Targeted Notifications
-- ============================================================================

CREATE TABLE public.slot_watches (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tool_id bigint NOT NULL REFERENCES public.tools(id) ON DELETE CASCADE,
  watch_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, tool_id, watch_date)
);

CREATE INDEX idx_slot_watches_tool_date ON public.slot_watches (tool_id, watch_date);
CREATE INDEX idx_slot_watches_user_date ON public.slot_watches (user_id, watch_date);

ALTER TABLE public.slot_watches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.slot_watches FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.slot_watches FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE ON public.slot_watches TO authenticated;
GRANT USAGE ON SEQUENCE public.slot_watches_id_seq TO authenticated;

CREATE POLICY slot_watches_select
  ON public.slot_watches
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id OR public.is_admin((select auth.uid())));

CREATE POLICY slot_watches_insert
  ON public.slot_watches
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id AND public.is_approved_user((select auth.uid())));

CREATE POLICY slot_watches_delete
  ON public.slot_watches
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id OR public.is_admin((select auth.uid())));

CREATE OR REPLACE FUNCTION public.validate_slot_watch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tool public.tools;
  v_level text;
BEGIN
  IF NEW.watch_date < (now() AT TIME ZONE 'Europe/Vilnius')::date THEN
    RAISE EXCEPTION 'Cannot watch a past date' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO STRICT v_tool FROM public.tools WHERE id = NEW.tool_id;

  IF NOT public.is_admin(NEW.user_id) AND v_tool.license_req THEN
    v_level := public.get_effective_tool_access_level(NEW.user_id, NEW.tool_id);
    IF v_level NOT IN ('level_2', 'level_3') THEN
      RAISE EXCEPTION 'Bookable equipment license required to watch slots' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_slot_watch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER tr_validate_slot_watch
  BEFORE INSERT ON public.slot_watches
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_slot_watch();

ALTER TABLE public.cancellation_events
  ADD COLUMN IF NOT EXISTS notify_licensed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS event_type text NOT NULL DEFAULT 'cancellation'
    CHECK (event_type IN ('cancellation', 'early_release'));

-- Existing rows before this migration were created with p_notify_users = true.
UPDATE public.cancellation_events
SET notify_licensed = true
WHERE notify_licensed = false AND event_type = 'cancellation';

CREATE OR REPLACE FUNCTION public.cancel_booking(
  p_booking_id bigint,
  p_notify_users boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid;
  v_is_admin boolean;
  v_booking record;
  v_event_id uuid := NULL;
  v_has_watchers boolean := false;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  v_is_admin := public.is_admin(v_caller_id);

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_booking.user_id <> v_caller_id AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Unauthorized: cannot cancel another user booking' USING ERRCODE = '42501';
  END IF;

  IF v_booking.ends_at < now() AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Cannot cancel past bookings' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.slot_watches sw
    WHERE sw.tool_id = v_booking.tool_id
      AND sw.watch_date = v_booking.date
      AND sw.user_id <> v_caller_id
  ) INTO v_has_watchers;

  IF p_notify_users OR v_has_watchers THEN
    INSERT INTO public.cancellation_events (
      booking_id, tool_id, user_id, cancelled_by,
      tool_name, date, time, end_time,
      notify_licensed, event_type, created_at
    ) VALUES (
      v_booking.id, v_booking.tool_id, v_booking.user_id, v_caller_id,
      v_booking.tool_name, v_booking.date::text, v_booking.time::text, v_booking.end_time::text,
      COALESCE(p_notify_users, false), 'cancellation', timezone('utc'::text, now())
    )
    RETURNING id INTO v_event_id;
  END IF;

  DELETE FROM public.bookings WHERE id = p_booking_id;

  RETURN jsonb_build_object(
    'cancelled_id', p_booking_id,
    'cancellation_event_id', v_event_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.queue_cancellation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inserted integer := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.notify_licensed THEN
    PERFORM public.reserve_email_quota(NEW.booking_id);
  END IF;

  INSERT INTO public.notification_deliveries (event_id, recipient_id, email)
  SELECT DISTINCT ON (r.recipient_id)
    NEW.id,
    r.recipient_id,
    r.email
  FROM (
    -- 1. Active slot watchers for this (tool, date)
    SELECT p.id AS recipient_id, u.email
    FROM public.slot_watches sw
    JOIN public.profiles p ON p.id = sw.user_id
    JOIN auth.users u ON u.id = p.id
    JOIN public.tools t ON t.id = NEW.tool_id
    WHERE sw.tool_id = NEW.tool_id
      AND sw.watch_date = NEW.date::date
      AND p.is_approved
      AND p.id <> NEW.cancelled_by
      AND u.email IS NOT NULL
      AND (
        public.is_admin(p.id)
        OR NOT t.license_req
        OR public.get_effective_tool_access_level(p.id, NEW.tool_id) IN ('level_2', 'level_3')
      )

    UNION

    -- 2. Optional broadcast to all active licensed users
    SELECT p.id AS recipient_id, u.email
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
    WHERE NEW.notify_licensed = true
      AND p.is_approved
      AND p.id <> NEW.cancelled_by
      AND u.email IS NOT NULL
      AND public.get_effective_tool_access_level(p.id, NEW.tool_id) IN ('level_2', 'level_3')
  ) r
  ON CONFLICT (event_id, recipient_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    UPDATE public.cancellation_events
    SET notified = true, notified_at = now()
    WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;


-- ============================================================================
-- SECTION D: Finish Early RPC (finish_booking_early)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.enforce_booking_delete_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'Authenticated identity required' USING ERRCODE = '42501';
  END IF;

  v_caller_id := auth.uid();
  IF v_caller_id IS NULL OR public.is_admin(v_caller_id) THEN
    RETURN OLD;
  END IF;

  IF NOT public.is_approved_user(v_caller_id) THEN
    RAISE EXCEPTION 'Approved account required' USING ERRCODE = '42501';
  END IF;

  IF OLD.user_id <> v_caller_id AND NOT public.is_tool_responsible(v_caller_id, OLD.tool_id) THEN
    RAISE EXCEPTION 'Unauthorized: cannot delete another user booking' USING ERRCODE = '42501';
  END IF;

  IF OLD.starts_at <= now() AND current_setting('mmi.early_finish', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Cannot cancel a booking after its start' USING ERRCODE = '42501';
  END IF;

  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_booking_delete_rules() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.finish_booking_early(
  p_ids bigint[],
  p_notify_licensed boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid;
  v_count integer;
  v_first public.bookings;
  v_min_starts_at timestamptz;
  v_max_ends_at timestamptz;
  v_old_end_time time;
  v_new_ends_at timestamptz;
  v_new_end_time time;
  v_result public.bookings;
  v_has_watchers boolean := false;
  v_event_id uuid := NULL;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_approved_user(v_caller_id) THEN
    RAISE EXCEPTION 'Approved account required' USING ERRCODE = '42501';
  END IF;

  IF cardinality(p_ids) IS NULL
     OR cardinality(p_ids) = 0
     OR cardinality(p_ids) <> (SELECT count(DISTINCT x) FROM unnest(p_ids) x) THEN
    RAISE EXCEPTION 'Invalid booking IDs' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.bookings WHERE id = ANY(p_ids) ORDER BY id FOR UPDATE;
  SELECT count(*) INTO v_count FROM public.bookings WHERE id = ANY(p_ids);
  IF v_count <> cardinality(p_ids) THEN
    RAISE EXCEPTION 'Booking unavailable' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO STRICT v_first
  FROM public.bookings
  WHERE id = ANY(p_ids)
  ORDER BY starts_at ASC, id ASC
  LIMIT 1;

  IF EXISTS (
    SELECT 1 FROM public.bookings
    WHERE id = ANY(p_ids)
      AND (user_id <> v_first.user_id OR tool_id <> v_first.tool_id OR date <> v_first.date)
  ) THEN
    RAISE EXCEPTION 'Mixed booking group' USING ERRCODE = '22023';
  END IF;

  IF v_first.user_id <> v_caller_id
     AND NOT public.is_admin(v_caller_id)
     AND NOT public.is_tool_responsible(v_caller_id, v_first.tool_id) THEN
    RAISE EXCEPTION 'Unauthorized: cannot finish another user booking' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.bookings WHERE id = ANY(p_ids) AND status <> 'confirmed') THEN
    RAISE EXCEPTION 'Only confirmed in-progress bookings can be finished early' USING ERRCODE = '22023';
  END IF;

  SELECT min(starts_at), max(ends_at)
  INTO v_min_starts_at, v_max_ends_at
  FROM public.bookings
  WHERE id = ANY(p_ids);

  SELECT end_time INTO v_old_end_time
  FROM public.bookings
  WHERE id = ANY(p_ids)
  ORDER BY ends_at DESC
  LIMIT 1;

  IF NOT (v_min_starts_at <= now() AND v_max_ends_at > now()) THEN
    RAISE EXCEPTION 'Only active in-progress bookings can be finished early' USING ERRCODE = '22023';
  END IF;

  -- Round up to the next 30-minute boundary strictly after now(), at least 30m after start.
  v_new_ends_at := GREATEST(
    to_timestamp(floor(EXTRACT(EPOCH FROM now()) / 1800.0) * 1800.0 + 1800.0),
    v_min_starts_at + interval '30 minutes'
  );

  IF v_new_ends_at >= v_max_ends_at THEN
    RAISE EXCEPTION 'Booking is already in its final 30-minute slot' USING ERRCODE = '22023';
  END IF;

  v_new_end_time := (v_new_ends_at AT TIME ZONE 'Europe/Vilnius')::time;

  PERFORM set_config('mmi.early_finish', 'true', true);

  DELETE FROM public.bookings WHERE id = ANY(p_ids) AND id <> v_first.id;

  UPDATE public.bookings
  SET end_time = v_new_end_time
  WHERE id = v_first.id
  RETURNING * INTO v_result;

  SELECT EXISTS (
    SELECT 1
    FROM public.slot_watches sw
    WHERE sw.tool_id = v_first.tool_id
      AND sw.watch_date = v_first.date
      AND sw.user_id <> v_caller_id
  ) INTO v_has_watchers;

  IF p_notify_licensed OR v_has_watchers THEN
    INSERT INTO public.cancellation_events (
      booking_id, tool_id, user_id, cancelled_by,
      tool_name, date, time, end_time,
      notify_licensed, event_type, created_at
    ) VALUES (
      v_result.id, v_first.tool_id, v_first.user_id, v_caller_id,
      v_result.tool_name, v_first.date::text,
      to_char(v_new_end_time, 'HH24:MI'),
      to_char(v_old_end_time, 'HH24:MI'),
      COALESCE(p_notify_licensed, false),
      'early_release',
      timezone('utc'::text, now())
    )
    RETURNING id INTO v_event_id;
  END IF;

  PERFORM set_config('mmi.early_finish', 'false', true);

  RETURN jsonb_build_object(
    'booking', to_jsonb(v_result),
    'cancellation_event_id', v_event_id,
    'released_from', to_char(v_new_end_time, 'HH24:MI'),
    'released_until', to_char(v_old_end_time, 'HH24:MI')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.finish_booking_early(bigint[], boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finish_booking_early(bigint[], boolean) TO authenticated;
