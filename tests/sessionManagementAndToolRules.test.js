import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setup } from './support/database.js';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const C = '33333333-3333-3333-3333-333333333333';
const D = '44444444-4444-4444-4444-444444444444';

async function actor(db, id, role = 'authenticated') {
  await db.exec('RESET ROLE');
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [id || '']);
  await db.exec('SET ROLE ' + role);
}

/**
 * Computes a 2-row active booking window anchored on today's Europe/Vilnius date
 * relative to DB now(), aligned to 30-minute boundaries with >= 2 hours remaining.
 */
async function buildActiveGroupWindow(db) {
  const { rows: [w] } = await db.query(`
    WITH base AS (
      SELECT to_timestamp(floor(EXTRACT(EPOCH FROM now()) / 1800.0) * 1800.0) AS anchor
    ),
    pts AS (
      SELECT
        anchor,
        CASE
          WHEN (anchor AT TIME ZONE 'Europe/Vilnius')::time < '01:00'::time
            THEN (date_trunc('day', anchor AT TIME ZONE 'Europe/Vilnius') AT TIME ZONE 'Europe/Vilnius')
          ELSE anchor - interval '1 hour'
        END AS start1,
        anchor + interval '1 hour' AS split_at,
        anchor + interval '2 hours' AS end2,
        anchor + interval '30 minutes' AS expected_new_end
      FROM base
    )
    SELECT
      (start1 AT TIME ZONE 'Europe/Vilnius')::date::text AS booking_date,
      (split_at AT TIME ZONE 'Europe/Vilnius')::date::text AS t2_date,
      to_char((start1 AT TIME ZONE 'Europe/Vilnius')::time, 'HH24:MI') AS t1_start,
      to_char((split_at AT TIME ZONE 'Europe/Vilnius')::time, 'HH24:MI') AS t1_end,
      to_char((split_at AT TIME ZONE 'Europe/Vilnius')::time, 'HH24:MI') AS t2_start,
      to_char((end2 AT TIME ZONE 'Europe/Vilnius')::time, 'HH24:MI') AS t2_end,
      to_char((expected_new_end AT TIME ZONE 'Europe/Vilnius')::time, 'HH24:MI') AS expected_new_end_time,
      expected_new_end,
      (expected_new_end AT TIME ZONE 'Europe/Vilnius')::date::text AS freed_date,
      end2 AS expected_old_end,
      to_char((anchor AT TIME ZONE 'Europe/Vilnius')::time, 'HH24:MI') AS anchor_time,
      to_char(((anchor + interval '30 minutes') AT TIME ZONE 'Europe/Vilnius')::time, 'HH24:MI') AS anchor_plus_30,
      to_char(((anchor + interval '1 hour') AT TIME ZONE 'Europe/Vilnius')::time, 'HH24:MI') AS future_start,
      to_char(((anchor + interval '3 hours') AT TIME ZONE 'Europe/Vilnius')::time, 'HH24:MI') AS future_end,
      ((anchor + interval '1 hour') AT TIME ZONE 'Europe/Vilnius')::date::text AS future_date,
      (anchor AT TIME ZONE 'Europe/Vilnius')::date::text AS anchor_date
    FROM pts
  `);
  return w;
}

