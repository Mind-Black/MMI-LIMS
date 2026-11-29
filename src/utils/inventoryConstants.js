/**
 * Inventory constants, hazard/storage metadata, stock aggregation,
 * FEFO lot selection, and Vilnius-timezone expiry/overdue helpers for MMI-LIMS.
 */

import { getVilniusNow } from './bookingUtils.js';

export const INVENTORY_MAJOR_CATEGORIES = {
    common_chemicals: {
        id: 'common_chemicals',
        label: 'Common chemicals',
        icon: 'fa-flask',
        shortLabel: 'Common Chem',
        description: 'General laboratory acids, bases, solvents, buffers & salts'
    },
    special_chemicals: {
        id: 'special_chemicals',
        label: 'Special chemicals',
        icon: 'fa-sparkles',
        shortLabel: 'Special Chem',
        description: 'Precursors, nanomaterials, silanes & specialty reagents'
    },
    cleanroom_inventory: {
        id: 'cleanroom_inventory',
        label: 'Cleanroom Inventory',
        icon: 'fa-boxes',
        shortLabel: 'Cleanroom',
        description: 'Resists, developers, cleanroom solvents, garments, gloves & supplies'
    },
    wafer_inventory: {
        id: 'wafer_inventory',
        label: 'Wafer Inventory',
        icon: 'fa-disc',
        shortLabel: 'Wafers',
        description: 'Silicon, coated SiO2/Si3N4, fused silica & photomask substrates'
    }
};

export const INVENTORY_MAJOR_CATEGORY_LIST = Object.values(INVENTORY_MAJOR_CATEGORIES);

export const INVENTORY_UNITS = ['mL', 'L', 'g', 'mg', 'pcs', 'pairs', 'boxes', 'wafers', 'packs'];

export const GHS_HAZARDS = {
    flammable: {
        id: 'flammable',
        label: 'Flammable',
        icon: 'fa-fire',
        badgeClass: 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800'
    },
    corrosive: {
        id: 'corrosive',
        label: 'Corrosive',
        icon: 'fa-vial-circle-check',
        badgeClass: 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-900/40 dark:text-orange-300 dark:border-orange-800'
    },
    toxic: {
        id: 'toxic',
        label: 'Toxic',
        icon: 'fa-skull-crossbones',
        badgeClass: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-900/40 dark:text-purple-300 dark:border-purple-800'
    },
    oxidizer: {
        id: 'oxidizer',
        label: 'Oxidizer',
        icon: 'fa-circle-radiation',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-800'
    },
    irritant: {
        id: 'irritant',
        label: 'Irritant',
        icon: 'fa-exclamation-triangle',
        badgeClass: 'bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/40 dark:text-yellow-300 dark:border-yellow-800'
    },
    health_hazard: {
        id: 'health_hazard',
        label: 'Health Hazard',
        icon: 'fa-heart-pulse',
        badgeClass: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-900/40 dark:text-rose-300 dark:border-rose-800'
    },
    environmental: {
        id: 'environmental',
        label: 'Environmental Hazard',
        icon: 'fa-leaf',
        badgeClass: 'bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-900/40 dark:text-teal-300 dark:border-teal-800'
    },
    compressed_gas: {
        id: 'compressed_gas',
        label: 'Compressed Gas',
        icon: 'fa-wind',
        badgeClass: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-900/40 dark:text-sky-300 dark:border-sky-800'
    }
};

export const STORAGE_CONDITIONS = {
    room_temp: {
        id: 'room_temp',
        label: 'Room Temperature',
        icon: 'fa-temperature-half'
    },
    flammables_cabinet: {
        id: 'flammables_cabinet',
        label: 'Flammables Cabinet',
        icon: 'fa-fire-extinguisher'
    },
    acid_cabinet: {
        id: 'acid_cabinet',
        label: 'Acid Cabinet',
        icon: 'fa-flask'
    },
    base_cabinet: {
        id: 'base_cabinet',
        label: 'Base Cabinet',
        icon: 'fa-vial'
    },
    fridge_4c: {
        id: 'fridge_4c',
        label: 'Fridge (4 °C)',
        icon: 'fa-snowflake'
    },
    freezer_m20c: {
        id: 'freezer_m20c',
        label: 'Freezer (-20 °C)',
        icon: 'fa-icicles'
    },
    desiccator: {
        id: 'desiccator',
        label: 'Desiccator',
        icon: 'fa-droplet-slash'
    },
    cleanroom_shelf: {
        id: 'cleanroom_shelf',
        label: 'Cleanroom Shelf',
        icon: 'fa-layer-group'
    }
};

