import React, { useMemo, useEffect, useRef, useState } from 'react';
import Icon from './Icon';
import {
    groupBookings,
    calculateEventLayout,
    formatLocalDate,
    addDays,
    getVilniusCurrentMinutes,
    isVilniusToday,
    getVilniusNow,
    getMonday,
    parseCalendarDate,
    timeToMinutes,
    isBookingInProgress,
    isBookingPast,
    canFinishBookingEarly,
    isBookingStarted,
    LAB_TIMEZONE
} from '../utils/bookingUtils';

const WEEKDAY_SHORT = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);
const TOOL_CATEGORY_ACCENTS = [
    'bg-[#EFF6FF] dark:bg-sky-950/60 border-[#CBE0FE] dark:border-sky-800/60 border-l-[#2563EB] dark:border-l-sky-400',
    'bg-[#EEF2FF] dark:bg-indigo-950/55 border-[#C7D2FE] dark:border-indigo-800/60 border-l-[#4F46E5] dark:border-l-indigo-400',
    'bg-[#F0F9FF] dark:bg-cyan-950/55 border-[#BAE6FD] dark:border-cyan-800/60 border-l-[#0284C7] dark:border-l-cyan-400',
    'bg-[#F0FDFA] dark:bg-teal-950/50 border-[#CCFBF1] dark:border-teal-800/60 border-l-[#0D9488] dark:border-l-teal-400',
];

