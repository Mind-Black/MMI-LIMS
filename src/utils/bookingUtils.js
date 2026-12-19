/**
 * Centralized booking utilities for MMI-LIMS
 * Lab timezone: Europe/Vilnius
 */

export const LAB_TIMEZONE = 'Europe/Vilnius';
const vilniusFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: LAB_TIMEZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
});

/**
 * Converts a time string (HH:MM or HH:MM:SS) to minutes from midnight.
 * Clamps safely to [0, 1440].
 */
export const timeToMinutes = (timeStr) => {
    if (!timeStr || typeof timeStr !== 'string') return 0;
    const parts = timeStr.split(':').map(Number);
    const h = isNaN(parts[0]) ? 0 : parts[0];
    const m = isNaN(parts[1]) ? 0 : parts[1];
    return Math.max(0, Math.min(1440, (h * 60) + m));
};

/**
 * Converts total minutes from midnight into HH:MM string.
 * Clamps between 00:00 and 24:00.
 */
export const minutesToTime = (totalMins) => {
    const clamped = Math.max(0, Math.min(1440, Math.round(totalMins)));
    const h = Math.floor(clamped / 60);
    const m = clamped % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/**
 * Rounds minutes to the nearest slot increment (default 30 mins).
 */
export const roundToNearestSlot = (minutes, slotSize = 30) => {
    return Math.round(minutes / slotSize) * slotSize;
};

/**
 * Returns the time string 30 minutes after timeStr.
 */
export const getNextSlotTime = (timeStr) => {
    const mins = timeToMinutes(timeStr);
    return minutesToTime(mins + 30);
};

/**
 * Parses calendar dates safely at local noon to avoid UTC midnight shifts
 * across differing timezones (Fixes R6).
 */
export const parseCalendarDate = (dateVal) => {
    if (!dateVal) return new Date();
    if (dateVal instanceof Date) return new Date(dateVal.getFullYear(), dateVal.getMonth(), dateVal.getDate(), 12, 0, 0);
    const dateStr = String(dateVal).split('T')[0];
    const parts = dateStr.split('-').map(Number);
    if (parts.length === 3 && !parts.some(isNaN)) {
        return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
    }
    const d = new Date(dateVal);
    return isNaN(d.getTime()) ? new Date() : new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);
};

/**
 * Returns Monday of the week for a given calendar date without timezone shift (Fixes R6).
 */
export const getMonday = (dateVal) => {
    const d = parseCalendarDate(dateVal);
    const day = d.getDay(); // 0 is Sunday, 1 is Monday...
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    d.setDate(diff);
    return d;
};

/**
 * Adds days to a calendar date safely.
 */
export const addDays = (dateVal, days) => {
    const d = parseCalendarDate(dateVal);
    d.setDate(d.getDate() + days);
    return d;
};

/**
 * Formats a Date object or date string as YYYY-MM-DD using calendar components.
 */