test('Finish Early (finish_booking_early): rounds up, collapses group, frees slot, enforces guards, preserves Level II confirmation, and notifies watchers/licensed', async (t) => {
  const db = await setup();
  t.after(() => db.close());

  await db.query(
    `INSERT INTO auth.users(id, email) VALUES
      ($1, 'owner@example.com'),
      ($2, 'watcher@example.com'),
      ($3, 'licensed@example.com'),
      ($4, 'level1@example.com')`,
    [A, B, C, D]
  );
  await db.query(
    `UPDATE profiles SET is_approved = true, licenses = jsonb_build_object('1', 'level_3') WHERE id IN ($1, $2, $3)`,
    [A, B, C]
  );
  await db.query(
    `UPDATE profiles SET is_approved = true, licenses = jsonb_build_object('1', 'level_1') WHERE id = $1`,
    [D]
  );

  const w = await buildActiveGroupWindow(db);

  // Watcher B watches tool 1 on booking_date
  await actor(db, B);
  await db.query(
    `INSERT INTO slot_watches(user_id, tool_id, watch_date) VALUES ($1, 1, $2::date)`,
    [B, w.booking_date]
  );

  // Seed an active confirmed booking group for A on tool 1 (2 rows when split_at stays on same Vilnius date)
  await actor(db, null, 'none');
  const canSplitSameDay = w.t2_date === w.booking_date;
  const row1 = (await db.query(
    `INSERT INTO bookings(tool_id, user_id, tool_name, user_name, project, date, time, end_time, status)
     VALUES (1, $1, '', '', 'General', $2::date, $3::time, $4::time, 'confirmed') RETURNING *`,
    [A, w.booking_date, w.t1_start, canSplitSameDay ? w.t1_end : w.t2_end]
  )).rows[0];
  const groupIds = [row1.id];
  if (canSplitSameDay) {
    const row2 = (await db.query(
      `INSERT INTO bookings(tool_id, user_id, tool_name, user_name, project, date, time, end_time, status)
       VALUES (1, $1, '', '', 'General', $2::date, $3::time, $4::time, 'confirmed') RETURNING *`,
      [A, w.booking_date, w.t2_start, w.t2_end]
    )).rows[0];
    groupIds.push(row2.id);
  }

  // Unauthorized third user C cannot finish A's booking early
  await actor(db, C);
  await assert.rejects(
    db.query('SELECT finish_booking_early($1, false)', [groupIds]),
    /Unauthorized: cannot finish another user booking/
  );

  // Owner A finishes early with p_notify_licensed = false -> notifies watcher B only
  await actor(db, A);
  const res = (await db.query(
    'SELECT finish_booking_early($1, false) AS r',
    [groupIds]
  )).rows[0].r;

  assert.equal(res.released_from, w.expected_new_end_time);
  assert.equal(res.released_until, w.t2_end);
  assert.equal(res.booking.id, row1.id);
  assert.equal(res.booking.end_time.slice(0, 5), w.expected_new_end_time);
  assert.equal(
    new Date(res.booking.ends_at).getTime(),
    new Date(w.expected_new_end).getTime()
  );
  assert.ok(res.cancellation_event_id, 'Expected early_release event for active watcher');

  // Multi-row group collapsed to 1 row
  const remainingRows = (await db.query('SELECT * FROM bookings WHERE user_id = $1', [A])).rows;
  assert.equal(remainingRows.length, 1);
  assert.equal(remainingRows[0].id, row1.id);

  // Check early_release cancellation_events row & watcher-only notification_deliveries
  await actor(db, null, 'none');
  const ev1 = (await db.query(
    'SELECT * FROM cancellation_events WHERE id = $1',
    [res.cancellation_event_id]
  )).rows[0];
  assert.equal(ev1.event_type, 'early_release');
  assert.equal(ev1.notify_licensed, false);
  assert.equal(ev1.time, w.expected_new_end_time);
  assert.equal(ev1.end_time, w.t2_end);

  const deliv1 = (await db.query(
    'SELECT recipient_id FROM notification_deliveries WHERE event_id = $1 ORDER BY recipient_id',
    [res.cancellation_event_id]
  )).rows.map(r => r.recipient_id);
  assert.deepEqual(deliv1, [B]);

  // Another user C can immediately book the freed remaining window
  await actor(db, C);
  const freedBookings = (await db.query(
    'SELECT * FROM create_bookings($1)',
    [JSON.stringify([{
      tool_id: 1,
      project: 'General',
      date: w.freed_date,
      time: res.released_from,
      end_time: res.released_until
    }])]
  )).rows;
  assert.equal(freedBookings.length, 1);
  assert.equal(
    new Date(freedBookings[0].starts_at).getTime(),
    new Date(w.expected_new_end).getTime()
  );
  assert.equal(
    new Date(freedBookings[0].ends_at).getTime(),
    new Date(w.expected_old_end).getTime()
  );

  // Clean up bookings for remaining guard tests
  await actor(db, null, 'none');
  await db.query('DELETE FROM bookings');

  // Guard: already in final 30-minute slot -> rejected
  const finalSlot = (await db.query(
    `INSERT INTO bookings(tool_id, user_id, tool_name, user_name, project, date, time, end_time, status)
     VALUES (1, $1, '', '', 'General', $2::date, $3::time, $4::time, 'confirmed') RETURNING id`,
    [A, w.anchor_date, w.anchor_time, w.anchor_plus_30]
  )).rows[0];
  await actor(db, A);
  await assert.rejects(
    db.query('SELECT finish_booking_early($1, false)', [[finalSlot.id]]),
    /final 30-minute slot/
  );

  // Guard: booking not yet started -> rejected
  await actor(db, null, 'none');
  const futureBooking = (await db.query(
    `INSERT INTO bookings(tool_id, user_id, tool_name, user_name, project, date, time, end_time, status)
     VALUES (2, $1, '', '', 'General', $2::date, $3::time, $4::time, 'confirmed') RETURNING id`,
    [A, w.future_date, w.future_start, w.future_end]
  )).rows[0];
  await actor(db, A);
  await assert.rejects(
    db.query('SELECT finish_booking_early($1, false)', [[futureBooking.id]]),
    /Only active in-progress bookings can be finished early/
  );

  // Guard: status = 'pending_approval' -> rejected (use tool 3 to avoid overlap with futureBooking on tool 2)
  await actor(db, null, 'none');
  const pendingBooking = (await db.query(
    `INSERT INTO bookings(tool_id, user_id, tool_name, user_name, project, date, time, end_time, status)
     VALUES (3, $1, '', '', 'General', $2::date, $3::time, $4::time, 'pending_approval') RETURNING id`,
    [A, w.booking_date, w.t1_start, w.t2_end]
  )).rows[0];
  await actor(db, A);
  await assert.rejects(
    db.query('SELECT finish_booking_early($1, false)', [[pendingBooking.id]]),
    /Only confirmed in-progress bookings can be finished early/
  );

  // Level II user preserves status = 'confirmed' when finishing their own confirmed active booking early,
  // and p_notify_licensed = true notifies watchers + licensed users (excluding caller A & level_1 D)
  await actor(db, null, 'none');
  await db.query('DELETE FROM bookings');
  await db.query(
    `UPDATE user_tool_licenses SET level = 'level_2' WHERE user_id = $1 AND tool_id = 1`,
    [A]
  );
  const lvl2Booking = (await db.query(
    `INSERT INTO bookings(tool_id, user_id, tool_name, user_name, project, date, time, end_time, status, confirmed_by, confirmed_at)
     VALUES (1, $1, '', '', 'General', $2::date, $3::time, $4::time, 'confirmed', $5::uuid, now()) RETURNING id`,
    [A, w.booking_date, w.t1_start, w.t2_end, B]
  )).rows[0].id;

  await actor(db, A);
  const lvl2Res = (await db.query(
    'SELECT finish_booking_early($1, true) AS r',
    [[lvl2Booking]]
  )).rows[0].r;

  assert.equal(lvl2Res.booking.status, 'confirmed');
  assert.equal(lvl2Res.booking.confirmed_by, B);
  assert.ok(lvl2Res.cancellation_event_id);

  await actor(db, null, 'none');
  const ev2 = (await db.query(
    'SELECT * FROM cancellation_events WHERE id = $1',
    [lvl2Res.cancellation_event_id]
  )).rows[0];
  assert.equal(ev2.event_type, 'early_release');
  assert.equal(ev2.notify_licensed, true);

  const deliv2 = (await db.query(
    'SELECT recipient_id FROM notification_deliveries WHERE event_id = $1 ORDER BY recipient_id',
    [lvl2Res.cancellation_event_id]
  )).rows.map(r => r.recipient_id);
  // B (watcher + licensed) and C (licensed), deduplicated; A (caller) and D (level_1) excluded
  assert.deepEqual(deliv2, [B, C]);
});

