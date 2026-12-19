import {fetchBookingWindow} from '../services/availability';
import { createBookings, updateBookingGroup, cancelBookingGroup, finishBookingEarly } from '../services/bookings';
import React, { useState, useEffect, useMemo, useCallback, useRef, Suspense, lazy } from 'react';
import Icon from './Icon';
import { supabase } from '../supabaseClient';
import {
    LAB_TIMEZONE,
    formatLocalDate,
    getMonday,
    addDays,
    isBookingPast,
    isBookingInProgress,
    getVilniusNow,
    getVilniusInstant,
    getRoundedEarlyEndSlot,
    canFinishBookingEarly,
    groupBookings,
    isToolResponsibleUser,
    parseCalendarDate
} from '../utils/bookingUtils';
import ConfirmModal from './ConfirmModal';
import RatePricingModal from './RatePricingModal';
import ToolList from './ToolList';
import BookingList from './BookingList';
import UserBookingsCalendar from './UserBookingsCalendar';
import LoadingSpinner from './LoadingSpinner';
import { useToast } from '../context/useToast';
import { useTheme } from '../context/useTheme';
import { useDialogFocus } from '../hooks/useDialogFocus';

// Code split admin-heavy components (P4)
const AdminBookingsView = lazy(() => import('./AdminBookingsView'));
const UserManagement = lazy(() => import('./UserManagement'));
const BookingModal = lazy(() => import('./BookingModal'));
const InfrastructureManagement = lazy(() => import('./InfrastructureManagement'));
const AddInfrastructureModal = lazy(() => import('./AddInfrastructureModal'));
const ApplyTrainingModal = lazy(() => import('./ApplyTrainingModal'));
const TutorialModal = lazy(() => import('./TutorialModal'));
const InventoryManagement = lazy(() => import('./InventoryManagement'));
const TUTORIAL_SEEN_KEY = 'mmi_tutorial_seen';
const BOOKING_FIELDS = 'id, tool_id, tool_name, user_id, user_name, project, date, time, end_time, starts_at, ends_at, created_at, status, confirmed_by, confirmed_at';
const PAGE_SIZE = 500;

async function fetchAllPages(makeQuery, maxRows = Infinity) {
    const rows = [];
    for (let offset = 0; rows.length < maxRows;) {
        const {data,error} = await makeQuery().range(offset, offset + Math.min(PAGE_SIZE,maxRows-rows.length)-1);
        if(error) throw error;
        if(!data?.length) return rows;
        rows.push(...data); offset += data.length;
    }
    return rows;
}

/**
 * Computes SHA-256 in hex format in browser
 */