export const formatLocalDate = (date) => {
    if (!date) return '';
    const d = parseCalendarDate(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

/**
 * Converts a Europe/Vilnius date string ('YYYY-MM-DD') and time string ('HH:mm')
 * to exact UTC epoch milliseconds (Fixes R6).
 */
export const getVilniusInstant = (dateStr, timeStr = '00:00') => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const [hh, mm] = timeStr.slice(0, 5).split(':').map(Number);
    const utcGuess = Date.UTC(y, m - 1, d, hh, mm, 0);

    const parts = vilniusFormatter.formatToParts(new Date(utcGuess));
    const getPart = (type) => Number(parts.find(p => p.type === type)?.value || 0);
    const vY = getPart('year');
    const vM = getPart('month');
    const vD = getPart('day');
    let vH = getPart('hour');
    if (vH === 24) vH = 0;
    const vMin = getPart('minute');

    const vilniusAsUtc = Date.UTC(vY, vM - 1, vD, vH, vMin, 0);
    const offsetMs = vilniusAsUtc - utcGuess;

    return utcGuess - offsetMs;
};

/**
 * Checks whether a booking has already ended.
 * Timezone-authoritative across all browser locations (Vilnius, UTC, LA, Tokyo) (Fixes R6).
 */
export const isBookingPast = (booking) => {
    if (!booking) return false;

    // 1. Authoritative UTC instant from database range column
    if (booking.ends_at) {
        const endTimeMs = new Date(booking.ends_at).getTime();
        if (!isNaN(endTimeMs)) {
            return endTimeMs < Date.now();
        }
    }

    // 2. Legacy fallback: parse date + end_time in Europe/Vilnius
    const dateStr = booking.date;
    const timeStr = booking.end_time || booking.endTime || booking.time || '23:59';
    if (!dateStr) return false;

    return getVilniusInstant(dateStr, timeStr) < Date.now();
};

/**
 * Checks whether a booking is currently in progress.
 * Timezone-authoritative across all browser locations (Vilnius, UTC, LA, Tokyo) (Fixes R6).
 */
export const isBookingInProgress = (booking) => {
    if (!booking) return false;
    const now = Date.now();

    // 1. Authoritative UTC instants from database range columns
    if (booking.starts_at && booking.ends_at) {
        const startMs = new Date(booking.starts_at).getTime();
        const endMs = new Date(booking.ends_at).getTime();
        if (!isNaN(startMs) && !isNaN(endMs)) {
            return startMs <= now && endMs > now;
        }
    }

    // 2. Legacy fallback: parse date + start/end in Europe/Vilnius
    const dateStr = booking.date;
    if (!dateStr) return false;
    const startTimeStr = booking.time || booking.startTime || '00:00';
    const endTimeStr = booking.end_time || booking.endTime || '23:59';

    const startMs = getVilniusInstant(dateStr, startTimeStr);
    const endMs = getVilniusInstant(dateStr, endTimeStr);

    return !isNaN(startMs) && !isNaN(endMs) && startMs <= now && endMs > now;
};

/**
 * Returns current date and time components in Europe/Vilnius timezone.
 * Authoritative for lab time regardless of browser timezone.
 */
export const getVilniusNow = (nowVal = new Date()) => {
    const d = nowVal instanceof Date ? nowVal : new Date(nowVal);
    const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: LAB_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    });
    const parts = formatter.formatToParts(d);
    const getPart = (type) => Number(parts.find(p => p.type === type)?.value || 0);
    const year = getPart('year');
    const month = getPart('month');
    const day = getPart('day');
    let hour = getPart('hour');
    if (hour === 24) hour = 0;
    const minute = getPart('minute');
    const second = getPart('second');
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const timeStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    return { year, month, day, hour, minute, second, dateStr, timeStr };
};

/**
 * Returns total minutes from midnight in Europe/Vilnius.
 */
export const getVilniusCurrentMinutes = (nowVal = new Date()) => {
    const { hour, minute } = getVilniusNow(nowVal);
    return (hour * 60) + minute;
};

/**
 * Checks whether a given calendar date corresponds to today in Europe/Vilnius.
 */
export const isVilniusToday = (dateVal, nowVal = new Date()) => {
    if (!dateVal) return false;
    const dStr = formatLocalDate(dateVal);
    const { dateStr } = getVilniusNow(nowVal);
    return dStr === dateStr;
};

/**
 * Checks whether a booking has already started in Europe/Vilnius.
 */
export const isBookingStarted = (booking) => {
    if (!booking) return false;
    if (booking.starts_at) {
        const startMs = new Date(booking.starts_at).getTime();
        if (!isNaN(startMs)) return startMs <= Date.now();
    }
    const dateStr = booking.date;
    const timeStr = booking.startTime || booking.time || '00:00';
    if (!dateStr) return false;
    return getVilniusInstant(dateStr, timeStr) <= Date.now();
};

/**
 * Checks whether a booking slot starting at timeStr on dateStr has already passed
 * and can no longer be booked. A slot is considered in the past only once its duration
 * has concluded (i.e. after its end time), allowing users to book the current ongoing slot.
 * Timezone-authoritative for Europe/Vilnius.
 */