test('Slot Watch (slot_watches) & Targeted Notifications: RLS, eligibility, targeted vs broadcast, deduplication, and expired Level II exclusion', async (t) => {
  const db = await setup();
  t.after(() => db.close());

  await db.query(
    `INSERT INTO auth.users(id, email) VALUES
      ($1, 'owner@example.com'),
      ($2, 'watcher-licensed@example.com'),
      ($3, 'nonwatch-licensed@example.com'),
      ($4, 'level1-or-expired@example.com')`,
    [A, B, C, D]
  );
  await db.query(
    `UPDATE profiles SET is_approved = true, licenses = jsonb_build_object('1', 'level_3') WHERE id IN ($1, $2, $3)`,
    [A, B, C]
  );
  await db.query(
    `UPDATE profiles SET is_approved = true, licenses = jsonb_build_object('1', 'level_1') WHERE id = $1`,
    [D]
  );

  // Add an unapproved user to test RLS insert check
  const E = '55555555-5555-5555-5555-555555555555';
  await db.query(`INSERT INTO auth.users(id, email) VALUES ($1, 'unapproved@example.com')`, [E]);

  const { rows: [dates] } = await db.query(`
    SELECT
      ((now() AT TIME ZONE 'Europe/Vilnius')::date + 2)::text AS target_date,
      ((now() AT TIME ZONE 'Europe/Vilnius')::date + 3)::text AS other_date,
      ((now() AT TIME ZONE 'Europe/Vilnius')::date - 1)::text AS past_date
  `);

  // Unapproved user cannot insert watch
  await actor(db, E);
  await assert.rejects(
    db.query(`INSERT INTO slot_watches(user_id, tool_id, watch_date) VALUES ($1, 4, $2::date)`, [E, dates.target_date]),
    /row-level/
  );

  // Past date rejected
  await actor(db, B);
  await assert.rejects(
    db.query(`INSERT INTO slot_watches(user_id, tool_id, watch_date) VALUES ($1, 1, $2::date)`, [B, dates.past_date]),
    /Cannot watch a past date/
  );

  // Level I user cannot watch license_req tool 1, nor insert watch for another user
  await actor(db, D);
  await assert.rejects(
    db.query(`INSERT INTO slot_watches(user_id, tool_id, watch_date) VALUES ($1, 1, $2::date)`, [D, dates.target_date]),
    /Bookable equipment license required to watch slots/
  );
  await assert.rejects(
    db.query(`INSERT INTO slot_watches(user_id, tool_id, watch_date) VALUES ($1, 1, $2::date)`, [B, dates.target_date]),
    /row-level/
  );
  // Level I user CAN watch license-free tool 4 (Dektak XT)
  await db.query(`INSERT INTO slot_watches(user_id, tool_id, watch_date) VALUES ($1, 4, $2::date)`, [D, dates.target_date]);

  // B watches tool 1 on target_date
  await actor(db, B);
  const bWatch = (await db.query(
    `INSERT INTO slot_watches(user_id, tool_id, watch_date) VALUES ($1, 1, $2::date) RETURNING id`,
    [B, dates.target_date]
  )).rows[0];

  // RLS SELECT isolation: C cannot see B's watch; C cannot delete B's watch
  await actor(db, C);
  assert.equal((await db.query('SELECT * FROM slot_watches WHERE user_id = $1', [B])).rows.length, 0);
  const delAttempt = await db.query('DELETE FROM slot_watches WHERE id = $1', [bWatch.id]);
  assert.equal(delAttempt.affectedRows, 0);

  // C watches tool 1 on a DIFFERENT date (other_date) -> should not receive target_date watcher-only cancellation
  await db.query(`INSERT INTO slot_watches(user_id, tool_id, watch_date) VALUES ($1, 1, $2::date)`, [C, dates.other_date]);

  // A creates two bookings on target_date
  await actor(db, A);
  const bookings = (await db.query(
    'SELECT * FROM create_bookings($1)',
    [JSON.stringify([
      { tool_id: 1, project: 'General', date: dates.target_date, time: '10:00', end_time: '11:00' },
      { tool_id: 1, project: 'General', date: dates.target_date, time: '12:00', end_time: '13:00' }
    ])]
  )).rows;

  // Cancel booking 1 with p_notify_users = false -> only watcher B gets delivery; non-watching C gets 0
  const cancelRes1 = (await db.query(
    'SELECT cancel_booking_group($1, false) AS r',
    [[bookings[0].id]]
  )).rows[0].r;
  assert.equal(cancelRes1.event_ids.length, 1);

  await actor(db, null, 'none');
  const delivOnlyWatcher = (await db.query(
    'SELECT recipient_id FROM notification_deliveries WHERE event_id = $1 ORDER BY recipient_id',
    [cancelRes1.event_ids[0]]
  )).rows.map(r => r.recipient_id);
  assert.deepEqual(delivOnlyWatcher, [B]);

  // Cancel booking 2 with p_notify_users = true -> notifies both watcher B and licensed C without duplicate rows
  await actor(db, A);
  const cancelRes2 = (await db.query(
    'SELECT cancel_booking_group($1, true) AS r',
    [[bookings[1].id]]
  )).rows[0].r;
  assert.equal(cancelRes2.event_ids.length, 1);

  await actor(db, null, 'none');
  const delivBroadcast = (await db.query(
    'SELECT recipient_id FROM notification_deliveries WHERE event_id = $1 ORDER BY recipient_id',
    [cancelRes2.event_ids[0]]
  )).rows.map(r => r.recipient_id);
  assert.deepEqual(delivBroadcast, [B, C]);

  // Expired Level II watcher is excluded from notification deliveries
  await db.query(
    `INSERT INTO user_tool_licenses(user_id, tool_id, level, granted_at, expires_at)
     VALUES ($1, 1, 'level_2', now() - interval '2 years', now() + interval '10 days')
     ON CONFLICT (user_id, tool_id) DO UPDATE SET level = 'level_2', expires_at = now() + interval '10 days'`,
    [D]
  );
  // While valid, D can create a watch on tool 1
  await actor(db, D);
  await db.query(`INSERT INTO slot_watches(user_id, tool_id, watch_date) VALUES ($1, 1, $2::date)`, [D, dates.target_date]);

  // Now expire D's level_2 license
  await actor(db, null, 'none');
  await db.query(
    `UPDATE user_tool_licenses SET expires_at = now() - interval '1 hour' WHERE user_id = $1 AND tool_id = 1`,
    [D]
  );
  // Remove B's watch so only D is watching on target_date
  await db.query('DELETE FROM slot_watches WHERE user_id = $1', [B]);

  await actor(db, A);
  const booking3 = (await db.query(
    'SELECT * FROM create_bookings($1)',
    [JSON.stringify([{ tool_id: 1, project: 'General', date: dates.target_date, time: '14:00', end_time: '15:00' }])]
  )).rows[0];
  const cancelRes3 = (await db.query(
    'SELECT cancel_booking_group($1, false) AS r',
    [[booking3.id]]
  )).rows[0].r;

  await actor(db, null, 'none');
  const delivExpiredWatcher = (await db.query(
    'SELECT recipient_id FROM notification_deliveries WHERE event_id = $1',
    [cancelRes3.event_ids[0]]
  )).rows;
  assert.equal(delivExpiredWatcher.length, 0);
  // Event is marked notified=true when zero deliveries were queued
  assert.equal(
    (await db.query('SELECT notified FROM cancellation_events WHERE id = $1', [cancelRes3.event_ids[0]])).rows[0].notified,
    true
  );

  // Admin can delete another user's slot_watch via RLS
  await db.query(`UPDATE profiles SET access_level = 'admin' WHERE id = $1`, [A]);
  await actor(db, A);
  const adminDel = await db.query('DELETE FROM slot_watches WHERE user_id = $1', [D]);
  assert.equal(adminDel.affectedRows, 2);
});

