import test from 'node:test';
import assert from 'node:assert';
import {
    timeToMinutes,
    minutesToTime,
    getNextSlotTime,
    formatLocalDate,
    checkBookingEligibility,
    groupBookings,
    checkCollision,
    calculateEventLayout,
    parseCalendarDate,
    getMonday,
    addDays,
    getVilniusInstant,
    isBookingPast,
    isBookingInProgress,
    getVilniusNow,
    getVilniusCurrentMinutes,
    isVilniusToday,
    isBookingStarted,
    isSlotInPast,
    getToolAccessLevel,
    isToolResponsibleUser,
    getLicenseStatus,
    getRoundedEarlyEndSlot,
    canFinishBookingEarly,
    validateToolBookingQuotas,
    TOOL_ACCESS_LEVELS
} from '../src/utils/bookingUtils.js';

test('timeToMinutes & minutesToTime conversion and clamping', () => {
    assert.strictEqual(timeToMinutes('00:00'), 0);
    assert.strictEqual(timeToMinutes('09:30'), 570);
    assert.strictEqual(timeToMinutes('24:00'), 1440);
    assert.strictEqual(timeToMinutes('invalid'), 0);

    assert.strictEqual(minutesToTime(0), '00:00');
    assert.strictEqual(minutesToTime(570), '09:30');
    assert.strictEqual(minutesToTime(1440), '24:00');
    assert.strictEqual(minutesToTime(-50), '00:00'); // Clamped
    assert.strictEqual(minutesToTime(2000), '24:00'); // Clamped

    assert.strictEqual(getNextSlotTime('09:00'), '09:30');
    assert.strictEqual(getNextSlotTime('23:30'), '24:00');
});

test('formatLocalDate formats calendar dates without UTC offset distortion (L3)', () => {
    const d = new Date(2026, 8, 28, 0, 30); // 2026-09-28 00:30 local time
    assert.strictEqual(formatLocalDate(d), '2026-09-28');
});

test('checkBookingEligibility handles license-free equipment and admin overrides (L4)', () => {
    const freeTool = { id: 1, name: 'Dektak XT', license_req: false, status: 'up' };
    const licensedTool = { id: 2, name: 'Raith EBPG', license_req: true, status: 'up' };
    const downTool = { id: 3, name: 'Lesker PVD', license_req: false, status: 'down' };

    const approvedUserWithoutLicense = { access_level: 'user', is_approved: true, licenses: [] };
    const approvedUserWithLicense = { access_level: 'user', is_approved: true, licenses: [2] };
    const unapprovedUser = { access_level: 'user', is_approved: false, licenses: [2] };
    const adminUser = { access_level: 'admin', is_approved: true, licenses: [] };

    // License-free tool can be booked by any approved user
    assert.strictEqual(checkBookingEligibility(freeTool, approvedUserWithoutLicense).canBook, true);

    // License-required tool blocked for unlicensed user
    const res1 = checkBookingEligibility(licensedTool, approvedUserWithoutLicense);
    assert.strictEqual(res1.canBook, false);
    assert.match(res1.reason, /license/i);

    // License-required tool allowed for licensed user
    assert.strictEqual(checkBookingEligibility(licensedTool, approvedUserWithLicense).canBook, true);

    // Unapproved user blocked even if licensed
    assert.strictEqual(checkBookingEligibility(licensedTool, unapprovedUser).canBook, false);

    // Tool down is blocked for ordinary users
    assert.strictEqual(checkBookingEligibility(downTool, approvedUserWithoutLicense).canBook, false);

    // Admin can book any tool regardless of license or status
    assert.strictEqual(checkBookingEligibility(licensedTool, adminUser).canBook, true);
    assert.strictEqual(checkBookingEligibility(downTool, adminUser).canBook, true);

    // Admin override flag
    assert.strictEqual(checkBookingEligibility(downTool, approvedUserWithoutLicense, true).canBook, true);
});

