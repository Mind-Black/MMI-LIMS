import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Icon from './Icon';
import { supabase } from '../supabaseClient';
import { useToast } from '../context/useToast';
import { useDialogFocus } from '../hooks/useDialogFocus';
import {
    setUserToolLicense,
    recertifyUserToolLicense
} from '../services/bookings';
import {
    TOOL_ACCESS_LEVELS,
    ACCESS_LEVEL_LABELS,
    getToolAccessLevel,
    getLicenseStatus,
    isToolResponsibleUser
} from '../utils/bookingUtils';

const userCollator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

const formatExpiryDate = (expiresAt) => {
    if (!expiresAt) return '';
    const match = String(expiresAt).match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
    const d = new Date(expiresAt);
    return isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};

const ToolLicensesModal = ({ isOpen, tool, onClose, onLicenseUpdated }) => {
    const dialogRef = useDialogFocus(isOpen && Boolean(tool), onClose);
    const { showToast } = useToast();

    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [filterMode, setFilterMode] = useState('all'); // 'all' | 'licensed' | 'unlicensed'
    const [savingUserId, setSavingUserId] = useState(null);
    const [expiryDrafts, setExpiryDrafts] = useState({});

    const toolId = tool?.id;

    const loadData = useCallback(async () => {
        if (!isOpen || toolId == null) return;
        setLoading(true);
        setError('');
        try {
            const [profilesRes, licensesRes] = await Promise.all([
                supabase
                    .from('profiles')
                    .select('id, first_name, last_name, email, job_title, access_level, is_approved, licenses')
                    .eq('is_approved', true)
                    .order('last_name')
                    .order('id'),
                supabase
                    .from('user_tool_licenses')
                    .select('user_id, tool_id, level, granted_at, expires_at, granted_by, updated_at')
                    .eq('tool_id', toolId)
            ]);

            if (profilesRes.error) throw profilesRes.error;
            if (licensesRes.error) throw licensesRes.error;

            const licenseByUser = {};
            for (const row of (licensesRes.data || [])) {
                if (row?.user_id) {
                    licenseByUser[row.user_id] = row;
                }
            }

            const enriched = (profilesRes.data || []).map(u => ({
                ...u,
                tool_licenses: licenseByUser[u.id] ? { [String(toolId)]: licenseByUser[u.id] } : {},
            }));
            setUsers(enriched);
        } catch (err) {
            console.error('Error loading tool licenses:', err);
            setError(err.message || 'Failed to load users and licenses.');
        } finally {
            setLoading(false);
        }
    }, [isOpen, toolId]);

    useEffect(() => {
        if (isOpen && toolId != null) {
            setSearch('');
            setFilterMode('all');
            setExpiryDrafts({});
            loadData();
        }
    }, [isOpen, toolId, loadData]);

    const visibleUsers = useMemo(() => {
        if (!tool) return [];
        const q = search.trim().toLowerCase();
        return users
            .map(u => ({
                user: u,
                isResponsible: isToolResponsibleUser(tool, u),
                currentLevel: getToolAccessLevel(u, tool.id, tool),
                licenseRecord: u.tool_licenses?.[String(tool.id)] || null,
            }))
            .filter(({ user: u, currentLevel }) => {
                if (filterMode === 'licensed' && currentLevel === TOOL_ACCESS_LEVELS.NONE) return false;
                if (filterMode === 'unlicensed' && currentLevel !== TOOL_ACCESS_LEVELS.NONE) return false;
                if (!q) return true;
                return [
                    `${u.first_name || ''} ${u.last_name || ''}`.trim(),
                    u.email,
                    u.job_title,
                ].some(val => String(val || '').toLowerCase().includes(q));
            })
            .sort((a, b) => {
                if (a.isResponsible !== b.isResponsible) return a.isResponsible ? -1 : 1;
                const nameA = `${a.user.last_name || ''} ${a.user.first_name || ''} ${a.user.email || ''}`.trim();
                const nameB = `${b.user.last_name || ''} ${b.user.first_name || ''} ${b.user.email || ''}`.trim();
                return userCollator.compare(nameA, nameB);
            });
    }, [users, tool, search, filterMode]);

    const handleSetLevel = async (targetUserId, newLevel, customExpiresAt, useDefaultExpiry) => {
        if (!tool) return;
        const toolKey = String(tool.id);
        setSavingUserId(targetUserId);
        try {
            const data = await setUserToolLicense({
                userId: targetUserId,
                toolId: tool.id,
                level: newLevel,
                expiresAt: customExpiresAt,
                useDefaultExpiry,
            });
            const finalLicenses = data?.licenses;
            const updatedLicense = data?.license;

            setUsers(prev => prev.map(u => {
                if (u.id !== targetUserId) return u;
                const nextToolLicenses = { ...(u.tool_licenses || {}) };
                if (newLevel === TOOL_ACCESS_LEVELS.NONE) {
                    delete nextToolLicenses[toolKey];
                } else if (updatedLicense) {
                    nextToolLicenses[toolKey] = updatedLicense;
                } else {
                    nextToolLicenses[toolKey] = {
                        ...(nextToolLicenses[toolKey] || {}),
                        user_id: targetUserId,
                        tool_id: tool.id,
                        level: newLevel,
                        expires_at: customExpiresAt !== undefined
                            ? customExpiresAt
                            : (useDefaultExpiry === false ? null : (nextToolLicenses[toolKey]?.expires_at ?? null)),
                    };
                }
                return {
                    ...u,
                    licenses: finalLicenses ?? u.licenses,
                    tool_licenses: nextToolLicenses,
                };
            }));

            setExpiryDrafts(prev => {
                if (!(targetUserId in prev)) return prev;
                const next = { ...prev };
                delete next[targetUserId];
                return next;
            });

            onLicenseUpdated?.(targetUserId, tool.id);
            showToast(`Access updated to "${ACCESS_LEVEL_LABELS[newLevel] || 'No License'}".`, 'success');
        } catch (err) {
            console.error('Error updating tool license:', err);
            showToast('Failed to update access level: ' + (err.message || 'Unknown error'), 'error');
        } finally {
            setSavingUserId(null);
        }
    };

    const handleRecertify = async (targetUserId) => {
        if (!tool) return;
        const toolKey = String(tool.id);
        setSavingUserId(targetUserId);
        try {
            const data = await recertifyUserToolLicense(targetUserId, tool.id);
            const updatedLicense = data?.license;
            if (updatedLicense) {
                setUsers(prev => prev.map(u => (
                    u.id === targetUserId
                        ? { ...u, tool_licenses: { ...(u.tool_licenses || {}), [toolKey]: updatedLicense } }
                        : u
                )));
            }
            setExpiryDrafts(prev => {
                if (!(targetUserId in prev)) return prev;
                const next = { ...prev };
                delete next[targetUserId];
                return next;
            });
            onLicenseUpdated?.(targetUserId, tool.id);
            showToast('License recertified for 1 year.', 'success');
        } catch (err) {
            console.error('Error recertifying license:', err);
            showToast('Failed to recertify license: ' + (err.message || 'Unknown error'), 'error');
        } finally {
            setSavingUserId(null);
        }
    };

    if (!isOpen || !tool) return null;

    return (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-3 sm:p-4 modal-backdrop">
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="tool-licenses-dialog-title"
                tabIndex={-1}
                className="bg-[var(--c3-surface)] border border-[var(--c3-border)] rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90dvh] flex flex-col overflow-hidden"
            >
                {/* Header */}
                <div className="px-4 sm:px-6 py-4 border-b border-[var(--c3-border)] bg-[var(--c3-surface-muted)]/60 flex items-start justify-between gap-3 shrink-0">
                    <div className="min-w-0">
                        <h2 id="tool-licenses-dialog-title" className="text-base sm:text-lg font-bold text-[var(--c3-ink)] flex items-center gap-2">
                            <Icon className="fas fa-users-cog text-[var(--c3-teal)] shrink-0" />
                            <span className="truncate">Manage Licenses</span>
                        </h2>
                        <p className="text-xs text-[var(--c3-secondary)] mt-0.5 truncate">
                            {tool.name} <span className="font-mono text-[var(--c3-muted)]">#{tool.id}</span>
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close manage licenses dialog"
                        className="btn-icon shrink-0"
                    >
                        <Icon className="fas fa-times text-base" />
                    </button>
                </div>

                {/* Search & Filter Toolbar */}
                <div className="px-4 sm:px-6 py-3 border-b border-[var(--c3-border)] space-y-2.5 shrink-0">
                    <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                        <div className="relative flex-1 min-w-0">
                            <Icon className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-[var(--c3-muted)] text-xs pointer-events-none" />
                            <input
                                type="search"
                                aria-label="Search users"
                                placeholder="Search name, email, or job title..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                className="input-field pl-9 pr-9 text-base sm:text-sm"
                            />
                            {search && (
                                <button
                                    type="button"
                                    onClick={() => setSearch('')}
                                    aria-label="Clear user search"
                                    className="w-8 h-8 flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-[var(--c3-muted)] hover:text-[var(--c3-ink)] cursor-pointer"
                                >
                                    <Icon className="fas fa-times text-xs" />
                                </button>
                            )}
                        </div>
                        <div className="inline-flex rounded-lg border border-[var(--c3-border)] bg-[var(--c3-surface-muted)] p-0.5 gap-0.5 shrink-0">
                            {[
                                { id: 'all', label: 'All' },
                                { id: 'licensed', label: 'Licensed' },
                                { id: 'unlicensed', label: 'Unlicensed' },
                            ].map(opt => (
                                <button
                                    key={opt.id}
                                    type="button"
                                    aria-pressed={filterMode === opt.id}
                                    onClick={() => setFilterMode(opt.id)}
                                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer min-h-[36px] sm:min-h-[30px] ${
                                        filterMode === opt.id
                                            ? 'bg-[var(--c3-surface)] text-[var(--c3-teal)] shadow-xs font-semibold'
                                            : 'text-[var(--c3-secondary)] hover:text-[var(--c3-ink)]'
                                    }`}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="text-xs text-[var(--c3-muted)] tabular-nums">
                        Showing {visibleUsers.length} of {users.length} approved users
                    </div>
                </div>

                {/* User List */}
                <div className="flex-1 min-h-0 overflow-y-auto modal-scroll custom-scroll p-4 sm:px-6 space-y-2.5">
                    {loading ? (
                        <div className="py-10 text-center text-sm text-[var(--c3-muted)]">
                            <Icon className="fas fa-spinner fa-spin mr-2" />
                            Loading users and licenses...
                        </div>
                    ) : error ? (
                        <div role="alert" className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
                            <span>{error}</span>
                            <button type="button" onClick={loadData} className="underline font-semibold shrink-0 cursor-pointer">
                                Retry
                            </button>
                        </div>
                    ) : visibleUsers.length === 0 ? (
                        <div className="py-8 text-center text-sm text-[var(--c3-muted)] border border-dashed border-[var(--c3-border)] rounded-lg">
                            {users.length ? 'No users match your search.' : 'No approved users found.'}
                        </div>
                    ) : (
                        <ul aria-label={`Licenses for ${tool.name}`} className="space-y-2.5">
                            {visibleUsers.map(({ user: u, isResponsible, currentLevel, licenseRecord }) => {
                                const displayName = `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email || 'User';
                                const isSaving = savingUserId === u.id;
                                const licenseStatus = !isResponsible && currentLevel !== TOOL_ACCESS_LEVELS.NONE
                                    ? getLicenseStatus(licenseRecord || { level: currentLevel })
                                    : null;
                                const savedExpiryDate = formatExpiryDate(licenseStatus?.expiresAt);
                                const draftExpiryDate = expiryDrafts[u.id] !== undefined ? expiryDrafts[u.id] : savedExpiryDate;
                                const showRecertify = !isResponsible && currentLevel !== TOOL_ACCESS_LEVELS.NONE && (
                                    Boolean(licenseStatus?.expiresAt) ||
                                    currentLevel === TOOL_ACCESS_LEVELS.LEVEL_2 ||
                                    currentLevel === TOOL_ACCESS_LEVELS.LEVEL_3
                                );

                                const applyTier = (nextLevel) => {
                                    const draft = expiryDrafts[u.id];
                                    if (nextLevel === TOOL_ACCESS_LEVELS.NONE || draft === undefined) {
                                        handleSetLevel(u.id, nextLevel);
                                    } else if (draft) {
                                        handleSetLevel(u.id, nextLevel, `${draft}T23:59:59Z`, false);
                                    } else {
                                        handleSetLevel(u.id, nextLevel, null, false);
                                    }
                                };

                                return (
                                    <li
                                        key={u.id}
                                        className="p-3 rounded-xl border border-[var(--c3-border)] bg-[var(--c3-surface-muted)]/40 space-y-2"
                                    >
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="font-semibold text-sm text-[var(--c3-ink)] break-words">
                                                    {displayName}
                                                </div>
                                                <div className="text-xs text-[var(--c3-muted)] break-all">
                                                    {[u.job_title, u.email].filter(Boolean).join(' · ')}
                                                </div>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                                {isResponsible && (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/60">
                                                        <Icon className="fas fa-user-shield text-[10px]" />
                                                        Tool Responsible · Auto Level III
                                                    </span>
                                                )}
                                                {licenseStatus && (
                                                    licenseStatus.isExpired ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60">
                                                            <Icon className="fas fa-exclamation-circle text-[10px]" />
                                                            Expired{licenseStatus.level === TOOL_ACCESS_LEVELS.LEVEL_3 ? ' → Level II' : ''}
                                                        </span>
                                                    ) : licenseStatus.isExpiringSoon ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 tabular-nums">
                                                            <Icon className="fas fa-clock text-[10px]" />
                                                            Exp in {licenseStatus.daysRemaining}d
                                                        </span>
                                                    ) : licenseStatus.expiresAt ? (
                                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--c3-surface)] text-[var(--c3-secondary)] border border-[var(--c3-border)] tabular-nums">
                                                            Exp {savedExpiryDate}
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--c3-surface)] text-[var(--c3-muted)] border border-[var(--c3-border)]">
                                                            No expiry
                                                        </span>
                                                    )
                                                )}
                                            </div>
                                        </div>

                                        {isResponsible ? (
                                            <div className="text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 px-0.5">
                                                <Icon className="fas fa-check-circle text-[10px] shrink-0" />
                                                <span>Automatically holds permanent Level III access while assigned as Tool Responsible.</span>
                                            </div>
                                        ) : (
                                            <>
                                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-[var(--c3-surface)] p-1 rounded-lg border border-[var(--c3-border)] text-xs">
                                                    <button
                                                        type="button"
                                                        disabled={isSaving}
                                                        aria-pressed={currentLevel === TOOL_ACCESS_LEVELS.NONE}
                                                        onClick={() => applyTier(TOOL_ACCESS_LEVELS.NONE)}
                                                        className={`min-h-[44px] sm:min-h-[34px] py-1.5 px-2 rounded font-medium transition flex items-center justify-center cursor-pointer ${
                                                            currentLevel === TOOL_ACCESS_LEVELS.NONE
                                                                ? 'bg-gray-200 dark:bg-gray-700 text-gray-900 dark:text-gray-100 font-bold shadow-xs'
                                                                : 'text-[var(--c3-secondary)] hover:bg-[var(--c3-surface-muted)]'
                                                        }`}
                                                    >
                                                        None
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={isSaving}
                                                        aria-pressed={currentLevel === TOOL_ACCESS_LEVELS.LEVEL_1}
                                                        onClick={() => applyTier(TOOL_ACCESS_LEVELS.LEVEL_1)}
                                                        className={`min-h-[44px] sm:min-h-[34px] py-1.5 px-2 rounded font-medium transition flex items-center justify-center gap-1 cursor-pointer ${
                                                            currentLevel === TOOL_ACCESS_LEVELS.LEVEL_1
                                                                ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 font-bold shadow-xs'
                                                                : 'text-[var(--c3-secondary)] hover:bg-amber-50 dark:hover:bg-amber-900/20'
                                                        }`}
                                                    >
                                                        <Icon className="fas fa-user-graduate text-[10px]" />
                                                        Level I
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={isSaving}
                                                        aria-pressed={currentLevel === TOOL_ACCESS_LEVELS.LEVEL_2}
                                                        onClick={() => applyTier(TOOL_ACCESS_LEVELS.LEVEL_2)}
                                                        className={`min-h-[44px] sm:min-h-[34px] py-1.5 px-2 rounded font-medium transition flex items-center justify-center gap-1 cursor-pointer ${
                                                            currentLevel === TOOL_ACCESS_LEVELS.LEVEL_2
                                                                ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200 font-bold shadow-xs'
                                                                : 'text-[var(--c3-secondary)] hover:bg-blue-50 dark:hover:bg-blue-900/20'
                                                        }`}
                                                    >
                                                        <Icon className="fas fa-user-check text-[10px]" />
                                                        Level II
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={isSaving}
                                                        aria-pressed={currentLevel === TOOL_ACCESS_LEVELS.LEVEL_3}
                                                        onClick={() => applyTier(TOOL_ACCESS_LEVELS.LEVEL_3)}
                                                        className={`min-h-[44px] sm:min-h-[34px] py-1.5 px-2 rounded font-medium transition flex items-center justify-center gap-1 cursor-pointer ${
                                                            currentLevel === TOOL_ACCESS_LEVELS.LEVEL_3
                                                                ? 'bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-200 font-bold shadow-xs'
                                                                : 'text-[var(--c3-secondary)] hover:bg-green-50 dark:hover:bg-green-900/20'
                                                        }`}
                                                    >
                                                        <Icon className="fas fa-award text-[10px]" />
                                                        Level III
                                                    </button>
                                                </div>

                                                {currentLevel !== TOOL_ACCESS_LEVELS.NONE && (
                                                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-xs">
                                                        <label htmlFor={`tool-license-expiry-${u.id}`} className="text-[11px] font-medium text-[var(--c3-secondary)]">
                                                            Expiry:
                                                        </label>
                                                        <input
                                                            id={`tool-license-expiry-${u.id}`}
                                                            type="date"
                                                            value={draftExpiryDate}
                                                            onChange={(e) => setExpiryDrafts(prev => ({ ...prev, [u.id]: e.target.value }))}
                                                            disabled={isSaving}
                                                            aria-label={`Expiry date for ${displayName}`}
                                                            className="input-field !py-1 !px-2 text-xs w-auto min-w-[130px] max-w-full min-h-[32px]"
                                                        />
                                                        {draftExpiryDate && draftExpiryDate !== savedExpiryDate && (
                                                            <button
                                                                type="button"
                                                                disabled={isSaving}
                                                                onClick={() => handleSetLevel(u.id, currentLevel, `${draftExpiryDate}T23:59:59Z`, false)}
                                                                className="btn btn-primary btn-sm !py-1 !px-2 text-[11px] min-h-[32px]"
                                                            >
                                                                Set expiry
                                                            </button>
                                                        )}
                                                        {(licenseStatus?.expiresAt || draftExpiryDate) && (
                                                            <button
                                                                type="button"
                                                                disabled={isSaving}
                                                                onClick={() => handleSetLevel(u.id, currentLevel, null, false)}
                                                                className="btn btn-secondary btn-sm !py-1 !px-2 text-[11px] min-h-[32px]"
                                                            >
                                                                No expiry
                                                            </button>
                                                        )}
                                                        {showRecertify && (
                                                            <button
                                                                type="button"
                                                                disabled={isSaving}
                                                                onClick={() => handleRecertify(u.id)}
                                                                className="btn btn-outline-primary btn-sm !py-1 !px-2 text-[11px] min-h-[32px] inline-flex items-center gap-1"
                                                            >
                                                                <Icon className="fas fa-sync-alt text-[10px]" />
                                                                Recertify (+1 yr)
                                                            </button>
                                                        )}
                                                    </div>
                                                )}
                                            </>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>

                {/* Footer */}
                <div className="px-4 sm:px-6 py-3 border-t border-[var(--c3-border)] bg-[var(--c3-surface-muted)]/40 flex justify-end shrink-0">
                    <button type="button" onClick={onClose} className="btn btn-secondary btn-sm">
                        Done
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ToolLicensesModal;
