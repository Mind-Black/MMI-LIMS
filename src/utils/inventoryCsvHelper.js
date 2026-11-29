/**
 * inventoryCsvHelper.js
 * CSV template generation, export, and multi-format import parsing
 * (Standard MMI-LIMS, Legacy Cleanroom Inventory, Legacy Wafer Inventory).
 */

import { parseRawCsv, escapeCsvField } from './csvHelper.js';
import { getVilniusNow } from './bookingUtils.js';
import {
    INVENTORY_MAJOR_CATEGORIES,
    INVENTORY_UNITS,
    GHS_HAZARDS,
    STORAGE_CONDITIONS,
    LOT_STATUSES
} from './inventoryConstants.js';

export const INVENTORY_CSV_HEADERS = [
    'name',
    'major_category',
    'subcategory',
    'unit',
    'default_container_size',
    'min_stock_threshold',
    'cas_number',
    'ghs_hazards',
    'storage_condition',
    'supplier',
    'product_url',
    'sds_url',
    'requires_approval',
    'is_returnable',
    'lot_number',
    'box_code',
    'part_number',
    'quantity_remaining',
    'reserve_quantity',
    'storage_location',
    'funding_project',
    'owner_label',
    'purchased_at',
    'opened_at',
    'expires_at',
    'notes'
];

export const INVENTORY_CSV_SAMPLE_DATA = [
    {
        name: 'Ethanol 96% (Technical / Lab Grade)',
        major_category: 'common_chemicals',
        subcategory: 'Solvent',
        unit: 'mL',
        default_container_size: '1000',
        min_stock_threshold: '500',
        cas_number: '64-17-5',
        ghs_hazards: 'flammable;irritant',
        storage_condition: 'flammables_cabinet',
        supplier: 'Eurochemicals',
        product_url: '',
        sds_url: '',
        requires_approval: 'false',
        is_returnable: 'true',
        lot_number: 'ETH-2026-01',
        box_code: '',
        part_number: '',
        quantity_remaining: '800',
        reserve_quantity: '2000',
        storage_location: 'Wet Lab Flammables Cabinet',
        funding_project: 'General',
        owner_label: '',
        purchased_at: '2026-01-15',
        opened_at: '2026-02-01',
        expires_at: '2028-06-01',
        notes: 'General laboratory cleaning and rinsing solvent.'
    },
    {
        name: 'Gold(III) Chloride Trihydrate (HAuCl4·3H2O)',
        major_category: 'special_chemicals',
        subcategory: 'Precursor',
        unit: 'g',
        default_container_size: '5',
        min_stock_threshold: '1',
        cas_number: '16961-25-4',
        ghs_hazards: 'corrosive;irritant;environmental',
        storage_condition: 'desiccator',
        supplier: 'Sigma-Aldrich',
        product_url: '',
        sds_url: '',
        requires_approval: 'true',
        is_returnable: 'true',
        lot_number: 'HAUCL4-01',
        box_code: '',
        part_number: '',
        quantity_remaining: '3.5',
        reserve_quantity: '0',
        storage_location: 'Wet Lab Desiccator',
        funding_project: 'Plasmonics',
        owner_label: '',
        purchased_at: '2026-01-10',
        opened_at: '2026-01-20',
        expires_at: '2029-01-01',
        notes: 'High-value precious metal precursor'
    },
    {
        name: '4 inch CZ-Si — DSP (p-type (Boron))',
        major_category: 'wafer_inventory',
        subcategory: 'Silicon',
        unit: 'wafers',
        default_container_size: '25',
        min_stock_threshold: '5',
        cas_number: '',
        ghs_hazards: '',
        storage_condition: 'cleanroom_shelf',
        supplier: 'MicroChemicals',
        product_url: '',
        sds_url: '',
        requires_approval: 'false',
        is_returnable: 'true',
        lot_number: '25819',
        box_code: 'QA1 / 740',
        part_number: 'WSA4 0525 155B 1314 SNN1',
        quantity_remaining: '18',
        reserve_quantity: '0',
        storage_location: 'Cleanroom Wafer Cabinet',
        funding_project: 'B.A.',
        owner_label: 'B.A.',
        purchased_at: '',
        opened_at: '',
        expires_at: '',
        notes: 'Prime CZ-Si wafer, (100), 525 um'
    }
];

const TRANSACTION_CSV_HEADERS = [
    'id',
    'created_at',
    'item_name',
    'major_category',
    'lot_number',
    'box_code',
    'action',
    'quantity_delta',
    'balance_after',
    'unit',
    'user_name',
    'performed_by_name',
    'project',
    'booking_id',
    'notes'
];