test('checkBookingEligibility enforces 3-tier access levels (Level I, II, III)', () => {
    const licensedTool = { id: 5, name: 'Raith EBPG 5200', license_req: true, status: 'up' };

    const level1User = { access_level: 'user', is_approved: true, licenses: { 5: 'level_1' } };
    const level2User = { access_level: 'user', is_approved: true, licenses: { 5: 'level_2' } };
    const level3User = { access_level: 'user', is_approved: true, licenses: { 5: 'level_3' } };
    const unlicensedUser = { access_level: 'user', is_approved: true, licenses: {} };

    // Level I: Training in progress - cannot book
    const res1 = checkBookingEligibility(licensedTool, level1User);
    assert.strictEqual(res1.canBook, false);
    assert.strictEqual(res1.level, 'level_1');
    assert.match(res1.reason, /training/i);

    // Level II: Supervised - can book, requires confirmation
    const res2 = checkBookingEligibility(licensedTool, level2User);
    assert.strictEqual(res2.canBook, true);
    assert.strictEqual(res2.level, 'level_2');
    assert.strictEqual(res2.requiresConfirmation, true);

    // Level III: Independent - can book directly, no confirmation required
    const res3 = checkBookingEligibility(licensedTool, level3User);
    assert.strictEqual(res3.canBook, true);
    assert.strictEqual(res3.level, 'level_3');
    assert.strictEqual(res3.requiresConfirmation, false);

    // Unlicensed: cannot book, but can apply
    const resNone = checkBookingEligibility(licensedTool, unlicensedUser);
    assert.strictEqual(resNone.canBook, false);
    assert.strictEqual(resNone.level, 'none');
    assert.strictEqual(resNone.canApply, true);
});

test('groupBookings is idempotent and preserves all group IDs (L2)', () => {
    const multiSlot = [
        { id: 10, tool_id: 1, date: '2026-10-01', time: '10:00', user_id: 'u1', project: 'P1' },
        { id: 11, tool_id: 1, date: '2026-10-01', time: '10:30', user_id: 'u1', project: 'P1' },
        { id: 12, tool_id: 1, date: '2026-10-01', time: '11:00', user_id: 'u1', project: 'P1' }
    ];

    const pass1 = groupBookings(multiSlot);
    assert.strictEqual(pass1.length, 1);
    assert.deepStrictEqual(pass1[0].ids, [10, 11, 12]);
    assert.strictEqual(pass1[0].startTime, '10:00');
    assert.strictEqual(pass1[0].endTime, '11:30');

    // Second normalization pass must NOT lose IDs [11, 12]
    const pass2 = groupBookings(pass1);
    assert.strictEqual(pass2.length, 1);
    assert.deepStrictEqual(pass2[0].ids, [10, 11, 12]);
    assert.strictEqual(pass2[0].startTime, '10:00');
    assert.strictEqual(pass2[0].endTime, '11:30');

    // Single legacy slot without end time receives start + 30 min
    const singleLegacy = [{ id: 99, tool_id: 2, date: '2026-10-02', time: '14:00' }];
    const normalizedSingle = groupBookings(singleLegacy);
    assert.strictEqual(normalizedSingle.length, 1);
    assert.strictEqual(normalizedSingle[0].startTime, '14:00');
    assert.strictEqual(normalizedSingle[0].endTime, '14:30');
});

test('groupBookings shows recent reservations first across dates and times', () => {
    const bookings = [
        { id: 1, tool_id: 1, date: '2025-12-01', time: '09:00' },
        { id: 2, tool_id: 1, date: '2026-09-27', time: '09:00' },
        { id: 3, tool_id: 1, date: '2026-09-27', time: '15:00' }
    ];
    assert.deepStrictEqual(groupBookings(bookings).map(booking => booking.ids[0]), [3, 2, 1]);
});

test('checkCollision implements half-open intervals correctly (S5)', () => {
    const existing = [
        { id: 1, tool_id: 1, date: '2026-10-05', startTime: '10:00', endTime: '12:00' }
    ];

    // Adjacent before: 09:00 - 10:00 -> no collision
    assert.strictEqual(checkCollision({ tool_id: 1, date: '2026-10-05', startTime: '09:00', endTime: '10:00' }, existing), false);

    // Adjacent after: 12:00 - 13:00 -> no collision
    assert.strictEqual(checkCollision({ tool_id: 1, date: '2026-10-05', startTime: '12:00', endTime: '13:00' }, existing), false);

    // Overlapping start: 09:30 - 10:30 -> collision
    assert.strictEqual(checkCollision({ tool_id: 1, date: '2026-10-05', startTime: '09:30', endTime: '10:30' }, existing), true);

    // Overlapping end: 11:30 - 12:30 -> collision
    assert.strictEqual(checkCollision({ tool_id: 1, date: '2026-10-05', startTime: '11:30', endTime: '12:30' }, existing), true);

    // Enclosing: 09:00 - 13:00 -> collision
    assert.strictEqual(checkCollision({ tool_id: 1, date: '2026-10-05', startTime: '09:00', endTime: '13:00' }, existing), true);

    // Self-overlap ignored
    assert.strictEqual(checkCollision({ tool_id: 1, date: '2026-10-05', startTime: '10:30', endTime: '11:30' }, existing, [1]), false);

    // Different tool -> no collision
    assert.strictEqual(checkCollision({ tool_id: 2, date: '2026-10-05', startTime: '10:00', endTime: '12:00' }, existing), false);
});

