import React, { useMemo, useRef, useState } from 'react';
import Icon from './Icon';
import { useToast } from '../context/useToast';
import { useDialogFocus } from '../hooks/useDialogFocus';
import {
    INVENTORY_MAJOR_CATEGORIES,
    INVENTORY_MAJOR_CATEGORY_LIST,
    formatQty
} from '../utils/inventoryConstants';
import {
    parseInventoryCsv,
    downloadInventoryCsvTemplate,
    exportInventoryToCsv
} from '../utils/inventoryCsvHelper';
import { bulkImportInventory } from '../services/inventory';

const FORMAT_META = {
    standard: {
        label: 'Standard MMI-LIMS CSV',
        badgeClass: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-800'
    },
    cleanroom_legacy: {
        label: 'Legacy Cleanroom Inventory CSV',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-800'
    },
    wafer_legacy: {
        label: 'Legacy Wafer Inventory CSV',
        badgeClass: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-900/40 dark:text-purple-300 dark:border-purple-800'
    }
};

function parseWithOverride(csvText, categoryOverride, fallbackCategory) {
    const result = parseInventoryCsv(csvText, categoryOverride || fallbackCategory);
    if (!categoryOverride) {
        return result;
    }
    return {
        ...result,
        records: result.records.map((rec) => ({
            ...rec,
            item: {
                ...rec.item,
                major_category: categoryOverride
            }
        }))
    };
}

