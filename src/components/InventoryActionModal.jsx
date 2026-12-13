import React, { useMemo, useState } from 'react';
import Icon from './Icon';
import { useToast } from '../context/useToast';
import { useDialogFocus } from '../hooks/useDialogFocus';
import {
    LOT_STATUSES,
    formatQty,
    pickFefoLot
} from '../utils/inventoryConstants';
import {
    withdrawLot,
    checkoutLot,
    returnLot,
    restockLot,
    submitInventoryRequest
} from '../services/inventory';

const MODE_META = {
    withdraw: {
        title: 'Withdraw Stock',
        icon: 'fa-package-minus',
        accentClass: 'text-teal-700 dark:text-teal-400',
        submitLabel: 'Confirm Withdrawal'
    },
    checkout: {
        title: 'Check Out Item',
        icon: 'fa-user-check',
        accentClass: 'text-amber-600 dark:text-amber-400',
        submitLabel: 'Confirm Checkout'
    },
    return: {
        title: 'Return Checked-Out Lot',
        icon: 'fa-undo',
        accentClass: 'text-emerald-600 dark:text-emerald-400',
        submitLabel: 'Confirm Return'
    },
    restock: {
        title: 'Restock / Adjust Inventory',
        icon: 'fa-package-plus',
        accentClass: 'text-indigo-600 dark:text-indigo-400',
        submitLabel: 'Apply Adjustment'
    }
};

function getPresetQuantities(unit) {
    const u = String(unit || '').trim();
    if (['wafers', 'pcs', 'pairs', 'boxes', 'packs'].includes(u)) {
        return [1, 2, 5, 10];
    }
    if (['mL', 'L'].includes(u)) {
        return [10, 50, 100, 250];
    }
    if (['g', 'mg'].includes(u)) {
        return [0.5, 1, 5, 10];
    }
    return [1, 2, 5, 10];
}

function getEligibleLots(lots, mode) {
    const safeLots = Array.isArray(lots) ? lots.filter(Boolean) : [];
    if (mode === 'withdraw') {
        return safeLots.filter(
            (l) =>
                l.status !== 'depleted' &&
                l.status !== 'disposed' &&
                ((Number(l.quantity_remaining) || 0) > 0 || (Number(l.reserve_quantity) || 0) > 0)
        );
    }
    if (mode === 'checkout') {
        return safeLots.filter(
            (l) =>
                l.status !== 'depleted' &&
                l.status !== 'disposed' &&
                l.status !== 'checked_out' &&
                ((Number(l.quantity_remaining) || 0) > 0 || (Number(l.reserve_quantity) || 0) > 0)
        );
    }
    if (mode === 'return') {
        return safeLots.filter((l) => l.status === 'checked_out');
    }
    if (mode === 'restock') {
        return safeLots.filter((l) => l.status !== 'disposed');
    }
    return safeLots;
}

function formatPersonName(person) {
    if (!person) return 'Unknown user';
    const full = `${person.first_name || ''} ${person.last_name || ''}`.trim();
    return full || person.email || 'Unknown user';
}

function formatLotOptionLabel(lot, unit) {
    const idLabel = lot.lot_number
        ? `Lot ${lot.lot_number}`
        : lot.box_code
            ? `Box ${lot.box_code}`
            : `Lot #${lot.id}`;
    const boxSuffix = lot.lot_number && lot.box_code ? ` (Box ${lot.box_code})` : '';
    const statusLabel = LOT_STATUSES[lot.status]?.label || lot.status;
    const activeStr = formatQty(lot.quantity_remaining, unit);
    const reserveQty = Number(lot.reserve_quantity) || 0;
    const reserveStr = reserveQty > 0 ? `, ${formatQty(reserveQty, unit)} reserve` : '';
    return `${idLabel}${boxSuffix} — ${activeStr} active${reserveStr} [${statusLabel}]`;
}