const UserBookingsCalendar = ({
    bookings,
    currentWeekStart,
    onWeekChange,
    onBookingClick,
    onCancel,
    onFinishEarly,
    lastUpdated,
    onOpenCalendarSync,
    userInitials = '',
    historyStart = '',
    onLoadOlderHistory,
    onSlotClick
}) => {
    const scrollContainerRef = useRef(null);
    const [mobileDate, setMobileDate] = useState(() => getVilniusNow().dateStr);
    const [mobileWeekView, setMobileWeekView] = useState(false);
    const [calendarView, setCalendarView] = useState('week'); // 'day' | 'week' | 'month'
    const [selectedDate, setSelectedDate] = useState(() => getVilniusNow().dateStr);

    // Helper to get dates for the week (timezone-safe)
    const weekDates = useMemo(() => {
        const dates = [];
        for (let i = 0; i < 7; i++) {
            dates.push(addDays(currentWeekStart, i));
        }
        return dates;
    }, [currentWeekStart]);

    const visibleDates = useMemo(() => {
        if (calendarView === 'day') {
            return [parseCalendarDate(selectedDate)];
        }
        return weekDates;
    }, [calendarView, selectedDate, weekDates]);

    const monthCells = useMemo(() => {
        const anchor = parseCalendarDate(selectedDate);
        const firstOfMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12, 0, 0);
        const gridStart = getMonday(firstOfMonth);
        return Array.from({ length: 42 }, (_, idx) => {
            const d = addDays(gridStart, idx);
            return {
                date: d,
                dateStr: formatLocalDate(d),
                inMonth: d.getMonth() === anchor.getMonth(),
            };
        });
    }, [selectedDate]);

    const PIXELS_PER_30_MINS = 24;
    const START_HOUR = 0;

    const [currentTime, setCurrentTime] = useState(new Date());

    useEffect(() => {
        const timer = setInterval(() => {
            setCurrentTime(new Date());
        }, 30000);
        return () => clearInterval(timer);
    }, []);

    const getCurrentTimeTop = () => {
        const totalMinutes = getVilniusCurrentMinutes(currentTime);
        return (totalMinutes / 30) * PIXELS_PER_30_MINS;
    };

    const currentTimeLabel = useMemo(
        () => getVilniusNow(currentTime).timeStr,
        [currentTime]
    );

    const isToday = (date) => isVilniusToday(date, currentTime);

    // Scroll to 8 AM on mount (and when switching back to hourly grid)
    useEffect(() => {
        if (scrollContainerRef.current && calendarView !== 'month') {
            const hoursFromStart = 8 - START_HOUR;
            const slotsFromStart = hoursFromStart * 2;
            scrollContainerRef.current.scrollTop = Math.max(0, slotsFromStart * PIXELS_PER_30_MINS - 12);
        }
    }, [calendarView]);

    useEffect(() => {
        const weekStartStr = formatLocalDate(currentWeekStart);
        const weekEndStr = formatLocalDate(addDays(currentWeekStart, 6));
        if (selectedDate < weekStartStr || selectedDate > weekEndStr) {
            setSelectedDate(weekStartStr);
        }
    }, [currentWeekStart, selectedDate]);

    const formatDate = (date) => formatLocalDate(date);

    // Group bookings for display
    const groupedBookings = useMemo(() => {
        return groupBookings(bookings);
    }, [bookings]);

    const bookingsByDate = useMemo(() => {
        const map = new Map();
        for (const b of groupedBookings) {
            if (!b.date) continue;
            if (!map.has(b.date)) map.set(b.date, []);
            map.get(b.date).push(b);
        }
        return map;
    }, [groupedBookings]);

    const mobileWeekDates = useMemo(() => {
        const mon = getMonday(mobileDate);
        return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
    }, [mobileDate]);

    const bookingDatesSet = useMemo(() => {
        const set = new Set();
        for (const b of groupedBookings) {
            if (b.date) set.add(b.date);
        }
        return set;
    }, [groupedBookings]);

    const mobileDayBookings = useMemo(
        () => groupedBookings.filter(b => b.date === mobileDate),
        [groupedBookings, mobileDate]
    );

    const getEventStyle = (booking) => {
        const startParts = (booking.startTime || '00:00').split(':').map(Number);
        const endParts = (booking.endTime || '00:30').split(':').map(Number);

        const startOffset = (startParts[0] - START_HOUR) * 60 + startParts[1];
        let endOffset = (endParts[0] - START_HOUR) * 60 + endParts[1];
        if (endOffset === 0 && startOffset > 0) {
            endOffset = (24 - START_HOUR) * 60;
        }
        const duration = Math.max(30, endOffset - startOffset);

        const top = (startOffset / 30) * PIXELS_PER_30_MINS;
        const height = (duration / 30) * PIXELS_PER_30_MINS;

        return {
            top: `${top}px`,
            height: `${height - 2}px`,
            left: booking.left !== undefined ? `${booking.left}%` : '3px',
            width: booking.width !== undefined ? `${booking.width}%` : 'calc(100% - 6px)',
            position: 'absolute',
            zIndex: 10
        };
    };

    const showCurrentTimeInGrid = useMemo(
        () => visibleDates.some(d => isToday(d)),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [visibleDates, currentTime]
    );

    // Navigation across Day / Week / Month
    const handlePrev = () => {
        if (calendarView === 'day') {
            const prev = addDays(selectedDate, -1);
            setSelectedDate(formatDate(prev));
            onWeekChange(getMonday(prev));
            return;
        }
        if (calendarView === 'month') {
            const d = parseCalendarDate(selectedDate);
            const prevMonth = new Date(d.getFullYear(), d.getMonth() - 1, 1, 12, 0, 0);
            setSelectedDate(formatDate(prevMonth));
            onWeekChange(getMonday(prevMonth));
            return;
        }
        const prevWeek = addDays(currentWeekStart, -7);
        setSelectedDate(formatDate(prevWeek));
        onWeekChange(prevWeek);
    };

    const handleNext = () => {
        if (calendarView === 'day') {
            const next = addDays(selectedDate, 1);
            setSelectedDate(formatDate(next));
            onWeekChange(getMonday(next));
            return;
        }
        if (calendarView === 'month') {
            const d = parseCalendarDate(selectedDate);
            const nextMonth = new Date(d.getFullYear(), d.getMonth() + 1, 1, 12, 0, 0);
            setSelectedDate(formatDate(nextMonth));
            onWeekChange(getMonday(nextMonth));
            return;
        }
        const nextWeek = addDays(currentWeekStart, 7);
        setSelectedDate(formatDate(nextWeek));
        onWeekChange(nextWeek);
    };

    const handleToday = () => {
        const todayStr = getVilniusNow().dateStr;
        setSelectedDate(todayStr);
        onWeekChange(getMonday(todayStr));
    };

    const visibleStartStr = useMemo(() => {
        if (calendarView === 'month') return monthCells[0]?.dateStr || '';
        if (calendarView === 'day') return selectedDate;
        return formatDate(currentWeekStart);
    }, [calendarView, monthCells, selectedDate, currentWeekStart]);

    const showHistoryBanner = Boolean(historyStart && visibleStartStr && visibleStartStr < historyStart && onLoadOlderHistory);

    const periodLabel = useMemo(() => {
        if (calendarView === 'day') {
            const d = parseCalendarDate(selectedDate);
            return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
        }
        if (calendarView === 'month') {
            const d = parseCalendarDate(selectedDate);
            return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        }
        const shortOpts = { month: 'short', day: 'numeric' };
        return `${weekDates[0].toLocaleDateString('en-US', shortOpts)} – ${weekDates[6].toLocaleDateString('en-US', shortOpts)}, ${weekDates[6].getFullYear()}`;
    }, [calendarView, selectedDate, weekDates]);

    return (
        <>
        {/* Mobile Agenda & 7-Day Strip (Concept 3) */}
        <div className={`${mobileWeekView ? 'hidden' : ''} md:hidden card p-3.5 space-y-3`}>
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 min-w-0">
                    <button
                        type="button"
                        onClick={() => setMobileDate(formatDate(addDays(mobileDate, -1)))}
                        aria-label="Previous day"
                        className="w-9 h-9 rounded-lg border border-[var(--c3-border)] text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                        <Icon className="fas fa-chevron-left text-xs" />
                    </button>
                    <input
                        type="date"
                        aria-label="Agenda date"
                        value={mobileDate}
                        onChange={e => e.target.value && setMobileDate(e.target.value)}
                        className="input-field text-xs font-semibold py-1.5 px-2 min-h-[36px] min-w-0 max-w-[138px]"
                    />
                    <button
                        type="button"
                        onClick={() => setMobileDate(formatDate(addDays(mobileDate, 1)))}
                        aria-label="Next day"
                        className="w-9 h-9 rounded-lg border border-[var(--c3-border)] text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                        <Icon className="fas fa-chevron-right text-xs" />
                    </button>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                    <button
                        type="button"
                        onClick={() => setMobileDate(getVilniusNow().dateStr)}
                        className="px-2.5 h-8 rounded-lg border border-[var(--c3-button-border)] text-xs font-semibold text-[var(--c3-teal)] hover:bg-[var(--c3-teal-tint)] cursor-pointer"
                    >
                        Today
                    </button>
                    <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--c3-surface-muted)] border border-[var(--c3-border)]">
                        <button
                            type="button"
                            onClick={() => setMobileWeekView(false)}
                            aria-pressed={!mobileWeekView}
                            className={`px-2 h-7 rounded-md text-[11px] font-semibold transition cursor-pointer ${!mobileWeekView ? 'bg-[var(--c3-teal)] text-white shadow-2xs' : 'text-[var(--c3-secondary)]'}`}
                        >
                            Day
                        </button>
                        <button
                            type="button"
                            onClick={() => { onWeekChange(getMonday(mobileDate)); setMobileWeekView(true); }}
                            aria-pressed={mobileWeekView}
                            className={`px-2 h-7 rounded-md text-[11px] font-semibold transition cursor-pointer ${mobileWeekView ? 'bg-[var(--c3-teal)] text-white shadow-2xs' : 'text-[var(--c3-secondary)]'}`}
                        >
                            Week
                        </button>
                    </div>
                </div>
            </div>

            {/* Interactive 7-Day Mini Date Strip */}
            {!mobileWeekView && (
                <div className="grid grid-cols-7 gap-1 pb-2 border-b border-[var(--c3-border)]">
                    {mobileWeekDates.map((d, idx) => {
                        const dStr = formatDate(d);
                        const isSelected = dStr === mobileDate;
                        const isTodayDate = isToday(d);
                        const hasBookings = bookingDatesSet.has(dStr);
                        return (
                            <button
                                key={dStr}
                                type="button"
                                onClick={() => setMobileDate(dStr)}
                                aria-pressed={isSelected}
                                className={`flex flex-col items-center py-1 rounded-lg transition cursor-pointer ${isSelected ? 'bg-[var(--c3-teal-tint)]' : 'hover:bg-[var(--c3-surface-muted)]'}`}
                            >
                                <span className={`text-[10px] font-semibold ${isSelected ? 'text-[var(--c3-teal)]' : 'text-[var(--c3-muted)]'}`}>
                                    {WEEKDAY_SHORT[idx]}
                                </span>
                                <span className={`mt-0.5 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                                    isSelected
                                        ? 'bg-[var(--c3-teal)] text-white'
                                        : isTodayDate
                                            ? 'ring-1 ring-[var(--c3-teal)] text-[var(--c3-teal)]'
                                            : 'text-[var(--c3-ink)]'
                                }`}>
                                    {d.getDate()}
                                </span>
                                <span className={`mt-0.5 w-1 h-1 rounded-full ${hasBookings ? (isSelected ? 'bg-[var(--c3-teal)]' : 'bg-blue-500 dark:bg-sky-400') : 'bg-transparent'}`}></span>
                            </button>
                        );
                    })}
                </div>
            )}

            {/* Day Agenda Cards */}
            {!mobileWeekView && (
                mobileDayBookings.length > 0 ? (
                    <div className="space-y-2.5">
                        {mobileDayBookings.map(booking => {
                            const isPending = booking.status === 'pending_approval';
                            const isInProgress = !isPending && isBookingInProgress(booking);
                            return (
                                <div
                                    key={booking.ids[0]}
                                    className={`p-3 rounded-xl border border-l-4 transition-colors ${
                                        isPending
                                            ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 border-l-amber-500'
                                            : isInProgress
                                                ? 'bg-[var(--c3-teal-soft)] border-[var(--c3-teal-border)] border-l-[var(--c3-teal)]'
                                                : 'bg-blue-50/80 dark:bg-sky-950/40 border-blue-200 dark:border-sky-800/60 border-l-blue-600 dark:border-l-sky-400'
                                    }`}
                                >
                                    <button
                                        type="button"
                                        onClick={() => onBookingClick?.(booking)}
                                        className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                                    >
                                        <div className="min-w-0">
                                            <div className="font-bold text-xs text-[var(--c3-ink)] break-words">
                                                <span className="font-mono">{booking.startTime}–{booking.endTime}</span> · {booking.tool_name}
                                            </div>
                                            <div className="text-[11px] text-[var(--c3-secondary)] truncate mt-0.5">
                                                {booking.project || 'General'}
                                            </div>
                                        </div>
                                        {isPending ? (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 px-2 py-0.5 rounded-full shrink-0">
                                                Pending
                                            </span>
                                        ) : isInProgress ? (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-white/80 dark:bg-teal-900/60 text-[var(--c3-teal)] px-2 py-0.5 rounded-full shrink-0 border border-[var(--c3-teal-border)]">
                                                <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-pulse"></span>
                                                In Progress
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-blue-100/80 dark:bg-sky-900/50 text-blue-700 dark:text-sky-300 px-2 py-0.5 rounded-full shrink-0">
                                                Confirmed
                                            </span>
                                        )}
                                    </button>
                                    <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                                        {onFinishEarly && canFinishBookingEarly(booking) && (
                                            <button
                                                type="button"
                                                onClick={() => onFinishEarly(booking)}
                                                className="btn-teal-soft px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer"
                                            >
                                                Finish Early
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => onBookingClick?.(booking)}
                                            className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--c3-surface)] border border-[var(--c3-button-border)] text-[var(--c3-ink)] hover:bg-[var(--c3-teal-tint)] cursor-pointer"
                                        >
                                            Edit
                                        </button>
                                        {onCancel && !isBookingStarted(booking) && (
                                            <button
                                                type="button"
                                                onClick={() => onCancel(booking.ids)}
                                                className="px-2.5 py-1 rounded-md text-[11px] font-semibold btn-outline-danger cursor-pointer"
                                            >
                                                Cancel
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <p className="text-xs text-[var(--c3-muted)] py-3 text-center">No reservations on this day.</p>
                )
            )}
        </div>

        {/* Desktop & Tablet Weekly Reservation Calendar (Concept 3) */}
        <div className={`${mobileWeekView ? 'flex' : 'hidden'} md:flex card rounded-[14px] flex-col overflow-hidden h-[min(74dvh,740px)] xl:h-full xl:min-h-0`}>
            {/* Integrated 3-Part Calendar Header */}
            <div className="min-h-[54px] px-4 xl:px-5 py-2.5 border-b border-[#EEF2F0] dark:border-[var(--c3-border)] bg-[var(--c3-surface)] flex flex-wrap items-center justify-between gap-3 shrink-0 transition-colors">
                <div className="flex items-center gap-2 min-w-0">
                    {mobileWeekView && (
                        <button
                            type="button"
                            onClick={() => setMobileWeekView(false)}
                            className="md:hidden min-h-[36px] px-2.5 rounded-lg border border-[var(--c3-button-border)] text-xs font-semibold text-[var(--c3-teal)] hover:bg-[var(--c3-teal-tint)] flex items-center gap-1 cursor-pointer shrink-0"
                        >
                            <Icon className="fas fa-arrow-left text-[11px]" />
                            <span>Day</span>
                        </button>
                    )}
                    <h3 className="font-semibold text-[15px] xl:text-[16px] tracking-[-0.015em] text-[var(--c3-ink)] truncate">
                        {calendarView === 'day' ? 'Daily Reservation Calendar' : calendarView === 'month' ? 'Monthly Reservation Calendar' : 'Weekly Reservation Calendar'}
                    </h3>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                    <button
                        type="button"
                        onClick={handlePrev}
                        className="w-[26px] h-[28px] min-w-[var(--target-size)] min-h-[var(--target-size)] rounded-[6px] flex items-center justify-center text-[var(--c3-secondary)] hover:bg-[var(--c3-surface-muted)] cursor-pointer transition-colors"
                        aria-label={calendarView === 'day' ? 'Previous day' : calendarView === 'month' ? 'Previous month' : 'Previous week'}
                        title="Previous"
                    >
                        <Icon aria-hidden="true" className="fas fa-chevron-left text-xs" />
                    </button>
                    <div className="font-semibold text-[13px] text-[var(--c3-ink)] px-1 text-center whitespace-nowrap">
                        {periodLabel}
                    </div>
                    <button
                        type="button"
                        onClick={handleNext}
                        className="w-[26px] h-[28px] min-w-[var(--target-size)] min-h-[var(--target-size)] rounded-[6px] flex items-center justify-center text-[var(--c3-secondary)] hover:bg-[var(--c3-surface-muted)] cursor-pointer transition-colors"
                        aria-label={calendarView === 'day' ? 'Next day' : calendarView === 'month' ? 'Next month' : 'Next week'}
                        title="Next"
                    >
                        <Icon aria-hidden="true" className="fas fa-chevron-right text-xs" />
                    </button>
                    <button
                        type="button"
                        onClick={handleToday}
                        className="ml-1 px-2.5 h-[28px] min-h-[var(--target-size)] rounded-[7px] border border-[var(--c3-button-border)] bg-[var(--c3-surface)] hover:bg-[var(--c3-teal-tint)] text-[11.5px] font-medium text-[var(--c3-ink)] shrink-0 cursor-pointer transition-colors"
                    >
                        Today
                    </button>
                </div>

                <div className="flex items-center gap-3 flex-wrap">
                    <div role="group" aria-label="Calendar view" className="inline-flex items-center gap-0.5 p-[3px] rounded-[8px] bg-[var(--c3-surface-muted)]">
                        {[
                            { id: 'day', label: 'Day' },
                            { id: 'week', label: 'Week' },
                            { id: 'month', label: 'Month' },
                        ].map(mode => (
                            <button
                                key={mode.id}
                                type="button"
                                onClick={() => setCalendarView(mode.id)}
                                aria-pressed={calendarView === mode.id}
                                className={`px-2 h-[24px] min-h-[var(--target-size)] rounded-[5px] text-[11.5px] transition cursor-pointer ${
                                    calendarView === mode.id
                                        ? 'bg-[var(--c3-teal)] text-white font-semibold shadow-2xs'
                                        : 'text-[var(--c3-secondary)] font-medium hover:text-[var(--c3-ink)]'
                                }`}
                            >
                                {mode.label}
                            </button>
                        ))}
                    </div>
                    <div className="text-[12px] text-[var(--c3-muted)] hidden sm:flex items-center gap-1.5 whitespace-nowrap" title={`Refreshed (${LAB_TIMEZONE})`}>
                        <Icon className="fas fa-sync-alt text-[11px]" />
                        <span>{lastUpdated ? `Updated ${getVilniusNow(lastUpdated).timeStr}` : LAB_TIMEZONE}</span>
                    </div>
                    {onOpenCalendarSync && (
                        <button
                            type="button"
                            onClick={onOpenCalendarSync}
                            className="hidden lg:inline-flex items-center gap-1.5 px-2.5 h-[28px] rounded-[7px] border border-[var(--c3-button-border)] bg-[var(--c3-surface)] hover:bg-[var(--c3-teal-tint)] text-[11.5px] font-medium text-[var(--c3-ink)] cursor-pointer transition-colors"
                            title="Subscribe to calendar feed (ICS)"
                        >
                            <Icon className="fas fa-calendar-plus text-xs text-[var(--c3-teal)]" />
                            <span>Sync</span>
                        </button>
                    )}
                </div>
            </div>

            {showHistoryBanner && (
                <div className="px-4 py-1.5 bg-[var(--c3-teal-tint)] border-b border-[var(--c3-border)] flex items-center justify-between gap-2 text-[11.5px] text-[var(--c3-secondary)] shrink-0">
                    <span>Showing personal history from {historyStart} onward.</span>
                    <button
                        type="button"
                        onClick={onLoadOlderHistory}
                        className="font-semibold text-[var(--c3-teal)] hover:underline cursor-pointer shrink-0"
                    >
                        Load older history
                    </button>
                </div>
            )}

            {calendarView === 'month' ? (
                <div className="flex-1 overflow-auto custom-scroll p-3 flex flex-col">
                    <div className="grid grid-cols-7 gap-px bg-[var(--c3-border)] border border-[var(--c3-border)] rounded-xl overflow-hidden flex-1 min-h-[480px]">
                        {WEEKDAY_NAMES.map(day => (
                            <div key={day} className="bg-[var(--c3-surface-muted)]/70 py-2 text-center text-[11px] font-semibold uppercase tracking-wider text-[var(--c3-muted)]">
                                {day}
                            </div>
                        ))}
                        {monthCells.map(cell => {
                            const dayList = bookingsByDate.get(cell.dateStr) || [];
                            const isTodayCell = isToday(cell.date);
                            return (
                                <div
                                    key={cell.dateStr}
                                    className={`bg-[var(--c3-surface)] p-1.5 flex flex-col gap-1 min-h-[84px] ${!cell.inMonth ? 'opacity-45' : ''} ${isTodayCell ? 'bg-[var(--c3-teal-tint)]/60' : ''}`}
                                >
                                    <button
                                        type="button"
                                        onClick={() => { setSelectedDate(cell.dateStr); setCalendarView('day'); onWeekChange(getMonday(cell.dateStr)); }}
                                        className={`self-end w-6 h-6 min-w-[var(--target-size)] min-h-[var(--target-size)] rounded-full text-[11px] font-bold flex items-center justify-center cursor-pointer transition-colors ${
                                            isTodayCell
                                                ? 'bg-[var(--c3-teal)] text-white'
                                                : 'text-[var(--c3-ink)] hover:bg-[var(--c3-surface-muted)]'
                                        }`}
                                        title="View day schedule"
                                    >
                                        {cell.date.getDate()}
                                    </button>
                                    <div className="space-y-1 overflow-y-auto max-h-[76px] custom-scroll">
                                        {dayList.map(booking => {
                                            const isPending = booking.status === 'pending_approval';
                                            const isInProgress = !isPending && isBookingInProgress(booking);
                                            const isPast = !isPending && !isInProgress && isBookingPast(booking);
                                            return (
                                                <button
                                                    key={booking.ids[0]}
                                                    type="button"
                                                    onClick={() => onBookingClick && onBookingClick(booking)}
                                                    className={`w-full text-left px-1.5 py-0.5 rounded border-l-2 text-[10.5px] truncate cursor-pointer ${
                                                        isPending
                                                            ? 'bg-amber-50 dark:bg-amber-950/60 border-l-amber-500 text-amber-950 dark:text-amber-100'
                                                            : isInProgress
                                                                ? 'bg-[#E6F5F3] dark:bg-teal-950/65 border-l-[#0F766E] dark:border-l-teal-400 text-[#0F514B] dark:text-teal-100'
                                                                : isPast
                                                                    ? 'bg-[var(--c3-surface-muted)] border-l-slate-400 text-[var(--c3-muted)] opacity-75'
                                                                    : 'bg-[#EFF6FF] dark:bg-sky-950/60 border-l-blue-600 dark:border-l-sky-400 text-blue-950 dark:text-sky-100'
                                                    }`}
                                                >
                                                    <span className="font-mono">{booking.startTime}</span> {booking.tool_name}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            ) : (
                /* Calendar Grid Container (Week & Day views) */
                <div ref={scrollContainerRef} tabIndex={0} role="region" aria-label="Weekly reservations grid" className="flex-1 overflow-auto custom-scroll relative">
                    <div className={`${calendarView === 'week' ? 'min-w-[700px]' : ''} flex`}>

                        {/* Time Labels Column */}
                        <div className="w-[64px] shrink-0 bg-[var(--c3-surface)] sticky left-0 z-30 transition-colors">
                            <div
                                title={`Lab timezone: ${LAB_TIMEZONE}`}
                                className="h-[50px] border-b border-[#E8EEEC] dark:border-[var(--c3-border)] bg-[var(--c3-surface)] sticky top-0 z-30 flex items-center justify-center text-[9.5px] font-medium text-[var(--c3-muted)] transition-colors"
                            >
                                Vilnius
                            </div>
                            <div className="relative">
                                {HOURS.map((hour, idx) => (
                                    <div key={hour} className="h-[48px] relative flex justify-center">
                                        <span className={`font-mono text-[11.5px] leading-none text-[var(--c3-muted)] bg-[var(--c3-surface)] px-1 ${idx === 0 ? 'translate-y-1' : '-translate-y-1/2'}`}>
                                            {hour}
                                        </span>
                                    </div>
                                ))}
                                {showCurrentTimeInGrid && (
                                    <div
                                        aria-hidden="true"
                                        style={{ top: `${getCurrentTimeTop()}px` }}
                                        className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 px-1.5 py-[3px] rounded-full bg-[var(--c3-teal)] text-white font-mono text-[10.5px] font-bold leading-none shadow-xs z-40 pointer-events-none"
                                    >
                                        {currentTimeLabel}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Days Columns */}
                        <div className="flex-1 flex">
                            {visibleDates.map((date, i) => {
                                const dateStr = formatDate(date);
                                const dayBookings = groupedBookings.filter(b => b.date === dateStr);
                                const positionedBookings = calculateEventLayout(dayBookings);
                                const todayCol = isToday(date);
                                const dayIdx = (date.getDay() + 6) % 7;
                                const isWeekend = dayIdx >= 5;

                                return (
                                    <div key={dateStr || i} className={`flex-1 ${calendarView === 'week' ? 'min-w-[100px]' : ''} border-l border-[#EFF3F1] dark:border-white/[0.06] relative transition-colors ${todayCol ? 'bg-[#F4FBF9] dark:bg-[var(--c3-teal-tint)]' : isWeekend ? 'bg-[#FAFBFA] dark:bg-white/[0.015]' : ''}`}>
                                        {/* Stacked Two-Line Day Header */}
                                        <div className="h-[50px] border-b border-[#E8EEEC] dark:border-[var(--c3-border)] bg-[var(--c3-surface)] flex flex-col items-center justify-center gap-0.5 sticky top-0 z-20 transition-colors">
                                            <span className={`text-[11.5px] font-medium leading-[14px] ${todayCol ? 'text-[var(--c3-teal)] font-semibold' : 'text-[var(--c3-muted)]'}`}>
                                                {WEEKDAY_NAMES[dayIdx]}
                                            </span>
                                            <span className={`w-[26px] h-[26px] rounded-full flex items-center justify-center text-[15px] font-semibold leading-none ${
                                                todayCol
                                                    ? 'bg-[var(--c3-teal)] text-white'
                                                    : isWeekend
                                                        ? 'text-[#94A3B8] dark:text-[var(--c3-muted)]'
                                                        : 'text-[var(--c3-ink)]'
                                            }`}>
                                                {date.getDate()}
                                            </span>
                                        </div>

                                        {/* Grid Lines */}
                                        <div className="relative">
                                            {HOURS.map(hour => (
                                                <button
                                                    key={hour}
                                                    type="button"
                                                    onClick={() => onSlotClick?.(dateStr, hour)}
                                                    aria-label={`Create reservation on ${dateStr} around ${hour}`}
                                                    title={onSlotClick ? `Click to book on ${dateStr}` : undefined}
                                                    className={`block w-full h-[48px] border-b border-[#EFF3F1] dark:border-white/[0.06] ${onSlotClick ? 'hover:bg-[var(--c3-teal-tint)]/75 transition-colors cursor-pointer' : ''}`}
                                                />
                                            ))}

                                            {/* Current Time Indicator */}
                                            {todayCol && (
                                                <div
                                                    aria-hidden="true"
                                                    className="absolute w-full border-b-2 border-[#0F766E] dark:border-teal-400 z-[15] pointer-events-none"
                                                    style={{ top: `${getCurrentTimeTop()}px` }}
                                                    title="Current Time"
                                                >
                                                    <div className="absolute -left-1 -top-[3px] w-[7px] h-[7px] bg-[#0F766E] dark:bg-teal-400 rounded-full"></div>
                                                </div>
                                            )}

                                            {/* Events Overlay (Top-Aligned Concept 3 Cards) */}
                                            {positionedBookings.map(booking => {
                                                const isPending = booking.status === 'pending_approval';
                                                const isInProgress = !isPending && isBookingInProgress(booking);
                                                const isPast = !isPending && !isInProgress && isBookingPast(booking);
                                                const startMins = timeToMinutes(booking.startTime);
                                                let endMins = timeToMinutes(booking.endTime);
                                                if (endMins === 0 && startMins > 0) endMins = 1440;
                                                const durationMins = Math.max(30, endMins - startMins);
                                                const isMicro = durationMins <= 30;
                                                const isShort = durationMins > 30 && durationMins <= 60;
                                                const isNarrow = booking.width !== undefined && booking.width < 100;
                                                const showProject = durationMins >= 75;
                                                const showBottomBadge = durationMins >= 120;
                                                const padClass = isMicro
                                                    ? 'justify-center py-0 px-1.5'
                                                    : durationMins <= 45
                                                        ? `py-0.5 ${isNarrow ? 'px-1.5' : 'px-2'}`
                                                        : durationMins < 120
                                                            ? `py-1 ${isNarrow ? 'px-1.5' : 'px-2'}`
                                                            : `py-1.5 ${isNarrow ? 'px-1.5' : 'px-2.5'}`;
                                                const accentClass = TOOL_CATEGORY_ACCENTS[Math.abs(Number(booking.tool_id || 0)) % TOOL_CATEGORY_ACCENTS.length];
                                                const statusLabel = isPending ? 'Pending Approval' : isInProgress ? 'In Progress' : isPast ? 'Completed' : 'Confirmed';
                                                const baseStyle = getEventStyle(booking);
                                                if (isInProgress && durationMins > 0) {
                                                    const nowMins = getVilniusCurrentMinutes(currentTime);
                                                    const elapsedPct = Math.max(0, Math.min(100, ((nowMins - startMins) / durationMins) * 100));
                                                    baseStyle.backgroundImage = `linear-gradient(to bottom, var(--c3-event-elapsed) 0%, var(--c3-event-elapsed) ${elapsedPct.toFixed(1)}%, var(--c3-event-remaining) ${elapsedPct.toFixed(1)}%, var(--c3-event-remaining) 100%)`;
                                                }
                                                return (
                                                    <button
                                                        key={booking.ids[0]}
                                                        type="button"
                                                        className={`flex flex-col items-start text-left border border-l-[3.5px] rounded-[8px] text-xs overflow-hidden transition-all hover:z-20 hover:shadow-md cursor-pointer ${padClass} ${
                                                            isPending
                                                                ? 'bg-[#FEF8E7] dark:bg-amber-950/60 border-[#F7DFAA] dark:border-amber-700/60 border-l-[#D97706] text-[var(--c3-ink)]'
                                                                : isInProgress
                                                                    ? 'bg-[#E6F5F3] dark:bg-teal-950/65 border-[#B8DFD8] dark:border-teal-700/60 border-l-[#0F766E] dark:border-l-teal-400 text-[var(--c3-ink)]'
                                                                    : isPast
                                                                        ? `${accentClass} text-[var(--c3-secondary)] opacity-60 saturate-50`
                                                                        : `${accentClass} text-[var(--c3-ink)]`
                                                        }`}
                                                        style={baseStyle}
                                                        onClick={() => onBookingClick && onBookingClick(booking)}
                                                        title={`${booking.tool_name}\n${booking.startTime} – ${booking.endTime} · ${booking.project || 'General'}\n${isPending ? 'Pending Approval (click to edit)' : `${statusLabel} (click to view/edit)`}`}
                                                    >
                                                        {isMicro ? (
                                                            isNarrow ? (
                                                                <div className="w-full min-w-0 truncate leading-none pointer-events-none">
                                                                    <span className="font-bold text-[11px]">{booking.tool_name}</span>
                                                                    <span className="font-mono text-[10px] text-[var(--c3-secondary)] ml-1">{booking.startTime} – {booking.endTime}</span>
                                                                </div>
                                                            ) : (
                                                                <div className="w-full min-w-0 flex items-center justify-between gap-1.5 leading-none pointer-events-none">
                                                                    <span className="min-w-0 flex-1 truncate font-bold text-[11px] leading-none">{booking.tool_name}</span>
                                                                    <span className="shrink-0 font-mono text-[10px] leading-none text-[var(--c3-secondary)]">{booking.startTime} – {booking.endTime}</span>
                                                                </div>
                                                            )
                                                        ) : (
                                                            <div className={`w-full min-w-0 pointer-events-none ${isShort ? 'space-y-0' : 'space-y-0.5'}`}>
                                                                <div className={`font-bold ${isShort ? 'text-[11.5px] truncate' : durationMins < 120 ? 'text-[12px] truncate' : 'text-[12px] line-clamp-2'} leading-[1.2]`}>
                                                                    {booking.tool_name}
                                                                </div>
                                                                <div className="text-[var(--c3-secondary)] font-mono text-[10.5px] leading-[1.15] truncate">
                                                                    {booking.startTime} – {booking.endTime}
                                                                </div>
                                                                {showProject && (
                                                                    <div className="text-[var(--c3-secondary)] truncate text-[10.5px] leading-[1.15]">
                                                                        {booking.project || 'General'}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}
                                                        {showBottomBadge && (
                                                            <div className="pt-1 flex items-center gap-1 pointer-events-none">
                                                                {isInProgress && userInitials && (
                                                                    <span className="w-[19px] h-[19px] rounded-full bg-white dark:bg-teal-950 border border-[#99F6E4] dark:border-teal-700 text-[8.5px] font-bold text-[var(--c3-teal)] flex items-center justify-center shrink-0">
                                                                        {userInitials}
                                                                    </span>
                                                                )}
                                                                <span className={`inline-flex items-center gap-1 px-1.5 py-[2.5px] rounded-full text-[9.5px] font-semibold leading-none ${
                                                                    isPending
                                                                        ? 'bg-[#FEF3C7] dark:bg-amber-900/70 text-[#B45309] dark:text-amber-200'
                                                                        : isInProgress
                                                                            ? 'bg-white dark:bg-teal-900/80 text-[#0F766E] dark:text-teal-200 ring-1 ring-inset ring-[var(--c3-teal-border)]'
                                                                            : isPast
                                                                                ? 'bg-[var(--c3-surface)] dark:bg-slate-800/80 text-[var(--c3-muted)] ring-1 ring-inset ring-[var(--c3-border)]'
                                                                                : 'bg-[#EFF6FF] dark:bg-sky-900/80 text-[#1D4ED8] dark:text-sky-200 ring-1 ring-inset ring-[#CBE0FE] dark:ring-sky-700/60'
                                                                }`}>
                                                                    <span className={`w-[5px] h-[5px] rounded-full ${
                                                                        isPending ? 'bg-[#D97706]' : isInProgress ? 'bg-[#0D9488] animate-pulse' : isPast ? 'bg-slate-400' : 'bg-[#2563EB]'
                                                                    }`}></span>
                                                                    {statusLabel}
                                                                </span>
                                                            </div>
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}
        </div>
        </>
    );
};

export default UserBookingsCalendar;