export const isSlotInPast = (dateStr, timeStr, nowVal = new Date()) => {
    if (!dateStr || !timeStr) return false;
    const slotEndTimeStr = getNextSlotTime(timeStr);
    const slotEndMs = getVilniusInstant(dateStr, slotEndTimeStr);
    const nowMs = nowVal instanceof Date ? nowVal.getTime() : new Date(nowVal).getTime();
    return slotEndMs <= nowMs;
};


/**
 * Formats a date string or Date object for UI display
 */
export const formatDisplayDate = (date) => {
    try {
        const d = parseCalendarDate(date);
        return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    } catch {
        return 'Invalid Date';
    }
};

export const TOOL_ACCESS_LEVELS = {
    NONE: 'none',
    LEVEL_1: 'level_1', // Training (Cannot book)
    LEVEL_2: 'level_2', // Supervised (Booking requires confirmation, holds slot tentatively)
    LEVEL_3: 'level_3'  // Independent (Direct booking)
};

export const ACCESS_LEVEL_LABELS = {
    none: 'No License',
    level_1: 'Level I – In Training',
    level_2: 'Level II – Supervised',
    level_3: 'Level III – Independent'
};

export const LICENSE_EXPIRING_SOON_DAYS = 30;

/**
 * Evaluates license expiration and effective access level for a user_tool_licenses record.
 * - Expired Level III downgrades to Level II (requires confirmation) until recertified.
 * - Expired Level II blocks booking ('none') until recertified.
 */
export const getLicenseStatus = (licenseRecord, nowDate = new Date()) => {
    if (!licenseRecord || !licenseRecord.level || licenseRecord.level === TOOL_ACCESS_LEVELS.NONE) {
        return {
            level: TOOL_ACCESS_LEVELS.NONE,
            effectiveLevel: TOOL_ACCESS_LEVELS.NONE,
            grantedAt: null,
            expiresAt: null,
            isExpired: false,
            isExpiringSoon: false,
            daysRemaining: null
        };
    }

    const level = licenseRecord.level;
    const expiresAt = licenseRecord.expires_at || null;
    const grantedAt = licenseRecord.granted_at || null;

    if (!expiresAt) {
        return {
            level,
            effectiveLevel: level,
            grantedAt,
            expiresAt: null,
            isExpired: false,
            isExpiringSoon: false,
            daysRemaining: null
        };
    }

    const expMs = new Date(expiresAt).getTime();
    const nowMs = nowDate instanceof Date ? nowDate.getTime() : new Date(nowDate).getTime();

    if (isNaN(expMs)) {
        return {
            level,
            effectiveLevel: level,
            grantedAt,
            expiresAt,
            isExpired: false,
            isExpiringSoon: false,
            daysRemaining: null
        };
    }

    const isExpired = expMs <= nowMs;
    const daysRemaining = Math.ceil((expMs - nowMs) / 86400000);
    const isExpiringSoon = !isExpired && daysRemaining <= LICENSE_EXPIRING_SOON_DAYS;

    let effectiveLevel = level;
    if (isExpired) {
        if (level === TOOL_ACCESS_LEVELS.LEVEL_3) {
            effectiveLevel = TOOL_ACCESS_LEVELS.LEVEL_2;
        } else if (level === TOOL_ACCESS_LEVELS.LEVEL_2) {
            effectiveLevel = TOOL_ACCESS_LEVELS.NONE;
        }
    }

    return {
        level,
        effectiveLevel,
        grantedAt,
        expiresAt,
        isExpired,
        isExpiringSoon,
        daysRemaining
    };
};

/**
 * Resolves a user's raw access level for a tool from profile.licenses (or profile.tool_licenses).
 * Tool Responsibles (when `tool` is supplied) automatically hold Level III access.
 * Supports:
 * - Object format: { "1": "level_2" }
 * - Array format (legacy backwards compatibility): ["1", 2] -> 'level_3'
 */
