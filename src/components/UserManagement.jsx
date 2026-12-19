import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Icon from './Icon';
import InviteUserModal from './InviteUserModal';
import ConfirmModal from './ConfirmModal';
import { supabase } from '../supabaseClient';
import { useToast } from '../context/useToast';
import {
    fetchUserToolLicenses,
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

const equipmentCollator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
const licenseRank = {
    [TOOL_ACCESS_LEVELS.NONE]: 0,
    [TOOL_ACCESS_LEVELS.LEVEL_1]: 1,
    [TOOL_ACCESS_LEVELS.LEVEL_2]: 2,
    [TOOL_ACCESS_LEVELS.LEVEL_3]: 3,
};

const getUserInitials = (user) => {
    const first = String(user?.first_name || '').trim()[0] || '';
    const last = String(user?.last_name || '').trim()[0] || '';
    if (first || last) return `${first}${last}`.toUpperCase();
    return String(user?.email || 'U').trim()[0]?.toUpperCase() || 'U';
};

const countActiveLicenses = (licenses) => {
    if (!licenses) return 0;
    if (Array.isArray(licenses)) return licenses.length;
    if (typeof licenses === 'object') {
        return Object.values(licenses).filter(l => l && l !== TOOL_ACCESS_LEVELS.NONE).length;
    }
    return 0;
};

const getLicenseCounts = (licenses) => {
    if (!licenses) return { level_1: 0, level_2: 0, level_3: 0, total: 0 };
    if (Array.isArray(licenses)) {
        return { level_1: 0, level_2: 0, level_3: licenses.length, total: licenses.length };
    }
    if (typeof licenses === 'object') {
        const counts = { level_1: 0, level_2: 0, level_3: 0 };
        for (const lvl of Object.values(licenses)) {
            if (counts[lvl] !== undefined) counts[lvl]++;
        }
        return { ...counts, total: counts.level_1 + counts.level_2 + counts.level_3 };
    }
    return { level_1: 0, level_2: 0, level_3: 0, total: 0 };
};

const formatExpiryDate = (expiresAt) => {
    if (!expiresAt) return '';
    const match = String(expiresAt).match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
    const d = new Date(expiresAt);
    return isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};

const getLicenseExpiryCounts = (toolLicenses) => {
    if (!toolLicenses || typeof toolLicenses !== 'object') {
        return { expiredCount: 0, expiringSoonCount: 0 };
    }
    let expiredCount = 0;
    let expiringSoonCount = 0;
    for (const record of Object.values(toolLicenses)) {
        const status = getLicenseStatus(record);
        if (status.isExpired) expiredCount++;
        else if (status.isExpiringSoon) expiringSoonCount++;
    }
    return { expiredCount, expiringSoonCount };
};

const LicensePills = ({ licenses, toolLicenses }) => {
    const counts = getLicenseCounts(licenses);
    const { expiredCount, expiringSoonCount } = getLicenseExpiryCounts(toolLicenses);
    if (counts.total === 0) {
        return <span className="text-xs text-gray-400 dark:text-gray-500 italic">No licenses</span>;
    }
    return (
        <div className="flex flex-wrap items-center gap-1">
            {counts.level_3 > 0 && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 dark:bg-emerald-900/35 text-emerald-800 dark:text-emerald-300 tabular-nums">
                    {counts.level_3} L-III
                </span>
            )}
            {counts.level_2 > 0 && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold bg-teal-100 dark:bg-teal-900/35 text-teal-800 dark:text-teal-300 tabular-nums">
                    {counts.level_2} L-II
                </span>
            )}
            {counts.level_1 > 0 && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold bg-amber-100 dark:bg-amber-900/35 text-amber-800 dark:text-amber-300 tabular-nums">
                    {counts.level_1} L-I
                </span>
            )}
            {expiredCount > 0 && (
                <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-rose-100 dark:bg-rose-900/35 text-rose-700 dark:text-rose-300 tabular-nums"
                    title={`${expiredCount} expired license${expiredCount === 1 ? '' : 's'}`}
                >
                    <Icon className="fas fa-exclamation-circle text-[10px]" />
                    {expiredCount} Expired
                </span>
            )}
            {expiringSoonCount > 0 && (
                <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-amber-100 dark:bg-amber-900/35 text-amber-800 dark:text-amber-300 tabular-nums"
                    title={`${expiringSoonCount} license${expiringSoonCount === 1 ? '' : 's'} expiring within 30 days`}
                >
                    <Icon className="fas fa-clock text-[10px]" />
                    {expiringSoonCount} Expiring
                </span>
            )}
        </div>
    );
};

const getRoleBadgeProps = (user) => {
    if (user?.is_super_admin) {
        return {
            label: 'Super Admin',
            className: 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60',
        };
    }
    if (user?.access_level === 'admin') {
        return {
            label: 'admin',
            className: 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60',
        };
    }
    if (user?.is_inventory_admin) {
        return {
            label: 'Inventory Admin',
            className: 'bg-teal-100 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800/60',
        };
    }
    return {
        label: 'user',
        className: 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60',
    };
};

