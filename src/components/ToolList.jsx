import React, { useState, useMemo } from 'react';
import Icon from './Icon';
import StatusBadge from './StatusBadge';
import RateCategoryBadge from './RateCategoryBadge';
import RatePricingModal from './RatePricingModal';
import ToolLicensesModal from './ToolLicensesModal';
import {
    checkBookingEligibility,
    getLicenseStatus,
    getToolAccessLevel,
    isToolResponsibleUser,
    TOOL_ACCESS_LEVELS
} from '../utils/bookingUtils';

const toolImages = import.meta.glob('../assets/tool_thumbnails/*.{jpg,webp,avif}', { eager: true, import: 'default' });

const getToolImage = (id, width = 256, extension = 'jpg') =>
    toolImages[`../assets/tool_thumbnails/${id}-${width}.${extension}`] || null;

const toolCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const statusRank = { up: 1, service: 2, down: 3 };

const statusTheme = {
    up: {
        dot: 'bg-emerald-500',
        pill: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200',
        border: 'border-l-emerald-500'
    },
    service: {
        dot: 'bg-amber-500',
        pill: 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-200',
        border: 'border-l-amber-500'
    },
    down: {
        dot: 'bg-red-500',
        pill: 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/70 text-red-800 dark:text-red-200',
        border: 'border-l-red-500'
    }
};

const SortIcon = ({ active, direction }) => {
    if (!active) {
        return <Icon className="fas fa-sort text-[11px] text-gray-400 opacity-60 group-hover:opacity-100 shrink-0" />;
    }
    return (
        <Icon
            className={`fas ${direction === 'asc' ? 'fa-sort-up' : 'fa-sort-down'} text-[11px] text-teal-700 dark:text-teal-400 shrink-0`}
        />
    );
};

const ToolResponsibleBadge = ({ responsible }) => {
    if (!responsible) {
        return (
            <div className="text-xs text-gray-500 dark:text-gray-400">
                <span className="font-medium text-gray-700 dark:text-gray-300">Lab Administration</span>
            </div>
        );
    }

    const name = `${responsible.first_name || ''} ${responsible.last_name || ''}`.trim() || 'Administrator';

    return (
        <div className="text-xs text-gray-700 dark:text-gray-300">
            <div className="font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-1">
                <Icon className="fas fa-user-shield text-teal-700 dark:text-teal-400 text-[11px] shrink-0" />
                <span>{name}</span>
            </div>
            {responsible.job_title && (
                <div className="text-gray-500 dark:text-gray-400 text-[11px] truncate max-w-full sm:max-w-[180px]">
                    {responsible.job_title}
                </div>
            )}
            {responsible.email && (
                <a
                    href={`mailto:${responsible.email}`}
                    className="text-teal-700 dark:text-teal-400 hover:underline text-[11px] inline-flex items-center min-h-[28px] gap-1 mt-0.5 max-w-full"
                    onClick={(e) => e.stopPropagation()}
                >
                    <Icon className="fas fa-envelope text-[10px] shrink-0" />
                    <span className="max-w-full sm:max-w-[180px] break-all sm:truncate">{responsible.email}</span>
                </a>
            )}
            {responsible.phone && (
                <div className="text-gray-500 dark:text-gray-400 text-[11px] flex items-center gap-1 mt-0.5">
                    <Icon className="fas fa-phone text-[10px] shrink-0" />
                    <span>{responsible.phone}</span>
                </div>
            )}
        </div>
    );
};

const getToolLicenseRecord = (profile, toolId) =>
    profile?.tool_licenses?.[toolId] || profile?.tool_licenses?.[String(toolId)];

const getToolAuthorization = (tool, profile) => {
    const isAdmin = profile?.access_level === 'admin';
    if (isAdmin || !tool?.license_req) {
        return { canBook: true, isExpiredLevel2: false, reason: null };
    }
    const effectiveProfile = profile?.is_approved === undefined
        ? { ...profile, is_approved: true }
        : profile;
    const eligibility = checkBookingEligibility(
        tool.status === 'up' ? tool : { ...tool, status: 'up' },
        effectiveProfile
    );
    return {
        canBook: Boolean(eligibility.canBook),
        isExpiredLevel2: Boolean(eligibility.isExpired && eligibility.rawLevel === TOOL_ACCESS_LEVELS.LEVEL_2),
        reason: eligibility.reason || null,
    };
};

const AccessLevelBadge = ({ level, licenseReq, licenseRecord, isToolResponsible = false }) => {
    if (!licenseReq) {
        return (
            <span className="text-emerald-700 dark:text-emerald-300 text-xs font-bold bg-emerald-50 dark:bg-emerald-900/25 border border-emerald-200/70 dark:border-emerald-800/60 px-2 py-0.5 rounded-full inline-flex items-center gap-1 whitespace-nowrap">
                <Icon className="fas fa-door-open text-[11px]" /> Open Access
            </span>
        );
    }

    if (isToolResponsible) {
        return (
            <span
                title="Automatically granted permanent Level III access as Tool Responsible."
                className="text-emerald-700 dark:text-emerald-300 font-bold inline-flex items-center gap-1 text-xs bg-emerald-50 dark:bg-emerald-900/25 border border-emerald-200/70 dark:border-emerald-800/60 px-2 py-0.5 rounded-full whitespace-nowrap"
            >
                <Icon className="fas fa-user-shield text-[11px]" /> Level III: Responsible
            </span>
        );
    }

    const status = getLicenseStatus(licenseRecord || { level });
    const resolvedLevel = status.level !== TOOL_ACCESS_LEVELS.NONE ? status.level : level;
    const expiringSuffix = status.isExpiringSoon && status.daysRemaining != null
        ? ` · Exp ${status.daysRemaining}d`
        : '';
    const expiringTitle = status.isExpiringSoon && status.daysRemaining != null
        ? `License expires in ${status.daysRemaining} day${status.daysRemaining === 1 ? '' : 's'}. Contact Tool Responsible for recertification.`
        : undefined;

    if (status.isExpired && resolvedLevel === TOOL_ACCESS_LEVELS.LEVEL_3) {
        return (
            <span
                title="Your Level III annual safety recertification has expired. Bookings require Tool Responsible confirmation until recertified."
                className="text-amber-800 dark:text-amber-300 font-bold inline-flex items-center gap-1 text-xs bg-amber-50 dark:bg-amber-900/30 border border-amber-300/80 dark:border-amber-700/70 px-2 py-0.5 rounded-full whitespace-nowrap"
            >
                <Icon className="fas fa-exclamation-triangle text-[11px]" /> Level III (Expired → Level II)
            </span>
        );
    }

    if (status.isExpired && resolvedLevel === TOOL_ACCESS_LEVELS.LEVEL_2) {
        return (
            <span
                title="Your Level II license has expired. Contact the Tool Responsible for recertification."
                className="text-rose-700 dark:text-rose-300 font-bold inline-flex items-center gap-1 text-xs bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-800/70 px-2 py-0.5 rounded-full whitespace-nowrap"
            >
                <Icon className="fas fa-exclamation-circle text-[11px]" /> Level II (Expired)
            </span>
        );
    }

    switch (resolvedLevel) {
        case TOOL_ACCESS_LEVELS.LEVEL_3:
            return (
                <span
                    title={expiringTitle}
                    className="text-emerald-700 dark:text-emerald-300 font-bold inline-flex items-center gap-1 text-xs bg-emerald-50 dark:bg-emerald-900/25 border border-emerald-200/70 dark:border-emerald-800/60 px-2 py-0.5 rounded-full whitespace-nowrap"
                >
                    <Icon className="fas fa-award text-[11px]" /> Level III: Licensed{expiringSuffix}
                </span>
            );
        case TOOL_ACCESS_LEVELS.LEVEL_2:
            return (
                <span
                    title={expiringTitle}
                    className="text-teal-700 dark:text-teal-300 font-bold inline-flex items-center gap-1 text-xs bg-teal-50 dark:bg-teal-900/25 border border-teal-200/70 dark:border-teal-800/60 px-2 py-0.5 rounded-full whitespace-nowrap"
                >
                    <Icon className="fas fa-user-check text-[11px]" /> Level II: Supervised{expiringSuffix}
                </span>
            );
        case TOOL_ACCESS_LEVELS.LEVEL_1:
            return (
                <span
                    title={expiringTitle}
                    className="text-amber-700 dark:text-amber-300 font-bold inline-flex items-center gap-1 text-xs bg-amber-50 dark:bg-amber-900/25 border border-amber-200/70 dark:border-amber-800/60 px-2 py-0.5 rounded-full whitespace-nowrap"
                >
                    <Icon className="fas fa-user-graduate text-[11px]" /> Level I: In Training{expiringSuffix}
                </span>
            );
        default:
            return (
                <span className="text-gray-500 dark:text-gray-400 inline-flex items-center gap-1 text-xs bg-gray-100 dark:bg-[#111827] border border-gray-200 dark:border-white/10 px-2 py-0.5 rounded-full whitespace-nowrap">
                    <Icon className="fas fa-times-circle text-[11px]" /> No License
                </span>
            );
    }
};

