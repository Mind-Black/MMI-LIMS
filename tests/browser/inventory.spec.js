import { test, expect } from '@playwright/test';

const USER_ID = '11111111-1111-1111-1111-111111111111';
const ADMIN_ID = '22222222-2222-2222-2222-222222222222';

function createFixtureData() {
    const profiles = [
        {
            id: USER_ID,
            first_name: 'Test',
            last_name: 'Member',
            email: 'a@example.com',
            phone: '+370 600 00001',
            job_title: 'Scientist',
            access_level: 'user',
            is_approved: true,
            licenses: { 1: 'level_3' },
            projects: ['Plasmonics', 'Photolithography'],
        },
        {
            id: ADMIN_ID,
            first_name: 'Lab',
            last_name: 'Manager',
            email: 'manager@example.com',
            phone: '+370 600 00002',
            job_title: 'Cleanroom Lead',
            access_level: 'admin',
            is_approved: true,
            licenses: {},
            projects: ['General'],
        },
    ];

    const items = [
        {
            id: 101,
            name: 'Ethanol 96%',
            major_category: 'common_chemicals',
            subcategory: 'Solvent',
            description: 'General rinsing solvent',
            unit: 'mL',
            default_container_size: 1000,
            min_stock_threshold: 500,
            cas_number: '64-17-5',
            ghs_hazards: ['flammable', 'irritant'],
            storage_condition: 'flammables_cabinet',
            sds_url: 'https://example.com/sds/ethanol',
            product_url: 'https://example.com/product/ethanol',
            supplier: 'Eurochemicals',
            requires_approval: false,
            is_returnable: true,
            specs: {},
            primary_responsible_id: ADMIN_ID,
            secondary_responsible_id: null,
            is_archived: false,
            created_at: '2026-01-10T08:00:00Z',
            updated_at: '2026-01-10T08:00:00Z',
        },
        {
            id: 102,
            name: 'Gold(III) Chloride Trihydrate',
            major_category: 'special_chemicals',
            subcategory: 'Precursor',
            description: 'High-purity precursor',
            unit: 'g',
            default_container_size: 5,
            min_stock_threshold: 1,
            cas_number: '16961-25-4',
            ghs_hazards: ['corrosive', 'environmental'],
            storage_condition: 'desiccator',
            sds_url: null,
            product_url: null,
            supplier: 'Sigma-Aldrich',
            requires_approval: true,
            is_returnable: true,
            specs: {},
            primary_responsible_id: ADMIN_ID,
            secondary_responsible_id: null,
            is_archived: false,
            created_at: '2026-01-11T08:00:00Z',
            updated_at: '2026-01-11T08:00:00Z',
        },
        {
            id: 103,
            name: 'AZ 1518 Photoresist',
            major_category: 'cleanroom_inventory',
            subcategory: 'Resist',
            description: 'Positive tone photoresist',
            unit: 'mL',
            default_container_size: 500,
            min_stock_threshold: 100,
            cas_number: '108-65-6',
            ghs_hazards: ['flammable'],
            storage_condition: 'fridge_4c',
            sds_url: null,
            product_url: null,
            supplier: 'MicroChemicals',
            requires_approval: false,
            is_returnable: true,
            specs: {},
            primary_responsible_id: ADMIN_ID,
            secondary_responsible_id: null,
            is_archived: false,
            created_at: '2026-01-12T08:00:00Z',
            updated_at: '2026-01-12T08:00:00Z',
        },
        {
            id: 104,
            name: '4 inch CZ-Si — DSP (p-type (Boron))',
            major_category: 'wafer_inventory',
            subcategory: 'Silicon',
            description: 'Prime silicon substrate',
            unit: 'wafers',
            default_container_size: 25,
            min_stock_threshold: 5,
            cas_number: null,
            ghs_hazards: [],
            storage_condition: 'cleanroom_shelf',
            sds_url: null,
            product_url: null,
            supplier: 'MicroChemicals',
            requires_approval: false,
            is_returnable: true,
            specs: {
                diameter: '4 inch',
                material: 'Silicon',
                dopant: 'p-type (Boron)',
                orientation: '(100)',
                polish: 'DSP',
                coating: 'SiO2',
                coating_thickness_nm: 300,
                thickness_um: 525,
                resistivity_ohm_cm: '1-10',
                part_number: 'WSA4-525-B',
            },
            primary_responsible_id: ADMIN_ID,
            secondary_responsible_id: null,
            is_archived: false,
            created_at: '2026-01-13T08:00:00Z',
            updated_at: '2026-01-13T08:00:00Z',
        },
    ];

    const lots = [
        {
            id: 1001,
            item_id: 101,
            lot_number: 'ETH-2026-01',
            box_code: null,
            part_number: null,
            status: 'open',
            quantity_remaining: 800,
            quantity_initial: 1000,
            reserve_quantity: 1000,
            storage_location: 'Wet Lab Flammables Cabinet',
            funding_project: 'General',
            owner_label: null,
            purchased_at: '2026-01-15',
            opened_at: '2026-02-01',
            expires_at: '2035-06-01',
            checked_out_by: null,
            checked_out_at: null,
            checked_out_project: null,
            expected_return_date: null,
            lot_specs: {},
            notes: 'Main bench bottle',
            created_at: '2026-01-15T09:00:00Z',
            updated_at: '2026-01-15T09:00:00Z',
        },
        {
            id: 1002,
            item_id: 102,
            lot_number: 'HAUCL4-01',
            box_code: null,
            part_number: null,
            status: 'open',
            quantity_remaining: 3.5,
            quantity_initial: 5,
            reserve_quantity: 0,
            storage_location: 'Desiccator A',
            funding_project: 'Plasmonics',
            owner_label: null,
            purchased_at: '2026-01-10',
            opened_at: '2026-01-20',
            expires_at: '2035-01-01',
            checked_out_by: null,
            checked_out_at: null,
            checked_out_project: null,
            expected_return_date: null,
            lot_specs: {},
            notes: null,
            created_at: '2026-01-10T09:00:00Z',
            updated_at: '2026-01-10T09:00:00Z',
        },
        {
            id: 1003,
            item_id: 103,
            lot_number: 'AZ-2026-09',
            box_code: 'CR-F1',
            part_number: null,
            status: 'open',
            quantity_remaining: 350,
            quantity_initial: 500,
            reserve_quantity: 500,
            storage_location: 'Cleanroom Fridge #1',
            funding_project: 'Photolithography',
            owner_label: null,
            purchased_at: '2026-02-01',
            opened_at: '2026-02-10',
            expires_at: '2035-08-01',
            checked_out_by: null,
            checked_out_at: null,
            checked_out_project: null,
            expected_return_date: null,
            lot_specs: {},
            notes: null,
            created_at: '2026-02-01T09:00:00Z',
            updated_at: '2026-02-01T09:00:00Z',
        },
        {
            id: 1004,
            item_id: 104,
            lot_number: 'WAF-25819',
            box_code: 'QA1-740',
            part_number: 'WSA4-525-B',
            status: 'open',
            quantity_remaining: 18,
            quantity_initial: 25,
            reserve_quantity: 0,
            storage_location: 'Cleanroom Wafer Cabinet',
            funding_project: 'Plasmonics',
            owner_label: 'T.M.',
            purchased_at: '2026-01-20',
            opened_at: '2026-01-22',
            expires_at: null,
            checked_out_by: null,
            checked_out_at: null,
            checked_out_project: null,
            expected_return_date: null,
            lot_specs: {},
            notes: 'Prime CZ-Si cassette',
            created_at: '2026-01-20T09:00:00Z',
            updated_at: '2026-01-20T09:00:00Z',
        },
    ];

    const transactions = [];
    const requests = [];

    return { profiles, items, lots, transactions, requests };
}