test('License Expiry & Recertification (user_tool_licenses): backfill, bidirectional sync, defaults, downgrades, recertify, and authorization', async (t) => {
  // 1. Test backfill on upgrade from pre-20261130 state (and preservation of pre-existing unmapped legacy keys)
  const upgradeDb = await setup(true);
  t.after(() => upgradeDb.close());
  await upgradeDb.query(`INSERT INTO auth.users(id, email) VALUES ($1, 'legacy-lic@example.com')`, [A]);
  await upgradeDb.query(
    `INSERT INTO profiles(id, is_approved, licenses) VALUES ($1, true, '{"1": "level_3", "2": "level_2", "9999": "level_3"}'::jsonb)
     ON CONFLICT (id) DO UPDATE SET is_approved = true, licenses = EXCLUDED.licenses`,
    [A]
  );
  const allMigrations = fs.readdirSync('supabase/migrations').sort();
  for (const file of allMigrations) {
    if (file >= '202611' && file < '20261130') {
      await upgradeDb.exec(fs.readFileSync('supabase/migrations/' + file, 'utf8'));
    }
  }
  await upgradeDb.exec(fs.readFileSync('supabase/migrations/20261130000001_session_management_and_tool_rules.sql', 'utf8'));

  const backfilled = (await upgradeDb.query(
    'SELECT tool_id, level, expires_at FROM user_tool_licenses WHERE user_id = $1 ORDER BY tool_id',
    [A]
  )).rows;
  assert.deepEqual(
    backfilled.map(r => ({ tool_id: Number(r.tool_id), level: r.level, expires_at: r.expires_at })),
    [
      { tool_id: 1, level: 'level_3', expires_at: null },
      { tool_id: 2, level: 'level_2', expires_at: null }
    ]
  );
  // Updating tool 1 via set_user_tool_license preserves legacy unmapped key '9999'
  await upgradeDb.query(`UPDATE profiles SET access_level = 'admin' WHERE id = $1`, [A]);
  await actor(upgradeDb, A);
  const preservedRes = (await upgradeDb.query(`SELECT set_user_tool_license($1, 1, 'level_3') AS r`, [A])).rows[0].r;
  assert.equal(preservedRes.licenses['9999'], 'level_3');

  // 2. Test full runtime behavior on fresh setup()
  const db = await setup();
  t.after(() => db.close());

  await db.query(
    `INSERT INTO auth.users(id, email) VALUES
      ($1, 'admin@example.com'),
      ($2, 'resp@example.com'),
      ($3, 'user@example.com')`,
    [A, B, C]
  );
  await db.query(`UPDATE profiles SET is_approved = true WHERE id IN ($1, $2, $3)`, [A, B, C]);
  await db.query(`UPDATE profiles SET access_level = 'admin' WHERE id = $1`, [A]);
  await db.query(`UPDATE tools SET primary_responsible_id = $1 WHERE id = 1`, [B]);

  // Bidirectional sync: profiles.licenses -> user_tool_licenses
  await db.query(
    `UPDATE profiles SET licenses = '{"1": "level_2", "2": "level_1"}'::jsonb WHERE id = $1`,
    [C]
  );
  let utlRows = (await db.query(
    'SELECT tool_id, level FROM user_tool_licenses WHERE user_id = $1 ORDER BY tool_id',
    [C]
  )).rows.map(r => ({ tool_id: Number(r.tool_id), level: r.level }));
  assert.deepEqual(utlRows, [
    { tool_id: 1, level: 'level_2' },
    { tool_id: 2, level: 'level_1' }
  ]);

  // Authorization: non-admin / non-responsible C cannot call set_user_tool_license or recertify_user_tool_license
  await actor(db, C);
  await assert.rejects(
    db.query(`SELECT set_user_tool_license($1, 1, 'level_3')`, [C]),
    /Tool manager required/
  );
  await assert.rejects(
    db.query(`SELECT recertify_user_tool_license($1, 1)`, [C]),
    /Tool manager required/
  );

  // Tool responsible B can manage tool 1, NOT tool 2
  await actor(db, B);
  await assert.rejects(
    db.query(`SELECT set_user_tool_license($1, 2, 'level_3')`, [C]),
    /Tool manager required/
  );

  // Default expiry for level_3 is ~1 year ahead and syncs back to profiles.licenses
  const resDefault = (await db.query(
    `SELECT set_user_tool_license($1, 1, 'level_3') AS r`,
    [C]
  )).rows[0].r;
  assert.equal(resDefault.licenses['1'], 'level_3');
  assert.equal(resDefault.licenses['2'], 'level_1');
  assert.ok(resDefault.license.expires_at);
  const diffDays = (new Date(resDefault.license.expires_at) - new Date(resDefault.license.granted_at)) / 86400000;
  assert.ok(diffDays >= 364 && diffDays <= 367, `Expected ~365 days expiry, got ${diffDays}`);

  // p_use_default_expiry = false -> expires_at IS NULL
  const resNoExp = (await db.query(
    `SELECT set_user_tool_license_with_expiry($1, 1, 'level_3', NULL, false) AS r`,
    [C]
  )).rows[0].r;
  assert.equal(resNoExp.license.expires_at, null);

  // Custom p_expires_at is honored
  const customExp = '2035-06-01T00:00:00Z';
  const resCustom = (await db.query(
    `SELECT set_user_tool_license_with_expiry($1, 1, 'level_3', $2::timestamptz, true) AS r`,
    [C, customExp]
  )).rows[0].r;
  assert.equal(new Date(resCustom.license.expires_at).getTime(), new Date(customExp).getTime());

  // Expired level_3 downgrades to effective 'level_2' -> create_bookings produces 'pending_approval'
  await actor(db, null, 'none');
  await db.query(
    `UPDATE user_tool_licenses SET expires_at = now() - interval '1 hour' WHERE user_id = $1 AND tool_id = 1`,
    [C]
  );
  await actor(db, C);
  assert.equal(
    (await db.query('SELECT get_effective_tool_access_level($1, 1) AS lvl', [C])).rows[0].lvl,
    'level_2'
  );
  const expL3Booking = (await db.query(
    'SELECT * FROM create_bookings($1)',
    [JSON.stringify([{ tool_id: 1, project: 'General', date: '2035-03-01', time: '10:00', end_time: '11:00' }])]
  )).rows[0];
  assert.equal(expL3Booking.status, 'pending_approval');

  // Recertify restores level_3 and direct 'confirmed' bookings
  await actor(db, B);
  const prevRow = (await db.query(
    'SELECT granted_at, expires_at FROM user_tool_licenses WHERE user_id = $1 AND tool_id = 1',
    [C]
  )).rows[0];
  const recert = (await db.query(
    'SELECT recertify_user_tool_license($1, 1) AS r',
    [C]
  )).rows[0].r;
  assert.ok(new Date(recert.license.expires_at) > new Date(prevRow.expires_at));
  assert.ok(new Date(recert.license.granted_at) >= new Date(prevRow.granted_at));

  await actor(db, C);
  assert.equal(
    (await db.query('SELECT get_effective_tool_access_level($1, 1) AS lvl', [C])).rows[0].lvl,
    'level_3'
  );
  const recertBooking = (await db.query(
    'SELECT * FROM create_bookings($1)',
    [JSON.stringify([{ tool_id: 1, project: 'General', date: '2035-03-01', time: '12:00', end_time: '13:00' }])]
  )).rows[0];
  assert.equal(recertBooking.status, 'confirmed');

  // Expired level_2 downgrades to effective 'none' -> create_bookings fails with 42501
  await actor(db, A);
  await db.query(
    `SELECT set_user_tool_license_with_expiry($1, 2, 'level_2', (now() - interval '1 minute')::timestamptz, false)`,
    [C]
  );
  await actor(db, C);
  assert.equal(
    (await db.query('SELECT get_effective_tool_access_level($1, 2) AS lvl', [C])).rows[0].lvl,
    'none'
  );
  await assert.rejects(
    db.query(
      'SELECT * FROM create_bookings($1)',
      [JSON.stringify([{ tool_id: 2, project: 'General', date: '2035-03-01', time: '10:00', end_time: '11:00' }])]
    ),
    err => err.code === '42501' && /User lacks required booking license/.test(err.message)
  );
});

