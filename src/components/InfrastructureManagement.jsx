import React, { useState, useMemo, useEffect } from 'react';
import Icon from './Icon';
import StatusBadge from './StatusBadge';
import RateCategoryBadge from './RateCategoryBadge';
import RatePricingModal from './RatePricingModal';
import ConfirmModal from './ConfirmModal';
import { supabase } from '../supabaseClient';
import { useToast } from '../context/useToast';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { downloadInfrastructureCsvTemplate } from '../utils/csvHelper';

const toolImages = import.meta.glob('../assets/tool_thumbnails/*.{jpg,webp,avif}', { eager: true, import: 'default' });
const getToolImage = (id, width = 256, extension = 'jpg') =>
    toolImages[`../assets/tool_thumbnails/${id}-${width}.${extension}`] || null;

const infraCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const statusRank = { up: 1, service: 2, down: 3 };

const statusTheme = {
    up: {
        dot: 'bg-emerald-500',
        pill: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200',
        border: 'border-l-emerald-500'
    },
    service: {
        dot: 'bg-amber-500',
        pill: 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-200',
        border: 'border-l-amber-500'
    },
    down: {
        dot: 'bg-red-500',
        pill: 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/70 text-red-800 dark:text-red-200',
        border: 'border-l-red-500'
    }
};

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

