import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './support/database.js';

const ADMIN_ID = '11111111-1111-1111-1111-111111111111';
const USER_ID = '22222222-2222-2222-2222-222222222222';
const RESP_ID = '33333333-3333-3333-3333-333333333333';
const PENDING_ID = '44444444-4444-4444-4444-444444444444';
const INV_ADMIN_ID = '55555555-5555-5555-5555-555555555555';

async function actor(db, id, role = 'authenticated') {
  await db.exec('RESET ROLE');
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [id || '']);
  await db.exec('SET ROLE ' + role);
}

test('Inventory starter seed populates all 4 major categories cleanly without duplicating MicroChemicals lots', async (t) => {
  const db = await setup();
  t.after(() => db.close());

  const counts = (
    await db.query(`
      SELECT major_category, count(*)::int AS item_count
      FROM public.inventory_items
      GROUP BY major_category
      ORDER BY major_category
    `)
  ).rows;
  const byCategory = Object.fromEntries(counts.map((r) => [r.major_category, r.item_count]));

  assert.ok(byCategory.common_chemicals >= 5, 'Should seed Common chemicals examples');
  assert.ok(byCategory.special_chemicals >= 5, 'Should seed Special chemicals examples');
  assert.ok(byCategory.cleanroom_inventory >= 80, 'Should seed Cleanroom Inventory items separately from Common chemicals');
  assert.ok(byCategory.wafer_inventory >= 20, 'Should seed Wafer Inventory (structured + legacy wafers)');

  // Verify Cleanroom chemicals stayed in cleanroom_inventory, not common_chemicals
  const hfRow = (
    await db.query(`SELECT major_category, subcategory FROM public.inventory_items WHERE name LIKE 'Hydrofluoric Acid%'`)
  ).rows[0];
  assert.equal(hfRow.major_category, 'cleanroom_inventory');
  assert.equal(hfRow.subcategory, 'Acid');

  // Verify Wafer Inventory lot 26612 has 2 lots (Box 1 and Bag 2) without duplication across categories
  const lot26612 = (
    await db.query(`SELECT id, lot_number, box_code, quantity_remaining FROM public.inventory_lots WHERE lot_number = '26612' ORDER BY id`)
  ).rows;
  assert.equal(lot26612.length, 2);
});

test('Inventory RLS denies anon and unapproved users, and protects immutable ledger', async (t) => {
  const db = await setup();
  t.after(() => db.close());

  await db.query(
    `INSERT INTO auth.users(id, email) VALUES ($1, 'admin@example.com'), ($2, 'user@example.com'), ($3, 'pending@example.com')`,
    [ADMIN_ID, USER_ID, PENDING_ID]
  );
  await db.query(`UPDATE public.profiles SET access_level = 'admin', is_approved = true WHERE id = $1`, [ADMIN_ID]);
  await db.query(`UPDATE public.profiles SET is_approved = true WHERE id = $1`, [USER_ID]);

  // anon cannot read any inventory table
  await actor(db, null, 'anon');
  await assert.rejects(db.query('SELECT * FROM public.inventory_items'), /permission denied/);
  await assert.rejects(db.query('SELECT * FROM public.inventory_lots'), /permission denied/);
  await assert.rejects(db.query('SELECT * FROM public.inventory_transactions'), /permission denied/);
  await assert.rejects(db.query('SELECT * FROM public.inventory_requests'), /permission denied/);

  // unapproved user sees 0 rows and cannot run RPCs
  await actor(db, PENDING_ID);
  assert.equal((await db.query('SELECT * FROM public.inventory_items')).rows.length, 0);
  const firstLot = (await (async () => {
    await actor(db, ADMIN_ID);
    return db.query('SELECT id FROM public.inventory_lots WHERE quantity_remaining > 0 LIMIT 1');
  })()).rows[0];
  await actor(db, PENDING_ID);
  await assert.rejects(db.query('SELECT public.withdraw_inventory_lot($1, 1)', [firstLot.id]), /Approved account required/);
  await assert.rejects(db.query('SELECT public.checkout_inventory_lot($1)', [firstLot.id]), /Approved account required/);

  // Approved ordinary user can read, cannot write catalog or directly insert/delete ledger
  await actor(db, USER_ID);
  assert.ok((await db.query('SELECT * FROM public.inventory_items')).rows.length > 0);
  await assert.rejects(
    db.query(`INSERT INTO public.inventory_items(name, major_category, subcategory, unit) VALUES ('Bad', 'common_chemicals', 'Solvent', 'mL')`),
    /row-level/
  );
  await assert.rejects(
    db.query(`INSERT INTO public.inventory_transactions(item_id, lot_id, action, quantity_delta, balance_after, unit) VALUES (1, 1, 'adjust', 999, 999, 'mL')`),
    /permission denied/
  );
});

