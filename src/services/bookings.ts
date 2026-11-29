import { supabase } from '../supabaseClient';
import type { Json, RpcArgs, bookings } from '../types/database';

type Range = Pick<bookings, 'tool_id' | 'project' | 'date' | 'time' | 'end_time'>;

export interface UserToolLicenseRecord {
  user_id: string;
  tool_id: number;
  level: 'level_1' | 'level_2' | 'level_3';
  granted_at: string;
  expires_at: string | null;
  granted_by: string | null;
  updated_at: string;
}

export interface SlotWatchRecord {
  id: number;
  user_id: string;
  tool_id: number;
  watch_date: string;
  created_at: string;
}

export interface FinishEarlyResult {
  booking: bookings;
  cancellation_event_id: string | null;
  released_from: string;
  released_until: string;
}

async function command<N extends keyof RpcArgs>(name: N, args: RpcArgs[N]) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

export const createBookings = (ranges: Range[]): Promise<bookings[]> =>
  command('create_bookings', {
    p_ranges: ranges.map(({ tool_id, project, date, time, end_time }) => ({
      tool_id,
      project,
      date,
      time,
      end_time,
    })),
  });

export const updateBookingGroup = (args: RpcArgs['update_booking_group']): Promise<bookings> =>
  command('update_booking_group', args);

export const cancelBookingGroup = (
  ids: number[],
  notify: boolean,
): Promise<{ cancelled_ids: number[]; event_ids: string[] }> =>
  command('cancel_booking_group', { p_ids: ids, p_notify_users: notify });

export async function finishBookingEarly(
  ids: number[],
  notifyLicensed: boolean,
): Promise<FinishEarlyResult> {
  const { data, error } = await supabase.rpc('finish_booking_early', {
    p_ids: ids,
    p_notify_licensed: notifyLicensed,
  });
  if (error) throw error;
  return data as FinishEarlyResult;
}

export async function fetchUserToolLicenses(userId?: string): Promise<UserToolLicenseRecord[]> {
  let query = supabase
    .from('user_tool_licenses')
    .select('user_id, tool_id, level, granted_at, expires_at, granted_by, updated_at');
  if (userId) {
    query = query.eq('user_id', userId);
  }
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as UserToolLicenseRecord[];
}

export async function setUserToolLicense(args: {
  userId: string;
  toolId: number;
  level: string;
  expiresAt?: string | null;
  useDefaultExpiry?: boolean;
}): Promise<{ licenses: Json; license: UserToolLicenseRecord | null }> {
  const hasExplicitExpiry = args.expiresAt !== undefined || args.useDefaultExpiry !== undefined;
  if (!hasExplicitExpiry) {
    const { data, error } = await supabase.rpc('set_user_tool_license', {
      p_user_id: args.userId,
      p_tool_id: args.toolId,
      p_level: args.level,
    });
    if (error) throw error;
    return data as { licenses: Json; license: UserToolLicenseRecord | null };
  }
  const { data, error } = await supabase.rpc('set_user_tool_license_with_expiry', {
    p_user_id: args.userId,
    p_tool_id: args.toolId,
    p_level: args.level,
    p_expires_at: args.expiresAt ?? null,
    p_use_default_expiry: args.useDefaultExpiry ?? true,
  });
  if (error) throw error;
  return data as { licenses: Json; license: UserToolLicenseRecord | null };
}

export async function recertifyUserToolLicense(
  userId: string,
  toolId: number,
  expiresAt?: string | null,
): Promise<{ license: UserToolLicenseRecord }> {
  const { data, error } = await supabase.rpc('recertify_user_tool_license', {
    p_user_id: userId,
    p_tool_id: toolId,
    p_expires_at: expiresAt ?? null,
  });
  if (error) throw error;
  return data as { license: UserToolLicenseRecord };
}

export async function fetchSlotWatches(
  toolId: number,
  fromDate: string,
  toDate: string,
): Promise<SlotWatchRecord[]> {
  const { data, error } = await supabase
    .from('slot_watches')
    .select('id, user_id, tool_id, watch_date, created_at')
    .eq('tool_id', toolId)
    .gte('watch_date', fromDate)
    .lte('watch_date', toDate);
  if (error) throw error;
  return (data || []) as SlotWatchRecord[];
}

export async function addSlotWatch(
  userId: string,
  toolId: number,
  watchDate: string,
): Promise<SlotWatchRecord> {
  const { data, error } = await supabase
    .from('slot_watches')
    .insert({ user_id: userId, tool_id: toolId, watch_date: watchDate })
    .select('id, user_id, tool_id, watch_date, created_at')
    .single();
  if (error) throw error;
  return data as SlotWatchRecord;
}

export async function removeSlotWatch(
  userId: string,
  toolId: number,
  watchDate: string,
): Promise<void> {
  const { error } = await supabase
    .from('slot_watches')
    .delete()
    .eq('user_id', userId)
    .eq('tool_id', toolId)
    .eq('watch_date', watchDate);
  if (error) throw error;
}

export const bookingError = (error: { code?: string; message?: string }) =>
  error.code === '23P01'
    ? 'That time was just reserved. Refresh availability and choose another time.'
    : error.message || 'Booking request failed.';