async function setupInventorySession(page, { role = 'user' } = {}) {
    const state = createFixtureData();
    const currentUser = {
        ...state.profiles[0],
        access_level: role,
    };
    state.profiles[0] = currentUser;

    const rpcPayloads = {
        withdraw: [],
        checkout: [],
        return: [],
        submitRequest: [],
        reviewRequest: [],
    };

    await page.addInitScript(() => localStorage.setItem('mmi_tutorial_seen', 'true'));
    await page.addInitScript(
        ({ id }) =>
            localStorage.setItem(
                'sb-localhost-auth-token',
                JSON.stringify({
                    access_token: 'test-token',
                    refresh_token: 'refresh',
                    expires_at: 4102444800,
                    expires_in: 3600,
                    token_type: 'bearer',
                    user: { id, email: 'a@example.com', aud: 'authenticated' },
                })
            ),
        { id: USER_ID }
    );

    await page.route('http://localhost:54321/**', async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        const path = url.pathname;
        let body = [];

        if (path.includes('/auth/v1/user')) {
            body = { id: USER_ID, email: 'a@example.com' };
        } else if (path.includes('/rpc/has_calendar_token')) {
            body = false;
        } else if (path.includes('/rpc/withdraw_inventory_lot')) {
            const payload = req.postDataJSON();
            rpcPayloads.withdraw.push(payload);
            const lot = state.lots.find((l) => l.id === payload.p_lot_id);
            if (lot) {
                if (payload.p_from_reserve) {
                    lot.reserve_quantity = Math.max(0, Number(lot.reserve_quantity) - Number(payload.p_quantity));
                } else {
                    lot.quantity_remaining = Math.max(0, Number(lot.quantity_remaining) - Number(payload.p_quantity));
                }
                const item = state.items.find((i) => i.id === lot.item_id);
                state.transactions.unshift({
                    id: state.transactions.length + 1,
                    item_id: lot.item_id,
                    lot_id: lot.id,
                    action: 'withdraw',
                    quantity_delta: -Number(payload.p_quantity),
                    balance_after: lot.quantity_remaining,
                    unit: item?.unit || 'mL',
                    user_id: USER_ID,
                    performed_by: USER_ID,
                    project: payload.p_project || 'General',
                    booking_id: payload.p_booking_id ?? null,
                    notes: payload.p_notes ?? null,
                    created_at: new Date().toISOString(),
                    item: item ? { id: item.id, name: item.name, major_category: item.major_category, subcategory: item.subcategory, unit: item.unit } : null,
                    lot: { id: lot.id, lot_number: lot.lot_number, box_code: lot.box_code, part_number: lot.part_number },
                    user: currentUser,
                    actor: currentUser,
                });
                body = lot;
            }
        } else if (path.includes('/rpc/checkout_inventory_lot')) {
            const payload = req.postDataJSON();
            rpcPayloads.checkout.push(payload);
            const lot = state.lots.find((l) => l.id === payload.p_lot_id);
            if (lot) {
                lot.status = 'checked_out';
                lot.checked_out_by = USER_ID;
                lot.checked_out_at = new Date().toISOString();
                lot.checked_out_project = payload.p_project || 'General';
                lot.expected_return_date = payload.p_expected_return_date || null;
                body = lot;
            }
        } else if (path.includes('/rpc/return_inventory_lot')) {
            const payload = req.postDataJSON();
            rpcPayloads.return.push(payload);
            const lot = state.lots.find((l) => l.id === payload.p_lot_id);
            if (lot) {
                lot.status = payload.p_mark_depleted ? 'depleted' : 'open';
                if (payload.p_mark_depleted) {
                    lot.quantity_remaining = 0;
                } else if (payload.p_quantity_remaining !== null && payload.p_quantity_remaining !== undefined) {
                    lot.quantity_remaining = Number(payload.p_quantity_remaining);
                }
                lot.checked_out_by = null;
                lot.checked_out_at = null;
                lot.checked_out_project = null;
                lot.expected_return_date = null;
                body = lot;
            }
        } else if (path.includes('/rpc/submit_inventory_request')) {
            const payload = req.postDataJSON();
            rpcPayloads.submitRequest.push(payload);
            const created = {
                id: state.requests.length + 1,
                item_id: payload.p_item_id,
                lot_id: payload.p_lot_id ?? null,
                user_id: USER_ID,
                request_type: payload.p_request_type,
                requested_quantity: payload.p_quantity,
                project: payload.p_project || 'General',
                expected_return_date: payload.p_expected_return_date ?? null,
                notes: payload.p_notes ?? null,
                status: 'pending',
                reviewed_by: null,
                reviewed_at: null,
                review_notes: null,
                created_at: new Date().toISOString(),
            };
            state.requests.unshift(created);
            body = created;
        } else if (path.includes('/rpc/review_inventory_request')) {
            const payload = req.postDataJSON();
            rpcPayloads.reviewRequest.push(payload);
            const target = state.requests.find((r) => r.id === payload.p_request_id);
            if (target) {
                target.status = payload.p_approve ? 'approved' : 'rejected';
                target.reviewed_by = USER_ID;
                target.reviewed_at = new Date().toISOString();
                target.review_notes = payload.p_review_notes ?? null;
                body = target;
            }
        } else if (path.includes('inventory_items')) {
            body = state.items;
        } else if (path.includes('inventory_lots')) {
            body = state.lots;
        } else if (path.includes('inventory_transactions')) {
            body = state.transactions;
        } else if (path.includes('inventory_requests')) {
            body = state.requests;
        } else if (path.includes('profiles')) {
            const single = req.headers().accept?.includes('vnd.pgrst.object');
            body = single ? currentUser : state.profiles;
        } else if (path.includes('tools')) {
            body = [{ id: 1, name: 'Test equipment', category: 'Metrology', status: 'up', license_req: true }];
        } else if (path.includes('bookings') || path.includes('training_requests')) {
            body = [];
        }

        await route.fulfill({
            json: body,
            headers: { 'Access-Control-Allow-Origin': '*' },
        });
    });

    return { state, rpcPayloads };
}

