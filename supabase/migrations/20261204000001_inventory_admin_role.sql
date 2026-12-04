-- ==============================================================================
-- 20261204000001_inventory_admin_role.sql
-- Add Inventory Admin account sub-level (`profiles.is_inventory_admin`):
-- - Full Admins (including Super Admin) implicitly have Inventory Admin privileges.
-- - Inventory Admins can manage all inventory catalog items and lots (CRUD, CSV import,
--   restock/adjust, force-return), without full Admin access outside Inventory.
-- - Restricted item approval requests (`requires_approval = true`) remain governed
--   strictly by full Admins and item-specific Primary/Secondary Responsibles.
-- ==============================================================================

-- 1. Add is_inventory_admin flag to profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_inventory_admin boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_profiles_inventory_admin
  ON public.profiles (id)
  WHERE is_inventory_admin = true;

-- 2. Inventory Admin & Lot Management helper functions
CREATE OR REPLACE FUNCTION public.is_inventory_admin(p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RETURN false;
  END IF;
  IF public.is_admin(p_user_id) THEN
    RETURN true;
  END IF;
  RETURN EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = p_user_id
      AND is_inventory_admin = true
      AND is_approved = true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_inventory_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_inventory_admin(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.can_manage_inventory_lot(p_item_id bigint, p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user_id IS NULL OR p_item_id IS NULL THEN
    RETURN false;
  END IF;
  RETURN public.is_inventory_admin(p_user_id)
    OR public.is_inventory_responsible(p_item_id, p_user_id);
END;
$$;

REVOKE ALL ON FUNCTION public.can_manage_inventory_lot(bigint, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_inventory_lot(bigint, uuid) TO authenticated;

-- 3. Update Inventory RLS policies (catalog CRUD & lot CRUD)
-- Note: inventory_requests policies remain governed by is_inventory_responsible()
-- (full Admin + item Primary/Secondary Responsible only).
ALTER POLICY inventory_items_admin_write ON public.inventory_items
  USING (public.is_inventory_admin(auth.uid()))
  WITH CHECK (public.is_inventory_admin(auth.uid()));

ALTER POLICY inventory_lots_responsible_insert ON public.inventory_lots
  WITH CHECK (public.can_manage_inventory_lot(item_id, auth.uid()));

ALTER POLICY inventory_lots_responsible_update ON public.inventory_lots
  USING (public.can_manage_inventory_lot(item_id, auth.uid()))
  WITH CHECK (public.can_manage_inventory_lot(item_id, auth.uid()));

ALTER POLICY inventory_lots_responsible_delete ON public.inventory_lots
  USING (public.can_manage_inventory_lot(item_id, auth.uid()));

-- 4. Update Inventory RPCs for lot management (restock, force-return, withdraw from checked-out lot)
-- Note: withdraw_inventory_lot, checkout_inventory_lot, and review_inventory_request
-- continue to use is_inventory_responsible() for requires_approval bypass and request review.
CREATE OR REPLACE FUNCTION public._execute_inventory_withdraw(
  p_lot_id bigint,
  p_quantity numeric,
  p_user_id uuid,
  p_performed_by uuid,
  p_project text,
  p_booking_id bigint,
  p_notes text,
  p_from_reserve boolean
)
RETURNS public.inventory_lots
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lot public.inventory_lots;
  v_item public.inventory_items;
  v_new_active numeric;
  v_new_reserve numeric;
  v_new_status text;
  v_opened_at date;
  v_project text;
BEGIN
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Withdrawal quantity must be positive' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_lot FROM public.inventory_lots WHERE id = p_lot_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inventory lot not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_item FROM public.inventory_items WHERE id = v_lot.item_id;
  IF NOT FOUND OR v_item.is_archived THEN
    RAISE EXCEPTION 'Inventory item is unavailable or archived' USING ERRCODE = '22023';
  END IF;

  IF v_lot.status IN ('depleted', 'disposed') THEN
    RAISE EXCEPTION 'Cannot withdraw from a % lot', v_lot.status USING ERRCODE = '22023';
  END IF;

  IF v_lot.status = 'checked_out' AND v_lot.checked_out_by IS DISTINCT FROM p_user_id AND NOT public.can_manage_inventory_lot(v_item.id, p_performed_by) THEN
    RAISE EXCEPTION 'This lot is currently checked out to another user' USING ERRCODE = '42501';
  END IF;

  v_new_active := v_lot.quantity_remaining;
  v_new_reserve := v_lot.reserve_quantity;
  v_opened_at := v_lot.opened_at;

  IF COALESCE(p_from_reserve, false) THEN
    IF v_lot.reserve_quantity < p_quantity THEN
      RAISE EXCEPTION 'Insufficient reserve stock (available: % %)', v_lot.reserve_quantity, v_item.unit USING ERRCODE = '22023';
    END IF;
    v_new_reserve := v_lot.reserve_quantity - p_quantity;
  ELSE
    IF v_lot.quantity_remaining < p_quantity THEN
      RAISE EXCEPTION 'Insufficient active stock (available: % %)', v_lot.quantity_remaining, v_item.unit USING ERRCODE = '22023';
    END IF;
    v_new_active := v_lot.quantity_remaining - p_quantity;
    IF v_lot.status = 'sealed' THEN
      v_opened_at := COALESCE(v_lot.opened_at, CURRENT_DATE);
    END IF;
  END IF;

  IF v_lot.status = 'checked_out' THEN
    v_new_status := 'checked_out';
  ELSIF v_new_active = 0 AND v_new_reserve = 0 THEN
    v_new_status := 'depleted';
  ELSIF v_lot.status = 'sealed' AND NOT COALESCE(p_from_reserve, false) THEN
    v_new_status := 'open';
  ELSE
    v_new_status := v_lot.status;
  END IF;

  UPDATE public.inventory_lots
  SET
    quantity_remaining = v_new_active,
    reserve_quantity = v_new_reserve,
    status = v_new_status,
    opened_at = v_opened_at
  WHERE id = v_lot.id
  RETURNING * INTO v_lot;

  v_project := COALESCE(NULLIF(btrim(p_project), ''), 'General');

  INSERT INTO public.inventory_transactions (
    item_id, lot_id, action, quantity_delta, balance_after, unit,
    user_id, performed_by, project, booking_id, notes
  ) VALUES (
    v_item.id,
    v_lot.id,
    'withdraw',
    -p_quantity,
    v_new_active + v_new_reserve,
    v_item.unit,
    p_user_id,
    p_performed_by,
    v_project,
    p_booking_id,
    NULLIF(btrim(p_notes), '')
  );

  RETURN v_lot;
END;
$$;

REVOKE ALL ON FUNCTION public._execute_inventory_withdraw(bigint, numeric, uuid, uuid, text, bigint, text, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.return_inventory_lot(
  p_lot_id bigint,
  p_quantity_remaining numeric DEFAULT NULL,
  p_mark_depleted boolean DEFAULT false,
  p_notes text DEFAULT NULL
)
RETURNS public.inventory_lots
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_lot public.inventory_lots;
  v_item public.inventory_items;
  v_holder uuid;
  v_project text;
  v_new_qty numeric;
  v_delta numeric := 0;
  v_new_status text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_approved_user(v_actor) THEN
    RAISE EXCEPTION 'Approved account required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_lot FROM public.inventory_lots WHERE id = p_lot_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inventory lot not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_item FROM public.inventory_items WHERE id = v_lot.item_id;

  IF v_lot.status <> 'checked_out' THEN
    RAISE EXCEPTION 'This lot is not currently checked out' USING ERRCODE = '22023';
  END IF;

  IF v_lot.checked_out_by IS DISTINCT FROM v_actor AND NOT public.can_manage_inventory_lot(v_item.id, v_actor) THEN
    RAISE EXCEPTION 'Only the holder, responsible person, inventory admin, or admin can return this lot' USING ERRCODE = '42501';
  END IF;

  v_holder := v_lot.checked_out_by;
  v_project := COALESCE(v_lot.checked_out_project, 'General');

  IF COALESCE(p_mark_depleted, false) THEN
    v_new_qty := 0;
    v_delta := -v_lot.quantity_remaining;
    v_new_status := CASE WHEN v_lot.reserve_quantity = 0 THEN 'depleted' ELSE 'open' END;
  ELSIF p_quantity_remaining IS NOT NULL THEN
    IF p_quantity_remaining < 0 THEN
      RAISE EXCEPTION 'Remaining quantity cannot be negative' USING ERRCODE = '22023';
    END IF;
    v_new_qty := p_quantity_remaining;
    v_delta := p_quantity_remaining - v_lot.quantity_remaining;
    v_new_status := CASE
      WHEN p_quantity_remaining = 0 AND v_lot.reserve_quantity = 0 THEN 'depleted'
      WHEN v_lot.expires_at IS NOT NULL AND v_lot.expires_at < CURRENT_DATE THEN 'expired'
      ELSE 'open'
    END;
  ELSE
    v_new_qty := v_lot.quantity_remaining;
    v_delta := 0;
    v_new_status := CASE
      WHEN v_lot.expires_at IS NOT NULL AND v_lot.expires_at < CURRENT_DATE THEN 'expired'
      ELSE 'open'
    END;
  END IF;

  UPDATE public.inventory_lots
  SET
    quantity_remaining = v_new_qty,
    status = v_new_status,
    checked_out_by = NULL,
    checked_out_at = NULL,
    checked_out_project = NULL,
    expected_return_date = NULL
  WHERE id = v_lot.id
  RETURNING * INTO v_lot;

  INSERT INTO public.inventory_transactions (
    item_id, lot_id, action, quantity_delta, balance_after, unit,
    user_id, performed_by, project, notes
  ) VALUES (
    v_item.id,
    v_lot.id,
    'return',
    v_delta,
    v_lot.quantity_remaining + v_lot.reserve_quantity,
    v_item.unit,
    v_holder,
    v_actor,
    v_project,
    NULLIF(btrim(p_notes), '')
  );

  RETURN v_lot;
END;
$$;

REVOKE ALL ON FUNCTION public.return_inventory_lot(bigint, numeric, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.return_inventory_lot(bigint, numeric, boolean, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.restock_inventory_lot(
  p_lot_id bigint,
  p_quantity_delta numeric DEFAULT 0,
  p_reserve_delta numeric DEFAULT 0,
  p_notes text DEFAULT NULL
)
RETURNS public.inventory_lots
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_lot public.inventory_lots;
  v_item public.inventory_items;
  v_q_delta numeric := COALESCE(p_quantity_delta, 0);
  v_r_delta numeric := COALESCE(p_reserve_delta, 0);
  v_new_active numeric;
  v_new_reserve numeric;
  v_new_status text;
  v_action text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_lot FROM public.inventory_lots WHERE id = p_lot_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inventory lot not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_item FROM public.inventory_items WHERE id = v_lot.item_id;
  IF NOT public.can_manage_inventory_lot(v_item.id, v_actor) THEN
    RAISE EXCEPTION 'Only an administrator, inventory admin, or item responsible can restock or adjust lots' USING ERRCODE = '42501';
  END IF;

  IF v_q_delta = 0 AND v_r_delta = 0 THEN
    RAISE EXCEPTION 'At least one quantity delta must be non-zero' USING ERRCODE = '22023';
  END IF;

  v_new_active := v_lot.quantity_remaining + v_q_delta;
  v_new_reserve := v_lot.reserve_quantity + v_r_delta;

  IF v_new_active < 0 OR v_new_reserve < 0 THEN
    RAISE EXCEPTION 'Stock quantities cannot become negative' USING ERRCODE = '22023';
  END IF;

  IF v_lot.status = 'checked_out' THEN
    v_new_status := 'checked_out';
  ELSIF v_new_active = 0 AND v_new_reserve = 0 THEN
    v_new_status := 'depleted';
  ELSIF v_lot.status = 'depleted' THEN
    v_new_status := CASE WHEN v_lot.opened_at IS NULL AND v_new_active = 0 THEN 'sealed' ELSE 'open' END;
  ELSE
    v_new_status := v_lot.status;
  END IF;

  UPDATE public.inventory_lots
  SET
    quantity_remaining = v_new_active,
    reserve_quantity = v_new_reserve,
    status = v_new_status
  WHERE id = v_lot.id
  RETURNING * INTO v_lot;

  v_action := CASE WHEN (v_q_delta + v_r_delta) > 0 THEN 'restock' ELSE 'adjust' END;

  INSERT INTO public.inventory_transactions (
    item_id, lot_id, action, quantity_delta, balance_after, unit,
    user_id, performed_by, project, notes
  ) VALUES (
    v_item.id,
    v_lot.id,
    v_action,
    v_q_delta + v_r_delta,
    v_new_active + v_new_reserve,
    v_item.unit,
    v_actor,
    v_actor,
    COALESCE(NULLIF(btrim(v_lot.funding_project), ''), 'General'),
    NULLIF(btrim(p_notes), '')
  );

  RETURN v_lot;
END;
$$;

REVOKE ALL ON FUNCTION public.restock_inventory_lot(bigint, numeric, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restock_inventory_lot(bigint, numeric, numeric, text) TO authenticated;

-- 5. Enforce is_inventory_admin invariants in profile update trigger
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

    IF NEW.is_inventory_admin IS DISTINCT FROM OLD.is_inventory_admin THEN
      IF OLD.id = auth.uid() THEN
        RAISE EXCEPTION 'Unauthorized: cannot modify your own is_inventory_admin' USING ERRCODE = '42501';
      END IF;
      IF NEW.is_inventory_admin AND NOT NEW.is_approved THEN
        RAISE EXCEPTION 'User must be approved before being granted inventory admin access' USING ERRCODE = '22023';
      END IF;
      IF NEW.is_inventory_admin AND NEW.access_level = 'admin' THEN
        RAISE EXCEPTION 'Administrators already have inventory admin access' USING ERRCODE = '22023';
      END IF;
    ELSIF NEW.is_inventory_admin AND NOT NEW.is_approved THEN
      IF OLD.is_approved THEN
        RAISE EXCEPTION 'Cannot unapprove an inventory administrator; revoke inventory admin access first' USING ERRCODE = '22023';
      END IF;
    END IF;

    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
  END IF;

  -- Non-admin self-service edit rules
  IF NEW.access_level IS DISTINCT FROM OLD.access_level THEN
    RAISE EXCEPTION 'Unauthorized: cannot modify access_level' USING ERRCODE = '42501';
  END IF;
  IF NEW.is_inventory_admin IS DISTINCT FROM OLD.is_inventory_admin THEN
    RAISE EXCEPTION 'Unauthorized: cannot modify is_inventory_admin' USING ERRCODE = '42501';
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

-- 6. Update set_user_access_level so promoting/demoting Admin normalizes is_inventory_admin = false
CREATE OR REPLACE FUNCTION public.set_user_access_level(
  p_user_id uuid,
  p_access_level text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid;
  v_target public.profiles;
  v_other_admin_exists boolean;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL OR NOT public.is_approved_user(v_caller_id) OR NOT public.is_admin(v_caller_id) THEN
    RAISE EXCEPTION 'Admin required' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Target user is required' USING ERRCODE = '22023';
  END IF;

  IF p_access_level IS NULL OR p_access_level NOT IN ('user', 'admin') THEN
    RAISE EXCEPTION 'Invalid access level. Must be user or admin' USING ERRCODE = '22023';
  END IF;

  -- Lock target user and all approved admins in deterministic order to prevent concurrent last-admin removal.
  PERFORM 1
  FROM public.profiles
  WHERE id = p_user_id OR (access_level = 'admin' AND is_approved = true)
  ORDER BY id
  FOR UPDATE;

  SELECT * INTO v_target
  FROM public.profiles
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_target.is_super_admin THEN
    RAISE EXCEPTION 'Unauthorized: super-admin privileges cannot be revoked' USING ERRCODE = '42501';
  END IF;

  IF p_user_id = v_caller_id THEN
    RAISE EXCEPTION 'Cannot change your own access level' USING ERRCODE = '42501';
  END IF;

  IF p_access_level = 'admin' AND NOT v_target.is_approved THEN
    RAISE EXCEPTION 'User must be approved before being granted admin access' USING ERRCODE = '22023';
  END IF;

  IF v_target.access_level = 'admin' AND p_access_level <> 'admin' THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE access_level = 'admin'
        AND is_approved = true
        AND id <> p_user_id
    ) INTO v_other_admin_exists;

    IF NOT v_other_admin_exists THEN
      RAISE EXCEPTION 'Cannot remove the last administrator' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_target.access_level IS DISTINCT FROM p_access_level OR v_target.is_inventory_admin THEN
    UPDATE public.profiles
    SET
      access_level = p_access_level,
      is_inventory_admin = false
    WHERE id = p_user_id
    RETURNING * INTO v_target;
  END IF;

  RETURN jsonb_build_object(
    'id', v_target.id,
    'access_level', v_target.access_level,
    'is_approved', v_target.is_approved,
    'is_super_admin', v_target.is_super_admin,
    'is_inventory_admin', v_target.is_inventory_admin
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_user_access_level(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_access_level(uuid, text) TO authenticated;

-- 7. Dedicated RPC for approved full Admins to grant/revoke Inventory Admin
CREATE OR REPLACE FUNCTION public.set_user_inventory_admin(
  p_user_id uuid,
  p_is_inventory_admin boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid;
  v_target public.profiles;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL OR NOT public.is_approved_user(v_caller_id) OR NOT public.is_admin(v_caller_id) THEN
    RAISE EXCEPTION 'Admin required' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Target user is required' USING ERRCODE = '22023';
  END IF;

  IF p_is_inventory_admin IS NULL THEN
    RAISE EXCEPTION 'Inventory admin flag is required' USING ERRCODE = '22023';
  END IF;

  IF p_user_id = v_caller_id THEN
    RAISE EXCEPTION 'Cannot change your own inventory admin status' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_target
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_target.is_super_admin OR v_target.access_level = 'admin' THEN
    RAISE EXCEPTION 'Administrators already have inventory admin access' USING ERRCODE = '22023';
  END IF;

  IF p_is_inventory_admin AND NOT v_target.is_approved THEN
    RAISE EXCEPTION 'User must be approved before being granted inventory admin access' USING ERRCODE = '22023';
  END IF;

  IF v_target.is_inventory_admin IS DISTINCT FROM p_is_inventory_admin THEN
    UPDATE public.profiles
    SET is_inventory_admin = p_is_inventory_admin
    WHERE id = p_user_id
    RETURNING * INTO v_target;
  END IF;

  RETURN jsonb_build_object(
    'id', v_target.id,
    'access_level', v_target.access_level,
    'is_approved', v_target.is_approved,
    'is_super_admin', v_target.is_super_admin,
    'is_inventory_admin', v_target.is_inventory_admin
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_user_inventory_admin(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_inventory_admin(uuid, boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';