test('checkCollision ignores rejected and cancelled bookings like the DB constraint', () => {
    const slot = { tool_id: 1, date: '2026-10-05', startTime: '10:00', endTime: '11:00' };
    const at = status => [{ id: 1, tool_id: 1, date: '2026-10-05', startTime: '10:00', endTime: '11:00', status }];
    assert.strictEqual(checkCollision(slot, at('rejected')), false);
    assert.strictEqual(checkCollision(slot, at('cancelled')), false);
    assert.strictEqual(checkCollision(slot, at('confirmed')), true);
    assert.strictEqual(checkCollision(slot, at('pending_approval')), true);
});

test('calculateEventLayout clusters overlaps and leaves inputs pure (L7)', () => {
    const originalEvents = [
        { id: 1, startTime: '09:00', endTime: '10:00' },
        { id: 2, startTime: '09:30', endTime: '10:30' },
        { id: 3, startTime: '13:00', endTime: '14:00' } // isolated afternoon event
    ];

    const layout = calculateEventLayout(originalEvents);

    // Inputs must be pure
    assert.strictEqual(originalEvents[0].colIndex, undefined);
    assert.strictEqual(originalEvents[1].colIndex, undefined);
    assert.strictEqual(originalEvents[2].colIndex, undefined);

    const event1 = layout.find(e => e.id === 1);
    const event2 = layout.find(e => e.id === 2);
    const event3 = layout.find(e => e.id === 3);

    assert.strictEqual(event1.width, 50);
    assert.strictEqual(event2.width, 50);
    assert.strictEqual(event3.width, 100);
    assert.strictEqual(event3.left, 0);
});

test('parseCalendarDate, getMonday, and addDays are timezone stable (R6)', () => {
    // Parsing 'YYYY-MM-DD' should represent the exact calendar date at noon
    const d = parseCalendarDate('2026-09-28');
    assert.strictEqual(d.getFullYear(), 2026);
    assert.strictEqual(d.getMonth(), 8); // September (0-indexed)
    assert.strictEqual(d.getDate(), 28);

    // Monday for Monday is the same day
    const mon = getMonday('2026-09-28');
    assert.strictEqual(formatLocalDate(mon), '2026-09-28');

    // Monday for Sunday 2026-10-04 is Monday 2026-09-28
    const monFromSun = getMonday('2026-10-04');
    assert.strictEqual(formatLocalDate(monFromSun), '2026-09-28');

    // addDays adds exactly calendar days
    const nextWeekMon = addDays(mon, 7);
    assert.strictEqual(formatLocalDate(nextWeekMon), '2026-10-05');

    const prevDay = addDays('2026-09-28', -1);
    assert.strictEqual(formatLocalDate(prevDay), '2026-09-27');
});

test('getVilniusInstant resolves Europe/Vilnius time across summer and winter DST boundaries (R6)', () => {
    // Summer (EEST = UTC+3)
    // 10:00 Vilnius on 2026-07-01 is 07:00 UTC
    const summerVilniusMs = getVilniusInstant('2026-07-01', '10:00');
    const expectedSummerUtcMs = Date.UTC(2026, 6, 1, 7, 0, 0);
    assert.strictEqual(summerVilniusMs, expectedSummerUtcMs);

    // Winter (EET = UTC+2)
    // 10:00 Vilnius on 2026-01-15 is 08:00 UTC
    const winterVilniusMs = getVilniusInstant('2026-01-15', '10:00');
    const expectedWinterUtcMs = Date.UTC(2026, 0, 15, 8, 0, 0);
    assert.strictEqual(winterVilniusMs, expectedWinterUtcMs);
});

