import React, { useMemo, useState } from 'react';
import Icon from './Icon';
import { useToast } from '../context/useToast';
import { useDialogFocus } from '../hooks/useDialogFocus';
import {
    INVENTORY_MAJOR_CATEGORY_LIST,
    INVENTORY_UNITS,
    GHS_HAZARDS,
    STORAGE_CONDITIONS,
    SUBCATEGORY_SUGGESTIONS
} from '../utils/inventoryConstants';
import {
    createInventoryItem,
    updateInventoryItem,
    archiveInventoryItem,
    updateInventoryLot
} from '../services/inventory';

const HAZARD_ICONS = {
    flammable: 'fa-flame',
    corrosive: 'fa-flask',
    toxic: 'fa-skull',
    oxidizer: 'fa-shield-alert',
    irritant: 'fa-exclamation-triangle',
    health_hazard: 'fa-exclamation-circle',
    environmental: 'fa-info-circle',
    compressed_gas: 'fa-thermometer'
};

function defaultUnitForCategory(category) {
    if (category === 'wafer_inventory') return 'wafers';
    if (category === 'common_chemicals' || category === 'special_chemicals') return 'mL';
    return 'pcs';
}

function defaultStorageForCategory(category) {
    return category === 'wafer_inventory' ? 'cleanroom_shelf' : 'room_temp';
}

function buildInitialSpecs(item) {
    const raw = item?.specs && typeof item.specs === 'object' ? item.specs : {};
    return {
        diameter: raw.diameter ?? '',
        material: raw.material ?? '',
        dopant: raw.dopant ?? '',
        orientation: raw.orientation ?? '',
        polish: raw.polish ?? '',
        grade: raw.grade ?? '',
        thickness_um: raw.thickness_um ?? '',
        coating: raw.coating ?? '',
        coating_thickness_nm: raw.coating_thickness_nm ?? '',
        resistivity_ohm_cm: raw.resistivity_ohm_cm ?? '',
        ttv_um: raw.ttv_um ?? '',
        part_number: raw.part_number ?? ''
    };
}

function parseOptionalNumber(val) {
    if (val === '' || val === null || val === undefined) return null;
    const num = Number(val);
    return Number.isFinite(num) ? num : NaN;
}