export const LOT_STATUSES = {
    sealed: {
        id: 'sealed',
        label: 'Sealed',
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-800'
    },
    open: {
        id: 'open',
        label: 'Open',
        badgeClass: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-900/40 dark:text-sky-300 dark:border-sky-800'
    },
    checked_out: {
        id: 'checked_out',
        label: 'Checked Out',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-800'
    },
    depleted: {
        id: 'depleted',
        label: 'Depleted',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
    },
    expired: {
        id: 'expired',
        label: 'Expired',
        badgeClass: 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800'
    },
    disposed: {
        id: 'disposed',
        label: 'Disposed',
        badgeClass: 'bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700'
    }
};

export const SUBCATEGORY_SUGGESTIONS = {
    common_chemicals: [
        'Acid',
        'Base',
        'Solvent',
        'Salt / Buffer',
        'Oxidizer',
        'Aqueous',
        'Organic Acid',
        'General'
    ],
    special_chemicals: [
        'Precursor',
        'Nanomaterial',
        'Silane / Surface Functionalization',
        'Polymer / Elastomer',
        'Monomer / Crosslinker',
        'Etchant / Specialty',
        'General'
    ],
    cleanroom_inventory: [
        'Resist',
        'Developer',
        'Remover',
        'Solvent',
        'Acid',
        'Base',
        'Gloves',
        'Disposable Coveralls',
        'Disposable Garments',
        'Reusable Garments',
        'General Supplies'
    ],
    wafer_inventory: [
        'Silicon',
        'Coated Silicon',
        'Fused Silica',
        'Sapphire',
        'Photomask',
        'Glass / Quartz',
        'Legacy / General Wafers'
    ]
};

const EXPIRING_SOON_DAYS = 60;
const MS_PER_DAY = 86400000;

/**
 * Resolves a YYYY-MM-DD date string using Europe/Vilnius lab time when omitted.
 */
function resolveTodayStr(todayStr = null) {
    if (todayStr instanceof Date) {
        return getVilniusNow(todayStr).dateStr;
    }
    if (typeof todayStr === 'string' && /^\d{4}-\d{2}-\d{2}/.test(todayStr.trim())) {
        return todayStr.trim().slice(0, 10);
    }
    return getVilniusNow().dateStr;
}

/**
 * Parses a YYYY-MM-DD string into UTC midnight milliseconds for exact calendar-day diffing.
 */
function parseDateOnlyUtcMs(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return NaN;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.slice(0, 10));
    if (!m) return NaN;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const ms = Date.UTC(year, month - 1, day);
    const check = new Date(ms);
    if (
        check.getUTCFullYear() !== year ||
        check.getUTCMonth() !== month - 1 ||
        check.getUTCDate() !== day
    ) {
        return NaN;
    }
    return ms;
}

/**
 * Rounds floating-point stock totals cleanly to avoid IEEE-754 drift.
 */
function roundQty(num) {
    const safe = Number.isFinite(num) ? num : 0;
    const rounded = Math.round((safe + Number.EPSILON) * 1e6) / 1e6;
    return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Formats numeric quantity cleanly (max 2 decimals, strips trailing .00) + optional unit.
 */
export function formatQty(value, unit = '') {
    const parsed = value === null || value === undefined || value === '' ? 0 : Number(value);
    const safe = Number.isFinite(parsed) ? parsed : 0;
    const rounded = Math.round((safe + Number.EPSILON) * 100) / 100;
    const normalized = Object.is(rounded, -0) ? 0 : rounded;
    const numStr = String(Number(normalized.toFixed(2)));
    const cleanUnit = typeof unit === 'string' ? unit.trim() : '';
    return cleanUnit ? `${numStr} ${cleanUnit}` : numStr;
}

/**
 * Computes expiry state for a lot relative to Europe/Vilnius today ('YYYY-MM-DD').
 * Ignores depleted and disposed lots (returns 'none').
 * Returns 'expired' | 'expiring_soon' | 'ok' | 'none'.
 */
export function computeLotExpiryState(lot, todayStr = null) {
    if (!lot) return 'none';
    if (lot.status === 'depleted' || lot.status === 'disposed') return 'none';
    if (lot.status === 'expired') return 'expired';
    if (!lot.expires_at) return 'none';

    const expStr = String(lot.expires_at).trim().slice(0, 10);
    const expMs = parseDateOnlyUtcMs(expStr);
    if (Number.isNaN(expMs)) return 'none';

    const today = resolveTodayStr(todayStr);
    const todayMs = parseDateOnlyUtcMs(today);
    if (Number.isNaN(todayMs)) return 'none';

    if (expStr < today) return 'expired';

    const diffDays = Math.round((expMs - todayMs) / MS_PER_DAY);
    if (diffDays <= EXPIRING_SOON_DAYS) return 'expiring_soon';
    return 'ok';
}

/**
 * Returns true when a checked-out lot is past its expected_return_date.
 */
export function isLotOverdue(lot, todayStr = null) {
    if (!lot || lot.status !== 'checked_out' || !lot.expected_return_date) {
        return false;
    }
    const returnStr = String(lot.expected_return_date).trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(returnStr)) return false;
    const today = resolveTodayStr(todayStr);
    return returnStr < today;
}