export const getToolAccessLevel = (profile, toolId, tool = null) => {
    if (!profile || toolId == null) return TOOL_ACCESS_LEVELS.NONE;

    if (tool && isToolResponsibleUser(tool, profile)) {
        return TOOL_ACCESS_LEVELS.LEVEL_3;
    }

    const record = profile.tool_licenses?.[toolId] || profile.tool_licenses?.[String(toolId)];
    if (record?.level && Object.values(TOOL_ACCESS_LEVELS).includes(record.level)) {
        return record.level;
    }

    if (!profile.licenses) return TOOL_ACCESS_LEVELS.NONE;

    // Legacy array format
    if (Array.isArray(profile.licenses)) {
        const has = profile.licenses.includes(toolId) ||
            profile.licenses.includes(String(toolId)) ||
            profile.licenses.includes(Number(toolId));
        return has ? TOOL_ACCESS_LEVELS.LEVEL_3 : TOOL_ACCESS_LEVELS.NONE;
    }

    // Object format: { [toolId]: 'level_1' | 'level_2' | 'level_3' }
    if (typeof profile.licenses === 'object') {
        const val = profile.licenses[toolId] || profile.licenses[String(toolId)];
        if (val && Object.values(TOOL_ACCESS_LEVELS).includes(val)) {
            return val;
        }
    }

    return TOOL_ACCESS_LEVELS.NONE;
};

/**
 * Checks if a user is designated as Tool Responsible (primary or secondary) for a tool.
 */
export const isToolResponsibleUser = (tool, userOrProfile) => {
    if (!tool || !userOrProfile) return false;
    const uid = userOrProfile.id;
    if (!uid) return false;
    return tool.primary_responsible_id === uid || tool.secondary_responsible_id === uid;
};

/**
 * Centralized equipment booking eligibility check.
 * Handles license-free equipment (tool.license_req = false), 3-tier access levels, license expiry, and admin overrides.
 */
export const checkBookingEligibility = (tool, profile, isAdminOverride = false, nowDate = new Date()) => {
    if (!tool) {
        return { canBook: false, level: TOOL_ACCESS_LEVELS.NONE, reason: 'Tool details missing' };
    }
    const isAdmin = profile?.access_level === 'admin';
    if (isAdmin || isAdminOverride) {
        return { canBook: true, level: TOOL_ACCESS_LEVELS.LEVEL_3, requiresConfirmation: false, reason: null };
    }
    if (!profile?.is_approved) {
        return { canBook: false, level: TOOL_ACCESS_LEVELS.NONE, reason: 'Your account is pending administrator approval' };
    }
    if (tool.status !== 'up') {
        return { canBook: false, level: TOOL_ACCESS_LEVELS.NONE, reason: `Equipment is currently ${tool.status}` };
    }
    if (!tool.license_req) {
        return { canBook: true, level: TOOL_ACCESS_LEVELS.LEVEL_3, requiresConfirmation: false, reason: null };
    }
    if (isToolResponsibleUser(tool, profile)) {
        return {
            canBook: true,
            level: TOOL_ACCESS_LEVELS.LEVEL_3,
            rawLevel: TOOL_ACCESS_LEVELS.LEVEL_3,
            isExpired: false,
            isExpiringSoon: false,
            expiresAt: null,
            daysRemaining: null,
            requiresConfirmation: false,
            reason: null
        };
    }

    const licenseRecord = profile?.tool_licenses?.[tool.id] || profile?.tool_licenses?.[String(tool.id)];
    const rawLevel = getToolAccessLevel(profile, tool.id);
    const status = licenseRecord
        ? getLicenseStatus(licenseRecord, nowDate)
        : {
            level: rawLevel,
            effectiveLevel: rawLevel,
            grantedAt: null,
            expiresAt: null,
            isExpired: false,
            isExpiringSoon: false,
            daysRemaining: null
        };

    if (status.isExpired && status.level === TOOL_ACCESS_LEVELS.LEVEL_2) {
        return {
            canBook: false,
            level: TOOL_ACCESS_LEVELS.NONE,
            rawLevel: TOOL_ACCESS_LEVELS.LEVEL_2,
            isExpired: true,
            isExpiringSoon: false,
            expiresAt: status.expiresAt,
            canApply: false,
            requiresConfirmation: false,
            reason: 'Your Level II license has expired. Contact the Tool Responsible for recertification.'
        };
    }

    if (status.isExpired && status.level === TOOL_ACCESS_LEVELS.LEVEL_3) {
        return {
            canBook: true,
            level: TOOL_ACCESS_LEVELS.LEVEL_2,
            rawLevel: TOOL_ACCESS_LEVELS.LEVEL_3,
            isExpired: true,
            isExpiringSoon: false,
            expiresAt: status.expiresAt,
            requiresConfirmation: true,
            reason: 'Your Level III annual safety recertification has expired. Bookings require Tool Responsible confirmation until recertified.'
        };
    }

    const level = status.effectiveLevel;

    if (level === TOOL_ACCESS_LEVELS.NONE) {
        return {
            canBook: false,
            level: TOOL_ACCESS_LEVELS.NONE,
            canApply: true,
            requiresConfirmation: false,
            reason: 'License required for this equipment'
        };
    }

    if (level === TOOL_ACCESS_LEVELS.LEVEL_1) {
        return {
            canBook: false,
            level: TOOL_ACCESS_LEVELS.LEVEL_1,
            canApply: false,
            requiresConfirmation: false,
            reason: 'Level I users are undergoing training and cannot book'
        };
    }

    if (level === TOOL_ACCESS_LEVELS.LEVEL_2) {
        return {
            canBook: true,
            level: TOOL_ACCESS_LEVELS.LEVEL_2,
            rawLevel: status.level,
            isExpired: false,
            isExpiringSoon: status.isExpiringSoon,
            expiresAt: status.expiresAt,
            daysRemaining: status.daysRemaining,
            requiresConfirmation: true,
            reason: null
        };
    }

    if (level === TOOL_ACCESS_LEVELS.LEVEL_3) {
        return {
            canBook: true,
            level: TOOL_ACCESS_LEVELS.LEVEL_3,
            rawLevel: status.level,
            isExpired: false,
            isExpiringSoon: status.isExpiringSoon,
            expiresAt: status.expiresAt,
            daysRemaining: status.daysRemaining,
            requiresConfirmation: false,
            reason: null
        };
    }

    return { canBook: false, level: TOOL_ACCESS_LEVELS.NONE, reason: 'License required for this equipment' };
};