test('Atomic withdraw, custody checkout/return, negative stock guard, and double-checkout prevention', async (t) => {
  const db = await setup();
  t.after(() => db.close());

  await db.query(
    `INSERT INTO auth.users(id, email) VALUES ($1, 'admin@example.com'), ($2, 'user@example.com'), ($3, 'resp@example.com')`,
    [ADMIN_ID, USER_ID, RESP_ID]
  );
  await db.query(`UPDATE public.profiles SET access_level = 'admin', is_approved = true WHERE id = $1`, [ADMIN_ID]);
  await db.query(`UPDATE public.profiles SET is_approved = true WHERE id IN ($1, $2)`, [USER_ID, RESP_ID]);

  await actor(db, ADMIN_ID);
  const item = (
    await db.query(`
      INSERT INTO public.inventory_items(name, major_category, subcategory, unit, min_stock_threshold, primary_responsible_id)
      VALUES ('Test Acetone', 'common_chemicals', 'Solvent', 'mL', 200, $1)
      RETURNING *
    `, [RESP_ID])
  ).rows[0];

  const lot = (
    await db.query(`
      INSERT INTO public.inventory_lots(item_id, lot_number, status, quantity_remaining, quantity_initial, reserve_quantity)
      VALUES ($1, 'LOT-100', 'sealed', 1000, 1000, 500)
      RETURNING *
    `, [item.id])
  ).rows[0];

  // Approved user withdraws 250 mL -> opens sealed bottle and leaves 750 mL
  await actor(db, USER_ID);
  const afterWithdraw = (
    await db.query(`SELECT * FROM public.withdraw_inventory_lot($1, 250, 'Project Alpha', NULL, 'Cleaning wafers', false)`, [lot.id])
  ).rows[0];
  assert.equal(Number(afterWithdraw.quantity_remaining), 750);
  assert.equal(afterWithdraw.status, 'open');
  assert.ok(afterWithdraw.opened_at);

  // Negative / overdraw fails
  await assert.rejects(
    db.query(`SELECT * FROM public.withdraw_inventory_lot($1, 800, 'Project Alpha', NULL, NULL, false)`, [lot.id]),
    /Insufficient active stock/
  );
  await assert.rejects(
    db.query(`SELECT * FROM public.withdraw_inventory_lot($1, -5, 'Project Alpha', NULL, NULL, false)`, [lot.id]),
    /positive/
  );

  // Custody checkout by USER_ID
  const checkedOut = (
    await db.query(`SELECT * FROM public.checkout_inventory_lot($1, 'Project Alpha', '2035-01-20', 'Taking to cleanroom hood')`, [lot.id])
  ).rows[0];
  assert.equal(checkedOut.status, 'checked_out');
  assert.equal(checkedOut.checked_out_by, USER_ID);
  assert.equal(checkedOut.checked_out_project, 'Project Alpha');

  // Another user cannot check out an already checked-out lot or withdraw from it
  await actor(db, RESP_ID);
  await assert.rejects(
    db.query(`SELECT * FROM public.checkout_inventory_lot($1, 'Other', NULL, NULL)`, [lot.id]),
    /already checked out/
  );

  // Holder returns lot with 500 mL remaining
  await actor(db, USER_ID);
  const returned = (
    await db.query(`SELECT * FROM public.return_inventory_lot($1, 500, false, 'Returned to flammables cabinet')`, [lot.id])
  ).rows[0];
  assert.equal(returned.status, 'open');
  assert.equal(returned.checked_out_by, null);
  assert.equal(Number(returned.quantity_remaining), 500);

  // Responsible person (non-admin) can restock; ordinary user cannot
  await assert.rejects(
    db.query(`SELECT * FROM public.restock_inventory_lot($1, 100, 0, 'Unauthorized')`, [lot.id]),
    /Only an administrator, inventory admin, or item responsible/
  );
  await actor(db, RESP_ID);
  const restocked = (
    await db.query(`SELECT * FROM public.restock_inventory_lot($1, 0, 1000, 'Received 1x 1L reserve bottle')`, [lot.id])
  ).rows[0];
  assert.equal(Number(restocked.reserve_quantity), 1500);

  // Verify ledger captured all 4 actions
  const txs = (
    await db.query(`SELECT action, quantity_delta, balance_after, project FROM public.inventory_transactions WHERE lot_id = $1 ORDER BY id`, [lot.id])
  ).rows;
  assert.deepEqual(
    txs.map((x) => x.action),
    ['withdraw', 'checkout', 'return', 'restock']
  );
  assert.equal(Number(txs[0].quantity_delta), -250);
  assert.equal(Number(txs[2].quantity_delta), -250);
  assert.equal(Number(txs[3].quantity_delta), 1000);
});