test('Per-Tool Quotas (max_hours_per_booking, max_advance_days, cooldown_minutes, turnaround_minutes): create_bookings, update_booking_group, boundaries, isolation, and manager bypass', async (t) => {
  const db = await setup();
  t.after(() => db.close());

  await db.query(
    `INSERT INTO auth.users(id, email) VALUES
      ($1, 'admin@example.com'),
      ($2, 'resp@example.com'),
      ($3, 'user1@example.com'),
      ($4, 'user2@example.com')`,
    [A, B, C, D]
  );
  await db.query(`UPDATE profiles SET is_approved = true, licenses = '{"1":"level_3","2":"level_3"}'::jsonb WHERE id IN ($1, $2, $3, $4)`, [A, B, C, D]);
  await db.query(`UPDATE profiles SET access_level = 'admin' WHERE id = $1`, [A]);
  await db.query(`UPDATE tools SET primary_responsible_id = $1 WHERE id = 1`, [B]);

  // Configure quotas on tool 1 (max 2h, max 7 advance days, 60m cooldown, 0 turnaround initially)
  await db.query(`
    UPDATE tools
    SET max_hours_per_booking = 2.0,
        max_advance_days = 7,
        cooldown_minutes = 60,
        turnaround_minutes = 0
    WHERE id = 1
  `);

  const { rows: [d] } = await db.query(`
    SELECT
      ((now() AT TIME ZONE 'Europe/Vilnius')::date + 2)::text AS d_ok,
      ((now() AT TIME ZONE 'Europe/Vilnius')::date + 7)::text AS d_boundary,
      ((now() AT TIME ZONE 'Europe/Vilnius')::date + 8)::text AS d_over
  `);

  await actor(db, C);

  // 1. max_hours_per_booking: exact 2h passes, 2.5h fails
  await assert.rejects(
    db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
      { tool_id: 1, project: 'General', date: d.d_ok, time: '08:00', end_time: '10:30' }
    ])]),
    err => err.code === '22023' && /exceeds the maximum of 2\.00 hours/.test(err.message)
  );
  const b1 = (await db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
    { tool_id: 1, project: 'General', date: d.d_ok, time: '08:00', end_time: '10:00' }
  ])])).rows[0];
  assert.equal(b1.status, 'confirmed');

  // 2. max_advance_days: exact boundary (+7 days) passes, +8 days fails
  const bBoundary = (await db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
    { tool_id: 1, project: 'General', date: d.d_boundary, time: '10:00', end_time: '11:00' }
  ])])).rows[0];
  assert.equal(bBoundary.status, 'confirmed');
  await assert.rejects(
    db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
      { tool_id: 1, project: 'General', date: d.d_over, time: '10:00', end_time: '11:00' }
    ])]),
    err => err.code === '22023' && /maximum advance window of 7 days/.test(err.message)
  );

  // 3. cooldown_minutes (60m): 30m gap fails, exact 60m gap passes, multi-range batch violation fails
  await assert.rejects(
    db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
      { tool_id: 1, project: 'General', date: d.d_ok, time: '10:30', end_time: '11:30' }
    ])]),
    err => err.code === '22023' && /Per-user cooldown requires at least 60 minutes/.test(err.message)
  );
  // Multi-range batch violating cooldown with each other (atomic rollback -> 14:00 booking must not persist)
  await assert.rejects(
    db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
      { tool_id: 1, project: 'General', date: d.d_ok, time: '14:00', end_time: '15:00' },
      { tool_id: 1, project: 'General', date: d.d_ok, time: '15:30', end_time: '16:30' }
    ])]),
    err => err.code === '22023' && /Per-user cooldown/.test(err.message)
  );
  assert.equal((await db.query("SELECT * FROM bookings WHERE time = '14:00'::time")).rows.length, 0);

  // Exact 60m gap passes (08:00..10:00 -> 11:00..12:00)
  const b2 = (await db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
    { tool_id: 1, project: 'General', date: d.d_ok, time: '11:00', end_time: '12:00' }
  ])])).rows[0];
  assert.equal(b2.status, 'confirmed');

  // Cooldown is per-user: different user D can book [10:00, 11:00] right between C's bookings when turnaround = 0
  await actor(db, D);
  const dRightAfter = (await db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
    { tool_id: 1, project: 'General', date: d.d_ok, time: '10:00', end_time: '11:00' }
  ])])).rows[0];
  assert.equal(dRightAfter.status, 'confirmed');

  // 4. update_booking_group enforces all quotas (cooldown, max_hours, max_advance_days) and ignores self
  await actor(db, C);
  // Moving b2 closer to b1 (10:30..11:30? wait dRightAfter is at 10:00..11:00; delete dRightAfter first)
  await actor(db, D);
  await db.query('SELECT cancel_booking_group($1, false)', [[dRightAfter.id]]);
  await actor(db, C);
  // Extending b2 from 1h to 1.5h (11:00..12:30) does NOT conflict with itself
  const b2Updated = (await db.query(
    `SELECT update_booking_group($1, $2::date, '11:00'::time, '12:30'::time, 'General') AS b`,
    [[b2.id], d.d_ok]
  )).rows[0].b;
  assert.equal(b2Updated.end_time.slice(0, 5), '12:30');

  // Extending b2 to 2.5h (11:00..13:30) fails max_hours_per_booking
  await assert.rejects(
    db.query(`SELECT update_booking_group($1, $2::date, '11:00'::time, '13:30'::time, 'General')`, [[b2.id], d.d_ok]),
    /exceeds the maximum of 2\.00 hours/
  );
  // Moving b2 to d_over fails max_advance_days
  await assert.rejects(
    db.query(`SELECT update_booking_group($1, $2::date, '11:00'::time, '12:00'::time, 'General')`, [[b2.id], d.d_over]),
    /maximum advance window/
  );
  // Moving b2 to 10:30..11:30 fails cooldown against b1 (08:00..10:00)
  await assert.rejects(
    db.query(`SELECT update_booking_group($1, $2::date, '10:30'::time, '11:30'::time, 'General')`, [[b2.id], d.d_ok]),
    /Per-user cooldown/
  );

  // 5. turnaround_minutes is tool-wide across different users (and in update_booking_group + batches)
  await actor(db, null, 'none');
  await db.query('UPDATE tools SET cooldown_minutes = 0, turnaround_minutes = 60 WHERE id = 1');

  await actor(db, D);
  // 30m gap after C's b2 (ends 12:30) -> 13:00..14:00 fails turnaround
  await assert.rejects(
    db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
      { tool_id: 1, project: 'General', date: d.d_ok, time: '13:00', end_time: '14:00' }
    ])]),
    err => err.code === '22023' && /Equipment turnaround requires at least 60 minutes/.test(err.message)
  );
  // Exact 60m gap after C's b2 (ends 12:30 -> 13:30..14:30) passes
  const dTurnaroundOk = (await db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
    { tool_id: 1, project: 'General', date: d.d_ok, time: '13:30', end_time: '14:30' }
  ])])).rows[0];
  assert.equal(dTurnaroundOk.status, 'confirmed');

  // update_booking_group enforces turnaround across users
  await assert.rejects(
    db.query(`SELECT update_booking_group($1, $2::date, '13:00'::time, '14:00'::time, 'General')`, [[dTurnaroundOk.id], d.d_ok]),
    /Equipment turnaround/
  );

  // Multi-range batch violating turnaround with each other fails
  await assert.rejects(
    db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
      { tool_id: 1, project: 'General', date: d.d_ok, time: '16:00', end_time: '17:00' },
      { tool_id: 1, project: 'General', date: d.d_ok, time: '17:30', end_time: '18:30' }
    ])]),
    /Equipment turnaround/
  );

  // 6. Admin and Tool Responsible bypass all 4 quota rules (for their authorized scope)
  await actor(db, null, 'none');
  await db.query('UPDATE tools SET cooldown_minutes = 60, turnaround_minutes = 60 WHERE id = 1');
  await db.query('UPDATE tools SET max_hours_per_booking = 1.0 WHERE id = 2');

  // Tool Responsible B bypasses all 4 rules on tool 1 (even adjacent, >2h, >7d advance)
  await actor(db, B);
  const respBypass = (await db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
    { tool_id: 1, project: 'General', date: d.d_over, time: '09:00', end_time: '13:00' },
    { tool_id: 1, project: 'General', date: d.d_over, time: '13:00', end_time: '14:00' }
  ])])).rows;
  assert.equal(respBypass.length, 2);

  // Tool Responsible B does NOT bypass quotas on tool 2 where B is not responsible
  await assert.rejects(
    db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
      { tool_id: 2, project: 'General', date: d.d_ok, time: '09:00', end_time: '11:00' }
    ])]),
    /exceeds the maximum of 1\.00 hours/
  );

  // Admin A bypasses all 4 rules on any tool (tool 1 and tool 2)
  await actor(db, A);
  const adminBypass = (await db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
    { tool_id: 1, project: 'General', date: d.d_over, time: '14:00', end_time: '18:00' },
    { tool_id: 2, project: 'General', date: d.d_ok, time: '09:00', end_time: '12:00' }
  ])])).rows;
  assert.equal(adminBypass.length, 2);
});

