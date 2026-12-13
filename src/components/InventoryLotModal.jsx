import React, { useMemo, useState } from 'react';
import Icon from './Icon';
import { useToast } from '../context/useToast';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { LOT_STATUSES } from '../utils/inventoryConstants';
import { createInventoryLot, updateInventoryLot } from '../services/inventory';

function toDateInputValue(val) {
    if (!val) return '';
    return String(val).trim().slice(0, 10);
}

const InventoryLotModalContent = ({
    item,
    lot = null,
    onClose,
    onSuccess
}) => {
    const { showToast } = useToast();
    const dialogRef = useDialogFocus(true, onClose);
    const isEditing = Boolean(lot?.id);
    const isCheckedOut = lot?.status === 'checked_out';

    const editableStatuses = useMemo(
        () => Object.values(LOT_STATUSES).filter((s) => s.id !== 'checked_out'),
        []
    );

    const [formData, setFormData] = useState(() => ({
        lot_number: lot?.lot_number || '',
        box_code: lot?.box_code || '',
        part_number: lot?.part_number || item?.specs?.part_number || '',
        status: lot?.status || 'open',
        quantity_remaining: lot?.quantity_remaining ?? (item?.default_container_size ?? ''),
        quantity_initial: lot?.quantity_initial ?? (item?.default_container_size ?? ''),
        reserve_quantity: lot?.reserve_quantity ?? 0,
        storage_location: lot?.storage_location || '',
        funding_project: lot?.funding_project || '',
        owner_label: lot?.owner_label || '',
        purchased_at: toDateInputValue(lot?.purchased_at),
        opened_at: toDateInputValue(lot?.opened_at),
        expires_at: toDateInputValue(lot?.expires_at),
        notes: lot?.notes || ''
    }));

    const [errors, setErrors] = useState({});
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleChange = (field, value) => {
        setFormData((prev) => ({ ...prev, [field]: value }));
        if (errors[field]) {
            setErrors((prev) => ({ ...prev, [field]: '' }));
        }
    };

    const validate = () => {
        const nextErrors = {};
        const qtyRem = Number(formData.quantity_remaining);
        if (formData.quantity_remaining === '' || !Number.isFinite(qtyRem) || qtyRem < 0) {
            nextErrors.quantity_remaining = 'Quantity remaining must be 0 or greater.';
        }
        if (formData.quantity_initial !== '') {
            const qtyInit = Number(formData.quantity_initial);
            if (!Number.isFinite(qtyInit) || qtyInit < 0) {
                nextErrors.quantity_initial = 'Initial quantity must be 0 or greater.';
            }
        }
        if (formData.reserve_quantity !== '') {
            const resQty = Number(formData.reserve_quantity);
            if (!Number.isFinite(resQty) || resQty < 0) {
                nextErrors.reserve_quantity = 'Reserve quantity must be 0 or greater.';
            }
        }
        setErrors(nextErrors);
        return Object.keys(nextErrors).length === 0;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!validate()) return;

        setIsSubmitting(true);
        try {
            const qtyRemaining = Number(formData.quantity_remaining);
            const qtyInitial =
                formData.quantity_initial === '' ? qtyRemaining : Number(formData.quantity_initial);
            const reserveQty =
                formData.reserve_quantity === '' ? 0 : Number(formData.reserve_quantity);

            const payload = {
                lot_number: formData.lot_number.trim() || null,
                box_code: formData.box_code.trim() || null,
                part_number: formData.part_number.trim() || null,
                status: isCheckedOut ? 'checked_out' : formData.status,
                quantity_remaining: qtyRemaining,
                quantity_initial: qtyInitial,
                reserve_quantity: reserveQty,
                storage_location: formData.storage_location.trim() || null,
                funding_project: formData.funding_project.trim() || null,
                owner_label: formData.owner_label.trim() || null,
                purchased_at: formData.purchased_at || null,
                opened_at: formData.opened_at || null,
                expires_at: formData.expires_at || null,
                notes: formData.notes.trim() || null
            };

            const saved = isEditing
                ? await updateInventoryLot(lot.id, payload)
                : await createInventoryLot({
                      ...payload,
                      item_id: item.id
                  });

            showToast(
                isEditing
                    ? `Updated lot for "${item.name}".`
                    : `Added new lot to "${item.name}".`,
                'success'
            );
            onSuccess?.(saved);
            onClose?.();
        } catch (err) {
            console.error('Failed to save inventory lot:', err);
            showToast(err?.message || 'Failed to save inventory lot.', 'error');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-3 sm:p-4 modal-backdrop">
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="inventory-lot-modal-title"
                tabIndex={-1}
                className="bg-white dark:bg-[#111827] rounded-xl shadow-2xl max-w-2xl w-full max-h-[92dvh] overflow-y-auto modal-scroll p-4 sm:p-6 space-y-5 transition-colors border dark:border-white/10"
            >
                {/* Header */}
                <div className="flex justify-between items-start gap-3 border-b dark:border-white/10 pb-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                        <Icon
                            className={`fas ${isEditing ? 'fa-edit' : 'fa-plus'} text-teal-700 dark:text-teal-400 text-xl mt-0.5 shrink-0`}
                        />
                        <div className="min-w-0">
                            <h3 id="inventory-lot-modal-title" className="text-xl font-bold text-gray-900 dark:text-gray-100">
                                {isEditing ? 'Edit Inventory Lot' : 'Add Inventory Lot'}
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

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {/* Lot / Batch # */}
                        <div>
                            <label htmlFor="lot-number" className="label">
                                Lot / Batch #
                            </label>
                            <input
                                id="lot-number"
                                type="text"
                                value={formData.lot_number}
                                onChange={(e) => handleChange('lot_number', e.target.value)}
                                placeholder="e.g. LOT-2026-01"
                                className="input-field font-mono"
                            />
                        </div>

                        {/* Box / Label Code */}
                        <div>
                            <label htmlFor="lot-box-code" className="label">
                                Box / Label Code
                            </label>
                            <input
                                id="lot-box-code"
                                type="text"
                                value={formData.box_code}
                                onChange={(e) => handleChange('box_code', e.target.value)}
                                placeholder="e.g. QA1 / 740"
                                className="input-field font-mono"
                            />
                        </div>

                        {/* Part Number */}
                        <div>
                            <label htmlFor="lot-part-number" className="label">
                                Part Number
                            </label>
                            <input
                                id="lot-part-number"
                                type="text"
                                value={formData.part_number}
                                onChange={(e) => handleChange('part_number', e.target.value)}
                                placeholder="Manufacturer catalog / part #"
                                className="input-field font-mono"
                            />
                        </div>

                        {/* Status */}
                        <div>
                            <label htmlFor="lot-status" className="label">
                                Status
                            </label>
                            {isCheckedOut ? (
                                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 min-h-[44px] sm:min-h-[38px]">
                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${LOT_STATUSES.checked_out.badgeClass}`}>
                                        {LOT_STATUSES.checked_out.label}
                                    </span>
                                    <span className="text-[11px] text-amber-800 dark:text-amber-300">
                                        Custody locked until returned
                                    </span>
                                </div>
                            ) : (
                                <select
                                    id="lot-status"
                                    value={formData.status}
                                    onChange={(e) => handleChange('status', e.target.value)}
                                    className="select-input w-full"
                                >
                                    {editableStatuses.map((s) => (
                                        <option key={s.id} value={s.id}>
                                            {s.label}
                                        </option>
                                    ))}
                                </select>
                            )}
                        </div>
                    </div>

                    {/* Quantities */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                            <label htmlFor="lot-qty-remaining" className="label">
                                Quantity Remaining ({item.unit}) <span className="text-red-500">*</span>
                            </label>
                            <input
                                id="lot-qty-remaining"
                                type="number"
                                step="any"
                                min="0"
                                required
                                value={formData.quantity_remaining}
                                onChange={(e) => handleChange('quantity_remaining', e.target.value)}
                                className={`input-field ${errors.quantity_remaining ? 'border-red-500' : ''}`}
                            />
                            {errors.quantity_remaining && (
                                <p className="text-xs text-red-500 mt-1">{errors.quantity_remaining}</p>
                            )}
                        </div>

                        <div>
                            <label htmlFor="lot-qty-initial" className="label">
                                Initial Quantity ({item.unit})
                            </label>
                            <input
                                id="lot-qty-initial"
                                type="number"
                                step="any"
                                min="0"
                                value={formData.quantity_initial}
                                onChange={(e) => handleChange('quantity_initial', e.target.value)}
                                placeholder="Defaults to remaining"
                                className={`input-field ${errors.quantity_initial ? 'border-red-500' : ''}`}
                            />
                            {errors.quantity_initial && (
                                <p className="text-xs text-red-500 mt-1">{errors.quantity_initial}</p>
                            )}
                        </div>

                        <div>
                            <label htmlFor="lot-qty-reserve" className="label">
                                Reserve Quantity ({item.unit})
                            </label>
                            <input
                                id="lot-qty-reserve"
                                type="number"
                                step="any"
                                min="0"
                                value={formData.reserve_quantity}
                                onChange={(e) => handleChange('reserve_quantity', e.target.value)}
                                className={`input-field ${errors.reserve_quantity ? 'border-red-500' : ''}`}
                            />
                            {errors.reserve_quantity && (
                                <p className="text-xs text-red-500 mt-1">{errors.reserve_quantity}</p>
                            )}
                        </div>
                    </div>

                    {/* Location & Ownership */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                            <label htmlFor="lot-location" className="label">
                                Storage Location
                            </label>
                            <input
                                id="lot-location"
                                type="text"
                                value={formData.storage_location}
                                onChange={(e) => handleChange('storage_location', e.target.value)}
                                placeholder="e.g. Cleanroom Shelf B2"
                                className="input-field"
                            />
                        </div>

                        <div>
                            <label htmlFor="lot-funding" className="label">
                                Funding Project
                            </label>
                            <input
                                id="lot-funding"
                                type="text"
                                value={formData.funding_project}
                                onChange={(e) => handleChange('funding_project', e.target.value)}
                                placeholder="e.g. General, Photonics"
                                className="input-field"
                            />
                        </div>

                        <div>
                            <label htmlFor="lot-owner" className="label">
                                Owner Label
                            </label>
                            <input
                                id="lot-owner"
                                type="text"
                                value={formData.owner_label}
                                onChange={(e) => handleChange('owner_label', e.target.value)}
                                placeholder="e.g. Group / Initials"
                                className="input-field"
                            />
                        </div>
                    </div>

                    {/* Dates */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                            <label htmlFor="lot-purchased" className="label">
                                Purchased Date
                            </label>
                            <input
                                id="lot-purchased"
                                type="date"
                                value={formData.purchased_at}
                                onChange={(e) => handleChange('purchased_at', e.target.value)}
                                className="input-field"
                            />
                        </div>

                        <div>
                            <label htmlFor="lot-opened" className="label">
                                Opened Date
                            </label>
                            <input
                                id="lot-opened"
                                type="date"
                                value={formData.opened_at}
                                onChange={(e) => handleChange('opened_at', e.target.value)}
                                className="input-field"
                            />
                        </div>

                        <div>
                            <label htmlFor="lot-expires" className="label">
                                Expiry Date
                            </label>
                            <input
                                id="lot-expires"
                                type="date"
                                value={formData.expires_at}
                                onChange={(e) => handleChange('expires_at', e.target.value)}
                                className="input-field"
                            />
                        </div>
                    </div>

                    {/* Notes */}
                    <div>
                        <label htmlFor="lot-notes" className="label">
                            Notes
                        </label>
                        <textarea
                            id="lot-notes"
                            rows={2}
                            value={formData.notes}
                            onChange={(e) => handleChange('notes', e.target.value)}
                            placeholder="Container condition, CoA reference, or handling notes..."
                            className="input-field"
                        />
                    </div>

                    {/* Footer */}
                    <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3 pt-4 border-t dark:border-white/10">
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
                            {isEditing ? 'Save Lot' : 'Add Lot'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

const InventoryLotModal = ({
    isOpen,
    item,
    lot = null,
    onClose,
    onSuccess
}) => {
    if (!isOpen || !item) return null;

    return (
        <InventoryLotModalContent
            key={lot ? `edit-${lot.id}` : `new-${item.id}`}
            item={item}
            lot={lot}
            onClose={onClose}
            onSuccess={onSuccess}
        />
    );
};

export default InventoryLotModal;