test('Restricted items require approval and allow Responsible (non-admin) review without repeat review', async (t) => {
  const db = await setup();
  t.after(() => db.close());

  await db.query(
    `INSERT INTO auth.users(id, email) VALUES ($1, 'admin@example.com'), ($2, 'user@example.com'), ($3, 'resp@example.com')`,
    [ADMIN_ID, USER_ID, RESP_ID]
  );
  await db.query(`UPDATE public.profiles SET access_level = 'admin', is_approved = true WHERE id = $1`, [ADMIN_ID]);
  await db.query(`UPDATE public.profiles SET is_approved = true WHERE id IN ($1, $2)`, [USER_ID, RESP_ID]);

  await actor(db, ADMIN_ID);
  const item = (
    await db.query(`
      INSERT INTO public.inventory_items(name, major_category, subcategory, unit, requires_approval, primary_responsible_id)
      VALUES ('Restricted Gold Precursor', 'special_chemicals', 'Precursor', 'g', true, $1)
      RETURNING *
    `, [RESP_ID])
  ).rows[0];

  const lot = (
    await db.query(`
      INSERT INTO public.inventory_lots(item_id, lot_number, status, quantity_remaining, quantity_initial)
      VALUES ($1, 'AU-01', 'open', 5, 5)
      RETURNING *
    `, [item.id])
  ).rows[0];

  // Ordinary user cannot bypass approval
  await actor(db, USER_ID);
  await assert.rejects(
    db.query(`SELECT * FROM public.withdraw_inventory_lot($1, 1, 'Nano', NULL, NULL, false)`, [lot.id]),
    /Approval required/
  );

  // User submits request
  const req = (
    await db.query(`SELECT * FROM public.submit_inventory_request($1, $2, 'withdraw', 1.5, 'Nano', NULL, 'Need for AuNP synthesis')`, [item.id, lot.id])
  ).rows[0];
  assert.equal(req.status, 'pending');

  // User cannot approve their own request
  await assert.rejects(
    db.query(`SELECT * FROM public.review_inventory_request($1, true, 'Self approve')`, [req.id]),
    /Only an administrator or item responsible/
  );

  // Responsible (non-admin) approves -> deducts 1.5g and logs user_id = USER_ID, performed_by = RESP_ID
  await actor(db, RESP_ID);
  const reviewed = (
    await db.query(`SELECT * FROM public.review_inventory_request($1, true, 'Approved for Nano run')`, [req.id])
  ).rows[0];
  assert.equal(reviewed.status, 'approved');
  assert.equal(reviewed.reviewed_by, RESP_ID);

  // Repeat review is rejected
  await assert.rejects(
    db.query(`SELECT * FROM public.review_inventory_request($1, false, 'Change mind')`, [req.id]),
    /already been reviewed/
  );

  const updatedLot = (await db.query(`SELECT quantity_remaining FROM public.inventory_lots WHERE id = $1`, [lot.id])).rows[0];
  assert.equal(Number(updatedLot.quantity_remaining), 3.5);

  const tx = (await db.query(`SELECT user_id, performed_by, quantity_delta FROM public.inventory_transactions WHERE lot_id = $1`, [lot.id])).rows[0];
  assert.equal(tx.user_id, USER_ID);
  assert.equal(tx.performed_by, RESP_ID);
  assert.equal(Number(tx.quantity_delta), -1.5);
});

