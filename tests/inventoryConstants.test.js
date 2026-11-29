import test from 'node:test';
import assert from 'node:assert/strict';
import {
    INVENTORY_MAJOR_CATEGORIES,
    INVENTORY_UNITS,
    GHS_HAZARDS,
    STORAGE_CONDITIONS,
    LOT_STATUSES,
    SUBCATEGORY_SUGGESTIONS,
    formatQty,
    computeLotExpiryState,
    isLotOverdue,
    computeItemStockSummary,
    pickFefoLot
} from '../src/utils/inventoryConstants.js';

test('inventoryConstants exports expected metadata maps and unit list', () => {
    assert.deepEqual(Object.keys(INVENTORY_MAJOR_CATEGORIES), [
        'common_chemicals',
        'special_chemicals',
        'cleanroom_inventory',
        'wafer_inventory'
    ]);
    for (const [id, cat] of Object.entries(INVENTORY_MAJOR_CATEGORIES)) {
        assert.equal(cat.id, id);
        assert.ok(cat.label);
        assert.ok(cat.icon);
        assert.ok(cat.shortLabel);
        assert.ok(cat.description);
    }

    assert.deepEqual(INVENTORY_UNITS, [
        'mL', 'L', 'g', 'mg', 'pcs', 'pairs', 'boxes', 'wafers', 'packs'
    ]);
    assert.deepEqual(Object.keys(GHS_HAZARDS), [
        'flammable', 'corrosive', 'toxic', 'oxidizer',
        'irritant', 'health_hazard', 'environmental', 'compressed_gas'
    ]);
    assert.deepEqual(Object.keys(STORAGE_CONDITIONS), [
        'room_temp', 'flammables_cabinet', 'acid_cabinet', 'base_cabinet',
        'fridge_4c', 'freezer_m20c', 'desiccator', 'cleanroom_shelf'
    ]);
    assert.deepEqual(Object.keys(LOT_STATUSES), [
        'sealed', 'open', 'checked_out', 'depleted', 'expired', 'disposed'
    ]);
    for (const catId of Object.keys(INVENTORY_MAJOR_CATEGORIES)) {
        assert.ok(Array.isArray(SUBCATEGORY_SUGGESTIONS[catId]));
        assert.ok(SUBCATEGORY_SUGGESTIONS[catId].length > 0);
    }
});

test('formatQty formats numbers cleanly with max 2 decimals and strips trailing .00', () => {
    assert.equal(formatQty(500, 'mL'), '500 mL');
    assert.equal(formatQty(500.00, 'mL'), '500 mL');
    assert.equal(formatQty(3.50, 'g'), '3.5 g');
    assert.equal(formatQty(1.234, 'L'), '1.23 L');
    assert.equal(formatQty(1.236, 'L'), '1.24 L');
    assert.equal(formatQty(0.1 + 0.2, 'g'), '0.3 g');
    assert.equal(formatQty(10, ''), '10');
    assert.equal(formatQty(null, 'pcs'), '0 pcs');
    assert.equal(formatQty(undefined, 'wafers'), '0 wafers');
    assert.equal(formatQty(-0.001, 'mg'), '0 mg');
});

test('computeLotExpiryState handles expired, expiring_soon (<=60 days), ok, none, and ignores depleted/disposed', () => {
    const today = '2026-11-29';

    // Expired by date
    assert.equal(
        computeLotExpiryState({ status: 'open', expires_at: '2026-11-28' }, today),
        'expired'
    );
    // Expired by explicit status even without date
    assert.equal(
        computeLotExpiryState({ status: 'expired', expires_at: null }, today),
        'expired'
    );
    // Expiring today (0 days) -> expiring_soon
    assert.equal(
        computeLotExpiryState({ status: 'open', expires_at: '2026-11-29' }, today),
        'expiring_soon'
    );
    // Expiring in exactly 60 days (2026-11-29 + 60 days = 2027-01-28) -> expiring_soon
    assert.equal(
        computeLotExpiryState({ status: 'sealed', expires_at: '2027-01-28' }, today),
        'expiring_soon'
    );
    // Expiring in 61 days (2027-01-29) -> ok
    assert.equal(
        computeLotExpiryState({ status: 'sealed', expires_at: '2027-01-29' }, today),
        'ok'
    );
    // No expiry date -> none
    assert.equal(
        computeLotExpiryState({ status: 'open', expires_at: null }, today),
        'none'
    );
    // Depleted and disposed are ignored even if past expiry date
    assert.equal(
        computeLotExpiryState({ status: 'depleted', expires_at: '2020-01-01' }, today),
        'none'
    );
    assert.equal(
        computeLotExpiryState({ status: 'disposed', expires_at: '2020-01-01' }, today),
        'none'
    );
});

test('isLotOverdue identifies checked-out lots past expected_return_date', () => {
    const today = '2026-11-29';

    assert.equal(
        isLotOverdue({ status: 'checked_out', expected_return_date: '2026-11-28' }, today),
        true
    );
    assert.equal(
        isLotOverdue({ status: 'checked_out', expected_return_date: '2026-11-29' }, today),
        false
    );
    assert.equal(
        isLotOverdue({ status: 'checked_out', expected_return_date: '2026-12-05' }, today),
        false
    );
    assert.equal(
        isLotOverdue({ status: 'checked_out', expected_return_date: null }, today),
        false
    );
    assert.equal(
        isLotOverdue({ status: 'open', expected_return_date: '2020-01-01' }, today),
        false
    );
});