test('isBookingPast and isBookingInProgress handle ends_at and legacy timestamps authoritatively (R6)', () => {
    const pastDate = new Date(Date.now() - 3600000).toISOString();
    const futureDate = new Date(Date.now() + 3600000).toISOString();
    const farFutureDate = new Date(Date.now() + 7200000).toISOString();

    // Past booking with ends_at
    assert.strictEqual(isBookingPast({ ends_at: pastDate }), true);

    // Future booking with ends_at
    assert.strictEqual(isBookingPast({ ends_at: futureDate }), false);

    // Legacy date in past
    assert.strictEqual(isBookingPast({ date: '2020-01-01', end_time: '10:00' }), true);

    // Legacy date in future
    assert.strictEqual(isBookingPast({ date: '2040-01-01', end_time: '10:00' }), false);

    // In-progress booking
    assert.strictEqual(isBookingInProgress({
        starts_at: pastDate,
        ends_at: futureDate
    }), true);

    // Completed booking is not in progress
    assert.strictEqual(isBookingInProgress({
        starts_at: new Date(Date.now() - 7200000).toISOString(),
        ends_at: pastDate
    }), false);

    // Future booking is not in progress
    assert.strictEqual(isBookingInProgress({
        starts_at: futureDate,
        ends_at: farFutureDate
    }), false);
});

test('getVilniusNow, getVilniusCurrentMinutes, and isVilniusToday calculate Europe/Vilnius lab time (R6)', () => {
    // 2026-07-01 10:00:00 UTC is 13:00:00 in Europe/Vilnius (EEST, UTC+3)
    const summerUtc = new Date(Date.UTC(2026, 6, 1, 10, 0, 0));
    const summerVilnius = getVilniusNow(summerUtc);
    assert.strictEqual(summerVilnius.year, 2026);
    assert.strictEqual(summerVilnius.month, 7);
    assert.strictEqual(summerVilnius.day, 1);
    assert.strictEqual(summerVilnius.hour, 13);
    assert.strictEqual(summerVilnius.minute, 0);
    assert.strictEqual(summerVilnius.dateStr, '2026-07-01');
    assert.strictEqual(summerVilnius.timeStr, '13:00');
    assert.strictEqual(getVilniusCurrentMinutes(summerUtc), 13 * 60);
    assert.strictEqual(isVilniusToday('2026-07-01', summerUtc), true);
    assert.strictEqual(isVilniusToday('2026-07-02', summerUtc), false);

    // 2026-01-15 10:00:00 UTC is 12:00:00 in Europe/Vilnius (EET, UTC+2)
    const winterUtc = new Date(Date.UTC(2026, 0, 15, 10, 0, 0));
    const winterVilnius = getVilniusNow(winterUtc);
    assert.strictEqual(winterVilnius.hour, 12);
    assert.strictEqual(winterVilnius.minute, 0);
    assert.strictEqual(winterVilnius.dateStr, '2026-01-15');
    assert.strictEqual(getVilniusCurrentMinutes(winterUtc), 12 * 60);
    assert.strictEqual(isVilniusToday('2026-01-15', winterUtc), true);
});

test('isSlotInPast and isBookingStarted enforce exact lab time and grace period (R6)', () => {
    // Simulated "now" is 2026-07-01 10:00 UTC (13:00 in Vilnius)
    const simulatedNow = new Date(Date.UTC(2026, 6, 1, 10, 0, 0));

    // Slot at 12:30 Vilnius at 13:00 (ended at 13:00 -> past)
    assert.strictEqual(isSlotInPast('2026-07-01', '12:30', simulatedNow), true);

    // Current slot: 12:30 slot when clock reads 12:37 Vilnius (ends at 13:00 -> not past)
    const simulatedNowAt1237 = new Date(Date.UTC(2026, 6, 1, 9, 37, 0));
    assert.strictEqual(isSlotInPast('2026-07-01', '12:30', simulatedNowAt1237), false);

    // Current slot: 15:30 slot when clock reads 15:37 Vilnius (ends at 16:00 -> not past)
    const simulatedNowAt1537 = new Date(Date.UTC(2026, 9, 7, 12, 37, 0));
    assert.strictEqual(isSlotInPast('2026-10-07', '15:30', simulatedNowAt1537), false);
    // Previous slot 15:00 at 15:37 Vilnius (ended at 15:30 -> past)
    assert.strictEqual(isSlotInPast('2026-10-07', '15:00', simulatedNowAt1537), true);

    // Slot at 13:00 Vilnius (starts now -> not past)
    assert.strictEqual(isSlotInPast('2026-07-01', '13:00', simulatedNow), false);

    // Slot at 13:30 Vilnius (future -> not past)
    assert.strictEqual(isSlotInPast('2026-07-01', '13:30', simulatedNow), false);

    // isBookingStarted
    const startedBooking = { date: '2026-07-01', startTime: '12:30' };
    const startsAtBooking = { starts_at: new Date(Date.now() - 60000).toISOString() };
    const futureBooking = { starts_at: new Date(Date.now() + 60000).toISOString() };

    assert.strictEqual(isBookingStarted(startedBooking), true);
    assert.strictEqual(isBookingStarted(startsAtBooking), true);
    assert.strictEqual(isBookingStarted(futureBooking), false);
});