const formatQuotaInputValue = (value) => {
    if (value == null || value === '') return '';
    const num = Number(value);
    return Number.isFinite(num) ? String(num) : '';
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

const getToolRulePills = (tool) => {
    if (!tool) return [];
    const pills = [];
    const maxHours = tool.max_hours_per_booking != null ? Number(tool.max_hours_per_booking) : null;
    const maxAdvance = tool.max_advance_days != null ? Number(tool.max_advance_days) : null;
    const cooldown = tool.cooldown_minutes != null ? Number(tool.cooldown_minutes) : null;
    const turnaround = tool.turnaround_minutes != null ? Number(tool.turnaround_minutes) : null;

    if (maxHours != null && Number.isFinite(maxHours) && maxHours > 0) {
        pills.push({
            key: 'max_hours_per_booking',
            label: `Max ${maxHours}h`,
            title: `Maximum ${maxHours} hours per booking`
        });
    }
    if (maxAdvance != null && Number.isFinite(maxAdvance) && maxAdvance >= 1) {
        pills.push({
            key: 'max_advance_days',
            label: `${maxAdvance}d ahead`,
            title: `Bookable up to ${maxAdvance} days in advance`
        });
    }
    if (cooldown != null && Number.isFinite(cooldown) && cooldown > 0) {
        pills.push({
            key: 'cooldown_minutes',
            label: `${cooldown}m cooldown`,
            title: `${cooldown} min per-user cooldown between bookings`
        });
    }
    if (turnaround != null && Number.isFinite(turnaround) && turnaround > 0) {
        pills.push({
            key: 'turnaround_minutes',
            label: `${turnaround}m turnaround`,
            title: `${turnaround} min turnaround buffer between bookings`
        });
    }
    return pills;
};

const ToolThumbnail = ({ tool, sizeClass = 'w-11 h-11' }) => {
    const staticImg = getToolImage(tool.id);
    if (tool.image_url) {
        return (
            <div className={`${sizeClass} rounded-lg bg-gray-100 dark:bg-[#111827] border dark:border-white/10 flex items-center justify-center shrink-0 overflow-hidden`}>
                <img src={tool.image_url} alt={tool.name} className="w-full h-full object-cover" loading="lazy" decoding="async" />
            </div>
        );
    }
    if (staticImg) {
        return (
            <div className={`${sizeClass} rounded-lg bg-gray-100 dark:bg-[#111827] border dark:border-white/10 flex items-center justify-center shrink-0 overflow-hidden`}>
                <picture className="w-full h-full">
                    <source type="image/avif" srcSet={`${getToolImage(tool.id, 256, 'avif')} 1x, ${getToolImage(tool.id, 512, 'avif')} 2x`} />
                    <source type="image/webp" srcSet={`${getToolImage(tool.id, 256, 'webp')} 1x, ${getToolImage(tool.id, 512, 'webp')} 2x`} />
                    <img src={staticImg} srcSet={`${getToolImage(tool.id, 256)} 1x, ${getToolImage(tool.id, 512)} 2x`} alt={tool.name} className="w-full h-full object-cover" loading="lazy" decoding="async" />
                </picture>
            </div>
        );
    }
    return (
        <div className={`${sizeClass} rounded-lg bg-gray-100 dark:bg-[#111827] border dark:border-white/10 flex items-center justify-center shrink-0`}>
            <Icon className="fas fa-camera text-gray-400 text-sm" />
        </div>
    );
};

const SortIcon = ({ active, direction }) => {
    if (!active) {
        return <Icon className="fas fa-sort text-[11px] text-gray-400 opacity-60 group-hover:opacity-100 shrink-0" />;
    }
    return (
        <Icon
            className={`fas ${direction === 'asc' ? 'fa-sort-up' : 'fa-sort-down'} text-[11px] text-teal-700 dark:text-teal-400 shrink-0`}
        />
    );
};

const InfrastructureManagement = ({
    tools = [],
    onStatusChange,
    onToolsChange,
    onOpenAddModal
}) => {
    const [searchQuery, setSearchQuery] = useState('');
    const [filterCategory, setFilterCategory] = useState('All');
    const [filterRateCategory, setFilterRateCategory] = useState('All');
    const [filterStatus, setFilterStatus] = useState('All');
    const [filterLicense, setFilterLicense] = useState('All');
    const [sortKey, setSortKey] = useState('id');
    const [sortDir, setSortDir] = useState('asc');
    const [sortAnnouncement, setSortAnnouncement] = useState('');
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

    const [isPricingModalOpen, setIsPricingModalOpen] = useState(false);
    const [isSyncGuideOpen, setIsSyncGuideOpen] = useState(false);
    const [syncGuideToolId, setSyncGuideToolId] = useState('');
    const [editingTool, setEditingTool] = useState(null);
    const [editErrors, setEditErrors] = useState({});
    const [isSavingEdit, setIsSavingEdit] = useState(false);
    const [toolToDelete, setToolToDelete] = useState(null);
    const [deletingToolId, setDeletingToolId] = useState(null);
    const [availableUsers, setAvailableUsers] = useState([]);
    const { showToast } = useToast();
    const syncGuideDialogRef = useDialogFocus(isSyncGuideOpen, () => setIsSyncGuideOpen(false));
    const closeEditModal = () => {
        if (isSavingEdit) return;
        setEditingTool(null);
        setEditErrors({});
    };
    const editDialogRef = useDialogFocus(Boolean(editingTool), closeEditModal);

    const openEditModal = (tool) => {
        setEditErrors({});
        setEditingTool({
            ...tool,
            max_hours_per_booking: formatQuotaInputValue(tool.max_hours_per_booking),
            max_advance_days: formatQuotaInputValue(tool.max_advance_days),
            cooldown_minutes: formatQuotaInputValue(tool.cooldown_minutes),
            turnaround_minutes: formatQuotaInputValue(tool.turnaround_minutes)
        });
    };

    // Fetch users for Tool Responsible assignment dropdown
    useEffect(() => {
        const fetchUsers = async () => {
            try {
                const { data, error } = await supabase
                    .from('profiles')
                    .select('id, first_name, last_name, email, phone, job_title, access_level')
                    .order('last_name');
                if (!error && data) {
                    setAvailableUsers(data);
                }
            } catch (err) {
                console.error('Error fetching users for tool responsible:', err);
            }
        };
        fetchUsers();
    }, []);

    // Categories
    const categories = useMemo(() => {
        const cats = new Set(tools.map(t => t.category).filter(Boolean));
        return ['All', ...Array.from(cats).sort()];
    }, [tools]);

    // Statistics
    const stats = useMemo(() => {
        const total = tools.length;
        const up = tools.filter(t => t.status === 'up').length;
        const service = tools.filter(t => t.status === 'service').length;
        const down = tools.filter(t => t.status === 'down').length;
        const licenseReq = tools.filter(t => t.license_req).length;
        return { total, up, service, down, licenseReq, openAccess: total - licenseReq };
    }, [tools]);

    // Filtered & sorted tools
    const filteredTools = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return tools.filter(tool => {
            const matchesCat = filterCategory === 'All' || tool.category === filterCategory;
            const matchesStatus = filterStatus === 'All' || tool.status === filterStatus;
            const matchesRate = filterRateCategory === 'All' || (tool.rate_category || 'A') === filterRateCategory;
            const matchesLicense =
                filterLicense === 'All' ||
                (filterLicense === 'required' ? Boolean(tool.license_req) : !tool.license_req);
            const matchesQuery = !q ||
                tool.name.toLowerCase().includes(q) ||
                String(tool.id).includes(q) ||
                (tool.location && tool.location.toLowerCase().includes(q)) ||
                (tool.description && tool.description.toLowerCase().includes(q));
            return matchesCat && matchesStatus && matchesRate && matchesLicense && matchesQuery;
        });
    }, [tools, filterCategory, filterRateCategory, filterStatus, filterLicense, searchQuery]);

    const sortedTools = useMemo(() => {
        const factor = sortDir === 'asc' ? 1 : -1;
        return [...filteredTools].sort((a, b) => {
            let cmp = 0;
            if (sortKey === 'id') {
                cmp = (Number(a.id) || 0) - (Number(b.id) || 0);
            } else if (sortKey === 'name') {
                cmp = infraCollator.compare(a.name || '', b.name || '');
            } else if (sortKey === 'category') {
                cmp = infraCollator.compare(a.category || '', b.category || '') || infraCollator.compare(a.rate_category || 'A', b.rate_category || 'A');
            } else if (sortKey === 'location') {
                cmp = infraCollator.compare(a.location || '', b.location || '');
            } else if (sortKey === 'status') {
                cmp = (statusRank[a.status] || 99) - (statusRank[b.status] || 99);
            }
            if (cmp !== 0) return factor * cmp;
            return (Number(a.id) || 0) - (Number(b.id) || 0);
        });
    }, [filteredTools, sortKey, sortDir]);

    const handleSortColumn = (key, label) => {
        const nextDir = sortKey === key ? (sortDir === 'asc' ? 'desc' : 'asc') : 'asc';
        setSortKey(key);
        setSortDir(nextDir);
        setSortAnnouncement(`Sorted by ${label}, ${nextDir === 'asc' ? 'ascending' : 'descending'}, ${filteredTools.length} instruments`);
    };

    const clearAllFilters = () => {
        setSearchQuery('');
        setFilterCategory('All');
        setFilterRateCategory('All');
        setFilterStatus('All');
        setFilterLicense('All');
    };

    const hasActiveFilters = Boolean(
        searchQuery.trim() ||
        filterCategory !== 'All' ||
        filterRateCategory !== 'All' ||
        filterStatus !== 'All' ||
        filterLicense !== 'All'
    );

    const secondaryFilterCount = [
        filterCategory !== 'All',
        filterRateCategory !== 'All',
        filterStatus !== 'All',
        filterLicense !== 'All'
    ].filter(Boolean).length;

    // Save edited metadata
    const handleSaveEdit = async (e) => {
        e.preventDefault();
        if (!editingTool) return;

        const syncEnabled = Boolean(editingTool.ms_bookings_sync_enabled);
        const bookingsEmail = editingTool.ms_bookings_email?.trim() || null;
        if (syncEnabled && !bookingsEmail) {
            showToast('Microsoft Bookings Page SMTP Address is required when sync is enabled.', 'error');
            return;
        }

        const { errors: quotaErrors, values: quotaValues } = parseQuotaFields(editingTool);
        if (Object.keys(quotaErrors).length > 0) {
            setEditErrors(quotaErrors);
            showToast(Object.values(quotaErrors)[0], 'error');
            return;
        }
        setEditErrors({});

        setIsSavingEdit(true);
        const updates = {
            name: editingTool.name.trim(),
            category: editingTool.category.trim(),
            rate_category: editingTool.rate_category || 'A',
            location: editingTool.location?.trim() || null,
            license_req: Boolean(editingTool.license_req),
            description: editingTool.description?.trim() || null,
            image_url: editingTool.image_url?.trim() || null,
            primary_responsible_id: editingTool.primary_responsible_id || null,
            secondary_responsible_id: editingTool.secondary_responsible_id || null,
            ms_bookings_sync_enabled: syncEnabled,
            ms_bookings_email: bookingsEmail,
            ms_bookings_service_id: editingTool.ms_bookings_service_id?.trim() || null,
            ...quotaValues
        };

        try {
            let { data, error } = await supabase
                .from('tools')
                .update(updates)
                .eq('id', editingTool.id)
                .select('id, name, category, rate_category, status, location, license_req, description, image_url, primary_responsible_id, secondary_responsible_id, ms_bookings_email, ms_bookings_service_id, ms_bookings_sync_enabled, max_hours_per_booking, max_advance_days, cooldown_minutes, turnaround_minutes')
                .single();

            // Fallback if newly added columns not yet applied on DB
            if (error && error.message) {
                const legacyUpdates = { ...updates };
                delete legacyUpdates.ms_bookings_sync_enabled;
                delete legacyUpdates.ms_bookings_email;
                delete legacyUpdates.ms_bookings_service_id;
                delete legacyUpdates.primary_responsible_id;
                delete legacyUpdates.secondary_responsible_id;
                delete legacyUpdates.image_url;
                delete legacyUpdates.rate_category;
                delete legacyUpdates.max_hours_per_booking;
                delete legacyUpdates.max_advance_days;
                delete legacyUpdates.cooldown_minutes;
                delete legacyUpdates.turnaround_minutes;
                const retry = await supabase
                    .from('tools')
                    .update(legacyUpdates)
                    .eq('id', editingTool.id)
                    .select('id, name, category, status, location, license_req, description')
                    .single();
                data = retry.data;
                error = retry.error;
            }

            if (error) throw error;

            const primaryUser = availableUsers.find(u => u.id === updates.primary_responsible_id) || null;
            const secondaryUser = availableUsers.find(u => u.id === updates.secondary_responsible_id) || null;

            const enrichedTool = {
                ...data,
                primary_responsible: primaryUser,
                secondary_responsible: secondaryUser
            };

            showToast(`Updated "${data.name}" successfully!`, 'success');
            if (onToolsChange) {
                onToolsChange(prev => prev.map(t => t.id === data.id ? { ...t, ...enrichedTool } : t));
            }
            setEditingTool(null);
            setEditErrors({});
        } catch (err) {
            console.error('Error updating tool metadata:', err);
            showToast('Failed to update equipment: ' + (err.message || 'Unknown error'), 'error');
        } finally {
            setIsSavingEdit(false);
        }
    };

    // Decommission / Delete tool via ConfirmModal
    const handleConfirmDeleteTool = async () => {
        if (!toolToDelete) return;
        const tool = toolToDelete;
        setDeletingToolId(tool.id);
        try {
            const { error } = await supabase
                .from('tools')
                .delete()
                .eq('id', tool.id);

            if (error) throw error;

            showToast(`Equipment "${tool.name}" removed successfully.`, 'success');
            if (onToolsChange) {
                onToolsChange(prev => prev.filter(t => t.id !== tool.id));
            }
            setToolToDelete(null);
        } catch (err) {
            console.error('Error deleting equipment:', err);
            showToast('Failed to remove equipment: ' + (err.message || 'Unknown error'), 'error');
        } finally {
            setDeletingToolId(null);
        }
    };

    const syncedTools = useMemo(
        () => tools.filter(t => t.ms_bookings_sync_enabled && t.ms_bookings_email),
        [tools]
    );

    const openSyncGuide = (tool = null) => {
        setSyncGuideToolId(tool?.id ? String(tool.id) : (syncedTools[0]?.id ? String(syncedTools[0].id) : ''));
        setIsSyncGuideOpen(true);
    };

    const copySnippet = async (label, value) => {
        try {
            await navigator.clipboard.writeText(value);
            showToast(`${label} copied to clipboard.`, 'success');
        } catch {
            showToast(`Could not copy automatically. Please select and copy ${label} manually.`, 'info');
        }
    };

    const supabaseBaseUrl = (import.meta.env.VITE_SUPABASE_URL || 'https://YOUR-PROJECT.supabase.co').replace(/\/+$/, '');
    const syncEndpointUrl = `${supabaseBaseUrl}/functions/v1/ms-bookings-sync`;
    const activeGuideTool = syncedTools.find(t => String(t.id) === String(syncGuideToolId)) || syncedTools[0] || null;
    const guideBookingsEmail = activeGuideTool?.ms_bookings_email || 'RaithSystem@your-org.edu';

    return (
        <div className="space-y-5">
            {/* Page Header */}
            <header className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0 border border-teal-100 dark:border-teal-800/60">
                        <Icon className="fas fa-server text-lg" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100 tracking-tight">
                            Infrastructure Management
                        </h1>
                        <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 mt-0.5">
                            Configure laboratory equipment, assign designated Tool Responsibles, and manage operational statuses.
                        </p>
                    </div>
                </div>
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => openSyncGuide()}
                        className="btn btn-secondary btn-sm flex items-center justify-center gap-1.5"
                        title="Configure two-way Microsoft Bookings sync via Power Automate"
                    >
                        <Icon className="fas fa-sync-alt text-indigo-600 dark:text-indigo-400" />
                        MS Bookings Sync
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsPricingModalOpen(true)}
                        className="btn btn-secondary btn-sm flex items-center justify-center gap-1.5"
                        title="View official equipment rate categories and access modes"
                    >
                        <Icon className="fas fa-tags text-emerald-600 dark:text-emerald-400" />
                        Rate Guide
                    </button>
                    <button
                        type="button"
                        onClick={() => downloadInfrastructureCsvTemplate()}
                        className="btn btn-secondary btn-sm flex items-center justify-center gap-1.5"
                        title="Download CSV Template"
                    >
                        <Icon className="fas fa-download" />
                        CSV Template
                    </button>
                    <button
                        type="button"
                        onClick={() => onOpenAddModal('bulk')}
                        className="btn btn-secondary btn-sm flex items-center justify-center gap-1.5"
                    >
                        <Icon className="fas fa-file-csv" />
                        Bulk Import CSV
                    </button>
                    <button
                        type="button"
                        onClick={() => onOpenAddModal('single')}
                        className="btn btn-primary btn-sm col-span-2 sm:col-span-1 flex items-center justify-center gap-1.5"
                    >
                        <Icon className="fas fa-plus" />
                        Add Equipment
                    </button>
                </div>
            </header>

            {/* Interactive 6-Card Metric KPI Filter Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <button
                    type="button"
                    aria-pressed={filterStatus === 'All' && filterLicense === 'All'}
                    onClick={() => { setFilterStatus('All'); setFilterLicense('All'); }}
                    className={`card p-3 text-left transition-all cursor-pointer border-l-4 border-l-slate-400 ${
                        filterStatus === 'All' && filterLicense === 'All' ? 'ring-2 ring-teal-500/25' : 'hover:shadow-md'
                    }`}
                >
                    <span className="text-xs text-gray-500 dark:text-gray-400 font-medium block">Total Equipment</span>
                    <span className="text-xl font-bold text-gray-900 dark:text-gray-100 block mt-1 tabular-nums">{stats.total}</span>
                </button>
                <button
                    type="button"
                    aria-pressed={filterStatus === 'up'}
                    onClick={() => setFilterStatus(prev => prev === 'up' ? 'All' : 'up')}
                    className={`card p-3 text-left transition-all cursor-pointer border-l-4 border-l-emerald-500 ${
                        filterStatus === 'up' ? 'ring-2 ring-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-900/10' : 'hover:shadow-md'
                    }`}
                >
                    <span className="text-xs text-gray-500 dark:text-gray-400 font-medium block">Operational (Up)</span>
                    <span className="text-xl font-bold text-emerald-600 dark:text-emerald-400 block mt-1 tabular-nums">{stats.up}</span>
                </button>
                <button
                    type="button"
                    aria-pressed={filterStatus === 'service'}
                    onClick={() => setFilterStatus(prev => prev === 'service' ? 'All' : 'service')}
                    className={`card p-3 text-left transition-all cursor-pointer border-l-4 border-l-amber-500 ${
                        filterStatus === 'service' ? 'ring-2 ring-amber-500/40 bg-amber-50/40 dark:bg-amber-900/10' : 'hover:shadow-md'
                    }`}
                >
                    <span className="text-xs text-gray-500 dark:text-gray-400 font-medium block">In Service</span>
                    <span className="text-xl font-bold text-amber-600 dark:text-amber-400 block mt-1 tabular-nums">{stats.service}</span>
                </button>
                <button
                    type="button"
                    aria-pressed={filterStatus === 'down'}
                    onClick={() => setFilterStatus(prev => prev === 'down' ? 'All' : 'down')}
                    className={`card p-3 text-left transition-all cursor-pointer border-l-4 border-l-red-500 ${
                        filterStatus === 'down' ? 'ring-2 ring-red-500/40 bg-red-50/40 dark:bg-red-900/10' : 'hover:shadow-md'
                    }`}
                >
                    <span className="text-xs text-gray-500 dark:text-gray-400 font-medium block">Offline (Down)</span>
                    <span className="text-xl font-bold text-red-600 dark:text-red-400 block mt-1 tabular-nums">{stats.down}</span>
                </button>
                <button
                    type="button"
                    aria-pressed={filterLicense === 'required'}
                    onClick={() => setFilterLicense(prev => prev === 'required' ? 'All' : 'required')}
                    className={`card p-3 text-left transition-all cursor-pointer border-l-4 border-l-teal-600 ${
                        filterLicense === 'required' ? 'ring-2 ring-teal-500/40 bg-teal-50/40 dark:bg-teal-900/10' : 'hover:shadow-md'
                    }`}
                >
                    <span className="text-xs text-gray-500 dark:text-gray-400 font-medium block">License Required</span>
                    <span className="text-xl font-bold text-teal-700 dark:text-teal-400 block mt-1 tabular-nums">{stats.licenseReq}</span>
                </button>
                <button
                    type="button"
                    aria-pressed={filterLicense === 'open'}
                    onClick={() => setFilterLicense(prev => prev === 'open' ? 'All' : 'open')}
                    className={`card p-3 text-left transition-all cursor-pointer border-l-4 border-l-purple-500 ${
                        filterLicense === 'open' ? 'ring-2 ring-purple-500/40 bg-purple-50/40 dark:bg-purple-900/10' : 'hover:shadow-md'
                    }`}
                >
                    <span className="text-xs text-gray-500 dark:text-gray-400 font-medium block">Open Access</span>
                    <span className="text-xl font-bold text-purple-600 dark:text-purple-400 block mt-1 tabular-nums">{stats.openAccess}</span>
                </button>
            </div>

            {/* Search & Filter Toolbar */}
            <section aria-label="Infrastructure filters" className="card p-4 space-y-3">
                <div className="flex flex-col md:flex-row gap-3">
                    <div className="flex-1 min-w-0">
                        <div className="relative">
                            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-gray-400">
                                <Icon className="fas fa-search text-xs" />
                            </span>
                            <input
                                type="search"
                                placeholder="Search equipment by name, ID, location, or notes..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="input-field pl-9 pr-9"
                                aria-label="Search equipment"
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    aria-label="Clear equipment search"
                                    className="absolute inset-y-0 right-1.5 my-auto w-8 h-8 flex items-center justify-center rounded-md text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 cursor-pointer"
                                >
                                    <Icon className="fas fa-times text-xs" />
                                </button>
                            )}
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => setMobileFiltersOpen(prev => !prev)}
                        aria-expanded={mobileFiltersOpen}
                        className="md:hidden btn btn-secondary btn-sm flex items-center justify-between gap-2 w-full"
                    >
                        <span className="flex items-center gap-1.5">
                            <Icon className="fas fa-sliders-h text-xs" />
                            <span>Filters</span>
                            {secondaryFilterCount > 0 && (
                                <span className="bg-[#0F766E] dark:bg-teal-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                                    {secondaryFilterCount}
                                </span>
                            )}
                        </span>
                        <Icon className={`fas ${mobileFiltersOpen ? 'fa-chevron-up' : 'fa-chevron-down'} text-xs`} />
                    </button>

                    <div className={`${mobileFiltersOpen ? 'grid' : 'hidden'} md:grid grid-cols-1 sm:grid-cols-2 lg:flex gap-2 shrink-0`}>
                        <select
                            value={filterCategory}
                            onChange={(e) => setFilterCategory(e.target.value)}
                            className="select-input w-full lg:w-auto"
                            aria-label="Filter by category"
                        >
                            {categories.map(cat => (
                                <option key={cat} value={cat}>{cat === 'All' ? 'All Categories' : cat}</option>
                            ))}
                        </select>
                        <select
                            value={filterRateCategory}
                            onChange={(e) => setFilterRateCategory(e.target.value)}
                            className="select-input w-full lg:w-auto"
                            aria-label="Filter by rate category"
                        >
                            <option value="All">All Rates (A–D)</option>
                            <option value="A">Rate A</option>
                            <option value="B">Rate B</option>
                            <option value="C">Rate C</option>
                            <option value="D">Rate D</option>
                        </select>
                        <select
                            value={filterStatus}
                            onChange={(e) => setFilterStatus(e.target.value)}
                            className="select-input w-full lg:w-auto"
                            aria-label="Filter by status"
                        >
                            <option value="All">All Statuses</option>
                            <option value="up">Available (Up)</option>
                            <option value="service">In Service</option>
                            <option value="down">Unavailable (Down)</option>
                        </select>
                        <select
                            value={filterLicense}
                            onChange={(e) => setFilterLicense(e.target.value)}
                            className="select-input w-full lg:w-auto"
                            aria-label="Filter by license requirement"
                        >
                            <option value="All">All Access Modes</option>
                            <option value="required">License Required</option>
                            <option value="open">Open Access</option>
                        </select>
                    </div>
                </div>

                {/* Active filter chips & result count */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">
                    <span role="status" className="tabular-nums font-medium">
                        Showing {sortedTools.length} of {tools.length} instruments
                    </span>
                    {hasActiveFilters && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            {filterCategory !== 'All' && (
                                <button
                                    type="button"
                                    onClick={() => setFilterCategory('All')}
                                    className="inline-flex items-center gap-1 min-h-[28px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 cursor-pointer"
                                >
                                    <span>Category: {filterCategory}</span>
                                    <Icon className="fas fa-times text-[10px]" />
                                </button>
                            )}
                            {filterRateCategory !== 'All' && (
                                <button
                                    type="button"
                                    onClick={() => setFilterRateCategory('All')}
                                    className="inline-flex items-center gap-1 min-h-[28px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 cursor-pointer"
                                >
                                    <span>Rate: {filterRateCategory}</span>
                                    <Icon className="fas fa-times text-[10px]" />
                                </button>
                            )}
                            {filterStatus !== 'All' && (
                                <button
                                    type="button"
                                    onClick={() => setFilterStatus('All')}
                                    className="inline-flex items-center gap-1 min-h-[28px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 cursor-pointer"
                                >
                                    <span>Status: {filterStatus}</span>
                                    <Icon className="fas fa-times text-[10px]" />
                                </button>
                            )}
                            {filterLicense !== 'All' && (
                                <button
                                    type="button"
                                    onClick={() => setFilterLicense('All')}
                                    className="inline-flex items-center gap-1 min-h-[28px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 cursor-pointer"
                                >
                                    <span>Access: {filterLicense === 'required' ? 'License Required' : 'Open Access'}</span>
                                    <Icon className="fas fa-times text-[10px]" />
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={clearAllFilters}
                                className="text-teal-700 dark:text-teal-400 hover:underline font-semibold ml-1 cursor-pointer"
                            >
                                Clear filters
                            </button>
                        </div>
                    )}
                </div>
            </section>

            {/* Equipment Cards (Mobile) & Table (Desktop) */}
            <div className="card p-0 overflow-hidden">
                <span role="status" className="sr-only">{sortAnnouncement}</span>

                {/* Mobile Equipment Cards (< lg) */}
                <div className="lg:hidden divide-y dark:divide-white/10">
                    {sortedTools.map(tool => {
                        const resp = tool.primary_responsible;
                        const secResp = tool.secondary_responsible;
                        const respName = resp ? `${resp.first_name || ''} ${resp.last_name || ''}`.trim() : 'Lab Administrator';
                        const secRespName = secResp ? `${secResp.first_name || ''} ${secResp.last_name || ''}`.trim() : '';
                        const theme = statusTheme[tool.status] || statusTheme.up;
                        const rulePills = getToolRulePills(tool);

                        return (
                            <div key={tool.id} className={`p-4 space-y-3 text-sm border-l-4 ${theme.border}`}>
                                <div className="flex items-start gap-3">
                                    <ToolThumbnail tool={tool} sizeClass="w-12 h-12" />
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="font-bold text-gray-900 dark:text-gray-100 break-words">
                                                {tool.name}{' '}
                                                <span className="font-mono text-xs font-normal text-gray-500 dark:text-gray-400">#{tool.id}</span>
                                            </div>
                                            <StatusBadge status={tool.status} />
                                        </div>
                                        {tool.description && (
                                            <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2">
                                                {tool.description}
                                            </p>
                                        )}
                                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                            <span className="bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300 px-2 py-0.5 rounded text-xs font-semibold">
                                                {tool.category}
                                            </span>
                                            <RateCategoryBadge rate={tool.rate_category} />
                                            {rulePills.map(pill => (
                                                <span
                                                    key={pill.key}
                                                    title={pill.title}
                                                    className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-amber-50 dark:bg-amber-900/25 text-amber-800 dark:text-amber-200 border border-amber-200/80 dark:border-amber-800/60"
                                                >
                                                    {pill.label}
                                                </span>
                                            ))}
                                            {tool.ms_bookings_sync_enabled && tool.ms_bookings_email && (
                                                <button
                                                    type="button"
                                                    onClick={() => openSyncGuide(tool)}
                                                    className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded text-xs font-semibold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 cursor-pointer"
                                                    title={`Synced with Microsoft Bookings (${tool.ms_bookings_email})`}
                                                >
                                                    <Icon className="fas fa-sync-alt text-[10px]" />
                                                    MS Bookings Sync
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-gray-600 dark:text-gray-300 bg-gray-50/80 dark:bg-[#0B1120]/40 p-3 rounded-lg border dark:border-white/10/70">
                                    <div className="min-w-0">
                                        <span className="text-gray-500 dark:text-gray-400 block">Tool Responsible</span>
                                        <div className="font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-1 mt-0.5">
                                            <Icon className="fas fa-user-shield text-teal-700 dark:text-teal-400 text-[11px] shrink-0" />
                                            <span className="break-words">{respName}</span>
                                        </div>
                                        {resp?.email && (
                                            <div className="text-gray-500 dark:text-gray-400 break-all mt-0.5">
                                                {resp.email}
                                            </div>
                                        )}
                                        {secRespName && (
                                            <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                                                Backup: {secRespName}
                                            </div>
                                        )}
                                    </div>
                                    <div className="space-y-1">
                                        <div>
                                            <span className="text-gray-500 dark:text-gray-400">Location: </span>
                                            <span className="text-gray-800 dark:text-gray-200 font-medium">
                                                {tool.location || <span className="text-gray-400 italic font-normal">Unassigned</span>}
                                            </span>
                                        </div>
                                        <div>
                                            <span className="text-gray-500 dark:text-gray-400">License: </span>
                                            {tool.license_req ? (
                                                <span className="text-teal-700 dark:text-teal-400 font-medium inline-flex items-center gap-1">
                                                    <Icon className="fas fa-check-circle" /> Required
                                                </span>
                                            ) : (
                                                <span className="text-green-600 dark:text-green-400 font-medium">
                                                    Open Access
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <div>
                                    <label
                                        htmlFor={`mobile-status-${tool.id}`}
                                        className="block text-xs font-semibold text-gray-600 dark:text-gray-400"
                                    >
                                        Operational Status
                                    </label>
                                    <select
                                        id={`mobile-status-${tool.id}`}
                                        aria-label={`Status for ${tool.name}`}
                                        value={tool.status}
                                        onChange={(e) => onStatusChange(tool.id, e.target.value)}
                                        className="select-input w-full mt-1"
                                    >
                                        <option value="up">Up</option>
                                        <option value="service">Service</option>
                                        <option value="down">Down</option>
                                    </select>
                                </div>

                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => openEditModal(tool)}
                                        className="btn btn-secondary btn-sm min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5"
                                    >
                                        <Icon className="fas fa-edit" />
                                        Edit
                                    </button>
                                    <button
                                        type="button"
                                        disabled={deletingToolId === tool.id}
                                        onClick={() => setToolToDelete(tool)}
                                        className="btn btn-outline-danger btn-sm min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5"
                                    >
                                        <Icon className="fas fa-trash" />
                                        Delete
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                    {sortedTools.length === 0 && (
                        <div className="p-8 text-center text-gray-500 dark:text-gray-400 space-y-2">
                            <p>No laboratory infrastructure matches the selected criteria.</p>
                            {hasActiveFilters && (
                                <button type="button" onClick={clearAllFilters} className="btn btn-secondary btn-sm">
                                    Clear filters
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {/* Desktop Equipment Table (lg+) */}
                <div className="hidden lg:block overflow-x-auto" tabIndex={0} role="region" aria-label="Laboratory infrastructure table">
                    <table className="w-full text-left border-separate border-spacing-0 text-sm">
                        <caption className="sr-only">Laboratory infrastructure inventory</caption>
                        <thead className="bg-gray-50 dark:bg-[#0B1120] sticky top-0 z-10">
                            <tr>
                                <th
                                    scope="col"
                                    aria-sort={sortKey === 'id' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                                    className="border-b dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-gray-300"
                                >
                                    <button
                                        type="button"
                                        onClick={() => handleSortColumn('id', 'ID')}
                                        className="group w-full min-h-[40px] px-3 py-2.5 flex items-center gap-1.5 text-left hover:bg-gray-100/80 dark:hover:bg-[#161F33]/70 transition-colors cursor-pointer"
                                    >
                                        <span>ID</span>
                                        <SortIcon active={sortKey === 'id'} direction={sortDir} />
                                    </button>
                                </th>
                                <th
                                    scope="col"
                                    aria-sort={sortKey === 'name' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                                    className="border-b dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-gray-300"
                                >
                                    <button
                                        type="button"
                                        onClick={() => handleSortColumn('name', 'Equipment')}
                                        className="group w-full min-h-[40px] px-3 py-2.5 flex items-center gap-1.5 text-left hover:bg-gray-100/80 dark:hover:bg-[#161F33]/70 transition-colors cursor-pointer"
                                    >
                                        <span>Equipment</span>
                                        <SortIcon active={sortKey === 'name'} direction={sortDir} />
                                    </button>
                                </th>
                                <th
                                    scope="col"
                                    aria-sort={sortKey === 'category' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                                    className="border-b dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-gray-300"
                                >
                                    <button
                                        type="button"
                                        onClick={() => handleSortColumn('category', 'Category & Rate')}
                                        className="group w-full min-h-[40px] px-3 py-2.5 flex items-center gap-1.5 text-left hover:bg-gray-100/80 dark:hover:bg-[#161F33]/70 transition-colors cursor-pointer"
                                    >
                                        <span>Category &amp; Rate</span>
                                        <SortIcon active={sortKey === 'category'} direction={sortDir} />
                                    </button>
                                </th>
                                <th scope="col" className="border-b dark:border-white/10 px-3 py-2.5 text-xs font-semibold text-gray-600 dark:text-gray-300">
                                    Tool Responsible
                                </th>
                                <th
                                    scope="col"
                                    aria-sort={sortKey === 'location' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                                    className="border-b dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-gray-300"
                                >
                                    <button
                                        type="button"
                                        onClick={() => handleSortColumn('location', 'Location')}
                                        className="group w-full min-h-[40px] px-3 py-2.5 flex items-center gap-1.5 text-left hover:bg-gray-100/80 dark:hover:bg-[#161F33]/70 transition-colors cursor-pointer"
                                    >
                                        <span>Location</span>
                                        <SortIcon active={sortKey === 'location'} direction={sortDir} />
                                    </button>
                                </th>
                                <th
                                    scope="col"
                                    aria-sort={sortKey === 'status' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                                    className="border-b dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-gray-300"
                                >
                                    <button
                                        type="button"
                                        onClick={() => handleSortColumn('status', 'Operational Status')}
                                        className="group w-full min-h-[40px] px-3 py-2.5 flex items-center gap-1.5 text-left hover:bg-gray-100/80 dark:hover:bg-[#161F33]/70 transition-colors cursor-pointer"
                                    >
                                        <span>Operational Status</span>
                                        <SortIcon active={sortKey === 'status'} direction={sortDir} />
                                    </button>
                                </th>
                                <th scope="col" className="border-b dark:border-white/10 px-3 py-2.5 text-xs font-semibold text-gray-600 dark:text-gray-300">
                                    License
                                </th>
                                <th scope="col" className="border-b dark:border-white/10 px-3 py-2.5 text-xs font-semibold text-gray-600 dark:text-gray-300 text-right">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {sortedTools.map(tool => {
                                const resp = tool.primary_responsible;
                                const secResp = tool.secondary_responsible;
                                const respName = resp ? `${resp.first_name || ''} ${resp.last_name || ''}`.trim() : 'Lab Administrator';
                                const secRespName = secResp ? `${secResp.first_name || ''} ${secResp.last_name || ''}`.trim() : '';
                                const theme = statusTheme[tool.status] || statusTheme.up;
                                const rulePills = getToolRulePills(tool);

                                return (
                                    <tr key={tool.id} className="hover:bg-teal-50/25 dark:hover:bg-teal-900/10 transition-colors">
                                        <td className="p-3 border-b border-gray-100 dark:border-white/10/70 font-mono text-gray-500 dark:text-gray-400 text-xs tabular-nums">
                                            #{tool.id}
                                        </td>
                                        <td className="p-3 border-b border-gray-100 dark:border-white/10/70">
                                            <div className="flex items-center gap-3">
                                                <ToolThumbnail tool={tool} sizeClass="w-10 h-10" />
                                                <div className="min-w-0">
                                                    <div className="font-bold text-gray-800 dark:text-gray-200 flex items-center gap-1.5 flex-wrap">
                                                        <span>{tool.name}</span>
                                                        {tool.ms_bookings_sync_enabled && tool.ms_bookings_email && (
                                                            <button
                                                                type="button"
                                                                onClick={() => openSyncGuide(tool)}
                                                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 cursor-pointer"
                                                                title={`Synced with Microsoft Bookings (${tool.ms_bookings_email})`}
                                                            >
                                                                <Icon className="fas fa-sync-alt text-[9px]" />
                                                                MS Bookings Sync
                                                            </button>
                                                        )}
                                                    </div>
                                                    {tool.description && (
                                                        <div className="text-xs text-gray-500 dark:text-gray-400 line-clamp-1 max-w-xs">
                                                            {tool.description}
                                                        </div>
                                                    )}
                                                    {rulePills.length > 0 && (
                                                        <div className="flex flex-wrap items-center gap-1 mt-1">
                                                            {rulePills.map(pill => (
                                                                <span
                                                                    key={pill.key}
                                                                    title={pill.title}
                                                                    className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-50 dark:bg-amber-900/25 text-amber-800 dark:text-amber-200 border border-amber-200/80 dark:border-amber-800/60"
                                                                >
                                                                    {pill.label}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </td>
                                        <td className="p-3 border-b border-gray-100 dark:border-white/10/70">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className="bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300 px-2 py-0.5 rounded text-xs font-semibold">
                                                    {tool.category}
                                                </span>
                                                <RateCategoryBadge rate={tool.rate_category} />
                                            </div>
                                        </td>
                                        <td className="p-3 border-b border-gray-100 dark:border-white/10/70 text-xs">
                                            <div className="font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-1">
                                                <Icon className="fas fa-user-shield text-teal-700 dark:text-teal-400 text-[11px] shrink-0" />
                                                <span>{respName}</span>
                                            </div>
                                            {resp?.email && (
                                                <div className="text-gray-500 dark:text-gray-400 text-[11px] truncate max-w-[165px]">
                                                    {resp.email}
                                                </div>
                                            )}
                                            {secRespName && (
                                                <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                                                    + Backup: {secRespName}
                                                </div>
                                            )}
                                        </td>
                                        <td className="p-3 border-b border-gray-100 dark:border-white/10/70 text-gray-700 dark:text-gray-300 text-xs">
                                            {tool.location ? (
                                                <span className="inline-flex items-center gap-1">
                                                    <Icon className="fas fa-map-marker-alt text-gray-400 text-[10px]" />
                                                    <span>{tool.location}</span>
                                                </span>
                                            ) : (
                                                <span className="text-gray-400 italic">Unassigned</span>
                                            )}
                                        </td>
                                        <td className="p-3 border-b border-gray-100 dark:border-white/10/70 whitespace-nowrap">
                                            <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border ${theme.pill}`}>
                                                <span aria-hidden="true" className={`w-2 h-2 rounded-full shrink-0 ${theme.dot}`} />
                                                <select
                                                    aria-label={`Status for ${tool.name}`}
                                                    value={tool.status}
                                                    onChange={(e) => onStatusChange(tool.id, e.target.value)}
                                                    className="bg-transparent text-xs font-semibold focus:outline-none cursor-pointer pr-1 dark:text-gray-100 [&>option]:bg-white [&>option]:text-gray-900 dark:[&>option]:bg-gray-800 dark:[&>option]:text-gray-100"
                                                >
                                                    <option value="up">Available (Up)</option>
                                                    <option value="service">In Service</option>
                                                    <option value="down">Offline (Down)</option>
                                                </select>
                                            </div>
                                        </td>
                                        <td className="p-3 border-b border-gray-100 dark:border-white/10/70 whitespace-nowrap">
                                            {tool.license_req ? (
                                                <span className="text-teal-700 dark:text-teal-300 font-semibold text-xs inline-flex items-center gap-1 bg-teal-50 dark:bg-teal-900/25 px-2 py-0.5 rounded">
                                                    <Icon className="fas fa-check-circle text-[11px]" /> Required
                                                </span>
                                            ) : (
                                                <span className="text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-900/25 px-2 py-0.5 rounded">
                                                    <Icon className="fas fa-door-open text-[11px]" /> Open Access
                                                </span>
                                            )}
                                        </td>
                                        <td className="p-3 border-b border-gray-100 dark:border-white/10/70 text-right whitespace-nowrap">
                                            <div className="inline-flex justify-end gap-1.5">
                                                <button
                                                    type="button"
                                                    onClick={() => openEditModal(tool)}
                                                    aria-label={`Edit ${tool.name}`}
                                                    className="btn btn-secondary btn-sm px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                                                    title="Edit equipment metadata & Tool Responsibles"
                                                >
                                                    <Icon className="fas fa-edit" />
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={deletingToolId === tool.id}
                                                    onClick={() => setToolToDelete(tool)}
                                                    aria-label={`Delete ${tool.name}`}
                                                    className="btn btn-outline-danger btn-sm px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                                                    title="Delete / Decommission equipment"
                                                >
                                                    <Icon className="fas fa-trash" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                    {sortedTools.length === 0 && (
                        <div className="p-8 text-center text-gray-500 dark:text-gray-400 space-y-2">
                            <p>No laboratory infrastructure matches the selected criteria.</p>
                            {hasActiveFilters && (
                                <button type="button" onClick={clearAllFilters} className="btn btn-secondary btn-sm">
                                    Clear filters
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Edit Metadata Modal (Sticky Header + Sticky Footer) */}
            {editingTool && (
                <div
                    className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-3 sm:p-4 modal-backdrop"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) closeEditModal();
                    }}
                >
                    <div
                        ref={editDialogRef}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="edit-tool-title"
                        tabIndex={-1}
                        className="bg-white dark:bg-[#111827] rounded-xl shadow-2xl max-w-xl w-full border dark:border-white/10 max-h-[90dvh] flex flex-col overflow-hidden"
                    >
                        <div className="px-4 sm:px-6 py-3.5 border-b dark:border-white/10 flex justify-between items-center gap-2 shrink-0">
                            <h2 id="edit-tool-title" className="text-lg font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2 min-w-0">
                                <Icon className="fas fa-edit text-teal-700 dark:text-teal-400 shrink-0" />
                                <span className="truncate">Edit Equipment (ID {editingTool.id})</span>
                            </h2>
                            <button
                                type="button"
                                onClick={closeEditModal}
                                disabled={isSavingEdit}
                                aria-label="Close edit equipment dialog"
                                className="btn-icon shrink-0"
                            >
                                <Icon className="fas fa-times text-lg" />
                            </button>
                        </div>

                        <form onSubmit={handleSaveEdit} className="flex flex-col flex-1 min-h-0">
                            <div className="flex-1 overflow-y-auto modal-scroll custom-scroll p-4 sm:p-6 space-y-5">
                                {/* Instrument Details */}
                                <div className="space-y-3">
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                                        Instrument Details
                                    </h3>
                                    <div>
                                        <label htmlFor="edit-tool-name" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase mb-1">
                                            Equipment Name
                                        </label>
                                        <input
                                            id="edit-tool-name"
                                            type="text"
                                            required
                                            value={editingTool.name}
                                            onChange={(e) => setEditingTool({ ...editingTool, name: e.target.value })}
                                            className="input-field text-base sm:text-sm"
                                        />
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div>
                                            <label htmlFor="edit-tool-category" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase mb-1">
                                                Category
                                            </label>
                                            <input
                                                id="edit-tool-category"
                                                type="text"
                                                required
                                                value={editingTool.category}
                                                onChange={(e) => setEditingTool({ ...editingTool, category: e.target.value })}
                                                className="input-field text-base sm:text-sm"
                                            />
                                        </div>
                                        <div>
                                            <div className="flex items-center justify-between mb-1">
                                                <label htmlFor="edit-tool-rate" className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase flex items-center gap-1.5">
                                                    <span>Rate</span>
                                                    <button
                                                        type="button"
                                                        onClick={() => setIsPricingModalOpen(true)}
                                                        className="inline-flex items-center min-h-[24px] px-1 text-xs text-teal-700 dark:text-teal-400 hover:underline cursor-pointer normal-case"
                                                    >
                                                        (guide)
                                                    </button>
                                                </label>
                                                <RateCategoryBadge rate={editingTool.rate_category || 'A'} size="xs" />
                                            </div>
                                            <select
                                                id="edit-tool-rate"
                                                value={editingTool.rate_category || 'A'}
                                                onChange={(e) => setEditingTool({ ...editingTool, rate_category: e.target.value })}
                                                className="select-input w-full text-base sm:text-sm"
                                            >
                                                <option value="A">Category A</option>
                                                <option value="B">Category B</option>
                                                <option value="C">Category C</option>
                                                <option value="D">Category D</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label htmlFor="edit-tool-location" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase mb-1">
                                                Location
                                            </label>
                                            <input
                                                id="edit-tool-location"
                                                type="text"
                                                value={editingTool.location || ''}
                                                onChange={(e) => setEditingTool({ ...editingTool, location: e.target.value })}
                                                className="input-field text-base sm:text-sm"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Tool Responsibles */}
                                <div className="space-y-2.5 p-3.5 bg-teal-50/50 dark:bg-teal-900/10 rounded-lg border border-teal-100 dark:border-teal-900/30">
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300">
                                        Tool Responsibles
                                    </h3>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label htmlFor="edit-primary-resp" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase mb-1 flex items-center gap-1">
                                                <Icon className="fas fa-user-shield text-teal-700 text-xs" />
                                                Primary Responsible
                                            </label>
                                            <select
                                                id="edit-primary-resp"
                                                value={editingTool.primary_responsible_id || ''}
                                                onChange={(e) => setEditingTool({ ...editingTool, primary_responsible_id: e.target.value || null })}
                                                className="select-input text-base sm:text-xs w-full"
                                            >
                                                <option value="">Default (Administrator)</option>
                                                {availableUsers.map(u => (
                                                    <option key={u.id} value={u.id}>
                                                        {u.first_name} {u.last_name} ({u.access_level === 'admin' ? 'Admin' : u.job_title || 'User'})
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <label htmlFor="edit-secondary-resp" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase mb-1 flex items-center gap-1">
                                                <Icon className="fas fa-user-plus text-teal-700 text-xs" />
                                                Secondary Responsible
                                            </label>
                                            <select
                                                id="edit-secondary-resp"
                                                value={editingTool.secondary_responsible_id || ''}
                                                onChange={(e) => setEditingTool({ ...editingTool, secondary_responsible_id: e.target.value || null })}
                                                className="select-input text-base sm:text-xs w-full"
                                            >
                                                <option value="">None</option>
                                                {availableUsers.map(u => (
                                                    <option key={u.id} value={u.id}>
                                                        {u.first_name} {u.last_name} ({u.access_level === 'admin' ? 'Admin' : u.job_title || 'User'})
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                </div>

                                {/* Access & Microsoft Bookings Sync */}
                                <div className="space-y-3">
                                    <label htmlFor="edit-license-req" className="relative flex items-center gap-2.5 min-h-[44px] cursor-pointer select-none">
                                        <input
                                            id="edit-license-req"
                                            type="checkbox"
                                            checked={Boolean(editingTool.license_req)}
                                            onChange={(e) => setEditingTool({ ...editingTool, license_req: e.target.checked })}
                                            className="w-5 h-5 sm:w-4 sm:h-4 rounded text-teal-700"
                                        />
                                        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                            Require Operator License
                                        </span>
                                    </label>

                                    <div className="p-3.5 bg-indigo-50/60 dark:bg-indigo-900/15 rounded-lg border border-indigo-100 dark:border-indigo-900/40 space-y-3">
                                        <label htmlFor="edit-ms-sync" className="relative flex items-center gap-2.5 min-h-[44px] cursor-pointer select-none">
                                            <input
                                                id="edit-ms-sync"
                                                type="checkbox"
                                                checked={Boolean(editingTool.ms_bookings_sync_enabled)}
                                                onChange={(e) => setEditingTool({ ...editingTool, ms_bookings_sync_enabled: e.target.checked })}
                                                className="w-5 h-5 sm:w-4 sm:h-4 rounded text-indigo-600"
                                            />
                                            <span className="text-sm font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
                                                <Icon className="fas fa-sync-alt text-indigo-600 dark:text-indigo-400 text-xs" />
                                                Enable Microsoft Bookings 2-Way Sync
                                            </span>
                                        </label>
                                        {editingTool.ms_bookings_sync_enabled && (
                                            <div className="space-y-2.5 pt-1">
                                                <div>
                                                    <label htmlFor="edit-ms-email" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase mb-1">
                                                        Microsoft Bookings Page SMTP Address
                                                    </label>
                                                    <input
                                                        id="edit-ms-email"
                                                        type="email"
                                                        required
                                                        placeholder="RaithSystem@university.edu"
                                                        value={editingTool.ms_bookings_email || ''}
                                                        onChange={(e) => setEditingTool({ ...editingTool, ms_bookings_email: e.target.value })}
                                                        className="input-field text-base sm:text-sm"
                                                    />
                                                </div>
                                                <div>
                                                    <label htmlFor="edit-ms-service-id" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase mb-1">
                                                        Default Service ID (Optional — Auto-Detected on First Booking)
                                                    </label>
                                                    <input
                                                        id="edit-ms-service-id"
                                                        type="text"
                                                        placeholder="Auto-populated from Microsoft Bookings or paste Service GUID"
                                                        value={editingTool.ms_bookings_service_id || ''}
                                                        onChange={(e) => setEditingTool({ ...editingTool, ms_bookings_service_id: e.target.value })}
                                                        className="input-field text-base sm:text-xs font-mono"
                                                    />
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Booking Rules & Quotas (Optional) */}
                                <div className="space-y-3 p-3.5 bg-slate-50/80 dark:bg-[#0B1120]/40 rounded-lg border border-gray-200 dark:border-white/10">
                                    <div>
                                        <h3 className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                                            <Icon className="fas fa-sliders-h text-teal-700 dark:text-teal-400 text-xs" />
                                            Booking Rules &amp; Quotas (Optional)
                                        </h3>
                                        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                                            Leave any field blank for no limit. Admins and Tool Responsibles bypass quotas.
                                        </p>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {QUOTA_FIELDS.map((field) => {
                                            const error = editErrors[field.key];
                                            return (
                                                <div key={field.key}>
                                                    <label
                                                        htmlFor={`edit-tool-${field.key}`}
                                                        className="block text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase mb-1"
                                                    >
                                                        {field.label}
                                                    </label>
                                                    <input
                                                        id={`edit-tool-${field.key}`}
                                                        type="number"
                                                        step={field.step}
                                                        min={field.min}
                                                        placeholder="No limit"
                                                        value={editingTool[field.key] ?? ''}
                                                        onChange={(e) => {
                                                            setEditingTool({ ...editingTool, [field.key]: e.target.value });
                                                            if (editErrors[field.key]) {
                                                                setEditErrors(prev => ({ ...prev, [field.key]: '' }));
                                                            }
                                                        }}
                                                        aria-invalid={Boolean(error)}
                                                        className={`input-field text-base sm:text-sm ${error ? 'border-red-500' : ''}`}
                                                    />
                                                    {error ? (
                                                        <p className="text-[11px] text-red-500 mt-1">{error}</p>
                                                    ) : (
                                                        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">{field.helper}</p>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Media & Description */}
                                <div className="space-y-3">
                                    <div>
                                        <label htmlFor="edit-tool-image" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase mb-1">
                                            Image URL
                                        </label>
                                        <input
                                            id="edit-tool-image"
                                            type="text"
                                            placeholder="https://example.com/photo.jpg"
                                            value={editingTool.image_url || ''}
                                            onChange={(e) => setEditingTool({ ...editingTool, image_url: e.target.value })}
                                            className="input-field text-base sm:text-sm"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="edit-tool-desc" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase mb-1">
                                            Description &amp; Notes
                                        </label>
                                        <textarea
                                            id="edit-tool-desc"
                                            rows="3"
                                            value={editingTool.description || ''}
                                            onChange={(e) => setEditingTool({ ...editingTool, description: e.target.value })}
                                            className="input-field text-base sm:text-sm"
                                        ></textarea>
                                    </div>
                                </div>
                            </div>

                            <div className="px-4 sm:px-6 py-3 border-t dark:border-white/10 bg-gray-50/80 dark:bg-[#0B1120]/50 flex justify-end gap-2 shrink-0">
                                <button
                                    type="button"
                                    onClick={closeEditModal}
                                    disabled={isSavingEdit}
                                    className="btn btn-secondary btn-sm"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSavingEdit}
                                    className="btn btn-primary btn-sm flex items-center gap-1.5"
                                >
                                    {isSavingEdit && <Icon className="fas fa-spinner fa-spin" />}
                                    Save Changes
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Delete / Decommission Confirmation Modal */}
            <ConfirmModal
                isOpen={Boolean(toolToDelete)}
                title="Remove Equipment?"
                message={toolToDelete ? `Are you sure you want to remove "${toolToDelete.name}" (ID ${toolToDelete.id})? Active and future reservations for this tool will be affected.` : ''}
                onConfirm={handleConfirmDeleteTool}
                onCancel={() => {
                    if (!deletingToolId) setToolToDelete(null);
                }}
                isLoading={Boolean(deletingToolId)}
            />

            {/* Rate & Pricing Guide Modal */}
            <RatePricingModal
                isOpen={isPricingModalOpen}
                onClose={() => setIsPricingModalOpen(false)}
            />

            {/* Microsoft Bookings Power Automate Setup Modal (Sticky Header + Sticky Footer) */}
            {isSyncGuideOpen && (
                <div
                    className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-3 sm:p-4 modal-backdrop"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) setIsSyncGuideOpen(false);
                    }}
                >
                    <div
                        ref={syncGuideDialogRef}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="ms-sync-guide-title"
                        tabIndex={-1}
                        className="bg-white dark:bg-[#111827] rounded-xl shadow-2xl max-w-3xl w-full border dark:border-white/10 max-h-[90dvh] flex flex-col overflow-hidden"
                    >
                        <div className="px-4 sm:px-6 py-3.5 border-b dark:border-white/10 flex justify-between items-center gap-2 shrink-0">
                            <h2 id="ms-sync-guide-title" className="text-base sm:text-lg font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2 min-w-0">
                                <Icon className="fas fa-sync-alt text-indigo-600 dark:text-indigo-400 shrink-0" />
                                <span className="break-words">Microsoft Bookings Power Automate Setup (Zero Admin Consent)</span>
                            </h2>
                            <button
                                type="button"
                                onClick={() => setIsSyncGuideOpen(false)}
                                aria-label="Close Microsoft Bookings setup guide"
                                className="btn-icon shrink-0"
                            >
                                <Icon className="fas fa-times text-lg" />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto modal-scroll custom-scroll p-4 sm:p-6 space-y-5 min-w-0">
                            <div className="p-3 bg-indigo-50/70 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 rounded-lg text-xs text-indigo-900 dark:text-indigo-200 space-y-1">
                                <p className="font-semibold">No Entra ID App Registration or IT Tenant Admin approval needed.</p>
                                <p>
                                    Create two Power Automate cloud flows under your personal M365 account (which already owns or has staff access to the instrument&apos;s Bookings page). Set <code className="font-mono bg-white/70 dark:bg-[#0B1120] px-1 rounded break-all">MS_BOOKINGS_SYNC_SECRET</code> via <code className="font-mono bg-white/70 dark:bg-[#0B1120] px-1 rounded break-all">supabase secrets set</code> and replace <code className="font-mono bg-white/70 dark:bg-[#0B1120] px-1 rounded break-all">YOUR_SYNC_SECRET</code> below.
                                </p>
                            </div>

                            {syncedTools.length > 0 && (
                                <div>
                                    <label htmlFor="sync-guide-tool-select" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase mb-1">
                                        Preview Configuration for Synced Instrument
                                    </label>
                                    <select
                                        id="sync-guide-tool-select"
                                        value={activeGuideTool?.id || ''}
                                        onChange={(e) => setSyncGuideToolId(e.target.value)}
                                        className="select-input w-full"
                                    >
                                        {syncedTools.map(t => (
                                            <option key={t.id} value={t.id}>
                                                {t.name} — {t.ms_bookings_email} {t.ms_bookings_service_id ? `(Service: ${t.ms_bookings_service_id})` : '(Service ID auto-detect pending)'}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            {/* Flow 1: Inbound */}
                            <div className="space-y-2.5 border dark:border-white/10 rounded-lg p-4 min-w-0">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <h3 className="font-bold text-sm text-gray-900 dark:text-gray-100">
                                        Flow 1 (Inbound): Microsoft Bookings → MMI-LIMS
                                    </h3>
                                    <span className="text-[11px] bg-teal-100 dark:bg-teal-900/40 text-teal-800 dark:text-teal-200 px-2 py-0.5 rounded font-semibold">
                                        Standard Bookings Trigger
                                    </span>
                                </div>
                                <p className="text-xs text-gray-600 dark:text-gray-300">
                                    Trigger: <strong>Microsoft Bookings</strong> → <em>When an appointment is Created</em> (repeat for <em>Updated</em> and <em>Cancelled</em> with <code className="font-mono">event_type</code> set to <code className="font-mono">created</code>, <code className="font-mono">updated</code>, or <code className="font-mono">cancelled</code>).
                                </p>
                                <div className="space-y-1.5 min-w-0">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-[11px] font-semibold text-gray-600 dark:text-gray-400 uppercase">Option A: JSON POST Endpoint (HTTP / Office Script)</span>
                                        <button
                                            type="button"
                                            onClick={() => copySnippet('Inbound POST URL', `${syncEndpointUrl}?action=inbound`)}
                                            className="btn btn-secondary btn-sm shrink-0"
                                        >
                                            Copy URL
                                        </button>
                                    </div>
                                    <pre className="text-[11px] font-mono bg-gray-50 dark:bg-[#0B1120] border dark:border-white/10 rounded p-2.5 overflow-x-auto text-gray-800 dark:text-gray-200 max-w-full">{`POST ${syncEndpointUrl}?action=inbound
Authorization: Bearer YOUR_SYNC_SECRET
Content-Type: application/json

{
  "ms_bookings_email": "${guideBookingsEmail}",
  "event_type": "created",
  "external_id": "@{triggerOutputs()?['body/Id']}",
  "starts_at": "@{triggerOutputs()?['body/StartTime']}",
  "ends_at": "@{triggerOutputs()?['body/EndTime']}",
  "service_id": "@{triggerOutputs()?['body/ServiceId']}",
  "service_name": "@{triggerOutputs()?['body/ServiceName']}",
  "staff_email": "@{first(triggerOutputs()?['body/StaffMembers'])?['EmailAddress']}",
  "staff_id": "@{first(triggerOutputs()?['body/StaffMembers'])?['Id']}",
  "customer_email": "@{triggerOutputs()?['body/CustomerEmail']}",
  "customer_name": "@{triggerOutputs()?['body/CustomerName']}",
  "notes": "@{concat(triggerOutputs()?['body/CustomerNotes'], ' ', triggerOutputs()?['body/ServiceNotes'])}"
}`}</pre>
                                </div>
                                <div className="space-y-1.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-[11px] font-semibold text-gray-600 dark:text-gray-400 uppercase">Option B: 100% Free Standard RSS Connector (GET)</span>
                                        <button
                                            type="button"
                                            onClick={() => copySnippet('Inbound RSS GET URL', `${syncEndpointUrl}?action=inbound&secret=YOUR_SYNC_SECRET&ms_bookings_email=${encodeURIComponent(guideBookingsEmail)}&event_type=created&external_id=@{triggerOutputs()?['body/Id']}&starts_at=@{triggerOutputs()?['body/StartTime']}&ends_at=@{triggerOutputs()?['body/EndTime']}&service_id=@{triggerOutputs()?['body/ServiceId']}&service_name=@{triggerOutputs()?['body/ServiceName']}&staff_email=@{first(triggerOutputs()?['body/StaffMembers'])?['EmailAddress']}&staff_id=@{first(triggerOutputs()?['body/StaffMembers'])?['Id']}&customer_email=@{triggerOutputs()?['body/CustomerEmail']}&customer_name=@{triggerOutputs()?['body/CustomerName']}&notes=@{triggerOutputs()?['body/ServiceNotes']}`)}
                                            className="btn btn-secondary btn-sm shrink-0"
                                        >
                                            Copy URL
                                        </button>
                                    </div>
                                    <p className="text-[11px] text-gray-600 dark:text-gray-400">
                                        Use the free <strong>RSS → List all RSS feed items</strong> action with the copied URL (swap <code className="font-mono">event_type=created</code> for <code className="font-mono">updated</code> / <code className="font-mono">cancelled</code>).
                                    </p>
                                </div>
                            </div>

                            {/* Flow 2: Outbound */}
                            <div className="space-y-2.5 border dark:border-white/10 rounded-lg p-4 min-w-0">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <h3 className="font-bold text-sm text-gray-900 dark:text-gray-100">
                                        Flow 2 (Outbound): MMI-LIMS → Microsoft Bookings Native Appointment
                                    </h3>
                                    <span className="text-[11px] bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 px-2 py-0.5 rounded font-semibold">
                                        Preauthorized Graph Connector
                                    </span>
                                </div>
                                <ol className="text-xs text-gray-600 dark:text-gray-300 list-decimal pl-4 space-y-1.5">
                                    <li className="min-w-0">
                                        <strong>Poll Outbox</strong> (every 1–5 min via <strong>RSS → When a feed item is published</strong> or <strong>Recurrence + RSS → List all RSS feed items</strong>):
                                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 mt-1.5 min-w-0">
                                            <code className="text-[11px] font-mono bg-gray-50 dark:bg-[#0B1120] border dark:border-white/10 rounded px-2 py-1 min-w-0 w-full sm:flex-1 overflow-x-auto whitespace-nowrap">
                                                {`${syncEndpointUrl}?action=outbox&secret=YOUR_SYNC_SECRET`}
                                            </code>
                                            <button
                                                type="button"
                                                onClick={() => copySnippet('Outbox RSS URL', `${syncEndpointUrl}?action=outbox&secret=YOUR_SYNC_SECRET`)}
                                                className="btn btn-secondary btn-sm shrink-0 self-end sm:self-auto"
                                            >
                                                Copy
                                            </button>
                                        </div>
                                        <span className="text-[11px] text-gray-500 dark:text-gray-400 block mt-0.5">
                                            Parse the item&apos;s <code className="font-mono">summary</code>/<code className="font-mono">description</code> JSON using <strong>Data Operation → Parse JSON</strong>.
                                        </span>
                                    </li>
                                    <li>
                                        <strong>Create / Update / Cancel inside Microsoft Bookings</strong> using <strong>HTTP with Microsoft Entra ID (preauthorized)</strong> (Base Resource URL &amp; Resource URI: <code className="font-mono break-all">https://graph.microsoft.com</code> — signs in with your own account, zero admin consent):
                                        <ul className="list-disc pl-4 mt-1 space-y-0.5 text-[11px]">
                                            <li><strong>Method:</strong> <code className="font-mono break-all">{`@{body('Parse_JSON')?['graph_method']}`}</code></li>
                                            <li><strong>Url of the request:</strong> <code className="font-mono break-all">{`https://graph.microsoft.com@{body('Parse_JSON')?['graph_endpoint']}`}</code></li>
                                            <li><strong>Body:</strong> <code className="font-mono break-all">{`@{body('Parse_JSON')?['graph_body']}`}</code></li>
                                        </ul>
                                    </li>
                                    <li className="min-w-0">
                                        <strong>Acknowledge Job</strong> (via <strong>RSS → List all RSS feed items</strong> or HTTP POST) so MMI-LIMS saves the new Bookings Appointment ID:
                                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 mt-1.5 min-w-0">
                                            <code className="text-[11px] font-mono bg-gray-50 dark:bg-[#0B1120] border dark:border-white/10 rounded px-2 py-1 min-w-0 w-full sm:flex-1 overflow-x-auto whitespace-nowrap">
                                                {`${syncEndpointUrl}?action=ack&secret=YOUR_SYNC_SECRET&job_id=@{body('Parse_JSON')?['job_id']}&external_id=@{body('Invoke_an_HTTP_request')?['id']}`}
                                            </code>
                                            <button
                                                type="button"
                                                onClick={() => copySnippet('Ack RSS URL', `${syncEndpointUrl}?action=ack&secret=YOUR_SYNC_SECRET&job_id=@{body('Parse_JSON')?['job_id']}&external_id=@{body('Invoke_an_HTTP_request')?['id']}`)}
                                                className="btn btn-secondary btn-sm shrink-0 self-end sm:self-auto"
                                            >
                                                Copy
                                            </button>
                                        </div>
                                    </li>
                                </ol>
                            </div>
                        </div>

                        <div className="px-4 sm:px-6 py-3 border-t dark:border-white/10 bg-gray-50/80 dark:bg-[#0B1120]/50 flex justify-end shrink-0">
                            <button
                                type="button"
                                onClick={() => setIsSyncGuideOpen(false)}
                                className="btn btn-primary btn-sm"
                            >
                                Done
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default InfrastructureManagement;
