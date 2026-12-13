import React, { useMemo, useState } from 'react';
import Icon from './Icon';
import {
    groupBookings,
    isBookingPast,
    isBookingInProgress,
    formatDisplayDate,
    timeToMinutes,
    getVilniusNow,
    addDays,
    formatLocalDate
} from '../utils/bookingUtils';
import { escapeCsvField } from '../utils/csvHelper';

const textCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

const getUserInitials = (name) => {
    if (!name) return '?';
    const parts = String(name).trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
};

const formatDurationHours = (startTime, endTime) => {
    const startMins = timeToMinutes(startTime);
    const endMins = timeToMinutes(endTime);
    const diff = endMins > startMins ? endMins - startMins : 30;
    const hours = diff / 60;
    return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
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

const AdminBookingsView = ({
    bookings = [],
    totalCount = 0,
    loading = false,
    error = '',
    tools = [],
    filterStartDate,
    setFilterStartDate,
    filterEndDate,
    setFilterEndDate,
    filterUserName,
    setFilterUserName,
    filterToolId,
    setFilterToolId,
    filterStatus = 'all',
    setFilterStatus,
    page = 0,
    setPage,
    pageSize = 200,
    onRefresh,
    onEdit,
    onCancel,
    onConfirmApproval,
    onRejectApproval,
    onClearFilters,
    onApplyDatePreset
}) => {
    const [sortKey, setSortKey] = useState('date');
    const [sortDir, setSortDir] = useState('desc');
    const [sortAnnouncement, setSortAnnouncement] = useState('');
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

    const groupedBookings = useMemo(() => groupBookings(bookings), [bookings]);

    const toolById = useMemo(() => {
        const map = new Map();
        for (const tool of tools) {
            map.set(String(tool.id), tool);
        }
        return map;
    }, [tools]);

    const stats = useMemo(() => {
        let pendingCount = 0;
        let upcomingOrLiveCount = 0;
        let liveCount = 0;
        let totalMinutes = 0;

        for (const b of groupedBookings) {
            if (b.status === 'pending_approval') pendingCount++;
            const inProgress = isBookingInProgress(b);
            if (inProgress) liveCount++;
            if (inProgress || !isBookingPast(b)) upcomingOrLiveCount++;

            const startM = timeToMinutes(b.startTime);
            const endM = timeToMinutes(b.endTime);
            totalMinutes += endM > startM ? endM - startM : 30;
        }

        return {
            groupedCount: groupedBookings.length,
            pendingCount,
            upcomingOrLiveCount,
            liveCount,
            totalHours: (totalMinutes / 60).toFixed(1)
        };
    }, [groupedBookings]);

    const sortedBookings = useMemo(() => {
        const factor = sortDir === 'asc' ? 1 : -1;
        return [...groupedBookings].sort((a, b) => {
            let cmp = 0;
            if (sortKey === 'tool') {
                cmp = textCollator.compare(a.tool_name || '', b.tool_name || '');
            } else if (sortKey === 'user') {
                cmp = textCollator.compare(a.user_name || '', b.user_name || '');
            } else if (sortKey === 'status') {
                cmp = textCollator.compare(a.status || 'confirmed', b.status || 'confirmed');
            } else {
                const aDt = `${a.date || ''}T${a.startTime || '00:00'}`;
                const bDt = `${b.date || ''}T${b.startTime || '00:00'}`;
                cmp = aDt.localeCompare(bDt);
            }
            if (cmp !== 0) return factor * cmp;
            return `${b.date || ''}T${b.startTime || ''}`.localeCompare(`${a.date || ''}T${a.startTime || ''}`);
        });
    }, [groupedBookings, sortKey, sortDir]);

    const handleSortColumn = (key, label) => {
        const nextDir = sortKey === key ? (sortDir === 'asc' ? 'desc' : 'asc') : (key === 'date' ? 'desc' : 'asc');
        setSortKey(key);
        setSortDir(nextDir);
        setSortAnnouncement(`Sorted by ${label}, ${nextDir === 'asc' ? 'ascending' : 'descending'}, ${groupedBookings.length} bookings`);
    };

    const todayStr = useMemo(() => getVilniusNow().dateStr, []);
    const activePreset = useMemo(() => {
        if (!filterStartDate || !filterEndDate) return '';
        if (filterStartDate === todayStr && filterEndDate === todayStr) return 'today';
        if (filterStartDate === todayStr && filterEndDate === formatLocalDate(addDays(todayStr, 6))) return 'upcoming_7';
        if (filterStartDate === formatLocalDate(addDays(todayStr, -6)) && filterEndDate === todayStr) return 'past_7';
        if (filterStartDate === formatLocalDate(addDays(todayStr, -29)) && filterEndDate === todayStr) return 'past_30';
        return '';
    }, [filterStartDate, filterEndDate, todayStr]);

    const hasActiveFilters = Boolean(
        filterStartDate || filterEndDate || filterUserName.trim() || filterToolId || (filterStatus && filterStatus !== 'all')
    );

    const secondaryFilterCount = [filterStartDate || filterEndDate, filterToolId].filter(Boolean).length;

    const selectedToolName = filterToolId ? (toolById.get(String(filterToolId))?.name || `Tool #${filterToolId}`) : '';

    const handleExportCsv = () => {
        if (sortedBookings.length === 0) return;
        const headers = ['Date', 'Start Time', 'End Time', 'Duration', 'Equipment', 'Category', 'User', 'Project', 'Status'];
        const rows = sortedBookings.map(b => {
            const toolMeta = toolById.get(String(b.tool_id));
            return [
                b.date,
                b.startTime,
                b.endTime,
                formatDurationHours(b.startTime, b.endTime),
                b.tool_name,
                toolMeta?.category || '',
                b.user_name,
                b.project || 'General',
                b.status === 'pending_approval' ? 'Pending Approval' : 'Confirmed'
            ].map(escapeCsvField).join(',');
        });
        const csvContent = [headers.join(','), ...rows].join('\r\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `mmi_lims_bookings_${todayStr}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

    return (
        <div className="space-y-5">
            {/* Page Header */}
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0 border border-teal-100 dark:border-teal-800/60">
                        <Icon className="fas fa-list-alt text-lg" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100 tracking-tight">
                            All Bookings
                        </h1>
                        <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 mt-0.5">
                            Audit reservations across all cleanroom and analytical instruments, approve Level II requests, and export usage logs.
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={handleExportCsv}
                        disabled={sortedBookings.length === 0 || loading}
                        className="btn btn-secondary btn-sm flex items-center justify-center gap-1.5"
                    >
                        <Icon className="fas fa-file-export text-xs" />
                        <span>Export CSV</span>
                    </button>
                    <button
                        type="button"
                        onClick={onRefresh}
                        disabled={loading}
                        className="btn btn-secondary btn-sm flex items-center justify-center gap-1.5"
                        title="Refresh bookings"
                    >
                        <Icon className={`fas fa-sync-alt text-xs ${loading ? 'fa-spin' : ''}`} />
                        <span>Refresh</span>
                    </button>
                </div>
            </header>

            {/* KPI Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <button
                    type="button"
                    onClick={() => setFilterStatus('all')}
                    aria-pressed={filterStatus === 'all'}
                    className={`card p-3.5 text-left transition-all cursor-pointer border-l-4 border-l-teal-600 ${
                        filterStatus === 'all' ? 'ring-2 ring-teal-500/25' : 'hover:shadow-md'
                    }`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">Matching Bookings</span>
                        <Icon className="fas fa-calendar-check text-teal-600 text-xs" />
                    </div>
                    <div className="mt-1.5 flex items-baseline gap-2">
                        <span className="text-2xl font-bold text-gray-900 dark:text-gray-100 tabular-nums">{totalCount}</span>
                        <span className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
                            ({stats.groupedCount} on page)
                        </span>
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => setFilterStatus(prev => (prev === 'pending_approval' ? 'all' : 'pending_approval'))}
                    aria-pressed={filterStatus === 'pending_approval'}
                    className={`card p-3.5 text-left transition-all cursor-pointer border-l-4 ${
                        stats.pendingCount > 0 ? 'border-l-amber-500' : 'border-l-gray-300 dark:border-l-gray-600'
                    } ${filterStatus === 'pending_approval' ? 'ring-2 ring-amber-500/40 bg-amber-50/40 dark:bg-amber-900/10' : 'hover:shadow-md'}`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">Pending Approval</span>
                        <Icon className={`fas fa-bell text-xs ${stats.pendingCount > 0 ? 'text-amber-500' : 'text-gray-400'}`} />
                    </div>
                    <div className="mt-1.5 flex items-baseline gap-2">
                        <span className={`text-2xl font-bold tabular-nums ${stats.pendingCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-gray-900 dark:text-gray-100'}`}>
                            {stats.pendingCount}
                        </span>
                        <span className="text-[11px] text-gray-500 dark:text-gray-400">
                            {filterStatus === 'pending_approval' ? 'Filtered' : 'Click to filter'}
                        </span>
                    </div>
                </button>

                <div className="card p-3.5 border-l-4 border-l-emerald-500">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">Upcoming &amp; Live</span>
                        {stats.liveCount > 0 ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/40 px-1.5 py-0.5 rounded-full">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                {stats.liveCount} Live
                            </span>
                        ) : (
                            <Icon className="fas fa-bolt text-emerald-500 text-xs" />
                        )}
                    </div>
                    <div className="mt-1.5 flex items-baseline gap-2">
                        <span className="text-2xl font-bold text-gray-900 dark:text-gray-100 tabular-nums">
                            {stats.upcomingOrLiveCount}
                        </span>
                        <span className="text-[11px] text-gray-500 dark:text-gray-400">active sessions</span>
                    </div>
                </div>

                <div className="card p-3.5 border-l-4 border-l-indigo-500">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">Booked Hours</span>
                        <Icon className="fas fa-clock text-indigo-500 text-xs" />
                    </div>
                    <div className="mt-1.5 flex items-baseline gap-1.5">
                        <span className="text-2xl font-bold text-gray-900 dark:text-gray-100 tabular-nums">
                            {stats.totalHours}
                        </span>
                        <span className="text-xs text-gray-500 dark:text-gray-400">hrs (this page)</span>
                    </div>
                </div>
            </div>

            {/* Filter Toolbar */}
            <section aria-label="Booking filters" className="card p-4 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-end gap-3">
                    <div className="flex-1 min-w-0">
                        <label htmlFor="filter-user" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                            User Name
                        </label>
                        <div className="relative">
                            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-gray-400">
                                <Icon className="fas fa-search text-xs" />
                            </span>
                            <input
                                id="filter-user"
                                type="search"
                                className="input-field pl-9 pr-9"
                                placeholder="Filter by researcher name..."
                                value={filterUserName}
                                onChange={(e) => setFilterUserName(e.target.value)}
                            />
                            {filterUserName && (
                                <button
                                    type="button"
                                    onClick={() => setFilterUserName('')}
                                    aria-label="Clear user filter"
                                    className="absolute inset-y-0 right-1.5 my-auto w-8 h-8 flex items-center justify-center rounded-md text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 cursor-pointer"
                                >
                                    <Icon className="fas fa-times text-xs" />
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                        <div>
                            <span className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Status</span>
                            <div className="inline-flex rounded-lg border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-[#0B1120] p-1 gap-1 w-full sm:w-auto">
                                {[
                                    { id: 'all', label: 'All' },
                                    { id: 'confirmed', label: 'Confirmed' },
                                    { id: 'pending_approval', label: 'Pending' }
                                ].map(opt => {
                                    const active = filterStatus === opt.id;
                                    return (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            aria-pressed={active}
                                            onClick={() => setFilterStatus(opt.id)}
                                            className={`flex-1 sm:flex-none min-h-[38px] sm:min-h-[30px] px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                                active
                                                    ? 'bg-white dark:bg-[#111827] text-teal-700 dark:text-teal-400 shadow-xs'
                                                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    );
                                })}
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
                                <span>Date &amp; Tool Filters</span>
                                {secondaryFilterCount > 0 && (
                                    <span className="bg-[#0F766E] dark:bg-teal-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                                        {secondaryFilterCount}
                                    </span>
                                )}
                            </span>
                            <Icon className={`fas ${mobileFiltersOpen ? 'fa-chevron-up' : 'fa-chevron-down'} text-xs`} />
                        </button>
                    </div>
                </div>

                {/* Collapsible on mobile (< md), always visible on md+ */}
                <div className={`${mobileFiltersOpen ? 'block' : 'hidden'} md:block pt-3 border-t border-gray-100 dark:border-white/10/70 space-y-3`}>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 mr-1">Quick range:</span>
                        {[
                            { id: 'today', label: 'Today' },
                            { id: 'upcoming_7', label: 'Upcoming 7d' },
                            { id: 'past_7', label: 'Past week' },
                            { id: 'past_30', label: 'Past 30d' }
                        ].map(preset => (
                            <button
                                key={preset.id}
                                type="button"
                                aria-pressed={activePreset === preset.id}
                                onClick={() => onApplyDatePreset(preset.id)}
                                className={`min-h-[44px] sm:min-h-[32px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer border ${
                                    activePreset === preset.id
                                        ? 'bg-[#0F766E] dark:bg-teal-600 text-white border-teal-700'
                                        : 'bg-teal-50/70 dark:bg-teal-900/20 text-teal-700 dark:text-teal-300 border-teal-200/70 dark:border-teal-800/60 hover:bg-teal-100 dark:hover:bg-teal-900/40'
                                }`}
                            >
                                {preset.label}
                            </button>
                        ))}
                        {hasActiveFilters && (
                            <button
                                type="button"
                                onClick={onClearFilters}
                                className="min-h-[44px] sm:min-h-[32px] px-3 rounded-lg text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-[#161F33] cursor-pointer ml-auto"
                            >
                                Clear filters
                            </button>
                        )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                            <label htmlFor="filter-start-date" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                                Start Date
                            </label>
                            <input
                                id="filter-start-date"
                                type="date"
                                className="input-field"
                                value={filterStartDate}
                                onChange={(e) => setFilterStartDate(e.target.value)}
                            />
                        </div>
                        <div>
                            <label htmlFor="filter-end-date" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                                End Date
                            </label>
                            <input
                                id="filter-end-date"
                                type="date"
                                className="input-field"
                                value={filterEndDate}
                                onChange={(e) => setFilterEndDate(e.target.value)}
                            />
                        </div>
                        <div>
                            <label htmlFor="filter-tool" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                                Tool
                            </label>
                            <select
                                id="filter-tool"
                                className="select-input w-full"
                                value={filterToolId}
                                onChange={(e) => setFilterToolId(e.target.value)}
                            >
                                <option value="">All Tools</option>
                                {tools.map(t => (
                                    <option key={t.id} value={t.id}>{t.name}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                </div>

                {/* Active Filter Chips */}
                {hasActiveFilters && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-gray-100 dark:border-white/10/70 text-xs">
                        <span className="text-gray-500 dark:text-gray-400 font-medium mr-1">Active:</span>
                        {filterUserName.trim() && (
                            <button
                                type="button"
                                onClick={() => setFilterUserName('')}
                                className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 cursor-pointer"
                            >
                                <span>User: {filterUserName.trim()}</span>
                                <Icon className="fas fa-times text-[10px]" />
                            </button>
                        )}
                        {selectedToolName && (
                            <button
                                type="button"
                                onClick={() => setFilterToolId('')}
                                className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 cursor-pointer"
                            >
                                <span>Tool: {selectedToolName}</span>
                                <Icon className="fas fa-times text-[10px]" />
                            </button>
                        )}
                        {(filterStartDate || filterEndDate) && (
                            <button
                                type="button"
                                onClick={() => { setFilterStartDate(''); setFilterEndDate(''); }}
                                className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 cursor-pointer"
                            >
                                <span>Dates: {filterStartDate || '…'} → {filterEndDate || '…'}</span>
                                <Icon className="fas fa-times text-[10px]" />
                            </button>
                        )}
                        {filterStatus !== 'all' && (
                            <button
                                type="button"
                                onClick={() => setFilterStatus('all')}
                                className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 cursor-pointer"
                            >
                                <span>Status: {filterStatus === 'pending_approval' ? 'Pending Approval' : 'Confirmed'}</span>
                                <Icon className="fas fa-times text-[10px]" />
                            </button>
                        )}
                    </div>
                )}
            </section>

            {/* Error Banner */}
            {error && (
                <div role="alert" className="p-3.5 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
                    <span>Could not refresh this list: {error}</span>
                    <button type="button" onClick={onRefresh} className="btn btn-sm btn-secondary shrink-0">
                        Retry
                    </button>
                </div>
            )}

            {/* Main Data Surface */}
            <div className="card overflow-hidden">
                <span role="status" className="sr-only">{sortAnnouncement}</span>

                {loading ? (
                    <div className="p-4 space-y-3" aria-busy="true" aria-label="Loading bookings">
                        {[0, 1, 2, 3, 4].map(idx => (
                            <div key={idx} className="h-14 rounded-lg bg-gray-100 dark:bg-gray-700/50 animate-pulse" />
                        ))}
                    </div>
                ) : sortedBookings.length === 0 ? (
                    <div className="p-10 text-center text-gray-500 dark:text-gray-400">
                        <Icon className="fas fa-calendar-times text-3xl mb-2.5 opacity-40 block mx-auto" />
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                            {hasActiveFilters ? 'No bookings match these filters.' : 'No bookings found in the system.'}
                        </p>
                        <p className="text-xs mt-1">
                            {hasActiveFilters ? 'Try widening your date range or clearing active filters.' : 'Reservations created by lab members will appear here.'}
                        </p>
                        {hasActiveFilters && (
                            <button
                                type="button"
                                onClick={onClearFilters}
                                className="mt-4 btn btn-secondary btn-sm"
                            >
                                Clear all filters
                            </button>
                        )}
                    </div>
                ) : (
                    <>
                        {/* Mobile Sort Strip & Cards (< lg) */}
                        <div className="lg:hidden">
                            <div className="px-4 py-3 bg-gray-50/80 dark:bg-[#0B1120]/60 border-b dark:border-white/10 flex items-center justify-between gap-2">
                                <label htmlFor="mobile-bookings-sort" className="text-xs font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2">
                                    <span>Sort:</span>
                                    <select
                                        id="mobile-bookings-sort"
                                        value={sortKey === 'date' && sortDir === 'asc' ? 'oldest' : 'newest'}
                                        onChange={(e) => {
                                            setSortKey('date');
                                            setSortDir(e.target.value === 'oldest' ? 'asc' : 'desc');
                                        }}
                                        className="select-input text-base sm:text-xs py-1 px-2.5 min-h-[44px]"
                                    >
                                        <option value="newest">Newest first</option>
                                        <option value="oldest">Oldest first</option>
                                    </select>
                                </label>
                                <span className="text-xs font-medium text-gray-500 dark:text-gray-400 tabular-nums">
                                    {sortedBookings.length} {sortedBookings.length === 1 ? 'session' : 'sessions'}
                                </span>
                            </div>

                            <div className="divide-y dark:divide-white/10">
                                {sortedBookings.map(b => {
                                    const past = isBookingPast(b);
                                    const live = isBookingInProgress(b);
                                    const pending = b.status === 'pending_approval';
                                    const toolMeta = toolById.get(String(b.tool_id));
                                    const accentClass = pending
                                        ? 'border-l-4 border-l-amber-500'
                                        : live
                                            ? 'border-l-4 border-l-teal-600'
                                            : past
                                                ? 'border-l-4 border-l-gray-300 dark:border-l-gray-600'
                                                : 'border-l-4 border-l-emerald-500';

                                    return (
                                        <div key={b.ids[0]} className={`p-4 space-y-3 ${accentClass}`}>
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <div className="font-bold text-base text-gray-900 dark:text-gray-100 break-words">
                                                        {b.tool_name}
                                                    </div>
                                                    {toolMeta?.category && (
                                                        <span className="inline-block mt-0.5 text-[11px] font-semibold bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300 px-2 py-0.5 rounded">
                                                            {toolMeta.category}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="shrink-0 flex flex-col items-end gap-1">
                                                    {pending ? (
                                                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 bg-amber-100 dark:bg-amber-900/40 dark:text-amber-200 px-2.5 py-0.5 rounded-full border border-amber-300 dark:border-amber-700">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                                                            Pending Approval
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300 px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800/60">
                                                            <Icon className="fas fa-check text-[9px]" />
                                                            Confirmed
                                                        </span>
                                                    )}
                                                    {live && (
                                                        <span className="text-[10px] font-bold uppercase text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-900/30 px-2 py-0.5 rounded-full">
                                                            In Progress
                                                        </span>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-gray-50 dark:bg-[#0B1120]/50 border border-gray-100 dark:border-white/10/70 text-xs">
                                                <span className="font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
                                                    <Icon className="fas fa-calendar-day text-teal-600 text-[11px]" />
                                                    <span>{formatDisplayDate(b.date)}</span>
                                                    <span className="text-gray-400 font-normal">({b.date})</span>
                                                </span>
                                                <span className="font-mono font-semibold text-gray-800 dark:text-gray-100 flex items-center gap-1.5">
                                                    <Icon className="fas fa-clock text-gray-400 text-[11px]" />
                                                    <span>{b.startTime} – {b.endTime}</span>
                                                    <span className="font-sans text-[11px] px-1.5 py-0.5 rounded bg-white dark:bg-[#111827] border dark:border-white/10 text-gray-600 dark:text-gray-300">
                                                        {formatDurationHours(b.startTime, b.endTime)}
                                                    </span>
                                                </span>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600 dark:text-gray-300">
                                                <span className="font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
                                                    <Icon className="fas fa-user text-gray-400 text-[11px]" />
                                                    {b.user_name}
                                                </span>
                                                <span className="flex items-center gap-1.5 min-w-0 break-words">
                                                    <Icon className="fas fa-folder text-gray-400 text-[11px] shrink-0" />
                                                    {b.project || 'General'}
                                                </span>
                                            </div>

                                            <div className="space-y-2 pt-1">
                                                {pending && onConfirmApproval && onRejectApproval && (
                                                    <div className="flex gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => onConfirmApproval(b)}
                                                            className="btn btn-sm min-h-[44px] flex-1 bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center gap-1.5"
                                                        >
                                                            <Icon className="fas fa-check text-xs" />
                                                            <span>Confirm</span>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => onRejectApproval(b)}
                                                            className="btn btn-sm btn-outline-danger min-h-[44px] flex-1 flex items-center justify-center gap-1.5"
                                                        >
                                                            <Icon className="fas fa-ban text-xs" />
                                                            <span>Reject</span>
                                                        </button>
                                                    </div>
                                                )}
                                                <div className="flex gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => onEdit(b)}
                                                        className="btn btn-sm btn-outline-primary min-h-[44px] flex-1 flex items-center justify-center gap-1.5"
                                                    >
                                                        <Icon className="fas fa-edit text-xs" />
                                                        <span>Edit</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => onCancel(b.ids)}
                                                        className="btn btn-sm btn-outline-danger min-h-[44px] flex-1 flex items-center justify-center gap-1.5"
                                                    >
                                                        <Icon className="fas fa-trash-alt text-xs" />
                                                        <span>Delete</span>
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Desktop Sortable Table (lg+) */}
                        <div className="hidden lg:block overflow-x-auto" tabIndex={0} role="region" aria-label="All bookings table">
                            <table className="w-full text-left border-separate border-spacing-0 text-sm">
                                <caption className="sr-only">All laboratory bookings</caption>
                                <thead className="bg-gray-50 dark:bg-[#0B1120] sticky top-0 z-10">
                                    <tr>
                                        <th
                                            scope="col"
                                            aria-sort={sortKey === 'date' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                                            className="border-b dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-gray-300"
                                        >
                                            <button
                                                type="button"
                                                onClick={() => handleSortColumn('date', 'Date & Time')}
                                                className="group w-full min-h-[40px] px-4 py-2.5 flex items-center gap-1.5 text-left hover:bg-gray-100/80 dark:hover:bg-[#161F33]/70 transition-colors cursor-pointer"
                                            >
                                                <span>Date &amp; Time</span>
                                                <SortIcon active={sortKey === 'date'} direction={sortDir} />
                                            </button>
                                        </th>
                                        <th
                                            scope="col"
                                            aria-sort={sortKey === 'tool' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                                            className="border-b dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-gray-300"
                                        >
                                            <button
                                                type="button"
                                                onClick={() => handleSortColumn('tool', 'Equipment')}
                                                className="group w-full min-h-[40px] px-4 py-2.5 flex items-center gap-1.5 text-left hover:bg-gray-100/80 dark:hover:bg-[#161F33]/70 transition-colors cursor-pointer"
                                            >
                                                <span>Equipment</span>
                                                <SortIcon active={sortKey === 'tool'} direction={sortDir} />
                                            </button>
                                        </th>
                                        <th
                                            scope="col"
                                            aria-sort={sortKey === 'user' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                                            className="border-b dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-gray-300"
                                        >
                                            <button
                                                type="button"
                                                onClick={() => handleSortColumn('user', 'User')}
                                                className="group w-full min-h-[40px] px-4 py-2.5 flex items-center gap-1.5 text-left hover:bg-gray-100/80 dark:hover:bg-[#161F33]/70 transition-colors cursor-pointer"
                                            >
                                                <span>User</span>
                                                <SortIcon active={sortKey === 'user'} direction={sortDir} />
                                            </button>
                                        </th>
                                        <th scope="col" className="border-b dark:border-white/10 px-4 py-2.5 text-xs font-semibold text-gray-600 dark:text-gray-300">
                                            Project
                                        </th>
                                        <th
                                            scope="col"
                                            aria-sort={sortKey === 'status' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                                            className="border-b dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-gray-300"
                                        >
                                            <button
                                                type="button"
                                                onClick={() => handleSortColumn('status', 'Status')}
                                                className="group w-full min-h-[40px] px-4 py-2.5 flex items-center gap-1.5 text-left hover:bg-gray-100/80 dark:hover:bg-[#161F33]/70 transition-colors cursor-pointer"
                                            >
                                                <span>Status</span>
                                                <SortIcon active={sortKey === 'status'} direction={sortDir} />
                                            </button>
                                        </th>
                                        <th scope="col" className="border-b dark:border-white/10 px-4 py-2.5 text-xs font-semibold text-gray-600 dark:text-gray-300 text-right">
                                            Actions
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {sortedBookings.map(b => {
                                        const past = isBookingPast(b);
                                        const live = isBookingInProgress(b);
                                        const pending = b.status === 'pending_approval';
                                        const toolMeta = toolById.get(String(b.tool_id));

                                        return (
                                            <tr
                                                key={b.ids[0]}
                                                className={`hover:bg-teal-50/30 dark:hover:bg-teal-900/10 transition-colors ${
                                                    past ? 'opacity-80' : ''
                                                }`}
                                            >
                                                <td className="px-4 py-3 border-b border-gray-100 dark:border-white/10/70 whitespace-nowrap">
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-semibold text-gray-900 dark:text-gray-100">
                                                            {formatDisplayDate(b.date)}
                                                        </span>
                                                        {live && (
                                                            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-teal-700 dark:text-teal-300 bg-teal-100 dark:bg-teal-900/40 px-1.5 py-0.5 rounded-full">
                                                                <span className="w-1.5 h-1.5 rounded-full bg-teal-600 animate-pulse" />
                                                                Live
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-xs text-gray-500 dark:text-gray-400 font-mono mt-0.5 flex items-center gap-2 tabular-nums">
                                                        <span>{b.startTime} – {b.endTime}</span>
                                                        <span className="font-sans text-[11px] bg-gray-100 dark:bg-gray-700 px-1.5 py-0.2 rounded text-gray-600 dark:text-gray-300">
                                                            {formatDurationHours(b.startTime, b.endTime)}
                                                        </span>
                                                        <span className="text-gray-400">{b.date}</span>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3 border-b border-gray-100 dark:border-white/10/70">
                                                    <div className="font-semibold text-gray-900 dark:text-gray-100">
                                                        {b.tool_name}
                                                    </div>
                                                    {toolMeta?.category && (
                                                        <span className="inline-block mt-0.5 text-[11px] font-medium bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300 px-1.5 py-0.5 rounded">
                                                            {toolMeta.category}
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3 border-b border-gray-100 dark:border-white/10/70">
                                                    <div className="flex items-center gap-2.5">
                                                        <span
                                                            aria-hidden="true"
                                                            className="w-7 h-7 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 text-xs font-bold flex items-center justify-center shrink-0"
                                                        >
                                                            {getUserInitials(b.user_name)}
                                                        </span>
                                                        <span className="font-medium text-gray-800 dark:text-gray-200">
                                                            {b.user_name}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3 border-b border-gray-100 dark:border-white/10/70 text-xs text-gray-600 dark:text-gray-300">
                                                    <span className="inline-flex items-center gap-1.5">
                                                        <Icon className="fas fa-folder text-gray-400 text-[11px]" />
                                                        <span>{b.project || 'General'}</span>
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3 border-b border-gray-100 dark:border-white/10/70 whitespace-nowrap">
                                                    <div className="flex items-center gap-1.5">
                                                        {pending ? (
                                                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 bg-amber-100 dark:bg-amber-900/40 dark:text-amber-200 px-2.5 py-0.5 rounded-full border border-amber-300 dark:border-amber-700">
                                                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                                                                Pending Approval
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300 px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800/60">
                                                                <Icon className="fas fa-check text-[9px]" />
                                                                Confirmed
                                                            </span>
                                                        )}
                                                        {past && (
                                                            <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400">
                                                                Past
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3 border-b border-gray-100 dark:border-white/10/70 text-right whitespace-nowrap">
                                                    <div className="inline-flex items-center justify-end gap-1.5">
                                                        {pending && onConfirmApproval && onRejectApproval && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => onConfirmApproval(b)}
                                                                    aria-label={`Confirm ${b.tool_name} booking for ${b.user_name}`}
                                                                    className="btn btn-sm px-2.5 py-1 text-xs bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1"
                                                                    title="Confirm Level II booking"
                                                                >
                                                                    <Icon className="fas fa-check text-[11px]" />
                                                                    <span>Confirm</span>
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => onRejectApproval(b)}
                                                                    aria-label={`Reject ${b.tool_name} booking for ${b.user_name}`}
                                                                    className="btn btn-sm btn-outline-danger px-2.5 py-1 text-xs inline-flex items-center gap-1"
                                                                    title="Reject Level II booking"
                                                                >
                                                                    <Icon className="fas fa-ban text-[11px]" />
                                                                    <span>Reject</span>
                                                                </button>
                                                            </>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => onEdit(b)}
                                                            aria-label={`Edit ${b.tool_name} booking for ${b.user_name}`}
                                                            className="btn btn-sm btn-outline-primary px-2.5 py-1 text-xs inline-flex items-center gap-1"
                                                        >
                                                            <Icon className="fas fa-edit text-[11px]" />
                                                            <span>Edit</span>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => onCancel(b.ids)}
                                                            aria-label={`Delete ${b.tool_name} booking for ${b.user_name}`}
                                                            className="btn btn-sm btn-outline-danger px-2.5 py-1 text-xs inline-flex items-center gap-1"
                                                        >
                                                            <Icon className="fas fa-trash-alt text-[11px]" />
                                                            <span>Delete</span>
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}

                {/* Pagination Footer */}
                <div className="px-4 py-3 border-t dark:border-white/10 bg-gray-50/70 dark:bg-[#0B1120]/40 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-gray-700 dark:text-gray-300">
                    <span className="tabular-nums font-medium">
                        {totalCount ? `${page * pageSize + 1}–${Math.min((page + 1) * pageSize, totalCount)} of ${totalCount}` : '0 bookings'}
                    </span>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            disabled={page === 0 || loading}
                            onClick={() => setPage(p => p - 1)}
                            className="btn btn-secondary btn-sm min-h-[44px] sm:min-h-[34px]"
                        >
                            Previous
                        </button>
                        <button
                            type="button"
                            disabled={(page + 1) * pageSize >= totalCount || loading}
                            onClick={() => setPage(p => p + 1)}
                            className="btn btn-secondary btn-sm min-h-[44px] sm:min-h-[34px]"
                        >
                            Next
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AdminBookingsView;