const InventoryCsvModalContent = ({
    existingItems = [],
    defaultMajorCategory = 'cleanroom_inventory',
    onClose,
    onSuccess
}) => {
    const { showToast } = useToast();
    const dialogRef = useDialogFocus(true, onClose);
    const fileInputRef = useRef(null);

    const [csvFile, setCsvFile] = useState(null);
    const [csvText, setCsvText] = useState('');
    const [categoryOverride, setCategoryOverride] = useState('');
    const [parsed, setParsed] = useState(null);
    const [fileError, setFileError] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleFileChange = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setFileError('');
        if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
            setFileError('Please select a valid .csv file.');
            return;
        }

        setCsvFile(file);
        const reader = new FileReader();
        reader.onload = (event) => {
            const text = event.target?.result;
            if (typeof text === 'string') {
                setCsvText(text);
                setParsed(parseWithOverride(text, categoryOverride, defaultMajorCategory));
            }
        };
        reader.onerror = () => {
            setFileError('Failed to read the selected CSV file.');
        };
        reader.readAsText(file);
    };

    const handleClearFile = () => {
        setCsvFile(null);
        setCsvText('');
        setParsed(null);
        setFileError('');
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const handleOverrideChange = (nextOverride) => {
        setCategoryOverride(nextOverride);
        if (csvText) {
            setParsed(parseWithOverride(csvText, nextOverride, defaultMajorCategory));
        }
    };

    const handleDownloadTemplate = () => {
        downloadInventoryCsvTemplate('mmi_inventory_template.csv');
        showToast('Downloaded CSV import template.', 'info');
    };

    const handleExportCurrent = () => {
        if (!existingItems || existingItems.length === 0) {
            showToast('No inventory items available to export.', 'warning');
            return;
        }
        exportInventoryToCsv(existingItems, 'mmi_inventory_export.csv');
        showToast(`Exported ${existingItems.length} inventory item(s) to CSV.`, 'success');
    };

    const handleImport = async () => {
        if (!parsed || parsed.records.length === 0) {
            showToast('No valid rows to import.', 'warning');
            return;
        }

        setIsSubmitting(true);
        try {
            const result = await bulkImportInventory(parsed.records, existingItems);
            showToast(
                `Imported ${result.createdLots} lot(s) (${result.createdItems} new item(s)).`,
                'success'
            );
            onSuccess?.(result);
            onClose?.();
        } catch (err) {
            console.error('Failed to bulk import inventory:', err);
            showToast(err?.message || 'Failed to import CSV inventory.', 'error');
        } finally {
            setIsSubmitting(false);
        }
    };

    const previewRows = useMemo(() => (parsed?.records ? parsed.records.slice(0, 20) : []), [parsed]);
    const formatMeta = parsed ? FORMAT_META[parsed.detectedFormat] || FORMAT_META.standard : null;

    return (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-3 sm:p-4 modal-backdrop">
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="inventory-csv-modal-title"
                tabIndex={-1}
                className="bg-white dark:bg-[#111827] rounded-xl shadow-2xl max-w-4xl w-full max-h-[92dvh] overflow-y-auto modal-scroll p-4 sm:p-6 space-y-5 transition-colors border dark:border-white/10"
            >
                {/* Header */}
                <div className="flex justify-between items-center border-b dark:border-white/10 pb-3">
                    <div className="flex items-center gap-2.5">
                        <Icon className="fas fa-file-csv text-teal-700 dark:text-teal-400 text-xl" />
                        <div>
                            <h3 id="inventory-csv-modal-title" className="text-xl font-bold text-gray-900 dark:text-gray-100">
                                Inventory CSV Import & Export
                            </h3>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                Import Standard MMI-LIMS, Legacy Cleanroom, or Legacy Wafer CSV files.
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

                {/* Quick Template & Export Banner */}
                <div className="bg-teal-50 dark:bg-teal-900/20 border border-teal-200 dark:border-teal-800 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <h4 className="text-sm font-bold text-teal-900 dark:text-teal-200">
                            CSV Templates & Backup Export
                        </h4>
                        <p className="text-xs text-teal-700 dark:text-teal-300 mt-0.5">
                            Download a sample template or export all active items and lots from the current catalog.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={handleDownloadTemplate}
                            className="btn btn-secondary btn-sm flex items-center gap-1.5 text-xs"
                        >
                            <Icon className="fas fa-download" />
                            Download CSV Template
                        </button>
                        <button
                            type="button"
                            onClick={handleExportCurrent}
                            className="btn btn-secondary btn-sm flex items-center gap-1.5 text-xs"
                        >
                            <Icon className="fas fa-file-export" />
                            Export Current Inventory CSV
                        </button>
                    </div>
                </div>

                {/* Category Override Selector */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                    <div>
                        <label htmlFor="csv-category-override" className="label">
                            Major Category Override
                        </label>
                        <select
                            id="csv-category-override"
                            value={categoryOverride}
                            onChange={(e) => handleOverrideChange(e.target.value)}
                            className="select-input w-full"
                        >
                            <option value="">Auto-detect from CSV</option>
                            {INVENTORY_MAJOR_CATEGORY_LIST.map((cat) => (
                                <option key={cat.id} value={cat.id}>
                                    Force: {cat.label}
                                </option>
                            ))}
                        </select>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 pb-1">
                        Leave on auto-detect unless you want every imported row assigned to one specific inventory category.
                    </p>
                </div>

                {/* File Dropzone */}
                <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg p-6 text-center hover:border-teal-600 transition">
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".csv,text/csv"
                        onChange={handleFileChange}
                        className="hidden"
                        id="inventory-csv-file-input"
                    />
                    <label htmlFor="inventory-csv-file-input" className="cursor-pointer flex flex-col items-center">
                        <Icon className="fas fa-upload text-3xl text-gray-400 mb-2" />
                        <span className="text-sm font-medium text-gray-700 dark:text-gray-200">
                            {csvFile ? csvFile.name : 'Click to select a .csv file'}
                        </span>
                        <span className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                            {csvFile
                                ? `${(csvFile.size / 1024).toFixed(1)} KB`
                                : 'Supports UTF-8 CSV exports from SharePoint or MMI-LIMS'}
                        </span>
                    </label>
                    {csvFile && (
                        <button
                            type="button"
                            onClick={handleClearFile}
                            className="mt-3 text-xs text-red-600 dark:text-red-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                            <Icon className="fas fa-times" /> Remove file
                        </button>
                    )}
                </div>

                {fileError && (
                    <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
                        <Icon className="fas fa-exclamation-triangle shrink-0" />
                        <span>{fileError}</span>
                    </div>
                )}

                {/* Parsed Summary, Errors & Preview */}
                {parsed && (
                    <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2">
                                <span className="text-gray-500 dark:text-gray-400 font-medium">Detected Format:</span>
                                {formatMeta && (
                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-semibold border ${formatMeta.badgeClass}`}>
                                        {formatMeta.label}
                                    </span>
                                )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 font-medium">
                                <span className="bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5 rounded-full">
                                    Valid Lots: {parsed.records.length}
                                </span>
                                {parsed.errors.length > 0 && (
                                    <span className="bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 px-2.5 py-0.5 rounded-full">
                                        Errors: {parsed.errors.length}
                                    </span>
                                )}
                            </div>
                        </div>

                        {/* Validation Errors */}
                        {parsed.errors.length > 0 && (
                            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-3 space-y-1.5 max-h-40 overflow-y-auto modal-scroll text-xs">
                                <p className="font-semibold text-red-800 dark:text-red-200 flex items-center gap-1.5">
                                    <Icon className="fas fa-exclamation-circle" />
                                    Validation Errors ({parsed.errors.length} row{parsed.errors.length === 1 ? '' : 's'} skipped)
                                </p>
                                <ul className="space-y-1 text-red-700 dark:text-red-300 list-disc pl-5">
                                    {parsed.errors.map((errItem, idx) => (
                                        <li key={`err-${errItem.rowNumber}-${idx}`}>
                                            <strong>Row {errItem.rowNumber}</strong>
                                            {errItem.data?.item?.name ? ` (${errItem.data.item.name})` : ''}:{' '}
                                            {errItem.errors.join(' ')}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {/* Preview Table (first 20 rows) */}
                        {previewRows.length > 0 && (
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                                    <span>
                                        Previewing {previewRows.length} of {parsed.records.length} valid lot(s)
                                    </span>
                                </div>
                                <div
                                    tabIndex={0}
                                    role="region"
                                    aria-label="CSV import preview"
                                    className="max-h-64 overflow-auto border dark:border-white/10 rounded-lg text-xs"
                                >
                                    <table className="w-full text-left border-collapse">
                                        <thead className="bg-gray-50 dark:bg-[#0B1120] sticky top-0 border-b dark:border-white/10 text-gray-600 dark:text-gray-300">
                                            <tr>
                                                <th className="p-2">Row</th>
                                                <th className="p-2">Item Name</th>
                                                <th className="p-2">Category</th>
                                                <th className="p-2">Subcategory</th>
                                                <th className="p-2">Lot / Box</th>
                                                <th className="p-2">Active</th>
                                                <th className="p-2">Reserve</th>
                                                <th className="p-2">Location</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y dark:divide-white/10">
                                            {previewRows.map((rec) => {
                                                const catLabel =
                                                    INVENTORY_MAJOR_CATEGORIES[rec.item.major_category]?.shortLabel ||
                                                    rec.item.major_category;
                                                const lotLabel =
                                                    [rec.lot.lot_number, rec.lot.box_code].filter(Boolean).join(' / ') || '—';
                                                return (
                                                    <tr key={rec.rowNumber} className="hover:bg-teal-50/30 dark:hover:bg-teal-900/10">
                                                        <td className="p-2 font-mono text-gray-500 dark:text-gray-400">
                                                            {rec.rowNumber}
                                                        </td>
                                                        <td className="p-2 font-medium text-gray-900 dark:text-gray-100">
                                                            {rec.item.name}
                                                        </td>
                                                        <td className="p-2 text-gray-600 dark:text-gray-300">
                                                            {catLabel}
                                                        </td>
                                                        <td className="p-2 text-gray-600 dark:text-gray-400">
                                                            {rec.item.subcategory}
                                                        </td>
                                                        <td className="p-2 font-mono text-gray-600 dark:text-gray-300">
                                                            {lotLabel}
                                                        </td>
                                                        <td className="p-2 text-gray-800 dark:text-gray-200 whitespace-nowrap">
                                                            {formatQty(rec.lot.quantity_remaining, rec.item.unit)}
                                                        </td>
                                                        <td className="p-2 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                                                            {formatQty(rec.lot.reserve_quantity, rec.item.unit)}
                                                        </td>
                                                        <td className="p-2 text-gray-500 dark:text-gray-400">
                                                            {rec.lot.storage_location || '—'}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}
                    </div>
                )}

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
                        type="button"
                        onClick={handleImport}
                        disabled={isSubmitting || !parsed || parsed.records.length === 0}
                        className="btn btn-primary text-sm flex items-center gap-2 w-full sm:w-auto justify-center"
                    >
                        {isSubmitting && <Icon className="fas fa-spinner fa-spin" />}
                        {parsed?.records?.length
                            ? `Import ${parsed.records.length} Lot${parsed.records.length === 1 ? '' : 's'}`
                            : 'Import Lots'}
                    </button>
                </div>
            </div>
        </div>
    );
};

const InventoryCsvModal = ({
    isOpen,
    existingItems = [],
    defaultMajorCategory = 'cleanroom_inventory',
    onClose,
    onSuccess
}) => {
    if (!isOpen) return null;

    return (
        <InventoryCsvModalContent
            key={defaultMajorCategory}
            existingItems={existingItems}
            defaultMajorCategory={defaultMajorCategory}
            onClose={onClose}
            onSuccess={onSuccess}
        />
    );
};

export default InventoryCsvModal;
