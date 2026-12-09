-- ============================================================================
-- Allow booking the current ongoing 30-minute slot if it is free
-- ============================================================================
-- Previously, public.enforce_booking_rules() rejected INSERT and future-booking
-- UPDATE operations whenever NEW.starts_at < now() - interval '5 minutes',
-- preventing users from booking the current half-hour slot after :05 or :35
-- (e.g. booking 18:00-18:30 at 18:09), even though the frontend isSlotInPast()
-- allows booking any free slot whose end time is still in the future.
--
-- Align the database trigger with the 30-minute slot grid: allow bookings
-- starting at or after the beginning of the current 30-minute slot
-- (floored to the 30-minute boundary) as long as they end strictly after now().
-- Overlap exclusion constraints and per-tool quotas remain unchanged.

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
  current_slot_start timestamptz := to_timestamp(floor(EXTRACT(EPOCH FROM now()) / 1800.0) * 1800.0);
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
    IF NOT admin AND (NEW.starts_at < current_slot_start OR NEW.ends_at <= now()) THEN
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
    ELSIF NOT admin AND (NEW.starts_at < current_slot_start OR NEW.ends_at <= now()) THEN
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
