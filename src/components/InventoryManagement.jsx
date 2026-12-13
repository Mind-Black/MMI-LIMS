import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Icon from './Icon';
import LoadingSpinner from './LoadingSpinner';
import InventoryActionModal from './InventoryActionModal';
import InventoryItemModal from './InventoryItemModal';
import InventoryLotModal from './InventoryLotModal';
import InventoryCsvModal from './InventoryCsvModal';
import { useToast } from '../context/useToast';
import {
    fetchInventoryCatalog,
    fetchInventoryTransactions,
    fetchInventoryRequests,
    reviewInventoryRequest,
    cancelInventoryRequest,
} from '../services/inventory';
import {
    INVENTORY_MAJOR_CATEGORIES,
    INVENTORY_MAJOR_CATEGORY_LIST,
    GHS_HAZARDS,
    STORAGE_CONDITIONS,
    LOT_STATUSES,
    SUBCATEGORY_SUGGESTIONS,
    formatQty,
    computeLotExpiryState,
    isLotOverdue,
    computeItemStockSummary,
    pickFefoLot,
} from '../utils/inventoryConstants';
import {
    exportInventoryToCsv,
    exportTransactionsToCsv,
} from '../utils/inventoryCsvHelper';

const ACTION_BADGE_MAP = {
    withdraw: {
        label: 'Withdraw',
        className: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-800',
    },
    checkout: {
        label: 'Check Out',
        className: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-800',
    },
    return: {
        label: 'Return',
        className: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-800',
    },
    restock: {
        label: 'Restock',
        className: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-900/40 dark:text-purple-300 dark:border-purple-800',
    },
    adjust: {
        label: 'Adjust',
        className: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    },
};

const REQUEST_STATUS_MAP = {
    pending: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-800',
    approved: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-800',
    rejected: 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800',
    cancelled: 'bg-gray-100 text-gray-600 border-gray-200 dark:bg-[#111827] dark:text-gray-400 dark:border-white/10',
};

function formatProfileName(person, fallback = 'Lab Member') {
    if (!person) return fallback;
    const full = `${person.first_name || ''} ${person.last_name || ''}`.trim();
    return full || person.email || fallback;
}

function getSafeExternalUrl(url) {
    if (!url || typeof url !== 'string') return null;
    const trimmed = url.trim();
    return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

function formatDateTimeVilnius(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Europe/Vilnius',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    }).format(d);
}

function getWaferSpecChips(item) {
    const specs = item?.specs && typeof item.specs === 'object' && !Array.isArray(item.specs)
        ? item.specs
        : {};
    const chips = [];
    if (specs.diameter) chips.push({ key: 'diameter', label: String(specs.diameter) });
    if (specs.material) chips.push({ key: 'material', label: String(specs.material) });
    if (specs.dopant) chips.push({ key: 'dopant', label: String(specs.dopant) });
    if (specs.orientation) chips.push({ key: 'orientation', label: String(specs.orientation) });
    if (specs.polish) chips.push({ key: 'polish', label: String(specs.polish) });
    if (specs.coating) {
        const coatLabel = specs.coating_thickness_nm
            ? `${specs.coating} (${specs.coating_thickness_nm} nm)`
            : String(specs.coating);
        chips.push({ key: 'coating', label: coatLabel });
    }
    if (specs.thickness_um !== null && specs.thickness_um !== undefined && specs.thickness_um !== '') {
        chips.push({ key: 'thickness_um', label: `${specs.thickness_um} µm` });
    }
    if (specs.resistivity_ohm_cm) {
        chips.push({ key: 'resistivity_ohm_cm', label: `${specs.resistivity_ohm_cm} Ω·cm` });
    }
    if (specs.part_number) {
        chips.push({ key: 'part_number', label: `P/N ${specs.part_number}` });
    }
    return chips;
}

function getLotDisplayIdentifier(lot) {
    const parts = [];
    if (lot?.lot_number) parts.push(`Lot ${lot.lot_number}`);
    if (lot?.box_code) parts.push(`Box ${lot.box_code}`);
    if (lot?.part_number) parts.push(`P/N ${lot.part_number}`);
    return parts.length > 0 ? parts.join(' · ') : `Container #${lot?.id ?? ''}`;
}

const ResponsiblePersonEntry = ({ person, roleLabel }) => {
    const name = formatProfileName(person, 'Administrator');
    return (
        <div className="text-xs text-gray-700 dark:text-gray-300">
            <div className="font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-1 flex-wrap">
                <Icon className="fas fa-user-shield text-teal-700 dark:text-teal-400 text-[11px] shrink-0" />
                <span>{name}</span>
                {roleLabel && (
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
                        {roleLabel}
                    </span>
                )}
            </div>
            {person.job_title && (
                <div className="text-gray-500 dark:text-gray-400 text-[11px] truncate max-w-full sm:max-w-[180px]">
                    {person.job_title}
                </div>
            )}
            {person.email && (
                <a
                    href={`mailto:${person.email}`}
                    className="text-teal-700 dark:text-teal-400 hover:underline text-[11px] inline-flex items-center min-h-[28px] gap-1 mt-0.5 max-w-full"
                    onClick={(e) => e.stopPropagation()}
                >
                    <Icon className="fas fa-envelope text-[10px] shrink-0" />
                    <span className="max-w-full sm:max-w-[180px] break-all sm:truncate">{person.email}</span>
                </a>
            )}
            {person.phone && (
                <div className="text-gray-500 dark:text-gray-400 text-[11px] flex items-center gap-1 mt-0.5">
                    <Icon className="fas fa-phone text-[10px] shrink-0" />
                    <span>{person.phone}</span>
                </div>
            )}
        </div>
    );
};

const InventoryResponsibleBadge = ({ primary, secondary }) => {
    if (!primary && !secondary) {
        return (
            <div className="text-xs text-gray-500 dark:text-gray-400">
                <span className="font-medium text-gray-700 dark:text-gray-300">Lab Administration</span>
            </div>
        );
    }

    return (
        <div className="space-y-2">
            {primary && <ResponsiblePersonEntry person={primary} roleLabel={secondary ? 'Primary' : 'Primary'} />}
            {secondary && <ResponsiblePersonEntry person={secondary} roleLabel="Secondary" />}
        </div>
    );
};

const StockStatusBadge = ({ status }) => {
    if (status === 'out_of_stock') {
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-red-100 text-red-800 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800 whitespace-nowrap">
                <Icon className="fas fa-times-circle text-[10px]" /> Out of Stock
            </span>
        );
    }
    if (status === 'low_stock') {
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-800 whitespace-nowrap">
                <Icon className="fas fa-exclamation-triangle text-[10px]" /> Low Stock
            </span>
        );
    }
    return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-800 whitespace-nowrap">
            <Icon className="fas fa-check-circle text-[10px]" /> Available
        </span>
    );
};

const NearestExpiryBadge = ({ summary }) => {
    if (summary.expiredCount > 0) {
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-red-100 text-red-800 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800 whitespace-nowrap">
                <Icon className="fas fa-alert-octagon text-[10px]" />
                Expired{summary.nearestExpiry ? ` (${summary.nearestExpiry})` : ''}
            </span>
        );
    }
    if (summary.expiringSoonCount > 0) {
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-800 whitespace-nowrap">
                <Icon className="fas fa-clock text-[10px]" />
                Expiring Soon{summary.nearestExpiry ? ` (${summary.nearestExpiry})` : ''}
            </span>
        );
    }
    if (summary.nearestExpiry) {
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border bg-gray-100 text-gray-700 border-gray-200 dark:bg-[#111827] dark:text-gray-300 dark:border-white/10 whitespace-nowrap">
                <Icon className="fas fa-calendar-day text-[10px]" />
                Exp: {summary.nearestExpiry}
            </span>
        );
    }
    return (
        <span className="text-[11px] text-gray-400 dark:text-gray-500">No expiry</span>
    );
};

const LotStatusBadge = ({ status }) => {
    const meta = LOT_STATUSES[status] || {
        label: status || 'Unknown',
        badgeClass: 'bg-gray-100 text-gray-700 border-gray-200 dark:bg-[#111827] dark:text-gray-300 dark:border-white/10',
    };
    return (
        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${meta.badgeClass}`}>
            {meta.label}
        </span>
    );
};

const WaferSpecChips = ({ item }) => {
    const chips = getWaferSpecChips(item);
    if (chips.length === 0) return null;
    return (
        <div className="flex flex-wrap gap-1 mt-1.5" aria-label="Wafer specifications">
            {chips.map((chip) => (
                <span
                    key={chip.key}
                    className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200/80 dark:bg-indigo-900/30 dark:text-indigo-300 dark:border-indigo-800/70"
                >
                    {chip.label}
                </span>
            ))}
        </div>
    );
};

const HazardPills = ({ hazards = [] }) => {
    if (!Array.isArray(hazards) || hazards.length === 0) return null;
    return (
        <div className="flex flex-wrap gap-1 mt-1.5">
            {hazards.map((h) => {
                const meta = GHS_HAZARDS[h];
                if (!meta) return null;
                return (
                    <span
                        key={h}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${meta.badgeClass}`}
                    >
                        <Icon className={`fas ${meta.icon} text-[9px]`} />
                        {meta.label}
                    </span>
                );
            })}
        </div>
    );
};

const StorageBadge = ({ condition }) => {
    const meta = STORAGE_CONDITIONS[condition] || {
        label: condition || 'Room Temperature',
        icon: 'fa-box',
    };
    return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
            <Icon className={`fas ${meta.icon} text-[10px] text-slate-500 dark:text-slate-400`} />
            <span>{meta.label}</span>
        </span>
    );
};

const StorageLocationsList = ({ lots = [] }) => {
    const activeLots = lots.filter((l) => l.status !== 'depleted' && l.status !== 'disposed');
    const sourceLots = activeLots.length > 0 ? activeLots : lots;
    const locations = [...new Set(sourceLots.map((l) => (l.storage_location || '').trim()).filter(Boolean))];
    if (locations.length === 0) return null;
    return (
        <div className="flex flex-wrap gap-1 mt-1">
            {locations.map((loc) => (
                <span
                    key={loc}
                    className="inline-flex items-center gap-1 text-[11px] text-gray-600 dark:text-gray-300"
                >
                    <Icon className="fas fa-map-marker-alt text-[10px] text-gray-400 shrink-0" />
                    <span>{loc}</span>
                </span>
            ))}
        </div>
    );
};

