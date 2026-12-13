import React, { useMemo, useEffect, useRef, useState } from 'react';
import Icon from './Icon';
import {
    groupBookings,
    calculateEventLayout,
    formatLocalDate,
    formatDisplayDate,
    addDays,
    getVilniusCurrentMinutes,
    isVilniusToday,
    getVilniusNow,
    getMonday,
    parseCalendarDate,
    timeToMinutes,
    isBookingInProgress,
    canFinishBookingEarly,
    isBookingStarted,
    LAB_TIMEZONE
} from '../utils/bookingUtils';

const WEEKDAY_SHORT = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);

const UserBookingsCalendar = ({
    bookings,
    currentWeekStart,
    onWeekChange,
    onBookingClick,
    onCancel,
    onFinishEarly,
    lastUpdated,
    onOpenCalendarSync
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

    const PIXELS_PER_30_MINS = 32;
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
            scrollContainerRef.current.scrollTop = slotsFromStart * PIXELS_PER_30_MINS;
        }
    }, [calendarView]);

    const formatDate = (date) => formatLocalDate(date);
    const displayDate = (date) => formatDisplayDate(date);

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
        const endOffset = (endParts[0] - START_HOUR) * 60 + endParts[1];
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
        const newDate = new Date(currentWeekStart);
        newDate.setDate(newDate.getDate() - 7);
        onWeekChange(newDate);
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
        const newDate = new Date(currentWeekStart);
        newDate.setDate(newDate.getDate() + 7);
        onWeekChange(newDate);
    };

    const handleToday = () => {
        const todayStr = getVilniusNow().dateStr;
        setSelectedDate(todayStr);
        onWeekChange(getMonday(todayStr));
    };

    const periodLabel = useMemo(() => {
        if (calendarView === 'day') {
            const d = parseCalendarDate(selectedDate);
            return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
        }
        if (calendarView === 'month') {
            const d = parseCalendarDate(selectedDate);
            return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        }
        return `${displayDate(weekDates[0])} – ${displayDate(weekDates[6])}`;
    }, [calendarView, selectedDate, weekDates]);

    return (
        <>
        {/* Mobile Agenda & 7-Day Strip (Concept 3) */}
        <div className="md:hidden card p-3.5 space-y-3">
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
        <div className={`${mobileWeekView ? 'flex' : 'hidden'} md:flex card flex-col overflow-hidden h-[min(74dvh,740px)]`}>
            {/* Integrated Calendar Header */}
            <div className="px-4 py-3 border-b border-[var(--c3-border)] bg-[var(--c3-surface)] flex flex-wrap items-center justify-between gap-3 shrink-0 transition-colors">
                <div className="flex items-center gap-3 min-w-0 flex-wrap">
                    <h3 className="font-bold text-sm sm:text-base text-[var(--c3-ink)] flex items-center gap-2">
                        <Icon className="fas fa-calendar-alt text-[var(--c3-teal)]" />
                        <span>Weekly Reservation Calendar</span>
                    </h3>
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={handlePrev}
                            className="w-7 h-7 rounded-md border border-[var(--c3-border)] flex items-center justify-center text-[var(--c3-secondary)] hover:bg-[var(--c3-surface-muted)] cursor-pointer"
                            aria-label={calendarView === 'day' ? 'Previous day' : calendarView === 'month' ? 'Previous month' : 'Previous week'}
                            title="Previous"
                        >
                            <Icon aria-hidden="true" className="fas fa-chevron-left text-xs" />
                        </button>
                        <div className="font-semibold text-xs text-[var(--c3-ink)] px-1.5 text-center whitespace-nowrap">
                            {periodLabel}
                        </div>
                        <button
                            type="button"
                            onClick={handleNext}
                            className="w-7 h-7 rounded-md border border-[var(--c3-border)] flex items-center justify-center text-[var(--c3-secondary)] hover:bg-[var(--c3-surface-muted)] cursor-pointer"
                            aria-label={calendarView === 'day' ? 'Next day' : calendarView === 'month' ? 'Next month' : 'Next week'}
                            title="Next"
                        >
                            <Icon aria-hidden="true" className="fas fa-chevron-right text-xs" />
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={handleToday}
                        className="px-2.5 h-7 rounded-lg border border-[var(--c3-button-border)] bg-[var(--c3-surface)] hover:bg-[var(--c3-teal-tint)] text-xs font-semibold text-[var(--c3-ink)] shrink-0 cursor-pointer transition-colors"
                    >
                        Today
                    </button>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                    <div role="group" aria-label="Calendar view" className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--c3-surface-muted)] border border-[var(--c3-border)]">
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
                                className={`px-2.5 h-6 rounded-md text-xs font-semibold transition cursor-pointer ${
                                    calendarView === mode.id
                                        ? 'bg-[var(--c3-teal)] text-white shadow-2xs'
                                        : 'text-[var(--c3-secondary)] hover:text-[var(--c3-ink)]'
                                }`}
                            >
                                {mode.label}
                            </button>
                        ))}
                    </div>
                    <div className="text-[11px] text-[var(--c3-muted)] hidden sm:flex items-center gap-1.5 whitespace-nowrap">
                        <Icon className="fas fa-sync-alt text-[10px]" />
                        <span>{lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : LAB_TIMEZONE}</span>
                    </div>
                    {onOpenCalendarSync && (
                        <button
                            type="button"
                            onClick={onOpenCalendarSync}
                            className="lg:hidden px-2.5 h-7 rounded-lg border border-[var(--c3-button-border)] bg-[var(--c3-surface)] hover:bg-[var(--c3-teal-tint)] text-xs font-semibold text-[var(--c3-teal)] flex items-center gap-1.5 cursor-pointer"
                            title="Subscribe to calendar feed (ICS)"
                        >
                            <Icon className="fas fa-calendar-plus text-xs" />
                            <span>Sync</span>
                        </button>
                    )}
                </div>
            </div>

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
                                        className={`self-end w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center cursor-pointer transition-colors ${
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
                <div ref={scrollContainerRef} tabIndex={0} role="region" aria-label="Weekly reservations grid" className="flex-1 overflow-auto custom-scroll relative select-none">
                    <div className={`${calendarView === 'week' ? 'min-w-[700px]' : ''} flex`}>

                        {/* Time Labels Column */}
                        <div className="w-[58px] shrink-0 bg-[var(--c3-surface)] border-r border-[var(--c3-border)] sticky left-0 z-30 transition-colors">
                            <div className="h-[54px] border-b border-[var(--c3-border)] bg-[var(--c3-surface)] sticky top-0 z-30 transition-colors"></div>
                            <div className="relative">
                                {HOURS.map(hour => (
                                    <div key={hour} className="h-16 border-b border-[var(--c3-border)]/70 pr-2 pt-1 text-right text-[11px] text-[var(--c3-muted)] font-mono">
                                        {hour}
                                    </div>
                                ))}
                                {showCurrentTimeInGrid && (
                                    <div
                                        aria-hidden="true"
                                        style={{ top: `${getCurrentTimeTop()}px` }}
                                        className="absolute right-1.5 -translate-y-1/2 px-1.5 py-0.5 rounded-full bg-[var(--c3-teal)] text-white font-mono text-[10px] font-bold leading-none shadow-xs z-40 pointer-events-none"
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
                                    <div key={dateStr || i} className={`flex-1 ${calendarView === 'week' ? 'min-w-[100px]' : ''} border-r border-[var(--c3-border)] last:border-0 relative transition-colors ${todayCol ? 'bg-[var(--c3-teal-tint)]/55' : ''}`}>
                                        {/* Stacked Two-Line Day Header */}
                                        <div className="h-[54px] border-b border-[var(--c3-border)] bg-[var(--c3-surface)] flex flex-col items-center justify-center gap-0.5 sticky top-0 z-20 transition-colors">
                                            <span className={`text-[11px] font-semibold leading-none ${todayCol ? 'text-[var(--c3-teal)]' : 'text-[var(--c3-muted)]'}`}>
                                                {WEEKDAY_NAMES[dayIdx]}
                                            </span>
                                            <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold leading-none ${
                                                todayCol
                                                    ? 'bg-[var(--c3-teal)] text-white'
                                                    : isWeekend
                                                        ? 'text-[var(--c3-muted)]'
                                                        : 'text-[var(--c3-ink)]'
                                            }`}>
                                                {date.getDate()}
                                            </span>
                                        </div>

                                        {/* Grid Lines */}
                                        <div className="relative">
                                            {HOURS.map(hour => (
                                                <div key={hour} className="h-16 border-b border-[var(--c3-border)]/80">
                                                    <div className="h-8 border-b border-dashed border-[var(--c3-border)]/45"></div>
                                                </div>
                                            ))}

                                            {/* Current Time Indicator */}
                                            {todayCol && (
                                                <div
                                                    aria-hidden="true"
                                                    className="absolute w-full border-b-2 border-[#0F766E] dark:border-teal-400 z-[15] pointer-events-none"
                                                    style={{ top: `${getCurrentTimeTop()}px` }}
                                                    title="Current Time"
                                                >
                                                    <div className="absolute -left-1 -top-[4px] w-2 h-2 bg-[#0F766E] dark:bg-teal-400 rounded-full"></div>
                                                </div>
                                            )}

                                            {/* Events Overlay (Top-Aligned Concept 3 Cards) */}
                                            {positionedBookings.map(booking => {
                                                const isPending = booking.status === 'pending_approval';
                                                const isInProgress = !isPending && isBookingInProgress(booking);
                                                const durationMins = timeToMinutes(booking.endTime) - timeToMinutes(booking.startTime);
                                                const showBottomBadge = durationMins >= 60;
                                                return (
                                                    <button
                                                        key={booking.ids[0]}
                                                        type="button"
                                                        className={`flex flex-col justify-between items-start text-left border border-l-[3px] rounded-lg p-2 text-xs overflow-hidden transition-all hover:z-20 hover:shadow-md cursor-pointer ${
                                                            isPending
                                                                ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-700/60 border-l-amber-500 text-amber-950 dark:text-amber-100'
                                                                : isInProgress
                                                                    ? 'bg-[#E6F5F3] dark:bg-teal-950/65 border-[#B8E3DD] dark:border-teal-700/60 border-l-[#0F766E] dark:border-l-teal-400 text-[#0F514B] dark:text-teal-100'
                                                                    : 'bg-[#EFF6FF] dark:bg-sky-950/60 border-blue-200 dark:border-sky-800/60 border-l-blue-600 dark:border-l-sky-400 text-blue-950 dark:text-sky-100'
                                                        }`}
                                                        style={getEventStyle(booking)}
                                                        onClick={() => onBookingClick && onBookingClick(booking)}
                                                        title={isPending ? 'Pending confirmation by Tool Responsible (tentative hold)' : 'Click to edit booking'}
                                                    >
                                                        <div className="w-full min-w-0 space-y-0.5 pointer-events-none">
                                                            <div className="font-bold truncate text-[11.5px] leading-tight">
                                                                {booking.tool_name}
                                                            </div>
                                                            <div className="opacity-85 font-mono text-[10px] leading-tight truncate">
                                                                {booking.startTime}–{booking.endTime}
                                                            </div>
                                                            {durationMins >= 45 && (
                                                                <div className="opacity-75 truncate text-[10px] leading-tight">
                                                                    {booking.project || 'General'}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {showBottomBadge && (
                                                            <div className="pt-1 pointer-events-none">
                                                                <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold leading-none ${
                                                                    isPending
                                                                        ? 'bg-amber-100 dark:bg-amber-900/70 text-amber-800 dark:text-amber-200'
                                                                        : isInProgress
                                                                            ? 'bg-white/85 dark:bg-teal-900/70 text-[#0F766E] dark:text-teal-200 border border-[#B8E3DD] dark:border-teal-700/60'
                                                                            : 'bg-white/85 dark:bg-sky-900/70 text-blue-700 dark:text-sky-200 border border-blue-200 dark:border-sky-700/60'
                                                                }`}>
                                                                    <span className={`w-1.5 h-1.5 rounded-full ${
                                                                        isPending ? 'bg-amber-500' : isInProgress ? 'bg-teal-500 animate-pulse' : 'bg-blue-500'
                                                                    }`}></span>
                                                                    {isPending ? 'Pending Approval' : isInProgress ? 'In Progress' : 'Confirmed'}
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
