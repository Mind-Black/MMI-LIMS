import React, { useMemo, useState } from 'react';
import Icon from './Icon';
import {
    groupBookings,
    isBookingInProgress,
    canFinishBookingEarly,
    isBookingStarted,
    timeToMinutes
} from '../utils/bookingUtils';

const formatDurationLabel = (startTime, endTime) => {
    const mins = timeToMinutes(endTime) - timeToMinutes(startTime);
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
                        return (
                            <div
                                key={b.ids[0]}
                                className={`rounded-xl border border-[var(--c3-border)] bg-[var(--c3-surface)] p-3.5 transition-all hover:border-[var(--c3-teal-border)] space-y-2.5 ${
                                    readOnly ? 'opacity-80 bg-[var(--c3-surface-muted)]/50' : ''
                                }`}
                            >
                                {/* Row 1: Tool Name + Status Pill */}
                                <div className="flex items-start justify-between gap-2">
                                    <span className={`font-bold text-sm leading-snug break-words min-w-0 ${readOnly ? 'text-[var(--c3-secondary)]' : 'text-[var(--c3-ink)]'}`}>
                                        {b.tool_name}
                                    </span>
                                    {b.status === 'pending_approval' ? (
                                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 bg-amber-100 dark:bg-amber-900/40 dark:text-amber-300 px-2 py-0.5 rounded-full shrink-0" title="Waiting for Tool Responsible confirmation. Slot is tentatively held.">
                                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                                            Pending Approval
                                        </span>
                                    ) : isBookingInProgress(b) ? (
                                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--c3-teal)] bg-[var(--c3-teal-soft)] px-2 py-0.5 rounded-full border border-[var(--c3-teal-border)] shrink-0">
                                            <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-pulse"></span>
                                            In Progress
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 bg-blue-50 dark:bg-sky-950/50 dark:text-sky-300 px-2 py-0.5 rounded-full shrink-0">
                                            <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                                            Confirmed
                                        </span>
                                    )}
                                </div>

                                {/* Row 2: Date, Time & Project */}
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--c3-secondary)]">
                                    {isAdminView && (
                                        <span className="font-semibold text-[var(--c3-ink)] flex items-center gap-1">
                                            <Icon className="fas fa-user text-[10px] text-[var(--c3-muted)]" />
                                            {b.user_name}
                                        </span>
                                    )}
                                    <span className="font-medium">{b.date}</span>
                                    <span className="font-mono">{b.startTime} – {b.endTime}</span>
                                    <span className="min-w-0 break-words text-[var(--c3-muted)]">· {b.project || 'General'}</span>
                                </div>

                                {/* Row 3: Duration/Location left + Action Buttons right */}
                                {!readOnly && (
                                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--c3-border)] flex-wrap">
                                        <span className="text-[11px] text-[var(--c3-muted)] font-mono truncate">
                                            {durationLabel}{toolMeta?.location ? ` · ${toolMeta.location}` : ''}
                                        </span>
                                        <div className="flex items-center gap-1.5 flex-wrap ml-auto">
                                            {onFinishEarly && canFinishBookingEarly(b) && (
                                                <button
                                                    type="button"
                                                    onClick={() => onFinishEarly(b)}
                                                    className="btn btn-sm btn-teal-soft min-h-[44px] sm:min-h-[30px] px-2.5 text-xs flex items-center gap-1 cursor-pointer"
                                                >
                                                    <Icon className="fas fa-check-circle text-xs" />
                                                    <span>Finish Early</span>
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => onEdit(b)}
                                                className="btn btn-sm min-h-[44px] sm:min-h-[30px] px-2.5 text-xs flex items-center gap-1 cursor-pointer bg-[var(--c3-surface)] border border-[var(--c3-button-border)] text-[var(--c3-ink)] hover:bg-[var(--c3-teal-tint)]"
                                            >
                                                <Icon className="fas fa-edit text-xs" />
                                                <span>Edit</span>
                                            </button>
                                            {(!isBookingStarted(b) || isAdminView) && (
                                                <button
                                                    type="button"
                                                    onClick={() => onCancel(b.ids)}
                                                    className="btn btn-sm min-h-[44px] sm:min-h-[30px] px-2.5 text-xs flex items-center gap-1 cursor-pointer btn-outline-danger"
                                                >
                                                    <Icon className={isAdminView ? "fas fa-trash-alt text-xs" : "fas fa-times text-xs"} />
                                                    <span>{isAdminView ? 'Delete' : 'Cancel'}</span>
                                                </button>
                                            )}
                                        </div>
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

export default BookingList;