test('computeItemStockSummary aggregates active, reserve, counts, checkouts, and stockStatus', () => {
    const today = '2026-11-29';
    const item = { id: 1, min_stock_threshold: 500 };

    const lots = [
        {
            id: 1,
            status: 'open',
            quantity_remaining: 300,
            reserve_quantity: 1000,
            expires_at: '2027-01-15' // expiring_soon
        },
        {
            id: 2,
            status: 'checked_out',
            quantity_remaining: 200,
            reserve_quantity: 0,
            expires_at: '2026-11-01', // expired
            expected_return_date: '2026-11-20' // overdue
        },
        {
            id: 3,
            status: 'checked_out',
            quantity_remaining: 150,
            reserve_quantity: 0,
            expires_at: '2028-06-01', // ok
            expected_return_date: '2026-12-10' // not overdue
        },
        {
            id: 4,
            status: 'depleted',
            quantity_remaining: 0,
            reserve_quantity: 500, // non-disposed lot reserve still counts
            expires_at: '2025-01-01'
        },
        {
            id: 5,
            status: 'disposed',
            quantity_remaining: 999,
            reserve_quantity: 999,
            expires_at: '2024-01-01'
        }
    ];

    const summary = computeItemStockSummary(item, lots, today);

    assert.equal(summary.totalActive, 650); // 300 + 200 + 150 (excludes depleted & disposed)
    assert.equal(summary.totalReserve, 1500); // 1000 + 500 (excludes disposed)
    assert.equal(summary.totalCombined, 2150);
    assert.equal(summary.stockStatus, 'available');
    assert.equal(summary.activeLotCount, 3);
    assert.equal(summary.depletedLotCount, 1);
    assert.equal(summary.expiredCount, 1);
    assert.equal(summary.expiringSoonCount, 1);
    assert.equal(summary.activeCheckouts.length, 2);
    assert.equal(summary.overdueCheckouts.length, 1);
    assert.equal(summary.overdueCheckouts[0].id, 2);
    assert.equal(summary.nearestExpiry, '2026-11-01');

    // Low stock threshold check (<= threshold)
    const lowSummary = computeItemStockSummary(
        { id: 2, min_stock_threshold: 500 },
        [{ id: 10, status: 'open', quantity_remaining: 500, reserve_quantity: 0 }],
        today
    );
    assert.equal(lowSummary.stockStatus, 'low_stock');

    // Out of stock check
    const emptySummary = computeItemStockSummary(
        { id: 3, min_stock_threshold: 100 },
        [{ id: 11, status: 'depleted', quantity_remaining: 0, reserve_quantity: 0 }],
        today
    );
    assert.equal(emptySummary.totalCombined, 0);
    assert.equal(emptySummary.stockStatus, 'out_of_stock');
});

test('pickFefoLot prefers non-expired, open over sealed, earliest expiry, and respects requestedQty', () => {
    const today = '2026-11-29';

    // 1. Prefers open over sealed when both valid
    const lots1 = [
        { id: 1, status: 'sealed', quantity_remaining: 1000, expires_at: '2027-01-01' },
        { id: 2, status: 'open', quantity_remaining: 400, expires_at: '2027-06-01' }
    ];
    assert.equal(pickFefoLot(lots1, 100, today)?.id, 2);

    // 2. Falls back to sealed when open does not have enough quantity_remaining
    assert.equal(pickFefoLot(lots1, 500, today)?.id, 1);

    // 3. Returns null when no lot meets requestedQty
    assert.equal(pickFefoLot(lots1, 2000, today), null);

    // 4. Prefers non-expired sealed lot over expired open lot
    const lots2 = [
        { id: 10, status: 'open', quantity_remaining: 500, expires_at: '2026-10-01' },
        { id: 11, status: 'sealed', quantity_remaining: 500, expires_at: '2027-05-01' }
    ];
    assert.equal(pickFefoLot(lots2, 50, today)?.id, 11);

    // 5. Among two open non-expired lots, picks earliest expires_at (dated before undated)
    const lots3 = [
        { id: 20, status: 'open', quantity_remaining: 200, expires_at: null },
        { id: 21, status: 'open', quantity_remaining: 200, expires_at: '2027-09-01' },
        { id: 22, status: 'open', quantity_remaining: 200, expires_at: '2027-03-01' }
    ];
    assert.equal(pickFefoLot(lots3, 50, today)?.id, 22);

    // 6. Ignores depleted and disposed lots
    const lots4 = [
        { id: 30, status: 'depleted', quantity_remaining: 100, expires_at: '2027-01-01' },
        { id: 31, status: 'disposed', quantity_remaining: 100, expires_at: '2027-01-01' }
    ];
    assert.equal(pickFefoLot(lots4, 0, today), null);
});