/**
 * Computes the rounded-up 30-minute early end slot for an active confirmed booking.
 * Returns null if the booking is not in progress or is already in its final 30-minute slot.
 */
export const getRoundedEarlyEndSlot = (booking, nowDate = new Date()) => {
    if (!booking) return null;
    const nowMs = nowDate instanceof Date ? nowDate.getTime() : new Date(nowDate).getTime();
    if (isNaN(nowMs)) return null;

    const startMs = booking.starts_at
        ? new Date(booking.starts_at).getTime()
        : (booking.date ? getVilniusInstant(booking.date, booking.startTime || booking.time || '00:00') : NaN);
    const endMs = booking.ends_at
        ? new Date(booking.ends_at).getTime()
        : (booking.date ? getVilniusInstant(booking.date, booking.endTime || booking.end_time || '23:59') : NaN);

    if (isNaN(startMs) || isNaN(endMs)) return null;
    if (startMs > nowMs || endMs <= nowMs) return null;

    const roundedMs = Math.floor(nowMs / 1800000) * 1800000 + 1800000;
    const newEndMs = Math.max(roundedMs, startMs + 1800000);
    if (newEndMs >= endMs) return null;

    const newEndTime = getVilniusNow(new Date(newEndMs)).timeStr;
    const oldEndTime = (booking.endTime || booking.end_time)
        ? String(booking.endTime || booking.end_time).slice(0, 5)
        : getVilniusNow(new Date(endMs)).timeStr;

    return {
        newEndMs,
        newEndTime,
        oldEndTime,
        releasedMinutes: Math.round((endMs - newEndMs) / 60000)
    };
};

/**
 * Returns true when an active confirmed booking has at least one 30-minute slot left to release.
 */
export const canFinishBookingEarly = (booking, nowDate = new Date()) => {
    return Boolean(booking && booking.status === 'confirmed' && getRoundedEarlyEndSlot(booking, nowDate));
};

