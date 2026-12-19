-- ============================================================================
-- Automatically grant and enforce Level III access for Tool Responsibles
-- ============================================================================
-- A tool's primary_responsible_id or secondary_responsible_id should:
-- 1. Always resolve to effective 'level_3' access (non-expiring) for that tool.
-- 2. Receive a synced level_3 row (expires_at = NULL) in user_tool_licenses
--    whenever assigned on public.tools (plus backfill for existing tools).
-- 3. Be protected from downgrade/revocation while assigned as Tool Responsible.
--
-- Note: set_user_tool_license_with_expiry, recertify_user_tool_license, and
-- user_tool_licenses_select RLS already allow tool responsibles to view and
-- update other users' licenses for the tools they manage.

-- 1. Effective access level always returns 'level_3' for Tool Responsibles.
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

  IF public.is_tool_responsible(p_user_id, p_tool_id) THEN
    RETURN 'level_3';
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

-- 2. Keep user_tool_licenses synced with Level III (no expiry) when assigning Tool Responsibles.
CREATE OR REPLACE FUNCTION public.sync_tool_responsible_licenses()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
BEGIN
  FOR v_uid IN
    SELECT DISTINCT uid
    FROM unnest(ARRAY[NEW.primary_responsible_id, NEW.secondary_responsible_id]) AS uid
    WHERE uid IS NOT NULL
  LOOP
    INSERT INTO public.user_tool_licenses (user_id, tool_id, level, granted_at, expires_at, granted_by, updated_at)
    VALUES (v_uid, NEW.id, 'level_3', now(), NULL, auth.uid(), now())
    ON CONFLICT (user_id, tool_id) DO UPDATE SET
      level = 'level_3',
      expires_at = NULL,
      granted_by = COALESCE(auth.uid(), public.user_tool_licenses.granted_by),
      updated_at = now()
    WHERE public.user_tool_licenses.level IS DISTINCT FROM 'level_3'
       OR public.user_tool_licenses.expires_at IS NOT NULL;
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_tool_responsible_licenses() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tr_sync_tool_responsible_licenses ON public.tools;
CREATE TRIGGER tr_sync_tool_responsible_licenses
  AFTER INSERT OR UPDATE OF primary_responsible_id, secondary_responsible_id ON public.tools
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_tool_responsible_licenses();

-- Backfill existing tool responsibles so their persistent licenses match effective Level III.
INSERT INTO public.user_tool_licenses (user_id, tool_id, level, granted_at, expires_at, updated_at)
SELECT DISTINCT r.uid, t.id, 'level_3', now(), NULL::timestamptz, now()
FROM public.tools t
CROSS JOIN LATERAL unnest(ARRAY[t.primary_responsible_id, t.secondary_responsible_id]) AS r(uid)
WHERE r.uid IS NOT NULL
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = r.uid)
ON CONFLICT (user_id, tool_id) DO UPDATE SET
  level = 'level_3',
  expires_at = NULL,
  updated_at = now()
WHERE public.user_tool_licenses.level IS DISTINCT FROM 'level_3'
   OR public.user_tool_licenses.expires_at IS NOT NULL;

-- 3. Prevent downgrading/revoking a Tool Responsible's Level III license while assigned.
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
  v_is_target_responsible boolean;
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

  v_is_target_responsible := public.is_tool_responsible(p_user_id, p_tool_id);
  IF v_is_target_responsible AND p_level <> 'level_3' THEN
    RAISE EXCEPTION 'Tool responsible automatically holds Level III access; reassign tool responsibility first' USING ERRCODE = '22023';
  END IF;

  IF p_level = 'none' THEN
    DELETE FROM public.user_tool_licenses
    WHERE user_id = p_user_id AND tool_id = p_tool_id;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.tools WHERE id = p_tool_id) THEN
      RAISE EXCEPTION 'Tool not found' USING ERRCODE = '22023';
    END IF;

    IF v_is_target_responsible THEN
      v_expires := NULL;
    ELSE
      v_expires := COALESCE(
        p_expires_at,
        CASE WHEN p_level = 'level_3' AND p_use_default_expiry THEN now() + interval '1 year' ELSE NULL END
      );
    END IF;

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

REVOKE ALL ON FUNCTION public.set_user_tool_license_with_expiry(uuid, bigint, text, timestamptz, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_user_tool_license_with_expiry(uuid, bigint, text, timestamptz, boolean) TO authenticated;
