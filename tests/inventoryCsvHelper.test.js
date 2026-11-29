import test from 'node:test';
import assert from 'node:assert/strict';
import {
    INVENTORY_CSV_HEADERS,
    generateInventoryCsvTemplate,
    exportInventoryToCsv,
    exportTransactionsToCsv,
    parseInventoryCsv
} from '../src/utils/inventoryCsvHelper.js';
import { parseRawCsv } from '../src/utils/csvHelper.js';

test('generateInventoryCsvTemplate produces standard headers and round-trips cleanly', () => {
    const template = generateInventoryCsvTemplate();
    const lines = template.split('\r\n');
    assert.ok(lines.length >= 4);
    assert.equal(lines[0], INVENTORY_CSV_HEADERS.join(','));

    const parsed = parseInventoryCsv(template);
    assert.equal(parsed.detectedFormat, 'standard');
    assert.equal(parsed.errors.length, 0);
    assert.ok(parsed.records.length >= 3);

    const ethanol = parsed.records.find((r) => r.item.name.includes('Ethanol'));
    assert.ok(ethanol);
    assert.equal(ethanol.item.major_category, 'common_chemicals');
    assert.equal(ethanol.item.unit, 'mL');
    assert.deepEqual(ethanol.item.ghs_hazards, ['flammable', 'irritant']);
    assert.equal(ethanol.item.requires_approval, false);
    assert.equal(ethanol.lot.quantity_remaining, 800);
    assert.equal(ethanol.lot.reserve_quantity, 2000);
});

test('parseInventoryCsv parses Legacy Cleanroom CSV with NBSP numbers, Volume multiplication, quotes, and Wafer mapping', () => {
    const cleanroomCsv = [
        'Title,Category,Availability,Volume,Quantity,Stock,Location,Supplier,Comments',
        '"Hydrofluoric Acid (HF) 5%",Acid,Available,"5\u00A0000",1,2,Cleanroom,Eurochemicals,',
        '"Cleanroom Wipes ""9""x9""",General Supplies,Available,,3,5,Cleanroom,Contec,"Lint-free, sealed"',
        '"Silicon DSP 6"" wafer",Wafer,Low Quantity,,4,0,Cleanroom Wafer Cabinet,SEH Europe Ltd.,'
    ].join('\n');

    const parsed = parseInventoryCsv(cleanroomCsv);
    assert.equal(parsed.detectedFormat, 'cleanroom_legacy');
    assert.equal(parsed.errors.length, 0);
    assert.equal(parsed.records.length, 3);

    // 1. Chemical row: 5\u00A0000 * 1 = 5000 active, 5\u00A0000 * 2 = 10000 reserve
    const hf = parsed.records[0];
    assert.equal(hf.item.name, 'Hydrofluoric Acid (HF) 5%');
    assert.equal(hf.item.major_category, 'cleanroom_inventory');
    assert.equal(hf.item.subcategory, 'Acid');
    assert.equal(hf.item.unit, 'mL');
    assert.equal(hf.item.default_container_size, 5000);
    assert.equal(hf.item.storage_condition, 'acid_cabinet');
    assert.equal(hf.lot.quantity_remaining, 5000);
    assert.equal(hf.lot.reserve_quantity, 10000);
    assert.deepEqual(hf.lot.lot_specs, { bottle_volume_ml: 5000 });

    // 2. Quoted ""9""x9""
    const wipes = parsed.records[1];
    assert.equal(wipes.item.name, 'Cleanroom Wipes "9"x9"');
    assert.equal(wipes.item.major_category, 'cleanroom_inventory');
    assert.equal(wipes.item.unit, 'pcs');
    assert.equal(wipes.lot.quantity_remaining, 3);
    assert.equal(wipes.lot.reserve_quantity, 5);

    // 3. Wafer row maps to wafer_inventory regardless of cleanroom_legacy format
    const wafer = parsed.records[2];
    assert.equal(wafer.item.major_category, 'wafer_inventory');
    assert.equal(wafer.item.unit, 'wafers');
    assert.equal(wafer.lot.quantity_remaining, 4);

    // Check explicit defaultMajorCategory override behavior
    const specialParsed = parseInventoryCsv(cleanroomCsv, 'special_chemicals');
    assert.equal(specialParsed.records[0].item.major_category, 'special_chemicals');
    assert.equal(specialParsed.records[2].item.major_category, 'wafer_inventory');

    const waferDefaultParsed = parseInventoryCsv(cleanroomCsv, 'wafer_inventory');
    assert.equal(waferDefaultParsed.records[0].item.major_category, 'cleanroom_inventory');
    assert.equal(waferDefaultParsed.records[2].item.major_category, 'wafer_inventory');
});

test('parseInventoryCsv handles quoted 9""x9"" cleanly in Cleanroom Legacy format', () => {
    const csv = 'Title,Category,Availability,Volume,Quantity,Stock\n"Cleanroom Wipes 9""x9""",General Supplies,Available,,10,2';
    const parsed = parseInventoryCsv(csv);
    assert.equal(parsed.detectedFormat, 'cleanroom_legacy');
    assert.equal(parsed.errors.length, 0);
    assert.equal(parsed.records[0].item.name, 'Cleanroom Wipes 9"x9"');
    assert.equal(parsed.records[0].lot.quantity_remaining, 10);
    assert.equal(parsed.records[0].lot.reserve_quantity, 2);
});