const ToolImage = ({ tool, className = "w-full h-44", rounded = "rounded-lg", compact = false }) => {
    const toolImage = getToolImage(tool.id);
    if (tool.image_url) {
        return (
            <div className={`${className} bg-white dark:bg-[#111827] ${rounded} flex items-center justify-center shrink-0 border dark:border-white/10 overflow-hidden`}>
                <img src={tool.image_url} alt={tool.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
            </div>
        );
    }
    if (toolImage) {
        return (
            <div className={`${className} bg-white dark:bg-[#111827] ${rounded} flex items-center justify-center shrink-0 border dark:border-white/10 overflow-hidden`}>
                <picture className="w-full h-full">
                    <source type="image/avif" srcSet={`${getToolImage(tool.id, 256, 'avif')} 1x, ${getToolImage(tool.id, 512, 'avif')} 2x`} />
                    <source type="image/webp" srcSet={`${getToolImage(tool.id, 256, 'webp')} 1x, ${getToolImage(tool.id, 512, 'webp')} 2x`} />
                    <img src={toolImage} srcSet={`${getToolImage(tool.id, 256)} 1x, ${getToolImage(tool.id, 512)} 2x`} alt={tool.name} loading="lazy" decoding="async" width="256" height="192" className="w-full h-full object-cover" />
                </picture>
            </div>
        );
    }
    if (compact) {
        return (
            <div
                aria-hidden="true"
                className={`${className} bg-gray-100 dark:bg-[#111827] ${rounded} flex items-center justify-center text-gray-400 dark:text-gray-600 shrink-0 border dark:border-white/10 overflow-hidden`}
            >
                <Icon className="fas fa-camera text-base opacity-40" />
            </div>
        );
    }
    return (
        <div className={`${className} bg-gray-100 dark:bg-[#111827] ${rounded} flex items-center justify-center text-gray-400 dark:text-gray-600 shrink-0 border dark:border-white/10 overflow-hidden`}>
            <div className="text-center p-2">
                <Icon className="fas fa-camera text-2xl mb-1 opacity-40" />
                <div className="text-[10px] font-medium">No Image</div>
            </div>
        </div>
    );
};

const ToolPendingActionsSection = ({
    toolPendingReqs = [],
    toolPendingBookings = [],
    onApproveRequest,
    onRejectRequest,
    onConfirmBooking,
    onRejectBooking
}) => {
    if (toolPendingReqs.length === 0 && toolPendingBookings.length === 0) return null;

    return (
        <div className="border border-amber-300 dark:border-amber-800/60 rounded-lg p-3 bg-amber-50/70 dark:bg-amber-900/20 space-y-3">
            <div className="font-bold text-xs uppercase tracking-wider text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <Icon className="fas fa-bell text-amber-600 dark:text-amber-400" />
                <span>Pending Approvals ({toolPendingReqs.length + toolPendingBookings.length})</span>
            </div>

            {toolPendingReqs.length > 0 && (
                <div className="space-y-2">
                    <h4 className="text-[11px] font-semibold text-gray-700 dark:text-gray-300 uppercase">
                        Training Requests ({toolPendingReqs.length})
                    </h4>
                    <div className="space-y-2">
                        {toolPendingReqs.map(req => (
                            <div key={req.id} className="p-2.5 bg-white dark:bg-[#111827] rounded border dark:border-white/10 text-xs flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                                <div className="min-w-0">
                                    <div className="font-semibold text-gray-800 dark:text-gray-100 break-words">
                                        {req.user_name} ({req.user_email || 'No email'})
                                    </div>
                                    <div className="text-gray-600 dark:text-gray-400 mt-0.5 break-words">
                                        Preferred Date: <strong>{req.preferred_date}</strong> &bull; Note: &ldquo;{req.description}&rdquo;
                                    </div>
                                </div>
                                <div className="flex gap-1.5 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => onApproveRequest?.(req)}
                                        className="btn btn-primary btn-sm min-h-[44px] sm:min-h-[32px] py-2 sm:py-1 text-xs"
                                        title="Approve and assign Level I (In Training)"
                                    >
                                        Approve (Level I)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => onRejectRequest?.(req)}
                                        className="btn btn-outline-danger btn-sm min-h-[44px] sm:min-h-[32px] py-2 sm:py-1 text-xs"
                                    >
                                        Reject
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {toolPendingBookings.length > 0 && (
                <div className="space-y-2">
                    <h4 className="text-[11px] font-semibold text-gray-700 dark:text-gray-300 uppercase">
                        Level II Reservations Awaiting Confirmation ({toolPendingBookings.length})
                    </h4>
                    <div className="space-y-2">
                        {toolPendingBookings.map(b => (
                            <div key={b.id} className="p-2.5 bg-white dark:bg-[#111827] rounded border dark:border-white/10 text-xs flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                                <div className="min-w-0">
                                    <div className="font-semibold text-gray-800 dark:text-gray-100 break-words">
                                        {b.user_name} &bull; Project: {b.project}
                                    </div>
                                    <div className="text-gray-600 dark:text-gray-400 mt-0.5">
                                        Date: <strong>{b.date}</strong> &bull; Time: <strong>{b.time?.slice(0, 5)} - {b.end_time?.slice(0, 5)}</strong> (Tentatively Held)
                                    </div>
                                </div>
                                <div className="flex gap-1.5 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => onConfirmBooking?.(b)}
                                        className="btn btn-sm min-h-[44px] sm:min-h-[32px] py-2 sm:py-1 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                                        title="Confirm reservation to publish on active calendar"
                                    >
                                        Confirm
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => onRejectBooking?.(b)}
                                        className="btn btn-outline-danger btn-sm min-h-[44px] sm:min-h-[32px] py-2 sm:py-1 text-xs"
                                    >
                                        Reject
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

const ToolGridCard = ({
    tool,
    level,
    licenseRecord,
    isAdmin,
    isToolResponsible,
    isResponsible,
    canBook,
    isExpiredLevel2,
    eligibilityReason,
    pendingCount,
    toolPendingReqs,
    toolPendingBookings,
    expanded,
    onToggleExpand,
    onStatusChange,
    onBook,
    onApply,
    onManageLicenses,
    onApproveRequest,
    onRejectRequest,
    onConfirmBooking,
    onRejectBooking
}) => {
    const theme = statusTheme[tool.status] || statusTheme.up;

    return (
        <div className={`card overflow-hidden flex flex-col transition-all hover:shadow-md ${expanded ? 'ring-2 ring-teal-500/35' : ''}`}>
            {/* Card Media Header */}
            <div className="relative">
                <ToolImage tool={tool} className="w-full h-44" rounded="rounded-none" />
                <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 flex-wrap">
                    <span className="bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-xs text-teal-700 dark:text-teal-300 font-semibold px-2 py-0.5 rounded text-xs shadow-xs">
                        {tool.category}
                    </span>
                    <RateCategoryBadge rate={tool.rate_category} />
                    <span className="bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-xs text-gray-600 dark:text-gray-300 font-mono text-xs px-1.5 py-0.5 rounded shadow-xs tabular-nums">
                        #{tool.id}
                    </span>
                </div>
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                    <div className="bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-xs px-2 py-0.5 rounded-full shadow-xs border border-gray-200/70 dark:border-white/10">
                        <StatusBadge status={tool.status} />
                    </div>
                    {pendingCount > 0 && (
                        <span className="bg-amber-500 text-white text-[11px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shadow-sm" title={`${pendingCount} pending items`}>
                            <Icon className="fas fa-bell text-[10px]" /> {pendingCount}
                        </span>
                    )}
                </div>
            </div>

            {/* Card Body */}
            <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                <div>
                    <h3 className="font-bold text-gray-900 dark:text-gray-100 text-base leading-snug break-words">
                        {tool.name}
                    </h3>

                    <div className="text-xs text-gray-500 dark:text-gray-400 mt-1 flex items-center gap-1.5">
                        <Icon className="fas fa-map-marker-alt text-[10px] text-gray-400 shrink-0" />
                        <span>{tool.location || 'Main Cleanroom'}</span>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                        <span className="text-xs text-gray-500 dark:text-gray-400">Access:</span>
                        <AccessLevelBadge level={level} licenseReq={tool.license_req} licenseRecord={licenseRecord} isToolResponsible={isToolResponsible} />
                    </div>

                    {/* Tool Responsible snippet */}
                    <div className="mt-2.5 pt-2.5 border-t border-gray-100 dark:border-white/10">
                        <ToolResponsibleBadge responsible={tool.primary_responsible} />
                    </div>

                    {/* Expanded details */}
                    {expanded && (
                        <div className="mt-3 pt-3 border-t border-gray-100 dark:border-white/10 text-xs text-gray-700 dark:text-gray-300 space-y-2">
                            <p className="leading-relaxed">{tool.description || 'No description provided.'}</p>
                            {tool.secondary_responsible && (
                                <div className="pt-2 border-t border-gray-100 dark:border-white/10">
                                    <span className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Secondary Responsible</span>
                                    <ToolResponsibleBadge responsible={tool.secondary_responsible} />
                                </div>
                            )}
                        </div>
                    )}

                    {/* Pending actions */}
                    {isResponsible && (expanded || pendingCount > 0) && (
                        <div className="mt-3">
                            <ToolPendingActionsSection
                                toolPendingReqs={toolPendingReqs}
                                toolPendingBookings={toolPendingBookings}
                                onApproveRequest={onApproveRequest}
                                onRejectRequest={onRejectRequest}
                                onConfirmBooking={onConfirmBooking}
                                onRejectBooking={onRejectBooking}
                            />
                        </div>
                    )}
                </div>

                {/* Card Actions */}
                <div className="pt-3 border-t border-gray-100 dark:border-white/10 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm py-1 px-2.5 text-xs inline-flex items-center gap-1"
                            onClick={() => onToggleExpand(tool.id)}
                            aria-expanded={expanded}
                        >
                            <span>{expanded ? 'Less' : 'Details'}</span>
                            <Icon className={`fas ${expanded ? 'fa-chevron-up' : 'fa-chevron-down'} text-[10px]`} />
                        </button>
                        {isResponsible && onManageLicenses && (
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm py-1 px-2.5 text-xs inline-flex items-center gap-1"
                                onClick={() => onManageLicenses(tool)}
                                title="Manage user license levels for this equipment"
                            >
                                <Icon className="fas fa-users-cog text-[11px]" />
                                <span>Licenses</span>
                            </button>
                        )}
                        {isAdmin && (
                            <div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border ${theme.pill}`}>
                                <span aria-hidden="true" className={`w-2 h-2 rounded-full shrink-0 ${theme.dot}`} />
                                <select
                                    aria-label={`Status for ${tool.name}`}
                                    value={tool.status}
                                    onChange={(e) => onStatusChange(tool.id, e.target.value)}
                                    className="bg-transparent text-xs font-semibold focus:outline-none cursor-pointer dark:text-gray-100 [&>option]:bg-white [&>option]:text-gray-900 dark:[&>option]:bg-gray-800 dark:[&>option]:text-gray-100"
                                >
                                    <option value="up">Up</option>
                                    <option value="down">Down</option>
                                    <option value="service">Service</option>
                                </select>
                            </div>
                        )}
                    </div>

                    <div className="flex items-center gap-1.5">
                        {canBook && (
                            <button
                                type="button"
                                onClick={() => onBook(tool)}
                                className="btn btn-primary btn-sm py-1 px-3 text-xs"
                            >
                                Book
                            </button>
                        )}
                        {!canBook && tool.license_req && level === TOOL_ACCESS_LEVELS.NONE && onApply && (
                            <button
                                type="button"
                                onClick={() => onApply(tool)}
                                className="btn btn-outline-primary btn-sm py-1 px-2.5 text-xs flex items-center gap-1"
                                title="Apply for equipment training license"
                            >
                                <Icon className="fas fa-graduation-cap" />
                                Apply
                            </button>
                        )}
                        {!canBook && tool.license_req && level === TOOL_ACCESS_LEVELS.LEVEL_1 && (
                            <button
                                type="button"
                                disabled
                                className="btn btn-secondary btn-sm py-1 px-2.5 text-xs opacity-60 cursor-not-allowed text-amber-700 dark:text-amber-300"
                                title="Level I users are undergoing training and cannot book"
                            >
                                In Training
                            </button>
                        )}
                        {!canBook && isExpiredLevel2 && (
                            <button
                                type="button"
                                disabled
                                className="btn btn-secondary btn-sm py-1 px-2.5 text-xs opacity-75 cursor-not-allowed text-rose-700 dark:text-rose-300"
                                title={eligibilityReason || 'Your Level II license has expired. Contact the Tool Responsible for recertification.'}
                            >
                                Recertification Needed
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

const ToolSection = ({
    toolsList,
    title,
    accentClass = 'text-teal-700 dark:text-teal-400',
    accentIcon = 'fa-microscope',
    profile,
    viewMode = 'table',
    onStatusChange,
    onBook,
    onApply,
    expandedToolId,
    onToggleExpand,
    pendingRequestsByTool = {},
    pendingBookingsByTool = {},
    onApproveRequest,
    onRejectRequest,
    onConfirmBooking,
    onRejectBooking,
    onManageLicenses,
    onOpenPricingModal,
    hasActiveFilters = false,
    onClearFilters
}) => {
    const isAdmin = profile?.access_level === 'admin';
    const [sortKey, setSortKey] = useState('id');
    const [sortDir, setSortDir] = useState('asc');
    const [sortAnnouncement, setSortAnnouncement] = useState('');

    const sortedTools = useMemo(() => {
        const factor = sortDir === 'asc' ? 1 : -1;
        return [...toolsList].sort((a, b) => {
            let cmp = 0;
            if (sortKey === 'id') {
                cmp = (Number(a.id) || 0) - (Number(b.id) || 0);
            } else if (sortKey === 'name') {
                cmp = toolCollator.compare(a.name || '', b.name || '');
            } else if (sortKey === 'category') {
                cmp = toolCollator.compare(a.category || '', b.category || '') || toolCollator.compare(a.rate_category || 'A', b.rate_category || 'A');
            } else if (sortKey === 'status') {
                cmp = (statusRank[a.status] || 99) - (statusRank[b.status] || 99);
            }
            if (cmp !== 0) return factor * cmp;
            return (Number(a.id) || 0) - (Number(b.id) || 0);
        });
    }, [toolsList, sortKey, sortDir]);

    const handleSortColumn = (key, label) => {
        const nextDir = sortKey === key ? (sortDir === 'asc' ? 'desc' : 'asc') : 'asc';
        setSortKey(key);
        setSortDir(nextDir);
        setSortAnnouncement(`Sorted ${title} by ${label}, ${nextDir === 'asc' ? 'ascending' : 'descending'}, ${toolsList.length} items`);
    };

    return (
        <section className="card overflow-hidden relative">
            <span role="status" className="sr-only">{sortAnnouncement}</span>
            <div className="px-4 py-3 border-b border-[var(--c3-border)] bg-[var(--c3-surface-muted)]/60 flex items-center justify-between gap-2">
                <h2 className="font-bold text-sm sm:text-base text-[var(--c3-ink)] flex items-center gap-2">
                    <Icon className={`fas ${accentIcon} ${accentClass} text-sm shrink-0`} />
                    <span>{title}</span>
                </h2>
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[var(--c3-surface)] border border-[var(--c3-border)] text-[var(--c3-secondary)] tabular-nums">
                    {toolsList.length}
                </span>
            </div>

            {/* Mobile Card View (< lg) */}
            <div className="lg:hidden divide-y dark:divide-white/10">
                {sortedTools.map(tool => {
                    const isToolResp = isToolResponsibleUser(tool, profile);
                    const level = getToolAccessLevel(profile, tool.id, tool);
                    const licenseRecord = getToolLicenseRecord(profile, tool.id);
                    const { canBook, isExpiredLevel2, reason: eligibilityReason } = getToolAuthorization(tool, profile);
                    const isResponsible = isToolResp || isAdmin;
                    const toolPendingReqs = pendingRequestsByTool[tool.id] || [];
                    const toolPendingBookings = pendingBookingsByTool[tool.id] || [];
                    const pendingCount = isResponsible ? (toolPendingReqs.length + toolPendingBookings.length) : 0;
                    const isExpanded = expandedToolId === tool.id;
                    const theme = statusTheme[tool.status] || statusTheme.up;

                    return (
                        <article key={tool.id} className={`p-4 min-w-0 space-y-3 border-l-4 ${theme.border}`}>
                            <div className="flex justify-between gap-3 items-start">
                                <div className="flex items-start gap-3 min-w-0 flex-1">
                                    <ToolImage tool={tool} className="w-14 h-14 shrink-0" rounded="rounded-lg" compact />
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <h3 className="font-bold text-gray-900 dark:text-gray-100 break-words">{tool.name}</h3>
                                            {pendingCount > 0 && (
                                                <span className="bg-amber-500 text-white text-[11px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shadow-sm" title={`${pendingCount} pending items`}>
                                                    <Icon className="fas fa-bell text-[10px]" /> {pendingCount}
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1.5 flex-wrap mt-1">
                                            <span className="bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300 px-1.5 py-0.5 rounded font-semibold">
                                                {tool.category}
                                            </span>
                                            <RateCategoryBadge rate={tool.rate_category} size="xs" />
                                            <span className="font-mono">#{tool.id}</span>
                                            {tool.location && (
                                                <span className="inline-flex items-center gap-1">
                                                    <Icon className="fas fa-map-marker-alt text-[10px]" />
                                                    {tool.location}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                <StatusBadge status={tool.status} />
                            </div>

                            <div className="flex items-center justify-between gap-2 text-sm">
                                <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Access:</span>
                                <AccessLevelBadge level={level} licenseReq={tool.license_req} licenseRecord={licenseRecord} isToolResponsible={isToolResp} />
                            </div>

                            <div className="bg-gray-50/80 dark:bg-[#0B1120]/40 p-2.5 rounded-lg border dark:border-white/10">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block mb-1">Tool Responsible</span>
                                <ToolResponsibleBadge responsible={tool.primary_responsible} />
                            </div>

                            {isResponsible && (isExpanded || pendingCount > 0) && (
                                <ToolPendingActionsSection
                                    toolPendingReqs={toolPendingReqs}
                                    toolPendingBookings={toolPendingBookings}
                                    onApproveRequest={onApproveRequest}
                                    onRejectRequest={onRejectRequest}
                                    onConfirmBooking={onConfirmBooking}
                                    onRejectBooking={onRejectBooking}
                                />
                            )}

                            {isExpanded && (
                                <div className="space-y-3 pt-1">
                                    <ToolImage tool={tool} className="w-full h-44" rounded="rounded-lg" />
                                    <p className="text-sm text-gray-700 dark:text-gray-300 break-words leading-relaxed">
                                        {tool.description || 'No description provided.'}
                                    </p>
                                    {tool.secondary_responsible && (
                                        <div className="bg-gray-50/80 dark:bg-[#0B1120]/40 p-2.5 rounded-lg border dark:border-white/10">
                                            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block mb-1">Secondary Responsible</span>
                                            <ToolResponsibleBadge responsible={tool.secondary_responsible} />
                                        </div>
                                    )}
                                </div>
                            )}

                            {isAdmin && (
                                <div>
                                    <label htmlFor={`tool-mobile-status-${tool.id}`} className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                                        Equipment status
                                    </label>
                                    <select
                                        id={`tool-mobile-status-${tool.id}`}
                                        aria-label={`Status for ${tool.name}`}
                                        value={tool.status}
                                        onChange={e => onStatusChange(tool.id, e.target.value)}
                                        className="select-input w-full"
                                    >
                                        <option value="up">Available</option>
                                        <option value="down">Unavailable</option>
                                        <option value="service">Under maintenance</option>
                                    </select>
                                </div>
                            )}

                            <div className="flex flex-wrap gap-2 pt-1">
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm min-h-[44px] px-3 inline-flex items-center gap-1.5"
                                    onClick={() => onToggleExpand(tool.id)}
                                    aria-expanded={isExpanded}
                                >
                                    <span>{isExpanded ? 'Hide details' : 'Details'}</span>
                                    <Icon className={`fas ${isExpanded ? 'fa-chevron-up' : 'fa-chevron-down'} text-[10px]`} />
                                </button>

                                {isResponsible && onManageLicenses && (
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-sm min-h-[44px] px-3 inline-flex items-center gap-1.5"
                                        onClick={() => onManageLicenses(tool)}
                                    >
                                        <Icon className="fas fa-users-cog text-xs" />
                                        <span>Manage Licenses</span>
                                    </button>
                                )}

                                {canBook && (
                                    <button
                                        type="button"
                                        className="btn btn-primary btn-sm min-h-[44px] px-4 font-semibold flex-1 sm:flex-none justify-center"
                                        onClick={() => onBook(tool)}
                                    >
                                        View availability / Book
                                    </button>
                                )}

                                {!canBook && tool.license_req && level === TOOL_ACCESS_LEVELS.NONE && onApply && (
                                    <button
                                        type="button"
                                        className="btn btn-outline-primary btn-sm min-h-[44px] flex items-center gap-1.5 flex-1 sm:flex-none justify-center"
                                        onClick={() => onApply(tool)}
                                    >
                                        <Icon className="fas fa-graduation-cap" />
                                        Apply for Training
                                    </button>
                                )}

                                {!canBook && tool.license_req && level === TOOL_ACCESS_LEVELS.LEVEL_1 && (
                                    <button
                                        type="button"
                                        disabled
                                        className="btn btn-secondary btn-sm min-h-[44px] opacity-60 cursor-not-allowed text-amber-700 dark:text-amber-300 flex-1 sm:flex-none justify-center inline-flex items-center gap-1.5"
                                        title="Level I users are undergoing training and cannot book"
                                    >
                                        <Icon className="fas fa-user-graduate" /> In Training
                                    </button>
                                )}

                                {!canBook && isExpiredLevel2 && (
                                    <button
                                        type="button"
                                        disabled
                                        className="btn btn-secondary btn-sm min-h-[44px] opacity-75 cursor-not-allowed text-rose-700 dark:text-rose-300 flex-1 sm:flex-none justify-center inline-flex items-center gap-1.5"
                                        title={eligibilityReason || 'Your Level II license has expired. Contact the Tool Responsible for recertification.'}
                                    >
                                        <Icon className="fas fa-exclamation-circle" /> Recertification Needed
                                    </button>
                                )}
                            </div>
                        </article>
                    );
                })}
            </div>

            {/* Desktop Grid View (lg+) */}
            {viewMode === 'grid' && (
                <div className="hidden lg:grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 p-4">
                    {sortedTools.map(tool => {
                        const isToolResp = isToolResponsibleUser(tool, profile);
                        const level = getToolAccessLevel(profile, tool.id, tool);
                        const licenseRecord = getToolLicenseRecord(profile, tool.id);
                        const { canBook, isExpiredLevel2, reason: eligibilityReason } = getToolAuthorization(tool, profile);
                        const isResponsible = isToolResp || isAdmin;
                        const toolPendingReqs = pendingRequestsByTool[tool.id] || [];
                        const toolPendingBookings = pendingBookingsByTool[tool.id] || [];
                        const pendingCount = isResponsible ? (toolPendingReqs.length + toolPendingBookings.length) : 0;

                        return (
                            <ToolGridCard
                                key={tool.id}
                                tool={tool}
                                level={level}
                                licenseRecord={licenseRecord}
                                isAdmin={isAdmin}
                                isToolResponsible={isToolResp}
                                isResponsible={isResponsible}
                                canBook={canBook}
                                isExpiredLevel2={isExpiredLevel2}
                                eligibilityReason={eligibilityReason}
                                pendingCount={pendingCount}
                                toolPendingReqs={toolPendingReqs}
                                toolPendingBookings={toolPendingBookings}
                                expanded={expandedToolId === tool.id}
                                onToggleExpand={onToggleExpand}
                                onStatusChange={onStatusChange}
                                onBook={onBook}
                                onApply={onApply}
                                onManageLicenses={onManageLicenses}
                                onApproveRequest={onApproveRequest}
                                onRejectRequest={onRejectRequest}
                                onConfirmBooking={onConfirmBooking}
                                onRejectBooking={onRejectBooking}
                            />
                        );
                    })}
                </div>
            )}

            {/* Desktop Sortable Table View (lg+) */}
            {viewMode === 'table' && (
                <div className="hidden lg:block overflow-x-auto" tabIndex={0} role="region" aria-label={title}>
                    <table className="w-full text-left border-separate border-spacing-0 text-sm">
                        <caption className="sr-only">{title}</caption>
                        <thead className="bg-[var(--c3-surface-muted)]/70 transition-colors">
                            <tr>
                                <th
                                    scope="col"
                                    aria-sort={sortKey === 'id' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                                    className="border-b border-[var(--c3-border)] text-[11px] uppercase tracking-wider font-semibold text-[var(--c3-muted)]"
                                >
                                    <button
                                        type="button"
                                        onClick={() => handleSortColumn('id', 'ID')}
                                        className="group w-full min-h-[40px] px-3 py-2.5 flex items-center gap-1.5 text-left hover:bg-[var(--c3-teal-tint)] hover:text-[var(--c3-ink)] transition-colors cursor-pointer"
                                    >
                                        <span>ID</span>
                                        <SortIcon active={sortKey === 'id'} direction={sortDir} />
                                    </button>
                                </th>
                                <th
                                    scope="col"
                                    aria-sort={sortKey === 'name' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                                    className="border-b border-[var(--c3-border)] text-[11px] uppercase tracking-wider font-semibold text-[var(--c3-muted)]"
                                >
                                    <button
                                        type="button"
                                        onClick={() => handleSortColumn('name', 'Equipment')}
                                        className="group w-full min-h-[40px] px-3 py-2.5 flex items-center gap-1.5 text-left hover:bg-[var(--c3-teal-tint)] hover:text-[var(--c3-ink)] transition-colors cursor-pointer"
                                    >
                                        <span>Equipment</span>
                                        <SortIcon active={sortKey === 'name'} direction={sortDir} />
                                    </button>
                                </th>
                                <th
                                    scope="col"
                                    aria-sort={sortKey === 'category' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                                    className="border-b border-[var(--c3-border)] text-[11px] uppercase tracking-wider font-semibold text-[var(--c3-muted)]"
                                >
                                    <button
                                        type="button"
                                        onClick={() => handleSortColumn('category', 'Category & Rate')}
                                        className="group w-full min-h-[40px] px-3 py-2.5 flex items-center gap-1.5 text-left hover:bg-[var(--c3-teal-tint)] hover:text-[var(--c3-ink)] transition-colors cursor-pointer"
                                    >
                                        <span>Category &amp; Rate</span>
                                        <SortIcon active={sortKey === 'category'} direction={sortDir} />
                                    </button>
                                </th>
                                <th scope="col" className="border-b border-[var(--c3-border)] px-3 py-2.5 text-[11px] uppercase tracking-wider font-semibold text-[var(--c3-muted)]">
                                    Tool Responsible
                                </th>
                                <th
                                    scope="col"
                                    aria-sort={sortKey === 'status' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                                    className="border-b border-[var(--c3-border)] text-[11px] uppercase tracking-wider font-semibold text-[var(--c3-muted)]"
                                >
                                    <button
                                        type="button"
                                        onClick={() => handleSortColumn('status', 'Status')}
                                        className="group w-full min-h-[40px] px-3 py-2.5 flex items-center gap-1.5 text-left hover:bg-[var(--c3-teal-tint)] hover:text-[var(--c3-ink)] transition-colors cursor-pointer"
                                    >
                                        <span>Status</span>
                                        <SortIcon active={sortKey === 'status'} direction={sortDir} />
                                    </button>
                                </th>
                                <th scope="col" className="border-b border-[var(--c3-border)] px-3 py-2.5 text-[11px] uppercase tracking-wider font-semibold text-[var(--c3-muted)]">
                                    Access Level
                                </th>
                                <th scope="col" className="border-b border-[var(--c3-border)] px-3 py-2.5 text-[11px] uppercase tracking-wider font-semibold text-[var(--c3-muted)] text-right">
                                    Action
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {sortedTools.map(tool => {
                                const isToolResp = isToolResponsibleUser(tool, profile);
                                const level = getToolAccessLevel(profile, tool.id, tool);
                                const licenseRecord = getToolLicenseRecord(profile, tool.id);
                                const { canBook, isExpiredLevel2, reason: eligibilityReason } = getToolAuthorization(tool, profile);
                                const isResponsible = isToolResp || isAdmin;
                                const toolPendingReqs = pendingRequestsByTool[tool.id] || [];
                                const toolPendingBookings = pendingBookingsByTool[tool.id] || [];
                                const pendingCount = isResponsible ? (toolPendingReqs.length + toolPendingBookings.length) : 0;
                                const isExpanded = expandedToolId === tool.id;
                                const theme = statusTheme[tool.status] || statusTheme.up;

                                return (
                                    <React.Fragment key={tool.id}>
                                        <tr className={`tool-row transition-colors hover:bg-teal-50/40 dark:hover:bg-teal-900/10 ${isExpanded ? 'bg-teal-50/40 dark:bg-teal-900/15' : ''}`}>
                                            <td className="p-3 border-b border-gray-100 dark:border-white/10 text-gray-500 dark:text-gray-400 font-mono text-xs tabular-nums">
                                                #{tool.id}
                                            </td>
                                            <td className="p-3 border-b border-gray-100 dark:border-white/10">
                                                <div className="flex items-center gap-3">
                                                    <ToolImage tool={tool} className="w-10 h-10 shrink-0" rounded="rounded-lg" compact />
                                                    <div className="min-w-0">
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <button
                                                                type="button"
                                                                onClick={() => onToggleExpand(tool.id)}
                                                                aria-expanded={isExpanded}
                                                                className="relative font-bold text-left text-gray-800 dark:text-gray-100 hover:text-teal-700 dark:hover:text-teal-300 cursor-pointer inline-flex items-center gap-1.5"
                                                            >
                                                                <span>{tool.name}</span>
                                                                <span className="sr-only">details</span>
                                                                <Icon className={`fas ${isExpanded ? 'fa-chevron-up' : 'fa-chevron-down'} text-[10px] text-gray-400 shrink-0`} />
                                                            </button>
                                                            {pendingCount > 0 && (
                                                                <button
                                                                    type="button"
                                                                    className="bg-amber-500 text-white text-[11px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shadow-xs cursor-pointer"
                                                                    onClick={() => onToggleExpand(tool.id)}
                                                                    title={`${pendingCount} pending items for ${tool.name}`}
                                                                >
                                                                    <Icon className="fas fa-bell text-[10px]" /> {pendingCount}
                                                                </button>
                                                            )}
                                                        </div>
                                                        {tool.location && (
                                                            <div className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center gap-1 mt-0.5">
                                                                <Icon className="fas fa-map-marker-alt text-[9px] text-gray-400 shrink-0" />
                                                                <span>{tool.location}</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="p-3 border-b border-gray-100 dark:border-white/10">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <span className="bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300 px-2 py-0.5 rounded text-xs font-semibold">
                                                        {tool.category}
                                                    </span>
                                                    <RateCategoryBadge rate={tool.rate_category} />
                                                </div>
                                            </td>
                                            <td className="p-3 border-b border-gray-100 dark:border-white/10">
                                                <ToolResponsibleBadge responsible={tool.primary_responsible} />
                                            </td>
                                            <td className="p-3 border-b border-gray-100 dark:border-white/10 whitespace-nowrap">
                                                {isAdmin ? (
                                                    <div
                                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border ${theme.pill}`}
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <span aria-hidden="true" className={`w-2 h-2 rounded-full shrink-0 ${theme.dot}`} />
                                                        <select
                                                            aria-label={`Status for ${tool.name}`}
                                                            value={tool.status}
                                                            onChange={(e) => onStatusChange(tool.id, e.target.value)}
                                                            className="bg-transparent text-xs font-semibold focus:outline-none cursor-pointer pr-1 dark:text-gray-100 [&>option]:bg-white [&>option]:text-gray-900 dark:[&>option]:bg-gray-800 dark:[&>option]:text-gray-100"
                                                        >
                                                            <option value="up">Available</option>
                                                            <option value="service">In Service</option>
                                                            <option value="down">Unavailable</option>
                                                        </select>
                                                    </div>
                                                ) : (
                                                    <div className={`inline-flex items-center px-2.5 py-1 rounded-full border ${theme.pill}`}>
                                                        <StatusBadge status={tool.status} />
                                                    </div>
                                                )}
                                            </td>
                                            <td className="p-3 border-b border-gray-100 dark:border-white/10 whitespace-nowrap">
                                                <AccessLevelBadge level={level} licenseReq={tool.license_req} licenseRecord={licenseRecord} isToolResponsible={isToolResp} />
                                            </td>
                                            <td className="p-3 border-b border-gray-100 dark:border-white/10 text-right whitespace-nowrap">
                                                <div className="inline-flex justify-end gap-1.5">
                                                    {canBook && (
                                                        <button
                                                            type="button"
                                                            onClick={() => onBook(tool)}
                                                            className="btn btn-primary btn-sm"
                                                        >
                                                            Book
                                                        </button>
                                                    )}
                                                    {!canBook && tool.license_req && level === TOOL_ACCESS_LEVELS.NONE && onApply && (
                                                        <button
                                                            type="button"
                                                            onClick={() => onApply(tool)}
                                                            className="btn btn-outline-primary btn-sm flex items-center gap-1"
                                                            title="Apply for equipment training license"
                                                        >
                                                            <Icon className="fas fa-graduation-cap" />
                                                            Apply
                                                        </button>
                                                    )}
                                                    {!canBook && tool.license_req && level === TOOL_ACCESS_LEVELS.LEVEL_1 && (
                                                        <button
                                                            type="button"
                                                            disabled
                                                            className="btn btn-secondary btn-sm opacity-60 cursor-not-allowed text-amber-700 dark:text-amber-300"
                                                            title="Level I users are undergoing training and cannot book"
                                                        >
                                                            In Training
                                                        </button>
                                                    )}
                                                    {!canBook && isExpiredLevel2 && (
                                                        <button
                                                            type="button"
                                                            disabled
                                                            className="btn btn-secondary btn-sm opacity-75 cursor-not-allowed text-rose-700 dark:text-rose-300"
                                                            title={eligibilityReason || 'Your Level II license has expired. Contact the Tool Responsible for recertification.'}
                                                        >
                                                            Recertification Needed
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>

                                        {isExpanded && (
                                            <tr className="bg-gray-50/80 dark:bg-[#0B1120]/50">
                                                <td colSpan="7" className="p-5 border-b border-gray-200 dark:border-white/10">
                                                    <div className="flex flex-col md:flex-row gap-5">
                                                        <ToolImage tool={tool} className="w-full md:w-60 h-44" rounded="rounded-lg" />

                                                        <div className="flex-1 space-y-4 min-w-0">
                                                            <div>
                                                                <h3 className="font-bold text-base text-gray-900 dark:text-gray-100 mb-1">{tool.name}</h3>
                                                                <p className="text-gray-700 dark:text-gray-300 text-sm leading-relaxed">
                                                                    {tool.description || 'No description provided.'}
                                                                </p>
                                                            </div>

                                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white dark:bg-[#111827] p-3 rounded-lg border dark:border-white/10">
                                                                <div>
                                                                    <div className="text-[11px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-0.5">Category</div>
                                                                    <div className="text-sm text-gray-800 dark:text-gray-200 font-medium">{tool.category}</div>
                                                                </div>
                                                                <div>
                                                                    <div className="text-[11px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-0.5 flex items-center gap-1.5">
                                                                        <span>Rate</span>
                                                                        {onOpenPricingModal && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={onOpenPricingModal}
                                                                                className="text-[10px] text-teal-700 dark:text-teal-400 hover:underline cursor-pointer font-normal normal-case inline-flex items-center gap-0.5"
                                                                            >
                                                                                <Icon className="fas fa-info-circle text-[9px]" /> rates
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                    <div className="text-sm font-medium flex items-center gap-1.5">
                                                                        <RateCategoryBadge rate={tool.rate_category} />
                                                                    </div>
                                                                </div>
                                                                <div>
                                                                    <div className="text-[11px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-0.5">Location</div>
                                                                    <div className="text-sm text-gray-800 dark:text-gray-200 font-medium">{tool.location || 'Main Cleanroom'}</div>
                                                                </div>
                                                                <div>
                                                                    <div className="text-[11px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-0.5">System ID</div>
                                                                    <div className="text-sm font-mono text-gray-800 dark:text-gray-200 tabular-nums">#{tool.id}</div>
                                                                </div>
                                                            </div>

                                                            <div className="border dark:border-white/10 rounded-lg p-3 bg-white dark:bg-[#111827]">
                                                                <div className="text-[11px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2 flex items-center justify-between gap-2 flex-wrap">
                                                                    <span className="flex items-center gap-1.5">
                                                                        <Icon className="fas fa-id-badge text-teal-700 dark:text-teal-400" />
                                                                        Tool Responsible Contact Details
                                                                    </span>
                                                                    {isResponsible && onManageLicenses && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => onManageLicenses(tool)}
                                                                            className="btn btn-secondary btn-sm py-1 px-2.5 text-xs normal-case tracking-normal inline-flex items-center gap-1.5"
                                                                        >
                                                                            <Icon className="fas fa-users-cog text-[var(--c3-teal)] text-xs" />
                                                                            <span>Manage Licenses</span>
                                                                        </button>
                                                                    )}
                                                                </div>
                                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                                    <div>
                                                                        <span className="text-[11px] text-gray-400 font-medium uppercase block">Primary Contact</span>
                                                                        <ToolResponsibleBadge responsible={tool.primary_responsible} />
                                                                    </div>
                                                                    {tool.secondary_responsible && (
                                                                        <div>
                                                                            <span className="text-[11px] text-gray-400 font-medium uppercase block">Secondary Contact</span>
                                                                            <ToolResponsibleBadge responsible={tool.secondary_responsible} />
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            </div>

                                                            {isResponsible && (toolPendingReqs.length > 0 || toolPendingBookings.length > 0) && (
                                                                <ToolPendingActionsSection
                                                                    toolPendingReqs={toolPendingReqs}
                                                                    toolPendingBookings={toolPendingBookings}
                                                                    onApproveRequest={onApproveRequest}
                                                                    onRejectRequest={onRejectRequest}
                                                                    onConfirmBooking={onConfirmBooking}
                                                                    onRejectBooking={onRejectBooking}
                                                                />
                                                            )}
                                                        </div>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </React.Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {toolsList.length === 0 && (
                <div className="p-8 text-center text-gray-500 dark:text-gray-400 space-y-2">
                    <Icon className="fas fa-microscope text-2xl opacity-40 block mx-auto" />
                    <p className="text-sm font-medium">No tools found in this section.</p>
                    {hasActiveFilters && onClearFilters && (
                        <button type="button" onClick={onClearFilters} className="btn btn-secondary btn-sm">
                            Clear filters
                        </button>
                    )}
                </div>
            )}
        </section>
    );
};

const ToolList = ({
    tools = [],
    profile,
    onStatusChange,
    onBook,
    onOpenAddModal,
    onApplyTraining,
    pendingRequests = [],
    pendingBookings = [],
    onApproveRequest,
    onRejectRequest,
    onConfirmBooking,
    onRejectBooking,
    onProfileRefresh
}) => {
    const [filterCategory, setFilterCategory] = useState('All');
    const [filterRateCategory, setFilterRateCategory] = useState('All');
    const [filterStatus, setFilterStatus] = useState('All');
    const [filterAccess, setFilterAccess] = useState('all'); // 'all' | 'bookable' | 'pending' | 'needs_access'
    const [isPricingModalOpen, setIsPricingModalOpen] = useState(false);
    const [licenseModalTool, setLicenseModalTool] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [expandedToolId, setExpandedToolId] = useState(null);
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
    const [viewMode, setViewMode] = useState(() => {
        try {
            return localStorage.getItem('mmi_equipment_view') || 'table';
        } catch {
            return 'table';
        }
    });

    const isAdmin = profile?.access_level === 'admin';

    const handleViewModeChange = (mode) => {
        setViewMode(mode);
        try {
            localStorage.setItem('mmi_equipment_view', mode);
        } catch {
            // ignore
        }
    };

    const handleToggleExpand = (id) => {
        setExpandedToolId(prev => (prev === id ? null : id));
    };

    const categories = useMemo(() => {
        const cats = new Set(tools.map(t => t.category).filter(Boolean));
        return ['All', ...Array.from(cats).sort()];
    }, [tools]);

    const pendingRequestsByTool = useMemo(() => {
        const map = {};
        for (const req of pendingRequests) {
            if (!map[req.tool_id]) map[req.tool_id] = [];
            map[req.tool_id].push(req);
        }
        return map;
    }, [pendingRequests]);

    const pendingBookingsByTool = useMemo(() => {
        const map = {};
        for (const b of pendingBookings) {
            if (!map[b.tool_id]) map[b.tool_id] = [];
            map[b.tool_id].push(b);
        }
        return map;
    }, [pendingBookings]);

    const isAuthorized = (t) => getToolAuthorization(t, profile).canBook;

    const isInTraining = (t) => {
        if (!t.license_req || isAuthorized(t)) return false;
        return getToolAccessLevel(profile, t.id, t) === TOOL_ACCESS_LEVELS.LEVEL_1;
    };

    const kpiStats = useMemo(() => {
        let authorizedCount = 0;
        let readyToBookCount = 0;
        let operationalCount = 0;
        let restrictedCount = 0;
        let userPendingCount = 0;

        for (const t of tools) {
            const auth = getToolAuthorization(t, profile).canBook;
            if (auth) authorizedCount++;
            else restrictedCount++;
            if (t.status === 'up') operationalCount++;
            if (auth && t.status === 'up') readyToBookCount++;
            if (isAdmin || isToolResponsibleUser(t, profile)) {
                userPendingCount += (pendingRequestsByTool[t.id]?.length || 0) + (pendingBookingsByTool[t.id]?.length || 0);
            }
        }

        return {
            total: tools.length,
            authorizedCount,
            readyToBookCount,
            operationalCount,
            restrictedCount,
            userPendingCount
        };
    }, [tools, profile, isAdmin, pendingRequestsByTool, pendingBookingsByTool]);

    const filteredTools = tools.filter(t => {
        const matchesCategory = filterCategory === 'All' || t.category === filterCategory;
        const matchesRate = filterRateCategory === 'All' || (t.rate_category || 'A') === filterRateCategory;
        const matchesStatus = filterStatus === 'All' || t.status === filterStatus;
        const q = searchQuery.trim().toLowerCase();
        const matchesSearch = !q ||
            t.name.toLowerCase().includes(q) ||
            t.id.toString().includes(q) ||
            (t.location && t.location.toLowerCase().includes(q)) ||
            (t.description && t.description.toLowerCase().includes(q));

        let matchesAccess = true;
        if (filterAccess === 'bookable') {
            matchesAccess = isAuthorized(t) && t.status === 'up';
        } else if (filterAccess === 'needs_access') {
            matchesAccess = !isAuthorized(t);
        } else if (filterAccess === 'pending') {
            const responsible = isAdmin || isToolResponsibleUser(t, profile);
            const cnt = responsible ? ((pendingRequestsByTool[t.id]?.length || 0) + (pendingBookingsByTool[t.id]?.length || 0)) : 0;
            matchesAccess = cnt > 0;
        }

        return matchesCategory && matchesRate && matchesStatus && matchesSearch && matchesAccess;
    });

    const authorizedTools = filteredTools.filter(isAuthorized);
    const trainingTools = filteredTools.filter(isInTraining);
    const otherTools = filteredTools.filter(t => !isAuthorized(t) && !isInTraining(t));

    const hasActiveFilters = Boolean(
        searchQuery.trim() ||
        filterCategory !== 'All' ||
        filterRateCategory !== 'All' ||
        filterStatus !== 'All' ||
        filterAccess !== 'all'
    );

    const secondaryFilterCount = [
        filterCategory !== 'All',
        filterRateCategory !== 'All',
        filterStatus !== 'All'
    ].filter(Boolean).length;

    const clearAllFilters = () => {
        setSearchQuery('');
        setFilterCategory('All');
        setFilterRateCategory('All');
        setFilterStatus('All');
        setFilterAccess('all');
    };

    return (
        <div className="space-y-4">
            {/* Page Header */}
            <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[var(--c3-teal-soft)] border border-[var(--c3-teal-border)] text-[var(--c3-teal)] flex items-center justify-center shrink-0">
                        <Icon className="fas fa-microscope text-base" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-lg sm:text-xl font-bold text-[var(--c3-ink)] tracking-tight">
                            Equipment List
                        </h1>
                        <p className="text-xs text-[var(--c3-secondary)] mt-0.5">
                            Browse cleanroom and analytical instruments, check availability and access levels, and book or apply for training.
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => setIsPricingModalOpen(true)}
                        className="btn btn-secondary btn-sm flex items-center justify-center gap-1.5 text-xs"
                        title="View official equipment hourly rate table for External, University, and Department users"
                    >
                        <Icon className="fas fa-table text-[var(--c3-teal)]" />
                        <span>Rates &amp; Access Modes</span>
                    </button>
                    {isAdmin && onOpenAddModal && (
                        <>
                            <button
                                type="button"
                                onClick={() => onOpenAddModal('bulk')}
                                className="btn btn-secondary btn-sm flex items-center justify-center gap-1.5 text-xs"
                                title="Import equipment from CSV file"
                            >
                                <Icon className="fas fa-file-csv" />
                                <span>Import CSV</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => onOpenAddModal('single')}
                                className="btn btn-primary btn-sm flex items-center justify-center gap-1.5 text-xs"
                            >
                                <Icon className="fas fa-plus" />
                                <span>Add Equipment</span>
                            </button>
                        </>
                    )}
                </div>
            </header>

            {/* Unified Concept 3 KPI Summary Strip */}
            <div className="card grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--c3-divider)] overflow-hidden">
                <button
                    type="button"
                    aria-pressed={filterStatus === 'All' && filterAccess === 'all'}
                    onClick={() => { setFilterStatus('All'); setFilterAccess('all'); }}
                    className={`px-4 py-3 text-left transition-colors cursor-pointer ${
                        filterStatus === 'All' && filterAccess === 'all'
                            ? 'bg-[var(--c3-teal-tint)] shadow-[inset_0_-2px_0_var(--c3-teal)]'
                            : 'hover:bg-[var(--c3-surface-muted)]/50'
                    }`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--c3-muted)]">All Instruments</span>
                        <Icon className="fas fa-microscope text-[var(--c3-teal)] text-xs" />
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                        <span className="text-xl font-bold text-[var(--c3-ink)] font-mono tabular-nums">{kpiStats.total}</span>
                        <span className="text-[11px] text-[var(--c3-secondary)] tabular-nums">
                            {kpiStats.authorizedCount} authorized
                        </span>
                    </div>
                </button>

                <button
                    type="button"
                    aria-pressed={filterAccess === 'bookable'}
                    onClick={() => setFilterAccess(prev => prev === 'bookable' ? 'all' : 'bookable')}
                    className={`px-4 py-3 text-left transition-colors cursor-pointer ${
                        filterAccess === 'bookable'
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/30 shadow-[inset_0_-2px_0_#10b981]'
                            : 'hover:bg-[var(--c3-surface-muted)]/50'
                    }`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--c3-muted)]">Ready to Book</span>
                        <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                        <span className="text-xl font-bold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                            {kpiStats.readyToBookCount}
                        </span>
                        <span className="text-[11px] text-[var(--c3-secondary)]">
                            {filterAccess === 'bookable' ? 'Filtered' : 'Available now'}
                        </span>
                    </div>
                </button>

                <button
                    type="button"
                    aria-pressed={filterStatus === 'up'}
                    onClick={() => setFilterStatus(prev => prev === 'up' ? 'All' : 'up')}
                    className={`px-4 py-3 text-left transition-colors cursor-pointer ${
                        filterStatus === 'up'
                            ? 'bg-[var(--c3-teal-tint)] shadow-[inset_0_-2px_0_var(--c3-teal)]'
                            : 'hover:bg-[var(--c3-surface-muted)]/50'
                    }`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--c3-muted)]">Operational (Up)</span>
                        <Icon className="fas fa-bolt text-teal-600 dark:text-teal-400 text-xs" />
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                        <span className="text-xl font-bold text-[var(--c3-ink)] font-mono tabular-nums">
                            {kpiStats.operationalCount}
                        </span>
                        <span className="text-[11px] text-[var(--c3-secondary)] tabular-nums">
                            / {kpiStats.total} up
                        </span>
                    </div>
                </button>

                {kpiStats.userPendingCount > 0 ? (
                    <button
                        type="button"
                        aria-pressed={filterAccess === 'pending'}
                        onClick={() => setFilterAccess(prev => prev === 'pending' ? 'all' : 'pending')}
                        className={`px-4 py-3 text-left transition-colors cursor-pointer ${
                            filterAccess === 'pending'
                                ? 'bg-amber-50/70 dark:bg-amber-950/30 shadow-[inset_0_-2px_0_#f59e0b]'
                                : 'hover:bg-[var(--c3-surface-muted)]/50'
                        }`}
                    >
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--c3-muted)]">Pending Approvals</span>
                            <Icon className="fas fa-bell text-amber-500 text-xs" />
                        </div>
                        <div className="mt-1 flex items-baseline gap-2">
                            <span className="text-xl font-bold text-amber-600 dark:text-amber-400 font-mono tabular-nums">
                                {kpiStats.userPendingCount}
                            </span>
                            <span className="text-[11px] text-[var(--c3-secondary)]">
                                {filterAccess === 'pending' ? 'Filtered' : 'Needs review'}
                            </span>
                        </div>
                    </button>
                ) : (
                    <button
                        type="button"
                        aria-pressed={filterAccess === 'needs_access'}
                        onClick={() => setFilterAccess(prev => prev === 'needs_access' ? 'all' : 'needs_access')}
                        className={`px-4 py-3 text-left transition-colors cursor-pointer ${
                            filterAccess === 'needs_access'
                                ? 'bg-purple-50/70 dark:bg-purple-950/30 shadow-[inset_0_-2px_0_#a855f7]'
                                : 'hover:bg-[var(--c3-surface-muted)]/50'
                        }`}
                    >
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--c3-muted)]">Training / Restricted</span>
                            <Icon className="fas fa-graduation-cap text-purple-500 text-xs" />
                        </div>
                        <div className="mt-1 flex items-baseline gap-2">
                            <span className="text-xl font-bold text-[var(--c3-ink)] font-mono tabular-nums">
                                {kpiStats.restrictedCount}
                            </span>
                            <span className="text-[11px] text-[var(--c3-secondary)]">
                                {filterAccess === 'needs_access' ? 'Filtered' : 'License required'}
                            </span>
                        </div>
                    </button>
                )}
            </div>

            {/* Search, Filter & View-Mode Toolbar */}
            <section aria-label="Equipment filters" className="card p-3.5 sm:p-4 space-y-3 relative">
                <div className="flex flex-col md:flex-row gap-2.5 items-stretch md:items-center justify-between">
                    <div className="flex-1 relative min-w-0">
                        <Icon className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-[var(--c3-muted)] text-xs pointer-events-none" />
                        <input
                            aria-label="Search equipment"
                            type="search"
                            placeholder="Search equipment name, ID, location, or description..."
                            className="input-field pl-9 pr-10"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                aria-label="Clear search"
                                className="w-9 h-9 flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-[var(--c3-muted)] hover:text-[var(--c3-ink)] cursor-pointer"
                            >
                                <Icon className="fas fa-times text-xs" />
                            </button>
                        )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                        <select
                            aria-label="Filter by status"
                            value={filterStatus}
                            onChange={(e) => setFilterStatus(e.target.value)}
                            className="select-input hidden md:block"
                        >
                            <option value="All">All Statuses</option>
                            <option value="up">Available (Up)</option>
                            <option value="service">Under maintenance</option>
                            <option value="down">Unavailable (Down)</option>
                        </select>

                        <button
                            type="button"
                            onClick={() => setMobileFiltersOpen(prev => !prev)}
                            aria-expanded={mobileFiltersOpen}
                            className="md:hidden btn btn-secondary btn-sm flex items-center justify-between gap-2 w-full"
                        >
                            <span className="flex items-center gap-1.5">
                                <Icon className="fas fa-sliders-h text-xs" />
                                <span>Category &amp; Rate Filters</span>
                                {secondaryFilterCount > 0 && (
                                    <span className="bg-[var(--c3-teal)] text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                                        {secondaryFilterCount}
                                    </span>
                                )}
                            </span>
                            <Icon className={`fas ${mobileFiltersOpen ? 'fa-chevron-up' : 'fa-chevron-down'} text-xs`} />
                        </button>

                        {/* Desktop View Mode Toggle (Grid vs Table) */}
                        <div className="hidden lg:inline-flex items-center rounded-lg border border-[var(--c3-border)] p-0.5 bg-[var(--c3-surface-muted)]">
                            <button
                                type="button"
                                aria-pressed={viewMode === 'table'}
                                onClick={() => handleViewModeChange('table')}
                                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 cursor-pointer ${
                                    viewMode === 'table'
                                        ? 'bg-[var(--c3-teal)] text-white shadow-2xs'
                                        : 'text-[var(--c3-secondary)] hover:text-[var(--c3-ink)]'
                                }`}
                                title="Table View"
                            >
                                <Icon className="fas fa-list" />
                                <span>Table</span>
                            </button>
                            <button
                                type="button"
                                aria-pressed={viewMode === 'grid'}
                                onClick={() => handleViewModeChange('grid')}
                                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 cursor-pointer ${
                                    viewMode === 'grid'
                                        ? 'bg-[var(--c3-teal)] text-white shadow-2xs'
                                        : 'text-[var(--c3-secondary)] hover:text-[var(--c3-ink)]'
                                }`}
                                title="Grid View"
                            >
                                <Icon className="fas fa-th-large" />
                                <span>Grid</span>
                            </button>
                        </div>
                    </div>
                </div>

                {/* Collapsible Secondary Filters on Mobile (< md), Always Visible on md+ */}
                <div className={`${mobileFiltersOpen ? 'block' : 'hidden'} md:block space-y-2.5 pt-2.5 border-t border-[var(--c3-border)]`}>
                    <div className="md:hidden">
                        <label htmlFor="mobile-tool-status-filter" className="block text-xs font-semibold text-[var(--c3-secondary)] mb-1">
                            Operational status
                        </label>
                        <select
                            id="mobile-tool-status-filter"
                            value={filterStatus}
                            onChange={(e) => setFilterStatus(e.target.value)}
                            className="select-input w-full"
                        >
                            <option value="All">All Statuses</option>
                            <option value="up">Available (Up)</option>
                            <option value="service">Under maintenance</option>
                            <option value="down">Unavailable (Down)</option>
                        </select>
                    </div>

                    {/* Horizontal Category Filter Chips */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 min-w-0 max-w-full snap-x snap-proximity">
                        {categories.map(c => {
                            const count = c === 'All'
                                ? tools.length
                                : tools.filter(t => t.category === c).length;
                            const isSelected = filterCategory === c;
                            return (
                                <button
                                    key={c}
                                    type="button"
                                    aria-pressed={isSelected}
                                    onClick={() => setFilterCategory(c)}
                                    className={`min-h-[40px] sm:min-h-[30px] snap-start px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer border ${
                                        isSelected
                                            ? 'bg-[var(--c3-teal)] border-[var(--c3-teal)] text-white shadow-2xs'
                                            : 'bg-[var(--c3-surface-muted)]/70 border-[var(--c3-border)] text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)] hover:text-[var(--c3-ink)]'
                                    }`}
                                >
                                    <span>{c}</span>
                                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full tabular-nums ${isSelected ? 'bg-white/20 text-white' : 'bg-[var(--c3-surface)] text-[var(--c3-muted)]'}`}>
                                        {count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Horizontal Rate Category Filter Chips */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 min-w-0 max-w-full snap-x snap-proximity">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--c3-muted)] mr-1 shrink-0">Rate:</span>
                        {['All', 'A', 'B', 'C', 'D'].map(rate => {
                            const count = rate === 'All'
                                ? (filterCategory === 'All' ? tools.length : tools.filter(t => t.category === filterCategory).length)
                                : (filterCategory === 'All'
                                    ? tools.filter(t => (t.rate_category || 'A') === rate).length
                                    : tools.filter(t => t.category === filterCategory && (t.rate_category || 'A') === rate).length);
                            const isSelected = filterRateCategory === rate;
                            return (
                                <button
                                    key={rate}
                                    type="button"
                                    aria-pressed={isSelected}
                                    onClick={() => setFilterRateCategory(rate)}
                                    className={`min-h-[40px] sm:min-h-[30px] snap-start px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer border ${
                                        isSelected
                                            ? 'bg-[var(--c3-teal)] border-[var(--c3-teal)] text-white shadow-2xs'
                                            : 'bg-[var(--c3-surface-muted)]/70 border-[var(--c3-border)] text-[var(--c3-secondary)] hover:bg-[var(--c3-teal-tint)] hover:text-[var(--c3-ink)]'
                                    }`}
                                >
                                    <span>{rate === 'All' ? 'All Rates' : `Rate ${rate}`}</span>
                                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full tabular-nums ${isSelected ? 'bg-white/20 text-white' : 'bg-[var(--c3-surface)] text-[var(--c3-muted)]'}`}>
                                        {count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Live Result Count & Active Filter Chips */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--c3-border)] text-xs text-[var(--c3-muted)]">
                    <span role="status" className="tabular-nums font-medium">
                        Showing <strong className="text-[var(--c3-ink)]">{filteredTools.length}</strong> of {tools.length} instruments
                    </span>
                    {hasActiveFilters && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            {filterCategory !== 'All' && (
                                <button
                                    type="button"
                                    onClick={() => setFilterCategory('All')}
                                    className="inline-flex items-center gap-1 min-h-[28px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 cursor-pointer"
                                >
                                    <span>Category: {filterCategory}</span>
                                    <Icon className="fas fa-times text-[10px]" />
                                </button>
                            )}
                            {filterRateCategory !== 'All' && (
                                <button
                                    type="button"
                                    onClick={() => setFilterRateCategory('All')}
                                    className="inline-flex items-center gap-1 min-h-[28px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 cursor-pointer"
                                >
                                    <span>Rate: {filterRateCategory}</span>
                                    <Icon className="fas fa-times text-[10px]" />
                                </button>
                            )}
                            {filterStatus !== 'All' && (
                                <button
                                    type="button"
                                    onClick={() => setFilterStatus('All')}
                                    className="inline-flex items-center gap-1 min-h-[28px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 cursor-pointer"
                                >
                                    <span>Status: {filterStatus}</span>
                                    <Icon className="fas fa-times text-[10px]" />
                                </button>
                            )}
                            {filterAccess !== 'all' && (
                                <button
                                    type="button"
                                    onClick={() => setFilterAccess('all')}
                                    className="inline-flex items-center gap-1 min-h-[28px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 cursor-pointer"
                                >
                                    <span>Filter: {filterAccess === 'bookable' ? 'Ready to Book' : filterAccess === 'pending' ? 'Pending Approvals' : 'Restricted'}</span>
                                    <Icon className="fas fa-times text-[10px]" />
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={clearAllFilters}
                                className="text-teal-700 dark:text-teal-400 hover:underline font-semibold ml-1 cursor-pointer"
                            >
                                Clear filters
                            </button>
                        </div>
                    )}
                </div>
            </section>

            <ToolSection
                toolsList={authorizedTools}
                title="My Authorized Equipment"
                accentIcon="fa-check-circle"
                accentClass="text-emerald-600 dark:text-emerald-400"
                profile={profile}
                viewMode={viewMode}
                onStatusChange={onStatusChange}
                onBook={onBook}
                onApply={onApplyTraining}
                expandedToolId={expandedToolId}
                onToggleExpand={handleToggleExpand}
                pendingRequestsByTool={pendingRequestsByTool}
                pendingBookingsByTool={pendingBookingsByTool}
                onApproveRequest={onApproveRequest}
                onRejectRequest={onRejectRequest}
                onConfirmBooking={onConfirmBooking}
                onRejectBooking={onRejectBooking}
                onManageLicenses={setLicenseModalTool}
                onOpenPricingModal={() => setIsPricingModalOpen(true)}
                hasActiveFilters={hasActiveFilters}
                onClearFilters={clearAllFilters}
            />

            {trainingTools.length > 0 && (
                <ToolSection
                    toolsList={trainingTools}
                    title="Equipment In Training (Level I)"
                    accentIcon="fa-user-graduate"
                    accentClass="text-amber-600 dark:text-amber-400"
                    profile={profile}
                    viewMode={viewMode}
                    onStatusChange={onStatusChange}
                    onBook={onBook}
                    onApply={onApplyTraining}
                    expandedToolId={expandedToolId}
                    onToggleExpand={handleToggleExpand}
                    pendingRequestsByTool={pendingRequestsByTool}
                    pendingBookingsByTool={pendingBookingsByTool}
                    onApproveRequest={onApproveRequest}
                    onRejectRequest={onRejectRequest}
                    onConfirmBooking={onConfirmBooking}
                    onRejectBooking={onRejectBooking}
                    onManageLicenses={setLicenseModalTool}
                    onOpenPricingModal={() => setIsPricingModalOpen(true)}
                />
            )}

            {otherTools.length > 0 && (
                <ToolSection
                    toolsList={otherTools}
                    title="Other Available Equipment"
                    accentIcon="fa-layer-group"
                    accentClass="text-gray-500 dark:text-gray-400"
                    profile={profile}
                    viewMode={viewMode}
                    onStatusChange={onStatusChange}
                    onBook={onBook}
                    onApply={onApplyTraining}
                    expandedToolId={expandedToolId}
                    onToggleExpand={handleToggleExpand}
                    pendingRequestsByTool={pendingRequestsByTool}
                    pendingBookingsByTool={pendingBookingsByTool}
                    onApproveRequest={onApproveRequest}
                    onRejectRequest={onRejectRequest}
                    onConfirmBooking={onConfirmBooking}
                    onRejectBooking={onRejectBooking}
                    onManageLicenses={setLicenseModalTool}
                    onOpenPricingModal={() => setIsPricingModalOpen(true)}
                />
            )}

            {/* Rate & Pricing Guide Modal */}
            <RatePricingModal
                isOpen={isPricingModalOpen}
                onClose={() => setIsPricingModalOpen(false)}
            />

            {/* Manage User Licenses Modal (Tool Responsible / Admin) */}
            <ToolLicensesModal
                isOpen={Boolean(licenseModalTool)}
                tool={licenseModalTool}
                onClose={() => setLicenseModalTool(null)}
                onLicenseUpdated={(updatedUserId) => {
                    if (profile?.id && updatedUserId === profile.id && onProfileRefresh) {
                        onProfileRefresh({ background: true });
                    }
                }}
            />
        </div>
    );
};

export default ToolList;