test('getToolAccessLevel resolves object map, legacy array, and default states', () => {
    // Object map format
    const profileWithMap = {
        licenses: {
            '1': 'level_1',
            '2': 'level_2',
            '3': 'level_3'
        }
    };
    assert.strictEqual(getToolAccessLevel(profileWithMap, 1), TOOL_ACCESS_LEVELS.LEVEL_1);
    assert.strictEqual(getToolAccessLevel(profileWithMap, 2), TOOL_ACCESS_LEVELS.LEVEL_2);
    assert.strictEqual(getToolAccessLevel(profileWithMap, 3), TOOL_ACCESS_LEVELS.LEVEL_3);
    assert.strictEqual(getToolAccessLevel(profileWithMap, 4), TOOL_ACCESS_LEVELS.NONE);

    // Legacy array format maps to Level III
    const profileWithArray = { licenses: [1, '2'] };
    assert.strictEqual(getToolAccessLevel(profileWithArray, 1), TOOL_ACCESS_LEVELS.LEVEL_3);
    assert.strictEqual(getToolAccessLevel(profileWithArray, 2), TOOL_ACCESS_LEVELS.LEVEL_3);
    assert.strictEqual(getToolAccessLevel(profileWithArray, 3), TOOL_ACCESS_LEVELS.NONE);

    // Empty or missing profile
    assert.strictEqual(getToolAccessLevel(null, 1), TOOL_ACCESS_LEVELS.NONE);
    assert.strictEqual(getToolAccessLevel({}, 1), TOOL_ACCESS_LEVELS.NONE);
    assert.strictEqual(getToolAccessLevel({ licenses: null }, 1), TOOL_ACCESS_LEVELS.NONE);
});

test('isToolResponsibleUser identifies primary and secondary assigned responsibles', () => {
    const tool = {
        id: 10,
        primary_responsible_id: 'uuid-admin-1',
        secondary_responsible_id: 'uuid-admin-2'
    };

    assert.strictEqual(isToolResponsibleUser(tool, { id: 'uuid-admin-1' }), true);
    assert.strictEqual(isToolResponsibleUser(tool, { id: 'uuid-admin-2' }), true);
    assert.strictEqual(isToolResponsibleUser(tool, { id: 'uuid-other-user' }), false);
    assert.strictEqual(isToolResponsibleUser(tool, null), false);
    assert.strictEqual(isToolResponsibleUser(null, { id: 'uuid-admin-1' }), false);
});

test('groupBookings preserves status and does not merge differing statuses', () => {
    const slots = [
        { id: 1, tool_id: 1, date: '2026-10-01', time: '10:00', user_id: 'u1', project: 'P1', status: 'confirmed' },
        { id: 2, tool_id: 1, date: '2026-10-01', time: '10:30', user_id: 'u1', project: 'P1', status: 'pending_approval' },
        { id: 3, tool_id: 1, date: '2026-10-01', time: '11:00', user_id: 'u1', project: 'P1', status: 'pending_approval' }
    ];

    const grouped = groupBookings(slots);
    // Slot 1 (confirmed) should NOT merge with slot 2 (pending_approval), but 2 and 3 (both pending_approval) SHOULD merge
    assert.strictEqual(grouped.length, 2);

    const pendingGroup = grouped.find(g => g.status === 'pending_approval');
    const confirmedGroup = grouped.find(g => g.status === 'confirmed');

    assert.ok(pendingGroup);
    assert.ok(confirmedGroup);
    assert.deepStrictEqual(pendingGroup.ids, [2, 3]);
    assert.strictEqual(pendingGroup.startTime, '10:30');
    assert.strictEqual(pendingGroup.endTime, '11:30');
    assert.deepStrictEqual(confirmedGroup.ids, [1]);
    assert.strictEqual(confirmedGroup.startTime, '10:00');
    assert.strictEqual(confirmedGroup.endTime, '10:30');
});