const UserManagement = ({ tools = [], currentUser, onProfileUpdate }) => {
    const [allUsers, setAllUsers] = useState([]);
    const [selectedUser, setSelectedUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [equipmentSearch, setEquipmentSearch] = useState('');
    const [equipmentSort, setEquipmentSort] = useState('name-asc');
    const [licenseFilter, setLicenseFilter] = useState('all');
    const [approvalFilter, setApprovalFilter] = useState('all');
    const [roleFilter, setRoleFilter] = useState('all');
    const [savingLicense, setSavingLicense] = useState(false);
    const [expiryDrafts, setExpiryDrafts] = useState({});
    const [roleChangeTarget, setRoleChangeTarget] = useState(null);
    const [savingRole, setSavingRole] = useState(false);
    const [newProjectName, setNewProjectName] = useState('');
    const [page, setPage] = useState(0);
    const [hasMore, setHasMore] = useState(false);
    const [inviteModalOpen, setInviteModalOpen] = useState(false);
    const [pendingInvitations, setPendingInvitations] = useState([]);
    const [loadingInvitations, setLoadingInvitations] = useState(true);
    const [busyInvitationId, setBusyInvitationId] = useState(null);
    const requestRef = useRef(0);
    const invitationsRef = useRef(null);
    const { showToast } = useToast();

    const fetchInvitations = useCallback(async () => {
        try {
            setLoadingInvitations(true);
            const { data, error } = await supabase
                .from('user_invitations')
                .select('id, email, first_name, last_name, job_title, projects, status, expires_at, last_sent_at, created_at')
                .eq('status', 'pending')
                .order('created_at', { ascending: false });
            if (error) throw error;
            setPendingInvitations(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error('Error fetching invitations:', error);
        } finally {
            setLoadingInvitations(false);
        }
    }, []);

    useEffect(() => {
        fetchInvitations();
    }, [fetchInvitations]);

    const visibleEquipment = useMemo(() => {
        if (!selectedUser) return [];

        const query = equipmentSearch.trim().toLowerCase();
        return tools
            .filter(tool => !query || [tool.name, tool.id, tool.category].some(
                value => String(value ?? '').toLowerCase().includes(query)
            ))
            .map(tool => ({ tool, currentLevel: getToolAccessLevel(selectedUser, tool.id, tool) }))
            .filter(({ currentLevel }) => {
                if (licenseFilter === 'licensed') return currentLevel !== TOOL_ACCESS_LEVELS.NONE;
                if (licenseFilter === 'unlicensed') return currentLevel === TOOL_ACCESS_LEVELS.NONE;
                return true;
            })
            .sort((a, b) => {
                const byName = equipmentCollator.compare(a.tool.name, b.tool.name);
                const byId = a.tool.id - b.tool.id;
                switch (equipmentSort) {
                    case 'name-desc':
                        return -byName || byId;
                    case 'category':
                        return equipmentCollator.compare(a.tool.category || '', b.tool.category || '') || byName || byId;
                    case 'license':
                        return licenseRank[b.currentLevel] - licenseRank[a.currentLevel] || byName || byId;
                    default:
                        return byName || byId;
                }
            });
    }, [equipmentSearch, equipmentSort, licenseFilter, selectedUser, tools]);

    const currentUserProfile = useMemo(
        () => allUsers.find(u => u.id === currentUser?.id),
        [allUsers, currentUser?.id]
    );

    const canManageTool = useCallback((tool) => {
        if (!currentUser) return true;
        if (currentUser.access_level === 'admin' || currentUser.is_super_admin) return true;
        if (currentUserProfile?.access_level === 'admin' || currentUserProfile?.is_super_admin) return true;
        if (isToolResponsibleUser(tool, currentUser)) return true;
        return currentUser.access_level === undefined && !currentUserProfile;
    }, [currentUser, currentUserProfile]);

    const toggleUserDetails = user => {
        setSelectedUser(selectedUser?.id === user.id ? null : user);
        setEquipmentSearch('');
        setEquipmentSort('name-asc');
        setLicenseFilter('all');
        setExpiryDrafts({});
        setNewProjectName('');
    };

    // Fetch All Users (Directory query selects non-sensitive columns)
    const fetchUsers = useCallback(async () => {
        try {
            setLoading(true);
            const request = ++requestRef.current;
            let query = supabase.from('profiles').select('id, first_name, last_name, email, phone, job_title, access_level, is_approved, is_super_admin, is_inventory_admin, licenses, projects').order('last_name').order('id');
            const term = search.trim().replace(/[^\p{L}\p{N} @._-]/gu, '').slice(0, 100);
            if (term) query = query.or(`first_name.ilike.%${term}%,last_name.ilike.%${term}%,email.ilike.%${term}%,job_title.ilike.%${term}%`);
            if (approvalFilter !== 'all') query = query.eq('is_approved', approvalFilter === 'approved');
            const { data: users, error } = await query.range(page * 100, page * 100 + 100);
            if (error) throw error;
            if (request !== requestRef.current) return;

            let licensesByUser = {};
            try {
                const licenseRows = await fetchUserToolLicenses();
                if (Array.isArray(licenseRows)) {
                    for (const row of licenseRows) {
                        if (!row?.user_id || row.tool_id == null) continue;
                        if (!licensesByUser[row.user_id]) licensesByUser[row.user_id] = {};
                        licensesByUser[row.user_id][String(row.tool_id)] = row;
                    }
                }
            } catch {
                licensesByUser = {};
            }

            if (request !== requestRef.current) return;
            const enrichedUsers = users.slice(0, 100).map(u => ({
                ...u,
                tool_licenses: licensesByUser[u.id] || {},
            }));
            setHasMore(users.length > 100);
            setAllUsers(enrichedUsers);
            setSelectedUser(prev => {
                if (!prev) return prev;
                const updated = enrichedUsers.find(u => u.id === prev.id);
                return updated ? updated : prev;
            });
        } catch (error) {
            console.error('Error fetching users:', error);
            showToast('Failed to fetch users: ' + error.message, 'error');
        } finally {
            setLoading(false);
        }
    }, [showToast, page, search, approvalFilter]);

    useEffect(() => {
        const requests = requestRef;
        const timer = setTimeout(fetchUsers, 250);
        return () => { clearTimeout(timer); requests.current++; };
    }, [fetchUsers]);

    // Update access level for a tool (Level I, Level II, Level III, or None)
    const handleSetAccessLevel = async (userId, toolId, newLevel, customExpiresAt, useDefaultExpiry) => {
        const userToUpdate = allUsers.find(u => u.id === userId);
        if (!userToUpdate) return;

        const toolKey = String(toolId);
        setSavingLicense(true);
        try {
            const data = await setUserToolLicense({
                userId,
                toolId,
                level: newLevel,
                expiresAt: customExpiresAt,
                useDefaultExpiry,
            });
            const finalLicenses = data?.licenses;
            const updatedLicense = data?.license;
            const applyLicenseUpdate = (u) => {
                if (u.id !== userId) return u;
                const nextToolLicenses = { ...(u.tool_licenses || {}) };
                if (newLevel === TOOL_ACCESS_LEVELS.NONE) {
                    delete nextToolLicenses[toolKey];
                } else if (updatedLicense) {
                    nextToolLicenses[toolKey] = updatedLicense;
                } else {
                    nextToolLicenses[toolKey] = {
                        ...(nextToolLicenses[toolKey] || {}),
                        user_id: userId,
                        tool_id: toolId,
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
            };

            setAllUsers(prev => prev.map(applyLicenseUpdate));
            setSelectedUser(prev => prev ? applyLicenseUpdate(prev) : prev);
            setExpiryDrafts(prev => {
                if (!(toolKey in prev)) return prev;
                const next = { ...prev };
                delete next[toolKey];
                return next;
            });
            if (currentUser && currentUser.id === userId && onProfileUpdate) {
                onProfileUpdate({ background: true });
            }

            const levelLabel = ACCESS_LEVEL_LABELS[newLevel] || 'No License';
            showToast(`Access updated to "${levelLabel}"`, 'success');
        } catch (error) {
            console.error('Error updating access level:', error);
            showToast('Failed to update access level: ' + error.message, 'error');
        } finally {
            setSavingLicense(false);
        }
    };

    const handleRecertifyLicense = async (userId, toolId) => {
        const userToUpdate = allUsers.find(u => u.id === userId);
        if (!userToUpdate) return;

        const toolKey = String(toolId);
        setSavingLicense(true);
        try {
            const data = await recertifyUserToolLicense(userId, toolId);
            const updatedLicense = data?.license;
            const applyRecertify = (u) => {
                if (u.id !== userId) return u;
                const nextToolLicenses = { ...(u.tool_licenses || {}) };
                if (updatedLicense) {
                    nextToolLicenses[toolKey] = updatedLicense;
                }
                return {
                    ...u,
                    tool_licenses: nextToolLicenses,
                };
            };

            setAllUsers(prev => prev.map(applyRecertify));
            setSelectedUser(prev => prev ? applyRecertify(prev) : prev);
            setExpiryDrafts(prev => {
                if (!(toolKey in prev)) return prev;
                const next = { ...prev };
                delete next[toolKey];
                return next;
            });
            if (currentUser && currentUser.id === userId && onProfileUpdate) {
                onProfileUpdate({ background: true });
            }

            showToast('License recertified for 1 year.', 'success');
        } catch (error) {
            console.error('Error recertifying license:', error);
            showToast('Failed to recertify license: ' + error.message, 'error');
        } finally {
            setSavingLicense(false);
        }
    };

    const handleApproveUser = async (userId) => {
        try {
            const { data, error } = await supabase
                .from('profiles')
                .update({ is_approved: true })
                .eq('id', userId)
                .select('id, is_approved');

            if (error) throw error;
            if (!data || data.length === 0) {
                throw new Error('User approval could not be applied');
            }

            setAllUsers(prev => prev.map(u => u.id === userId ? { ...u, is_approved: true } : u));
            setSelectedUser(prev => prev?.id === userId ? { ...prev, is_approved: true } : prev);
            showToast('User approved successfully.', 'success');
        } catch (error) {
            console.error('Error approving user:', error);
            showToast('Failed to approve user: ' + error.message, 'error');
        }
    };

    const handleConfirmRoleChange = async () => {
        if (!roleChangeTarget) return;
        const { user: targetUser, type = 'admin', nextLevel, nextInventoryAdmin } = roleChangeTarget;
        const displayName = [targetUser.first_name, targetUser.last_name].filter(Boolean).join(' ') || targetUser.email || 'User';

        setSavingRole(true);
        try {
            if (type === 'inventory_admin') {
                const { data, error } = await supabase.rpc('set_user_inventory_admin', {
                    p_user_id: targetUser.id,
                    p_is_inventory_admin: nextInventoryAdmin,
                });
                if (error) throw error;

                const resolvedInventoryAdmin = data?.is_inventory_admin ?? nextInventoryAdmin;
                setAllUsers(prev => prev.map(u => u.id === targetUser.id ? { ...u, is_inventory_admin: resolvedInventoryAdmin } : u));
                setSelectedUser(prev => prev?.id === targetUser.id ? { ...prev, is_inventory_admin: resolvedInventoryAdmin } : prev);
                if (currentUser && currentUser.id === targetUser.id && onProfileUpdate) {
                    onProfileUpdate({ background: true });
                }

                showToast(
                    resolvedInventoryAdmin
                        ? `${displayName} is now an Inventory Admin.`
                        : `Inventory Admin access removed for ${displayName}.`,
                    'success'
                );
                setRoleChangeTarget(null);
            } else {
                const { data, error } = await supabase.rpc('set_user_access_level', {
                    p_user_id: targetUser.id,
                    p_access_level: nextLevel,
                });
                if (error) throw error;

                const resolvedLevel = data?.access_level ?? nextLevel;
                const resolvedInventoryAdmin = data?.is_inventory_admin ?? false;
                setAllUsers(prev => prev.map(u => u.id === targetUser.id ? { ...u, access_level: resolvedLevel, is_inventory_admin: resolvedInventoryAdmin } : u));
                setSelectedUser(prev => prev?.id === targetUser.id ? { ...prev, access_level: resolvedLevel, is_inventory_admin: resolvedInventoryAdmin } : prev);
                if (currentUser && currentUser.id === targetUser.id && onProfileUpdate) {
                    onProfileUpdate({ background: true });
                }

                showToast(
                    resolvedLevel === 'admin'
                        ? `${displayName} is now an administrator.`
                        : `Administrator access removed for ${displayName}.`,
                    'success'
                );
                setRoleChangeTarget(null);
            }
        } catch (error) {
            console.error('Error updating user role:', error);
            showToast('Failed to update role: ' + error.message, 'error');
        } finally {
            setSavingRole(false);
        }
    };

    const handleProjectAdd = async (userId, projectName) => {
        const userToUpdate = allUsers.find(u => u.id === userId);
        if (!userToUpdate) return;

        const currentProjects = Array.isArray(userToUpdate.projects) ? userToUpdate.projects : [];
        if (currentProjects.includes(projectName)) {
            showToast('Project already assigned.', 'error');
            return;
        }

        try {
            const { data, error } = await supabase
                .rpc('edit_profile_assignment', { p_user_id: userId, p_kind: 'project', p_value: projectName, p_add: true });

            if (error) throw error;
            if (!data || data.length === 0) {
                throw new Error('Failed to add project');
            }

            setAllUsers(prev => prev.map(u => u.id === userId ? { ...u, projects: data.projects } : u));
            if (selectedUser?.id === userId) {
                setSelectedUser(prev => prev ? { ...prev, projects: data.projects } : null);
            }
            if (currentUser && currentUser.id === userId && onProfileUpdate) {
                onProfileUpdate();
            }
            setNewProjectName('');
            showToast('Project added successfully.', 'success');
        } catch (error) {
            console.error('Error adding project:', error);
            showToast('Failed to add project: ' + error.message, 'error');
        }
    };

    const handleProjectRemove = async (userId, projectName) => {
        const userToUpdate = allUsers.find(u => u.id === userId);
        if (!userToUpdate) return;

        try {
            const { data, error } = await supabase
                .rpc('edit_profile_assignment', { p_user_id: userId, p_kind: 'project', p_value: projectName, p_add: false });

            if (error) throw error;
            if (!data || data.length === 0) {
                throw new Error('Failed to remove project');
            }

            setAllUsers(prev => prev.map(u => u.id === userId ? { ...u, projects: data.projects } : u));
            if (selectedUser?.id === userId) {
                setSelectedUser(prev => prev ? { ...prev, projects: data.projects } : null);
            }
            if (currentUser && currentUser.id === userId && onProfileUpdate) {
                onProfileUpdate();
            }
            showToast('Project removed successfully.', 'success');
        } catch (error) {
            console.error('Error removing project:', error);
            showToast('Failed to remove project: ' + error.message, 'error');
        }
    };

    const handleResendInvitation = async (invitationId, email) => {
        setBusyInvitationId(invitationId);
        try {
            const { data, error } = await supabase.functions.invoke('invite-user', {
                body: { action: 'resend', invitationId },
            });
            if (error) throw new Error(error.message || 'Failed to resend invitation');
            if (data?.error) throw new Error(data.error);
            if (data?.invitation) {
                setPendingInvitations(prev => prev.map(inv => inv.id === invitationId ? data.invitation : inv));
            }
            showToast(`Invitation resent to ${email}.`, 'success');
        } catch (error) {
            console.error('Error resending invitation:', error);
            showToast('Failed to resend invitation: ' + error.message, 'error');
        } finally {
            setBusyInvitationId(null);
        }
    };

    const handleRevokeInvitation = async (invitationId, email) => {
        setBusyInvitationId(invitationId);
        try {
            const { error } = await supabase.rpc('revoke_user_invitation', { p_invitation_id: invitationId });
            if (error) throw error;
            setPendingInvitations(prev => prev.filter(inv => inv.id !== invitationId));
            showToast(`Invitation for ${email} revoked.`, 'success');
        } catch (error) {
            console.error('Error revoking invitation:', error);
            showToast('Failed to revoke invitation: ' + error.message, 'error');
        } finally {
            setBusyInvitationId(null);
        }
    };

    const filteredUsers = useMemo(() => {
        if (roleFilter === 'all') return allUsers;
        return allUsers.filter(u => {
            const isAdmin = u.access_level === 'admin' || u.is_super_admin;
            return roleFilter === 'admin' ? isAdmin : !isAdmin;
        });
    }, [allUsers, roleFilter]);

    const directoryStats = useMemo(() => {
        let pendingCount = 0;
        let adminCount = 0;
        for (const u of allUsers) {
            if (!u.is_approved) pendingCount++;
            if (u.access_level === 'admin' || u.is_super_admin) adminCount++;
        }
        return {
            total: allUsers.length,
            pendingCount,
            adminCount
        };
    }, [allUsers]);

    const hasActiveDirectoryFilters = Boolean(search.trim() || approvalFilter !== 'all' || roleFilter !== 'all');

    const clearDirectoryFilters = () => {
        setSearch('');
        setApprovalFilter('all');
        setRoleFilter('all');
    };

    useEffect(() => { setPage(0); }, [search, approvalFilter]);

    return (
        <div className="space-y-5">
            {/* Page Header */}
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0 border border-teal-100 dark:border-teal-800/60">
                        <Icon className="fas fa-users-cog text-lg" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100 tracking-tight">
                            User Management
                        </h1>
                        <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 mt-0.5">
                            Approve researcher accounts, assign Level I–III equipment certifications, and manage administrator roles.
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => setInviteModalOpen(true)}
                    className="btn btn-primary btn-sm flex items-center justify-center gap-2 self-start sm:self-auto shrink-0"
                >
                    <Icon className="fas fa-envelope-open-text" />
                    Invite User
                </button>
            </header>

            {/* Interactive KPI Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <button
                    type="button"
                    onClick={() => { setApprovalFilter('all'); setRoleFilter('all'); }}
                    aria-pressed={approvalFilter === 'all' && roleFilter === 'all'}
                    className={`card p-3.5 text-left transition-all cursor-pointer border-l-4 border-l-teal-600 ${
                        approvalFilter === 'all' && roleFilter === 'all' ? 'ring-2 ring-teal-500/25' : 'hover:shadow-md'
                    }`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">Directory Users</span>
                        <Icon className="fas fa-users-cog text-teal-600 text-xs" />
                    </div>
                    <div className="mt-1.5 text-2xl font-bold text-gray-900 dark:text-gray-100 tabular-nums">
                        {directoryStats.total}{hasMore ? '+' : ''}
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => setApprovalFilter(prev => prev === 'pending' ? 'all' : 'pending')}
                    aria-pressed={approvalFilter === 'pending'}
                    className={`card p-3.5 text-left transition-all cursor-pointer border-l-4 ${
                        directoryStats.pendingCount > 0 ? 'border-l-amber-500' : 'border-l-gray-300 dark:border-l-gray-600'
                    } ${approvalFilter === 'pending' ? 'ring-2 ring-amber-500/40 bg-amber-50/40 dark:bg-amber-900/10' : 'hover:shadow-md'}`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">Pending Approval</span>
                        <Icon className={`fas fa-user-check text-xs ${directoryStats.pendingCount > 0 ? 'text-amber-500' : 'text-gray-400'}`} />
                    </div>
                    <div className="mt-1.5 flex items-baseline gap-2">
                        <span className={`text-2xl font-bold tabular-nums ${directoryStats.pendingCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-gray-900 dark:text-gray-100'}`}>
                            {directoryStats.pendingCount}
                        </span>
                        <span className="text-[11px] text-gray-500 dark:text-gray-400">
                            {approvalFilter === 'pending' ? 'Filtered' : 'Click to filter'}
                        </span>
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => setRoleFilter(prev => prev === 'admin' ? 'all' : 'admin')}
                    aria-pressed={roleFilter === 'admin'}
                    className={`card p-3.5 text-left transition-all cursor-pointer border-l-4 border-l-purple-500 ${
                        roleFilter === 'admin' ? 'ring-2 ring-purple-500/40 bg-purple-50/30 dark:bg-purple-900/10' : 'hover:shadow-md'
                    }`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">Administrators</span>
                        <Icon className="fas fa-shield-alt text-purple-500 text-xs" />
                    </div>
                    <div className="mt-1.5 flex items-baseline gap-2">
                        <span className="text-2xl font-bold text-gray-900 dark:text-gray-100 tabular-nums">
                            {directoryStats.adminCount}
                        </span>
                        <span className="text-[11px] text-gray-500 dark:text-gray-400">
                            {roleFilter === 'admin' ? 'Filtered' : 'Click to filter'}
                        </span>
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => invitationsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                    disabled={pendingInvitations.length === 0}
                    className="card p-3.5 text-left transition-all border-l-4 border-l-indigo-500 hover:shadow-md disabled:opacity-75 disabled:cursor-default cursor-pointer"
                >
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">Pending Invitations</span>
                        <Icon className="fas fa-paper-plane text-indigo-500 text-xs" />
                    </div>
                    <div className="mt-1.5 flex items-baseline gap-2">
                        <span className="text-2xl font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                            {pendingInvitations.length}
                        </span>
                        <span className="text-[11px] text-gray-500 dark:text-gray-400">
                            {pendingInvitations.length > 0 ? 'Jump to list' : 'None active'}
                        </span>
                    </div>
                </button>
            </div>

            {/* Search & Filter Toolbar */}
            <section aria-label="User directory filters" className="card p-4 space-y-3">
                <div className="flex flex-col md:flex-row gap-3">
                    <div className="flex-1 min-w-0">
                        <label htmlFor="user-search-input" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                            Search users
                        </label>
                        <div className="relative">
                            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-gray-400">
                                <Icon className="fas fa-search text-xs" />
                            </span>
                            <input
                                id="user-search-input"
                                type="search"
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                className="input-field pl-9 pr-9 text-base sm:text-sm"
                                placeholder="Search name, job title, or email..."
                            />
                            {search && (
                                <button
                                    type="button"
                                    onClick={() => setSearch('')}
                                    aria-label="Clear user search"
                                    className="absolute inset-y-0 right-1.5 my-auto w-8 h-8 flex items-center justify-center rounded-md text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 cursor-pointer"
                                >
                                    <Icon className="fas fa-times text-xs" />
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:w-auto">
                        <div>
                            <label htmlFor="user-approval-filter" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                                Approval status
                            </label>
                            <select
                                id="user-approval-filter"
                                value={approvalFilter}
                                onChange={e => setApprovalFilter(e.target.value)}
                                className="select-input block w-full text-base sm:text-sm"
                            >
                                <option value="all">All</option>
                                <option value="approved">Approved</option>
                                <option value="pending">Pending</option>
                            </select>
                        </div>
                        <div>
                            <label htmlFor="user-role-filter" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                                Role
                            </label>
                            <select
                                id="user-role-filter"
                                value={roleFilter}
                                onChange={e => setRoleFilter(e.target.value)}
                                className="select-input block w-full text-base sm:text-sm"
                            >
                                <option value="all">All Roles</option>
                                <option value="admin">Administrators</option>
                                <option value="user">Standard Users</option>
                            </select>
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">
                    <span role="status" className="tabular-nums font-medium">
                        Showing {filteredUsers.length} {filteredUsers.length === 1 ? 'user' : 'users'}
                    </span>
                    {hasActiveDirectoryFilters && (
                        <button
                            type="button"
                            onClick={clearDirectoryFilters}
                            className="text-teal-700 dark:text-teal-400 hover:underline font-semibold cursor-pointer min-h-[32px] px-1"
                        >
                            Clear filters
                        </button>
                    )}
                </div>
            </section>

            {/* Master-Detail Split Workspace on Desktop (lg+), Stacked + Bottom Sheet on Mobile */}
            <div className={selectedUser ? 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start' : 'space-y-4'}>
                {/* Left Pane: User Directory */}
                <div className={selectedUser ? 'lg:col-span-7 min-w-0 space-y-4' : 'space-y-4'}>
                    <div className="card overflow-hidden">
                        {/* Mobile User Cards (< lg) */}
                        <div className="lg:hidden divide-y dark:divide-white/10">
                            {filteredUsers.map(u => {
                                const isSelected = selectedUser?.id === u.id;
                                const roleBadge = getRoleBadgeProps(u);
                                return (
                                    <div
                                        key={u.id}
                                        className={`p-4 space-y-3 text-sm text-gray-700 dark:text-gray-200 transition-colors ${isSelected ? 'bg-teal-50/70 dark:bg-teal-900/20 border-l-4 border-l-teal-700 dark:border-l-teal-400' : ''}`}
                                    >
                                        <div className="flex items-start gap-3">
                                            <div
                                                aria-hidden="true"
                                                className="w-10 h-10 rounded-full bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300 flex items-center justify-center font-bold text-xs shrink-0"
                                            >
                                                {getUserInitials(u)}
                                            </div>
                                            <div className="min-w-0 flex-1 space-y-1">
                                                <div className="font-bold text-gray-900 dark:text-gray-100 break-words">
                                                    {u.first_name} {u.last_name}
                                                </div>
                                                {u.email && (
                                                    <div className="text-xs text-gray-500 dark:text-gray-400 break-all">{u.email}</div>
                                                )}
                                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                                    {u.job_title && (
                                                        <span className="text-xs text-gray-600 dark:text-gray-300 mr-1">{u.job_title}</span>
                                                    )}
                                                    <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${roleBadge.className}`}>
                                                        {roleBadge.label}
                                                    </span>
                                                    {u.is_approved ? (
                                                        <span className="px-2 py-0.5 rounded text-xs font-bold uppercase bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300">
                                                            Active
                                                        </span>
                                                    ) : (
                                                        <span className="px-2 py-0.5 rounded text-xs font-bold uppercase bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300">
                                                            Pending
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between gap-2 bg-gray-50/80 dark:bg-[#0B1120]/40 px-3 py-2 rounded-lg border border-gray-100 dark:border-white/10">
                                            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Equipment:</span>
                                            <LicensePills licenses={u.licenses} toolLicenses={u.tool_licenses} />
                                        </div>

                                        <div className="flex gap-2">
                                            {!u.is_approved && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleApproveUser(u.id)}
                                                    className="btn btn-primary btn-sm flex-1 min-h-[44px] inline-flex items-center justify-center"
                                                >
                                                    Approve
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => toggleUserDetails(u)}
                                                className="btn btn-secondary btn-sm flex-1 min-h-[44px] inline-flex items-center justify-center"
                                            >
                                                {isSelected ? 'Close' : 'Manage Access'}
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Desktop Users Table (lg+) */}
                        <div className="hidden lg:block overflow-x-auto" tabIndex={0} role="region" aria-label="User directory table">
                            <table className="w-full text-left border-separate border-spacing-0 text-sm">
                                <caption className="sr-only">Laboratory user directory</caption>
                                <thead className="bg-gray-50 dark:bg-[#0B1120] sticky top-0 z-10 transition-colors">
                                    <tr>
                                        <th scope="col" className="p-3.5 border-b dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-gray-300">
                                            Name
                                        </th>
                                        {!selectedUser && (
                                            <th scope="col" className="p-3.5 border-b dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-gray-300">
                                                Job Title
                                            </th>
                                        )}
                                        <th scope="col" className="p-3.5 border-b dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-gray-300">
                                            Role
                                        </th>
                                        <th scope="col" className="p-3.5 border-b dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-gray-300">
                                            Status
                                        </th>
                                        <th scope="col" className="p-3.5 border-b dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-gray-300">
                                            Equipment Access Levels
                                        </th>
                                        <th scope="col" className="p-3.5 border-b dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-gray-300 text-right">
                                            Action
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredUsers.map(u => {
                                        const isSelected = selectedUser?.id === u.id;
                                        const roleBadge = getRoleBadgeProps(u);
                                        return (
                                            <tr
                                                key={u.id}
                                                className={`transition-colors ${
                                                    isSelected
                                                        ? 'bg-teal-50/80 dark:bg-teal-900/25'
                                                        : 'hover:bg-gray-50 dark:hover:bg-[#161F33]/50'
                                                }`}
                                            >
                                                <td className="p-3.5 border-b border-gray-100 dark:border-white/10">
                                                    <div className="flex items-center gap-2.5 min-w-0">
                                                        <span
                                                            aria-hidden="true"
                                                            className="w-8 h-8 rounded-full bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300 flex items-center justify-center font-bold text-xs shrink-0"
                                                        >
                                                            {getUserInitials(u)}
                                                        </span>
                                                        <div className="min-w-0">
                                                            <div className="font-bold text-gray-800 dark:text-gray-200 truncate">
                                                                {u.first_name} {u.last_name}
                                                            </div>
                                                            {u.email && (
                                                                <div className="text-xs text-gray-500 dark:text-gray-400 truncate max-w-[220px]">
                                                                    {u.email}
                                                                </div>
                                                            )}
                                                            {selectedUser && u.job_title && (
                                                                <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                                                                    {u.job_title}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </td>
                                                {!selectedUser && (
                                                    <td className="p-3.5 border-b border-gray-100 dark:border-white/10 text-gray-600 dark:text-gray-400 text-xs">
                                                        {u.job_title || <span className="text-gray-400 italic">—</span>}
                                                    </td>
                                                )}
                                                <td className="p-3.5 border-b border-gray-100 dark:border-white/10 whitespace-nowrap">
                                                    <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${roleBadge.className}`}>
                                                        {roleBadge.label}
                                                    </span>
                                                </td>
                                                <td className="p-3.5 border-b border-gray-100 dark:border-white/10 whitespace-nowrap">
                                                    {u.is_approved ? (
                                                        <span className="px-2 py-0.5 rounded text-xs font-bold uppercase bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300">
                                                            Active
                                                        </span>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleApproveUser(u.id)}
                                                            className="px-2.5 py-1 rounded text-xs font-bold uppercase bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300 hover:bg-yellow-200 dark:hover:bg-yellow-900/50 transition-colors cursor-pointer"
                                                        >
                                                            Approve
                                                        </button>
                                                    )}
                                                </td>
                                                <td className="p-3.5 border-b border-gray-100 dark:border-white/10">
                                                    <LicensePills licenses={u.licenses} toolLicenses={u.tool_licenses} />
                                                </td>
                                                <td className="p-3.5 border-b border-gray-100 dark:border-white/10 text-right whitespace-nowrap">
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleUserDetails(u)}
                                                        aria-pressed={isSelected}
                                                        className={`btn btn-sm ${isSelected ? 'btn-primary' : 'btn-outline-primary'}`}
                                                    >
                                                        {isSelected ? 'Close' : 'Manage Access'}
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {filteredUsers.length === 0 && (
                            <div className="p-8 text-center text-gray-500 dark:text-gray-400">
                                {loading ? 'Loading users...' : (allUsers.length || hasActiveDirectoryFilters) ? 'No users match these filters.' : 'No users found.'}
                            </div>
                        )}
                    </div>

                    {/* Pagination Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-gray-700 dark:text-gray-300">
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm min-h-[44px] sm:min-h-[34px]"
                            disabled={!page || loading}
                            onClick={() => setPage(p => p - 1)}
                        >
                            Previous users
                        </button>
                        <span className="tabular-nums font-medium">Page {page + 1}</span>
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm min-h-[44px] sm:min-h-[34px]"
                            disabled={!hasMore || loading}
                            onClick={() => setPage(p => p + 1)}
                        >
                            Next users
                        </button>
                    </div>
                </div>

                {/* Right Pane (lg+ Sticky Docked Inspector) / Mobile Bottom Sheet (< lg) */}
                {selectedUser && (
                    <div
                        className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4 modal-backdrop lg:static lg:inset-auto lg:z-auto lg:bg-transparent lg:block lg:p-0 lg:col-span-5 lg:sticky lg:top-4"
                        onClick={(e) => { if (e.target === e.currentTarget) setSelectedUser(null); }}
                    >
                        <div className="card w-full max-w-3xl lg:max-w-none max-h-[90dvh] lg:max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden rounded-t-2xl sm:rounded-xl lg:rounded-xl pb-[env(safe-area-inset-bottom)] lg:pb-0 animate-fade-in border-t-4 border-t-teal-700 dark:border-t-teal-500">
                            {/* Mobile Sheet Handle */}
                            <div className="lg:hidden flex justify-center pt-2 pb-1 shrink-0" aria-hidden="true">
                                <span className="w-10 h-1 rounded-full bg-gray-300 dark:bg-gray-600" />
                            </div>

                            {/* Sticky Inspector Header */}
                            <div className="px-4 sm:px-5 py-3.5 bg-white dark:bg-[#111827] border-b dark:border-white/10 flex items-start justify-between gap-3 shrink-0">
                                <div className="flex items-start gap-3 min-w-0 flex-1">
                                    <div
                                        aria-hidden="true"
                                        className="w-10 h-10 rounded-full bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300 flex items-center justify-center font-bold text-sm shrink-0"
                                    >
                                        {getUserInitials(selectedUser)}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <h2 className="font-bold text-base sm:text-lg text-gray-900 dark:text-gray-100 break-words leading-snug">
                                            Manage Access: {selectedUser.first_name} {selectedUser.last_name}
                                        </h2>
                                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 break-words">
                                            {selectedUser.job_title && <>{selectedUser.job_title} &bull; </>}
                                            <span className="break-all">{selectedUser.email || 'No email registered'}</span> &bull; Role: {selectedUser.is_super_admin ? 'Super Admin' : selectedUser.access_level}
                                        </p>
                                        {!selectedUser.is_approved && (
                                            <button
                                                type="button"
                                                onClick={() => handleApproveUser(selectedUser.id)}
                                                className="mt-2 btn btn-primary btn-sm min-h-[36px] text-xs inline-flex items-center gap-1.5"
                                            >
                                                <Icon className="fas fa-user-check text-xs" />
                                                Approve Account
                                            </button>
                                        )}
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setSelectedUser(null)}
                                    aria-label="Close user details"
                                    className="btn-icon shrink-0"
                                >
                                    <Icon className="fas fa-times" />
                                </button>
                            </div>

                            {/* Scrollable Inspector Body */}
                            <div className="flex-1 overflow-y-auto modal-scroll custom-scroll p-4 sm:p-5 space-y-6">
                                {/* Equipment Access Levels Section */}
                                <section aria-labelledby="inspector-licenses-heading" className="space-y-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <h3 id="inspector-licenses-heading" className="font-semibold text-sm text-gray-800 dark:text-gray-200">
                                            Equipment Access Levels
                                        </h3>
                                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300 tabular-nums">
                                            {countActiveLicenses(selectedUser.licenses)} active
                                        </span>
                                    </div>

                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                        Set operator authorization tier: <strong>Level I</strong> (Training in progress), <strong>Level II</strong> (Supervised / Booking requires confirmation), or <strong>Level III</strong> (Independent operator).
                                    </p>

                                    <div className="flex flex-col sm:flex-row gap-2.5">
                                        <div className="min-w-0 flex-1">
                                            <label htmlFor="equipment-license-search" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                                                Search equipment
                                            </label>
                                            <input
                                                id="equipment-license-search"
                                                type="search"
                                                value={equipmentSearch}
                                                onChange={e => setEquipmentSearch(e.target.value)}
                                                className="input-field text-base sm:text-sm"
                                                placeholder="Name, ID, or category"
                                            />
                                        </div>
                                        <div>
                                            <label htmlFor="equipment-license-sort" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                                                Sort equipment
                                            </label>
                                            <select
                                                id="equipment-license-sort"
                                                value={equipmentSort}
                                                onChange={e => setEquipmentSort(e.target.value)}
                                                className="select-input block w-full text-base sm:text-sm"
                                            >
                                                <option value="name-asc">Name A–Z</option>
                                                <option value="name-desc">Name Z–A</option>
                                                <option value="category">Category, then name</option>
                                                <option value="license">License level (highest first)</option>
                                            </select>
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="inline-flex rounded-lg border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-[#0B1120] p-0.5 gap-0.5">
                                            {[
                                                { id: 'all', label: 'All' },
                                                { id: 'licensed', label: 'Licensed' },
                                                { id: 'unlicensed', label: 'Unlicensed' }
                                            ].map(opt => (
                                                <button
                                                    key={opt.id}
                                                    type="button"
                                                    aria-pressed={licenseFilter === opt.id}
                                                    onClick={() => setLicenseFilter(opt.id)}
                                                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer min-h-[32px] ${
                                                        licenseFilter === opt.id
                                                            ? 'bg-white dark:bg-[#111827] text-teal-700 dark:text-teal-400 shadow-xs font-semibold'
                                                            : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                                                    }`}
                                                >
                                                    {opt.label}
                                                </button>
                                            ))}
                                        </div>
                                        <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                                            <span role="status" className="tabular-nums">
                                                Showing {visibleEquipment.length} of {tools.length} equipment
                                            </span>
                                            {equipmentSearch && (
                                                <button
                                                    type="button"
                                                    className="text-teal-700 dark:text-teal-400 hover:underline font-semibold cursor-pointer"
                                                    onClick={() => setEquipmentSearch('')}
                                                >
                                                    Clear equipment search
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {visibleEquipment.length === 0 ? (
                                        <p className="py-4 text-sm text-center text-gray-500 dark:text-gray-400 border border-dashed dark:border-white/10 rounded-lg">
                                            {tools.length ? 'No equipment matches your search.' : 'No equipment available.'}
                                        </p>
                                    ) : (
                                        <ul aria-label="Equipment licenses" className="space-y-2.5 lg:max-h-96 lg:overflow-y-auto lg:pr-1 custom-scroll">
                                            {visibleEquipment.map(({ tool, currentLevel }) => {
                                                const toolKey = String(tool.id);
                                                const licenseRecord = selectedUser.tool_licenses?.[toolKey] || (currentLevel !== TOOL_ACCESS_LEVELS.NONE ? { level: currentLevel } : null);
                                                const licenseStatus = currentLevel !== TOOL_ACCESS_LEVELS.NONE ? getLicenseStatus(licenseRecord) : null;
                                                const savedExpiryDate = formatExpiryDate(licenseStatus?.expiresAt);
                                                const draftExpiryDate = expiryDrafts[toolKey] !== undefined ? expiryDrafts[toolKey] : savedExpiryDate;
                                                const canManage = canManageTool(tool);
                                                const isTargetResponsible = isToolResponsibleUser(tool, selectedUser);
                                                const showRecertify = canManage && !isTargetResponsible && currentLevel !== TOOL_ACCESS_LEVELS.NONE && (
                                                    Boolean(licenseStatus?.expiresAt) ||
                                                    currentLevel === TOOL_ACCESS_LEVELS.LEVEL_2 ||
                                                    currentLevel === TOOL_ACCESS_LEVELS.LEVEL_3
                                                );
                                                const applyTier = (nextLevel) => {
                                                    const draft = expiryDrafts[toolKey];
                                                    if (nextLevel === TOOL_ACCESS_LEVELS.NONE || draft === undefined) {
                                                        handleSetAccessLevel(selectedUser.id, tool.id, nextLevel);
                                                    } else if (draft) {
                                                        handleSetAccessLevel(selectedUser.id, tool.id, nextLevel, `${draft}T23:59:59Z`, false);
                                                    } else {
                                                        handleSetAccessLevel(selectedUser.id, tool.id, nextLevel, null, false);
                                                    }
                                                };

                                                return (
                                                    <li
                                                        key={tool.id}
                                                        className="p-3 rounded-lg border border-gray-200 dark:border-white/10 bg-gray-50/60 dark:bg-[#0B1120]/30 space-y-2"
                                                    >
                                                        <div className="flex flex-wrap justify-between items-start gap-2">
                                                            <div className="min-w-0">
                                                                <span className="font-semibold text-sm text-gray-800 dark:text-gray-200">
                                                                    {tool.name}
                                                                </span>
                                                                <span className="text-xs text-gray-500 dark:text-gray-400 ml-2">
                                                                    ({tool.category})
                                                                </span>
                                                            </div>
                                                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                                                {isTargetResponsible && (
                                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/60">
                                                                        <Icon className="fas fa-user-shield text-[10px]" />
                                                                        Tool Responsible · Auto Level III
                                                                    </span>
                                                                )}
                                                                {!isTargetResponsible && licenseStatus && (
                                                                    licenseStatus.isExpired ? (
                                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60">
                                                                            <Icon className="fas fa-exclamation-circle text-[10px]" />
                                                                            Expired{licenseStatus.level === TOOL_ACCESS_LEVELS.LEVEL_3 ? ' → Level II' : ''}
                                                                        </span>
                                                                    ) : licenseStatus.isExpiringSoon ? (
                                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 tabular-nums">
                                                                            <Icon className="fas fa-clock text-[10px]" />
                                                                            Expiring in {licenseStatus.daysRemaining}d
                                                                        </span>
                                                                    ) : licenseStatus.expiresAt ? (
                                                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-100 dark:bg-[#111827] text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-white/10 tabular-nums">
                                                                            Exp {savedExpiryDate}
                                                                        </span>
                                                                    ) : (
                                                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-100 dark:bg-[#111827] text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-white/10">
                                                                            No expiry
                                                                        </span>
                                                                    )
                                                                )}
                                                                {!tool.license_req && (
                                                                    <span className="shrink-0 text-[11px] font-semibold text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-900/20 px-2 py-0.5 rounded">
                                                                        Open Access
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>

                                                        {/* 4-Option Segmented Control */}
                                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-white dark:bg-[#0B1120] p-1.5 rounded-lg border dark:border-white/10 text-xs">
                                                            <button
                                                                type="button"
                                                                disabled={savingLicense || !canManage || isTargetResponsible}
                                                                aria-pressed={currentLevel === TOOL_ACCESS_LEVELS.NONE}
                                                                onClick={() => applyTier(TOOL_ACCESS_LEVELS.NONE)}
                                                                className={`min-h-[44px] sm:min-h-[36px] py-2 sm:py-1.5 px-2 rounded font-medium transition flex items-center justify-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${currentLevel === TOOL_ACCESS_LEVELS.NONE ? 'bg-gray-200 dark:bg-gray-700 text-gray-900 dark:text-gray-100 font-bold shadow-xs' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-[#161F33]'}`}
                                                                title={isTargetResponsible ? 'Tool responsible automatically holds Level III access' : 'No access granted'}
                                                            >
                                                                None
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={savingLicense || !canManage || isTargetResponsible}
                                                                aria-pressed={currentLevel === TOOL_ACCESS_LEVELS.LEVEL_1}
                                                                onClick={() => applyTier(TOOL_ACCESS_LEVELS.LEVEL_1)}
                                                                className={`min-h-[44px] sm:min-h-[36px] py-2 sm:py-1.5 px-2 rounded font-medium transition flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${currentLevel === TOOL_ACCESS_LEVELS.LEVEL_1 ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 font-bold shadow-xs' : 'text-gray-600 dark:text-gray-400 hover:bg-amber-50 dark:hover:bg-amber-900/20'}`}
                                                                title={isTargetResponsible ? 'Tool responsible automatically holds Level III access' : 'Level I: Undergoing training (No booking permitted)'}
                                                            >
                                                                <Icon className="fas fa-user-graduate text-[10px]" />
                                                                Level I
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={savingLicense || !canManage || isTargetResponsible}
                                                                aria-pressed={currentLevel === TOOL_ACCESS_LEVELS.LEVEL_2}
                                                                onClick={() => applyTier(TOOL_ACCESS_LEVELS.LEVEL_2)}
                                                                className={`min-h-[44px] sm:min-h-[36px] py-2 sm:py-1.5 px-2 rounded font-medium transition flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${currentLevel === TOOL_ACCESS_LEVELS.LEVEL_2 ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200 font-bold shadow-xs' : 'text-gray-600 dark:text-gray-400 hover:bg-blue-50 dark:hover:bg-blue-900/20'}`}
                                                                title={isTargetResponsible ? 'Tool responsible automatically holds Level III access' : 'Level II: Supervised (Booking holds slot tentatively, requires Tool Responsible confirmation)'}
                                                            >
                                                                <Icon className="fas fa-user-check text-[10px]" />
                                                                Level II
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={savingLicense || !canManage || isTargetResponsible}
                                                                aria-pressed={currentLevel === TOOL_ACCESS_LEVELS.LEVEL_3}
                                                                onClick={() => applyTier(TOOL_ACCESS_LEVELS.LEVEL_3)}
                                                                className={`min-h-[44px] sm:min-h-[36px] py-2 sm:py-1.5 px-2 rounded font-medium transition flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${currentLevel === TOOL_ACCESS_LEVELS.LEVEL_3 ? 'bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-200 font-bold shadow-xs' : 'text-gray-600 dark:text-gray-400 hover:bg-green-50 dark:hover:bg-green-900/20'}`}
                                                                title={isTargetResponsible ? 'Tool responsible automatically holds permanent Level III access' : 'Level III: Independent operator (Direct booking permitted)'}
                                                            >
                                                                <Icon className="fas fa-award text-[10px]" />
                                                                Level III
                                                            </button>
                                                        </div>

                                                        {/* Expiry & Recertification Controls */}
                                                        {!isTargetResponsible && currentLevel !== TOOL_ACCESS_LEVELS.NONE && canManage && (
                                                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-xs">
                                                                <label
                                                                    htmlFor={`license-expiry-${tool.id}`}
                                                                    className="text-[11px] font-medium text-gray-600 dark:text-gray-400"
                                                                >
                                                                    Expiry:
                                                                </label>
                                                                <input
                                                                    id={`license-expiry-${tool.id}`}
                                                                    type="date"
                                                                    value={draftExpiryDate}
                                                                    onChange={(e) => setExpiryDrafts(prev => ({ ...prev, [toolKey]: e.target.value }))}
                                                                    disabled={savingLicense}
                                                                    aria-label={`Expiry date for ${tool.name}`}
                                                                    className="input-field !py-1 !px-2 text-xs w-auto min-w-[130px] max-w-full min-h-[32px]"
                                                                />
                                                                {draftExpiryDate && draftExpiryDate !== savedExpiryDate && (
                                                                    <button
                                                                        type="button"
                                                                        disabled={savingLicense}
                                                                        onClick={() => handleSetAccessLevel(selectedUser.id, tool.id, currentLevel, `${draftExpiryDate}T23:59:59Z`, false)}
                                                                        className="btn btn-primary btn-sm !py-1 !px-2 text-[11px] min-h-[32px]"
                                                                    >
                                                                        Set expiry
                                                                    </button>
                                                                )}
                                                                {(licenseStatus?.expiresAt || draftExpiryDate) && (
                                                                    <button
                                                                        type="button"
                                                                        disabled={savingLicense}
                                                                        onClick={() => handleSetAccessLevel(selectedUser.id, tool.id, currentLevel, null, false)}
                                                                        className="btn btn-secondary btn-sm !py-1 !px-2 text-[11px] min-h-[32px]"
                                                                        title="Clear expiry date"
                                                                    >
                                                                        No expiry
                                                                    </button>
                                                                )}
                                                                {showRecertify && (
                                                                    <button
                                                                        type="button"
                                                                        disabled={savingLicense}
                                                                        onClick={() => handleRecertifyLicense(selectedUser.id, tool.id)}
                                                                        className="btn btn-outline-primary btn-sm !py-1 !px-2 text-[11px] min-h-[32px] inline-flex items-center gap-1"
                                                                        title="Extend recertification expiry by 1 year"
                                                                    >
                                                                        <Icon className="fas fa-sync-alt text-[10px]" />
                                                                        Recertify (+1 yr)
                                                                    </button>
                                                                )}
                                                            </div>
                                                        )}

                                                        {/* Helper Description for current level */}
                                                        {currentLevel !== TOOL_ACCESS_LEVELS.NONE && (
                                                            <div className="text-[11px] px-1">
                                                                {currentLevel === TOOL_ACCESS_LEVELS.LEVEL_1 && (
                                                                    <span className="text-amber-700 dark:text-amber-300 flex items-center gap-1">
                                                                        <Icon className="fas fa-info-circle text-[10px] shrink-0" />
                                                                        Level I: User is registered for training. Equipment booking is restricted.
                                                                    </span>
                                                                )}
                                                                {currentLevel === TOOL_ACCESS_LEVELS.LEVEL_2 && (
                                                                    <span className="text-teal-700 dark:text-teal-300 flex items-center gap-1">
                                                                        <Icon className="fas fa-info-circle text-[10px] shrink-0" />
                                                                        Level II: User can book; reservations are held tentatively until confirmed by a Tool Responsible.
                                                                    </span>
                                                                )}
                                                                {currentLevel === TOOL_ACCESS_LEVELS.LEVEL_3 && (
                                                                    <span className="text-green-700 dark:text-green-300 flex items-center gap-1">
                                                                        <Icon className="fas fa-check-circle text-[10px] shrink-0" />
                                                                        Level III: Fully certified for independent reservations.
                                                                    </span>
                                                                )}
                                                            </div>
                                                        )}
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    )}
                                </section>

                                {/* Account Role Section */}
                                <section aria-labelledby="inspector-role-heading" className="p-4 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50/70 dark:bg-[#0B1120]/30 space-y-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <h3 id="inspector-role-heading" className="font-semibold text-sm text-gray-800 dark:text-gray-200">
                                            Account Role
                                        </h3>
                                        {(() => {
                                            const roleBadge = getRoleBadgeProps(selectedUser);
                                            return (
                                                <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${roleBadge.className}`}>
                                                    {roleBadge.label}
                                                </span>
                                            );
                                        })()}
                                    </div>
                                    {selectedUser.is_super_admin ? (
                                        <p className="text-xs text-purple-700 dark:text-purple-300">
                                            Permanent Super Admin account. Administrator privileges cannot be revoked.
                                        </p>
                                    ) : currentUser?.id === selectedUser.id ? (
                                        <p className="text-xs text-gray-500 dark:text-gray-400">
                                            You cannot change your own administrator role.
                                        </p>
                                    ) : !selectedUser.is_approved ? (
                                        <p className="text-xs text-amber-700 dark:text-amber-300">
                                            Approve this account before granting administrator access.
                                        </p>
                                    ) : selectedUser.access_level === 'admin' ? (
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                                Administrators can manage users, equipment, bookings, and inventory.
                                            </p>
                                            <button
                                                type="button"
                                                disabled={savingRole}
                                                onClick={() => setRoleChangeTarget({ type: 'admin', user: selectedUser, nextLevel: 'user' })}
                                                className="btn btn-outline-danger btn-sm shrink-0"
                                            >
                                                Remove Admin
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="space-y-3">
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                                    Grant full administrative privileges to manage users, equipment, bookings, and inventory.
                                                </p>
                                                <button
                                                    type="button"
                                                    disabled={savingRole}
                                                    onClick={() => setRoleChangeTarget({ type: 'admin', user: selectedUser, nextLevel: 'admin' })}
                                                    className="btn btn-primary btn-sm shrink-0"
                                                >
                                                    Make Admin
                                                </button>
                                            </div>
                                            <div className="pt-3 border-t border-gray-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                                    {selectedUser.is_inventory_admin
                                                        ? 'Inventory Admins can manage inventory catalog items and lots.'
                                                        : 'Grant administrative privileges for inventory catalog items and lots only.'}
                                                </p>
                                                {selectedUser.is_inventory_admin ? (
                                                    <button
                                                        type="button"
                                                        disabled={savingRole}
                                                        onClick={() => setRoleChangeTarget({ type: 'inventory_admin', user: selectedUser, nextInventoryAdmin: false })}
                                                        className="btn btn-outline-danger btn-sm shrink-0"
                                                    >
                                                        Remove Inventory Admin
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        disabled={savingRole}
                                                        onClick={() => setRoleChangeTarget({ type: 'inventory_admin', user: selectedUser, nextInventoryAdmin: true })}
                                                        className="btn btn-secondary btn-sm shrink-0"
                                                    >
                                                        Make Inventory Admin
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </section>

                                {/* Projects Section */}
                                <section aria-labelledby="inspector-projects-heading" className="space-y-2.5">
                                    <h3 id="inspector-projects-heading" className="font-semibold text-sm text-gray-800 dark:text-gray-200">
                                        Assigned Projects
                                    </h3>
                                    <div className="flex gap-2">
                                        <input
                                            aria-label="New project name"
                                            type="text"
                                            placeholder="New Project Name"
                                            value={newProjectName}
                                            onChange={(e) => setNewProjectName(e.target.value)}
                                            className="input-field flex-1 min-w-0 text-base sm:text-sm"
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    const val = newProjectName.trim();
                                                    if (val) handleProjectAdd(selectedUser.id, val);
                                                }
                                            }}
                                        />
                                        <button
                                            type="button"
                                            className="btn btn-primary btn-sm shrink-0 min-h-[44px] sm:min-h-[38px]"
                                            onClick={() => {
                                                const val = newProjectName.trim();
                                                if (val) handleProjectAdd(selectedUser.id, val);
                                            }}
                                        >
                                            Add
                                        </button>
                                    </div>
                                    <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto pt-1">
                                        {selectedUser.projects?.map((proj, idx) => (
                                            <span key={idx} className="bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 px-2.5 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1.5 break-all">
                                                <span>{proj}</span>
                                                <button
                                                    type="button"
                                                    aria-label={`Remove project ${proj}`}
                                                    className="inline-flex items-center justify-center w-6 h-6 -mr-1 rounded-full hover:bg-red-100 dark:hover:bg-red-900/30 hover:text-red-600 cursor-pointer"
                                                    onClick={() => handleProjectRemove(selectedUser.id, proj)}
                                                >
                                                    <Icon className="fas fa-times text-[11px]" />
                                                </button>
                                            </span>
                                        ))}
                                        {(!selectedUser.projects || selectedUser.projects.length === 0) && (
                                            <span className="text-gray-400 text-xs italic">No projects assigned</span>
                                        )}
                                    </div>
                                </section>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Pending Invitations Section */}
            {(loadingInvitations || pendingInvitations.length > 0) && (
                <section ref={invitationsRef} aria-label="Pending Invitations" className="card overflow-hidden">
                    <div className="px-4 py-3 border-b dark:border-white/10 bg-gray-50 dark:bg-[#0B1120] flex items-center justify-between">
                        <h2 className="font-semibold text-sm text-gray-700 dark:text-gray-200 flex items-center gap-2">
                            <Icon className="fas fa-paper-plane text-teal-700 dark:text-teal-400" />
                            Pending Invitations ({pendingInvitations.length})
                        </h2>
                    </div>
                    {loadingInvitations ? (
                        <div className="p-4 text-sm text-gray-500 dark:text-gray-400">Loading invitations...</div>
                    ) : (
                        <div className="divide-y dark:divide-white/10">
                            {pendingInvitations.map(inv => {
                                const isExpired = inv.expires_at && new Date(inv.expires_at).getTime() <= Date.now();
                                const isBusy = busyInvitationId === inv.id;
                                const displayName = [inv.first_name, inv.last_name].filter(Boolean).join(' ');
                                return (
                                    <div key={inv.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                                        <div className="flex items-start gap-3 min-w-0">
                                            <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                                                <Icon className="fas fa-envelope text-sm" />
                                            </div>
                                            <div className="space-y-1 min-w-0">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="font-semibold text-gray-800 dark:text-gray-200 break-all">{inv.email}</span>
                                                    {isExpired ? (
                                                        <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300">
                                                            Expired
                                                        </span>
                                                    ) : (
                                                        <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase bg-teal-100 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300">
                                                            Pending
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-xs text-gray-500 dark:text-gray-400 flex flex-wrap gap-x-3 gap-y-1">
                                                    {displayName && <span>Name: {displayName}</span>}
                                                    {inv.job_title && <span>Title: {inv.job_title}</span>}
                                                    {inv.last_sent_at && <span>Sent: {new Date(inv.last_sent_at).toLocaleDateString()}</span>}
                                                    {inv.expires_at && <span>Expires: {new Date(inv.expires_at).toLocaleDateString()}</span>}
                                                </div>
                                                {Array.isArray(inv.projects) && inv.projects.length > 0 && (
                                                    <div className="flex flex-wrap gap-1.5 pt-1">
                                                        {inv.projects.map((proj, idx) => (
                                                            <span key={idx} className="bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-0.5 rounded text-xs">
                                                                {proj}
                                                            </span>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => handleResendInvitation(inv.id, inv.email)}
                                                className="btn btn-secondary btn-sm flex-1 sm:flex-none min-h-[44px] sm:min-h-[34px]"
                                            >
                                                {isBusy ? 'Working...' : 'Resend'}
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => handleRevokeInvitation(inv.id, inv.email)}
                                                className="btn btn-outline-danger btn-sm flex-1 sm:flex-none min-h-[44px] sm:min-h-[34px]"
                                            >
                                                Revoke
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>
            )}

            <InviteUserModal
                isOpen={inviteModalOpen}
                onClose={() => setInviteModalOpen(false)}
                onInvited={(newInvite) => setPendingInvitations(prev => [newInvite, ...prev.filter(i => i.id !== newInvite.id)])}
            />

            <ConfirmModal
                isOpen={Boolean(roleChangeTarget)}
                title={
                    roleChangeTarget?.type === 'inventory_admin'
                        ? roleChangeTarget.nextInventoryAdmin
                            ? 'Grant Inventory Admin Access?'
                            : 'Remove Inventory Admin Access?'
                        : roleChangeTarget?.nextLevel === 'admin'
                            ? 'Grant Administrator Access?'
                            : 'Remove Administrator Access?'
                }
                message={
                    roleChangeTarget
                        ? (() => {
                            const targetName = [roleChangeTarget.user.first_name, roleChangeTarget.user.last_name].filter(Boolean).join(' ') || roleChangeTarget.user.email || 'this user';
                            if (roleChangeTarget.type === 'inventory_admin') {
                                return roleChangeTarget.nextInventoryAdmin
                                    ? `Make ${targetName} an Inventory Admin? They will be able to manage all inventory catalog entries and lots, without full administrator access.`
                                    : `Remove Inventory Admin privileges from ${targetName}? They will retain standard user access.`;
                            }
                            return roleChangeTarget.nextLevel === 'admin'
                                ? `Make ${targetName} an administrator? They will be able to manage all equipment, bookings, users, and inventory, including promoting other users.`
                                : `Remove administrator privileges from ${targetName}? They will retain standard user access.`;
                        })()
                        : ''
                }
                onConfirm={handleConfirmRoleChange}
                onCancel={() => {
                    if (!savingRole) setRoleChangeTarget(null);
                }}
                isLoading={savingRole}
            />
        </div>
    );
};

export default UserManagement;
