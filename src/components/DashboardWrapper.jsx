import React, { useState, useEffect } from 'react';
import Icon from './Icon';
import { supabase } from '../supabaseClient';
import Dashboard from './Dashboard';
import LoadingSpinner from './LoadingSpinner';

const DashboardWrapper = ({ session, onLogout }) => {
    const [profile, setProfile] = useState(null);
    const [status, setStatus] = useState('loading'); // 'loading' | 'error' | 'pending' | 'ready'
    const [errorMessage, setErrorMessage] = useState('');
    const [refreshIndex, setRefreshIndex] = useState(0);

    const userId = session?.user?.id;

    const handleRefresh = ({ background = false } = {}) => {
        if (!background) setStatus('loading');
        setRefreshIndex(prev => prev + 1);
    };

    useEffect(() => {
        if (!userId) {
            return;
        }

        let isCancelled = false;

        const loadProfile = async () => {
            try {
                const { data, error } = await supabase
                    .from('profiles')
                    .select('id, first_name, last_name, job_title, access_level, is_approved, is_super_admin, is_inventory_admin, licenses, projects')
                    .eq('id', userId)
                    .single();

                if (isCancelled) return;

                if (error) {
                    console.error('Error fetching profile:', error);
                    setStatus('error');
                    setErrorMessage(error.message || 'Failed to load user profile.');
                    return;
                }

                if (!data) {
                    setStatus('error');
                    setErrorMessage('User profile does not exist. Please contact laboratory management.');
                    return;
                }

                let toolLicensesMap = {};
                try {
                    const { data: licenseRows, error: licenseError } = await supabase
                        .from('user_tool_licenses')
                        .select('user_id, tool_id, level, granted_at, expires_at, granted_by, updated_at')
                        .eq('user_id', userId);
                    if (!licenseError && Array.isArray(licenseRows)) {
                        toolLicensesMap = Object.fromEntries(
                            licenseRows.map(row => [String(row.tool_id), row])
                        );
                    }
                } catch {
                    toolLicensesMap = {};
                }

                if (isCancelled) return;

                setProfile({ ...data, tool_licenses: toolLicensesMap });
                setStatus(data.is_approved ? 'ready' : 'pending');
            } catch (err) {
                if (isCancelled) return;
                console.error('Unexpected error loading profile:', err);
                setStatus('error');
                setErrorMessage(err.message || 'Network error loading profile.');
            }
        };

        loadProfile();

        return () => {
            isCancelled = true;
        };
    }, [userId, refreshIndex]);

    // Background authorization refresh (Fixes R8): catch admin approval or role revocation
    useEffect(() => {
        if (!userId) return;

        const handleVisibilityChange = () => {
            if (!document.hidden) {
                setRefreshIndex(prev => prev + 1);
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);

        // Auto-poll when pending approval to seamlessly activate account once approved
        const pollTimer = setInterval(() => {
            if (!document.hidden) setRefreshIndex(prev => prev + 1);
        }, status === 'pending' ? 10000 : 60000);

        return () => {
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            if (pollTimer) clearInterval(pollTimer);
        };
    }, [userId, status]);

    if (!session?.user?.id) {
        return (
            <div className="min-h-dvh flex items-center justify-center bg-[var(--c3-canvas)] p-4 transition-colors">
                <div className="bg-[var(--c3-surface)] border border-[var(--c3-border)] p-5 sm:p-8 rounded-2xl shadow-xl max-w-md w-full text-center">
                    <p className="text-[var(--c3-secondary)]">No active session found.</p>
                    <button onClick={onLogout} className="mt-4 btn btn-primary">Sign In</button>
                </div>
            </div>
        );
    }

    if (status === 'loading') {
        return (
            <div className="flex items-center justify-center h-dvh bg-[var(--c3-canvas)] transition-colors">
                <LoadingSpinner />
            </div>
        );
    }

    if (status === 'error') {
        return (
            <div className="min-h-dvh flex items-center justify-center bg-[var(--c3-canvas)] p-4 transition-colors">
                <div className="bg-[var(--c3-surface)] border border-[var(--c3-border)] p-5 sm:p-8 rounded-2xl shadow-xl max-w-md w-full text-center border-t-4 border-t-red-500">
                    <div className="mb-4">
                        <Icon className="fas fa-exclamation-triangle text-5xl text-red-500" />
                    </div>
                    <h2 className="text-2xl font-bold text-[var(--c3-ink)] mb-2">Unable to Load Account</h2>
                    <p className="text-[var(--c3-secondary)] text-sm mb-6">
                        {errorMessage || 'An error occurred while loading your profile data.'}
                    </p>
                    <div className="flex flex-wrap justify-center gap-3">
                        <button
                            onClick={handleRefresh}
                            className="btn btn-primary"
                        >
                            Retry
                        </button>
                        <button
                            onClick={onLogout}
                            className="btn btn-secondary"
                        >
                            Sign Out
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    if (status === 'pending' || (profile && !profile.is_approved)) {
        return (
            <div className="min-h-dvh flex items-center justify-center bg-[var(--c3-canvas)] p-4 transition-colors">
                <div className="bg-[var(--c3-surface)] border border-[var(--c3-border)] p-5 sm:p-8 rounded-2xl shadow-xl max-w-md w-full text-center border-t-4 border-t-amber-500">
                    <div className="mb-4">
                        <Icon className="fas fa-clock text-5xl text-amber-500 animate-pulse" />
                    </div>
                    <h2 className="text-2xl font-bold text-[var(--c3-ink)] mb-2">Account Pending Approval</h2>
                    <p className="text-[var(--c3-secondary)] text-sm mb-6">
                        Welcome, <strong>{profile?.first_name ? `${profile.first_name} ${profile.last_name}` : session.user.email}</strong>.
                        Your account requires administrator approval before you can access laboratory equipment bookings.
                        Please contact the lab manager.
                    </p>
                    <div className="flex flex-wrap justify-center gap-3">
                        <button
                            onClick={handleRefresh}
                            className="btn btn-primary"
                        >
                            Check Status
                        </button>
                        <button
                            onClick={onLogout}
                            className="btn btn-secondary"
                        >
                            Sign Out
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <Dashboard
            user={session.user}
            profile={profile}
            onLogout={onLogout}
            onProfileRefresh={handleRefresh}
        />
    );
};

export default DashboardWrapper;