async function computeSha256(message) {
    const msgBuffer = new TextEncoder().encode(message);
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

function formatShortDate(dateStr) {
    if (!dateStr) return '';
    return parseCalendarDate(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const Dashboard = ({ user, profile, onLogout, onProfileRefresh }) => {
    const [activeTab, setActiveTab] = useState(() => {
        const view = new URLSearchParams(window.location.search).get('view');
        return ['dashboard', 'tools', 'inventory', ...(profile?.access_level === 'admin' ? ['all_bookings', 'users', 'infrastructure'] : [])].includes(view) ? view : 'dashboard';
    });
    const [tools, setTools] = useState([]);
    const [bookings, setBookings] = useState([]);
    const [userBookings, setUserBookings] = useState([]);
    const [adminBookings, setAdminBookings] = useState([]);
    const [pendingRequests, setPendingRequests] = useState([]);
    const [pendingBookings, setPendingBookings] = useState([]);
    const [applyModalTool, setApplyModalTool] = useState(null);
    const [loadingAdminBookings, setLoadingAdminBookings] = useState(false);
    const [adminError, setAdminError] = useState('');
    const [hasCalendarToken, setHasCalendarToken] = useState(false);

    // Infrastructure Modal State (Admin)
    const [infraModalOpen, setInfraModalOpen] = useState(false);
    const [infraModalMode, setInfraModalMode] = useState('single'); // 'single' | 'bulk'

    const handleInfrastructureAdded = (newTools) => {
        const toAdd = Array.isArray(newTools) ? newTools : [newTools];
        setTools(prev => {
            const existingIds = new Set(prev.map(t => t.id));
            const filtered = toAdd.filter(t => !existingIds.has(t.id));
            return [...prev, ...filtered].sort((a, b) => a.id - b.id);
        });
    };

    // Calendar sync modal state (R12)
    const [calendarModalOpen, setCalendarModalOpen] = useState(false);
    const calendarDialogRef = useDialogFocus(calendarModalOpen, () => setCalendarModalOpen(false));
    const [calendarUrl, setCalendarUrl] = useState('');
    const [isGeneratingToken, setIsGeneratingToken] = useState(false);
    const [copyState, setCopyState] = useState({ copied: false, failed: false });

    const [selectedTool, setSelectedTool] = useState(null);
    const [initialDate, setInitialDate] = useState(null);
    const [targetBooking, setTargetBooking] = useState(null);

    const [loading, setLoading] = useState(true);
    const [refreshError, setRefreshError] = useState('');
    const [lastUpdated, setLastUpdated] = useState(null);
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const [reservationsTab, setReservationsTab] = useState('upcoming');
    const [adminMenuOpen, setAdminMenuOpen] = useState(false);
    const [profileMenuOpen, setProfileMenuOpen] = useState(false);
    const [nowTick, setNowTick] = useState(() => Date.now());
    const adminMenuRef = useRef(null);
    const profileMenuRef = useRef(null);

    useEffect(() => {
        const id = setInterval(() => setNowTick(Date.now()), 30000);
        return () => clearInterval(id);
    }, []);

    useEffect(() => {
        if (!adminMenuOpen && !profileMenuOpen) return;
        const handlePointerDown = (e) => {
            if (adminMenuRef.current && !adminMenuRef.current.contains(e.target)) {
                setAdminMenuOpen(false);
            }
            if (profileMenuRef.current && !profileMenuRef.current.contains(e.target)) {
                setProfileMenuOpen(false);
            }
        };
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                setAdminMenuOpen(false);
                setProfileMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [adminMenuOpen, profileMenuOpen]);

    const [confirmModalOpen, setConfirmModalOpen] = useState(false);
    const [bookingIdToCancel, setBookingIdToCancel] = useState(null);
    const [sendCancellationMessage, setSendCancellationMessage] = useState(false);
    const [isCancelling, setIsCancelling] = useState(false);
    const [finishEarlyTarget, setFinishEarlyTarget] = useState(null);
    const [notifyLicensedOnFinishEarly, setNotifyLicensedOnFinishEarly] = useState(false);
    const [isFinishingEarly, setIsFinishingEarly] = useState(false);
    const [isPricingModalOpen, setIsPricingModalOpen] = useState(false);
    const [isTutorialOpen, setIsTutorialOpen] = useState(false);

    const closeTutorial = useCallback(() => {
        setIsTutorialOpen(false);
        try {
            localStorage.setItem(TUTORIAL_SEEN_KEY, 'true');
        } catch {
            // Ignore storage errors
        }
    }, []);

    // Filters for "All Bookings" (Admin)
    const [filterStartDate, setFilterStartDate] = useState(() => new URLSearchParams(window.location.search).get('from') || '');
    const [filterEndDate, setFilterEndDate] = useState(() => new URLSearchParams(window.location.search).get('to') || '');
    const [filterUserName, setFilterUserName] = useState(() => new URLSearchParams(window.location.search).get('user') || '');
    const [filterToolId, setFilterToolId] = useState(() => new URLSearchParams(window.location.search).get('tool') || '');
    const [filterStatus, setFilterStatus] = useState(() => new URLSearchParams(window.location.search).get('status') || 'all');
    const [debouncedUserName, setDebouncedUserName] = useState(filterUserName);
    const [adminPage, setAdminPage] = useState(0);
    const [adminTotal, setAdminTotal] = useState(0);
    const [historyLimit,setHistoryLimit] = useState(200);
    const [historyStart, setHistoryStart] = useState(() => formatLocalDate(addDays(getVilniusNow().dateStr, -60)));

    // Week State (Monday as start of week without timezone distortion - Fixes R6)
    const [currentWeekStart, setCurrentWeekStart] = useState(() => getMonday(getVilniusNow().dateStr));

    const { showToast } = useToast();
    const { theme, setTheme, toggleTheme } = useTheme();
    const querySeqRef = useRef(0);
    const adminQuerySeqRef = useRef(0);
    const catalogLoadedRef = useRef(false);
    const activeTabRef = useRef(activeTab);
    activeTabRef.current = activeTab;
    const cancelCallbackRef = useRef(null);

    // Bounded Fetch Data (Fixes R5, R10): separate calendar window from user history
    const fetchData = useCallback(async (isBackground = false, refreshCatalog = false) => {
        const currentSeq = ++querySeqRef.current;

        try {
            // Calculate date window around visible week (-7 days to +14 days)
            const windowStart = addDays(currentWeekStart, -7);
            const windowEnd = addDays(currentWeekStart, 14);
            const startStr = formatLocalDate(windowStart);
            const endStr = formatLocalDate(windowEnd);

            // User history cutoff: last 60 days
            const needCatalog = !catalogLoadedRef.current || refreshCatalog;

            const fetchToolsQuery = () => supabase.from('tools').select(`
                    id, name, category, rate_category, status, location, license_req, description, image_url,
                    primary_responsible_id, secondary_responsible_id,
                    ms_bookings_email, ms_bookings_service_id, ms_bookings_sync_enabled,
                    primary_responsible:primary_responsible_id(id, first_name, last_name, email, phone, job_title),
                    secondary_responsible:secondary_responsible_id(id, first_name, last_name, email, phone, job_title)
                `).order('id');
            const fetchPendingRequests = async () => ({data:await fetchAllPages(() => supabase.from('training_requests').select('id, tool_id, tool_name, user_id, user_name, user_email, description, preferred_date, status, created_at').eq('status','pending').order('id'))});
            const fetchPendingBookings = async () => ({data:await fetchAllPages(() => supabase.from('bookings').select(BOOKING_FIELDS).eq('status','pending_approval').order('id'))});

            const [toolsRes, calendarRows, userRows, tokenRes, pendingReqsRes, pendingBookingsRes] = await Promise.all([
                needCatalog ? fetchToolsQuery() : null,
                fetchBookingWindow(startStr,endStr),
                fetchAllPages(() => supabase.from('bookings').select(BOOKING_FIELDS).eq('user_id',user.id).gte('date',historyStart).order('date',{ascending:false}).order('time',{ascending:false}).order('id',{ascending:false}),historyLimit),
                needCatalog ? supabase.rpc('has_calendar_token') : null,
                fetchPendingRequests(),
                fetchPendingBookings()
            ]);

            // If a newer query resolved already, discard this response
            if (currentSeq !== querySeqRef.current) return;

            if (toolsRes?.error) throw toolsRes.error;

            if (toolsRes?.data) {
                setTools(toolsRes.data);
                catalogLoadedRef.current = true;
            }
            setBookings(calendarRows);
            if (userRows) {
                setUserBookings(userRows);
            }
            if (tokenRes && !tokenRes.error && tokenRes.data !== undefined) {
                setHasCalendarToken(Boolean(tokenRes.data));
            }
            if (pendingReqsRes?.data) {
                setPendingRequests(pendingReqsRes.data);
            }
            if (pendingBookingsRes?.data) {
                setPendingBookings(pendingBookingsRes.data);
            }
            setRefreshError('');
            setLastUpdated(new Date());

        } catch (error) {
            if (currentSeq !== querySeqRef.current) return;
            console.error('Error fetching dashboard data:', error);
            setRefreshError(error.message || 'Could not refresh bookings.');
            if (!isBackground) {
                showToast('Error loading bookings: ' + error.message, 'error');
            }
        } finally {
            // Always clear loading if this was the latest sequence (Fixes R10)
            if (currentSeq === querySeqRef.current) {
                setLoading(false);
            }
        }
    }, [currentWeekStart, user.id, historyStart, historyLimit, showToast]);

    // Initial fetch and hidden-tab aware polling (P1)
    useEffect(() => {
        fetchData();

        const handleVisibilityChange = () => {
            if (!document.hidden) {
                fetchData(true, true);
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);

        const intervalId = setInterval(() => {
            if (!document.hidden && activeTabRef.current === 'dashboard') {
                fetchData(true);
            }
        }, 60000);

        return () => {
            clearInterval(intervalId);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, [fetchData]);

    // Show the quick-start tutorial once per browser, after the first data load
    const initialLoadDone = !loading || Boolean(lastUpdated);
    useEffect(() => {
        if (!initialLoadDone || !profile) return;
        let seen = false;
        try {
            seen = localStorage.getItem(TUTORIAL_SEEN_KEY) === 'true';
        } catch {
            seen = true; // Storage unavailable: don't nag on every visit
        }
        if (!seen) setIsTutorialOpen(true);
    }, [initialLoadDone, profile]);

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedUserName(filterUserName), 300);
        return () => clearTimeout(timer);
    }, [filterUserName]);

    useEffect(() => {
        const syncFromUrl = () => {
            const params = new URLSearchParams(window.location.search);
            const view = params.get('view');
            setActiveTab(['dashboard', 'tools', 'inventory', ...(profile?.access_level === 'admin' ? ['all_bookings', 'users', 'infrastructure'] : [])].includes(view) ? view : 'dashboard');
            setFilterStartDate(params.get('from') || '');
            setFilterEndDate(params.get('to') || '');
            setFilterUserName(params.get('user') || '');
            setFilterToolId(params.get('tool') || '');
            setFilterStatus(params.get('status') || 'all');
        };
        window.addEventListener('popstate', syncFromUrl);
        return () => window.removeEventListener('popstate', syncFromUrl);
    }, [profile?.access_level]);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        for (const [key, value] of Object.entries({
            view: activeTab,
            from: filterStartDate,
            to: filterEndDate,
            user: filterUserName,
            tool: filterToolId,
            status: filterStatus === 'all' ? '' : filterStatus
        })) {
            if (value) params.set(key, value);
            else params.delete(key);
        }
        window.history.replaceState(null, '', `${window.location.pathname}?${params}${window.location.hash}`);
    }, [activeTab, filterStartDate, filterEndDate, filterUserName, filterToolId, filterStatus]);

    // User's personal bookings (Fixes R5)
    const myBookings = userBookings;

    // Combined bookings for the calendar grid (merges visible window + user bookings)
    const allCalendarBookings = useMemo(() => {
        const map = new Map();
        for (const b of bookings) {
            map.set(b.id, b);
        }
        for (const b of userBookings) {
            map.set(b.id, b);
        }
        return Array.from(map.values());
    }, [bookings, userBookings]);

    // Quick Book: 3 most recently used tools by user
    const recentTools = useMemo(() => {
        const uniqueToolIds = new Set();
        const recent = [];
        const sorted = [...myBookings].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));

        for (const booking of sorted) {
            if (!uniqueToolIds.has(booking.tool_id)) {
                uniqueToolIds.add(booking.tool_id);
                const tool = tools.find(t => t.id === booking.tool_id);
                if (tool) recent.push(tool);
            }
            if (recent.length >= 3) break;
        }
        return recent;
    }, [myBookings, tools]);
    const isShowingRecommended = recentTools.length === 0;
    const quickBookTools = useMemo(() => {
        if (recentTools.length > 0) return recentTools;
        const licenses = profile?.licenses || {};
        return tools
            .filter(t => t.status === 'up' && (t.license_req === false || Boolean(licenses[String(t.id)])))
            .slice(0, 3);
    }, [recentTools, tools, profile?.licenses]);
    const nextBooking = useMemo(() => [...myBookings]
        .filter(b => !isBookingPast(b))
        .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`))[0], [myBookings]);

    // Total booked lab hours and sessions for current user in visible week
    const selectedWeekBookings = useMemo(() => {
        const mondayStr = formatLocalDate(currentWeekStart);
        const sundayStr = formatLocalDate(addDays(currentWeekStart, 6));
        return myBookings.filter(b => b.date >= mondayStr && b.date <= sundayStr && b.status !== 'rejected');
    }, [myBookings, currentWeekStart]);

    const thisWeekUserHours = useMemo(() => {
        return selectedWeekBookings.reduce((acc, b) => {
            const start = (b.time || '00:00').split(':').map(Number);
            const end = (b.end_time || '00:30').split(':').map(Number);
            const startMins = start[0] * 60 + start[1];
            let endMins = end[0] * 60 + end[1];
            if (endMins === 0 && startMins > 0) endMins = 1440;
            const durationMins = endMins - startMins;
            return acc + (durationMins > 0 ? durationMins / 60 : 0.5);
        }, 0);
    }, [selectedWeekBookings]);

    const selectedWeekSessionCount = useMemo(
        () => groupBookings(selectedWeekBookings).length,
        [selectedWeekBookings]
    );
    const isCurrentVilniusWeek = formatLocalDate(currentWeekStart) === formatLocalDate(getMonday(getVilniusNow().dateStr));

    const toolById = useMemo(
        () => new Map(tools.map(t => [String(t.id), t])),
        [tools]
    );
    const upcomingBookings = useMemo(() => myBookings.filter(b => !isBookingPast(b)), [myBookings]);
    const pastBookings = useMemo(() => myBookings.filter(b => isBookingPast(b)), [myBookings]);
    const groupedUpcoming = useMemo(() => {
        return [...groupBookings(upcomingBookings)].sort((a, b) =>
            `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`)
        );
    }, [upcomingBookings]);
    const upcomingSessionsCount = groupedUpcoming.length;
    const pastSessionsCount = useMemo(() => groupBookings(pastBookings).length, [pastBookings]);
    const activeSession = useMemo(
        () => groupedUpcoming.find(b => b.status === 'confirmed' && isBookingInProgress(b)) || null,
        [groupedUpcoming]
    );
    const heroSession = activeSession || groupedUpcoming[0] || nextBooking || null;
    const activeSessionRemaining = useMemo(() => {
        if (!activeSession) return '';
        const endMs = activeSession.ends_at
            ? new Date(activeSession.ends_at).getTime()
            : getVilniusInstant(activeSession.date, activeSession.endTime || activeSession.end_time || '23:59');
        if (isNaN(endMs)) return '';
        const minsLeft = Math.max(0, Math.ceil((endMs - nowTick) / 60000));
        if (minsLeft <= 0) return 'Ending now';
        const hrs = Math.floor(minsLeft / 60);
        const mins = minsLeft % 60;
        if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m left`;
        if (hrs > 0) return `${hrs}h left`;
        return `${mins}m left`;
    }, [activeSession, nowTick]);
    const operationalToolsCount = useMemo(() => tools.filter(t => t.status === 'up').length, [tools]);
    const downTools = useMemo(() => tools.filter(t => t.status !== 'up'), [tools]);
    const inUseToolIds = useMemo(() => {
        const ids = new Set();
        for (const b of allCalendarBookings) {
            if (b.status === 'confirmed' && isBookingInProgress(b)) {
                ids.add(String(b.tool_id));
            }
        }
        return ids;
    }, [allCalendarBookings]);
    const userFullName = useMemo(
        () => (profile ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim() : '') || user?.email || 'Researcher',
        [profile, user]
    );
    const userInitials = useMemo(() => {
        if (profile?.first_name || profile?.last_name) {
            return `${(profile.first_name || '')[0] || ''}${(profile.last_name || '')[0] || ''}`.toUpperCase() || 'U';
        }
        return (user?.email?.[0] || 'U').toUpperCase();
    }, [profile, user]);

    const reviewablePendingRequests = useMemo(() => {
        if (profile?.access_level === 'admin') return pendingRequests;
        return pendingRequests.filter(req => isToolResponsibleUser(toolById.get(String(req.tool_id)), profile));
    }, [pendingRequests, toolById, profile]);

    const reviewablePendingBookings = useMemo(() => {
        if (profile?.access_level === 'admin') return pendingBookings;
        return pendingBookings.filter(b => isToolResponsibleUser(toolById.get(String(b.tool_id)), profile));
    }, [pendingBookings, toolById, profile]);

    const totalPendingActions = reviewablePendingRequests.length + reviewablePendingBookings.length;
    const clearAdminFilters = () => {
        setFilterStartDate(''); setFilterEndDate(''); setFilterUserName(''); setFilterToolId(''); setFilterStatus('all');
    };
    const applyAdminDatePreset = (preset) => {
        const today = getVilniusNow().dateStr;
        if (preset === 'today') {
            setFilterStartDate(today);
            setFilterEndDate(today);
        } else if (preset === 'upcoming_7') {
            setFilterStartDate(today);
            setFilterEndDate(formatLocalDate(addDays(today, 6)));
        } else if (preset === 'past_7') {
            setFilterStartDate(formatLocalDate(addDays(today, -6)));
            setFilterEndDate(today);
        } else if (preset === 'past_30') {
            setFilterStartDate(formatLocalDate(addDays(today, -29)));
            setFilterEndDate(today);
        }
    };

    // Server-side filtered query for Admin "All Bookings" tab (Fixes R5)
    const fetchAdminBookings = useCallback(async () => {
        if (profile?.access_level !== 'admin') return;
        const request = ++adminQuerySeqRef.current;
        setLoadingAdminBookings(true);
        try {
            const rows = [];
            let total = 0;
            let offset = adminPage * 200;
            while (rows.length < 200) {
                let query = supabase.from('bookings').select(BOOKING_FIELDS, { count: 'exact' })
                    .order('date', { ascending: false }).order('time', { ascending: false }).order('id', { ascending: false });
                if (filterStartDate) query = query.gte('date', filterStartDate);
                if (filterEndDate) query = query.lte('date', filterEndDate);
                if (debouncedUserName.trim()) query = query.ilike('user_name', `%${debouncedUserName.trim()}%`);
                if (filterToolId) query = query.eq('tool_id', filterToolId);
                if (filterStatus && filterStatus !== 'all') query = query.eq('status', filterStatus);
                const { data, error, count } = await query.range(offset, offset + 199 - rows.length);
                if (error) throw error;
                total = count || 0;
                if (!data?.length) break;
                rows.push(...data);
                if (data.length < (200 - (rows.length - data.length))) {
                    offset += data.length;
                    break;
                }
                offset += data.length;
            }
            if (request !== adminQuerySeqRef.current) return;
            setAdminBookings(rows);
            setAdminTotal(total);
            setAdminError('');
        } catch (err) {
            if (request !== adminQuerySeqRef.current) return;
            console.error('Error fetching admin bookings:', err);
            setAdminError(err.message || 'Could not load bookings.');
            showToast('Error loading all bookings: ' + err.message, 'error');
        } finally {
            if (request === adminQuerySeqRef.current) setLoadingAdminBookings(false);
        }
    }, [profile?.access_level, filterStartDate, filterEndDate, debouncedUserName, filterToolId, filterStatus, adminPage, showToast]);

    useEffect(() => {
        if (activeTab === 'all_bookings' && profile?.access_level === 'admin') {
            fetchAdminBookings();
        }
    }, [activeTab, profile?.access_level, fetchAdminBookings]);

    useEffect(() => { setAdminPage(0); }, [filterStartDate, filterEndDate, debouncedUserName, filterToolId, filterStatus]);

    // Explicit mutation results for booking creation (L5, R6)
    const handleBookTool = async (bookingData) => {
        const newBookings = Array.isArray(bookingData) ? bookingData : [bookingData];

        const hasPastBooking = newBookings.some(b => isBookingPast(b));
        const isAdminOverride = profile?.access_level === 'admin' && activeTab === 'all_bookings';

        if (hasPastBooking && !isAdminOverride) {
            showToast('Cannot create bookings in the past.', 'error');
            return { success: false, error: 'Cannot create bookings in the past' };
        }

        try {
            querySeqRef.current++; // Invalidate in-flight reads
            const data = await createBookings(newBookings);
            if (!data || data.length === 0) {
                throw new Error('No booking record was created');
            }

            setBookings(prev => [...prev, ...data]);
            setUserBookings(prev => [...prev, ...data]);
            const pending = data.filter(b => b.status === 'pending_approval');
            if (pending.length > 0) {
                setPendingBookings(prev => [...prev, ...pending]);
            }
            setSelectedTool(null);
            setInitialDate(null);
            showToast(`Successfully created ${data.length} reservation(s).`, 'success');
            return { success: true, data };
        } catch (error) {
            console.error('Error creating booking:', error);
            const msg = error.code === '23P01'
                ? 'Collision detected: Another reservation was made for this time slot.'
                : ('Failed to create booking: ' + (error.message || 'Unknown error'));
            showToast(msg, 'error');
            return { success: false, error: msg };
        }
    };

    // Explicit mutation results for booking update (L1, L5, R6)
    const handleUpdateBooking = async (oldIds, newBookingData) => {
        try {
            const bookingId = oldIds[0];
            if (!bookingId) throw new Error("No booking ID provided for update");

            const bookingsToProcess = Array.isArray(newBookingData) ? newBookingData : [newBookingData];
            const newBooking = bookingsToProcess[0];

            const isAdminOverride = profile?.access_level === 'admin' && activeTab === 'all_bookings';

            if (isBookingPast(newBooking) && !isAdminOverride) {
                throw new Error('Cannot move booking to the past.');
            }

            const startTime = (newBooking.startTime || newBooking.time).slice(0, 5);
            const endTime = (newBooking.endTime || newBooking.end_time).slice(0, 5);
            const project = newBooking.project || 'General Research';

            querySeqRef.current++; // Invalidate in-flight reads

            // Attempt atomic RPC update first (guarantees transactional rollback if collision)
            const rpcData = await updateBookingGroup( {
                p_old_ids: oldIds,
                p_date: newBooking.date,
                p_start_time: startTime,
                p_end_time: endTime,
                p_project: project
            });

            // Successfully updated via RPC
            const updatedRow = rpcData || {
                id: bookingId,
                date: newBooking.date,
                time: startTime,
                end_time: endTime,
                project
            };

            const updater = prev => {
                const secondaryIds = oldIds.slice(1);
                const filtered = secondaryIds.length > 0 ? prev.filter(b => !secondaryIds.includes(b.id)) : prev;
                return filtered.map(b => b.id === bookingId ? { ...b, ...updatedRow } : b);
            };

            setBookings(updater);
            setUserBookings(updater);
            setAdminBookings(updater);

            await fetchData(true,true);
            showToast("Booking updated successfully.", 'success');
            return { success: true };
        } catch (error) {
            console.error('Error updating booking:', error);
            const msg = error.code === '23P01'
                ? 'Time slot is already reserved by another booking.'
                : ('Failed to update booking: ' + (error.message || 'Unknown error'));
            showToast(msg, 'error');
            return { success: false, error: msg };
        }
    };

    const initiateCancel = (ids, onSuccess) => {
        const idsToCheck = Array.isArray(ids) ? ids : [ids];
        const allKnown = [...bookings, ...userBookings];
        const bookingsToCheck = allKnown.filter(b => idsToCheck.includes(b.id));

        const isAdminOverride = profile?.access_level === 'admin' && activeTab === 'all_bookings';

        const hasInProgress = bookingsToCheck.some(b => isBookingInProgress(b));
        if (hasInProgress && !isAdminOverride) {
            showToast('Cannot cancel an in-progress booking.', 'error');
            return;
        }

        const hasPast = bookingsToCheck.some(b => isBookingPast(b));
        if (hasPast && !isAdminOverride) {
            showToast('Cannot cancel a past booking.', 'error');
            return;
        }

        setBookingIdToCancel(ids);
        cancelCallbackRef.current = typeof onSuccess === 'function' ? onSuccess : null;
        setSendCancellationMessage(false);
        setConfirmModalOpen(true);
    };

    const handleConfirmCancel = async () => {
        if (!bookingIdToCancel) return;

        setIsCancelling(true);
        const idsToCancel = Array.isArray(bookingIdToCancel) ? bookingIdToCancel : [bookingIdToCancel];

        try {
            querySeqRef.current++; // Invalidate in-flight background reads
            const result = await cancelBookingGroup(idsToCancel, sendCancellationMessage);
            const cancelledIds = result.cancelled_ids;
            const eventIds = result.event_ids || [];
            if (cancelledIds.length === 0) {
                throw new Error('No bookings were cancelled.');
            }

            setBookings(prev => prev.filter(b => !cancelledIds.includes(b.id)));
            setUserBookings(prev => prev.filter(b => !cancelledIds.includes(b.id)));
            setAdminBookings(prev => prev.filter(b => !cancelledIds.includes(b.id)));
            setPendingBookings(prev => prev.filter(b => !cancelledIds.includes(b.id)));
            if (!eventIds.length) showToast("Booking has been cancelled.", 'success');

            if (cancelCallbackRef.current) {
                cancelCallbackRef.current(cancelledIds);
                cancelCallbackRef.current = null;
            }

            if (eventIds.length) {
                const {error} = await supabase.functions.invoke('notify-cancellation',{body:{cancellationEventId:eventIds[0]}});
                showToast(error ? 'Booking cancelled. Notifications queued for retry.' : 'Booking cancelled. Notifications queued.');
            }
            await fetchData(true,true);

        } catch (error) {
            console.error('Error cancelling booking:', error);
            showToast('Failed to cancel booking: ' + (error.message || 'Unknown error'), 'error');
        } finally {
            setIsCancelling(false);
            setConfirmModalOpen(false);
            setBookingIdToCancel(null);
            cancelCallbackRef.current = null;
        }
    };

    const initiateFinishEarly = (booking) => {
        const slotInfo = getRoundedEarlyEndSlot(booking);
        if (!slotInfo) {
            showToast('This booking is already in its final 30-minute slot.', 'info');
            return;
        }
        setNotifyLicensedOnFinishEarly(false);
        setFinishEarlyTarget({ booking, slotInfo });
    };

    const handleConfirmFinishEarly = async () => {
        if (!finishEarlyTarget) return;

        setIsFinishingEarly(true);
        const { booking } = finishEarlyTarget;
        const oldIds = Array.isArray(booking.ids) && booking.ids.length > 0
            ? booking.ids
            : (booking.id != null ? [booking.id] : []);

        try {
            querySeqRef.current++; // Invalidate in-flight background reads
            const result = await finishBookingEarly(oldIds, notifyLicensedOnFinishEarly);
            const replaceGroup = prev => [
                ...prev.filter(b => !oldIds.includes(b.id)),
                ...(result?.booking ? [result.booking] : [])
            ];

            setBookings(replaceGroup);
            setUserBookings(replaceGroup);
            setAdminBookings(prev => (prev.some(b => oldIds.includes(b.id)) ? replaceGroup(prev) : prev));

            if (result?.cancellation_event_id) {
                supabase.functions
                    .invoke('notify-cancellation', {
                        body: { cancellationEventId: result.cancellation_event_id }
                    })
                    .catch(err => console.error('Error invoking notify-cancellation:', err));
            }

            showToast(
                `Session finished early. Freed ${result.released_from} – ${result.released_until}.`,
                'success'
            );
            await fetchData(true, true);
        } catch (error) {
            console.error('Error finishing booking early:', error);
            showToast('Failed to finish session early: ' + (error.message || 'Unknown error'), 'error');
        } finally {
            setIsFinishingEarly(false);
            setFinishEarlyTarget(null);
            setNotifyLicensedOnFinishEarly(false);
        }
    };

    // Confirm a Level II pending reservation (Tool Responsible or Admin)
    const handleConfirmBookingApproval = async (booking) => {
        try {
            const { error } = await supabase.rpc('confirm_booking', {
                p_booking_id: booking.id
            });
            if (error) throw error;
            void fetchData(true); // Supersede reads that predate this change (also clears a pending spinner)
            showToast(`Confirmed reservation for ${booking.user_name} on ${booking.tool_name}.`, 'success');
            const updater = prev => prev.map(b => b.id === booking.id ? { ...b, status: 'confirmed' } : b);
            setBookings(updater);
            setUserBookings(updater);
            setAdminBookings(updater);
            setPendingBookings(prev => prev.filter(b => b.id !== booking.id));
        } catch (err) {
            console.error('Error confirming booking approval:', err);
            showToast('Failed to confirm booking: ' + (err.message || 'Unknown error'), 'error');
        }
    };

    // Reject a Level II pending reservation (Tool Responsible or Admin)
    const handleRejectBookingApproval = async (booking, reason = null) => {
        try {
            const { error } = await supabase.rpc('reject_booking', {
                p_booking_id: booking.id,
                p_reason: reason
            });
            if (error) throw error;
            void fetchData(true); // Supersede reads that predate this change (also clears a pending spinner)
            showToast(`Reservation rejected. Time slot released.`, 'info');
            const remover = prev => prev.filter(b => b.id !== booking.id);
            setBookings(remover);
            setUserBookings(remover);
            setAdminBookings(remover);
            setPendingBookings(remover);
        } catch (err) {
            console.error('Error rejecting booking approval:', err);
            showToast('Failed to reject booking: ' + (err.message || 'Unknown error'), 'error');
        }
    };

    // Approve training request -> Assigns Level I (Training)
    const handleApproveTrainingRequest = async (request) => {
        try {
            const { error } = await supabase.rpc('approve_training_request', {
                p_request_id: request.id
            });
            if (error) throw error;
            void fetchData(true); // Supersede reads that predate this change (also clears a pending spinner)
            showToast(`Approved training application for ${request.user_name} on ${request.tool_name} (Level I assigned).`, 'success');
            setPendingRequests(prev => prev.filter(r => r.id !== request.id));
            if (request.user_id === user.id && onProfileRefresh) {
                onProfileRefresh();
            }
        } catch (err) {
            console.error('Error approving training request:', err);
            showToast('Failed to approve request: ' + (err.message || 'Unknown error'), 'error');
        }
    };

    // Reject training request
    const handleRejectTrainingRequest = async (request, notes = null) => {
        try {
            const { error } = await supabase.rpc('reject_training_request', {
                p_request_id: request.id,
                p_notes: notes
            });
            if (error) throw error;
            void fetchData(true); // Supersede reads that predate this change (also clears a pending spinner)
            showToast(`Rejected training application for ${request.user_name}.`, 'info');
            setPendingRequests(prev => prev.filter(r => r.id !== request.id));
        } catch (err) {
            console.error('Error rejecting training request:', err);
            showToast('Failed to reject request: ' + (err.message || 'Unknown error'), 'error');
        }
    };

    // Verify affected rows on status change (Fixes R9)
    const handleStatusChange = async (toolId, newStatus) => {
        try {
            const { data, error } = await supabase
                .from('tools')
                .update({ status: newStatus })
                .eq('id', toolId)
                .select('id');

            if (error) throw error;
            if (!data || data.length === 0) {
                throw new Error('Status update failed or permission denied (0 rows affected)');
            }

            setTools(prev => prev.map(t => t.id === toolId ? { ...t, status: newStatus } : t));
            showToast(`Tool status updated to ${newStatus}`, 'success');
        } catch (error) {
            console.error('Error updating tool status:', error);
            showToast('Failed to update status: ' + (error.message || 'Unknown error'), 'error');
        }
    };

    const handleBookingClick = (booking) => {
        const tool = tools.find(t => t.id === booking.tool_id);
        if (tool) {
            setSelectedTool(tool);
            setInitialDate(booking.date);
            setTargetBooking(booking);
        } else {
            showToast('Tool details not found.', 'error');
        }
    };

    // Calendar bearer token creation & rotation with explicit confirmation and clipboard fallback (Fixes R12)
    const handleOpenCalendarModal = () => {
        setCalendarModalOpen(true);
        setCopyState({ copied: false, failed: false });
    };

    const handleGenerateOrRotateCalendar = async (isReset = false) => {
        setIsGeneratingToken(true);
        setCopyState({ copied: false, failed: false });

        try {
            // Generate high-entropy bearer token
            const rawToken = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
            const tokenHash = await computeSha256(rawToken);

            // Store hash in dedicated table via protected RPC
            const { error } = await supabase.rpc('rotate_calendar_token', {
                p_token_hash: tokenHash
            });

            if (error) throw error;

            setHasCalendarToken(true);
            const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/serve-ics?token=${rawToken}`;
            setCalendarUrl(url);

            try {
                await navigator.clipboard.writeText(url);
                setCopyState({ copied: true, failed: false });
                showToast(isReset ? 'Calendar link reset and copied to clipboard!' : 'Calendar link copied to clipboard!', 'success');
            } catch {
                setCopyState({ copied: false, failed: true });
                showToast('Link generated. Please copy the URL manually below.', 'info');
            }
        } catch (err) {
            console.error('Failed to configure calendar link:', err);
            showToast('Failed to generate calendar link: ' + (err.message || 'Unknown error'), 'error');
        } finally {
            setIsGeneratingToken(false);
        }
    };

    const handleManualCopy = async () => {
        if (!calendarUrl) return;
        try {
            await navigator.clipboard.writeText(calendarUrl);
            setCopyState({ copied: true, failed: false });
            showToast('Copied to clipboard!', 'success');
        } catch {
            setCopyState({ copied: false, failed: true });
            showToast('Please select and copy the URL manually.', 'error');
        }
    };

    if (loading && !lastUpdated) {
        return (
            <div className="flex items-center justify-center h-dvh bg-[var(--c3-canvas)] text-[var(--c3-ink)] transition-colors">
                <LoadingSpinner />
            </div>
        );
    }

    const handleNavigation = (tabName) => {
        setActiveTab(tabName);
        setIsSidebarOpen(false);
        setAdminMenuOpen(false);
        setProfileMenuOpen(false);
        const params = new URLSearchParams(window.location.search);
        params.set('view', tabName);
        window.history.pushState(null, '', `${window.location.pathname}?${params}${window.location.hash}`);
    };

    const isAdminRouteActive = ['all_bookings', 'users', 'infrastructure'].includes(activeTab);

    return (
        <div className="flex flex-col h-dvh overflow-hidden bg-[var(--c3-canvas)] text-[var(--c3-ink)] transition-colors">
            {/* Mobile Slide-Over Drawer Backdrop */}
            {isSidebarOpen && (
                <div
                    className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px] z-40 lg:hidden"
                    onClick={() => setIsSidebarOpen(false)}
                ></div>
            )}

            {/* Mobile Slide-Over Navigation Drawer (opened from bottom Menu button) */}
            <aside
                aria-label="Mobile drawer navigation"
                className={`fixed inset-y-0 left-0 z-50 w-72 bg-[var(--c3-surface)] border-r border-[var(--c3-border)] shadow-2xl flex flex-col transition-transform duration-300 ease-in-out lg:hidden ${isSidebarOpen ? 'translate-x-0 visible' : '-translate-x-full invisible'}`}
            >
                <div className="min-h-14 pt-[env(safe-area-inset-top)] px-4 flex items-center justify-between border-b border-[var(--c3-border)]">
                    <div className="font-bold text-base tracking-tight flex items-center gap-2 text-[var(--c3-ink)]">
                        <span className="w-8 h-8 rounded-lg bg-[var(--c3-teal-soft)] border border-[var(--c3-teal-border)] text-[var(--c3-teal)] flex items-center justify-center">
                            <Icon className="fas fa-microscope text-base" />
                        </span>
                        <span>MMI-LIMS</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setIsSidebarOpen(false)}
                        aria-label="Close navigation menu"
                        className="btn-icon text-[var(--c3-secondary)]"
                    >
                        <Icon className="fas fa-times text-base" />
                    </button>
                </div>

                <div className="p-4 border-b border-[var(--c3-border)] bg-[var(--c3-surface-muted)]/60">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-[var(--c3-teal-soft)] border border-[var(--c3-teal-border)] text-[var(--c3-teal)] flex items-center justify-center font-bold text-xs shrink-0">
                            {userInitials}
                        </div>
                        <div className="min-w-0">
                            <div className="font-semibold text-sm text-[var(--c3-ink)] truncate">{userFullName}</div>
                            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                <span className="text-[11px] font-medium text-[var(--c3-teal)]">{profile?.job_title || 'Researcher'}</span>
                                {profile?.access_level === 'admin' && (
                                    <span className={`${profile?.is_super_admin ? 'bg-purple-600' : 'bg-teal-700 dark:bg-teal-600'} text-white px-1.5 py-0.5 rounded-full text-[9px] font-bold tracking-wider`}>
                                        {profile?.is_super_admin ? 'SUPER ADMIN' : 'ADMIN'}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                    <div className="text-[11px] text-[var(--c3-muted)] mt-2 flex items-center gap-1.5">
                        <Icon className="fas fa-clock text-[10px]" />
                        <span>Timezone: <strong className="text-[var(--c3-secondary)]">{LAB_TIMEZONE}</strong></span>
                    </div>
                </div>

                <nav className="flex-1 p-3 space-y-1 overflow-y-auto custom-scroll">
                    <button
                        type="button"
                        onClick={() => handleNavigation('dashboard')}
                        className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition cursor-pointer ${activeTab === 'dashboard' ? 'bg-[var(--c3-teal-soft)] text-[var(--c3-teal)] font-semibold' : 'text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)]'}`}
                    >
                        <Icon className="fas fa-calendar-alt text-base shrink-0" />
                        <span>My Dashboard</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => handleNavigation('tools')}
                        className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition cursor-pointer ${activeTab === 'tools' ? 'bg-[var(--c3-teal-soft)] text-[var(--c3-teal)] font-semibold' : 'text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)]'}`}
                    >
                        <Icon className="fas fa-microscope text-base shrink-0" />
                        <span>Equipment List</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => handleNavigation('inventory')}
                        className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition cursor-pointer ${activeTab === 'inventory' ? 'bg-[var(--c3-teal-soft)] text-[var(--c3-teal)] font-semibold' : 'text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)]'}`}
                    >
                        <Icon className="fas fa-flask text-base shrink-0" />
                        <span>Inventory</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => { setIsPricingModalOpen(true); setIsSidebarOpen(false); }}
                        className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)] cursor-pointer"
                    >
                        <Icon className="fas fa-tags text-base shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span>Rates & Pricing</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => { setIsTutorialOpen(true); setIsSidebarOpen(false); }}
                        className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)] cursor-pointer"
                    >
                        <Icon className="fas fa-graduation-cap text-base shrink-0 text-[var(--c3-teal)]" />
                        <span>Tutorial</span>
                    </button>

                    {profile?.access_level === 'admin' && (
                        <>
                            <div className="pt-3 pb-1 px-3.5 text-[11px] font-semibold text-[var(--c3-muted)] uppercase tracking-wider">
                                Administration
                            </div>
                            <button
                                type="button"
                                onClick={() => handleNavigation('all_bookings')}
                                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition cursor-pointer ${activeTab === 'all_bookings' ? 'bg-[var(--c3-teal-soft)] text-[var(--c3-teal)] font-semibold' : 'text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)]'}`}
                            >
                                <Icon className="fas fa-list-alt text-base shrink-0" />
                                <span>All Bookings</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => handleNavigation('users')}
                                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition cursor-pointer ${activeTab === 'users' ? 'bg-[var(--c3-teal-soft)] text-[var(--c3-teal)] font-semibold' : 'text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)]'}`}
                            >
                                <Icon className="fas fa-users-cog text-base shrink-0" />
                                <span>User Management</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => handleNavigation('infrastructure')}
                                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition cursor-pointer ${activeTab === 'infrastructure' ? 'bg-[var(--c3-teal-soft)] text-[var(--c3-teal)] font-semibold' : 'text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)]'}`}
                            >
                                <Icon className="fas fa-server text-base shrink-0" />
                                <span>Infrastructure</span>
                            </button>
                        </>
                    )}
                </nav>

                <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-[var(--c3-border)] space-y-1.5">
                    <button
                        type="button"
                        onClick={toggleTheme}
                        aria-pressed={theme === 'dark'}
                        className="w-full flex items-center justify-between px-3.5 py-2.5 text-sm text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)] rounded-lg transition cursor-pointer"
                    >
                        <span>Dark Theme</span>
                        <Icon className={`fas ${theme === 'dark' ? 'fa-moon text-teal-400' : 'fa-sun text-amber-500'}`} />
                    </button>
                    <button
                        type="button"
                        onClick={onLogout}
                        className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition cursor-pointer"
                    >
                        <Icon className="fas fa-sign-out-alt text-base shrink-0" />
                        <span>Sign Out</span>
                    </button>
                </div>
            </aside>

            {/* Desktop Unified Top Navigation Bar (Concept 3) */}
            <header className="hidden lg:flex shrink-0 h-[58px] px-4 xl:px-7 items-center gap-4 xl:gap-7 bg-[var(--c3-surface)] border-b border-[var(--c3-border)] z-30 transition-colors">
                <button
                    type="button"
                    onClick={() => handleNavigation('dashboard')}
                    className="flex items-center gap-2 font-bold text-[18px] tracking-[-0.02em] text-[var(--c3-ink)] shrink-0 cursor-pointer"
                >
                    <Icon className="fas fa-microscope text-xl text-[var(--c3-teal)]" />
                    <span>MMI-LIMS</span>
                </button>

                <nav aria-label="Main navigation" className="flex items-stretch gap-3 xl:gap-6 self-stretch min-w-0">
                    <button
                        type="button"
                        onClick={() => handleNavigation('dashboard')}
                        aria-current={activeTab === 'dashboard' ? 'page' : undefined}
                        className={`flex items-center px-1 text-[13px] xl:text-sm whitespace-nowrap transition-colors cursor-pointer ${activeTab === 'dashboard' ? 'text-[var(--c3-teal)] font-semibold shadow-[inset_0_-2px_0_var(--c3-teal)]' : 'text-[var(--c3-secondary)] font-medium hover:text-[var(--c3-ink)]'}`}
                    >
                        My Dashboard
                    </button>
                    <button
                        type="button"
                        onClick={() => handleNavigation('tools')}
                        aria-current={activeTab === 'tools' ? 'page' : undefined}
                        className={`flex items-center px-1 text-[13px] xl:text-sm whitespace-nowrap transition-colors cursor-pointer ${activeTab === 'tools' ? 'text-[var(--c3-teal)] font-semibold shadow-[inset_0_-2px_0_var(--c3-teal)]' : 'text-[var(--c3-secondary)] font-medium hover:text-[var(--c3-ink)]'}`}
                    >
                        Equipment List
                    </button>
                    <button
                        type="button"
                        onClick={() => handleNavigation('inventory')}
                        aria-current={activeTab === 'inventory' ? 'page' : undefined}
                        className={`flex items-center px-1 text-[13px] xl:text-sm whitespace-nowrap transition-colors cursor-pointer ${activeTab === 'inventory' ? 'text-[var(--c3-teal)] font-semibold shadow-[inset_0_-2px_0_var(--c3-teal)]' : 'text-[var(--c3-secondary)] font-medium hover:text-[var(--c3-ink)]'}`}
                    >
                        Inventory
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsPricingModalOpen(true)}
                        className="flex items-center px-1 text-[13px] xl:text-sm whitespace-nowrap text-[var(--c3-secondary)] font-medium hover:text-[var(--c3-ink)] transition-colors cursor-pointer"
                    >
                        Rates & Pricing
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsTutorialOpen(true)}
                        className="flex items-center px-1 text-[13px] xl:text-sm whitespace-nowrap text-[var(--c3-secondary)] font-medium hover:text-[var(--c3-ink)] transition-colors cursor-pointer"
                    >
                        Tutorial
                    </button>

                    {profile?.access_level === 'admin' && (
                        <div ref={adminMenuRef} className="relative flex items-stretch">
                            <button
                                type="button"
                                onClick={() => { setAdminMenuOpen(prev => !prev); setProfileMenuOpen(false); }}
                                aria-expanded={adminMenuOpen}
                                aria-haspopup="menu"
                                className={`flex items-center gap-1 px-1 text-[13px] xl:text-sm whitespace-nowrap transition-colors cursor-pointer ${isAdminRouteActive ? 'text-[var(--c3-teal)] font-semibold shadow-[inset_0_-2px_0_var(--c3-teal)]' : 'text-[var(--c3-secondary)] font-medium hover:text-[var(--c3-ink)]'}`}
                            >
                                <span>Admin</span>
                                <Icon className={`fas fa-chevron-down text-[11px] transition-transform ${adminMenuOpen ? 'rotate-180' : ''}`} />
                            </button>
                            {adminMenuOpen && (
                                <div
                                    role="menu"
                                    aria-label="Administration views"
                                    className="absolute left-0 top-[52px] w-52 p-1.5 bg-[var(--c3-surface)] border border-[var(--c3-border)] rounded-xl shadow-lg z-50"
                                >
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => handleNavigation('all_bookings')}
                                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer ${activeTab === 'all_bookings' ? 'bg-[var(--c3-teal-soft)] text-[var(--c3-teal)] font-semibold' : 'text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)] hover:text-[var(--c3-ink)]'}`}
                                    >
                                        <Icon className="fas fa-list-alt text-xs shrink-0" />
                                        <span>All Bookings</span>
                                    </button>
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => handleNavigation('users')}
                                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer ${activeTab === 'users' ? 'bg-[var(--c3-teal-soft)] text-[var(--c3-teal)] font-semibold' : 'text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)] hover:text-[var(--c3-ink)]'}`}
                                    >
                                        <Icon className="fas fa-users-cog text-xs shrink-0" />
                                        <span>User Management</span>
                                    </button>
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => handleNavigation('infrastructure')}
                                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer ${activeTab === 'infrastructure' ? 'bg-[var(--c3-teal-soft)] text-[var(--c3-teal)] font-semibold' : 'text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)] hover:text-[var(--c3-ink)]'}`}
                                    >
                                        <Icon className="fas fa-server text-xs shrink-0" />
                                        <span>Infrastructure</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </nav>

                <div className="ml-auto flex items-center gap-2 xl:gap-3 shrink-0">
                    <span
                        title={`Lab timezone: ${LAB_TIMEZONE}`}
                        className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F4F7F6] dark:bg-[var(--c3-surface-muted)] border border-[var(--c3-border)] text-xs text-[var(--c3-secondary)] font-medium"
                    >
                        <Icon className="fas fa-globe text-[12px] text-[var(--c3-muted)]" />
                        <span>{LAB_TIMEZONE}</span>
                    </span>

                    <div
                        role="group"
                        aria-label="Color theme"
                        className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-[var(--c3-surface-muted)] border border-[var(--c3-border)]"
                    >
                        <button
                            type="button"
                            onClick={() => setTheme('light')}
                            aria-pressed={theme === 'light'}
                            aria-label="Switch to light theme"
                            title="Light theme"
                            className={`w-7 h-7 rounded-full flex items-center justify-center transition cursor-pointer ${theme === 'light' ? 'bg-[var(--c3-surface)] text-[var(--c3-teal)] shadow-xs' : 'text-[var(--c3-muted)] hover:text-[var(--c3-ink)]'}`}
                        >
                            <Icon className="fas fa-sun text-xs" />
                        </button>
                        <button
                            type="button"
                            onClick={() => setTheme('dark')}
                            aria-pressed={theme === 'dark'}
                            aria-label="Switch to dark theme"
                            title="Dark theme"
                            className={`w-7 h-7 rounded-full flex items-center justify-center transition cursor-pointer ${theme === 'dark' ? 'bg-[var(--c3-surface)] text-[var(--c3-teal)] shadow-xs' : 'text-[var(--c3-muted)] hover:text-[var(--c3-ink)]'}`}
                        >
                            <Icon className="fas fa-moon text-xs" />
                        </button>
                    </div>

                    {totalPendingActions > 0 && (
                        <button
                            type="button"
                            onClick={() => handleNavigation(profile?.access_level === 'admin' ? 'all_bookings' : 'tools')}
                            title={`${totalPendingActions} pending action(s) awaiting review`}
                            aria-label={`${totalPendingActions} pending actions`}
                            className="relative w-8 h-8 rounded-full border border-[var(--c3-border)] bg-[var(--c3-surface)] text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)] hover:text-[var(--c3-teal)] flex items-center justify-center transition-colors cursor-pointer"
                        >
                            <Icon className="fas fa-bell text-sm" />
                            <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-600 border-2 border-[var(--c3-surface)] text-white text-[9px] font-bold leading-none flex items-center justify-center">
                                {totalPendingActions}
                            </span>
                        </button>
                    )}

                    <div ref={profileMenuRef} className="relative">
                        <button
                            type="button"
                            onClick={() => { setProfileMenuOpen(prev => !prev); setAdminMenuOpen(false); }}
                            aria-expanded={profileMenuOpen}
                            aria-haspopup="menu"
                            className="flex items-center gap-2 py-1 pl-1 pr-2 rounded-full hover:bg-[var(--c3-surface-muted)] transition-colors cursor-pointer"
                        >
                            <span className="w-8 h-8 rounded-full bg-[var(--c3-teal-soft)] border border-[var(--c3-teal-border)] text-[var(--c3-teal)] flex items-center justify-center font-bold text-xs shrink-0">
                                {userInitials}
                            </span>
                            <span className="hidden xl:inline text-xs font-semibold text-[var(--c3-ink)] max-w-[140px] truncate">
                                {userFullName}
                            </span>
                            {profile?.access_level === 'admin' && (
                                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide ${profile?.is_super_admin ? 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200' : 'bg-[var(--c3-surface-muted)] text-[var(--c3-secondary)] border border-[var(--c3-border)]'}`}>
                                    {profile?.is_super_admin ? 'SUPER ADMIN' : 'ADMIN'}
                                </span>
                            )}
                            <Icon className="fas fa-chevron-down text-[11px] text-[var(--c3-muted)]" />
                        </button>

                        {profileMenuOpen && (
                            <div
                                role="menu"
                                aria-label="Account menu"
                                className="absolute right-0 top-11 w-56 p-2 bg-[var(--c3-surface)] border border-[var(--c3-border)] rounded-xl shadow-lg z-50 space-y-1.5"
                            >
                                <div className="px-2.5 py-1.5 border-b border-[var(--c3-border)]">
                                    <div className="font-semibold text-xs text-[var(--c3-ink)] truncate">{userFullName}</div>
                                    <div className="text-[11px] text-[var(--c3-muted)] truncate">{profile?.job_title || 'Researcher'} · {LAB_TIMEZONE}</div>
                                </div>
                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => { setProfileMenuOpen(false); handleOpenCalendarModal(); }}
                                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)] hover:text-[var(--c3-ink)] transition-colors cursor-pointer"
                                >
                                    <Icon className="fas fa-calendar-plus text-xs text-[var(--c3-teal)]" />
                                    <span>Sync Calendar (ICS)</span>
                                </button>
                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={onLogout}
                                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                                >
                                    <Icon className="fas fa-sign-out-alt text-xs" />
                                    <span>Sign Out</span>
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </header>

            {/* Mobile Top Header (Clean, no duplicate hamburger) */}
            <header className="min-h-14 pt-[env(safe-area-inset-top)] bg-[var(--c3-surface)] border-b border-[var(--c3-border)] flex items-center justify-between px-3.5 lg:hidden shrink-0 z-30 transition-colors">
                <button
                    type="button"
                    onClick={() => handleNavigation('dashboard')}
                    className="flex items-center gap-2 font-bold text-base text-[var(--c3-ink)] min-w-0 cursor-pointer"
                >
                    <span className="w-7 h-7 rounded-lg bg-[var(--c3-teal-soft)] border border-[var(--c3-teal-border)] text-[var(--c3-teal)] flex items-center justify-center shrink-0">
                        <Icon className="fas fa-microscope text-sm" />
                    </span>
                    <span className="truncate">MMI-LIMS</span>
                </button>
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={handleOpenCalendarModal}
                        className="p-2 text-[var(--c3-teal)] hover:bg-[var(--c3-teal-tint)] rounded-lg min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
                        title="Subscribe to calendar feed (ICS)"
                        aria-label="Subscribe to calendar feed"
                    >
                        <Icon className="fas fa-calendar-plus text-base" />
                    </button>
                    <button
                        type="button"
                        onClick={toggleTheme}
                        aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
                        className="p-2 text-[var(--c3-secondary)] hover:bg-[var(--c3-surface-muted)] rounded-lg min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
                    >
                        <Icon className={`fas ${theme === 'dark' ? 'fa-moon text-teal-400' : 'fa-sun text-amber-500'} text-base`} />
                    </button>
                    {totalPendingActions > 0 && (
                        <button
                            type="button"
                            onClick={() => handleNavigation(profile?.access_level === 'admin' ? 'all_bookings' : 'tools')}
                            aria-label={`${totalPendingActions} pending actions`}
                            className="relative p-2 text-[var(--c3-secondary)] hover:bg-[var(--c3-surface-muted)] rounded-lg min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
                        >
                            <Icon className="fas fa-bell text-base" />
                            <span className="absolute top-1.5 right-1.5 min-w-[15px] h-[15px] px-1 rounded-full bg-amber-600 text-white text-[9px] font-bold flex items-center justify-center">
                                {totalPendingActions}
                            </span>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setIsSidebarOpen(true)}
                        aria-label="Open account and navigation menu"
                        className="ml-0.5 w-9 h-9 rounded-full bg-[var(--c3-teal-soft)] border border-[var(--c3-teal-border)] text-[var(--c3-teal)] flex items-center justify-center font-bold text-xs cursor-pointer"
                    >
                        {userInitials}
                    </button>
                </div>
            </header>

            {/* Single Scroll Main Workspace */}
            <main className="relative flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 md:p-5 lg:px-7 lg:py-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] scroll-pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-4 lg:scroll-pb-4">
                {refreshError && <div role="alert" className="mb-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-sm">
                    Booking data may be out of date: {refreshError} <button type="button" onClick={() => fetchData(true, true)} className="underline ml-2 font-semibold cursor-pointer">Retry</button>
                </div>}
                {/* TAB: DASHBOARD */}
                {activeTab === 'dashboard' && (
                    <div className="space-y-4 xl:space-y-0 xl:h-full [@media(max-height:780px)]:xl:h-auto xl:flex xl:flex-col xl:gap-3.5">
                        {/* Desktop Compact Horizontal Overview & Action Strip */}
                        <section aria-label="Dashboard summary" className="hidden lg:flex shrink-0 card min-h-[68px] px-[22px] py-3 rounded-[12px] items-center justify-between gap-4">
                            <div className="flex items-center min-w-0 divide-x divide-[var(--c3-divider)]">
                                {/* Segment 1: Active Session / Next Reservation */}
                                <div className="pr-6 min-w-0">
                                    <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] leading-none text-[var(--c3-muted)]">
                                        {activeSession ? 'Active Session' : 'Next Reservation'}
                                    </div>
                                    <div className="mt-1 flex items-center gap-2 min-w-0 flex-wrap">
                                        {heroSession ? (
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={() => handleBookingClick(heroSession)}
                                                    title={`${heroSession.tool_name} · Click to view or edit reservation`}
                                                    className="inline-flex items-center gap-2 min-w-0 text-left hover:text-[var(--c3-teal)] transition-colors cursor-pointer group"
                                                >
                                                    <span className="font-semibold text-[13px] text-[var(--c3-ink)] group-hover:text-[var(--c3-teal)] truncate max-w-[220px]">
                                                        {heroSession.tool_name}
                                                    </span>
                                                    <span className="text-xs text-[var(--c3-secondary)]">·</span>
                                                    <time className="text-[11.5px] font-mono text-[var(--c3-secondary)] whitespace-nowrap">
                                                        {formatShortDate(heroSession.date)}, {(heroSession.startTime || heroSession.time || '').slice(0, 5)}–{(heroSession.endTime || heroSession.end_time || '').slice(0, 5)}
                                                    </time>
                                                </button>
                                                {activeSession ? (
                                                    <>
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[var(--c3-teal-soft)] text-[var(--c3-teal)] whitespace-nowrap">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-pulse"></span>
                                                            In Progress
                                                        </span>
                                                        {activeSessionRemaining && (
                                                            <span className="font-mono text-[11px] font-semibold text-[var(--c3-teal-dark)] dark:text-[var(--c3-teal)] whitespace-nowrap">
                                                                {activeSessionRemaining}
                                                            </span>
                                                        )}
                                                        {canFinishBookingEarly(activeSession) && (
                                                            <button
                                                                type="button"
                                                                onClick={() => initiateFinishEarly(activeSession)}
                                                                aria-label="Finish active session early"
                                                                className="btn-teal-soft h-6 px-2 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                                            >
                                                                End Early
                                                            </button>
                                                        )}
                                                    </>
                                                ) : heroSession.status === 'pending_approval' ? (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 whitespace-nowrap">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                                                        Pending Approval
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-blue-50 text-blue-700 dark:bg-sky-950/60 dark:text-sky-300 whitespace-nowrap">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                                                        Confirmed
                                                    </span>
                                                )}
                                            </>
                                        ) : (
                                            <span className="text-xs text-[var(--c3-muted)] italic">No upcoming reservations</span>
                                        )}
                                    </div>
                                </div>

                                {/* Segment 2: This Week / Selected Week */}
                                <div className="px-[22px] shrink-0">
                                    <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] leading-none text-[var(--c3-muted)]">
                                        {isCurrentVilniusWeek ? 'This Week' : 'Selected Week'}
                                    </div>
                                    <div className="mt-1 flex items-baseline gap-1.5 text-xs text-[var(--c3-secondary)]">
                                        <strong className="text-[13px] font-semibold text-[var(--c3-ink)]">{thisWeekUserHours.toFixed(1)} hours</strong>
                                        <span>· {selectedWeekSessionCount} {selectedWeekSessionCount === 1 ? 'session' : 'sessions'}</span>
                                    </div>
                                </div>

                                {/* Segment 3: Lab Status */}
                                <div className="pl-[22px] shrink-0">
                                    <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] leading-none text-[var(--c3-muted)]">Lab Status</div>
                                    <div className="mt-1 flex items-center gap-2 text-xs">
                                        <button
                                            type="button"
                                            onClick={() => handleNavigation('tools')}
                                            title={downTools.length > 0 ? `${downTools.length} in maintenance: ${downTools.map(t => t.name).join(', ')}` : 'All equipment operational'}
                                            className="inline-flex items-center gap-1.5 hover:text-[var(--c3-teal)] transition-colors cursor-pointer"
                                        >
                                            <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] dark:bg-emerald-400"></span>
                                            <strong className="text-[13px] font-semibold text-[var(--c3-ink)] hover:text-[var(--c3-teal)]">
                                                {operationalToolsCount} / {tools.length} Operational
                                            </strong>
                                        </button>
                                        {downTools.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => handleNavigation('tools')}
                                                title={downTools.map(t => t.name).join(', ')}
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 hover:opacity-90 cursor-pointer"
                                            >
                                                {downTools.length} Maintenance
                                            </button>
                                        )}
                                        {totalPendingActions > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => handleNavigation(profile?.access_level === 'admin' ? 'all_bookings' : 'tools')}
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 hover:opacity-90 cursor-pointer"
                                            >
                                                {totalPendingActions} Pending
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center gap-2.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => handleNavigation('tools')}
                                    className="btn btn-primary h-9 rounded-[8px] px-3.5 flex items-center gap-1.5 text-xs cursor-pointer"
                                >
                                    <Icon className="fas fa-plus text-xs" />
                                    <span>Browse & Book</span>
                                </button>
                            </div>
                        </section>

                        {/* Mobile Compact Summary & CTA Card */}
                        <section aria-label="Mobile summary" className="lg:hidden card p-3 space-y-2.5">
                            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--c3-secondary)] overflow-x-auto whitespace-nowrap">
                                <span className="inline-flex items-center gap-1.5 min-w-0">
                                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${activeSession ? 'bg-teal-500 animate-pulse' : 'bg-emerald-500'}`}></span>
                                    <span className="truncate max-w-[140px]">
                                        {heroSession ? (
                                            <><strong className="text-[var(--c3-ink)]">{heroSession.tool_name}</strong> · {(heroSession.startTime || heroSession.time || '').slice(0, 5)}</>
                                        ) : 'No upcoming'}
                                    </span>
                                </span>
                                <span className="pl-2 border-l border-[var(--c3-divider)] font-mono shrink-0">
                                    <strong className="text-[var(--c3-ink)]">{thisWeekUserHours.toFixed(1)}h</strong> week
                                </span>
                                <span className="pl-2 border-l border-[var(--c3-divider)] shrink-0 inline-flex items-center gap-1.5">
                                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">{operationalToolsCount}/{tools.length} Up</span>
                                    {totalPendingActions > 0 && (
                                        <span className="font-semibold text-amber-700 dark:text-amber-400">· {totalPendingActions} Pending</span>
                                    )}
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={() => handleNavigation('tools')}
                                className="btn btn-primary w-full flex items-center justify-center gap-1.5 text-sm cursor-pointer"
                            >
                                <Icon className="fas fa-plus text-xs" />
                                <span>Browse & Book</span>
                            </button>
                        </section>

                        {/* Main Workspace: Wide Weekly Calendar + Right Docked Inspector */}
                        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_368px] gap-[18px] xl:flex-1 xl:min-h-0 [@media(max-height:780px)]:xl:flex-none items-stretch">
                            {/* Left Column: Weekly Reservation Calendar */}
                            <div className="min-w-0 xl:h-full xl:min-h-0 [@media(max-height:780px)]:xl:h-[640px]">
                                <UserBookingsCalendar
                                    bookings={myBookings}
                                    currentWeekStart={currentWeekStart}
                                    onWeekChange={setCurrentWeekStart}
                                    onBookingClick={handleBookingClick}
                                    onCancel={initiateCancel}
                                    onFinishEarly={initiateFinishEarly}
                                    lastUpdated={lastUpdated}
                                    onOpenCalendarSync={handleOpenCalendarModal}
                                    userInitials={userInitials}
                                    historyStart={historyStart}
                                    onLoadOlderHistory={() => { setHistoryStart(formatLocalDate(addDays(historyStart, -90))); setHistoryLimit(n => n + 200); }}
                                    onSlotClick={(dateStr) => {
                                        setInitialDate(dateStr);
                                        const preferredTool = recentTools.find(t => t.status === 'up') || tools.find(t => t.status === 'up');
                                        if (preferredTool) {
                                            setSelectedTool(preferredTool);
                                            setTargetBooking(null);
                                        } else {
                                            handleNavigation('tools');
                                        }
                                    }}
                                />
                            </div>

                            {/* Right Docked Inspector Panel */}
                            <div className="flex flex-col gap-3.5 min-w-0 xl:h-full xl:min-h-0 [@media(max-height:780px)]:xl:h-auto">
                                {/* Quick Book · Recent Tools */}
                                <section className="card rounded-[14px] px-4 py-3.5 shrink-0 overflow-hidden">
                                    <div className="flex items-center justify-between gap-2 px-1 mb-1">
                                        <h3 className="font-semibold text-[15px] tracking-[-0.01em] text-[var(--c3-ink)]">
                                            {isShowingRecommended ? 'Quick Book · Recommended' : 'Quick Book · Recent Tools'}
                                        </h3>
                                        <button
                                            type="button"
                                            onClick={() => handleNavigation('tools')}
                                            className="text-xs font-semibold text-[var(--c3-teal)] hover:underline cursor-pointer"
                                        >
                                            Catalog
                                        </button>
                                    </div>
                                    {quickBookTools.length > 0 ? (
                                        <div className="divide-y divide-[#EFF3F1] dark:divide-white/[0.07]">
                                            {quickBookTools.map(tool => {
                                                const isDown = tool.status !== 'up';
                                                const isInUse = !isDown && inUseToolIds.has(String(tool.id));
                                                return (
                                                    <button
                                                        type="button"
                                                        key={tool.id}
                                                        disabled={isDown}
                                                        onClick={() => !isDown && setSelectedTool(tool)}
                                                        title={isDown ? `${tool.name} is currently in maintenance` : `Book ${tool.name}`}
                                                        className={`w-full py-2 min-h-[46px] px-2 rounded-lg transition flex items-center justify-between gap-2.5 text-left ${
                                                            isDown
                                                                ? 'opacity-70 cursor-not-allowed'
                                                                : 'hover:bg-[var(--c3-teal-tint)] cursor-pointer group'
                                                        }`}
                                                    >
                                                        <div className="min-w-0 flex-1">
                                                            <div className="font-semibold text-[13px] text-[var(--c3-ink)] group-hover:text-[var(--c3-teal)] transition-colors truncate">
                                                                {tool.name}
                                                            </div>
                                                            <div className="text-[11px] text-[var(--c3-muted)] truncate">
                                                                {tool.category}{tool.location ? ` · ${tool.location}` : ''}
                                                            </div>
                                                        </div>
                                                        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                                                            isDown
                                                                ? 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-200 dark:bg-red-950/50 dark:text-red-300 dark:ring-red-800/60'
                                                                : isInUse
                                                                    ? 'bg-[#FEF3C7] text-[#B45309] ring-1 ring-inset ring-[#FDE68A] dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/60'
                                                                    : 'bg-[#ECFDF5] text-[#15803D] ring-1 ring-inset ring-[#BBF7D0] dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800/60'
                                                        }`}>
                                                            <span className={`w-1.5 h-1.5 rounded-full ${isDown ? 'bg-red-500' : isInUse ? 'bg-[#D97706]' : 'bg-[#16A34A]'}`}></span>
                                                            {isDown ? 'Maintenance' : isInUse ? 'In Use' : 'Available'}
                                                        </span>
                                                        <span className={`h-[30px] w-[30px] shrink-0 rounded-[7px] flex items-center justify-center border transition-colors ${
                                                            isDown
                                                                ? 'bg-[var(--c3-surface-muted)] border-[var(--c3-border)] text-[var(--c3-muted)]'
                                                                : 'bg-[var(--c3-surface)] border-[var(--c3-button-border)] text-[var(--c3-teal)] group-hover:bg-[var(--c3-teal)] group-hover:text-white group-hover:border-[var(--c3-teal)]'
                                                        }`}>
                                                            <Icon className={`fas ${isDown ? 'fa-ban' : 'fa-plus'} text-xs`} />
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <div className="text-[var(--c3-muted)] py-5 px-2 text-xs text-center">
                                            No recent equipment reservations.<br />
                                            <button type="button" onClick={() => handleNavigation('tools')} className="text-[var(--c3-teal)] underline font-semibold mt-1 cursor-pointer">
                                                Browse full equipment catalog
                                            </button>
                                        </div>
                                    )}
                                </section>

                                {/* Unified Tabbed Reservations Inspector: Upcoming (N) | Past */}
                                <section className="card rounded-[14px] p-0 flex flex-col overflow-hidden xl:flex-1 xl:min-h-0 [@media(max-height:780px)]:xl:flex-none [@media(max-height:780px)]:xl:min-h-[340px]">
                                    <div
                                        role="tablist"
                                        aria-label="Reservations"
                                        onKeyDown={(e) => {
                                            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                                                e.preventDefault();
                                                setReservationsTab(prev => prev === 'upcoming' ? 'past' : 'upcoming');
                                            }
                                        }}
                                        className="h-[44px] shrink-0 grid grid-cols-2 border-b border-[var(--c3-border)] px-4"
                                    >
                                        <button
                                            id="tab-upcoming"
                                            type="button"
                                            role="tab"
                                            aria-selected={reservationsTab === 'upcoming'}
                                            aria-controls="panel-reservations"
                                            onClick={() => setReservationsTab('upcoming')}
                                            className={`text-[13px] font-semibold transition-colors cursor-pointer ${reservationsTab === 'upcoming' ? 'text-[var(--c3-teal)] shadow-[inset_0_-2px_0_var(--c3-teal)]' : 'text-[var(--c3-muted)] font-medium hover:text-[var(--c3-ink)]'}`}
                                        >
                                            Upcoming ({upcomingSessionsCount})
                                        </button>
                                        <button
                                            id="tab-past"
                                            type="button"
                                            role="tab"
                                            aria-selected={reservationsTab === 'past'}
                                            aria-controls="panel-reservations"
                                            onClick={() => setReservationsTab('past')}
                                            className={`text-[13px] font-semibold transition-colors cursor-pointer ${reservationsTab === 'past' ? 'text-[var(--c3-teal)] shadow-[inset_0_-2px_0_var(--c3-teal)]' : 'text-[var(--c3-muted)] font-medium hover:text-[var(--c3-ink)]'}`}
                                        >
                                            Past ({pastSessionsCount})
                                        </button>
                                    </div>
                                    <div
                                        id="panel-reservations"
                                        role="tabpanel"
                                        aria-labelledby={reservationsTab === 'upcoming' ? 'tab-upcoming' : 'tab-past'}
                                        className="p-3.5 flex-1 min-h-0 xl:overflow-y-auto custom-scroll"
                                    >
                                        {reservationsTab === 'upcoming' ? (
                                            <BookingList
                                                bookings={upcomingBookings}
                                                toolMap={toolById}
                                                defaultSort="soonest"
                                                onCancel={initiateCancel}
                                                onEdit={handleBookingClick}
                                                onFinishEarly={initiateFinishEarly}
                                                onSelectBooking={(booking) => {
                                                    if (booking?.date) {
                                                        setCurrentWeekStart(getMonday(booking.date));
                                                    }
                                                }}
                                            />
                                        ) : (
                                            <>
                                                <BookingList
                                                    bookings={pastBookings}
                                                    toolMap={toolById}
                                                    onCancel={initiateCancel}
                                                    onEdit={handleBookingClick}
                                                    readOnly={true}
                                                    showSort={true}
                                                />
                                                <div className="text-center pt-3">
                                                    <button
                                                        type="button"
                                                        onClick={() => { setHistoryStart(formatLocalDate(addDays(historyStart, -90))); setHistoryLimit(n => n + 200); }}
                                                        className="text-xs font-medium text-[var(--c3-teal)] hover:underline cursor-pointer"
                                                    >
                                                        Load older history
                                                    </button>
                                                </div>
                                            </>
                                        )}
                                    </div>
                                </section>
                            </div>
                        </div>
                    </div>
                )}

                    {/* TAB: TOOLS */}
                    {activeTab === 'tools' && (
                        <ToolList
                            tools={tools}
                            profile={profile}
                            onStatusChange={handleStatusChange}
                            onBook={setSelectedTool}
                            onOpenAddModal={(mode = 'single') => {
                                setInfraModalMode(mode);
                                setInfraModalOpen(true);
                            }}
                            onApplyTraining={setApplyModalTool}
                            pendingRequests={reviewablePendingRequests}
                            pendingBookings={reviewablePendingBookings}
                            onApproveRequest={handleApproveTrainingRequest}
                            onRejectRequest={handleRejectTrainingRequest}
                            onConfirmBooking={handleConfirmBookingApproval}
                            onRejectBooking={handleRejectBookingApproval}
                            onProfileRefresh={onProfileRefresh}
                        />
                    )}

                    {/* TAB: INVENTORY (Lazy Loaded) */}
                    {activeTab === 'inventory' && (
                        <Suspense fallback={<div className="p-8 text-center"><LoadingSpinner /></div>}>
                            <InventoryManagement
                                user={user}
                                profile={profile}
                            />
                        </Suspense>
                    )}

                    {/* TAB: ALL BOOKINGS (ADMIN ONLY - Fixes R5) */}
                    {activeTab === 'all_bookings' && profile?.access_level === 'admin' && (
                        <Suspense fallback={<div className="p-8 text-center"><LoadingSpinner /></div>}>
                            <AdminBookingsView
                                bookings={adminBookings}
                                totalCount={adminTotal}
                                loading={loadingAdminBookings}
                                error={adminError}
                                tools={tools}
                                filterStartDate={filterStartDate}
                                setFilterStartDate={setFilterStartDate}
                                filterEndDate={filterEndDate}
                                setFilterEndDate={setFilterEndDate}
                                filterUserName={filterUserName}
                                setFilterUserName={setFilterUserName}
                                filterToolId={filterToolId}
                                setFilterToolId={setFilterToolId}
                                filterStatus={filterStatus}
                                setFilterStatus={setFilterStatus}
                                page={adminPage}
                                setPage={setAdminPage}
                                onRefresh={fetchAdminBookings}
                                onEdit={handleBookingClick}
                                onCancel={initiateCancel}
                                onConfirmApproval={handleConfirmBookingApproval}
                                onRejectApproval={handleRejectBookingApproval}
                                onClearFilters={clearAdminFilters}
                                onApplyDatePreset={applyAdminDatePreset}
                            />
                        </Suspense>
                    )}

                    {/* TAB: USERS (ADMIN ONLY - Lazy Loaded) */}
                    {activeTab === 'users' && profile?.access_level === 'admin' && (
                        <Suspense fallback={<div className="p-8 text-center"><LoadingSpinner /></div>}>
                            <UserManagement
                                tools={tools}
                                currentUser={user}
                                onProfileUpdate={onProfileRefresh}
                            />
                        </Suspense>
                    )}

                    {/* TAB: INFRASTRUCTURE (ADMIN ONLY - Lazy Loaded) */}
                    {activeTab === 'infrastructure' && profile?.access_level === 'admin' && (
                        <Suspense fallback={<div className="p-8 text-center"><LoadingSpinner /></div>}>
                            <InfrastructureManagement
                                tools={tools}
                                onStatusChange={handleStatusChange}
                                onToolsChange={setTools}
                                onOpenAddModal={(mode = 'single') => {
                                    setInfraModalMode(mode);
                                    setInfraModalOpen(true);
                                }}
                            />
                        </Suspense>
                    )}
                </main>

            {infraModalOpen && profile?.access_level === 'admin' && (
                <Suspense fallback={null}>
                    <AddInfrastructureModal
                        isOpen={infraModalOpen}
                        onClose={() => setInfraModalOpen(false)}
                        onSuccess={handleInfrastructureAdded}
                        existingTools={tools}
                        defaultMode={infraModalMode}
                    />
                </Suspense>
            )}

            {selectedTool && (
                <BookingModal
                    tool={selectedTool}
                    user={user}
                    profile={profile}
                    existingBookings={allCalendarBookings}
                    initialDate={initialDate}
                    initialBooking={targetBooking}
                    onClose={() => { setSelectedTool(null); setInitialDate(null); setTargetBooking(null); }}
                    onConfirm={handleBookTool}
                    onUpdate={handleUpdateBooking}
                    onCancel={initiateCancel}
                    isAdminOverride={profile?.access_level === 'admin' && activeTab === 'all_bookings'}
                />
            )}

            {applyModalTool && (
                <Suspense fallback={null}>
                    <ApplyTrainingModal
                        isOpen={Boolean(applyModalTool)}
                        onClose={() => setApplyModalTool(null)}
                        tool={applyModalTool}
                        user={user}
                        profile={profile}
                        onSuccess={(newReq) => {
                            if (newReq) {
                                setPendingRequests(prev => [newReq, ...prev]);
                            }
                        }}
                    />
                </Suspense>
            )}

            <ConfirmModal
                isOpen={confirmModalOpen}
                title="Cancel Booking"
                message="Are you sure you want to cancel this booking? This action cannot be undone."
                onConfirm={handleConfirmCancel}
                onCancel={() => { setConfirmModalOpen(false); setBookingIdToCancel(null); cancelCallbackRef.current = null; }}
                showCheckbox={true}
                checkboxLabel="Also notify all licensed users (slot watchers are notified automatically)"
                isCheckboxChecked={sendCancellationMessage}
                onCheckboxChange={setSendCancellationMessage}
                isLoading={isCancelling}
            />

            <ConfirmModal
                isOpen={Boolean(finishEarlyTarget)}
                title="Finish Session Early"
                message={finishEarlyTarget
                    ? `Your ${finishEarlyTarget.booking.tool_name} booking will be truncated to ${finishEarlyTarget.slotInfo.newEndTime} (${finishEarlyTarget.slotInfo.releasedMinutes} min freed: ${finishEarlyTarget.slotInfo.newEndTime} – ${finishEarlyTarget.slotInfo.oldEndTime}), and slot watchers for that day will be notified automatically.`
                    : ''
                }
                onConfirm={handleConfirmFinishEarly}
                onCancel={() => { setFinishEarlyTarget(null); setNotifyLicensedOnFinishEarly(false); }}
                showCheckbox={true}
                checkboxLabel="Also notify all licensed users (slot watchers are notified automatically)"
                isCheckboxChecked={notifyLicensedOnFinishEarly}
                onCheckboxChange={setNotifyLicensedOnFinishEarly}
                isLoading={isFinishingEarly}
            />

            {/* Rate & Pricing Guide Modal */}
            <RatePricingModal
                isOpen={isPricingModalOpen}
                onClose={() => setIsPricingModalOpen(false)}
            />

            {/* Quick-start Tutorial */}
            {isTutorialOpen && (
                <Suspense fallback={null}>
                    <TutorialModal
                        isOpen={isTutorialOpen}
                        onClose={closeTutorial}
                        isAdmin={profile?.access_level === 'admin'}
                        onNavigate={handleNavigation}
                        onOpenPricing={() => setIsPricingModalOpen(true)}
                        onOpenCalendarSync={handleOpenCalendarModal}
                    />
                </Suspense>
            )}

            {/* Calendar Subscription Feed Modal (Fixes R12) */}
            {calendarModalOpen && (
                <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-3 sm:p-4 modal-backdrop">
                    <div ref={calendarDialogRef} role="dialog" aria-modal="true" aria-labelledby="calendar-dialog-title" tabIndex={-1} className="bg-[var(--c3-surface)] border border-[var(--c3-border)] rounded-2xl shadow-2xl max-w-lg w-full max-h-[90dvh] overflow-y-auto modal-scroll p-4 sm:p-6 space-y-4">
                        <div className="flex justify-between items-center">
                            <h3 id="calendar-dialog-title" className="text-lg font-bold text-[var(--c3-ink)] flex items-center gap-2">
                                <Icon className="fas fa-calendar-alt text-[var(--c3-teal)]" />
                                Calendar Subscription (ICS Feed)
                            </h3>
                            <button
                                onClick={() => setCalendarModalOpen(false)}
                                aria-label="Close calendar subscription dialog"
                                className="btn-icon shrink-0"
                            >
                                <Icon className="fas fa-times text-lg" />
                            </button>
                        </div>

                        <p className="text-sm text-[var(--c3-secondary)]">
                            Subscribe to your personal reservations in Google Calendar, Apple Calendar, or Outlook.
                        </p>
                        <div className="text-xs text-[var(--c3-secondary)] space-y-1">
                            <p><strong>Google Calendar:</strong> Other calendars → From URL.</p>
                            <p><strong>Apple Calendar:</strong> File → New Calendar Subscription.</p>
                            <p><strong>Outlook:</strong> Add calendar → Subscribe from web.</p>
                            <p>Paste the private URL below. Calendar apps control their own refresh schedules, so changes may take time to appear.</p>
                        </div>

                        {calendarUrl ? (
                            <div className="space-y-3">
                                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase">
                                    Your Private Subscription URL:
                                </label>
                                <div className="flex flex-col sm:flex-row gap-2">
                                    <input
                                        type="text"
                                        readOnly
                                        value={calendarUrl}
                                        onClick={(e) => e.target.select()}
                                        className="input-field min-w-0 font-mono text-base sm:text-xs select-all"
                                    />
                                    <button
                                        onClick={handleManualCopy}
                                        className="btn btn-primary btn-sm flex items-center gap-1 whitespace-nowrap"
                                    >
                                        <Icon className="fas fa-copy" /> Copy
                                    </button>
                                </div>

                                {copyState.copied && (
                                    <p className="text-xs text-green-600 dark:text-green-400 flex items-center gap-1 font-medium">
                                        <Icon className="fas fa-check-circle" /> Link copied to clipboard! Paste this URL as a new calendar subscription in your calendar app.
                                    </p>
                                )}

                                {copyState.failed && (
                                    <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1 font-medium">
                                        <Icon className="fas fa-exclamation-triangle" /> Clipboard write was blocked by your browser. Please select and copy the URL manually above.
                                    </p>
                                )}

                                <div className="pt-3 border-t dark:border-gray-700">
                                    <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-800 dark:text-red-300 space-y-2">
                                        <div className="font-semibold flex items-center gap-1">
                                            <Icon className="fas fa-exclamation-circle" /> Resetting invalidates active links
                                        </div>
                                        <p>
                                            If your feed URL was compromised, click below to generate a replacement link. Any existing calendar apps subscribed to the old link will stop syncing.
                                        </p>
                                        <button
                                            onClick={() => handleGenerateOrRotateCalendar(true)}
                                            disabled={isGeneratingToken}
                                            className="text-xs text-red-700 dark:text-red-300 font-bold underline hover:no-underline"
                                        >
                                            {isGeneratingToken ? 'Generating...' : 'Reset and generate new link'}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ) : hasCalendarToken ? (
                            <div className="space-y-4">
                                <div className="p-3 bg-[var(--c3-teal-soft)] border border-[var(--c3-teal-border)] rounded-xl text-xs text-[#0F514B] dark:text-teal-200 space-y-1">
                                    <div className="font-semibold flex items-center gap-1">
                                        <Icon className="fas fa-check-circle text-[var(--c3-teal)]" /> Calendar sync is active
                                    </div>
                                    <p>
                                        For security, secret tokens are only revealed upon generation and are not stored in plaintext. If you need a new link or need to reconnect a calendar app, you can generate a new link below.
                                    </p>
                                </div>

                                <div className="p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg text-xs text-amber-800 dark:text-amber-300">
                                    <span className="font-semibold">⚠️ Notice:</span> Generating a new link replaces your active token and will stop syncing on previously connected devices until updated.
                                </div>

                                <button
                                    onClick={() => handleGenerateOrRotateCalendar(true)}
                                    disabled={isGeneratingToken}
                                    className="btn btn-primary w-full flex items-center justify-center gap-2"
                                >
                                    <Icon className={`fas fa-sync-alt ${isGeneratingToken ? 'fa-spin' : ''}`} />
                                    {isGeneratingToken ? 'Generating...' : 'Generate New Calendar Link'}
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <p className="text-sm text-gray-600 dark:text-gray-300">
                                    You have not generated a calendar feed link yet. Generating a link allows external calendar applications (Google Calendar, Outlook, Apple Calendar) to subscribe to your live equipment reservations.
                                </p>
                                <button
                                    onClick={() => handleGenerateOrRotateCalendar(false)}
                                    disabled={isGeneratingToken}
                                    className="btn btn-primary w-full flex items-center justify-center gap-2"
                                >
                                    <Icon className={`fas fa-link ${isGeneratingToken ? 'fa-spin' : ''}`} />
                                    {isGeneratingToken ? 'Generating...' : 'Generate Calendar Feed URL'}
                                </button>
                            </div>
                        )}

                        <div className="flex justify-end pt-2">
                            <button
                                onClick={() => setCalendarModalOpen(false)}
                                className="btn btn-ghost btn-sm"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Fixed Mobile Bottom Navigation Bar */}
            <nav aria-label="Mobile Navigation" className="lg:hidden fixed bottom-0 left-0 right-0 min-h-16 pb-[env(safe-area-inset-bottom)] bg-[var(--c3-surface)] border-t border-[var(--c3-border)] flex items-stretch justify-around px-1 z-40 shadow-lg transition-colors">
                <button
                    type="button"
                    onClick={() => handleNavigation('dashboard')}
                    aria-current={activeTab === 'dashboard' ? 'page' : undefined}
                    className={`flex flex-col items-center justify-center flex-1 min-h-[56px] min-w-0 px-1 py-1 text-xs font-medium transition-colors border-t-2 cursor-pointer ${activeTab === 'dashboard' ? 'border-[var(--c3-teal)] text-[var(--c3-teal)] font-bold' : 'border-transparent text-[var(--c3-muted)] hover:text-[var(--c3-ink)]'}`}
                >
                    <Icon className="fas fa-calendar-alt text-lg mb-0.5" />
                    <span className="truncate max-w-full">Dashboard</span>
                </button>
                <button
                    type="button"
                    onClick={() => handleNavigation('tools')}
                    aria-current={activeTab === 'tools' ? 'page' : undefined}
                    className={`flex flex-col items-center justify-center flex-1 min-h-[56px] min-w-0 px-1 py-1 text-xs font-medium transition-colors border-t-2 cursor-pointer ${activeTab === 'tools' ? 'border-[var(--c3-teal)] text-[var(--c3-teal)] font-bold' : 'border-transparent text-[var(--c3-muted)] hover:text-[var(--c3-ink)]'}`}
                >
                    <Icon className="fas fa-microscope text-lg mb-0.5" />
                    <span className="truncate max-w-full">Equipment</span>
                </button>
                {profile?.access_level !== 'admin' ? (
                    <button
                        type="button"
                        onClick={() => handleNavigation('inventory')}
                        aria-current={activeTab === 'inventory' ? 'page' : undefined}
                        className={`flex flex-col items-center justify-center flex-1 min-h-[56px] min-w-0 px-1 py-1 text-xs font-medium transition-colors border-t-2 cursor-pointer ${activeTab === 'inventory' ? 'border-[var(--c3-teal)] text-[var(--c3-teal)] font-bold' : 'border-transparent text-[var(--c3-muted)] hover:text-[var(--c3-ink)]'}`}
                    >
                        <Icon className="fas fa-flask text-lg mb-0.5" />
                        <span className="truncate max-w-full">Inventory</span>
                    </button>
                ) : null}
                {profile?.access_level === 'admin' ? (
                    <button
                        type="button"
                        onClick={() => handleNavigation('all_bookings')}
                        aria-current={activeTab === 'all_bookings' ? 'page' : undefined}
                        className={`flex flex-col items-center justify-center flex-1 min-h-[56px] min-w-0 px-1 py-1 text-xs font-medium transition-colors border-t-2 cursor-pointer ${activeTab === 'all_bookings' ? 'border-[var(--c3-teal)] text-[var(--c3-teal)] font-bold' : 'border-transparent text-[var(--c3-muted)] hover:text-[var(--c3-ink)]'}`}
                    >
                        <Icon className="fas fa-list-alt text-lg mb-0.5" />
                        <span className="truncate max-w-full">Bookings</span>
                    </button>
                ) : null}
                {profile?.access_level === 'admin' ? (
                    <button
                        type="button"
                        onClick={() => handleNavigation('users')}
                        aria-current={activeTab === 'users' ? 'page' : undefined}
                        className={`flex flex-col items-center justify-center flex-1 min-h-[56px] min-w-0 px-1 py-1 text-xs font-medium transition-colors border-t-2 cursor-pointer ${activeTab === 'users' ? 'border-[var(--c3-teal)] text-[var(--c3-teal)] font-bold' : 'border-transparent text-[var(--c3-muted)] hover:text-[var(--c3-ink)]'}`}
                    >
                        <Icon className="fas fa-users-cog text-lg mb-0.5" />
                        <span className="truncate max-w-full">Users</span>
                    </button>
                ) : null}
                <button
                    type="button"
                    onClick={() => setIsSidebarOpen(true)}
                    className="flex flex-col items-center justify-center flex-1 min-h-[56px] min-w-0 px-1 py-1 text-xs font-medium border-t-2 border-transparent text-[var(--c3-muted)] hover:text-[var(--c3-ink)] cursor-pointer"
                >
                    <Icon className="fas fa-bars text-lg mb-0.5" />
                    <span className="truncate max-w-full">Menu</span>
                </button>
            </nav>
        </div>
    );
};

export default Dashboard;