const ItemNotesSummary = ({ item }) => {
    const description = (item?.description || '').trim();
    const lotNotes = [
        ...new Set((item?.lots || []).map((l) => (l.notes || '').trim()).filter(Boolean)),
    ];
    if (!description && lotNotes.length === 0) return null;

    return (
        <div className="mt-1.5 space-y-0.5">
            {description && (
                <p
                    className="text-xs text-gray-600 dark:text-gray-300 line-clamp-2"
                    title={description}
                >
                    {description}
                </p>
            )}
            {lotNotes.map((note) => (
                <p
                    key={note}
                    className="text-[11px] text-gray-500 dark:text-gray-400 italic line-clamp-2 flex items-start gap-1"
                    title={note}
                >
                    <Icon className="fas fa-info-circle text-[10px] mt-0.5 shrink-0 text-gray-400" />
                    <span className="min-w-0 break-words">{note}</span>
                </p>
            ))}
        </div>
    );
};

const CustodyChips = ({ checkouts = [], profileMap }) => {
    if (!checkouts || checkouts.length === 0) return null;
    return (
        <div className="flex flex-wrap gap-1.5 mt-1.5">
            {checkouts.map((lot) => {
                const holder = lot.holder || (lot.checked_out_by ? profileMap.get(lot.checked_out_by) : null);
                const holderName = formatProfileName(holder, 'Lab Member');
                const overdue = isLotOverdue(lot);
                return (
                    <span
                        key={lot.id}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                            overdue
                                ? 'bg-red-50 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800'
                                : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800'
                        }`}
                    >
                        <Icon className="fas fa-user text-[9px]" />
                        <span>Checked out by {holderName}</span>
                        {overdue && (
                            <span className="ml-1 px-1.5 py-0 rounded bg-red-600 text-white text-[10px] font-bold">
                                Overdue
                            </span>
                        )}
                    </span>
                );
            })}
        </div>
    );
};

const ExternalLinks = ({ item }) => {
    const sdsUrl = getSafeExternalUrl(item?.sds_url);
    const productUrl = getSafeExternalUrl(item?.product_url);
    if (!sdsUrl && !productUrl) return null;
    return (
        <div className="flex flex-wrap items-center gap-2 mt-1.5">
            {sdsUrl && (
                <a
                    href={sdsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline"
                >
                    <Icon className="fas fa-file-alt text-[10px]" />
                    <span>SDS</span>
                    <Icon className="fas fa-external-link-alt text-[9px]" />
                </a>
            )}
            {productUrl && (
                <a
                    href={productUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline"
                >
                    <Icon className="fas fa-link text-[10px]" />
                    <span>Product</span>
                    <Icon className="fas fa-external-link-alt text-[9px]" />
                </a>
            )}
        </div>
    );
};

const ExpandedLotsPanel = ({
    item,
    user,
    isResponsible,
    profileMap,
    onAction,
    onEditLot,
    onAddLot,
}) => {
    const lots = item.lots || [];

    if (lots.length === 0) {
        return (
            <div className="p-4 text-center text-sm text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-[#0B1120]/40 rounded-lg border border-dashed border-gray-300 dark:border-white/10">
                <p>No tracked lots or containers recorded for this item yet.</p>
                {isResponsible && (
                    <button
                        type="button"
                        onClick={() => onAddLot(item)}
                        className="btn btn-sm btn-outline-primary mt-2 inline-flex items-center gap-1.5"
                    >
                        <Icon className="fas fa-plus text-xs" /> Add First Lot
                    </button>
                )}
            </div>
        );
    }

    return (
        <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300">
                    Tracked Lots / Containers ({lots.length})
                </h4>
                {isResponsible && (
                    <button
                        type="button"
                        onClick={() => onAddLot(item)}
                        className="btn btn-sm btn-outline-primary inline-flex items-center gap-1 text-xs"
                    >
                        <Icon className="fas fa-plus text-[10px]" /> Add Lot
                    </button>
                )}
            </div>

            <div className="grid grid-cols-1 gap-2.5">
                {lots.map((lot) => {
                    const expiryState = computeLotExpiryState(lot);
                    const overdue = isLotOverdue(lot);
                    const holder = lot.holder || (lot.checked_out_by ? profileMap.get(lot.checked_out_by) : null);
                    const canWithdraw =
                        lot.status !== 'depleted' &&
                        lot.status !== 'disposed' &&
                        (Number(lot.quantity_remaining) > 0 || Number(lot.reserve_quantity) > 0);
                    const canCheckout =
                        item.is_returnable !== false &&
                        lot.status !== 'checked_out' &&
                        lot.status !== 'depleted' &&
                        lot.status !== 'disposed' &&
                        Number(lot.quantity_remaining) > 0;
                    const canReturn =
                        lot.status === 'checked_out' &&
                        (lot.checked_out_by === user?.id || isResponsible);
                    const canRestock = isResponsible && lot.status !== 'disposed';

                    return (
                        <div
                            key={lot.id}
                            className="p-3 rounded-lg bg-white dark:bg-[#111827] border border-gray-200 dark:border-white/10 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                        >
                            <div className="space-y-1.5 min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-sm text-gray-900 dark:text-gray-100 break-all">
                                        {getLotDisplayIdentifier(lot)}
                                    </span>
                                    <LotStatusBadge status={lot.status} />
                                    {overdue && (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-600 text-white">
                                            Overdue
                                        </span>
                                    )}
                                    {expiryState === 'expired' && lot.status !== 'expired' && (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-800 border border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800">
                                            Expired
                                        </span>
                                    )}
                                    {expiryState === 'expiring_soon' && (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-800">
                                            Expiring Soon
                                        </span>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600 dark:text-gray-300">
                                    <span>
                                        <span className="text-gray-400 dark:text-gray-500">Active:</span>{' '}
                                        <strong className="text-gray-900 dark:text-gray-100">
                                            {formatQty(lot.quantity_remaining, item.unit)}
                                        </strong>
                                    </span>
                                    <span>
                                        <span className="text-gray-400 dark:text-gray-500">Reserve:</span>{' '}
                                        <strong className="text-gray-900 dark:text-gray-100">
                                            {formatQty(lot.reserve_quantity, item.unit)}
                                        </strong>
                                    </span>
                                    {lot.storage_location && (
                                        <span className="inline-flex items-center gap-1">
                                            <Icon className="fas fa-map-marker-alt text-[10px] text-gray-400" />
                                            {lot.storage_location}
                                        </span>
                                    )}
                                    {(lot.funding_project || lot.owner_label) && (
                                        <span className="inline-flex items-center gap-1">
                                            <Icon className="fas fa-briefcase text-[10px] text-gray-400" />
                                            {[lot.funding_project, lot.owner_label].filter(Boolean).join(' · ')}
                                        </span>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500 dark:text-gray-400">
                                    {lot.purchased_at && <span>Purchased: {lot.purchased_at}</span>}
                                    {lot.opened_at && <span>Opened: {lot.opened_at}</span>}
                                    {lot.expires_at && (
                                        <span
                                            className={
                                                expiryState === 'expired'
                                                    ? 'text-red-600 dark:text-red-400 font-semibold'
                                                    : expiryState === 'expiring_soon'
                                                    ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                                    : ''
                                            }
                                        >
                                            Expires: {lot.expires_at}
                                        </span>
                                    )}
                                </div>

                                {lot.status === 'checked_out' && (
                                    <div
                                        className={`text-xs px-2.5 py-1.5 rounded-md border flex flex-wrap items-center gap-x-3 gap-y-1 ${
                                            overdue
                                                ? 'bg-red-50 border-red-200 text-red-800 dark:bg-red-900/20 dark:border-red-800 dark:text-red-300'
                                                : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-900/20 dark:border-amber-800 dark:text-amber-300'
                                        }`}
                                    >
                                        <span>
                                            Holder: <strong>{formatProfileName(holder, 'Lab Member')}</strong>
                                        </span>
                                        {lot.checked_out_project && (
                                            <span>Project: {lot.checked_out_project}</span>
                                        )}
                                        {lot.expected_return_date && (
                                            <span>
                                                Expected Return: <strong>{lot.expected_return_date}</strong>
                                            </span>
                                        )}
                                    </div>
                                )}

                                {lot.notes && (
                                    <p className="text-[11px] text-gray-500 dark:text-gray-400 italic break-words">
                                        {lot.notes}
                                    </p>
                                )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                    type="button"
                                    disabled={!canWithdraw}
                                    onClick={() => onAction('withdraw', item, lot)}
                                    className="btn btn-sm btn-primary inline-flex items-center gap-1 text-xs"
                                    title={canWithdraw ? 'Withdraw from this lot' : 'No stock available in this lot'}
                                >
                                    <Icon className="fas fa-package-minus text-xs" /> Withdraw
                                </button>

                                {item.is_returnable !== false && lot.status !== 'checked_out' && (
                                    <button
                                        type="button"
                                        disabled={!canCheckout}
                                        onClick={() => onAction('checkout', item, lot)}
                                        className="btn btn-sm btn-outline-primary inline-flex items-center gap-1 text-xs"
                                        title={canCheckout ? 'Check out this container' : 'Container unavailable for checkout'}
                                    >
                                        <Icon className="fas fa-arrow-right text-xs" /> Check Out
                                    </button>
                                )}

                                {canReturn && (
                                    <button
                                        type="button"
                                        onClick={() => onAction('return', item, lot)}
                                        className="btn btn-sm bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1 text-xs"
                                    >
                                        <Icon className="fas fa-undo text-xs" /> Return
                                    </button>
                                )}

                                {canRestock && (
                                    <button
                                        type="button"
                                        onClick={() => onAction('restock', item, lot)}
                                        className="btn btn-sm btn-secondary inline-flex items-center gap-1 text-xs"
                                    >
                                        <Icon className="fas fa-package-plus text-xs" /> Restock
                                    </button>
                                )}

                                {isResponsible && (
                                    <button
                                        type="button"
                                        onClick={() => onEditLot(item, lot)}
                                        className="btn btn-sm btn-ghost border border-gray-200 dark:border-white/10 inline-flex items-center gap-1 text-xs"
                                    >
                                        <Icon className="fas fa-edit text-xs" /> Edit Lot
                                    </button>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

const ActiveCheckoutsView = ({
    checkouts,
    user,
    isInventoryAdmin,
    profileMap,
    myOnly,
    onToggleMyOnly,
    onReturnLot,
}) => {
    const displayed = useMemo(() => {
        const list = myOnly ? checkouts.filter((entry) => entry.lot.checked_out_by === user?.id) : checkouts;
        return [...list].sort((a, b) => {
            const aMine = a.lot.checked_out_by === user?.id ? 0 : 1;
            const bMine = b.lot.checked_out_by === user?.id ? 0 : 1;
            if (aMine !== bMine) return aMine - bMine;
            const aOverdue = isLotOverdue(a.lot) ? 0 : 1;
            const bOverdue = isLotOverdue(b.lot) ? 0 : 1;
            if (aOverdue !== bOverdue) return aOverdue - bOverdue;
            return String(a.lot.expected_return_date || '9999').localeCompare(
                String(b.lot.expected_return_date || '9999')
            );
        });
    }, [checkouts, myOnly, user?.id]);

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                        Active Custody / Checkouts ({displayed.length})
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                        Containers currently checked out across the laboratory. Your checkouts appear first.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={onToggleMyOnly}
                    aria-pressed={myOnly}
                    className={`btn btn-sm inline-flex items-center gap-1.5 text-xs ${
                        myOnly ? 'btn-primary' : 'btn-secondary'
                    }`}
                >
                    <Icon className="fas fa-user-check text-xs" />
                    {myOnly ? 'Showing My Checkouts' : 'Filter: My Checkouts'}
                </button>
            </div>

            {displayed.length === 0 ? (
                <div className="card p-8 text-center text-sm text-gray-500 dark:text-gray-400">
                    <Icon className="fas fa-check-circle-big text-3xl text-emerald-500 mb-2 mx-auto" />
                    <p>{myOnly ? 'You have no containers currently checked out.' : 'No active container checkouts in the lab.'}</p>
                </div>
            ) : (
                <div className="space-y-2.5">
                    {displayed.map(({ item, lot }) => {
                        const isMine = lot.checked_out_by === user?.id;
                        const canManageLot =
                            isInventoryAdmin ||
                            item.primary_responsible_id === user?.id ||
                            item.secondary_responsible_id === user?.id;
                        const canReturn = isMine || canManageLot;
                        const overdue = isLotOverdue(lot);
                        const holder = lot.holder || (lot.checked_out_by ? profileMap.get(lot.checked_out_by) : null);
                        const catMeta = INVENTORY_MAJOR_CATEGORIES[item.major_category];

                        return (
                            <div
                                key={lot.id}
                                className={`card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                    overdue
                                        ? 'border-red-300 dark:border-red-800 bg-red-50/40 dark:bg-red-900/10'
                                        : isMine
                                        ? 'border-teal-300 dark:border-teal-800 bg-teal-50/30 dark:bg-teal-900/10'
                                        : ''
                                }`}
                            >
                                <div className="space-y-1.5 min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-bold text-gray-900 dark:text-gray-100 text-sm sm:text-base">
                                            {item.name}
                                        </span>
                                        {catMeta && (
                                            <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300">
                                                {catMeta.shortLabel}
                                            </span>
                                        )}
                                        {isMine && (
                                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#0F766E] dark:bg-teal-600 text-white">
                                                My Checkout
                                            </span>
                                        )}
                                        {overdue && (
                                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-600 text-white">
                                                Overdue
                                            </span>
                                        )}
                                    </div>

                                    <div className="text-xs text-gray-600 dark:text-gray-300 flex flex-wrap gap-x-4 gap-y-1">
                                        <span className="font-medium">{getLotDisplayIdentifier(lot)}</span>
                                        <span>
                                            Qty: <strong>{formatQty(lot.quantity_remaining, item.unit)}</strong>
                                        </span>
                                        <span>
                                            Holder: <strong>{formatProfileName(holder, 'Lab Member')}</strong>
                                        </span>
                                        <span>
                                            Project: <strong>{lot.checked_out_project || lot.funding_project || 'General'}</strong>
                                        </span>
                                    </div>

                                    <div className="text-[11px] text-gray-500 dark:text-gray-400 flex flex-wrap gap-x-4 gap-y-1">
                                        <span>Checked out: {formatDateTimeVilnius(lot.checked_out_at)}</span>
                                        {lot.expected_return_date && (
                                            <span className={overdue ? 'text-red-600 dark:text-red-400 font-bold' : ''}>
                                                Expected Return: {lot.expected_return_date}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {canReturn && (
                                    <button
                                        type="button"
                                        onClick={() => onReturnLot(item, lot)}
                                        className="btn btn-sm bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center justify-center gap-1.5 shrink-0"
                                    >
                                        <Icon className="fas fa-undo text-xs" /> Return
                                    </button>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

const ActivityLedgerView = ({ transactions, profileMap, onExportCsv }) => {
    const [actionFilter, setActionFilter] = useState('all');
    const [ledgerSearch, setLedgerSearch] = useState('');

    const filteredTransactions = useMemo(() => {
        const q = ledgerSearch.trim().toLowerCase();
        return transactions.filter((tx) => {
            if (actionFilter !== 'all' && tx.action !== actionFilter) return false;
            if (!q) return true;
            const userObj = tx.user || (tx.user_id ? profileMap.get(tx.user_id) : null);
            const actorObj = tx.actor || (tx.performed_by ? profileMap.get(tx.performed_by) : null);
            const haystack = [
                tx.item?.name,
                tx.lot?.lot_number,
                tx.lot?.box_code,
                tx.lot?.part_number,
                tx.action,
                tx.project,
                tx.notes,
                formatProfileName(userObj, ''),
                formatProfileName(actorObj, ''),
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return haystack.includes(q);
        });
    }, [transactions, actionFilter, ledgerSearch, profileMap]);

    const handleExport = () => {
        const enriched = filteredTransactions.map((tx) => {
            const userObj = tx.user || (tx.user_id ? profileMap.get(tx.user_id) : null);
            const actorObj = tx.actor || (tx.performed_by ? profileMap.get(tx.performed_by) : null);
            return {
                ...tx,
                user_name: formatProfileName(userObj, tx.user_id || ''),
                performed_by_name: formatProfileName(actorObj, tx.performed_by || ''),
            };
        });
        onExportCsv(enriched);
    };

    return (
        <div className="space-y-4">
            <div className="card p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-col sm:flex-row gap-2.5 flex-1 min-w-0">
                    <div className="relative flex-1 min-w-0">
                        <Icon className="fas fa-search text-gray-400 text-sm absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                            type="search"
                            aria-label="Search activity ledger"
                            placeholder="Search item, lot, user, project, notes..."
                            value={ledgerSearch}
                            onChange={(e) => setLedgerSearch(e.target.value)}
                            className="input-field pl-9"
                        />
                    </div>
                    <select
                        aria-label="Filter ledger by action"
                        value={actionFilter}
                        onChange={(e) => setActionFilter(e.target.value)}
                        className="select-input sm:w-44"
                    >
                        <option value="all">All Actions</option>
                        <option value="withdraw">Withdraw</option>
                        <option value="checkout">Check Out</option>
                        <option value="return">Return</option>
                        <option value="restock">Restock</option>
                        <option value="adjust">Adjust</option>
                    </select>
                </div>
                <button
                    type="button"
                    onClick={handleExport}
                    disabled={filteredTransactions.length === 0}
                    className="btn btn-sm btn-outline-primary inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                    <Icon className="fas fa-file-export text-xs" /> Export Ledger CSV
                </button>
            </div>

            {filteredTransactions.length === 0 ? (
                <div className="card p-8 text-center text-sm text-gray-500 dark:text-gray-400">
                    No matching transactions recorded.
                </div>
            ) : (
                <>
                    {/* Desktop Table */}
                    <div className="hidden md:block card overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-sm">
                                <thead>
                                    <tr className="bg-gray-50 dark:bg-[#0B1120]/60 border-b dark:border-white/10 text-xs uppercase text-gray-500 dark:text-gray-400">
                                        <th className="py-3 px-4 font-semibold">Timestamp</th>
                                        <th className="py-3 px-4 font-semibold">Action</th>
                                        <th className="py-3 px-4 font-semibold">Item & Lot</th>
                                        <th className="py-3 px-4 font-semibold">Delta / Balance</th>
                                        <th className="py-3 px-4 font-semibold">User & Project</th>
                                        <th className="py-3 px-4 font-semibold">Notes</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y dark:divide-white/10">
                                    {filteredTransactions.map((tx) => {
                                        const actionMeta = ACTION_BADGE_MAP[tx.action] || ACTION_BADGE_MAP.adjust;
                                        const deltaNum = Number(tx.quantity_delta) || 0;
                                        const unit = tx.unit || tx.item?.unit || '';
                                        const userObj = tx.user || (tx.user_id ? profileMap.get(tx.user_id) : null);
                                        const actorObj = tx.actor || (tx.performed_by ? profileMap.get(tx.performed_by) : null);

                                        return (
                                            <tr key={tx.id} className="hover:bg-gray-50/70 dark:hover:bg-[#161F33]/30">
                                                <td className="py-3 px-4 text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                                                    {formatDateTimeVilnius(tx.created_at)}
                                                </td>
                                                <td className="py-3 px-4 whitespace-nowrap">
                                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${actionMeta.className}`}>
                                                        {actionMeta.label}
                                                    </span>
                                                </td>
                                                <td className="py-3 px-4">
                                                    <div className="font-semibold text-gray-900 dark:text-gray-100">
                                                        {tx.item?.name || `Item #${tx.item_id}`}
                                                    </div>
                                                    {tx.lot && (
                                                        <div className="text-xs text-gray-500 dark:text-gray-400">
                                                            {getLotDisplayIdentifier(tx.lot)}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="py-3 px-4 whitespace-nowrap">
                                                    <div className={`font-semibold ${deltaNum < 0 ? 'text-amber-700 dark:text-amber-400' : deltaNum > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-600 dark:text-gray-300'}`}>
                                                        {deltaNum > 0 ? '+' : ''}
                                                        {formatQty(deltaNum, unit)}
                                                    </div>
                                                    <div className="text-xs text-gray-500 dark:text-gray-400">
                                                        Bal: {formatQty(tx.balance_after, unit)}
                                                    </div>
                                                </td>
                                                <td className="py-3 px-4">
                                                    <div className="font-medium text-gray-800 dark:text-gray-200 text-xs">
                                                        {formatProfileName(userObj, 'System')}
                                                    </div>
                                                    {actorObj && tx.performed_by && tx.performed_by !== tx.user_id && (
                                                        <div className="text-[11px] text-gray-500 dark:text-gray-400">
                                                            By {formatProfileName(actorObj)}
                                                        </div>
                                                    )}
                                                    <div className="text-[11px] text-gray-500 dark:text-gray-400">
                                                        {tx.project || 'General'}
                                                    </div>
                                                </td>
                                                <td className="py-3 px-4 text-xs text-gray-600 dark:text-gray-300 max-w-xs break-words">
                                                    {tx.notes || '—'}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Mobile Cards */}
                    <div className="md:hidden space-y-2.5">
                        {filteredTransactions.map((tx) => {
                            const actionMeta = ACTION_BADGE_MAP[tx.action] || ACTION_BADGE_MAP.adjust;
                            const deltaNum = Number(tx.quantity_delta) || 0;
                            const unit = tx.unit || tx.item?.unit || '';
                            const userObj = tx.user || (tx.user_id ? profileMap.get(tx.user_id) : null);

                            return (
                                <div key={tx.id} className="card p-3.5 space-y-1.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${actionMeta.className}`}>
                                            {actionMeta.label}
                                        </span>
                                        <span className="text-[11px] text-gray-500 dark:text-gray-400">
                                            {formatDateTimeVilnius(tx.created_at)}
                                        </span>
                                    </div>
                                    <div className="font-bold text-sm text-gray-900 dark:text-gray-100">
                                        {tx.item?.name || `Item #${tx.item_id}`}
                                    </div>
                                    {tx.lot && (
                                        <div className="text-xs text-gray-500 dark:text-gray-400">
                                            {getLotDisplayIdentifier(tx.lot)}
                                        </div>
                                    )}
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                                        <span className={deltaNum < 0 ? 'font-semibold text-amber-700 dark:text-amber-400' : 'font-semibold text-emerald-700 dark:text-emerald-400'}>
                                            {deltaNum > 0 ? '+' : ''}
                                            {formatQty(deltaNum, unit)} (Bal: {formatQty(tx.balance_after, unit)})
                                        </span>
                                        <span className="text-gray-600 dark:text-gray-300">
                                            {formatProfileName(userObj, 'System')} · {tx.project || 'General'}
                                        </span>
                                    </div>
                                    {tx.notes && (
                                        <p className="text-xs text-gray-500 dark:text-gray-400 italic break-words">
                                            {tx.notes}
                                        </p>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </>
            )}
        </div>
    );
};

const RequestsView = ({
    requests,
    itemsById,
    user,
    isAdmin,
    profileMap,
    busyRequestId,
    onReview,
    onCancel,
}) => {
    const [statusFilter, setStatusFilter] = useState('all');

    const sortedFiltered = useMemo(() => {
        const filtered = statusFilter === 'all'
            ? requests
            : requests.filter((r) => r.status === statusFilter);
        return [...filtered].sort((a, b) => {
            const aPending = a.status === 'pending' ? 0 : 1;
            const bPending = b.status === 'pending' ? 0 : 1;
            if (aPending !== bPending) return aPending - bPending;
            return String(b.created_at || '').localeCompare(String(a.created_at || ''));
        });
    }, [requests, statusFilter]);

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                        Approval Requests ({sortedFiltered.length})
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                        Requests for controlled chemicals or approval-gated inventory items.
                    </p>
                </div>
                <select
                    aria-label="Filter requests by status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="select-input w-44"
                >
                    <option value="all">All Statuses</option>
                    <option value="pending">Pending</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                    <option value="cancelled">Cancelled</option>
                </select>
            </div>

            {sortedFiltered.length === 0 ? (
                <div className="card p-8 text-center text-sm text-gray-500 dark:text-gray-400">
                    No inventory approval requests found.
                </div>
            ) : (
                <div className="space-y-2.5">
                    {sortedFiltered.map((req) => {
                        const catalogItem = itemsById.get(req.item_id);
                        const canReview =
                            req.status === 'pending' &&
                            (isAdmin ||
                                catalogItem?.primary_responsible_id === user?.id ||
                                catalogItem?.secondary_responsible_id === user?.id);
                        const canCancel = req.status === 'pending' && req.user_id === user?.id;
                        const requester = req.requester || (req.user_id ? profileMap.get(req.user_id) : null);
                        const reviewer = req.reviewer || (req.reviewed_by ? profileMap.get(req.reviewed_by) : null);
                        const statusClass = REQUEST_STATUS_MAP[req.status] || REQUEST_STATUS_MAP.pending;
                        const isBusy = busyRequestId === req.id;

                        return (
                            <div key={req.id} className="card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="space-y-1.5 min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-bold text-sm sm:text-base text-gray-900 dark:text-gray-100">
                                            {req.item?.name || catalogItem?.name || `Item #${req.item_id}`}
                                        </span>
                                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border capitalize ${statusClass}`}>
                                            {req.status}
                                        </span>
                                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-teal-50 text-teal-700 border border-teal-200 dark:bg-teal-900/30 dark:text-teal-300 dark:border-teal-800 capitalize">
                                            {req.request_type === 'checkout' ? 'Check Out' : 'Withdraw'}
                                        </span>
                                    </div>

                                    <div className="text-xs text-gray-600 dark:text-gray-300 flex flex-wrap gap-x-4 gap-y-1">
                                        <span>
                                            Requested:{' '}
                                            <strong>
                                                {formatQty(req.requested_quantity, req.item?.unit || catalogItem?.unit || '')}
                                            </strong>
                                        </span>
                                        {req.lot && <span>{getLotDisplayIdentifier(req.lot)}</span>}
                                        <span>
                                            Requester: <strong>{formatProfileName(requester)}</strong>
                                        </span>
                                        <span>
                                            Project: <strong>{req.project || 'General'}</strong>
                                        </span>
                                    </div>

                                    <div className="text-[11px] text-gray-500 dark:text-gray-400 flex flex-wrap gap-x-4 gap-y-1">
                                        <span>Submitted: {formatDateTimeVilnius(req.created_at)}</span>
                                        {req.expected_return_date && (
                                            <span>Expected Return: {req.expected_return_date}</span>
                                        )}
                                        {req.reviewed_at && (
                                            <span>
                                                Reviewed by {formatProfileName(reviewer, 'Admin')} on{' '}
                                                {formatDateTimeVilnius(req.reviewed_at)}
                                            </span>
                                        )}
                                    </div>

                                    {req.notes && (
                                        <p className="text-xs text-gray-600 dark:text-gray-300 italic break-words">
                                            Note: {req.notes}
                                        </p>
                                    )}
                                    {req.review_notes && (
                                        <p className="text-xs text-gray-500 dark:text-gray-400 break-words">
                                            Review note: {req.review_notes}
                                        </p>
                                    )}
                                </div>

                                {(canReview || canCancel) && (
                                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                                        {canReview && (
                                            <>
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => onReview(req.id, true)}
                                                    className="btn btn-sm bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1"
                                                >
                                                    {isBusy ? (
                                                        <Icon className="fas fa-spinner fa-spin text-xs" />
                                                    ) : (
                                                        <Icon className="fas fa-check text-xs" />
                                                    )}
                                                    Approve
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => onReview(req.id, false)}
                                                    className="btn btn-sm btn-outline-danger inline-flex items-center gap-1"
                                                >
                                                    <Icon className="fas fa-times text-xs" /> Reject
                                                </button>
                                            </>
                                        )}
                                        {canCancel && (
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => onCancel(req.id)}
                                                className="btn btn-sm btn-secondary inline-flex items-center gap-1"
                                            >
                                                <Icon className="fas fa-ban text-xs" /> Cancel
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

const InventoryManagement = ({ user, profile }) => {
    const { showToast } = useToast();
    const isAdmin = profile?.access_level === 'admin';
    const isInventoryAdmin = isAdmin || Boolean(profile?.is_inventory_admin);

    const [items, setItems] = useState([]);
    const [profiles, setProfiles] = useState([]);
    const [transactions, setTransactions] = useState([]);
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState('');

    // Navigation & filter state
    const [activeCategory, setActiveCategory] = useState('all');
    const [activeView, setActiveView] = useState('catalog'); // 'catalog' | 'checkouts' | 'ledger' | 'requests'
    const [kpiFilter, setKpiFilter] = useState('all'); // 'all' | 'low_stock' | 'out_of_stock' | 'expiring'
    const [myCheckoutsOnly, setMyCheckoutsOnly] = useState(false);

    // Catalog filters
    const [searchQuery, setSearchQuery] = useState('');
    const [subcategoryFilter, setSubcategoryFilter] = useState('all');
    const [storageFilter, setStorageFilter] = useState('all');
    const [hazardFilter, setHazardFilter] = useState('all');
    const [sortBy, setSortBy] = useState('name');
    const [expandedItemIds, setExpandedItemIds] = useState(() => new Set());
    const [busyRequestId, setBusyRequestId] = useState(null);

    // Modal state
    const [actionModal, setActionModal] = useState({
        isOpen: false,
        mode: 'withdraw',
        item: null,
        initialLot: null,
    });
    const [itemModal, setItemModal] = useState({
        isOpen: false,
        item: null,
    });
    const [lotModal, setLotModal] = useState({
        isOpen: false,
        item: null,
        lot: null,
    });
    const [csvModalOpen, setCsvModalOpen] = useState(false);

    const loadInventoryData = useCallback(async (isRefresh = false) => {
        if (isRefresh) {
            setRefreshing(true);
        } else {
            setLoading(true);
        }
        setError('');
        try {
            const [catalogRes, txRes, reqRes] = await Promise.all([
                fetchInventoryCatalog(),
                fetchInventoryTransactions({ limit: 150 }),
                fetchInventoryRequests('all'),
            ]);
            setItems(catalogRes.items || []);
            setProfiles(catalogRes.profiles || []);
            setTransactions(txRes || []);
            setRequests(reqRes || []);
        } catch (err) {
            console.error('Error loading inventory:', err);
            const msg = err?.message || 'Failed to load laboratory inventory.';
            setError(msg);
            showToast(msg, 'error');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [showToast]);

    useEffect(() => {
        loadInventoryData(false);
    }, [loadInventoryData]);

    const profileMap = useMemo(
        () => new Map(profiles.map((p) => [p.id, p])),
        [profiles]
    );

    const itemsById = useMemo(
        () => new Map(items.map((item) => [item.id, item])),
        [items]
    );

    const isItemResponsible = useCallback(
        (item) =>
            isInventoryAdmin ||
            item?.primary_responsible_id === user?.id ||
            item?.secondary_responsible_id === user?.id,
        [isInventoryAdmin, user?.id]
    );

    const isAnyResponsible = useMemo(
        () =>
            isAdmin ||
            items.some(
                (item) =>
                    item.primary_responsible_id === user?.id ||
                    item.secondary_responsible_id === user?.id
            ),
        [isAdmin, items, user?.id]
    );

    const summariesById = useMemo(() => {
        const map = new Map();
        for (const item of items) {
            map.set(item.id, computeItemStockSummary(item, item.lots));
        }
        return map;
    }, [items]);

    // Live counts per major category
    const categoryCounts = useMemo(() => {
        const counts = {
            all: items.length,
            common_chemicals: 0,
            special_chemicals: 0,
            cleanroom_inventory: 0,
            wafer_inventory: 0,
        };
        for (const item of items) {
            if (Object.prototype.hasOwnProperty.call(counts, item.major_category)) {
                counts[item.major_category] += 1;
            }
        }
        return counts;
    }, [items]);

    // All active checkouts & KPI metrics across catalog
    const allCheckouts = useMemo(() => {
        const entries = [];
        for (const item of items) {
            for (const lot of item.lots || []) {
                if (lot.status === 'checked_out') {
                    entries.push({ item, lot });
                }
            }
        }
        return entries;
    }, [items]);

    const kpiMetrics = useMemo(() => {
        let lowStockCount = 0;
        let outOfStockCount = 0;
        let expiringCount = 0;
        let overdueCount = 0;
        let myCheckoutCount = 0;

        for (const item of items) {
            const s = summariesById.get(item.id);
            if (!s) continue;
            if (s.stockStatus === 'low_stock') lowStockCount += 1;
            if (s.stockStatus === 'out_of_stock') outOfStockCount += 1;
            if (s.expiredCount > 0 || s.expiringSoonCount > 0) expiringCount += 1;
            overdueCount += s.overdueCheckouts.length;
        }

        for (const { lot } of allCheckouts) {
            if (lot.checked_out_by === user?.id) myCheckoutCount += 1;
        }

        const pendingRequests = requests.filter((r) => r.status === 'pending');
        const userHasRequests = requests.some((r) => r.user_id === user?.id);

        return {
            lowStockCount,
            outOfStockCount,
            expiringCount,
            activeCheckoutCount: allCheckouts.length,
            overdueCount,
            myCheckoutCount,
            pendingRequestCount: pendingRequests.length,
            showRequestsKpi: userHasRequests || isAnyResponsible,
        };
    }, [items, summariesById, allCheckouts, requests, user?.id, isAnyResponsible]);

    // Subcategory options for the active category
    const subcategoryOptions = useMemo(() => {
        const set = new Set();
        for (const item of items) {
            if (activeCategory === 'all' || item.major_category === activeCategory) {
                if (item.subcategory) set.add(item.subcategory);
            }
        }
        if (activeCategory !== 'all' && SUBCATEGORY_SUGGESTIONS[activeCategory]) {
            for (const sub of SUBCATEGORY_SUGGESTIONS[activeCategory]) {
                set.add(sub);
            }
        }
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [items, activeCategory]);

    // Filtered & sorted catalog items
    const filteredItems = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();

        const matched = items.filter((item) => {
            if (activeCategory !== 'all' && item.major_category !== activeCategory) {
                return false;
            }
            if (subcategoryFilter !== 'all' && item.subcategory !== subcategoryFilter) {
                return false;
            }
            if (storageFilter !== 'all' && item.storage_condition !== storageFilter) {
                return false;
            }
            if (hazardFilter === 'none') {
                if (Array.isArray(item.ghs_hazards) && item.ghs_hazards.length > 0) {
                    return false;
                }
            } else if (hazardFilter !== 'all') {
                if (!Array.isArray(item.ghs_hazards) || !item.ghs_hazards.includes(hazardFilter)) {
                    return false;
                }
            }

            const summary = summariesById.get(item.id);
            if (kpiFilter === 'low_stock' && summary?.stockStatus !== 'low_stock') {
                return false;
            }
            if (kpiFilter === 'out_of_stock' && summary?.stockStatus !== 'out_of_stock') {
                return false;
            }
            if (
                kpiFilter === 'expiring' &&
                !(summary && (summary.expiredCount > 0 || summary.expiringSoonCount > 0))
            ) {
                return false;
            }

            if (q) {
                const lotStrings = (item.lots || []).flatMap((lot) => {
                    const holder = lot.holder || (lot.checked_out_by ? profileMap.get(lot.checked_out_by) : null);
                    return [
                        lot.lot_number,
                        lot.box_code,
                        lot.part_number,
                        lot.storage_location,
                        lot.funding_project,
                        lot.owner_label,
                        lot.notes,
                        formatProfileName(holder, ''),
                    ];
                });
                const specsStr = item.specs ? JSON.stringify(item.specs) : '';
                const haystack = [
                    item.name,
                    item.subcategory,
                    item.cas_number,
                    item.supplier,
                    item.description,
                    specsStr,
                    ...lotStrings,
                ]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase();

                if (!haystack.includes(q)) return false;
            }

            return true;
        });

        const severityRank = (status) => {
            if (status === 'out_of_stock') return 0;
            if (status === 'low_stock') return 1;
            return 2;
        };

        return [...matched].sort((a, b) => {
            const sa = summariesById.get(a.id);
            const sb = summariesById.get(b.id);

            if (sortBy === 'stock') {
                const sevDiff = severityRank(sa?.stockStatus) - severityRank(sb?.stockStatus);
                if (sevDiff !== 0) return sevDiff;
                const qtyDiff = (sa?.totalCombined ?? 0) - (sb?.totalCombined ?? 0);
                if (qtyDiff !== 0) return qtyDiff;
            } else if (sortBy === 'expiry') {
                const aExpRank = sa?.expiredCount > 0 ? 0 : sa?.nearestExpiry ? 1 : 2;
                const bExpRank = sb?.expiredCount > 0 ? 0 : sb?.nearestExpiry ? 1 : 2;
                if (aExpRank !== bExpRank) return aExpRank - bExpRank;
                if (sa?.nearestExpiry && sb?.nearestExpiry && sa.nearestExpiry !== sb.nearestExpiry) {
                    return sa.nearestExpiry < sb.nearestExpiry ? -1 : 1;
                }
            } else if (sortBy === 'checkouts') {
                const aCo = sa?.activeCheckouts?.length || 0;
                const bCo = sb?.activeCheckouts?.length || 0;
                if (aCo !== bCo) return bCo - aCo;
                const aOv = sa?.overdueCheckouts?.length || 0;
                const bOv = sb?.overdueCheckouts?.length || 0;
                if (aOv !== bOv) return bOv - aOv;
            }

            return String(a.name || '').localeCompare(String(b.name || ''));
        });
    }, [
        items,
        activeCategory,
        subcategoryFilter,
        storageFilter,
        hazardFilter,
        kpiFilter,
        searchQuery,
        sortBy,
        summariesById,
        profileMap,
    ]);

    const toggleExpandItem = (itemId) => {
        setExpandedItemIds((prev) => {
            const next = new Set(prev);
            if (next.has(itemId)) {
                next.delete(itemId);
            } else {
                next.add(itemId);
            }
            return next;
        });
    };

    const handleCategoryChange = (categoryId) => {
        setActiveCategory(categoryId);
        setSubcategoryFilter('all');
    };

    const handleKpiToggle = (filterName) => {
        setActiveView('catalog');
        setKpiFilter((prev) => (prev === filterName ? 'all' : filterName));
    };

    const handleOpenActionModal = (mode, item, initialLot = null) => {
        const chosenLot =
            initialLot ||
            pickFefoLot(item?.lots || []) ||
            item?.lots?.find((l) => l.status !== 'disposed') ||
            item?.lots?.[0] ||
            null;
        setActionModal({
            isOpen: true,
            mode,
            item,
            initialLot: chosenLot,
        });
    };

    const handleReviewRequest = async (requestId, approve) => {
        setBusyRequestId(requestId);
        try {
            await reviewInventoryRequest({ requestId, approve });
            showToast(
                approve ? 'Inventory request approved and executed.' : 'Inventory request rejected.',
                'success'
            );
            await loadInventoryData(true);
        } catch (err) {
            console.error('Error reviewing inventory request:', err);
            showToast(err?.message || 'Failed to review request.', 'error');
        } finally {
            setBusyRequestId(null);
        }
    };

    const handleCancelRequest = async (requestId) => {
        setBusyRequestId(requestId);
        try {
            await cancelInventoryRequest(requestId);
            showToast('Inventory request cancelled.', 'info');
            await loadInventoryData(true);
        } catch (err) {
            console.error('Error cancelling inventory request:', err);
            showToast(err?.message || 'Failed to cancel request.', 'error');
        } finally {
            setBusyRequestId(null);
        }
    };

    const handleExportCatalogCsv = () => {
        const target = filteredItems.length > 0 ? filteredItems : items;
        exportInventoryToCsv(target, 'mmi_lims_inventory.csv');
        showToast(`Exported ${target.length} inventory item(s) to CSV.`, 'success');
    };

    const handleExportLedgerCsv = (rows) => {
        exportTransactionsToCsv(rows, 'mmi_lims_inventory_ledger.csv');
        showToast(`Exported ${rows.length} ledger transaction(s) to CSV.`, 'success');
    };

    const clearCatalogFilters = () => {
        setSearchQuery('');
        setSubcategoryFilter('all');
        setStorageFilter('all');
        setHazardFilter('all');
        setKpiFilter('all');
        setSortBy('name');
    };

    const hasActiveCatalogFilters =
        Boolean(searchQuery.trim()) ||
        subcategoryFilter !== 'all' ||
        storageFilter !== 'all' ||
        hazardFilter !== 'all' ||
        kpiFilter !== 'all';

    if (loading) {
        return (
            <div className="p-8 flex justify-center">
                <LoadingSpinner />
            </div>
        );
    }

    const defaultModalCategory = activeCategory !== 'all' ? activeCategory : 'common_chemicals';

    return (
        <div className="space-y-4 min-w-0">
            {/* Page Header */}
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[var(--c3-teal-soft)] border border-[var(--c3-teal-border)] text-[var(--c3-teal)] flex items-center justify-center shrink-0">
                        <Icon className="fas fa-flask text-base" />
                    </div>
                    <div className="min-w-0">
                        <h2 className="text-lg sm:text-xl font-bold text-[var(--c3-ink)] tracking-tight">
                            Lab Inventory
                        </h2>
                        <p className="text-xs text-[var(--c3-secondary)] mt-0.5">
                            Chemicals, cleanroom consumables, wafers, container custody &amp; lot tracking.
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => loadInventoryData(true)}
                        disabled={refreshing}
                        aria-label="Refresh inventory"
                        className="btn btn-sm btn-secondary inline-flex items-center gap-1.5 text-xs"
                    >
                        <Icon className={`fas fa-sync-alt text-xs ${refreshing ? 'fa-spin' : ''}`} />
                        <span>Refresh</span>
                    </button>

                    <button
                        type="button"
                        onClick={handleExportCatalogCsv}
                        disabled={items.length === 0}
                        className="btn btn-sm btn-outline-primary inline-flex items-center gap-1.5 text-xs"
                    >
                        <Icon className="fas fa-file-export text-xs" />
                        <span>Export CSV</span>
                    </button>

                    {isInventoryAdmin && (
                        <>
                            <button
                                type="button"
                                onClick={() => setCsvModalOpen(true)}
                                className="btn btn-sm btn-secondary inline-flex items-center gap-1.5 text-xs"
                            >
                                <Icon className="fas fa-file-csv text-xs" />
                                <span>Import / Export CSV</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setItemModal({ isOpen: true, item: null })}
                                className="btn btn-sm btn-primary inline-flex items-center gap-1.5 text-xs"
                            >
                                <Icon className="fas fa-plus text-xs" />
                                <span>Add Item</span>
                            </button>
                        </>
                    )}
                </div>
            </header>

            {error && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <Icon className="fas fa-exclamation-circle shrink-0" />
                        <span>{error}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => loadInventoryData(false)}
                        className="btn btn-sm btn-outline-danger shrink-0"
                    >
                        Retry
                    </button>
                </div>
            )}

            {/* 4 Major Category Tabs + All (Concept 3 Unified Segmented Bar) */}
            <div
                role="tablist"
                aria-label="Inventory major categories"
                className="card p-1.5 flex flex-wrap gap-1.5"
            >
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeCategory === 'all'}
                    onClick={() => handleCategoryChange('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs sm:text-[13px] font-semibold transition inline-flex items-center gap-2 min-h-[40px] sm:min-h-[34px] cursor-pointer ${
                        activeCategory === 'all'
                            ? 'bg-[var(--c3-teal)] text-white shadow-2xs'
                            : 'text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)] hover:text-[var(--c3-ink)]'
                    }`}
                >
                    <Icon className="fas fa-layer-group text-xs" />
                    <span>All</span>
                    <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums ${activeCategory === 'all' ? 'bg-white/20 text-white' : 'bg-[var(--c3-surface-muted)] text-[var(--c3-muted)]'}`}>
                        {categoryCounts.all}
                    </span>
                </button>

                {INVENTORY_MAJOR_CATEGORY_LIST.map((cat) => {
                    const selected = activeCategory === cat.id;
                    return (
                        <button
                            key={cat.id}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            onClick={() => handleCategoryChange(cat.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs sm:text-[13px] font-semibold transition inline-flex items-center gap-2 min-h-[40px] sm:min-h-[34px] cursor-pointer ${
                                selected
                                    ? 'bg-[var(--c3-teal)] text-white shadow-2xs'
                                    : 'text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)] hover:text-[var(--c3-ink)]'
                            }`}
                        >
                            <Icon className={`fas ${cat.icon} text-xs`} />
                            <span>{cat.label}</span>
                            <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums ${selected ? 'bg-white/20 text-white' : 'bg-[var(--c3-surface-muted)] text-[var(--c3-muted)]'}`}>
                                {categoryCounts[cat.id] || 0}
                            </span>
                        </button>
                    );
                })}
            </div>

            {/* Unified Concept 3 Clickable KPI Strip */}
            <div className="card grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-[var(--c3-divider)] overflow-hidden">
                <button
                    type="button"
                    onClick={() => handleKpiToggle('low_stock')}
                    aria-pressed={activeView === 'catalog' && kpiFilter === 'low_stock'}
                    className={`px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                        activeView === 'catalog' && kpiFilter === 'low_stock'
                            ? 'bg-amber-50/70 dark:bg-amber-950/30 shadow-[inset_0_-2px_0_#f59e0b]'
                            : 'hover:bg-[var(--c3-surface-muted)]/50'
                    }`}
                >
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--c3-muted)] flex items-center justify-between gap-1">
                        <span>Low Stock</span>
                        <Icon className="fas fa-exclamation-triangle text-amber-500 text-xs" />
                    </div>
                    <div className="text-lg font-bold text-[var(--c3-ink)] font-mono tabular-nums mt-0.5">
                        {kpiMetrics.lowStockCount}
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => handleKpiToggle('out_of_stock')}
                    aria-pressed={activeView === 'catalog' && kpiFilter === 'out_of_stock'}
                    className={`px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                        activeView === 'catalog' && kpiFilter === 'out_of_stock'
                            ? 'bg-red-50/70 dark:bg-red-950/30 shadow-[inset_0_-2px_0_#ef4444]'
                            : 'hover:bg-[var(--c3-surface-muted)]/50'
                    }`}
                >
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--c3-muted)] flex items-center justify-between gap-1">
                        <span>Out of Stock</span>
                        <Icon className="fas fa-times-circle text-red-500 text-xs" />
                    </div>
                    <div className="text-lg font-bold text-[var(--c3-ink)] font-mono tabular-nums mt-0.5">
                        {kpiMetrics.outOfStockCount}
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => handleKpiToggle('expiring')}
                    aria-pressed={activeView === 'catalog' && kpiFilter === 'expiring'}
                    className={`px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                        activeView === 'catalog' && kpiFilter === 'expiring'
                            ? 'bg-orange-50/70 dark:bg-orange-950/30 shadow-[inset_0_-2px_0_#f97316]'
                            : 'hover:bg-[var(--c3-surface-muted)]/50'
                    }`}
                >
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--c3-muted)] flex items-center justify-between gap-1">
                        <span>Expiring / Expired</span>
                        <Icon className="fas fa-clock text-orange-500 text-xs" />
                    </div>
                    <div className="text-lg font-bold text-[var(--c3-ink)] font-mono tabular-nums mt-0.5">
                        {kpiMetrics.expiringCount}
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => {
                        setMyCheckoutsOnly(false);
                        setActiveView('checkouts');
                    }}
                    aria-pressed={activeView === 'checkouts' && !myCheckoutsOnly}
                    className={`px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                        activeView === 'checkouts' && !myCheckoutsOnly
                            ? 'bg-[var(--c3-teal-tint)] shadow-[inset_0_-2px_0_var(--c3-teal)]'
                            : 'hover:bg-[var(--c3-surface-muted)]/50'
                    }`}
                >
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--c3-muted)] flex items-center justify-between gap-1">
                        <span>Active Checkouts</span>
                        <Icon className="fas fa-arrow-right text-[var(--c3-teal)] text-xs" />
                    </div>
                    <div className="text-lg font-bold text-[var(--c3-ink)] font-mono tabular-nums mt-0.5 flex items-center gap-2 flex-wrap">
                        <span>{kpiMetrics.activeCheckoutCount}</span>
                        {kpiMetrics.overdueCount > 0 && (
                            <span className="font-sans text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-red-600 text-white">
                                {kpiMetrics.overdueCount} Overdue
                            </span>
                        )}
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => {
                        setMyCheckoutsOnly(true);
                        setActiveView('checkouts');
                    }}
                    aria-pressed={activeView === 'checkouts' && myCheckoutsOnly}
                    className={`px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                        activeView === 'checkouts' && myCheckoutsOnly
                            ? 'bg-[var(--c3-teal-tint)] shadow-[inset_0_-2px_0_var(--c3-teal)]'
                            : 'hover:bg-[var(--c3-surface-muted)]/50'
                    }`}
                >
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--c3-muted)] flex items-center justify-between gap-1">
                        <span>My Checked-Out Items</span>
                        <Icon className="fas fa-user-check text-[var(--c3-teal)] text-xs" />
                    </div>
                    <div className="text-lg font-bold text-[var(--c3-ink)] font-mono tabular-nums mt-0.5">
                        {kpiMetrics.myCheckoutCount}
                    </div>
                </button>

                {kpiMetrics.showRequestsKpi && (
                    <button
                        type="button"
                        onClick={() => setActiveView('requests')}
                        aria-pressed={activeView === 'requests'}
                        className={`px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                            activeView === 'requests'
                                ? 'bg-purple-50/70 dark:bg-purple-950/30 shadow-[inset_0_-2px_0_#a855f7]'
                                : 'hover:bg-[var(--c3-surface-muted)]/50'
                        }`}
                    >
                        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--c3-muted)] flex items-center justify-between gap-1">
                            <span>Pending Requests</span>
                            <Icon className="fas fa-bell text-purple-500 text-xs" />
                        </div>
                        <div className="text-lg font-bold text-[var(--c3-ink)] font-mono tabular-nums mt-0.5">
                            {kpiMetrics.pendingRequestCount}
                        </div>
                    </button>
                )}
            </div>

            {/* Concept 3 Underline View Switcher */}
            <div className="flex flex-wrap items-center gap-5 border-b border-[var(--c3-border)] px-1">
                <button
                    type="button"
                    onClick={() => setActiveView('catalog')}
                    aria-pressed={activeView === 'catalog'}
                    className={`py-2.5 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        activeView === 'catalog'
                            ? 'text-[var(--c3-teal)] shadow-[inset_0_-2px_0_var(--c3-teal)]'
                            : 'text-[var(--c3-secondary)] hover:text-[var(--c3-ink)]'
                    }`}
                >
                    <Icon className="fas fa-boxes text-xs" />
                    <span>Catalog</span>
                </button>

                <button
                    type="button"
                    onClick={() => {
                        setMyCheckoutsOnly(false);
                        setActiveView('checkouts');
                    }}
                    aria-pressed={activeView === 'checkouts'}
                    className={`py-2.5 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        activeView === 'checkouts'
                            ? 'text-[var(--c3-teal)] shadow-[inset_0_-2px_0_var(--c3-teal)]'
                            : 'text-[var(--c3-secondary)] hover:text-[var(--c3-ink)]'
                    }`}
                >
                    <Icon className="fas fa-user text-xs" />
                    <span>Active Checkouts</span>
                    <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono ${activeView === 'checkouts' ? 'bg-[var(--c3-teal-soft)] text-[var(--c3-teal)]' : 'bg-[var(--c3-surface-muted)] text-[var(--c3-secondary)]'}`}>
                        {allCheckouts.length}
                    </span>
                </button>

                <button
                    type="button"
                    onClick={() => setActiveView('ledger')}
                    aria-pressed={activeView === 'ledger'}
                    className={`py-2.5 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        activeView === 'ledger'
                            ? 'text-[var(--c3-teal)] shadow-[inset_0_-2px_0_var(--c3-teal)]'
                            : 'text-[var(--c3-secondary)] hover:text-[var(--c3-ink)]'
                    }`}
                >
                    <Icon className="fas fa-history text-xs" />
                    <span>Activity Ledger</span>
                </button>

                <button
                    type="button"
                    onClick={() => setActiveView('requests')}
                    aria-pressed={activeView === 'requests'}
                    className={`py-2.5 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        activeView === 'requests'
                            ? 'text-[var(--c3-teal)] shadow-[inset_0_-2px_0_var(--c3-teal)]'
                            : 'text-[var(--c3-secondary)] hover:text-[var(--c3-ink)]'
                    }`}
                >
                    <Icon className="fas fa-clipboard-list text-xs" />
                    <span>Requests</span>
                    {kpiMetrics.pendingRequestCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[11px] font-mono bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                            {kpiMetrics.pendingRequestCount}
                        </span>
                    )}
                </button>
            </div>

            {/* VIEW: CATALOG */}
            {activeView === 'catalog' && (
                <div className="space-y-4">
                    {/* Search, Filters & Sort Bar */}
                    <div className="card p-3 sm:p-4 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                            <div className="relative sm:col-span-2 lg:col-span-2">
                                <Icon className="fas fa-search text-gray-400 text-sm absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                    type="search"
                                    aria-label="Search inventory"
                                    placeholder="Search name, CAS, lot #, box code, part #, supplier, specs..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="input-field pl-9"
                                />
                            </div>

                            <select
                                aria-label="Filter by subcategory"
                                value={subcategoryFilter}
                                onChange={(e) => setSubcategoryFilter(e.target.value)}
                                className="select-input"
                            >
                                <option value="all">All Subcategories</option>
                                {subcategoryOptions.map((sub) => (
                                    <option key={sub} value={sub}>
                                        {sub}
                                    </option>
                                ))}
                            </select>

                            <select
                                aria-label="Filter by storage condition"
                                value={storageFilter}
                                onChange={(e) => setStorageFilter(e.target.value)}
                                className="select-input"
                            >
                                <option value="all">All Storage</option>
                                {Object.values(STORAGE_CONDITIONS).map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.label}
                                    </option>
                                ))}
                            </select>

                            <select
                                aria-label="Filter by hazard"
                                value={hazardFilter}
                                onChange={(e) => setHazardFilter(e.target.value)}
                                className="select-input"
                            >
                                <option value="all">All Hazards</option>
                                <option value="none">No Hazards</option>
                                {Object.values(GHS_HAZARDS).map((h) => (
                                    <option key={h.id} value={h.id}>
                                        {h.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                                <span>
                                    Showing <strong>{filteredItems.length}</strong> of {items.length} item(s)
                                </span>
                                {kpiFilter !== 'all' && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300 font-semibold">
                                        Alert filter: {kpiFilter.replace('_', ' ')}
                                        <button
                                            type="button"
                                            onClick={() => setKpiFilter('all')}
                                            aria-label="Clear alert filter"
                                            className="hover:text-teal-950 dark:hover:text-white"
                                        >
                                            <Icon className="fas fa-times text-[10px]" />
                                        </button>
                                    </span>
                                )}
                                {hasActiveCatalogFilters && (
                                    <button
                                        type="button"
                                        onClick={clearCatalogFilters}
                                        className="text-teal-700 dark:text-teal-400 hover:underline font-medium"
                                    >
                                        Clear all filters
                                    </button>
                                )}
                            </div>

                            <div className="flex items-center gap-2">
                                <label htmlFor="inventory-sort" className="text-xs font-medium text-gray-500 dark:text-gray-400">
                                    Sort:
                                </label>
                                <select
                                    id="inventory-sort"
                                    aria-label="Sort inventory"
                                    value={sortBy}
                                    onChange={(e) => setSortBy(e.target.value)}
                                    className="select-input"
                                >
                                    <option value="name">Name (A–Z)</option>
                                    <option value="stock">Stock Level (Lowest First)</option>
                                    <option value="expiry">Nearest Expiry</option>
                                    <option value="checkouts">Active Checkouts</option>
                                </select>
                            </div>
                        </div>
                    </div>

                    {filteredItems.length === 0 ? (
                        <div className="card p-8 text-center text-sm text-gray-500 dark:text-gray-400 space-y-2">
                            <Icon className="fas fa-box text-3xl text-gray-300 dark:text-gray-600 mx-auto" />
                            <p>No inventory items match the current search or filters.</p>
                            {hasActiveCatalogFilters && (
                                <button
                                    type="button"
                                    onClick={clearCatalogFilters}
                                    className="btn btn-sm btn-outline-primary"
                                >
                                    Reset Filters
                                </button>
                            )}
                        </div>
                    ) : (
                        <>
                            {/* Desktop Table */}
                            <div className="hidden md:block card overflow-hidden" role="region" aria-label="Inventory catalog table">
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left border-collapse text-sm">
                                        <thead>
                                            <tr className="bg-[var(--c3-surface-muted)]/70 border-b border-[var(--c3-border)] text-[11px] uppercase tracking-wider text-[var(--c3-muted)]">
                                                <th className="py-3 px-4 font-semibold">Item & Specifications</th>
                                                <th className="py-3 px-4 font-semibold">Storage & Custody</th>
                                                <th className="py-3 px-4 font-semibold">Stock & Expiry</th>
                                                <th className="py-3 px-4 font-semibold">Responsible</th>
                                                <th className="py-3 px-4 font-semibold text-right">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[var(--c3-border)]">
                                            {filteredItems.map((item) => {
                                                const summary = summariesById.get(item.id) || computeItemStockSummary(item, item.lots);
                                                const isExpanded = expandedItemIds.has(item.id);
                                                const responsible = isItemResponsible(item);
                                                const catMeta = INVENTORY_MAJOR_CATEGORIES[item.major_category];
                                                const hasCheckoutableLot = (item.lots || []).some(
                                                    (l) =>
                                                        l.status !== 'checked_out' &&
                                                        l.status !== 'depleted' &&
                                                        l.status !== 'disposed' &&
                                                        Number(l.quantity_remaining) > 0
                                                );
                                                const returnableCheckoutLot = (item.lots || []).find(
                                                    (l) =>
                                                        l.status === 'checked_out' &&
                                                        (l.checked_out_by === user?.id || responsible)
                                                );

                                                return (
                                                    <React.Fragment key={item.id}>
                                                        <tr className="hover:bg-[var(--c3-teal-tint)]/70 align-top transition-colors">
                                                            <td className="py-3.5 px-4 max-w-md">
                                                                <div className="flex items-start gap-2.5">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => toggleExpandItem(item.id)}
                                                                        aria-expanded={isExpanded}
                                                                        aria-label={`Toggle lots for ${item.name}`}
                                                                        className="mt-0.5 p-1 rounded hover:bg-gray-200 dark:hover:bg-[#161F33] text-gray-500 dark:text-gray-400 shrink-0"
                                                                    >
                                                                        <Icon className={`fas ${isExpanded ? 'fa-chevron-up' : 'fa-chevron-down'} text-xs`} />
                                                                    </button>
                                                                    <div className="min-w-0 flex-1">
                                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => toggleExpandItem(item.id)}
                                                                                className="font-bold text-gray-900 dark:text-gray-100 text-left hover:text-teal-700 dark:hover:text-teal-300"
                                                                            >
                                                                                {item.name}
                                                                            </button>
                                                                            {item.requires_approval && (
                                                                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300">
                                                                                    Approval Required
                                                                                </span>
                                                                            )}
                                                                        </div>

                                                                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-gray-500 dark:text-gray-400 mt-1">
                                                                            {activeCategory === 'all' && catMeta && (
                                                                                <span className="font-medium text-teal-700 dark:text-teal-300">
                                                                                    {catMeta.label}
                                                                                </span>
                                                                            )}
                                                                            <span>{item.subcategory}</span>
                                                                            {item.cas_number && (
                                                                                <span className="font-mono text-[11px] bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 rounded text-gray-700 dark:text-gray-300">
                                                                                    CAS {item.cas_number}
                                                                                </span>
                                                                            )}
                                                                            {item.supplier && <span>· {item.supplier}</span>}
                                                                            <span className="text-[11px]">
                                                                                · {(item.lots || []).length} lot{(item.lots || []).length === 1 ? '' : 's'}
                                                                            </span>
                                                                        </div>

                                                                        {item.major_category === 'wafer_inventory' && (
                                                                            <WaferSpecChips item={item} />
                                                                        )}
                                                                        <ItemNotesSummary item={item} />
                                                                        <HazardPills hazards={item.ghs_hazards} />
                                                                        <ExternalLinks item={item} />
                                                                    </div>
                                                                </div>
                                                            </td>

                                                            <td className="py-3.5 px-4">
                                                                <StorageBadge condition={item.storage_condition} />
                                                                <StorageLocationsList lots={item.lots} />
                                                                <CustodyChips checkouts={summary.activeCheckouts} profileMap={profileMap} />
                                                            </td>

                                                            <td className="py-3.5 px-4 space-y-1.5">
                                                                <div className="font-bold text-gray-900 dark:text-gray-100">
                                                                    {formatQty(summary.totalActive, item.unit)}
                                                                    {summary.totalReserve > 0 && (
                                                                        <span className="block text-xs font-normal text-gray-500 dark:text-gray-400">
                                                                            + {formatQty(summary.totalReserve, item.unit)} reserve
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <div>
                                                                    <StockStatusBadge status={summary.stockStatus} />
                                                                </div>
                                                                <div>
                                                                    <NearestExpiryBadge summary={summary} />
                                                                </div>
                                                            </td>

                                                            <td className="py-3.5 px-4">
                                                                <InventoryResponsibleBadge
                                                                    primary={item.primary_responsible}
                                                                    secondary={item.secondary_responsible}
                                                                />
                                                            </td>

                                                            <td className="py-3.5 px-4 text-right">
                                                                <div className="flex flex-wrap justify-end gap-1.5">
                                                                    <button
                                                                        type="button"
                                                                        disabled={summary.totalCombined <= 0 || (item.lots || []).length === 0}
                                                                        onClick={() => handleOpenActionModal('withdraw', item)}
                                                                        className="btn btn-sm btn-primary inline-flex items-center gap-1 text-xs"
                                                                    >
                                                                        <Icon className="fas fa-package-minus text-xs" /> Withdraw
                                                                    </button>

                                                                    {item.is_returnable !== false && (
                                                                        <button
                                                                            type="button"
                                                                            disabled={!hasCheckoutableLot}
                                                                            onClick={() => handleOpenActionModal('checkout', item)}
                                                                            className="btn btn-sm btn-outline-primary inline-flex items-center gap-1 text-xs"
                                                                        >
                                                                            <Icon className="fas fa-arrow-right text-xs" /> Check Out
                                                                        </button>
                                                                    )}

                                                                    {returnableCheckoutLot && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleOpenActionModal('return', item, returnableCheckoutLot)}
                                                                            className="btn btn-sm bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1 text-xs"
                                                                        >
                                                                            <Icon className="fas fa-undo text-xs" /> Return
                                                                        </button>
                                                                    )}

                                                                    {responsible && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setLotModal({ isOpen: true, item, lot: null })}
                                                                            className="btn btn-sm btn-secondary inline-flex items-center gap-1 text-xs"
                                                                        >
                                                                            <Icon className="fas fa-plus text-xs" /> Add Lot
                                                                        </button>
                                                                    )}

                                                                    {isInventoryAdmin && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setItemModal({ isOpen: true, item })}
                                                                            className="btn btn-sm btn-ghost border border-gray-200 dark:border-white/10 inline-flex items-center gap-1 text-xs"
                                                                        >
                                                                            <Icon className="fas fa-edit text-xs" /> Edit Item
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </td>
                                                        </tr>

                                                        {isExpanded && (
                                                            <tr className="bg-gray-50/80 dark:bg-[#0B1120]/40">
                                                                <td colSpan={5} className="p-4">
                                                                    <ExpandedLotsPanel
                                                                        item={item}
                                                                        user={user}
                                                                        isResponsible={responsible}
                                                                        profileMap={profileMap}
                                                                        onAction={handleOpenActionModal}
                                                                        onEditLot={(targetItem, targetLot) =>
                                                                            setLotModal({ isOpen: true, item: targetItem, lot: targetLot })
                                                                        }
                                                                        onAddLot={(targetItem) =>
                                                                            setLotModal({ isOpen: true, item: targetItem, lot: null })
                                                                        }
                                                                    />
                                                                </td>
                                                            </tr>
                                                        )}
                                                    </React.Fragment>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            {/* Mobile Cards */}
                            <div className="md:hidden space-y-3" role="region" aria-label="Inventory catalog cards">
                                {filteredItems.map((item) => {
                                    const summary = summariesById.get(item.id) || computeItemStockSummary(item, item.lots);
                                    const isExpanded = expandedItemIds.has(item.id);
                                    const responsible = isItemResponsible(item);
                                    const catMeta = INVENTORY_MAJOR_CATEGORIES[item.major_category];
                                    const hasCheckoutableLot = (item.lots || []).some(
                                        (l) =>
                                            l.status !== 'checked_out' &&
                                            l.status !== 'depleted' &&
                                            l.status !== 'disposed' &&
                                            Number(l.quantity_remaining) > 0
                                    );
                                    const returnableCheckoutLot = (item.lots || []).find(
                                        (l) =>
                                            l.status === 'checked_out' &&
                                            (l.checked_out_by === user?.id || responsible)
                                    );

                                    return (
                                        <div key={item.id} className="card p-4 space-y-3">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <h3 className="font-bold text-base text-gray-900 dark:text-gray-100 break-words">
                                                            {item.name}
                                                        </h3>
                                                        {item.requires_approval && (
                                                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300">
                                                                Approval Required
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500 dark:text-gray-400 mt-1">
                                                        {catMeta && (
                                                            <span className="font-medium text-teal-700 dark:text-teal-300">
                                                                {catMeta.shortLabel}
                                                            </span>
                                                        )}
                                                        <span>{item.subcategory}</span>
                                                        {item.cas_number && (
                                                            <span className="font-mono text-[11px] bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 rounded">
                                                                CAS {item.cas_number}
                                                            </span>
                                                        )}
                                                        {item.supplier && <span>· {item.supplier}</span>}
                                                    </div>
                                                </div>

                                                <button
                                                    type="button"
                                                    onClick={() => toggleExpandItem(item.id)}
                                                    aria-expanded={isExpanded}
                                                    aria-label={`Toggle lots for ${item.name}`}
                                                    className="btn-icon shrink-0"
                                                >
                                                    <Icon className={`fas ${isExpanded ? 'fa-chevron-up' : 'fa-chevron-down'}`} />
                                                </button>
                                            </div>

                                            {item.major_category === 'wafer_inventory' && (
                                                <WaferSpecChips item={item} />
                                            )}
                                            <ItemNotesSummary item={item} />
                                            <HazardPills hazards={item.ghs_hazards} />
                                            <ExternalLinks item={item} />

                                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t dark:border-white/10">
                                                <div className="space-y-1">
                                                    <div className="font-bold text-sm text-gray-900 dark:text-gray-100">
                                                        {formatQty(summary.totalActive, item.unit)}
                                                        {summary.totalReserve > 0 && (
                                                            <span className="text-xs font-normal text-gray-500 dark:text-gray-400 ml-1">
                                                                (+{formatQty(summary.totalReserve, item.unit)} res.)
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <StockStatusBadge status={summary.stockStatus} />
                                                        <NearestExpiryBadge summary={summary} />
                                                    </div>
                                                </div>
                                                <div className="flex flex-col items-end gap-1">
                                                    <StorageBadge condition={item.storage_condition} />
                                                    <StorageLocationsList lots={item.lots} />
                                                </div>
                                            </div>

                                            <CustodyChips checkouts={summary.activeCheckouts} profileMap={profileMap} />

                                            <div className="pt-1 border-t dark:border-white/10">
                                                <InventoryResponsibleBadge
                                                    primary={item.primary_responsible}
                                                    secondary={item.secondary_responsible}
                                                />
                                            </div>

                                            <div className="flex flex-wrap gap-2 pt-1">
                                                <button
                                                    type="button"
                                                    disabled={summary.totalCombined <= 0 || (item.lots || []).length === 0}
                                                    onClick={() => handleOpenActionModal('withdraw', item)}
                                                    className="btn btn-sm btn-primary flex-1 min-w-[110px] inline-flex items-center justify-center gap-1.5"
                                                >
                                                    <Icon className="fas fa-package-minus text-xs" /> Withdraw
                                                </button>

                                                {item.is_returnable !== false && (
                                                    <button
                                                        type="button"
                                                        disabled={!hasCheckoutableLot}
                                                        onClick={() => handleOpenActionModal('checkout', item)}
                                                        className="btn btn-sm btn-outline-primary flex-1 min-w-[110px] inline-flex items-center justify-center gap-1.5"
                                                    >
                                                        <Icon className="fas fa-arrow-right text-xs" /> Check Out
                                                    </button>
                                                )}

                                                {returnableCheckoutLot && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleOpenActionModal('return', item, returnableCheckoutLot)}
                                                        className="btn btn-sm bg-emerald-600 hover:bg-emerald-700 text-white flex-1 min-w-[110px] inline-flex items-center justify-center gap-1.5"
                                                    >
                                                        <Icon className="fas fa-undo text-xs" /> Return
                                                    </button>
                                                )}

                                                <button
                                                    type="button"
                                                    onClick={() => toggleExpandItem(item.id)}
                                                    className="btn btn-sm btn-secondary w-full inline-flex items-center justify-center gap-1.5"
                                                >
                                                    <Icon className={`fas ${isExpanded ? 'fa-chevron-up' : 'fa-chevron-down'} text-xs`} />
                                                    <span>
                                                        {isExpanded ? 'Hide Lots' : `Show Lots (${(item.lots || []).length})`}
                                                    </span>
                                                </button>

                                                {responsible && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setLotModal({ isOpen: true, item, lot: null })}
                                                        className="btn btn-sm btn-secondary flex-1 inline-flex items-center justify-center gap-1.5"
                                                    >
                                                        <Icon className="fas fa-plus text-xs" /> Add Lot
                                                    </button>
                                                )}

                                                {isInventoryAdmin && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setItemModal({ isOpen: true, item })}
                                                        className="btn btn-sm btn-ghost border border-gray-200 dark:border-white/10 flex-1 inline-flex items-center justify-center gap-1.5"
                                                    >
                                                        <Icon className="fas fa-edit text-xs" /> Edit Item
                                                    </button>
                                                )}
                                            </div>

                                            {isExpanded && (
                                                <div className="pt-2 border-t dark:border-white/10">
                                                    <ExpandedLotsPanel
                                                        item={item}
                                                        user={user}
                                                        isResponsible={responsible}
                                                        profileMap={profileMap}
                                                        onAction={handleOpenActionModal}
                                                        onEditLot={(targetItem, targetLot) =>
                                                            setLotModal({ isOpen: true, item: targetItem, lot: targetLot })
                                                        }
                                                        onAddLot={(targetItem) =>
                                                            setLotModal({ isOpen: true, item: targetItem, lot: null })
                                                        }
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    )}
                </div>
            )}

            {/* VIEW: ACTIVE CHECKOUTS */}
            {activeView === 'checkouts' && (
                <ActiveCheckoutsView
                    checkouts={allCheckouts}
                    user={user}
                    isInventoryAdmin={isInventoryAdmin}
                    profileMap={profileMap}
                    myOnly={myCheckoutsOnly}
                    onToggleMyOnly={() => setMyCheckoutsOnly((prev) => !prev)}
                    onReturnLot={(item, lot) => handleOpenActionModal('return', item, lot)}
                />
            )}

            {/* VIEW: ACTIVITY LEDGER */}
            {activeView === 'ledger' && (
                <ActivityLedgerView
                    transactions={transactions}
                    profileMap={profileMap}
                    onExportCsv={handleExportLedgerCsv}
                />
            )}

            {/* VIEW: REQUESTS */}
            {activeView === 'requests' && (
                <RequestsView
                    requests={requests}
                    itemsById={itemsById}
                    user={user}
                    isAdmin={isAdmin}
                    profileMap={profileMap}
                    busyRequestId={busyRequestId}
                    onReview={handleReviewRequest}
                    onCancel={handleCancelRequest}
                />
            )}

            {/* Modals */}
            <InventoryActionModal
                isOpen={actionModal.isOpen}
                mode={actionModal.mode}
                item={actionModal.item}
                initialLot={actionModal.initialLot}
                profile={profile}
                onClose={() =>
                    setActionModal({ isOpen: false, mode: 'withdraw', item: null, initialLot: null })
                }
                onSuccess={() => loadInventoryData(true)}
            />

            <InventoryItemModal
                isOpen={itemModal.isOpen}
                item={itemModal.item}
                defaultMajorCategory={itemModal.item?.major_category || defaultModalCategory}
                profiles={profiles}
                onClose={() => setItemModal({ isOpen: false, item: null })}
                onSuccess={() => loadInventoryData(true)}
            />

            <InventoryLotModal
                isOpen={lotModal.isOpen}
                item={lotModal.item}
                lot={lotModal.lot}
                onClose={() => setLotModal({ isOpen: false, item: null, lot: null })}
                onSuccess={() => loadInventoryData(true)}
            />

            <InventoryCsvModal
                isOpen={csvModalOpen}
                existingItems={items}
                defaultMajorCategory={defaultModalCategory}
                onClose={() => setCsvModalOpen(false)}
                onSuccess={() => loadInventoryData(true)}
            />
        </div>
    );
};

export default InventoryManagement;