/**
 * Aggregates stock totals, status, expiry counts, checkouts, and nearest expiry across an item's lots.
 */
export function computeItemStockSummary(item, lots = [], todayStr = null) {
    const today = resolveTodayStr(todayStr);
    const safeLots = Array.isArray(lots) ? lots : [];

    let totalActive = 0;
    let totalReserve = 0;
    let activeLotCount = 0;
    let depletedLotCount = 0;
    let expiredCount = 0;
    let expiringSoonCount = 0;
    let nearestExpiry = null;
    const activeCheckouts = [];
    const overdueCheckouts = [];

    for (const lot of safeLots) {
        if (!lot) continue;

        if (lot.status === 'depleted') {
            depletedLotCount++;
        }

        if (lot.status !== 'disposed') {
            totalReserve += Number(lot.reserve_quantity) || 0;
        }

        if (lot.status !== 'disposed' && lot.status !== 'depleted') {
            activeLotCount++;
            totalActive += Number(lot.quantity_remaining) || 0;

            if (lot.expires_at) {
                const expStr = String(lot.expires_at).trim().slice(0, 10);
                if (/^\d{4}-\d{2}-\d{2}$/.test(expStr)) {
                    if (!nearestExpiry || expStr < nearestExpiry) {
                        nearestExpiry = expStr;
                    }
                }
            }
        }

        const expiryState = computeLotExpiryState(lot, today);
        if (expiryState === 'expired') {
            expiredCount++;
        } else if (expiryState === 'expiring_soon') {
            expiringSoonCount++;
        }

        if (lot.status === 'checked_out') {
            activeCheckouts.push(lot);
            if (isLotOverdue(lot, today)) {
                overdueCheckouts.push(lot);
            }
        }
    }

    totalActive = roundQty(totalActive);
    totalReserve = roundQty(totalReserve);
    const totalCombined = roundQty(totalActive + totalReserve);
    const minThreshold = Number(item?.min_stock_threshold) || 0;

    let stockStatus = 'available';
    if (totalCombined <= 0) {
        stockStatus = 'out_of_stock';
    } else if (minThreshold > 0 && totalCombined <= minThreshold) {
        stockStatus = 'low_stock';
    }

    return {
        totalActive,
        totalReserve,
        totalCombined,
        stockStatus,
        activeLotCount,
        depletedLotCount,
        expiredCount,
        expiringSoonCount,
        activeCheckouts,
        overdueCheckouts,
        nearestExpiry
    };
}

/**
 * Selects the best default lot for withdrawal following FEFO + open-before-sealed precedence:
 * 1. Excludes depleted and disposed lots
 * 2. Requires quantity_remaining >= requestedQty (if requestedQty > 0), otherwise quantity_remaining > 0
 * 3. Prefers non-expired over expired
 * 4. Prefers open over sealed (and both over checked_out)
 * 5. Prefers earliest expires_at first (lots without expiry come after dated lots)
 */
export function pickFefoLot(lots = [], requestedQty = 0, todayStr = null) {
    if (!Array.isArray(lots) || lots.length === 0) return null;

    const today = resolveTodayStr(todayStr);
    const minQty = Number(requestedQty) > 0 ? Number(requestedQty) : 0;

    const candidates = lots.filter((lot) => {
        if (!lot) return false;
        if (lot.status === 'depleted' || lot.status === 'disposed') return false;
        const qty = Number(lot.quantity_remaining) || 0;
        if (minQty > 0) {
            return qty >= minQty;
        }
        return qty > 0;
    });

    if (candidates.length === 0) return null;

    const statusRank = (status) => {
        if (status === 'open') return 0;
        if (status === 'sealed') return 1;
        return 2;
    };

    const sorted = [...candidates].sort((a, b) => {
        const aExpired = computeLotExpiryState(a, today) === 'expired' ? 1 : 0;
        const bExpired = computeLotExpiryState(b, today) === 'expired' ? 1 : 0;
        if (aExpired !== bExpired) return aExpired - bExpired;

        const aStatus = statusRank(a.status);
        const bStatus = statusRank(b.status);
        if (aStatus !== bStatus) return aStatus - bStatus;

        const aExp = a.expires_at ? String(a.expires_at).trim().slice(0, 10) : null;
        const bExp = b.expires_at ? String(b.expires_at).trim().slice(0, 10) : null;
        if (aExp && bExp && aExp !== bExp) return aExp < bExp ? -1 : 1;
        if (aExp && !bExp) return -1;
        if (!aExp && bExp) return 1;

        return (Number(a.id) || 0) - (Number(b.id) || 0);
    });

    return sorted[0];
}