/**
 * Validates candidate booking ranges against per-tool quotas:
 * - max_hours_per_booking
 * - max_advance_days
 * - cooldown_minutes (per-user on same tool)
 * - turnaround_minutes (tool-wide across all users)
 * Bypassed when isManagerOverride is true (Admin or Tool Responsible).
 */
export const validateToolBookingQuotas = (
    tool,
    ranges,
    existingBookings = [],
    userId = null,
    isManagerOverride = false,
    nowDate = new Date()
) => {
    if (!tool || isManagerOverride || !Array.isArray(ranges) || ranges.length === 0) {
        return { valid: true, errors: [] };
    }

    const maxHours = tool.max_hours_per_booking != null ? Number(tool.max_hours_per_booking) : null;
    const maxAdvanceDays = tool.max_advance_days != null ? Number(tool.max_advance_days) : null;
    const cooldownMins = tool.cooldown_minutes != null ? Number(tool.cooldown_minutes) : null;
    const turnaroundMins = tool.turnaround_minutes != null ? Number(tool.turnaround_minutes) : null;

    const errors = [];
    const todayStr = getVilniusNow(nowDate).dateStr;
    const maxDateStr = maxAdvanceDays != null ? formatLocalDate(addDays(todayStr, maxAdvanceDays)) : null;

    const resolveWindowMs = (item) => {
        if (item.starts_at && item.ends_at) {
            const s = new Date(item.starts_at).getTime();
            const e = new Date(item.ends_at).getTime();
            if (!isNaN(s) && !isNaN(e)) return { startMs: s, endMs: e };
        }
        const dateStr = item.date;
        const startStr = String(item.startTime || item.time || '00:00').slice(0, 5);
        const endStr = String(item.endTime || item.end_time || getNextSlotTime(startStr)).slice(0, 5);
        const endDateStr = endStr <= startStr ? formatLocalDate(addDays(dateStr, 1)) : dateStr;
        return {
            startMs: getVilniusInstant(dateStr, startStr),
            endMs: getVilniusInstant(endDateStr, endStr)
        };
    };

    const activePeerBookings = (existingBookings || [])
        .filter(b => b && b.status !== 'rejected' && b.status !== 'cancelled' && String(b.tool_id) === String(tool.id))
        .map(b => ({
            ...b,
            ...resolveWindowMs(b)
        }));

    const acceptedBatch = [];

    for (const r of ranges) {
        const ignoreSet = new Set(Array.isArray(r.ignoredIds) ? r.ignoredIds : (r.ignoredIds != null ? [r.ignoredIds] : []));
        const { startMs, endMs } = resolveWindowMs(r);
        const durationHours = (endMs - startMs) / 3600000;

        if (maxHours != null && maxHours > 0 && durationHours > maxHours) {
            errors.push(`Booking duration (${durationHours.toFixed(1).replace(/\.0$/, '')}h) exceeds the ${maxHours}h limit per booking for ${tool.name}.`);
        }

        if (maxDateStr && r.date > maxDateStr) {
            errors.push(`Cannot book ${tool.name} more than ${maxAdvanceDays} day${maxAdvanceDays === 1 ? '' : 's'} in advance (latest: ${maxDateStr}).`);
        }

        const peers = [
            ...activePeerBookings.filter(b => {
                if (b.id != null && ignoreSet.has(b.id)) return false;
                if (Array.isArray(b.ids) && b.ids.some(id => ignoreSet.has(id))) return false;
                return true;
            }),
            ...acceptedBatch
        ];

        if (cooldownMins != null && cooldownMins > 0 && userId) {
            const cdMs = cooldownMins * 60000;
            const conflict = peers.some(b => {
                if (b.user_id !== userId) return false;
                return startMs < (b.endMs + cdMs) && endMs > (b.startMs - cdMs);
            });
            if (conflict) {
                errors.push(`Per-user cooldown requires at least ${cooldownMins} minutes between your bookings on ${tool.name}.`);
            }
        }

        if (turnaroundMins != null && turnaroundMins > 0) {
            const taMs = turnaroundMins * 60000;
            const conflict = peers.some(b => startMs < (b.endMs + taMs) && endMs > (b.startMs - taMs));
            if (conflict) {
                errors.push(`Equipment turnaround requires at least ${turnaroundMins} minutes between bookings on ${tool.name}.`);
            }
        }

        acceptedBatch.push({ user_id: userId, startMs, endMs });
    }

    return {
        valid: errors.length === 0,
        errors: [...new Set(errors)]
    };
};