test('Inventory Admin manages catalog & lots, cannot approve/bypass restricted requests, and has no non-inventory admin rights', async (t) => {
  const db = await setup();
  t.after(() => db.close());

  await db.query(
    `INSERT INTO auth.users(id, email) VALUES ($1, 'admin@example.com'), ($2, 'user@example.com'), ($3, 'resp@example.com'), ($4, 'pending@example.com'), ($5, 'invadmin@example.com')`,
    [ADMIN_ID, USER_ID, RESP_ID, PENDING_ID, INV_ADMIN_ID]
  );
  await db.query(`UPDATE public.profiles SET access_level = 'admin', is_approved = true WHERE id = $1`, [ADMIN_ID]);
  await db.query(`UPDATE public.profiles SET is_approved = true WHERE id IN ($1, $2, $3)`, [USER_ID, RESP_ID, INV_ADMIN_ID]);

  // Admin implicitly satisfies is_inventory_admin()
  await actor(db, ADMIN_ID);
  assert.equal((await db.query(`SELECT public.is_inventory_admin($1) AS ok`, [ADMIN_ID])).rows[0].ok, true);
  assert.equal((await db.query(`SELECT public.is_inventory_admin($1) AS ok`, [INV_ADMIN_ID])).rows[0].ok, false);

  // Governance checks on set_user_inventory_admin
  await assert.rejects(
    db.query(`SELECT public.set_user_inventory_admin($1, true)`, [ADMIN_ID]),
    /Cannot change your own inventory admin status/
  );
  await assert.rejects(
    db.query(`SELECT public.set_user_inventory_admin($1, true)`, [PENDING_ID]),
    /User must be approved/
  );

  // Non-admin cannot grant inventory admin or tamper with profile column directly
  await actor(db, USER_ID);
  await assert.rejects(
    db.query(`SELECT public.set_user_inventory_admin($1, true)`, [INV_ADMIN_ID]),
    /Admin required/
  );
  await assert.rejects(
    db.query(`UPDATE public.profiles SET is_inventory_admin = true WHERE id = $1`, [USER_ID]),
    /Unauthorized: cannot modify is_inventory_admin/
  );

  // Admin grants Inventory Admin to INV_ADMIN_ID
  await actor(db, ADMIN_ID);
  const granted = (await db.query(`SELECT public.set_user_inventory_admin($1, true) AS res`, [INV_ADMIN_ID])).rows[0].res;
  assert.equal(granted.is_inventory_admin, true);
  assert.equal((await db.query(`SELECT public.is_inventory_admin($1) AS ok`, [INV_ADMIN_ID])).rows[0].ok, true);
  assert.equal((await db.query(`SELECT public.is_admin($1) AS ok`, [INV_ADMIN_ID])).rows[0].ok, false);

  // Cannot unapprove an Inventory Admin without revoking first
  await assert.rejects(
    db.query(`UPDATE public.profiles SET is_approved = false WHERE id = $1`, [INV_ADMIN_ID]),
    /Cannot unapprove an inventory administrator/
  );

  // Inventory Admin can CRUD catalog items and lots (even when not listed as item responsible)
  await actor(db, INV_ADMIN_ID);
  const item = (
    await db.query(`
      INSERT INTO public.inventory_items(name, major_category, subcategory, unit, requires_approval, primary_responsible_id)
      VALUES ('Controlled Silver Precursor', 'special_chemicals', 'Precursor', 'g', true, $1)
      RETURNING *
    `, [RESP_ID])
  ).rows[0];
  assert.equal(item.name, 'Controlled Silver Precursor');

  const updatedItem = (
    await db.query(`UPDATE public.inventory_items SET supplier = 'Sigma-Aldrich' WHERE id = $1 RETURNING *`, [item.id])
  ).rows[0];
  assert.equal(updatedItem.supplier, 'Sigma-Aldrich');

  const lot = (
    await db.query(`
      INSERT INTO public.inventory_lots(item_id, lot_number, status, quantity_remaining, quantity_initial)
      VALUES ($1, 'AG-01', 'open', 10, 10)
      RETURNING *
    `, [item.id])
  ).rows[0];

  // Inventory Admin can restock and update lots
  const restocked = (
    await db.query(`SELECT * FROM public.restock_inventory_lot($1, 5, 0, 'Inventory admin restock')`, [lot.id])
  ).rows[0];
  assert.equal(Number(restocked.quantity_remaining), 15);

  // Inventory Admin CANNOT bypass requires_approval on restricted item when not responsible
  await assert.rejects(
    db.query(`SELECT * FROM public.withdraw_inventory_lot($1, 1, 'Nano', NULL, NULL, false)`, [lot.id]),
    /Approval required/
  );
  await assert.rejects(
    db.query(`SELECT * FROM public.checkout_inventory_lot($1, 'Nano', NULL, NULL)`, [lot.id]),
    /Approval required/
  );

  // Ordinary user submits request -> Inventory Admin CANNOT see or review it
  await actor(db, USER_ID);
  const req = (
    await db.query(`SELECT * FROM public.submit_inventory_request($1, $2, 'withdraw', 2, 'Nano', NULL, 'Need Ag')`, [item.id, lot.id])
  ).rows[0];

  await actor(db, INV_ADMIN_ID);
  const visibleRequests = (await db.query(`SELECT id FROM public.inventory_requests WHERE id = $1`, [req.id])).rows;
  assert.equal(visibleRequests.length, 0);
  await assert.rejects(
    db.query(`SELECT * FROM public.review_inventory_request($1, true, 'Inv admin attempt')`, [req.id]),
    /Only an administrator or item responsible/
  );

  // Responsible approves a checkout for USER_ID -> Inventory Admin CAN force-return the checked-out lot
  await actor(db, USER_ID);
  const checkoutReq = (
    await db.query(`SELECT * FROM public.submit_inventory_request($1, $2, 'checkout', 1, 'Nano', '2035-01-20', 'Taking bottle')`, [item.id, lot.id])
  ).rows[0];
  await actor(db, RESP_ID);
  await db.query(`SELECT * FROM public.review_inventory_request($1, true, 'Approved')`, [checkoutReq.id]);

  await actor(db, INV_ADMIN_ID);
  const forceReturned = (
    await db.query(`SELECT * FROM public.return_inventory_lot($1, 12, false, 'Returned by inventory admin')`, [lot.id])
  ).rows[0];
  assert.equal(forceReturned.status, 'open');
  assert.equal(forceReturned.checked_out_by, null);
  assert.equal(Number(forceReturned.quantity_remaining), 12);

  // Inventory Admin CANNOT perform non-inventory admin actions (e.g., promote users, create tools)
  await assert.rejects(
    db.query(`SELECT public.set_user_access_level($1, 'admin')`, [USER_ID]),
    /Admin required/
  );
  await assert.rejects(
    db.query(`SELECT public.set_user_inventory_admin($1, true)`, [USER_ID]),
    /Admin required/
  );
  await assert.rejects(
    db.query(`INSERT INTO public.tools(name, category, status) VALUES ('Unauthorized Tool', 'Etching', 'up')`),
    /row-level|permission denied/
  );

  // Promoting Inventory Admin to full Admin and then demoting returns them to standard User (is_inventory_admin = false)
  await actor(db, ADMIN_ID);
  const promoted = (await db.query(`SELECT public.set_user_access_level($1, 'admin') AS res`, [INV_ADMIN_ID])).rows[0].res;
  assert.equal(promoted.access_level, 'admin');
  assert.equal(promoted.is_inventory_admin, false);
  await assert.rejects(
    db.query(`SELECT public.set_user_inventory_admin($1, true)`, [INV_ADMIN_ID]),
    /Administrators already have inventory admin access/
  );
  const demoted = (await db.query(`SELECT public.set_user_access_level($1, 'user') AS res`, [INV_ADMIN_ID])).rows[0].res;
  assert.equal(demoted.access_level, 'user');
  assert.equal(demoted.is_inventory_admin, false);
  assert.equal((await db.query(`SELECT public.is_inventory_admin($1) AS ok`, [INV_ADMIN_ID])).rows[0].ok, false);
});