test('Current half-hour slot booking: allows booking or moving into the current free 30-min slot while rejecting previous slots and conflicts', async (t) => {
  const db = await setup();
  t.after(() => db.close());

  await db.query(
    `INSERT INTO auth.users(id, email) VALUES
      ($1, 'user1@example.com'),
      ($2, 'user2@example.com')`,
    [A, B]
  );
  await db.query(
    `UPDATE profiles SET is_approved = true, licenses = '{"1":"level_3","2":"level_3"}'::jsonb WHERE id IN ($1, $2)`,
    [A, B]
  );

  const { rows: [slots] } = await db.query(`
    WITH base AS (
      SELECT to_timestamp(floor(EXTRACT(EPOCH FROM now()) / 1800.0) * 1800.0) AS anchor
    )
    SELECT
      (anchor AT TIME ZONE 'Europe/Vilnius')::date::text AS cur_date,
      to_char((anchor AT TIME ZONE 'Europe/Vilnius')::time, 'HH24:MI') AS cur_start,
      to_char(((anchor + interval '30 minutes') AT TIME ZONE 'Europe/Vilnius')::time, 'HH24:MI') AS cur_end,
      ((anchor - interval '30 minutes') AT TIME ZONE 'Europe/Vilnius')::date::text AS prev_date,
      to_char(((anchor - interval '30 minutes') AT TIME ZONE 'Europe/Vilnius')::time, 'HH24:MI') AS prev_start,
      to_char((anchor AT TIME ZONE 'Europe/Vilnius')::time, 'HH24:MI') AS prev_end,
      ((anchor + interval '2 hours') AT TIME ZONE 'Europe/Vilnius')::date::text AS fut_date,
      to_char(((anchor + interval '2 hours') AT TIME ZONE 'Europe/Vilnius')::time, 'HH24:MI') AS fut_start,
      to_char(((anchor + interval '2 hours 30 minutes') AT TIME ZONE 'Europe/Vilnius')::time, 'HH24:MI') AS fut_end
    FROM base
  `);

  await actor(db, A);

  // 1. Previous 30-minute slot is rejected
  await assert.rejects(
    db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
      { tool_id: 1, project: 'General', date: slots.prev_date, time: slots.prev_start, end_time: slots.prev_end }
    ])]),
    err => err.code === '22023' && /Cannot book in the past/.test(err.message)
  );

  // 2. Range starting in the previous 30-minute slot and ending in the current slot is rejected
  await assert.rejects(
    db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
      { tool_id: 1, project: 'General', date: slots.prev_date, time: slots.prev_start, end_time: slots.cur_end }
    ])]),
    err => err.code === '22023' && /Cannot book in the past/.test(err.message)
  );

  // 3. Current 30-minute slot succeeds when free for a regular user
  const curBooking = (await db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
    { tool_id: 1, project: 'General', date: slots.cur_date, time: slots.cur_start, end_time: slots.cur_end }
  ])])).rows[0];
  assert.equal(curBooking.status, 'confirmed');
  assert.equal(curBooking.time.slice(0, 5), slots.cur_start);

  // 4. Another user cannot book the same current 30-minute slot once occupied
  await actor(db, B);
  await assert.rejects(
    db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
      { tool_id: 1, project: 'General', date: slots.cur_date, time: slots.cur_start, end_time: slots.cur_end }
    ])]),
    err => err.code === '23P01'
  );

  // 5. Moving a future booking into the current free 30-minute slot on tool 2 succeeds,
  //    while moving into the previous slot is rejected
  const futureBooking = (await db.query('SELECT * FROM create_bookings($1)', [JSON.stringify([
    { tool_id: 2, project: 'General', date: slots.fut_date, time: slots.fut_start, end_time: slots.fut_end }
  ])])).rows[0];

  await assert.rejects(
    db.query(
      `SELECT update_booking_group($1, $2::date, $3::time, $4::time, 'General')`,
      [[futureBooking.id], slots.prev_date, slots.prev_start, slots.prev_end]
    ),
    err => err.code === '22023' && /Cannot move booking into past/.test(err.message)
  );

  const movedBooking = (await db.query(
    `SELECT update_booking_group($1, $2::date, $3::time, $4::time, 'General') AS b`,
    [[futureBooking.id], slots.cur_date, slots.cur_start, slots.cur_end]
  )).rows[0].b;
  assert.equal(movedBooking.time.slice(0, 5), slots.cur_start);
});