test('getRoundedEarlyEndSlot and canFinishBookingEarly compute 30-min boundary early release and enforce guards', () => {
    // 2026-07-01 10:15:00 Vilnius (EEST = UTC+3 -> 07:15:00 UTC)
    const nowAt1015 = new Date(Date.UTC(2026, 6, 1, 7, 15, 0));
    const activeBooking = {
        id: 1,
        status: 'confirmed',
        date: '2026-07-01',
        startTime: '09:00',
        endTime: '12:00',
        starts_at: new Date(Date.UTC(2026, 6, 1, 6, 0, 0)).toISOString(),
        ends_at: new Date(Date.UTC(2026, 6, 1, 9, 0, 0)).toISOString()
    };

    const early = getRoundedEarlyEndSlot(activeBooking, nowAt1015);
    assert.ok(early);
    assert.strictEqual(early.newEndTime, '10:30');
    assert.strictEqual(early.oldEndTime, '12:00');
    assert.strictEqual(early.releasedMinutes, 90);
    assert.strictEqual(canFinishBookingEarly(activeBooking, nowAt1015), true);

    // Exact boundary 10:30:00 Vilnius -> rounds strictly after now to 11:00
    const nowAt1030 = new Date(Date.UTC(2026, 6, 1, 7, 30, 0));
    const earlyExact = getRoundedEarlyEndSlot(activeBooking, nowAt1030);
    assert.strictEqual(earlyExact.newEndTime, '11:00');
    assert.strictEqual(earlyExact.releasedMinutes, 60);

    // Final 30-minute slot (11:30 - 12:00 at 11:40) -> returns null / false
    const nowAt1140 = new Date(Date.UTC(2026, 6, 1, 8, 40, 0));
    assert.strictEqual(getRoundedEarlyEndSlot(activeBooking, nowAt1140), null);
    assert.strictEqual(canFinishBookingEarly(activeBooking, nowAt1140), false);

    // Pending / future / ended bookings cannot finish early
    assert.strictEqual(canFinishBookingEarly({ ...activeBooking, status: 'pending_approval' }, nowAt1015), false);
    const nowBeforeStart = new Date(Date.UTC(2026, 6, 1, 5, 45, 0));
    assert.strictEqual(getRoundedEarlyEndSlot(activeBooking, nowBeforeStart), null);
    assert.strictEqual(canFinishBookingEarly(activeBooking, nowBeforeStart), false);
    const nowAfterEnd = new Date(Date.UTC(2026, 6, 1, 9, 5, 0));
    assert.strictEqual(getRoundedEarlyEndSlot(activeBooking, nowAfterEnd), null);
});

test('getLicenseStatus evaluates expiry, expiring soon window, and effective level downgrades', () => {
    const now = new Date('2026-06-01T12:00:00Z');

    // Missing or none
    assert.strictEqual(getLicenseStatus(null, now).effectiveLevel, TOOL_ACCESS_LEVELS.NONE);
    assert.strictEqual(getLicenseStatus({ level: 'none' }, now).effectiveLevel, TOOL_ACCESS_LEVELS.NONE);

    // No expiration set (legacy/permanent)
    const noExp = getLicenseStatus({ level: 'level_3', expires_at: null }, now);
    assert.strictEqual(noExp.effectiveLevel, 'level_3');
    assert.strictEqual(noExp.isExpired, false);
    assert.strictEqual(noExp.isExpiringSoon, false);
    assert.strictEqual(noExp.daysRemaining, null);

    // Expiring soon (within 30 days)
    const soon = getLicenseStatus({ level: 'level_3', expires_at: '2026-06-20T12:00:00Z' }, now);
    assert.strictEqual(soon.effectiveLevel, 'level_3');
    assert.strictEqual(soon.isExpired, false);
    assert.strictEqual(soon.isExpiringSoon, true);
    assert.strictEqual(soon.daysRemaining, 19);

    // Valid beyond 30 days
    const healthy = getLicenseStatus({ level: 'level_3', expires_at: '2026-12-01T12:00:00Z' }, now);
    assert.strictEqual(healthy.isExpired, false);
    assert.strictEqual(healthy.isExpiringSoon, false);

    // Expired Level III downgrades to Level II
    const expL3 = getLicenseStatus({ level: 'level_3', expires_at: '2026-06-01T12:00:00Z' }, now);
    assert.strictEqual(expL3.isExpired, true);
    assert.strictEqual(expL3.effectiveLevel, 'level_2');

    // Expired Level II downgrades to none
    const expL2 = getLicenseStatus({ level: 'level_2', expires_at: '2026-05-01T00:00:00Z' }, now);
    assert.strictEqual(expL2.isExpired, true);
    assert.strictEqual(expL2.effectiveLevel, 'none');

    // Expired Level I remains level_1
    const expL1 = getLicenseStatus({ level: 'level_1', expires_at: '2026-05-01T00:00:00Z' }, now);
    assert.strictEqual(expL1.isExpired, true);
    assert.strictEqual(expL1.effectiveLevel, 'level_1');
});