test.describe('Lab Inventory Management', () => {
    test('displays all 4 major category tabs, switches to Wafer Inventory with spec chips, and searches by lot and name', async ({ page }) => {
        await setupInventorySession(page);
        await page.goto('./?view=inventory');

        await expect(page.getByRole('heading', { name: 'Lab Inventory' })).toBeVisible();

        const tablist = page.getByRole('tablist', { name: 'Inventory major categories' });
        await expect(tablist.getByRole('tab', { name: /All/ })).toBeVisible();
        await expect(tablist.getByRole('tab', { name: /Common chemicals/ })).toBeVisible();
        await expect(tablist.getByRole('tab', { name: /Special chemicals/ })).toBeVisible();
        await expect(tablist.getByRole('tab', { name: /Cleanroom Inventory/ })).toBeVisible();
        await expect(tablist.getByRole('tab', { name: /Wafer Inventory/ })).toBeVisible();

        // Switch to Wafer Inventory tab
        await tablist.getByRole('tab', { name: /Wafer Inventory/ }).click();

        const table = page.getByRole('region', { name: 'Inventory catalog table' });
        await expect(table).toContainText('4 inch CZ-Si — DSP (p-type (Boron))');
        await expect(table).not.toContainText('Ethanol 96%');

        // Verify structured wafer spec chips
        const waferSpecs = table.getByLabel('Wafer specifications').first();
        await expect(waferSpecs).toContainText('4 inch');
        await expect(waferSpecs).toContainText('Silicon');
        await expect(waferSpecs).toContainText('p-type (Boron)');
        await expect(waferSpecs).toContainText('(100)');
        await expect(waferSpecs).toContainText('DSP');
        await expect(waferSpecs).toContainText('SiO2 (300 nm)');
        await expect(waferSpecs).toContainText('525 µm');
        await expect(waferSpecs).toContainText('1-10 Ω·cm');
        await expect(waferSpecs).toContainText('P/N WSA4-525-B');

        // Switch back to All and search by lot number then item name
        await tablist.getByRole('tab', { name: /All/ }).click();
        const searchInput = page.getByRole('searchbox', { name: 'Search inventory' });
        await searchInput.fill('WAF-25819');
        await expect(table).toContainText('4 inch CZ-Si — DSP (p-type (Boron))');
        await expect(table).not.toContainText('Ethanol 96%');

        await searchInput.fill('Ethanol');
        await expect(table).toContainText('Ethanol 96%');
        await expect(table).not.toContainText('4 inch CZ-Si — DSP (p-type (Boron))');
    });

    test('expands lot details, performs Withdraw, Check Out, Active Checkouts inspection, and Return', async ({ page }) => {
        const { rpcPayloads } = await setupInventorySession(page);
        await page.goto('./?view=inventory');

        const table = page.getByRole('region', { name: 'Inventory catalog table' });
        await expect(table).toContainText('Ethanol 96%');

        // Expand Ethanol 96% row to reveal tracked lots
        await page.getByRole('button', { name: 'Toggle lots for Ethanol 96%' }).click();
        await expect(table).toContainText('Tracked Lots / Containers (1)');
        await expect(table).toContainText('Lot ETH-2026-01');

        // Perform Withdraw from expanded lot
        await table.getByTitle('Withdraw from this lot').click();

        const withdrawDialog = page.getByRole('dialog', { name: /Withdraw Stock/i });
        await expect(withdrawDialog).toBeVisible();
        await withdrawDialog.getByLabel('Quantity (mL)', { exact: false }).fill('50');
        await withdrawDialog.getByLabel('Project', { exact: true }).selectOption('Plasmonics');
        await withdrawDialog.getByRole('button', { name: 'Confirm Withdrawal' }).click();

        await expect(withdrawDialog).toBeHidden();
        expect(rpcPayloads.withdraw).toEqual([
            {
                p_lot_id: 1001,
                p_quantity: 50,
                p_project: 'Plasmonics',
                p_booking_id: null,
                p_notes: null,
                p_from_reserve: false,
            },
        ]);
        await expect(table).toContainText('750 mL');

        // Perform Check Out
        await table.getByTitle('Check out this container').click();
        const checkoutDialog = page.getByRole('dialog', { name: /Check Out Item/i });
        await expect(checkoutDialog).toBeVisible();
        await checkoutDialog.getByLabel('Project', { exact: true }).selectOption('Photolithography');
        await checkoutDialog.getByLabel('Expected Return Date', { exact: false }).fill('2035-03-01');
        await checkoutDialog.getByRole('button', { name: 'Confirm Checkout' }).click();

        await expect(checkoutDialog).toBeHidden();
        expect(rpcPayloads.checkout).toEqual([
            {
                p_lot_id: 1001,
                p_project: 'Photolithography',
                p_expected_return_date: '2035-03-01',
                p_notes: null,
            },
        ]);
        await expect(table).toContainText('Checked out by Test Member');

        // Switch to Active Checkouts view and Return the lot
        await page.getByRole('button', { name: /Active Checkouts/ }).first().click();
        await expect(page.getByRole('heading', { name: /Active Custody \/ Checkouts/ })).toBeVisible();
        await expect(page.getByText('My Checkout', { exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Return' }).first().click();

        const returnDialog = page.getByRole('dialog', { name: /Return Checked-Out Lot/i });
        await expect(returnDialog).toBeVisible();
        await returnDialog.getByLabel('Remaining Quantity (mL)', { exact: false }).fill('700');
        await returnDialog.getByRole('button', { name: 'Confirm Return' }).click();

        await expect(returnDialog).toBeHidden();
        expect(rpcPayloads.return).toEqual([
            {
                p_lot_id: 1001,
                p_quantity_remaining: 700,
                p_mark_depleted: false,
                p_notes: null,
            },
        ]);
        await expect(page.getByText('No active container checkouts in the lab.')).toBeVisible();
    });

    test('mobile viewport (390x844) renders inventory cards cleanly without horizontal overflow', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await setupInventorySession(page);
        await page.goto('./?view=inventory');

        await expect(page.getByRole('heading', { name: 'Lab Inventory' })).toBeVisible();
        await expect(page.getByRole('region', { name: 'Inventory catalog table' })).toBeHidden();

        const mobileCards = page.getByRole('region', { name: 'Inventory catalog cards' });
        await expect(mobileCards).toBeVisible();
        await expect(mobileCards).toContainText('Ethanol 96%');

        // Verify accessible touch-sized buttons on mobile cards
        const firstWithdrawBtn = mobileCards.getByRole('button', { name: 'Withdraw' }).first();
        await expect(firstWithdrawBtn).toBeVisible();
        const btnBox = await firstWithdrawBtn.boundingBox();
        expect(btnBox.height).toBeGreaterThanOrEqual(40);
        expect(btnBox.x + btnBox.width).toBeLessThanOrEqual(390);

        // Verify Mobile Navigation has Inventory tab for non-admin user
        const mobileNav = page.getByRole('navigation', { name: 'Mobile Navigation' });
        await expect(mobileNav.getByRole('button', { name: 'Inventory' })).toBeVisible();

        // Verify zero horizontal overflow
        const noOverflow = await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth + 1
        );
        expect(noOverflow).toBe(true);
    });
});
