import React, { useState, useEffect, useRef, useMemo } from 'react';
import Icon from './Icon';
import { supabase } from '../supabaseClient';
import { useToast } from '../context/useToast';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { downloadInfrastructureCsvTemplate, parseInfrastructureCsv } from '../utils/csvHelper';
import StatusBadge from './StatusBadge';
import RateCategoryBadge from './RateCategoryBadge';
import RatePricingModal from './RatePricingModal';

const QUOTA_FIELDS = [
    {
        key: 'max_hours_per_booking',
        label: 'Max Hours / Booking',
        step: '0.5',
        min: '0.5',
        helper: 'Maximum duration of a single booking (hours).',
        integer: false,
        minVal: 0.01,
        maxVal: 999.99,
        errorMessage: 'Max hours per booking must be a positive number (up to 999.99).'
    },
    {
        key: 'max_advance_days',
        label: 'Max Advance Days',
        step: '1',
        min: '1',
        helper: 'How many days ahead users can reserve.',
        integer: true,
        minVal: 1,
        maxVal: 2147483647,
        errorMessage: 'Max advance days must be a whole number of at least 1.'
    },
    {
        key: 'cooldown_minutes',
        label: 'User Cooldown (Minutes)',
        step: '1',
        min: '0',
        helper: 'Wait time before the same user can rebook this tool.',
        integer: true,
        minVal: 0,
        maxVal: 2147483647,
        errorMessage: 'User cooldown must be a whole number of 0 or more minutes.'
    },
    {
        key: 'turnaround_minutes',
        label: 'Tool Turnaround (Minutes)',
        step: '1',
        min: '0',
        helper: "Buffer gap between any two users' bookings.",
        integer: true,
        minVal: 0,
        maxVal: 2147483647,
        errorMessage: 'Tool turnaround must be a whole number of 0 or more minutes.'
    }
];

const INITIAL_SINGLE_FORM_DATA = {
    name: '',
    category: '',
    customCategory: '',
    rate_category: 'A',
    location: '',
    status: 'up',
    license_req: true,
    image_url: '',
    description: '',
    primary_responsible_id: '',
    secondary_responsible_id: '',
    max_hours_per_booking: '',
    max_advance_days: '',
    cooldown_minutes: '',
    turnaround_minutes: ''
};

const parseQuotaFields = (source) => {
    const errors = {};
    const values = {};

    for (const field of QUOTA_FIELDS) {
        const raw = source?.[field.key];
        const trimmed = raw == null ? '' : String(raw).trim();
        if (trimmed === '') {
            values[field.key] = null;
            continue;
        }
        const parsed = Number(trimmed);
        const validType = field.integer ? Number.isInteger(parsed) : Number.isFinite(parsed);
        if (!validType || parsed < field.minVal || parsed > field.maxVal) {
            errors[field.key] = field.errorMessage;
        } else {
            values[field.key] = field.integer ? parsed : Math.round(parsed * 100) / 100;
        }
    }

    return { errors, values };
};