test('checkBookingEligibility enforces expired Level III downgrade and expired Level II block', () => {
    const tool = { id: 1, name: 'Raith EBPG', license_req: true, status: 'up' };
    const now = new Date('2026-06-01T12:00:00Z');

    const expiredL3Profile = {
        access_level: 'user',
        is_approved: true,
        licenses: { 1: 'level_3' },
        tool_licenses: {
            1: { level: 'level_3', expires_at: '2026-05-15T00:00:00Z' }
        }
    };
    const l3Res = checkBookingEligibility(tool, expiredL3Profile, false, now);
    assert.strictEqual(l3Res.canBook, true);
    assert.strictEqual(l3Res.level, 'level_2');
    assert.strictEqual(l3Res.rawLevel, 'level_3');
    assert.strictEqual(l3Res.isExpired, true);
    assert.strictEqual(l3Res.requiresConfirmation, true);

    const expiredL2Profile = {
        access_level: 'user',
        is_approved: true,
        licenses: { 1: 'level_2' },
        tool_licenses: {
            1: { level: 'level_2', expires_at: '2026-05-15T00:00:00Z' }
        }
    };
    const l2Res = checkBookingEligibility(tool, expiredL2Profile, false, now);
    assert.strictEqual(l2Res.canBook, false);
    assert.strictEqual(l2Res.level, 'none');
    assert.strictEqual(l2Res.rawLevel, 'level_2');
    assert.strictEqual(l2Res.isExpired, true);
    assert.strictEqual(l2Res.canApply, false);

    // Admin override bypasses expired license
    assert.strictEqual(checkBookingEligibility(tool, expiredL2Profile, true, now).canBook, true);
});