test('parseInventoryCsv parses Legacy Wafer CSV stripping SharePoint JSON arrays and building specs', () => {
    const waferCsv = [
        'Title,Diameter,Material / Substrate,Dopant,Orientation,Polish,Grade,Thickness (um),Coating,Coating Thickness (nm),Resistivity (Ohm-cm),TTV (um),Part Number,Lot / Batch ID,Box Code,Quantity,Initial Quantity,Supplier,Owner,Notes',
        '"4 inch - Si (1500 nm wet SiO2) - Lot 25196","[""4 inch""]","[""Si""]","[""p-type (Boron)""]","[""(100)""]","[""SSP""]",Prime,525,"[""SiO2""]","1\u00A0500","1 - 10",10,WWD4 0525 250B 1314 SXX3,25196,7XE / OC2,18,25,MicroChemicals,B.A.,"Handwritten Box #1"'
    ].join('\n');

    const parsed = parseInventoryCsv(waferCsv);
    assert.equal(parsed.detectedFormat, 'wafer_legacy');
    assert.equal(parsed.errors.length, 0);
    assert.equal(parsed.records.length, 1);

    const rec = parsed.records[0];
    assert.equal(rec.item.major_category, 'wafer_inventory');
    assert.equal(rec.item.subcategory, 'Coated Silicon');
    assert.equal(rec.item.unit, 'wafers');
    assert.equal(rec.item.name, '4 inch Si (SiO2 1500 nm) — SSP (p-type (Boron))');
    assert.deepEqual(rec.item.specs, {
        diameter: '4 inch',
        material: 'Si',
        dopant: 'p-type (Boron)',
        orientation: '(100)',
        polish: 'SSP',
        grade: 'Prime',
        thickness_um: 525,
        coating: 'SiO2',
        coating_thickness_nm: 1500,
        resistivity_ohm_cm: '1 - 10',
        ttv_um: 10,
        part_number: 'WWD4 0525 250B 1314 SXX3'
    });
    assert.equal(rec.lot.lot_number, '25196');
    assert.equal(rec.lot.box_code, '7XE / OC2');
    assert.equal(rec.lot.quantity_remaining, 18);
    assert.equal(rec.lot.quantity_initial, 25);
    assert.equal(rec.lot.owner_label, 'B.A.');
    assert.deepEqual(rec.lot.lot_specs, { source_title: '4 inch - Si (1500 nm wet SiO2) - Lot 25196' });
});

test('parseInventoryCsv reports descriptive validation errors for standard CSV', () => {
    const badCsv = [
        'name,major_category,unit,ghs_hazards,storage_condition,requires_approval',
        ',common_chemicals,mL,flammable,room_temp,false',
        'Acetone,invalid_cat,liters,unknown_hazard,bad_storage,maybe'
    ].join('\n');

    const parsed = parseInventoryCsv(badCsv);
    assert.equal(parsed.detectedFormat, 'standard');
    assert.equal(parsed.records.length, 0);
    assert.equal(parsed.errors.length, 2);
    assert.ok(parsed.errors[0].errors.some((e) => e.includes('name is required')));
    assert.ok(parsed.errors[1].errors.some((e) => e.includes('major_category')));
    assert.ok(parsed.errors[1].errors.some((e) => e.includes('unit')));
    assert.ok(parsed.errors[1].errors.some((e) => e.includes('GHS hazard')));
    assert.ok(parsed.errors[1].errors.some((e) => e.includes('storage_condition')));
    assert.ok(parsed.errors[1].errors.some((e) => e.includes('requires_approval')));
});

test('exportInventoryToCsv and exportTransactionsToCsv escape commas, quotes, and newlines properly', () => {
    const items = [
        {
            name: 'Wipes "9x9", Sterile',
            major_category: 'cleanroom_inventory',
            subcategory: 'General Supplies',
            unit: 'pcs',
            ghs_hazards: ['flammable', 'irritant'],
            storage_condition: 'cleanroom_shelf',
            requires_approval: false,
            is_returnable: true,
            lots: [
                {
                    lot_number: 'L-1',
                    quantity_remaining: 50,
                    reserve_quantity: 100,
                    notes: 'Line 1\nLine 2'
                }
            ]
        }
    ];

    const itemCsv = exportInventoryToCsv(items);
    const parsedBack = parseRawCsv(itemCsv);
    assert.equal(parsedBack.length, 2);
    assert.deepEqual(parsedBack[0], INVENTORY_CSV_HEADERS);
    assert.equal(parsedBack[1][0], 'Wipes "9x9", Sterile');
    assert.equal(parsedBack[1][7], 'flammable;irritant');
    assert.equal(parsedBack[1][25], 'Line 1\nLine 2');

    const txs = [
        {
            id: 42,
            created_at: '2026-11-29T10:00:00Z',
            item: { name: 'Acetone, HPLC', major_category: 'common_chemicals', unit: 'mL' },
            lot: { lot_number: 'AC-01', box_code: '' },
            action: 'withdraw',
            quantity_delta: -250,
            balance_after: 750,
            unit: 'mL',
            user: { full_name: 'Alice "Lab" User' },
            project: 'MEMS-2026',
            notes: 'Cleaned wafers\nRinsed'
        }
    ];

    const txCsv = exportTransactionsToCsv(txs);
    const txRows = parseRawCsv(txCsv);
    assert.equal(txRows.length, 2);
    assert.equal(txRows[1][2], 'Acetone, HPLC');
    assert.equal(txRows[1][10], 'Alice "Lab" User');
    assert.equal(txRows[1][14], 'Cleaned wafers\nRinsed');
});