const AddInfrastructureModal = ({
    isOpen,
    onClose,
    onSuccess,
    existingTools = [],
    defaultMode = 'single'
}) => {
    const [mode, setMode] = useState(defaultMode); // 'single' | 'bulk'
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isPricingModalOpen, setIsPricingModalOpen] = useState(false);
    const { showToast } = useToast();
    const [availableUsers, setAvailableUsers] = useState([]);

    // --- Single Item Form State ---
    const [formData, setFormData] = useState(INITIAL_SINGLE_FORM_DATA);
    const [formErrors, setFormErrors] = useState({});

    const resetSingleForm = () => {
        const defaultAdmin = availableUsers.find(u => u.access_level === 'admin');
        setFormData({
            ...INITIAL_SINGLE_FORM_DATA,
            primary_responsible_id: defaultAdmin ? defaultAdmin.id : ''
        });
        setFormErrors({});
    };

    const handleClose = () => {
        if (isSubmitting) return;
        resetSingleForm();
        onClose();
    };

    // Dialog Focus Trap & Escape handler
    const dialogRef = useDialogFocus(isOpen, handleClose);

    // Categories and locations extracted from existing tools for suggestions
    const existingCategories = useMemo(() => {
        const set = new Set(existingTools.map(t => t.category).filter(Boolean));
        return Array.from(set).sort();
    }, [existingTools]);

    const existingLocations = useMemo(() => {
        const set = new Set(existingTools.map(t => t.location).filter(Boolean));
        return Array.from(set).sort();
    }, [existingTools]);

    // Fetch users for Tool Responsible selection
    useEffect(() => {
        const fetchUsers = async () => {
            try {
                const { data, error } = await supabase
                    .from('profiles')
                    .select('id, first_name, last_name, email, phone, job_title, access_level')
                    .order('last_name');
                if (!error && data) {
                    setAvailableUsers(data);
                    // Default primary responsible to the first admin user
                    const defaultAdmin = data.find(u => u.access_level === 'admin');
                    if (defaultAdmin) {
                        setFormData(prev => ({
                            ...prev,
                            primary_responsible_id: prev.primary_responsible_id || defaultAdmin.id
                        }));
                    }
                }
            } catch (err) {
                console.error('Error fetching users for tool responsible:', err);
            }
        };
        fetchUsers();
    }, []);

    // --- Bulk CSV State ---
    const [csvFile, setCsvFile] = useState(null);
    const [csvParsed, setCsvParsed] = useState(null);
    const [csvFileError, setCsvFileError] = useState('');
    const fileInputRef = useRef(null);

    if (!isOpen) return null;

    // Handle single form input changes
    const handleInputChange = (field, value) => {
        setFormData(prev => ({ ...prev, [field]: value }));
        if (formErrors[field]) {
            setFormErrors(prev => ({ ...prev, [field]: '' }));
        }
    };

    // Validate single form
    const validateSingleForm = () => {
        const errors = {};
        const name = formData.name.trim();
        const category = formData.category === '__custom__'
            ? formData.customCategory.trim()
            : formData.category.trim();

        if (!name) {
            errors.name = 'Equipment name is required.';
        } else if (name.length < 2) {
            errors.name = 'Name must be at least 2 characters.';
        } else if (name.length > 100) {
            errors.name = 'Name cannot exceed 100 characters.';
        }

        if (!category) {
            errors.category = 'Category is required.';
        }

        if (formData.image_url) {
            const url = formData.image_url.trim();
            if (!url.startsWith('http://') && !url.startsWith('https://') && !url.startsWith('/')) {
                errors.image_url = 'Image URL must begin with http://, https://, or /';
            }
        }

        const { errors: quotaErrors } = parseQuotaFields(formData);
        Object.assign(errors, quotaErrors);

        setFormErrors(errors);
        return Object.keys(errors).length === 0;
    };

    // Submit single infrastructure item
    const handleSingleSubmit = async (e) => {
        e.preventDefault();
        if (!validateSingleForm()) return;

        setIsSubmitting(true);
        const resolvedCategory = formData.category === '__custom__'
            ? formData.customCategory.trim()
            : formData.category.trim();
        const { values: quotaValues } = parseQuotaFields(formData);

        const payload = {
            name: formData.name.trim(),
            category: resolvedCategory,
            rate_category: formData.rate_category || 'A',
            location: formData.location.trim() || null,
            status: formData.status,
            license_req: Boolean(formData.license_req),
            description: formData.description.trim() || null,
            image_url: formData.image_url.trim() || null,
            primary_responsible_id: formData.primary_responsible_id || null,
            secondary_responsible_id: formData.secondary_responsible_id || null,
            ...quotaValues
        };

        try {
            // Attempt insertion with responsible IDs, rate_category, image_url, and booking quotas
            const { data, error } = await supabase
                .from('tools')
                .insert([payload])
                .select('id, name, category, rate_category, status, location, license_req, description, image_url, primary_responsible_id, secondary_responsible_id, max_hours_per_booking, max_advance_days, cooldown_minutes, turnaround_minutes')
                .single();

            if (error) throw error;

            const primaryUser = availableUsers.find(u => u.id === data.primary_responsible_id) || null;
            const secondaryUser = availableUsers.find(u => u.id === data.secondary_responsible_id) || null;
            const enrichedData = {
                ...data,
                primary_responsible: primaryUser,
                secondary_responsible: secondaryUser
            };

            showToast(`Equipment "${data.name}" successfully created!`, 'success');
            if (onSuccess) {
                onSuccess(enrichedData);
            }
            resetSingleForm();
            onClose();
        } catch (err) {
            console.error('Error creating infrastructure:', err);
            showToast('Failed to add equipment: ' + (err.message || 'Unknown error'), 'error');
        } finally {
            setIsSubmitting(false);
        }
    };

    // Handle CSV file selection
    const handleFileChange = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setCsvFileError('');
        if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
            setCsvFileError('Please select a valid .csv file.');
            return;
        }

        setCsvFile(file);
        const reader = new FileReader();
        reader.onload = (event) => {
            const text = event.target?.result;
            if (typeof text === 'string') {
                const parsed = parseInfrastructureCsv(text, existingTools);
                setCsvParsed(parsed);
                if (parsed.error) {
                    setCsvFileError(parsed.error);
                }
            }
        };
        reader.onerror = () => {
            setCsvFileError('Failed to read file.');
        };
        reader.readAsText(file);
    };

    // Clear CSV upload
    const handleClearCsv = () => {
        setCsvFile(null);
        setCsvParsed(null);
        setCsvFileError('');
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    // Submit bulk CSV import
    const handleBulkSubmit = async () => {
        if (!csvParsed) {
            showToast('Please select a CSV file first.', 'warning');
            return;
        }

        const rowsToInsert = csvParsed.newRows && csvParsed.newRows.length !== undefined
            ? csvParsed.newRows
            : (csvParsed.validRows || []);

        if (rowsToInsert.length === 0) {
            if (csvParsed.existingRows && csvParsed.existingRows.length > 0) {
                showToast(`All ${csvParsed.existingRows.length} tool(s) in this file already exist in the database. Nothing was imported to prevent duplicates.`, 'info');
            } else {
                showToast('No valid equipment rows to import.', 'warning');
            }
            return;
        }

        setIsSubmitting(true);
        const validRows = rowsToInsert;

        try {
            const { data, error } = await supabase
                .from('tools')
                .insert(validRows)
                .select('id, name, category, rate_category, status, location, license_req, description, image_url');

            if (error) throw error;

            const protectedCount = csvParsed.existingRows?.length || 0;
            const successMsg = protectedCount > 0
                ? `Successfully imported ${data.length} new equipment item(s)! (${protectedCount} existing tool(s) were protected and skipped)`
                : `Successfully imported ${data.length} equipment item(s)!`;
            showToast(successMsg, 'success');
            if (onSuccess) {
                onSuccess(data);
            }
            onClose();
        } catch (err) {
            console.error('Error importing CSV infrastructure:', err);
            showToast('Failed to import CSV: ' + (err.message || 'Unknown error'), 'error');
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
                aria-labelledby="add-infra-title"
                tabIndex={-1}
                className="bg-white dark:bg-[#111827] rounded-xl shadow-2xl max-w-2xl w-full max-h-[92dvh] overflow-y-auto modal-scroll p-4 sm:p-6 space-y-5 transition-colors border dark:border-white/10"
            >
                {/* Header */}
                <div className="flex justify-between items-center border-b dark:border-white/10 pb-3">
                    <div className="flex items-center gap-2">
                        <Icon className="fas fa-server text-teal-700 dark:text-teal-400 text-xl" />
                        <h3 id="add-infra-title" className="text-xl font-bold text-gray-900 dark:text-gray-100">
                            Add Laboratory Infrastructure
                        </h3>
                    </div>
                    <button
                        type="button"
                        onClick={handleClose}
                        aria-label="Close dialog"
                        className="btn-icon shrink-0"
                    >
                        <Icon className="fas fa-times text-lg" />
                    </button>
                </div>

                {/* Modality Mode Tabs */}
                <div className="flex border-b border-gray-200 dark:border-white/10">
                    <button
                        type="button"
                        onClick={() => setMode('single')}
                        className={`flex items-center gap-2 py-2 px-4 text-sm font-semibold border-b-2 transition ${mode === 'single'
                            ? 'border-teal-700 text-teal-700 dark:text-teal-400 dark:border-teal-400'
                            : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
                            }`}
                    >
                        <Icon className="fas fa-plus text-xs" />
                        Single Equipment
                    </button>
                    <button
                        type="button"
                        onClick={() => setMode('bulk')}
                        className={`flex items-center gap-2 py-2 px-4 text-sm font-semibold border-b-2 transition ${mode === 'bulk'
                            ? 'border-teal-700 text-teal-700 dark:text-teal-400 dark:border-teal-400'
                            : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
                            }`}
                    >
                        <Icon className="fas fa-file-csv text-xs" />
                        Bulk CSV Import
                    </button>
                </div>

                {/* MODE 1: SINGLE EQUIPMENT FORM */}
                {mode === 'single' && (
                    <form onSubmit={handleSingleSubmit} className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Equipment Name */}
                            <div className="md:col-span-2">
                                <label htmlFor="infra-name" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Equipment Name <span className="text-red-500">*</span>
                                </label>
                                <input
                                    id="infra-name"
                                    type="text"
                                    required
                                    autoFocus
                                    placeholder="e.g. Raith EBPG 5200"
                                    value={formData.name}
                                    onChange={(e) => handleInputChange('name', e.target.value)}
                                    className={`input-field ${formErrors.name ? 'border-red-500' : ''}`}
                                />
                                {formErrors.name && (
                                    <p className="text-xs text-red-500 mt-1">{formErrors.name}</p>
                                )}
                            </div>

                            {/* Category Selection */}
                            <div>
                                <label htmlFor="infra-category" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Category <span className="text-red-500">*</span>
                                </label>
                                <select
                                    id="infra-category"
                                    value={formData.category}
                                    onChange={(e) => handleInputChange('category', e.target.value)}
                                    className={`select-input w-full ${formErrors.category ? 'border-red-500' : ''}`}
                                >
                                    <option value="">-- Select Category --</option>
                                    {existingCategories.map(cat => (
                                        <option key={cat} value={cat}>{cat}</option>
                                    ))}
                                    <option value="__custom__">+ Enter Custom Category...</option>
                                </select>
                                {formData.category === '__custom__' && (
                                    <input
                                        type="text"
                                        placeholder="New Category Name"
                                        value={formData.customCategory}
                                        onChange={(e) => handleInputChange('customCategory', e.target.value)}
                                        className="input-field mt-2 text-base sm:text-sm"
                                        autoFocus
                                    />
                                )}
                                {formErrors.category && (
                                    <p className="text-xs text-red-500 mt-1">{formErrors.category}</p>
                                )}
                            </div>

                            {/* Location */}
                            <div>
                                <label htmlFor="infra-location" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Laboratory Location
                                </label>
                                <input
                                    id="infra-location"
                                    type="text"
                                    list="locations-datalist"
                                    placeholder="e.g. Cleanroom D, Analysis Lab"
                                    value={formData.location}
                                    onChange={(e) => handleInputChange('location', e.target.value)}
                                    className="input-field"
                                />
                                <datalist id="locations-datalist">
                                    {existingLocations.map(loc => (
                                        <option key={loc} value={loc} />
                                    ))}
                                </datalist>
                            </div>

                            {/* Status */}
                            <div>
                                <label htmlFor="infra-status" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Initial Status
                                </label>
                                <select
                                    id="infra-status"
                                    value={formData.status}
                                    onChange={(e) => handleInputChange('status', e.target.value)}
                                    className="select-input w-full"
                                >
                                    <option value="up">Available (Up)</option>
                                    <option value="service">Under Maintenance (Service)</option>
                                    <option value="down">Unavailable (Down)</option>
                                </select>
                            </div>

                            {/* Rate Category */}
                            <div>
                                <label htmlFor="infra-rate-category" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 flex items-center justify-between">
                                    <span className="flex items-center gap-1.5">
                                        <span>Rate Category</span>
                                        <button
                                            type="button"
                                            onClick={() => setIsPricingModalOpen(true)}
                                            className="text-xs text-teal-700 dark:text-teal-400 hover:underline cursor-pointer font-normal normal-case"
                                        >
                                            (view rates & modes)
                                        </button>
                                    </span>
                                    <RateCategoryBadge rate={formData.rate_category} size="xs" />
                                </label>
                                <select
                                    id="infra-rate-category"
                                    value={formData.rate_category}
                                    onChange={(e) => handleInputChange('rate_category', e.target.value)}
                                    className="select-input w-full"
                                >
                                    <option value="A">Category A (Cheapest / Basic)</option>
                                    <option value="B">Category B (Standard)</option>
                                    <option value="C">Category C (Advanced)</option>
                                    <option value="D">Category D (Highest / Complex)</option>
                                </select>
                            </div>

                            {/* License Required Toggle */}
                            <div className="flex items-center pt-1 md:pt-6">
                                <label className="relative flex items-center gap-2.5 min-h-[44px] cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={formData.license_req}
                                        onChange={(e) => handleInputChange('license_req', e.target.checked)}
                                        className="w-5 h-5 shrink-0 rounded text-teal-700 focus:ring-teal-500 dark:focus:ring-teal-500 dark:ring-offset-[#111827] focus:ring-2 dark:bg-gray-700 dark:border-gray-600"
                                    />
                                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                        Require Operator License
                                    </span>
                                </label>
                            </div>

                            {/* Primary Tool Responsible */}
                            <div>
                                <label htmlFor="infra-primary-resp" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Primary Tool Responsible
                                </label>
                                <select
                                    id="infra-primary-resp"
                                    value={formData.primary_responsible_id}
                                    onChange={(e) => handleInputChange('primary_responsible_id', e.target.value)}
                                    className="select-input w-full"
                                >
                                    <option value="">-- Select Responsible (Default: Admin) --</option>
                                    {availableUsers.map(u => (
                                        <option key={u.id} value={u.id}>
                                            {`${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email} {u.job_title ? `(${u.job_title})` : ''} {u.access_level === 'admin' ? '[Admin]' : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {/* Secondary Tool Responsible */}
                            <div>
                                <label htmlFor="infra-secondary-resp" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Secondary Tool Responsible <span className="text-xs text-gray-500 font-normal">(Optional)</span>
                                </label>
                                <select
                                    id="infra-secondary-resp"
                                    value={formData.secondary_responsible_id}
                                    onChange={(e) => handleInputChange('secondary_responsible_id', e.target.value)}
                                    className="select-input w-full"
                                >
                                    <option value="">-- None --</option>
                                    {availableUsers.filter(u => u.id !== formData.primary_responsible_id).map(u => (
                                        <option key={u.id} value={u.id}>
                                            {`${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email} {u.job_title ? `(${u.job_title})` : ''} {u.access_level === 'admin' ? '[Admin]' : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {/* Booking Rules & Quotas (Optional) */}
                            <div className="md:col-span-2 space-y-3 p-3.5 bg-slate-50/80 dark:bg-[#0B1120]/40 rounded-lg border border-gray-200 dark:border-white/10">
                                <div>
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                                        <Icon className="fas fa-sliders-h text-teal-700 dark:text-teal-400 text-xs" />
                                        Booking Rules &amp; Quotas (Optional)
                                    </h4>
                                    <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                                        Leave any field blank for no limit. Admins and Tool Responsibles bypass quotas.
                                    </p>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {QUOTA_FIELDS.map((field) => {
                                        const error = formErrors[field.key];
                                        return (
                                            <div key={field.key}>
                                                <label
                                                    htmlFor={`infra-${field.key}`}
                                                    className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1"
                                                >
                                                    {field.label}
                                                </label>
                                                <input
                                                    id={`infra-${field.key}`}
                                                    type="number"
                                                    step={field.step}
                                                    min={field.min}
                                                    placeholder="No limit"
                                                    value={formData[field.key]}
                                                    onChange={(e) => handleInputChange(field.key, e.target.value)}
                                                    aria-invalid={Boolean(error)}
                                                    className={`input-field ${error ? 'border-red-500' : ''}`}
                                                />
                                                {error ? (
                                                    <p className="text-xs text-red-500 mt-1">{error}</p>
                                                ) : (
                                                    <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">{field.helper}</p>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Image URL */}
                            <div className="md:col-span-2">
                                <label htmlFor="infra-image" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Equipment Image URL <span className="text-xs text-gray-500 font-normal">(Optional)</span>
                                </label>
                                <input
                                    id="infra-image"
                                    type="text"
                                    placeholder="https://example.com/photo.jpg"
                                    value={formData.image_url}
                                    onChange={(e) => handleInputChange('image_url', e.target.value)}
                                    className={`input-field ${formErrors.image_url ? 'border-red-500' : ''}`}
                                />
                                {formErrors.image_url ? (
                                    <p className="text-xs text-red-500 mt-1">{formErrors.image_url}</p>
                                ) : (
                                    <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                                        Leave blank to use the standard placeholder icon or thumbnail pipeline.
                                    </p>
                                )}
                            </div>

                            {/* Description */}
                            <div className="md:col-span-2">
                                <label htmlFor="infra-description" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Description & Operating Notes
                                </label>
                                <textarea
                                    id="infra-description"
                                    rows="3"
                                    placeholder="Technical specifications, operating limits, or training requirements..."
                                    value={formData.description}
                                    onChange={(e) => handleInputChange('description', e.target.value)}
                                    className="input-field"
                                ></textarea>
                            </div>
                        </div>

                        {/* Modal Footer */}
                        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3 pt-4 border-t dark:border-white/10">
                            <button
                                type="button"
                                onClick={handleClose}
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
                                Add Equipment
                            </button>
                        </div>
                    </form>
                )}

                {/* MODE 2: BULK CSV IMPORT */}
                {mode === 'bulk' && (
                    <div className="space-y-4">
                        {/* Download Template Banner */}
                        <div className="bg-teal-50 dark:bg-teal-900/20 border border-teal-200 dark:border-teal-800 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <h4 className="text-sm font-bold text-teal-900 dark:text-teal-200">
                                    Standard CSV Format
                                </h4>
                                <p className="text-xs text-teal-700 dark:text-teal-300 mt-0.5">
                                    Use our pre-configured template with proper column headers and sample equipment.
                                </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => setIsPricingModalOpen(true)}
                                    className="btn btn-secondary btn-sm flex items-center gap-2 text-xs"
                                    title="View official equipment rate categories and access modes"
                                >
                                    <Icon className="fas fa-tags text-emerald-600 dark:text-emerald-400" />
                                    Rate Guide
                                </button>
                                <button
                                    type="button"
                                    onClick={() => downloadInfrastructureCsvTemplate()}
                                    className="btn btn-secondary btn-sm flex items-center gap-2 text-xs"
                                >
                                    <Icon className="fas fa-download" />
                                    Download CSV Template
                                </button>
                            </div>
                        </div>

                        {/* Upload Dropzone */}
                        <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg p-6 text-center hover:border-teal-600 transition">
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".csv,text/csv"
                                onChange={handleFileChange}
                                className="hidden"
                                id="csv-file-input"
                            />
                            <label htmlFor="csv-file-input" className="cursor-pointer flex flex-col items-center">
                                <Icon className="fas fa-upload text-3xl text-gray-400 mb-2" />
                                <span className="text-sm font-medium text-gray-700 dark:text-gray-200">
                                    {csvFile ? csvFile.name : 'Click to select CSV file'}
                                </span>
                                <span className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                                    {csvFile ? `${(csvFile.size / 1024).toFixed(1)} KB` : 'Accepts standard .csv files with UTF-8 encoding'}
                                </span>
                            </label>
                            {csvFile && (
                                <button
                                    type="button"
                                    onClick={handleClearCsv}
                                    className="mt-3 text-xs text-red-600 dark:text-red-400 hover:underline inline-flex items-center gap-1"
                                >
                                    <Icon className="fas fa-times" /> Remove file
                                </button>
                            )}
                        </div>

                        {csvFileError && (
                            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
                                <Icon className="fas fa-exclamation-triangle" />
                                <span>{csvFileError}</span>
                            </div>
                        )}

                        {/* CSV Preview Section */}
                        {csvParsed && !csvParsed.error && (
                            <div className="space-y-3">
                                <div className="flex items-center justify-between text-xs font-medium">
                                    <span className="text-gray-600 dark:text-gray-400">
                                        Total Rows Detected: <strong>{csvParsed.totalRows}</strong>
                                    </span>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 px-2 py-0.5 rounded">
                                            New: {csvParsed.newRows?.length ?? csvParsed.validRows.length}
                                        </span>
                                        {csvParsed.existingRows?.length > 0 && (
                                            <span className="bg-teal-100 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300 px-2 py-0.5 rounded flex items-center gap-1">
                                                <Icon className="fas fa-shield-alt text-[10px]" /> Already in DB (Skipped): {csvParsed.existingRows.length}
                                            </span>
                                        )}
                                        {csvParsed.invalidRows.length > 0 && (
                                            <span className="bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 px-2 py-0.5 rounded">
                                                Invalid: {csvParsed.invalidRows.length}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Preview Table */}
                                <div tabIndex={0} role="region" aria-label="CSV import preview" className="max-h-60 overflow-auto border dark:border-white/10 rounded-lg text-xs">
                                    <table className="w-full text-left border-collapse">
                                        <thead className="bg-gray-50 dark:bg-[#0B1120] sticky top-0 border-b dark:border-white/10">
                                            <tr>
                                                <th className="p-2">Name</th>
                                                <th className="p-2">Category</th>
                                                <th className="p-2">Rate</th>
                                                <th className="p-2">Location</th>
                                                <th className="p-2">Status</th>
                                                <th className="p-2">License</th>
                                                <th className="p-2">Status / Action</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y dark:divide-white/10">
                                            {(csvParsed.newRows || csvParsed.validRows).map((row, idx) => (
                                                <tr key={`valid-${idx}`} className="hover:bg-teal-50/20">
                                                    <td className="p-2 font-medium text-gray-800 dark:text-gray-200">{row.name}</td>
                                                    <td className="p-2 text-gray-600 dark:text-gray-400">{row.category}</td>
                                                    <td className="p-2"><RateCategoryBadge rate={row.rate_category} /></td>
                                                    <td className="p-2 text-gray-500 dark:text-gray-400">{row.location || '—'}</td>
                                                    <td className="p-2"><StatusBadge status={row.status} /></td>
                                                    <td className="p-2 text-gray-600 dark:text-gray-400">{row.license_req ? 'Required' : 'None'}</td>
                                                    <td className="p-2 text-green-600 font-semibold flex items-center gap-1">
                                                        <Icon className="fas fa-check-circle" /> Ready to Add
                                                    </td>
                                                </tr>
                                            ))}
                                            {csvParsed.existingRows?.map((row, idx) => (
                                                <tr key={`existing-${idx}`} className="bg-teal-50/40 dark:bg-teal-900/10 opacity-75">
                                                    <td className="p-2 font-medium text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                                                        <Icon className="fas fa-database text-teal-600 text-[10px]" />
                                                        {row.name}
                                                    </td>
                                                    <td className="p-2 text-gray-500 dark:text-gray-400">{row.category}</td>
                                                    <td className="p-2"><RateCategoryBadge rate={row.rate_category} /></td>
                                                    <td className="p-2 text-gray-500 dark:text-gray-400">{row.location || '—'}</td>
                                                    <td className="p-2"><StatusBadge status={row.status} /></td>
                                                    <td className="p-2 text-gray-500 dark:text-gray-400">{row.license_req ? 'Required' : 'None'}</td>
                                                    <td className="p-2 text-teal-700 dark:text-teal-400 font-medium flex items-center gap-1">
                                                        <Icon className="fas fa-shield-alt" /> In DB (Protected)
                                                    </td>
                                                </tr>
                                            ))}
                                            {csvParsed.invalidRows.map((inv, idx) => (
                                                <tr key={`invalid-${idx}`} className="bg-red-50/50 dark:bg-red-900/10">
                                                    <td className="p-2 font-medium text-red-900 dark:text-red-200">{inv.data.name || '(Empty name)'}</td>
                                                    <td className="p-2 text-gray-600 dark:text-gray-400">{inv.data.category || '(Empty)'}</td>
                                                    <td className="p-2"><RateCategoryBadge rate={inv.data.rate_category} /></td>
                                                    <td className="p-2 text-gray-500 dark:text-gray-400">{inv.data.location || '—'}</td>
                                                    <td className="p-2">{inv.data.status}</td>
                                                    <td className="p-2">{String(inv.data.license_req)}</td>
                                                    <td className="p-2 text-red-600 dark:text-red-400">
                                                        {inv.errors.join('; ')}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}

                        {/* Modal Footer */}
                        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3 pt-4 border-t dark:border-white/10">
                            <button
                                type="button"
                                onClick={handleClose}
                                disabled={isSubmitting}
                                className="btn btn-secondary text-sm w-full sm:w-auto justify-center"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleBulkSubmit}
                                disabled={isSubmitting || !csvParsed || (csvParsed.newRows ? csvParsed.newRows.length === 0 : csvParsed.validRows.length === 0)}
                                className="btn btn-primary text-sm flex items-center gap-2 w-full sm:w-auto justify-center"
                            >
                                {isSubmitting && <Icon className="fas fa-spinner fa-spin" />}
                                Import {(csvParsed?.newRows?.length ?? csvParsed?.validRows?.length) ? `${csvParsed?.newRows?.length ?? csvParsed.validRows.length} New Tool(s)` : ''}
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Rate & Pricing Guide Modal */}
            <RatePricingModal
                isOpen={isPricingModalOpen}
                onClose={() => setIsPricingModalOpen(false)}
            />
        </div>
    );
};

export default AddInfrastructureModal;