const InventoryActionModalContent = ({
    mode = 'withdraw',
    item,
    initialLot,
    profile,
    onClose,
    onSuccess
}) => {
    const { showToast } = useToast();
    const dialogRef = useDialogFocus(true, onClose);
    const meta = MODE_META[mode] || MODE_META.withdraw;

    const isManager =
        profile?.access_level === 'admin' ||
        item.primary_responsible_id === profile?.id ||
        item.secondary_responsible_id === profile?.id;

    const needsApproval =
        Boolean(item.requires_approval) &&
        !isManager &&
        (mode === 'withdraw' || mode === 'checkout');

    const eligibleLots = useMemo(() => getEligibleLots(item.lots, mode), [item.lots, mode]);

    const defaultLot = useMemo(() => {
        if (initialLot && eligibleLots.some((l) => l.id === initialLot.id)) {
            return initialLot;
        }
        if (mode === 'withdraw' || mode === 'checkout') {
            const fefo = pickFefoLot(eligibleLots, 0);
            if (fefo) return fefo;
        }
        return eligibleLots[0] || null;
    }, [eligibleLots, initialLot, mode]);

    const [selectedLotId, setSelectedLotId] = useState(() => (defaultLot ? String(defaultLot.id) : ''));

    const selectedLot = useMemo(
        () => eligibleLots.find((l) => String(l.id) === String(selectedLotId)) || null,
        [eligibleLots, selectedLotId]
    );

    const projectOptions = useMemo(() => {
        const list = ['General', ...(Array.isArray(profile?.projects) ? profile.projects : [])]
            .map((p) => String(p || '').trim())
            .filter(Boolean);
        return Array.from(new Set(list));
    }, [profile?.projects]);

    const [projectSelect, setProjectSelect] = useState('General');
    const [customProject, setCustomProject] = useState('');

    // Withdraw state
    const presets = useMemo(() => getPresetQuantities(item.unit), [item.unit]);
    const [quantity, setQuantity] = useState(() => String(presets[0] ?? 1));
    const [fromReserve, setFromReserve] = useState(() => {
        if (!defaultLot) return false;
        return (Number(defaultLot.quantity_remaining) || 0) <= 0 && (Number(defaultLot.reserve_quantity) || 0) > 0;
    });

    // Checkout state
    const [expectedReturnDate, setExpectedReturnDate] = useState('');

    // Return state
    const [quantityRemaining, setQuantityRemaining] = useState(() =>
        defaultLot ? String(defaultLot.quantity_remaining ?? 0) : '0'
    );
    const [markDepleted, setMarkDepleted] = useState(false);

    // Restock state
    const [quantityDelta, setQuantityDelta] = useState('');
    const [reserveDelta, setReserveDelta] = useState('');

    // Shared state
    const [notes, setNotes] = useState('');
    const [errorMsg, setErrorMsg] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleLotChange = (nextId) => {
        setSelectedLotId(nextId);
        setErrorMsg('');
        const nextLot = eligibleLots.find((l) => String(l.id) === String(nextId));
        if (!nextLot) return;
        if (mode === 'return') {
            setQuantityRemaining(String(nextLot.quantity_remaining ?? 0));
            setMarkDepleted(false);
        }
        if (mode === 'withdraw') {
            const hasReserve = (Number(nextLot.reserve_quantity) || 0) > 0;
            const hasActive = (Number(nextLot.quantity_remaining) || 0) > 0;
            if (!hasReserve) {
                setFromReserve(false);
            } else if (!hasActive) {
                setFromReserve(true);
            }
        }
    };

    const resolvedProject =
        projectSelect === '__custom__' ? customProject.trim() || 'General' : projectSelect;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErrorMsg('');

        if (!selectedLot) {
            setErrorMsg('No eligible lot is selected for this action.');
            return;
        }

        if ((mode === 'withdraw' || mode === 'checkout') && projectSelect === '__custom__' && !customProject.trim()) {
            setErrorMsg('Please enter a custom project name.');
            return;
        }

        setIsSubmitting(true);
        try {
            let result;

            if (mode === 'withdraw') {
                const qty = Number(quantity);
                if (!Number.isFinite(qty) || qty <= 0) {
                    setErrorMsg('Please enter a valid withdrawal quantity greater than 0.');
                    setIsSubmitting(false);
                    return;
                }

                if (needsApproval) {
                    result = await submitInventoryRequest({
                        itemId: item.id,
                        lotId: selectedLot.id,
                        requestType: 'withdraw',
                        quantity: qty,
                        project: resolvedProject,
                        notes
                    });
                    showToast(`Withdrawal request submitted for "${item.name}".`, 'success');
                } else {
                    const available = fromReserve
                        ? Number(selectedLot.reserve_quantity) || 0
                        : Number(selectedLot.quantity_remaining) || 0;
                    if (qty > available) {
                        setErrorMsg(
                            `Requested ${formatQty(qty, item.unit)} exceeds available ${fromReserve ? 'reserve' : 'active'} stock (${formatQty(available, item.unit)}).`
                        );
                        setIsSubmitting(false);
                        return;
                    }
                    result = await withdrawLot({
                        lotId: selectedLot.id,
                        quantity: qty,
                        project: resolvedProject,
                        notes,
                        fromReserve
                    });
                    showToast(
                        `Withdrew ${formatQty(qty, item.unit)} of "${item.name}".`,
                        'success'
                    );
                }
            } else if (mode === 'checkout') {
                if (needsApproval) {
                    result = await submitInventoryRequest({
                        itemId: item.id,
                        lotId: selectedLot.id,
                        requestType: 'checkout',
                        quantity: 1,
                        project: resolvedProject,
                        expectedReturnDate: expectedReturnDate || null,
                        notes
                    });
                    showToast(`Checkout request submitted for "${item.name}".`, 'success');
                } else {
                    result = await checkoutLot({
                        lotId: selectedLot.id,
                        project: resolvedProject,
                        expectedReturnDate: expectedReturnDate || null,
                        notes
                    });
                    showToast(`Checked out "${item.name}".`, 'success');
                }
            } else if (mode === 'return') {
                let parsedRemaining = null;
                if (!markDepleted) {
                    const rem = Number(quantityRemaining);
                    if (quantityRemaining === '' || !Number.isFinite(rem) || rem < 0) {
                        setErrorMsg('Please enter a valid non-negative remaining quantity.');
                        setIsSubmitting(false);
                        return;
                    }
                    parsedRemaining = rem;
                }
                result = await returnLot({
                    lotId: selectedLot.id,
                    quantityRemaining: parsedRemaining,
                    markDepleted,
                    notes
                });
                showToast(`Returned "${item.name}" to inventory.`, 'success');
            } else if (mode === 'restock') {
                const qDelta = quantityDelta === '' ? 0 : Number(quantityDelta);
                const rDelta = reserveDelta === '' ? 0 : Number(reserveDelta);

                if (!Number.isFinite(qDelta) || !Number.isFinite(rDelta)) {
                    setErrorMsg('Please enter valid numeric adjustments.');
                    setIsSubmitting(false);
                    return;
                }
                if (qDelta === 0 && rDelta === 0) {
                    setErrorMsg('Enter a non-zero adjustment for active or reserve stock.');
                    setIsSubmitting(false);
                    return;
                }
                const nextActive = (Number(selectedLot.quantity_remaining) || 0) + qDelta;
                const nextReserve = (Number(selectedLot.reserve_quantity) || 0) + rDelta;
                if (nextActive < 0 || nextReserve < 0) {
                    setErrorMsg('Adjustment cannot reduce active or reserve stock below 0.');
                    setIsSubmitting(false);
                    return;
                }

                result = await restockLot({
                    lotId: selectedLot.id,
                    quantityDelta: qDelta,
                    reserveDelta: rDelta,
                    notes
                });
                showToast(`Updated stock for "${item.name}".`, 'success');
            }

            onSuccess?.(result);
            onClose?.();
        } catch (err) {
            console.error(`Inventory ${mode} error:`, err);
            const message = err?.message || 'Operation failed.';
            setErrorMsg(message);
            showToast(message, 'error');
        } finally {
            setIsSubmitting(false);
        }
    };

    const submitButtonLabel = needsApproval
        ? mode === 'checkout'
            ? 'Submit Checkout Request'
            : 'Submit Withdrawal Request'
        : meta.submitLabel;

    return (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-3 sm:p-4 modal-backdrop">
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="inventory-action-modal-title"
                tabIndex={-1}
                className="bg-white dark:bg-[#111827] rounded-xl shadow-2xl max-w-lg w-full max-h-[92dvh] overflow-y-auto modal-scroll p-4 sm:p-6 space-y-4 transition-colors border dark:border-white/10"
            >
                {/* Header */}
                <div className="flex justify-between items-start gap-3 border-b dark:border-white/10 pb-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                        <Icon className={`fas ${meta.icon} ${meta.accentClass} text-xl mt-0.5 shrink-0`} />
                        <div className="min-w-0">
                            <h3 id="inventory-action-modal-title" className="text-lg font-bold text-gray-900 dark:text-gray-100">
                                {meta.title}
                            </h3>
                            <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                                {item.name} ({item.unit})
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close dialog"
                        className="btn-icon shrink-0"
                    >
                        <Icon className="fas fa-times text-lg" />
                    </button>
                </div>

                {/* Approval Notice Banner */}
                {needsApproval && (
                    <div className="bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 rounded-lg p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                        <Icon className="fas fa-exclamation-triangle text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                        <div>
                            <p className="font-semibold">Approval Required</p>
                            <p className="mt-0.5 text-amber-800 dark:text-amber-300">
                                This item requires authorization. Submitting will create a request for the item responsible or lab administrator to review.
                            </p>
                        </div>
                    </div>
                )}

                {/* Checkout Custody Info */}
                {mode === 'checkout' && (
                    <div className="bg-teal-50 dark:bg-teal-900/20 border border-teal-200 dark:border-teal-800 rounded-lg p-3 text-xs text-teal-900 dark:text-teal-200 flex items-start gap-2.5">
                        <Icon className="fas fa-info-circle text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" />
                        <span>
                            Checking out a lot tracks <strong>you</strong> as the current holder until it is returned to inventory.
                        </span>
                    </div>
                )}

                {/* Empty Lots Warning */}
                {eligibleLots.length === 0 ? (
                    <div className="space-y-4">
                        <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 text-sm text-red-800 dark:text-red-300 flex items-start gap-2.5">
                            <Icon className="fas fa-exclamation-circle text-red-600 dark:text-red-400 mt-0.5 shrink-0" />
                            <span>
                                No eligible lots are currently available for {mode}.
                            </span>
                        </div>
                        <div className="flex justify-end pt-2 border-t dark:border-white/10">
                            <button type="button" onClick={onClose} className="btn btn-secondary text-sm">
                                Close
                            </button>
                        </div>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="space-y-4">
                        {/* Lot Selector */}
                        <div>
                            <label htmlFor="action-lot-select" className="label">
                                Select Lot / Box <span className="text-red-500">*</span>
                            </label>
                            <select
                                id="action-lot-select"
                                value={selectedLotId}
                                onChange={(e) => handleLotChange(e.target.value)}
                                className="select-input w-full"
                            >
                                {eligibleLots.map((lot) => (
                                    <option key={lot.id} value={lot.id}>
                                        {formatLotOptionLabel(lot, item.unit)}
                                    </option>
                                ))}
                            </select>
                            {selectedLot?.storage_location && (
                                <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1 flex items-center gap-1">
                                    <Icon className="fas fa-map-marker-alt text-[10px]" />
                                    Location: {selectedLot.storage_location}
                                </p>
                            )}
                        </div>

                        {/* Return Mode: Current Custody Info */}
                        {mode === 'return' && selectedLot && (
                            <div className="card p-3 bg-gray-50 dark:bg-[#0B1120]/60 text-xs space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-gray-500 dark:text-gray-400">Current Holder</span>
                                    <span className="font-semibold text-gray-900 dark:text-gray-100">
                                        {formatPersonName(selectedLot.holder)}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-gray-500 dark:text-gray-400">Checked-Out Project</span>
                                    <span className="font-medium text-gray-800 dark:text-gray-200">
                                        {selectedLot.checked_out_project || 'General'}
                                    </span>
                                </div>
                                {selectedLot.checked_out_at && (
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-gray-500 dark:text-gray-400">Checked Out At</span>
                                        <span className="font-mono text-gray-700 dark:text-gray-300">
                                            {String(selectedLot.checked_out_at).slice(0, 10)}
                                        </span>
                                    </div>
                                )}
                                {selectedLot.expected_return_date && (
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-gray-500 dark:text-gray-400">Expected Return</span>
                                        <span className="font-mono text-gray-700 dark:text-gray-300">
                                            {String(selectedLot.expected_return_date).slice(0, 10)}
                                        </span>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Withdraw Mode Fields */}
                        {mode === 'withdraw' && (
                            <>
                                <div>
                                    <div className="flex items-center justify-between mb-1">
                                        <label htmlFor="action-qty" className="label mb-0">
                                            Quantity ({item.unit}) <span className="text-red-500">*</span>
                                        </label>
                                        {selectedLot && (
                                            <span className="text-[11px] text-gray-500 dark:text-gray-400">
                                                Available:{' '}
                                                <strong className="text-gray-700 dark:text-gray-200">
                                                    {formatQty(
                                                        fromReserve
                                                            ? selectedLot.reserve_quantity
                                                            : selectedLot.quantity_remaining,
                                                        item.unit
                                                    )}
                                                </strong>
                                            </span>
                                        )}
                                    </div>
                                    <input
                                        id="action-qty"
                                        type="number"
                                        step="any"
                                        min="0"
                                        required
                                        value={quantity}
                                        onChange={(e) => {
                                            setQuantity(e.target.value);
                                            setErrorMsg('');
                                        }}
                                        className="input-field"
                                        placeholder={`Amount in ${item.unit}`}
                                    />
                                    <div className="flex flex-wrap gap-1.5 mt-2">
                                        {presets.map((val) => (
                                            <button
                                                key={val}
                                                type="button"
                                                onClick={() => {
                                                    setQuantity(String(val));
                                                    setErrorMsg('');
                                                }}
                                                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                                                    Number(quantity) === val
                                                        ? 'bg-[#0F766E] dark:bg-teal-600 text-white border-teal-700'
                                                        : 'bg-gray-50 dark:bg-gray-700/60 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-600 hover:bg-teal-50 dark:hover:bg-teal-900/30'
                                                }`}
                                            >
                                                {val} {item.unit}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {(Number(selectedLot?.reserve_quantity) || 0) > 0 && (
                                    <label className="flex items-center gap-2.5 min-h-[40px] cursor-pointer select-none">
                                        <input
                                            type="checkbox"
                                            checked={fromReserve}
                                            onChange={(e) => {
                                                setFromReserve(e.target.checked);
                                                setErrorMsg('');
                                            }}
                                            className="w-4 h-4 rounded text-teal-700 focus:ring-teal-500 dark:bg-gray-700 dark:border-gray-600"
                                        />
                                        <span className="text-sm text-gray-700 dark:text-gray-300">
                                            Withdraw from sealed reserve stock ({formatQty(selectedLot.reserve_quantity, item.unit)} available)
                                        </span>
                                    </label>
                                )}
                            </>
                        )}

                        {/* Project Selector (Withdraw & Checkout) */}
                        {(mode === 'withdraw' || mode === 'checkout') && (
                            <div>
                                <label htmlFor="action-project" className="label">
                                    Project
                                </label>
                                <select
                                    id="action-project"
                                    value={projectSelect}
                                    onChange={(e) => {
                                        setProjectSelect(e.target.value);
                                        setErrorMsg('');
                                    }}
                                    className="select-input w-full"
                                >
                                    {projectOptions.map((proj) => (
                                        <option key={proj} value={proj}>
                                            {proj}
                                        </option>
                                    ))}
                                    <option value="__custom__">+ Custom project...</option>
                                </select>
                                {projectSelect === '__custom__' && (
                                    <input
                                        type="text"
                                        aria-label="Custom project name"
                                        value={customProject}
                                        onChange={(e) => {
                                            setCustomProject(e.target.value);
                                            setErrorMsg('');
                                        }}
                                        placeholder="Enter custom project name..."
                                        className="input-field mt-2"
                                        autoFocus
                                    />
                                )}
                            </div>
                        )}

                        {/* Checkout Mode: Expected Return Date */}
                        {mode === 'checkout' && (
                            <div>
                                <label htmlFor="action-return-date" className="label">
                                    Expected Return Date <span className="text-xs text-gray-500 font-normal">(Optional)</span>
                                </label>
                                <input
                                    id="action-return-date"
                                    type="date"
                                    value={expectedReturnDate}
                                    onChange={(e) => setExpectedReturnDate(e.target.value)}
                                    className="input-field"
                                />
                            </div>
                        )}

                        {/* Return Mode Fields */}
                        {mode === 'return' && (
                            <div className="space-y-3">
                                <div>
                                    <label htmlFor="action-remaining-qty" className="label">
                                        Remaining Quantity ({item.unit})
                                    </label>
                                    <input
                                        id="action-remaining-qty"
                                        type="number"
                                        step="any"
                                        min="0"
                                        disabled={markDepleted}
                                        value={markDepleted ? '0' : quantityRemaining}
                                        onChange={(e) => {
                                            setQuantityRemaining(e.target.value);
                                            setErrorMsg('');
                                        }}
                                        className="input-field disabled:opacity-60 disabled:cursor-not-allowed"
                                    />
                                </div>
                                <label className="flex items-center gap-2.5 min-h-[40px] cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={markDepleted}
                                        onChange={(e) => {
                                            setMarkDepleted(e.target.checked);
                                            setErrorMsg('');
                                        }}
                                        className="w-4 h-4 rounded text-teal-700 focus:ring-teal-500 dark:bg-gray-700 dark:border-gray-600"
                                    />
                                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                        Mark lot depleted / empty
                                    </span>
                                </label>
                            </div>
                        )}

                        {/* Restock Mode Fields */}
                        {mode === 'restock' && (
                            <div className="space-y-3">
                                {selectedLot && (
                                    <div className="card p-3 bg-gray-50 dark:bg-[#0B1120]/60 text-xs flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-gray-600 dark:text-gray-400">
                                            Current Active: <strong className="text-gray-900 dark:text-gray-100">{formatQty(selectedLot.quantity_remaining, item.unit)}</strong>
                                        </span>
                                        <span className="text-gray-600 dark:text-gray-400">
                                            Current Reserve: <strong className="text-gray-900 dark:text-gray-100">{formatQty(selectedLot.reserve_quantity, item.unit)}</strong>
                                        </span>
                                    </div>
                                )}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label htmlFor="action-qty-delta" className="label">
                                            Active Stock Adjustment ({item.unit})
                                        </label>
                                        <input
                                            id="action-qty-delta"
                                            type="number"
                                            step="any"
                                            value={quantityDelta}
                                            onChange={(e) => {
                                                setQuantityDelta(e.target.value);
                                                setErrorMsg('');
                                            }}
                                            placeholder="e.g. +500 or -50"
                                            className="input-field"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="action-reserve-delta" className="label">
                                            Reserve Stock Adjustment ({item.unit})
                                        </label>
                                        <input
                                            id="action-reserve-delta"
                                            type="number"
                                            step="any"
                                            value={reserveDelta}
                                            onChange={(e) => {
                                                setReserveDelta(e.target.value);
                                                setErrorMsg('');
                                            }}
                                            placeholder="e.g. +1000 or -250"
                                            className="input-field"
                                        />
                                    </div>
                                </div>
                                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                                    Use positive values to add stock or negative values for manual inventory corrections.
                                </p>
                            </div>
                        )}

                        {/* Notes */}
                        <div>
                            <label htmlFor="action-notes" className="label">
                                Notes <span className="text-xs text-gray-500 font-normal">(Optional)</span>
                            </label>
                            <textarea
                                id="action-notes"
                                rows={2}
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="Process run, wafer batch, or adjustment reason..."
                                className="input-field"
                            />
                        </div>

                        {errorMsg && (
                            <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
                                <Icon className="fas fa-exclamation-circle mt-0.5 shrink-0" />
                                <span>{errorMsg}</span>
                            </div>
                        )}

                        {/* Footer */}
                        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3 pt-3 border-t dark:border-white/10">
                            <button
                                type="button"
                                onClick={onClose}
                                disabled={isSubmitting}
                                className="btn btn-secondary text-sm w-full sm:w-auto justify-center"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={isSubmitting}
                                className="btn btn-primary text-sm flex items-center gap-2 w-full sm:w-auto justify-center"
                            >
                                {isSubmitting && <Icon className="fas fa-spinner fa-spin" />}
                                {submitButtonLabel}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
};

const InventoryActionModal = ({
    isOpen,
    mode = 'withdraw',
    item,
    initialLot = null,
    profile = null,
    onClose,
    onSuccess
}) => {
    if (!isOpen || !item) return null;

    return (
        <InventoryActionModalContent
            key={`${item.id}-${mode}-${initialLot?.id ?? 'auto'}`}
            mode={mode}
            item={item}
            initialLot={initialLot}
            profile={profile}
            onClose={onClose}
            onSuccess={onSuccess}
        />
    );
};

export default InventoryActionModal;
