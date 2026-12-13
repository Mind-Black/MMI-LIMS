import React, { useMemo, useState } from 'react';
import Icon from './Icon';
import {
    groupBookings,
    isBookingInProgress,
    isBookingPast,
    canFinishBookingEarly,
    isBookingStarted,
    parseCalendarDate,
    timeToMinutes
} from '../utils/bookingUtils';

const formatBookingDate = (dateStr) => {
    if (!dateStr) return '';
    return parseCalendarDate(dateStr)
        .toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
        .replace(',', '');
};

const formatDurationLabel = (startTime, endTime) => {
    const startMins = timeToMinutes(startTime);
    let endMins = timeToMinutes(endTime);
    if (endMins === 0 && startMins > 0) endMins = 1440;
    const mins = endMins - startMins;
    const hrs = mins > 0 ? mins / 60 : 0.5;
    return `${hrs % 1 === 0 ? hrs.toFixed(1) : Number(hrs.toFixed(2))}h`;
};

const BookingList = ({
    bookings = [],
    toolMap = null,
    defaultSort = 'newest',
    onCancel,
    onEdit,
    onFinishEarly,
    onSelectBooking,
    isAdminView = false,
    readOnly = false,
    isFiltered = false,
    onClearFilters,
    emptyMessage,
    showSort = false
}) => {
    const [sortOrder, setSortOrder] = useState(defaultSort);
    const groupedBookings = useMemo(() => {
        const grouped = groupBookings(bookings);
        if (sortOrder === 'soonest') {
            return [...grouped].sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`));
        }
        return sortOrder === 'oldest' ? [...grouped].reverse() : grouped;
    }, [bookings, sortOrder]);

    return (
        <div className="space-y-4">
            {(isAdminView || showSort) && (
                <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-[var(--c3-secondary)] flex items-center gap-2">
                        <span>Sort:</span>
                        <select
                            value={sortOrder}
                            onChange={e => setSortOrder(e.target.value)}
                            className="select-input text-base sm:text-xs py-1 px-2.5 min-h-[44px] sm:min-h-[34px]"
                        >
                            <option value="newest">Newest first</option>
                            <option value="oldest">Oldest first</option>
                        </select>
                    </label>
                    <span className="text-xs text-[var(--c3-muted)] font-medium">
                        {groupedBookings.length} {groupedBookings.length === 1 ? 'booking' : 'bookings'}
                    </span>
                </div>
            )}

            {groupedBookings.length === 0 ? (
                <div className="p-8 text-center border border-[var(--c3-border)] rounded-xl bg-[var(--c3-surface-muted)]/40 text-[var(--c3-muted)]">
                    <Icon className="fas fa-calendar-times text-3xl mb-2 opacity-40 block mx-auto" />
                    <p className="text-sm font-medium">
                        {emptyMessage || (isFiltered ? 'No bookings match these filters.' : isAdminView ? 'No bookings found in the system.' : 'No bookings found.')}
                    </p>
                    {isFiltered && onClearFilters && (
                        <button
                            type="button"
                            onClick={onClearFilters}
                            className="mt-3 min-h-[44px] inline-flex items-center px-3 text-sm text-[var(--c3-teal)] underline font-semibold cursor-pointer"
                        >
                            Clear filters
                        </button>
                    )}
                </div>
            ) : (
                <div className="space-y-2.5">
                    {groupedBookings.map(b => {
                        const toolMeta = toolMap?.get(String(b.tool_id));
                        const durationLabel = formatDurationLabel(b.startTime, b.endTime);
                        const isPending = b.status === 'pending_approval';
                        const isInProgress = !isPending && isBookingInProgress(b);
                        const isPast = !isPending && !isInProgress && isBookingPast(b);
                        const headerAndMeta = (
                            <>
                                {/* Row 1: Tool Name + Status Pill */}
                                <div className="flex items-start justify-between gap-2">
                                    <span className={`font-semibold text-[13px] leading-snug break-words min-w-0 ${onSelectBooking ? 'group-hover:text-[var(--c3-teal)] transition-colors' : ''} ${readOnly ? 'text-[var(--c3-secondary)]' : 'text-[var(--c3-ink)]'}`}>
                                        {b.tool_name}
                                    </span>
                                    {isPending ? (
                                        <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-[#B45309] bg-[#FEF3C7] dark:bg-amber-900/40 dark:text-amber-300 px-2 py-0.5 rounded-full shrink-0" title="Waiting for Tool Responsible confirmation. Slot is tentatively held.">
                                            <span className="w-1.5 h-1.5 rounded-full bg-[#D97706] animate-pulse"></span>
                                            Pending Approval
                                        </span>
                                    ) : isInProgress ? (
                                        <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-[var(--c3-teal)] bg-[var(--c3-teal-soft)] px-2 py-0.5 rounded-full shrink-0">
                                            <span className="w-1.5 h-1.5 rounded-full bg-[#0D9488] animate-pulse"></span>
                                            In Progress
                                        </span>
                                    ) : isPast ? (
                                        <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-[var(--c3-muted)] bg-[var(--c3-surface-muted)] px-2 py-0.5 rounded-full shrink-0">
                                            <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                                            Completed
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-[#1D4ED8] bg-[#EFF6FF] dark:bg-sky-950/50 dark:text-sky-300 px-2 py-0.5 rounded-full shrink-0">
                                            <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]"></span>
                                            Confirmed
                                        </span>
                                    )}
                                </div>

                                {/* Row 2: Date, Time & Project */}
                                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11.5px] text-[var(--c3-secondary)]">
                                    {isAdminView && (
                                        <span className="font-semibold text-[var(--c3-ink)] flex items-center gap-1 mr-1">
                                            <Icon className="fas fa-user text-[10px] text-[var(--c3-muted)]" />
                                            {b.user_name}
                                        </span>
                                    )}
                                    <span>{formatBookingDate(b.date)},</span>
                                    <time className="font-mono text-[10.75px]">{b.startTime}–{b.endTime}</time>
                                    <span className="min-w-0 break-words">· {b.project || 'General'}</span>
                                </div>
                            </>
                        );
                        return (
                            <div
                                key={b.ids[0]}
                                className={`rounded-[9px] border border-[var(--c3-border)] bg-[var(--c3-surface)] px-3 py-2.5 transition-all hover:border-[var(--c3-teal-border)] space-y-1.5 ${
                                    readOnly ? 'opacity-80 bg-[var(--c3-surface-muted)]/50' : ''
                                }`}
                            >
                                {onSelectBooking ? (
                                    <button
                                        type="button"
                                        onClick={() => onSelectBooking(b)}
                                        title="Jump calendar to this week"
                                        className="w-full text-left space-y-1.5 cursor-pointer group"
                                    >
                                        {headerAndMeta}
                                    </button>
                                ) : headerAndMeta}

                                {/* Row 3: Duration/Location pill left + compact text Action Buttons right */}
                                <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] bg-[#F4F7F6] dark:bg-[var(--c3-surface-muted)] text-[11px] text-[var(--c3-muted)] font-medium truncate max-w-[190px]">
                                        <span className="font-mono font-semibold text-[var(--c3-secondary)]">{durationLabel}</span>
                                        {toolMeta?.location ? ` · ${toolMeta.location}` : ''}
                                    </span>
                                    {!readOnly && (
                                        <div className="flex items-center gap-1.5 flex-wrap ml-auto">
                                            {onFinishEarly && canFinishBookingEarly(b) && (
                                                <button
                                                    type="button"
                                                    onClick={() => onFinishEarly(b)}
                                                    className="btn-teal-soft min-h-[var(--target-size)] h-[34px] sm:h-[26px] px-2.5 rounded-[7px] text-[11.5px] font-semibold inline-flex items-center justify-center transition-colors cursor-pointer"
                                                >
                                                    Finish Early
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => onEdit(b)}
                                                className="min-h-[var(--target-size)] h-[34px] sm:h-[26px] px-2.5 rounded-[7px] text-[11.5px] font-medium inline-flex items-center justify-center bg-[var(--c3-surface)] border border-[var(--c3-button-border)] text-[var(--c3-ink)] hover:bg-[var(--c3-teal-tint)] transition-colors cursor-pointer"
                                            >
                                                Edit
                                            </button>
                                            {(!isBookingStarted(b) || isAdminView) && (
                                                <button
                                                    type="button"
                                                    onClick={() => onCancel(b.ids)}
                                                    className="btn-outline-danger min-h-[var(--target-size)] h-[34px] sm:h-[26px] px-2.5 rounded-[7px] text-[11.5px] font-medium inline-flex items-center justify-center transition-colors cursor-pointer"
                                                >
                                                    {isAdminView ? 'Delete' : 'Cancel'}
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default BookingList;