const VALID_CATEGORIES = new Set(Object.keys(INVENTORY_MAJOR_CATEGORIES));
const VALID_HAZARDS = new Set(Object.keys(GHS_HAZARDS));
const VALID_STORAGE = new Set(Object.keys(STORAGE_CONDITIONS));
const VALID_LOT_STATUSES = new Set(Object.keys(LOT_STATUSES));
const UNIT_BY_LOWER = new Map(INVENTORY_UNITS.map((u) => [u.toLowerCase(), u]));

const CHEMICAL_LEGACY_CATEGORIES = new Set([
    'acid',
    'base',
    'developer',
    'remover',
    'resist',
    'solvent',
    'oxidizer',
    'chemical',
    'chemicals',
    'etchant',
    'precursor',
    'silane',
    'aqueous'
]);

const NON_CHEMICAL_LEGACY_CATEGORIES = new Set([
    'wafer',
    'wafers',
    'gloves',
    'disposable coveralls',
    'disposable garments',
    'reusable garments',
    'general supplies',
    'garments',
    'supplies'
]);

/**
 * Triggers a client-side CSV file download when running in a browser environment.
 */
function triggerCsvDownload(csvContent, filename) {
    if (typeof document === 'undefined' || !filename) return;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

/**
 * Generates an RFC 4180 CSV template string with standard inventory headers and sample rows.
 */
export function generateInventoryCsvTemplate() {
    const headerLine = INVENTORY_CSV_HEADERS.join(',');
    const rows = INVENTORY_CSV_SAMPLE_DATA.map((item) =>
        INVENTORY_CSV_HEADERS.map((h) => escapeCsvField(item[h])).join(',')
    );
    return [headerLine, ...rows].join('\r\n');
}

/**
 * Triggers a client-side download of the standard inventory CSV template.
 */
export function downloadInventoryCsvTemplate(filename = 'inventory_template.csv') {
    const csvContent = generateInventoryCsvTemplate();
    triggerCsvDownload(csvContent, filename);
    return csvContent;
}

/**
 * Exports inventory items (and their lots) to RFC 4180 CSV using INVENTORY_CSV_HEADERS.
 * Returns the generated CSV string and triggers a browser download if in DOM context.
 */
export function exportInventoryToCsv(itemsWithLots = [], filename = 'inventory_export.csv') {
    const headerLine = INVENTORY_CSV_HEADERS.join(',');
    const rows = [];

    for (const entry of Array.isArray(itemsWithLots) ? itemsWithLots : []) {
        if (!entry) continue;
        const item = entry.item || entry;
        const lots = Array.isArray(entry.lots) && entry.lots.length > 0
            ? entry.lots
            : (entry.lot ? [entry.lot] : [entry]);

        for (const lot of lots) {
            const rowData = {
                name: item.name ?? '',
                major_category: item.major_category ?? '',
                subcategory: item.subcategory ?? '',
                unit: item.unit ?? '',
                default_container_size: item.default_container_size ?? '',
                min_stock_threshold: item.min_stock_threshold ?? '',
                cas_number: item.cas_number ?? '',
                ghs_hazards: Array.isArray(item.ghs_hazards)
                    ? item.ghs_hazards.join(';')
                    : (item.ghs_hazards ?? ''),
                storage_condition: item.storage_condition ?? '',
                supplier: item.supplier ?? '',
                product_url: item.product_url ?? '',
                sds_url: item.sds_url ?? '',
                requires_approval: item.requires_approval === undefined ? '' : String(Boolean(item.requires_approval)),
                is_returnable: item.is_returnable === undefined ? '' : String(Boolean(item.is_returnable)),
                lot_number: lot.lot_number ?? '',
                box_code: lot.box_code ?? '',
                part_number: lot.part_number ?? '',
                quantity_remaining: lot.quantity_remaining ?? '',
                reserve_quantity: lot.reserve_quantity ?? '',
                storage_location: lot.storage_location ?? '',
                funding_project: lot.funding_project ?? '',
                owner_label: lot.owner_label ?? '',
                purchased_at: lot.purchased_at ?? '',
                opened_at: lot.opened_at ?? '',
                expires_at: lot.expires_at ?? '',
                notes: lot.notes ?? item.description ?? ''
            };
            rows.push(INVENTORY_CSV_HEADERS.map((h) => escapeCsvField(rowData[h])).join(','));
        }
    }

    const csvContent = [headerLine, ...rows].join('\r\n');
    triggerCsvDownload(csvContent, filename);
    return csvContent;
}

/**
 * Exports inventory transaction ledger rows to RFC 4180 CSV.
 * Returns the generated CSV string and triggers a browser download if in DOM context.
 */
export function exportTransactionsToCsv(transactions = [], filename = 'inventory_transactions.csv') {
    const headerLine = TRANSACTION_CSV_HEADERS.join(',');
    const rows = [];

    for (const tx of Array.isArray(transactions) ? transactions : []) {
        if (!tx) continue;
        const rowData = {
            id: tx.id ?? '',
            created_at: tx.created_at ?? '',
            item_name: tx.item?.name ?? tx.item_name ?? '',
            major_category: tx.item?.major_category ?? tx.major_category ?? '',
            lot_number: tx.lot?.lot_number ?? tx.lot_number ?? '',
            box_code: tx.lot?.box_code ?? tx.box_code ?? '',
            action: tx.action ?? '',
            quantity_delta: tx.quantity_delta ?? '',
            balance_after: tx.balance_after ?? '',
            unit: tx.unit ?? tx.item?.unit ?? '',
            user_name: tx.user?.full_name ?? tx.user?.email ?? tx.user_name ?? tx.user_id ?? '',
            performed_by_name: tx.performer?.full_name ?? tx.performer?.email ?? tx.performed_by_name ?? tx.performed_by ?? '',
            project: tx.project ?? '',
            booking_id: tx.booking_id ?? '',
            notes: tx.notes ?? ''
        };
        rows.push(TRANSACTION_CSV_HEADERS.map((h) => escapeCsvField(rowData[h])).join(','));
    }

    const csvContent = [headerLine, ...rows].join('\r\n');
    triggerCsvDownload(csvContent, filename);
    return csvContent;
}

/**
 * Strips SharePoint multi-value JSON array wrappers like '["4 inch"]' -> '4 inch'.
 */
function stripSharePointArray(raw) {
    if (raw === null || raw === undefined) return '';
    const trimmed = String(raw).trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
        try {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed)) {
                return parsed
                    .map((v) => (v === null || v === undefined ? '' : String(v).trim()))
                    .filter(Boolean)
                    .join(', ');
            }
        } catch {
            return trimmed
                .replace(/^\[["'\s]*/, '')
                .replace(/["'\s]*\]$/, '')
                .trim();
        }
    }
    return trimmed;
}

/**
 * Cleans numeric values containing non-breaking spaces (\u00A0, \u202F) or whitespace.
 * Returns null for blank/empty values, or NaN if unparseable.
 */
function cleanNumericValue(raw) {
    if (raw === null || raw === undefined) return null;
    const stripped = stripSharePointArray(raw)
        .replace(/[\u00A0\u202F\s]+/g, '')
        .trim();
    if (!stripped || stripped === '-' || stripped.toLowerCase() === 'n/a') return null;

    let normalized = stripped;
    if (/^\d+(,\d{3})+$/.test(normalized)) {
        normalized = normalized.replace(/,/g, '');
    } else if (/^-?\d+,\d+$/.test(normalized)) {
        normalized = normalized.replace(',', '.');
    }

    const num = Number(normalized);
    return Number.isFinite(num) ? num : NaN;
}

/**
 * Normalizes date strings (ISO, YYYY-MM-DD, YYYY/MM/DD, DD.MM.YYYY) to YYYY-MM-DD or null.
 */
function normalizeDateValue(raw) {
    if (raw === null || raw === undefined) return null;
    const s = String(raw).trim();
    if (!s) return null;

    const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;

    const slashYmd = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/.exec(s);
    if (slashYmd) {
        return `${slashYmd[1]}-${slashYmd[2].padStart(2, '0')}-${slashYmd[3].padStart(2, '0')}`;
    }

    const dmyDot = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
    if (dmyDot) {
        return `${dmyDot[3]}-${dmyDot[2].padStart(2, '0')}-${dmyDot[1].padStart(2, '0')}`;
    }

    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) {
        return parsed.toISOString().slice(0, 10);
    }
    return null;
}

/**
 * Parses boolean flags with sensible defaults. Returns null if invalid non-empty value.
 */
function parseBooleanFlag(raw, defaultValue) {
    if (raw === null || raw === undefined || String(raw).trim() === '') return defaultValue;
    const lower = String(raw).trim().toLowerCase();
    if (['true', '1', 'yes', 'y', 't'].includes(lower)) return true;
    if (['false', '0', 'no', 'n', 'f'].includes(lower)) return false;
    return null;
}

/**
 * Builds a lowercase header->index lookup map from the raw header row.
 */
function buildHeaderLookup(rawHeaders) {
    const lookup = new Map();
    rawHeaders.forEach((h, idx) => {
        const key = String(h || '').replace(/^\uFEFF/, '').trim().toLowerCase();
        if (key && !lookup.has(key)) {
            lookup.set(key, idx);
        }
    });
    return lookup;
}

function getField(row, lookup, ...candidates) {
    for (const c of candidates) {
        const idx = lookup.get(c.toLowerCase());
        if (idx !== undefined) {
            return row[idx] !== undefined ? String(row[idx]).trim() : '';
        }
    }
    return '';
}

function detectCsvFormat(lookup) {
    const hasDiameter = lookup.has('diameter');
    const hasMaterial = lookup.has('material / substrate') || lookup.has('material/substrate');
    const hasLotBatch = lookup.has('lot / batch id') || lookup.has('lot/batch id');
    if (hasDiameter && hasMaterial && hasLotBatch) {
        return 'wafer_legacy';
    }

    const hasTitle = lookup.has('title');
    const hasCategory = lookup.has('category');
    const hasCleanroomMetrics =
        lookup.has('availability') ||
        lookup.has('volume') ||
        lookup.has('quantity') ||
        lookup.has('stock');
    if (hasTitle && hasCategory && hasCleanroomMetrics) {
        return 'cleanroom_legacy';
    }

    return 'standard';
}

function inferCleanroomStorageCondition(subcategory, name = '') {
    const sub = String(subcategory || '').toLowerCase();
    const n = String(name || '').toLowerCase();
    if (sub === 'acid' || n.includes('acid')) return 'acid_cabinet';
    if (sub === 'base' || n.includes('hydroxide') || n.includes('tmah') || sub === 'developer') {
        if (n.includes('mibk') || n.includes('ipa')) return 'flammables_cabinet';
        return 'base_cabinet';
    }
    if (sub === 'solvent' || sub === 'resist' || sub === 'remover') return 'flammables_cabinet';
    if (sub === 'wafer' || sub.includes('wafer')) return 'cleanroom_shelf';
    if (sub.includes('glove') || sub.includes('garment') || sub.includes('coverall') || sub.includes('suppl')) {
        return 'cleanroom_shelf';
    }
    return 'room_temp';
}

function parseCleanroomLegacyRow(row, rowNumber, lookup, defaultMajorCategory, todayStr) {
    const errors = [];
    const name = getField(row, lookup, 'title');
    if (!name) {
        errors.push('Title is required.');
    }

    const rawCategory = getField(row, lookup, 'category') || 'General Supplies';
    const catLower = rawCategory.toLowerCase();
    const isWafer = catLower === 'wafer' || catLower === 'wafers';

    const availability = getField(row, lookup, 'availability');
    const rawVolume = getField(row, lookup, 'volume');
    const rawQty = getField(row, lookup, 'quantity');
    const rawStock = getField(row, lookup, 'stock');

    const volume = cleanNumericValue(rawVolume);
    if (Number.isNaN(volume)) {
        errors.push(`Invalid Volume "${rawVolume}".`);
    }

    const qty = cleanNumericValue(rawQty);
    if (Number.isNaN(qty)) {
        errors.push(`Invalid Quantity "${rawQty}".`);
    }

    const stock = cleanNumericValue(rawStock);
    if (Number.isNaN(stock)) {
        errors.push(`Invalid Stock "${rawStock}".`);
    }

    const qtyVal = qty ?? 0;
    const stockVal = stock ?? 0;

    const isChemicalCat = CHEMICAL_LEGACY_CATEGORIES.has(catLower);
    const isNonChemCat = NON_CHEMICAL_LEGACY_CATEGORIES.has(catLower);
    const shouldMultiplyByVolume =
        !isWafer &&
        volume !== null &&
        volume > 0 &&
        (isChemicalCat || !isNonChemCat);

    let majorCategory;
    if (isWafer) {
        majorCategory = 'wafer_inventory';
    } else if (!defaultMajorCategory || defaultMajorCategory === 'wafer_inventory') {
        majorCategory = 'cleanroom_inventory';
    } else {
        majorCategory = defaultMajorCategory;
    }

    let unit = 'pcs';
    let defaultContainerSize = null;
    let quantityRemaining = qtyVal;
    let reserveQuantity = stockVal;
    const lotSpecs = {};

    if (isWafer) {
        unit = 'wafers';
    } else if (shouldMultiplyByVolume) {
        unit = 'mL';
        defaultContainerSize = volume;
        quantityRemaining = volume * qtyVal;
        reserveQuantity = volume * stockVal;
        lotSpecs.bottle_volume_ml = volume;
    } else if (isChemicalCat) {
        unit = 'mL';
    }

    const purchasedAt = normalizeDateValue(getField(row, lookup, 'purchase date', 'purchased', 'purchased_at'));
    const openedAt = normalizeDateValue(getField(row, lookup, 'opened date', 'opened', 'opened_at'));
    const expiresAt = normalizeDateValue(getField(row, lookup, 'expiration date', 'expiry date', 'expires', 'expires_at'));

    const availLower = availability.toLowerCase();
    let status = 'open';
    if (availLower === 'disposed') {
        status = 'disposed';
    } else if (availLower === 'expired' || (expiresAt && expiresAt < todayStr)) {
        status = 'expired';
    } else if (quantityRemaining <= 0 && reserveQuantity <= 0) {
        status = 'depleted';
    } else if (quantityRemaining <= 0 && reserveQuantity > 0) {
        status = 'sealed';
    }

    const noteParts = [];
    if (availability) noteParts.push(`Legacy status: ${availability}`);
    const createdBy = getField(row, lookup, 'created by');
    if (createdBy) noteParts.push(`Created by: ${createdBy}`);
    const comments = getField(row, lookup, 'comments', 'notes', 'description');
    if (comments) noteParts.push(comments);

    const storageLocation = getField(row, lookup, 'location', 'storage location') ||
        (isWafer ? 'Cleanroom Wafer Cabinet' : 'Cleanroom');

    return {
        errors,
        record: {
            rowNumber,
            item: {
                name,
                major_category: majorCategory,
                subcategory: isWafer ? 'Legacy / General Wafers' : rawCategory,
                unit,
                default_container_size: defaultContainerSize,
                min_stock_threshold: defaultContainerSize ? Math.round(defaultContainerSize * 0.2) : 1,
                cas_number: getField(row, lookup, 'cas', 'cas number', 'cas_number') || null,
                ghs_hazards: [],
                storage_condition: inferCleanroomStorageCondition(rawCategory, name),
                supplier: getField(row, lookup, 'supplier', 'manufacturer') || null,
                product_url: getField(row, lookup, 'link', 'product url', 'product_url', 'url') || null,
                sds_url: getField(row, lookup, 'sds', 'sds url', 'sds_url') || null,
                requires_approval: false,
                is_returnable: true,
                description: isWafer ? 'Imported from Cleanroom Inventory legacy wafer list.' : null,
                specs: isWafer ? { source: 'Cleanroom Inventory CSV' } : {}
            },
            lot: {
                lot_number: getField(row, lookup, 'lot number', 'lot_number', 'lot') || null,
                box_code: getField(row, lookup, 'box code', 'box_code') || null,
                part_number: getField(row, lookup, 'part number', 'part_number') || null,
                status,
                quantity_remaining: quantityRemaining,
                quantity_initial: quantityRemaining,
                reserve_quantity: reserveQuantity,
                storage_location: storageLocation,
                funding_project: getField(row, lookup, 'funding', 'funding project', 'funding_project', 'project') || null,
                owner_label: getField(row, lookup, 'owner', 'owner_label') || null,
                purchased_at: purchasedAt,
                opened_at: openedAt,
                expires_at: expiresAt,
                lot_specs: lotSpecs,
                notes: noteParts.length > 0 ? noteParts.join(' | ') : null
            }
        }
    };
}

function inferWaferSubcategory(material, coating) {
    const mat = String(material || '').toLowerCase();
    const coat = String(coating || '').toLowerCase();
    if (coat && coat !== 'none' && mat.includes('si')) return 'Coated Silicon';
    if (mat.includes('fused silica') || mat.includes('quartz')) return 'Fused Silica';
    if (mat.includes('sapphire')) return 'Sapphire';
    if (mat.includes('photomask') || mat.includes('soda lime')) return 'Photomask';
    if (mat.includes('si')) return 'Silicon';
    return 'Legacy / General Wafers';
}

function parseWaferLegacyRow(row, rowNumber, lookup) {
    const errors = [];
    const title = stripSharePointArray(getField(row, lookup, 'title'));
    const diameter = stripSharePointArray(getField(row, lookup, 'diameter'));
    const material = stripSharePointArray(getField(row, lookup, 'material / substrate', 'material/substrate'));
    const dopant = stripSharePointArray(getField(row, lookup, 'dopant', 'doping', 'type'));
    const orientation = stripSharePointArray(getField(row, lookup, 'orientation'));
    const polish = stripSharePointArray(getField(row, lookup, 'polish'));
    const grade = stripSharePointArray(getField(row, lookup, 'grade'));
    const coatingRaw = stripSharePointArray(getField(row, lookup, 'coating', 'oxide / coating'));
    const coating = coatingRaw && coatingRaw.toLowerCase() !== 'none' ? coatingRaw : null;
    const resistivity = stripSharePointArray(getField(row, lookup, 'resistivity (ohm-cm)', 'resistivity'));
    const partNumber = stripSharePointArray(getField(row, lookup, 'part number', 'catalog number', 'part_number'));
    const lotNumber = stripSharePointArray(getField(row, lookup, 'lot / batch id', 'lot/batch id', 'lot number'));
    const boxCode = stripSharePointArray(getField(row, lookup, 'box code', 'box id', 'box_code'));

    const rawThickness = getField(row, lookup, 'thickness (um)', 'thickness');
    const thicknessUm = cleanNumericValue(rawThickness);
    if (Number.isNaN(thicknessUm)) errors.push(`Invalid Thickness "${rawThickness}".`);

    const rawCoatingThickness = getField(row, lookup, 'coating thickness (nm)', 'coating thickness');
    const coatingThicknessNm = cleanNumericValue(rawCoatingThickness);
    if (Number.isNaN(coatingThicknessNm)) errors.push(`Invalid Coating Thickness "${rawCoatingThickness}".`);

    const rawTtv = getField(row, lookup, 'ttv (um)', 'ttv');
    const ttvUm = cleanNumericValue(rawTtv);
    if (Number.isNaN(ttvUm)) errors.push(`Invalid TTV "${rawTtv}".`);

    const rawQty = getField(row, lookup, 'quantity', 'wafers remaining', 'remaining', 'quantity_remaining');
    const qty = cleanNumericValue(rawQty);
    if (Number.isNaN(qty)) errors.push(`Invalid Quantity "${rawQty}".`);

    const rawInitial = getField(row, lookup, 'initial quantity', 'wafers initial', 'box size', 'quantity_initial');
    const qtyInitial = cleanNumericValue(rawInitial);
    if (Number.isNaN(qtyInitial)) errors.push(`Invalid Initial Quantity "${rawInitial}".`);

    const rawReserve = getField(row, lookup, 'reserve', 'reserve quantity', 'reserve_quantity');
    const reserveQty = cleanNumericValue(rawReserve);
    if (Number.isNaN(reserveQty)) errors.push(`Invalid Reserve Quantity "${rawReserve}".`);

    let name = '';
    if (diameter || material) {
        const coatPart = coating
            ? ` (${coating}${coatingThicknessNm ? ` ${coatingThicknessNm} nm` : ''})`
            : '';
        const left = [diameter, material ? `${material}${coatPart}` : ''].filter(Boolean).join(' ');
        const polishPart = polish || '';
        const dopantPart = dopant ? `(${dopant})` : '';
        const right = [polishPart, dopantPart].filter(Boolean).join(' ');
        name = right ? `${left} — ${right}` : left;
    } else {
        name = title;
    }

    if (!name) {
        errors.push('Wafer item must have Diameter/Material or Title.');
    }

    const quantityRemaining = qty ?? 0;
    const reserveQuantity = reserveQty ?? 0;
    const initialQuantity = qtyInitial ?? quantityRemaining;

    const rawStatus = stripSharePointArray(getField(row, lookup, 'status')).toLowerCase();
    let status = 'open';
    if (VALID_LOT_STATUSES.has(rawStatus)) {
        status = rawStatus;
    } else if (quantityRemaining <= 0 && reserveQuantity <= 0) {
        status = 'depleted';
    } else if (quantityRemaining <= 0 && reserveQuantity > 0) {
        status = 'sealed';
    }

    const specs = {
        diameter: diameter || null,
        material: material || null,
        dopant: dopant || null,
        orientation: orientation || null,
        polish: polish || null,
        grade: grade || null,
        thickness_um: thicknessUm ?? null,
        coating: coating || null,
        coating_thickness_nm: coatingThicknessNm ?? null,
        resistivity_ohm_cm: resistivity || null,
        ttv_um: ttvUm ?? null,
        part_number: partNumber || null
    };

    const descParts = [];
    if (grade || material) descParts.push([grade, material, 'wafer'].filter(Boolean).join(' '));
    if (orientation) descParts.push(orientation);
    if (thicknessUm) descParts.push(`${thicknessUm} um`);

    return {
        errors,
        record: {
            rowNumber,
            item: {
                name,
                major_category: 'wafer_inventory',
                subcategory: inferWaferSubcategory(material, coating),
                unit: 'wafers',
                default_container_size: initialQuantity > 0 ? initialQuantity : 25,
                min_stock_threshold: 5,
                cas_number: null,
                ghs_hazards: [],
                storage_condition: 'cleanroom_shelf',
                supplier: stripSharePointArray(getField(row, lookup, 'supplier', 'vendor')) || null,
                product_url: getField(row, lookup, 'product url', 'product_url', 'url') || null,
                sds_url: null,
                requires_approval: false,
                is_returnable: true,
                description: descParts.length > 0 ? descParts.join(', ') : null,
                specs
            },
            lot: {
                lot_number: lotNumber || null,
                box_code: boxCode || null,
                part_number: partNumber || null,
                status,
                quantity_remaining: quantityRemaining,
                quantity_initial: initialQuantity,
                reserve_quantity: reserveQuantity,
                storage_location: stripSharePointArray(getField(row, lookup, 'location', 'storage location')) || 'Cleanroom Wafer Cabinet',
                funding_project: stripSharePointArray(getField(row, lookup, 'funding project', 'project', 'funding_project')) || null,
                owner_label: stripSharePointArray(getField(row, lookup, 'owner', 'owner / initials', 'owner_label')) || null,
                purchased_at: normalizeDateValue(getField(row, lookup, 'purchased at', 'purchased_at', 'purchase date')),
                opened_at: normalizeDateValue(getField(row, lookup, 'opened at', 'opened_at', 'opened date')),
                expires_at: normalizeDateValue(getField(row, lookup, 'expires at', 'expires_at', 'expiration date')),
                lot_specs: title ? { source_title: title } : {},
                notes: stripSharePointArray(getField(row, lookup, 'notes', 'comments')) || null
            }
        }
    };
}

function parseStandardRow(row, rowNumber, lookup, defaultMajorCategory, todayStr) {
    const errors = [];
    const name = getField(row, lookup, 'name');
    if (!name) {
        errors.push('Item name is required.');
    }

    const rawCat = getField(row, lookup, 'major_category');
    const majorCategory = (rawCat || defaultMajorCategory || 'common_chemicals').toLowerCase();
    if (!VALID_CATEGORIES.has(majorCategory)) {
        errors.push(`Invalid major_category "${rawCat}".`);
    }

    const subcategory = getField(row, lookup, 'subcategory') || 'General';

    const rawUnit = getField(row, lookup, 'unit');
    let unit = majorCategory === 'wafer_inventory' ? 'wafers' : 'pcs';
    if (rawUnit) {
        const matchedUnit = UNIT_BY_LOWER.get(rawUnit.toLowerCase());
        if (matchedUnit) {
            unit = matchedUnit;
        } else {
            errors.push(`Invalid unit "${rawUnit}".`);
        }
    }

    const rawContainerSize = getField(row, lookup, 'default_container_size');
    const defaultContainerSize = cleanNumericValue(rawContainerSize);
    if (Number.isNaN(defaultContainerSize) || (defaultContainerSize !== null && defaultContainerSize <= 0)) {
        errors.push(`Invalid default_container_size "${rawContainerSize}".`);
    }

    const rawMinThreshold = getField(row, lookup, 'min_stock_threshold');
    const minStockParsed = cleanNumericValue(rawMinThreshold);
    if (Number.isNaN(minStockParsed) || (minStockParsed !== null && minStockParsed < 0)) {
        errors.push(`Invalid min_stock_threshold "${rawMinThreshold}".`);
    }
    const minStockThreshold = minStockParsed ?? 0;

    const rawHazards = getField(row, lookup, 'ghs_hazards');
    const ghsHazards = [];
    if (rawHazards) {
        const tokens = rawHazards.split(/[;|,]+/).map((t) => t.trim().toLowerCase().replace(/[\s-]+/g, '_')).filter(Boolean);
        for (const token of tokens) {
            if (VALID_HAZARDS.has(token)) {
                if (!ghsHazards.includes(token)) ghsHazards.push(token);
            } else {
                errors.push(`Invalid GHS hazard "${token}".`);
            }
        }
    }

    const rawStorage = getField(row, lookup, 'storage_condition');
    const storageCondition = rawStorage ? rawStorage.toLowerCase().replace(/[\s-]+/g, '_') : 'room_temp';
    if (!VALID_STORAGE.has(storageCondition)) {
        errors.push(`Invalid storage_condition "${rawStorage}".`);
    }

    const requiresApproval = parseBooleanFlag(getField(row, lookup, 'requires_approval'), false);
    if (requiresApproval === null) {
        errors.push('Invalid requires_approval boolean.');
    }

    const isReturnable = parseBooleanFlag(getField(row, lookup, 'is_returnable'), true);
    if (isReturnable === null) {
        errors.push('Invalid is_returnable boolean.');
    }

    const rawQty = getField(row, lookup, 'quantity_remaining');
    const qtyParsed = cleanNumericValue(rawQty);
    if (Number.isNaN(qtyParsed) || (qtyParsed !== null && qtyParsed < 0)) {
        errors.push(`Invalid quantity_remaining "${rawQty}".`);
    }
    const quantityRemaining = qtyParsed ?? 0;

    const rawReserve = getField(row, lookup, 'reserve_quantity');
    const reserveParsed = cleanNumericValue(rawReserve);
    if (Number.isNaN(reserveParsed) || (reserveParsed !== null && reserveParsed < 0)) {
        errors.push(`Invalid reserve_quantity "${rawReserve}".`);
    }
    const reserveQuantity = reserveParsed ?? 0;

    const purchasedAt = normalizeDateValue(getField(row, lookup, 'purchased_at'));
    const openedAt = normalizeDateValue(getField(row, lookup, 'opened_at'));
    const expiresAt = normalizeDateValue(getField(row, lookup, 'expires_at'));

    const rawStatus = getField(row, lookup, 'status').toLowerCase();
    let status = 'sealed';
    if (rawStatus) {
        if (VALID_LOT_STATUSES.has(rawStatus)) {
            status = rawStatus;
        } else {
            errors.push(`Invalid lot status "${rawStatus}".`);
        }
    } else if (expiresAt && expiresAt < todayStr) {
        status = 'expired';
    } else if (quantityRemaining <= 0 && reserveQuantity <= 0) {
        status = 'depleted';
    } else if (openedAt || quantityRemaining > 0) {
        status = 'open';
    }

    return {
        errors,
        record: {
            rowNumber,
            item: {
                name,
                major_category: majorCategory,
                subcategory,
                unit,
                default_container_size: defaultContainerSize,
                min_stock_threshold: minStockThreshold,
                cas_number: getField(row, lookup, 'cas_number') || null,
                ghs_hazards: ghsHazards,
                storage_condition: storageCondition,
                supplier: getField(row, lookup, 'supplier') || null,
                product_url: getField(row, lookup, 'product_url') || null,
                sds_url: getField(row, lookup, 'sds_url') || null,
                requires_approval: requiresApproval ?? false,
                is_returnable: isReturnable ?? true,
                description: null,
                specs: {}
            },
            lot: {
                lot_number: getField(row, lookup, 'lot_number') || null,
                box_code: getField(row, lookup, 'box_code') || null,
                part_number: getField(row, lookup, 'part_number') || null,
                status,
                quantity_remaining: quantityRemaining,
                quantity_initial: quantityRemaining,
                reserve_quantity: reserveQuantity,
                storage_location: getField(row, lookup, 'storage_location') || null,
                funding_project: getField(row, lookup, 'funding_project') || null,
                owner_label: getField(row, lookup, 'owner_label') || null,
                purchased_at: purchasedAt,
                opened_at: openedAt,
                expires_at: expiresAt,
                lot_specs: {},
                notes: getField(row, lookup, 'notes') || null
            }
        }
    };
}

/**
 * Parses Standard, Legacy Cleanroom, or Legacy Wafer CSV into structured item + lot records.
 * Auto-detects format by header row.
 * Returns { records, errors, detectedFormat }.
 */
export function parseInventoryCsv(csvText, defaultMajorCategory = undefined) {
    const rawRows = parseRawCsv(csvText);
    if (rawRows.length === 0) {
        return {
            records: [],
            errors: [{ rowNumber: 0, data: {}, errors: ['The CSV file is empty.'] }],
            detectedFormat: 'standard'
        };
    }

    const headerLookup = buildHeaderLookup(rawRows[0]);
    const detectedFormat = detectCsvFormat(headerLookup);
    const todayStr = getVilniusNow().dateStr;

    const records = [];
    const errors = [];

    for (let i = 1; i < rawRows.length; i++) {
        const row = rawRows[i];
        const rowNumber = i + 1;

        let parsed;
        if (detectedFormat === 'wafer_legacy') {
            parsed = parseWaferLegacyRow(row, rowNumber, headerLookup);
        } else if (detectedFormat === 'cleanroom_legacy') {
            parsed = parseCleanroomLegacyRow(row, rowNumber, headerLookup, defaultMajorCategory, todayStr);
        } else {
            parsed = parseStandardRow(row, rowNumber, headerLookup, defaultMajorCategory, todayStr);
        }

        if (parsed.errors.length > 0) {
            errors.push({
                rowNumber,
                data: parsed.record,
                errors: parsed.errors
            });
        } else {
            records.push(parsed.record);
        }
    }

    return {
        records,
        errors,
        detectedFormat
    };
}