test('Tool Responsible automatically receives non-expiring Level III license and can manage other users licenses', async (t) => {
  const db = await setup();
  t.after(() => db.close());

  for (const [uid, email] of [[A, 'admin-tr@example.com'], [B, 'resp-tr@example.com'], [C, 'member-tr@example.com'], [D, 'sec-tr@example.com']]) {
    await db.query(`INSERT INTO auth.users(id, email) VALUES ($1, $2)`, [uid, email]);
    await db.query(
      `INSERT INTO profiles(id, is_approved, access_level, first_name, last_name)
       VALUES ($1, true, $2, 'User', 'Test')
       ON CONFLICT (id) DO UPDATE SET is_approved = true, access_level = EXCLUDED.access_level`,
      [uid, uid === A ? 'admin' : 'user']
    );
  }

  // Ensure tools 1 and 2 exist and require a license; initially B and D have no license on tool 1
  await db.query(`UPDATE tools SET license_req = true, status = 'up', primary_responsible_id = NULL, secondary_responsible_id = NULL WHERE id IN (1, 2)`);
  await db.query(`DELETE FROM user_tool_licenses WHERE tool_id IN (1, 2) AND user_id IN ($1, $2, $3)`, [B, C, D]);

  // Give D an expiring level_1 license on tool 1 before promoting them to secondary responsible
  await db.query(
    `INSERT INTO user_tool_licenses(user_id, tool_id, level, expires_at)
     VALUES ($1, 1, 'level_1', now() - interval '1 day')`,
    [D]
  );

  // Assign B (primary) and D (secondary) as responsibles for tool 1
  await db.query(
    `UPDATE tools SET primary_responsible_id = $1, secondary_responsible_id = $2 WHERE id = 1`,
    [B, D]
  );

  // Both B and D automatically get permanent level_3 in user_tool_licenses and profiles.licenses
  const licRows = (await db.query(
    `SELECT user_id, level, expires_at FROM user_tool_licenses WHERE tool_id = 1 AND user_id IN ($1, $2) ORDER BY user_id`,
    [B, D]
  )).rows;
  assert.equal(licRows.length, 2);
  for (const row of licRows) {
    assert.equal(row.level, 'level_3');
    assert.equal(row.expires_at, null);
  }

  const profileB = (await db.query(`SELECT licenses FROM profiles WHERE id = $1`, [B])).rows[0];
  assert.equal(profileB.licenses['1'], 'level_3');
  const profileD = (await db.query(`SELECT licenses FROM profiles WHERE id = $1`, [D])).rows[0];
  assert.equal(profileD.licenses['1'], 'level_3');

  // Effective access level is level_3 even if row were tampered with / removed
  await actor(db, B);
  const effB = (await db.query(`SELECT get_effective_tool_access_level($1, 1) AS lvl`, [B])).rows[0].lvl;
  assert.equal(effB, 'level_3');

  // Primary responsible B can directly book tool 1 as confirmed
  const targetDate = (await db.query(`SELECT (now() AT TIME ZONE 'Europe/Vilnius')::date + 2 AS d`)).rows[0].d;
  const booked = (await db.query(
    `SELECT * FROM create_bookings($1)`,
    [JSON.stringify([{ tool_id: 1, project: 'General', date: targetDate, time: '10:00', end_time: '11:00' }])]
  )).rows[0];
  assert.equal(booked.status, 'confirmed');

  // Tool responsible B can change another user C's license level on tool 1
  const updatedC = (await db.query(
    `SELECT set_user_tool_license($1, 1, 'level_2') AS res`,
    [C]
  )).rows[0].res;
  assert.equal(updatedC.licenses['1'], 'level_2');
  assert.equal(updatedC.license.level, 'level_2');

  // Tool responsible B CANNOT change user C's license on tool 2 (not responsible)
  await assert.rejects(
    db.query(`SELECT set_user_tool_license($1, 2, 'level_3')`, [C]),
    err => err.code === '42501'
  );

  // Neither responsible B nor admin A can downgrade/revoke D or B while assigned as Tool Responsible
  await assert.rejects(
    db.query(`SELECT set_user_tool_license($1, 1, 'level_2')`, [D]),
    err => err.code === '22023' && /Tool responsible automatically holds Level III/.test(err.message)
  );
  await actor(db, A);
  await assert.rejects(
    db.query(`SELECT set_user_tool_license($1, 1, 'none')`, [B]),
    err => err.code === '22023' && /Tool responsible automatically holds Level III/.test(err.message)
  );

  // Updating responsible's level_3 with an expiry keeps expires_at = NULL
  const keepPerm = (await db.query(
    `SELECT set_user_tool_license_with_expiry($1, 1, 'level_3', now() + interval '30 days', false) AS res`,
    [B]
  )).rows[0].res;
  assert.equal(keepPerm.license.expires_at, null);
});