/**
 * Normalizes and groups bookings.
 * IDEMPOTENT: Normalizing an already grouped booking preserves its IDs and canonical fields.
 * Legacy bookings without an end_time automatically receive default (start + 30m).
 */
export const groupBookings = (bookings) => {
    if (!bookings || !Array.isArray(bookings) || bookings.length === 0) return [];

    const normalizeTime = (t) => {
        if (!t) return '00:00';
        return String(t).slice(0, 5);
    };

    const canonicalList = [];
    const legacySlots = [];

    bookings.forEach(b => {
        if (!b) return;

        const dateStr = b.date ? (typeof b.date === 'string' ? b.date.slice(0, 10) : formatLocalDate(b.date)) : '';
        const startTime = normalizeTime(b.startTime || b.time);
        const rawEndTime = b.endTime || b.end_time;

        // If it already has an end time, it is a range booking or previously grouped
        if (rawEndTime) {
            const endTime = normalizeTime(rawEndTime);
            // Preserve existing IDs array if already grouped
            const ids = Array.isArray(b.ids) && b.ids.length > 0 ? [...b.ids] : (b.id != null ? [b.id] : []);
            canonicalList.push({
                ...b,
                date: dateStr,
                time: startTime,
                startTime,
                end_time: endTime,
                endTime,
                ids
            });
        } else {
            // Un-grouped legacy single slot row
            legacySlots.push({
                ...b,
                date: dateStr,
                time: startTime
            });
        }
    });

    // Group adjacent legacy slots if any exist
    if (legacySlots.length > 0) {
        const sortedSlots = [...legacySlots].sort((a, b) => {
            if (a.date !== b.date) return a.date.localeCompare(b.date);
            if (a.tool_id !== b.tool_id) return (a.tool_id ?? 0) - (b.tool_id ?? 0);
            return a.time.localeCompare(b.time);
        });

        let currentGroup = null;

        sortedSlots.forEach(slot => {
            const slotStart = slot.time;
            const slotEnd = getNextSlotTime(slotStart);

            if (!currentGroup) {
                currentGroup = {
                    ...slot,
                    ids: [slot.id],
                    startTime: slotStart,
                    time: slotStart,
                    endTime: slotEnd,
                    end_time: slotEnd
                };
                return;
            }

            const isSameDate = slot.date === currentGroup.date;
            const isSameTool = slot.tool_id === currentGroup.tool_id;
            const isSameUser = slot.user_id === currentGroup.user_id;
            const isSameProject = slot.project === currentGroup.project;
            const isSameStatus = (slot.status || 'confirmed') === (currentGroup.status || 'confirmed');
            const isContinuous = slotStart === currentGroup.endTime;

            if (isSameDate && isSameTool && isSameUser && isSameProject && isSameStatus && isContinuous) {
                currentGroup.ids.push(slot.id);
                currentGroup.endTime = slotEnd;
                currentGroup.end_time = slotEnd;
            } else {
                canonicalList.push(currentGroup);
                currentGroup = {
                    ...slot,
                    ids: [slot.id],
                    startTime: slotStart,
                    time: slotStart,
                    endTime: slotEnd,
                    end_time: slotEnd
                };
            }
        });

        if (currentGroup) {
            canonicalList.push(currentGroup);
        }
    }

    // Show recent reservations first in lists and history.
    return canonicalList.sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.startTime.localeCompare(a.startTime);
    });
};

/**
 * Generates half-hour slots for a given date and range.
 */
export const generateSlots = (date, startTime, endTime) => {
    const slots = [];
    let current = startTime.slice(0, 5);
    const end = endTime.slice(0, 5);

    while (current < end) {
        slots.push({ date, time: current });
        current = getNextSlotTime(current);
        if (timeToMinutes(current) >= 1440) break;
    }
    return slots;
};

