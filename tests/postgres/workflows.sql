BEGIN;
INSERT INTO auth.users(id,email) VALUES('11111111-1111-1111-1111-111111111111','smoke@example.com');
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM profiles WHERE id='11111111-1111-1111-1111-111111111111' AND NOT is_approved AND access_level='user') THEN RAISE EXCEPTION 'Signup contract failed'; END IF; END $$;
UPDATE profiles SET is_approved=true,licenses='{"1":"level_3"}' WHERE id='11111111-1111-1111-1111-111111111111';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
SELECT * FROM create_bookings(jsonb_build_array(jsonb_build_object('tool_id',1,'project','General','date',current_date+1,'time','10:00','end_time','11:00')));
SELECT update_booking_group(ARRAY[(SELECT id FROM bookings LIMIT 1)],current_date+1,'10:00','11:30','General');
SELECT cancel_booking_group(ARRAY(SELECT id FROM bookings),true);
DO $$ BEGIN IF EXISTS(SELECT 1 FROM bookings) THEN RAISE EXCEPTION 'Cancel failed'; END IF; END $$;

RESET ROLE;
SELECT set_config('request.jwt.claim.sub','',true);
INSERT INTO auth.users(id,email) VALUES('22222222-2222-2222-2222-222222222222','smoke-admin@example.com');
UPDATE profiles SET is_approved=true,access_level='admin' WHERE id='22222222-2222-2222-2222-222222222222';
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM user_tool_licenses WHERE user_id='11111111-1111-1111-1111-111111111111' AND tool_id=1 AND level='level_3') THEN RAISE EXCEPTION 'License backfill sync failed'; END IF; END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
SELECT set_user_tool_license('11111111-1111-1111-1111-111111111111',1,'level_3');

RESET ROLE;
SELECT set_config('request.jwt.claim.sub','',true);
UPDATE user_tool_licenses SET expires_at=now()-interval '1 day' WHERE user_id='11111111-1111-1111-1111-111111111111' AND tool_id=1;
DO $$ BEGIN IF get_effective_tool_access_level('11111111-1111-1111-1111-111111111111',1)<>'level_2' THEN RAISE EXCEPTION 'Expired level_3 downgrade failed'; END IF; END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
SELECT recertify_user_tool_license('11111111-1111-1111-1111-111111111111',1);
INSERT INTO slot_watches(user_id,tool_id,watch_date) VALUES('22222222-2222-2222-2222-222222222222',1,(now() AT TIME ZONE 'Europe/Vilnius')::date+2);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub','',true);
DO $$ BEGIN IF get_effective_tool_access_level('11111111-1111-1111-1111-111111111111',1)<>'level_3' THEN RAISE EXCEPTION 'Recertify failed'; END IF; END $$;
UPDATE tools SET max_hours_per_booking=2.0,max_advance_days=7,cooldown_minutes=60,turnaround_minutes=30 WHERE id=1;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
SELECT * FROM create_bookings(jsonb_build_array(jsonb_build_object('tool_id',1,'project','General','date',(now() AT TIME ZONE 'Europe/Vilnius')::date+2,'time','10:00','end_time','12:00')));
DO $$ BEGIN
  PERFORM * FROM create_bookings(jsonb_build_array(jsonb_build_object('tool_id',1,'project','General','date',(now() AT TIME ZONE 'Europe/Vilnius')::date+3,'time','10:00','end_time','12:30')));
  RAISE EXCEPTION 'Expected max_hours_per_booking quota rejection';
EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
END $$;
SELECT cancel_booking_group(ARRAY(SELECT id FROM bookings),false);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub','',true);
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM notification_deliveries nd JOIN cancellation_events ce ON ce.id=nd.event_id WHERE nd.recipient_id='22222222-2222-2222-2222-222222222222' AND ce.event_type='cancellation' AND NOT ce.notify_licensed) THEN RAISE EXCEPTION 'Watcher-only cancellation notification failed'; END IF; END $$;

DO $$
DECLARE
  v_anchor timestamptz := to_timestamp(floor(EXTRACT(EPOCH FROM now()) / 1800.0) * 1800.0);
  v_start timestamptz := CASE WHEN (v_anchor AT TIME ZONE 'Europe/Vilnius')::time < '01:00'::time THEN date_trunc('day', v_anchor AT TIME ZONE 'Europe/Vilnius') AT TIME ZONE 'Europe/Vilnius' ELSE v_anchor - interval '1 hour' END;
  v_end timestamptz := v_anchor + interval '2 hours';
  v_date date := (v_start AT TIME ZONE 'Europe/Vilnius')::date;
BEGIN
  INSERT INTO bookings(tool_id,user_id,tool_name,user_name,project,date,time,end_time,status)
  VALUES(1,'11111111-1111-1111-1111-111111111111','','','General',v_date,(v_start AT TIME ZONE 'Europe/Vilnius')::time,(v_end AT TIME ZONE 'Europe/Vilnius')::time,'confirmed');
  INSERT INTO slot_watches(user_id,tool_id,watch_date) VALUES('22222222-2222-2222-2222-222222222222',1,v_date) ON CONFLICT DO NOTHING;
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
SELECT finish_booking_early(ARRAY[(SELECT id FROM bookings WHERE user_id='11111111-1111-1111-1111-111111111111' LIMIT 1)],false);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub','',true);
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM cancellation_events WHERE event_type='early_release') THEN RAISE EXCEPTION 'Finish early event missing'; END IF; END $$;
ROLLBACK;