test('validateToolBookingQuotas enforces all 4 rules, exact boundaries, batch interactions, and manager override', () => {
    const now = new Date(Date.UTC(2026, 6, 1, 9, 0, 0)); // 2026-07-01 12:00 Vilnius
    const tool = {
        id: 1,
        name: 'Raith EBPG',
        max_hours_per_booking: 2,
        max_advance_days: 7,
        cooldown_minutes: 60,
        turnaround_minutes: 30
    };
    const existing = [
        { id: 10, tool_id: 1, user_id: 'u1', date: '2026-07-02', startTime: '08:00', endTime: '10:00', status: 'confirmed' },
        { id: 11, tool_id: 1, user_id: 'u2', date: '2026-07-02', startTime: '15:00', endTime: '16:00', status: 'confirmed' },
        { id: 12, tool_id: 1, user_id: 'u1', date: '2026-07-02', startTime: '18:00', endTime: '19:00', status: 'cancelled' }
    ];

    // Exact boundaries pass: 2h duration, exactly +7 days advance, 60m cooldown after u1 (11:00..13:00), 30m turnaround after u2 (16:30..17:30)
    assert.strictEqual(
        validateToolBookingQuotas(tool, [{ date: '2026-07-02', startTime: '11:00', endTime: '13:00' }], existing, 'u1', false, now).valid,
        true
    );
    assert.strictEqual(
        validateToolBookingQuotas(tool, [{ date: '2026-07-08', startTime: '10:00', endTime: '12:00' }], existing, 'u1', false, now).valid,
        true
    );
    assert.strictEqual(
        validateToolBookingQuotas(tool, [{ date: '2026-07-02', startTime: '16:30', endTime: '17:30' }], existing, 'u1', false, now).valid,
        true
    );
    // Adjacent to cancelled booking (18:00..19:00) is allowed
    assert.strictEqual(
        validateToolBookingQuotas(tool, [{ date: '2026-07-02', startTime: '19:00', endTime: '20:00' }], existing, 'u1', false, now).valid,
        true
    );

    // Violations:
    // 1. max_hours_per_booking (+0.5h over 2h)
    const overHours = validateToolBookingQuotas(tool, [{ date: '2026-07-03', startTime: '09:00', endTime: '11:30' }], existing, 'u1', false, now);
    assert.strictEqual(overHours.valid, false);
    assert.match(overHours.errors[0], /exceeds the 2h limit/);

    // 2. max_advance_days (+1 day over 7 days)
    const overDays = validateToolBookingQuotas(tool, [{ date: '2026-07-09', startTime: '09:00', endTime: '10:00' }], existing, 'u1', false, now);
    assert.strictEqual(overDays.valid, false);
    assert.match(overDays.errors[0], /more than 7 days/);

    // 3. cooldown_minutes (30m gap for same user u1 fails, while different user u3 passes with 30m turnaround)
    const cdFail = validateToolBookingQuotas(tool, [{ date: '2026-07-02', startTime: '10:30', endTime: '11:30' }], existing, 'u1', false, now);
    assert.strictEqual(cdFail.valid, false);
    assert.match(cdFail.errors[0], /Per-user cooldown/);
    assert.strictEqual(
        validateToolBookingQuotas(tool, [{ date: '2026-07-02', startTime: '10:30', endTime: '11:30' }], existing, 'u3', false, now).valid,
        true
    );

    // 4. turnaround_minutes (15m gap after u2 fails for u1, and batch violation fails)
    const taFail = validateToolBookingQuotas(tool, [{ date: '2026-07-02', startTime: '16:15', endTime: '17:00' }], existing, 'u1', false, now);
    assert.strictEqual(taFail.valid, false);
    assert.match(taFail.errors[0], /Equipment turnaround/);

    const batchFail = validateToolBookingQuotas(tool, [
        { date: '2026-07-04', startTime: '09:00', endTime: '10:00' },
        { date: '2026-07-04', startTime: '10:30', endTime: '11:30' }
    ], existing, 'u1', false, now);
    assert.strictEqual(batchFail.valid, false);

    // Editing own booking ignores its id
    assert.strictEqual(
        validateToolBookingQuotas(tool, [{ date: '2026-07-02', startTime: '08:00', endTime: '10:00', ignoredIds: [10] }], existing, 'u1', false, now).valid,
        true
    );

    // Manager override bypasses all 4 rules
    assert.strictEqual(
        validateToolBookingQuotas(tool, [{ date: '2026-07-15', startTime: '10:00', endTime: '14:00' }], existing, 'u1', true, now).valid,
        true
    );
});

test('Tool Responsible automatically gets Level III access and booking eligibility', () => {
    const tool = {
        id: 7,
        name: 'ALD System',
        license_req: true,
        status: 'up',
        primary_responsible_id: 'resp-1',
        secondary_responsible_id: 'resp-2'
    };
    const now = new Date('2026-06-01T12:00:00Z');

    const primaryNoLicense = { id: 'resp-1', access_level: 'user', is_approved: true, licenses: {} };
    const secondaryExpiredL3 = {
        id: 'resp-2',
        access_level: 'user',
        is_approved: true,
        licenses: { '7': 'level_3' },
        tool_licenses: { '7': { level: 'level_3', expires_at: '2025-01-01T00:00:00Z' } }
    };

    assert.strictEqual(getToolAccessLevel(primaryNoLicense, 7, tool), TOOL_ACCESS_LEVELS.LEVEL_3);
    assert.strictEqual(getToolAccessLevel(secondaryExpiredL3, 7, tool), TOOL_ACCESS_LEVELS.LEVEL_3);

    const elig1 = checkBookingEligibility(tool, primaryNoLicense, false, now);
    assert.strictEqual(elig1.canBook, true);
    assert.strictEqual(elig1.level, TOOL_ACCESS_LEVELS.LEVEL_3);
    assert.strictEqual(elig1.requiresConfirmation, false);
    assert.strictEqual(elig1.isExpired, false);

    const elig2 = checkBookingEligibility(tool, secondaryExpiredL3, false, now);
    assert.strictEqual(elig2.canBook, true);
    assert.strictEqual(elig2.level, TOOL_ACCESS_LEVELS.LEVEL_3);
    assert.strictEqual(elig2.requiresConfirmation, false);
    assert.strictEqual(elig2.isExpired, false);
});