/**
 * Checks if newBooking collides with existingBookings for the same tool.
 * Half-open interval comparison [start, end) ensures adjacent bookings do not collide.
 */
export const checkCollision = (newBooking, existingBookings, ignoredIds = []) => {
    if (!newBooking || !existingBookings || !Array.isArray(existingBookings)) return false;

    const newStart = timeToMinutes(newBooking.startTime || newBooking.time);
    const newEnd = timeToMinutes(newBooking.endTime || newBooking.end_time);

    if (newEnd <= newStart) return true; // Malformed range is considered invalid/colliding

    const ignoreSet = new Set(Array.isArray(ignoredIds) ? ignoredIds : [ignoredIds]);

    return existingBookings.some(b => {
        if (!b) return false;
        // Mirror the DB exclusion constraint: rejected/cancelled rows never block a slot.
        if (b.status === 'rejected' || b.status === 'cancelled') return false;
        if (b.id != null && ignoreSet.has(b.id)) return false;
        if (Array.isArray(b.ids) && b.ids.some(id => ignoreSet.has(id))) return false;
        if (b.date !== newBooking.date) return false;
        if (String(b.tool_id) !== String(newBooking.tool_id)) return false;

        const bStart = timeToMinutes(b.startTime || b.time);
        const bEnd = timeToMinutes(b.endTime || b.end_time || getNextSlotTime(b.startTime || b.time));

        // Half-open interval overlap check: [newStart, newEnd) overlaps [bStart, bEnd)
        return (newStart < bEnd && newEnd > bStart);
    });
};

/**
 * Calculates event layout columns pure and per connected-overlap cluster.
 * Fixes L7:
 * - Does NOT mutate input booking objects.
 * - Clusters overlapping events: an isolated event receives full width (100%) even if other
 *   events earlier in the day overlapped.
 */
export const calculateEventLayout = (bookings) => {
    if (!bookings || !Array.isArray(bookings) || bookings.length === 0) return [];

    // 1. Prepare items without mutating originals
    const items = bookings.map((b, originalIndex) => {
        const start = timeToMinutes(b.startTime || b.time || '00:00');
        const end = timeToMinutes(b.endTime || b.end_time || getNextSlotTime(b.startTime || b.time));
        return {
            originalIndex,
            booking: b,
            start,
            end: Math.max(start + 30, end)
        };
    });

    // 2. Sort by start time, then duration descending
    items.sort((a, b) => {
        if (a.start !== b.start) return a.start - b.start;
        return (b.end - b.start) - (a.end - a.start);
    });

    // 3. Partition into connected overlap clusters
    const clusters = [];
    let currentCluster = [];
    let clusterMaxEnd = -1;

    items.forEach(item => {
        if (currentCluster.length === 0) {
            currentCluster.push(item);
            clusterMaxEnd = item.end;
        } else if (item.start < clusterMaxEnd) {
            // Overlaps with current cluster
            currentCluster.push(item);
            clusterMaxEnd = Math.max(clusterMaxEnd, item.end);
        } else {
            // Disjoint: finish previous cluster, start new one
            clusters.push(currentCluster);
            currentCluster = [item];
            clusterMaxEnd = item.end;
        }
    });
    if (currentCluster.length > 0) {
        clusters.push(currentCluster);
    }

    // 4. Place items in columns within each cluster independently
    const results = [];

    clusters.forEach(cluster => {
        const columns = []; // array of end times for each column

        const placedInCluster = cluster.map(item => {
            let colIndex = -1;
            for (let i = 0; i < columns.length; i++) {
                if (item.start >= columns[i]) {
                    colIndex = i;
                    columns[i] = item.end;
                    break;
                }
            }
            if (colIndex === -1) {
                colIndex = columns.length;
                columns.push(item.end);
            }
            return {
                ...item,
                colIndex
            };
        });

        const numCols = Math.max(1, columns.length);
        const width = 100 / numCols;

        placedInCluster.forEach(item => {
            results.push({
                ...item.booking,
                colIndex: item.colIndex,
                width,
                left: item.colIndex * width
            });
        });
    });

    return results;
};