function formatProfileLabel(p) {
    const name = `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.email || p.id;
    const parts = [name];
    if (p.job_title) parts.push(`(${p.job_title})`);
    if (p.access_level === 'admin') parts.push('[Admin]');
    return parts.join(' ');
}

const InventoryItemModalContent = ({
    item = null,
    defaultMajorCategory = 'common_chemicals',
    profiles = [],
    onClose,
    onSuccess
}) => {
    const { showToast } = useToast();
    const dialogRef = useDialogFocus(true, onClose);
    const isEditing = Boolean(item?.id);
    const singleLot = isEditing && Array.isArray(item?.lots) && item.lots.length === 1 ? item.lots[0] : null;
    const hasMultipleLots = isEditing && Array.isArray(item?.lots) && item.lots.length > 1;

    const initialCategory = item?.major_category || defaultMajorCategory || 'common_chemicals';

    const [formData, setFormData] = useState(() => ({
        name: item?.name || '',
        major_category: initialCategory,
        subcategory: item?.subcategory || (SUBCATEGORY_SUGGESTIONS[initialCategory]?.[0] ?? 'General'),
        customSubcategory: '',
        unit: item?.unit || defaultUnitForCategory(initialCategory),
        min_stock_threshold: item?.min_stock_threshold ?? 0,
        supplier: item?.supplier || '',
        product_url: item?.product_url || '',
        description: item?.description || '',
        cas_number: item?.cas_number || '',
        default_container_size: item?.default_container_size ?? '',
        storage_condition: item?.storage_condition || defaultStorageForCategory(initialCategory),
        single_lot_storage_location: singleLot?.storage_location || '',
        sds_url: item?.sds_url || '',
        ghs_hazards: Array.isArray(item?.ghs_hazards) ? [...item.ghs_hazards] : [],
        primary_responsible_id: item?.primary_responsible_id || '',
        secondary_responsible_id: item?.secondary_responsible_id || '',
        requires_approval: Boolean(item?.requires_approval),
        is_returnable: item?.is_returnable !== undefined ? Boolean(item.is_returnable) : true
    }));

    const [specs, setSpecs] = useState(() => buildInitialSpecs(item));
    const [unitManuallyChanged, setUnitManuallyChanged] = useState(isEditing);
    const [confirmArchive, setConfirmArchive] = useState(false);
    const [errors, setErrors] = useState({});
    const [isSubmitting, setIsSubmitting] = useState(false);

    const isWafer = formData.major_category === 'wafer_inventory';

    const subcategoryOptions = useMemo(() => {
        const base = SUBCATEGORY_SUGGESTIONS[formData.major_category] || ['General'];
        const list = [...base];
        if (
            formData.subcategory &&
            formData.subcategory !== '__custom__' &&
            !list.includes(formData.subcategory)
        ) {
            list.unshift(formData.subcategory);
        }
        return list;
    }, [formData.major_category, formData.subcategory]);

    const handleFieldChange = (field, value) => {
        setFormData((prev) => ({ ...prev, [field]: value }));
        if (errors[field]) {
            setErrors((prev) => ({ ...prev, [field]: '' }));
        }
    };

    const handleCategoryChange = (nextCat) => {
        const nextSuggestions = SUBCATEGORY_SUGGESTIONS[nextCat] || ['General'];
        setFormData((prev) => {
            let nextSubcategory = prev.subcategory;
            if (prev.subcategory !== '__custom__' && !nextSuggestions.includes(prev.subcategory)) {
                nextSubcategory = nextSuggestions[0] || 'General';
            }
            return {
                ...prev,
                major_category: nextCat,
                subcategory: nextSubcategory,
                unit: unitManuallyChanged ? prev.unit : defaultUnitForCategory(nextCat),
                storage_condition:
                    nextCat === 'wafer_inventory'
                        ? 'cleanroom_shelf'
                        : prev.storage_condition || 'room_temp'
            };
        });
    };

    const handleSpecChange = (field, value) => {
        setSpecs((prev) => ({ ...prev, [field]: value }));
    };

    const toggleHazard = (hazardId) => {
        setFormData((prev) => {
            const exists = prev.ghs_hazards.includes(hazardId);
            return {
                ...prev,
                ghs_hazards: exists
                    ? prev.ghs_hazards.filter((id) => id !== hazardId)
                    : [...prev.ghs_hazards, hazardId]
            };
        });
    };

    const validate = () => {
        const nextErrors = {};
        if (!formData.name.trim()) {
            nextErrors.name = 'Item name is required.';
        }
        if (formData.subcategory === '__custom__' && !formData.customSubcategory.trim()) {
            nextErrors.subcategory = 'Please enter a subcategory name.';
        }
        const minThreshold = Number(formData.min_stock_threshold);
        if (formData.min_stock_threshold !== '' && (!Number.isFinite(minThreshold) || minThreshold < 0)) {
            nextErrors.min_stock_threshold = 'Minimum stock threshold must be 0 or greater.';
        }
        if (!isWafer && formData.default_container_size !== '') {
            const containerSize = Number(formData.default_container_size);
            if (!Number.isFinite(containerSize) || containerSize <= 0) {
                nextErrors.default_container_size = 'Container size must be greater than 0.';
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
            const minThreshold =
                formData.min_stock_threshold === '' ? 0 : Number(formData.min_stock_threshold);

            let specsPayload = item?.specs && typeof item.specs === 'object' ? item.specs : {};
            if (isWafer) {
                const thicknessNum = parseOptionalNumber(specs.thickness_um);
                const coatingThicknessNum = parseOptionalNumber(specs.coating_thickness_nm);
                const ttvNum = parseOptionalNumber(specs.ttv_um);
                if (Number.isNaN(thicknessNum) || Number.isNaN(coatingThicknessNum) || Number.isNaN(ttvNum)) {
                    showToast('Wafer numeric specs must be valid numbers.', 'error');
                    setIsSubmitting(false);
                    return;
                }
                specsPayload = {
                    diameter: specs.diameter.trim() || null,
                    material: specs.material.trim() || null,
                    dopant: specs.dopant.trim() || null,
                    orientation: specs.orientation.trim() || null,
                    polish: specs.polish.trim() || null,
                    grade: specs.grade.trim() || null,
                    thickness_um: thicknessNum,
                    coating: specs.coating.trim() || null,
                    coating_thickness_nm: coatingThicknessNum,
                    resistivity_ohm_cm: specs.resistivity_ohm_cm.trim() || null,
                    ttv_um: ttvNum,
                    part_number: specs.part_number.trim() || null
                };
            }

            const resolvedSubcategory =
                formData.subcategory === '__custom__'
                    ? formData.customSubcategory.trim()
                    : formData.subcategory.trim();

            const payload = {
                name: formData.name.trim(),
                major_category: formData.major_category,
                subcategory: resolvedSubcategory || 'General',
                unit: formData.unit,
                min_stock_threshold: minThreshold,
                supplier: formData.supplier.trim() || null,
                product_url: formData.product_url.trim() || null,
                description: formData.description.trim() || null,
                cas_number: isWafer ? null : formData.cas_number.trim() || null,
                default_container_size:
                    isWafer || formData.default_container_size === ''
                        ? null
                        : Number(formData.default_container_size),
                storage_condition: formData.storage_condition || defaultStorageForCategory(formData.major_category),
                sds_url: isWafer ? null : formData.sds_url.trim() || null,
                ghs_hazards: isWafer ? [] : formData.ghs_hazards,
                specs: specsPayload,
                primary_responsible_id: formData.primary_responsible_id || null,
                secondary_responsible_id: formData.secondary_responsible_id || null,
                requires_approval: Boolean(formData.requires_approval),
                is_returnable: Boolean(formData.is_returnable)
            };

            const saved = isEditing
                ? await updateInventoryItem(item.id, payload)
                : await createInventoryItem(payload);

            if (singleLot) {
                const nextLoc = formData.single_lot_storage_location.trim() || null;
                const prevLoc = singleLot.storage_location || null;
                if (nextLoc !== prevLoc) {
                    await updateInventoryLot(singleLot.id, { storage_location: nextLoc });
                }
            }

            showToast(
                isEditing
                    ? `Updated "${saved.name}".`
                    : `Created inventory item "${saved.name}".`,
                'success'
            );
            onSuccess?.(saved);
            onClose?.();
        } catch (err) {
            console.error('Failed to save inventory item:', err);
            showToast(err?.message || 'Failed to save inventory item.', 'error');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleArchive = async () => {
        if (!item?.id) return;
        setIsSubmitting(true);
        try {
            const archived = await archiveInventoryItem(item.id);
            showToast(`Archived "${item.name}".`, 'success');
            onSuccess?.(archived);
            onClose?.();
        } catch (err) {
            console.error('Failed to archive inventory item:', err);
            showToast(err?.message || 'Failed to archive inventory item.', 'error');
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
                aria-labelledby="inventory-item-modal-title"
                tabIndex={-1}
                className="bg-white dark:bg-[#111827] rounded-xl shadow-2xl max-w-2xl w-full max-h-[92dvh] overflow-y-auto modal-scroll p-4 sm:p-6 space-y-5 transition-colors border dark:border-white/10"
            >
                {/* Header */}
                <div className="flex justify-between items-center border-b dark:border-white/10 pb-3">
                    <div className="flex items-center gap-2.5">
                        <Icon
                            className={`fas ${isEditing ? 'fa-edit' : 'fa-plus'} text-teal-700 dark:text-teal-400 text-xl`}
                        />
                        <h3 id="inventory-item-modal-title" className="text-xl font-bold text-gray-900 dark:text-gray-100">
                            {isEditing ? 'Edit Inventory Item' : 'Add Inventory Item'}
                        </h3>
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

                <form onSubmit={handleSubmit} className="space-y-5">
                    {/* Core Details */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="md:col-span-2">
                            <label htmlFor="item-name" className="label">
                                Item Name <span className="text-red-500">*</span>
                            </label>
                            <input
                                id="item-name"
                                type="text"
                                required
                                value={formData.name}
                                onChange={(e) => handleFieldChange('name', e.target.value)}
                                placeholder={
                                    isWafer
                                        ? 'e.g. 4 inch CZ-Si — DSP (p-type (Boron))'
                                        : 'e.g. Acetone (VLSI Grade)'
                                }
                                className={`input-field ${errors.name ? 'border-red-500' : ''}`}
                            />
                            {errors.name && <p className="text-xs text-red-500 mt-1">{errors.name}</p>}
                        </div>

                        <div>
                            <label htmlFor="item-major-cat" className="label">
                                Major Category <span className="text-red-500">*</span>
                            </label>
                            <select
                                id="item-major-cat"
                                value={formData.major_category}
                                onChange={(e) => handleCategoryChange(e.target.value)}
                                className="select-input w-full"
                            >
                                {INVENTORY_MAJOR_CATEGORY_LIST.map((cat) => (
                                    <option key={cat.id} value={cat.id}>
                                        {cat.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label htmlFor="item-subcategory" className="label">
                                Subcategory
                            </label>
                            <select
                                id="item-subcategory"
                                value={formData.subcategory}
                                onChange={(e) => {
                                    handleFieldChange('subcategory', e.target.value);
                                    if (e.target.value !== '__custom__' && formData.customSubcategory) {
                                        handleFieldChange('customSubcategory', '');
                                    }
                                }}
                                className={`select-input w-full ${errors.subcategory ? 'border-red-500' : ''}`}
                            >
                                {subcategoryOptions.map((sub) => (
                                    <option key={sub} value={sub}>
                                        {sub}
                                    </option>
                                ))}
                                <option value="__custom__">+ Enter Custom Subcategory...</option>
                            </select>
                            {formData.subcategory === '__custom__' && (
                                <input
                                    type="text"
                                    aria-label="Custom subcategory name"
                                    placeholder="New subcategory name"
                                    value={formData.customSubcategory}
                                    onChange={(e) => handleFieldChange('customSubcategory', e.target.value)}
                                    className={`input-field mt-2 ${errors.subcategory ? 'border-red-500' : ''}`}
                                    autoFocus
                                />
                            )}
                            {errors.subcategory && (
                                <p className="text-xs text-red-500 mt-1">{errors.subcategory}</p>
                            )}
                        </div>

                        <div>
                            <label htmlFor="item-unit" className="label">
                                Unit <span className="text-red-500">*</span>
                            </label>
                            <select
                                id="item-unit"
                                value={formData.unit}
                                onChange={(e) => {
                                    setUnitManuallyChanged(true);
                                    handleFieldChange('unit', e.target.value);
                                }}
                                className="select-input w-full"
                            >
                                {INVENTORY_UNITS.map((u) => (
                                    <option key={u} value={u}>
                                        {u}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label htmlFor="item-min-threshold" className="label">
                                Min Stock Threshold ({formData.unit})
                            </label>
                            <input
                                id="item-min-threshold"
                                type="number"
                                step="any"
                                min="0"
                                value={formData.min_stock_threshold}
                                onChange={(e) => handleFieldChange('min_stock_threshold', e.target.value)}
                                className={`input-field ${errors.min_stock_threshold ? 'border-red-500' : ''}`}
                            />
                            {errors.min_stock_threshold && (
                                <p className="text-xs text-red-500 mt-1">{errors.min_stock_threshold}</p>
                            )}
                        </div>

                        <div>
                            <label htmlFor="item-supplier" className="label">
                                Supplier
                            </label>
                            <input
                                id="item-supplier"
                                type="text"
                                value={formData.supplier}
                                onChange={(e) => handleFieldChange('supplier', e.target.value)}
                                placeholder="e.g. Sigma-Aldrich, MicroChemicals"
                                className="input-field"
                            />
                        </div>

                        <div>
                            <label htmlFor="item-product-url" className="label">
                                Product URL
                            </label>
                            <input
                                id="item-product-url"
                                type="url"
                                value={formData.product_url}
                                onChange={(e) => handleFieldChange('product_url', e.target.value)}
                                placeholder="https://..."
                                className="input-field"
                            />
                        </div>

                        <div>
                            <label htmlFor="item-storage" className="label">
                                Storage Condition
                            </label>
                            <select
                                id="item-storage"
                                value={formData.storage_condition}
                                onChange={(e) => handleFieldChange('storage_condition', e.target.value)}
                                className="select-input w-full"
                            >
                                {Object.values(STORAGE_CONDITIONS).map((cond) => (
                                    <option key={cond.id} value={cond.id}>
                                        {cond.label}
                                    </option>
                                ))}
                            </select>
                            {hasMultipleLots && (
                                <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                                    Physical shelf/cabinet locations are edited per lot when expanded.
                                </p>
                            )}
                        </div>

                        {singleLot && (
                            <div>
                                <label htmlFor="item-lot-storage-location" className="label">
                                    Storage Location (Lot)
                                </label>
                                <input
                                    id="item-lot-storage-location"
                                    type="text"
                                    value={formData.single_lot_storage_location}
                                    onChange={(e) => handleFieldChange('single_lot_storage_location', e.target.value)}
                                    placeholder="e.g. Cleanroom Wafer Cabinet, Shelf A2"
                                    className="input-field"
                                />
                            </div>
                        )}
                    </div>

                    {/* Chemical / Cleanroom Safety & Storage Fields */}
                    {!isWafer && (
                        <div className="card p-4 bg-gray-50/70 dark:bg-[#0B1120]/40 space-y-4">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300 flex items-center gap-1.5">
                                <Icon className="fas fa-flask text-teal-600" />
                                Chemical & Safety Details
                            </h4>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label htmlFor="item-cas" className="label">
                                        CAS #
                                    </label>
                                    <input
                                        id="item-cas"
                                        type="text"
                                        value={formData.cas_number}
                                        onChange={(e) => handleFieldChange('cas_number', e.target.value)}
                                        placeholder="e.g. 67-64-1"
                                        className="input-field font-mono"
                                    />
                                </div>

                                <div>
                                    <label htmlFor="item-container-size" className="label">
                                        Container Size ({formData.unit})
                                    </label>
                                    <input
                                        id="item-container-size"
                                        type="number"
                                        step="any"
                                        min="0"
                                        value={formData.default_container_size}
                                        onChange={(e) => handleFieldChange('default_container_size', e.target.value)}
                                        placeholder="e.g. 1000"
                                        className={`input-field ${errors.default_container_size ? 'border-red-500' : ''}`}
                                    />
                                    {errors.default_container_size && (
                                        <p className="text-xs text-red-500 mt-1">{errors.default_container_size}</p>
                                    )}
                                </div>

                                <div className="md:col-span-2">
                                    <label htmlFor="item-sds-url" className="label">
                                        SDS URL
                                    </label>
                                    <input
                                        id="item-sds-url"
                                        type="url"
                                        value={formData.sds_url}
                                        onChange={(e) => handleFieldChange('sds_url', e.target.value)}
                                        placeholder="https://..."
                                        className="input-field"
                                    />
                                </div>
                            </div>

                            {/* GHS Hazards Toggle Pills */}
                            <div>
                                <span className="label">GHS Hazards</span>
                                <div className="flex flex-wrap gap-2 mt-1">
                                    {Object.values(GHS_HAZARDS).map((hazard) => {
                                        const selected = formData.ghs_hazards.includes(hazard.id);
                                        return (
                                            <button
                                                key={hazard.id}
                                                type="button"
                                                aria-pressed={selected}
                                                onClick={() => toggleHazard(hazard.id)}
                                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium border transition cursor-pointer ${
                                                    selected
                                                        ? `${hazard.badgeClass} ring-2 ring-blue-500/40`
                                                        : 'bg-white dark:bg-[#111827] text-gray-600 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-[#161F33]'
                                                }`}
                                            >
                                                <Icon className={`fas ${HAZARD_ICONS[hazard.id] || 'fa-exclamation-triangle'} text-[11px]`} />
                                                <span>{hazard.label}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Wafer Specs Section */}
                    {isWafer && (
                        <div className="card p-4 bg-gray-50/70 dark:bg-[#0B1120]/40 space-y-4">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300 flex items-center gap-1.5">
                                <Icon className="fas fa-disc text-indigo-500" />
                                Wafer Specifications
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                                <div>
                                    <label htmlFor="wafer-diameter" className="label">Diameter</label>
                                    <input
                                        id="wafer-diameter"
                                        type="text"
                                        value={specs.diameter}
                                        onChange={(e) => handleSpecChange('diameter', e.target.value)}
                                        placeholder="e.g. 4 inch / 100 mm"
                                        className="input-field"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="wafer-material" className="label">Material</label>
                                    <input
                                        id="wafer-material"
                                        type="text"
                                        value={specs.material}
                                        onChange={(e) => handleSpecChange('material', e.target.value)}
                                        placeholder="e.g. CZ-Si, Fused Silica"
                                        className="input-field"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="wafer-dopant" className="label">Dopant</label>
                                    <input
                                        id="wafer-dopant"
                                        type="text"
                                        value={specs.dopant}
                                        onChange={(e) => handleSpecChange('dopant', e.target.value)}
                                        placeholder="e.g. p-type (Boron)"
                                        className="input-field"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="wafer-orientation" className="label">Orientation</label>
                                    <input
                                        id="wafer-orientation"
                                        type="text"
                                        value={specs.orientation}
                                        onChange={(e) => handleSpecChange('orientation', e.target.value)}
                                        placeholder="e.g. (100)"
                                        className="input-field"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="wafer-polish" className="label">Polish</label>
                                    <input
                                        id="wafer-polish"
                                        type="text"
                                        value={specs.polish}
                                        onChange={(e) => handleSpecChange('polish', e.target.value)}
                                        placeholder="e.g. DSP, SSP"
                                        className="input-field"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="wafer-grade" className="label">Grade</label>
                                    <input
                                        id="wafer-grade"
                                        type="text"
                                        value={specs.grade}
                                        onChange={(e) => handleSpecChange('grade', e.target.value)}
                                        placeholder="e.g. Prime, Test"
                                        className="input-field"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="wafer-thickness" className="label">Thickness (µm)</label>
                                    <input
                                        id="wafer-thickness"
                                        type="number"
                                        step="any"
                                        value={specs.thickness_um}
                                        onChange={(e) => handleSpecChange('thickness_um', e.target.value)}
                                        placeholder="e.g. 525"
                                        className="input-field"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="wafer-coating" className="label">Coating</label>
                                    <input
                                        id="wafer-coating"
                                        type="text"
                                        value={specs.coating}
                                        onChange={(e) => handleSpecChange('coating', e.target.value)}
                                        placeholder="e.g. Thermal SiO2"
                                        className="input-field"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="wafer-coating-thickness" className="label">Coating Thickness (nm)</label>
                                    <input
                                        id="wafer-coating-thickness"
                                        type="number"
                                        step="any"
                                        value={specs.coating_thickness_nm}
                                        onChange={(e) => handleSpecChange('coating_thickness_nm', e.target.value)}
                                        placeholder="e.g. 300"
                                        className="input-field"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="wafer-resistivity" className="label">Resistivity (Ω·cm)</label>
                                    <input
                                        id="wafer-resistivity"
                                        type="text"
                                        value={specs.resistivity_ohm_cm}
                                        onChange={(e) => handleSpecChange('resistivity_ohm_cm', e.target.value)}
                                        placeholder="e.g. 1-10"
                                        className="input-field"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="wafer-ttv" className="label">TTV (µm)</label>
                                    <input
                                        id="wafer-ttv"
                                        type="number"
                                        step="any"
                                        value={specs.ttv_um}
                                        onChange={(e) => handleSpecChange('ttv_um', e.target.value)}
                                        placeholder="e.g. 5"
                                        className="input-field"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="wafer-part-number" className="label">Part Number</label>
                                    <input
                                        id="wafer-part-number"
                                        type="text"
                                        value={specs.part_number}
                                        onChange={(e) => handleSpecChange('part_number', e.target.value)}
                                        placeholder="e.g. WSA4 0525..."
                                        className="input-field font-mono"
                                    />
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Description */}
                    <div>
                        <label htmlFor="item-description" className="label">
                            Description
                        </label>
                        <textarea
                            id="item-description"
                            rows={2}
                            value={formData.description}
                            onChange={(e) => handleFieldChange('description', e.target.value)}
                            placeholder="Usage notes, purity grade, or compatibility details..."
                            className="input-field"
                        />
                    </div>

                    {/* Governance Section */}
                    <div className="card p-4 bg-gray-50/70 dark:bg-[#0B1120]/40 space-y-4">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300 flex items-center gap-1.5">
                            <Icon className="fas fa-user-shield text-emerald-500" />
                            Governance & Custody
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label htmlFor="item-primary-resp" className="label">
                                    Primary Responsible
                                </label>
                                <select
                                    id="item-primary-resp"
                                    value={formData.primary_responsible_id}
                                    onChange={(e) => handleFieldChange('primary_responsible_id', e.target.value)}
                                    className="select-input w-full"
                                >
                                    <option value="">-- Unassigned (Lab Admin) --</option>
                                    {profiles.map((p) => (
                                        <option key={p.id} value={p.id}>
                                            {formatProfileLabel(p)}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label htmlFor="item-secondary-resp" className="label">
                                    Secondary Responsible
                                </label>
                                <select
                                    id="item-secondary-resp"
                                    value={formData.secondary_responsible_id}
                                    onChange={(e) => handleFieldChange('secondary_responsible_id', e.target.value)}
                                    className="select-input w-full"
                                >
                                    <option value="">-- None --</option>
                                    {profiles
                                        .filter((p) => p.id !== formData.primary_responsible_id)
                                        .map((p) => (
                                            <option key={p.id} value={p.id}>
                                                {formatProfileLabel(p)}
                                            </option>
                                        ))}
                                </select>
                            </div>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6">
                            <label className="flex items-center gap-2.5 min-h-[40px] cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={formData.requires_approval}
                                    onChange={(e) => handleFieldChange('requires_approval', e.target.checked)}
                                    className="w-4 h-4 rounded text-teal-700 focus:ring-teal-500 dark:bg-gray-700 dark:border-gray-600"
                                />
                                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                    Requires approval before withdrawal/checkout
                                </span>
                            </label>

                            <label className="flex items-center gap-2.5 min-h-[40px] cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={formData.is_returnable}
                                    onChange={(e) => handleFieldChange('is_returnable', e.target.checked)}
                                    className="w-4 h-4 rounded text-teal-700 focus:ring-teal-500 dark:bg-gray-700 dark:border-gray-600"
                                />
                                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                    Item is returnable (supports checkout)
                                </span>
                            </label>
                        </div>
                    </div>

                    {/* Footer */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t dark:border-white/10">
                        {isEditing ? (
                            <div className="flex items-center gap-2">
                                {!confirmArchive ? (
                                    <button
                                        type="button"
                                        onClick={() => setConfirmArchive(true)}
                                        disabled={isSubmitting}
                                        className="btn btn-outline-danger btn-sm flex items-center gap-1.5 text-xs"
                                    >
                                        <Icon className="fas fa-trash" />
                                        Archive Item
                                    </button>
                                ) : (
                                    <div className="flex items-center gap-2 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg px-2.5 py-1.5">
                                        <span className="text-xs font-medium text-red-700 dark:text-red-300">
                                            Archive this item?
                                        </span>
                                        <button
                                            type="button"
                                            onClick={handleArchive}
                                            disabled={isSubmitting}
                                            className="btn btn-danger btn-sm text-xs py-1 px-2.5 min-h-[30px]"
                                        >
                                            Confirm
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setConfirmArchive(false)}
                                            disabled={isSubmitting}
                                            className="btn btn-secondary btn-sm text-xs py-1 px-2.5 min-h-[30px]"
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div />
                        )}

                        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3">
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
                                {isEditing ? 'Save Changes' : 'Create Item'}
                            </button>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    );
};

const InventoryItemModal = ({
    isOpen,
    item = null,
    defaultMajorCategory = 'common_chemicals',
    profiles = [],
    onClose,
    onSuccess
}) => {
    if (!isOpen) return null;

    return (
        <InventoryItemModalContent
            key={item ? `edit-${item.id}` : `new-${defaultMajorCategory || 'common_chemicals'}`}
            item={item}
            defaultMajorCategory={defaultMajorCategory}
            profiles={profiles}
            onClose={onClose}
            onSuccess={onSuccess}
        />
    );
};

export default InventoryItemModal;
