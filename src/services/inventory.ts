import { supabase } from '../supabaseClient';
import type {
  RpcArgs,
  inventory_items,
  inventory_lots,
  inventory_requests,
  inventory_transactions,
  Json,
} from '../types/database';

export interface InventoryProfileSummary {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  access_level?: string;
  is_inventory_admin?: boolean;
}

export interface InventoryLotWithRelations extends inventory_lots {
  holder?: InventoryProfileSummary | null;
}

export interface InventoryItemWithRelations extends inventory_items {
  lots: InventoryLotWithRelations[];
  primary_responsible?: InventoryProfileSummary | null;
  secondary_responsible?: InventoryProfileSummary | null;
}

export interface InventoryTransactionWithRelations extends inventory_transactions {
  item?: { id: number; name: string; major_category: string; subcategory: string; unit: string } | null;
  lot?: { id: number; lot_number: string | null; box_code: string | null; part_number: string | null } | null;
  user?: InventoryProfileSummary | null;
  actor?: InventoryProfileSummary | null;
}

export interface InventoryRequestWithRelations extends inventory_requests {
  item?: { id: number; name: string; major_category: string; unit: string } | null;
  lot?: { id: number; lot_number: string | null; box_code: string | null } | null;
  requester?: InventoryProfileSummary | null;
  reviewer?: InventoryProfileSummary | null;
}

async function rpcCommand<N extends keyof RpcArgs, R>(name: N, args: RpcArgs[N]): Promise<R> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as R;
}

export async function fetchInventoryCatalog(): Promise<{
  items: InventoryItemWithRelations[];
  profiles: InventoryProfileSummary[];
}> {
  const [itemsRes, lotsRes, profilesRes] = await Promise.all([
    supabase
      .from('inventory_items')
      .select('*')
      .eq('is_archived', false)
      .order('major_category', { ascending: true })
      .order('subcategory', { ascending: true })
      .order('name', { ascending: true }),
    supabase
      .from('inventory_lots')
      .select('*')
      .order('expires_at', { ascending: true, nullsFirst: false })
      .order('id', { ascending: true }),
    supabase
      .from('profiles')
      .select('id, first_name, last_name, email, phone, job_title, access_level, is_inventory_admin')
      .order('last_name', { ascending: true }),
  ]);

  if (itemsRes.error) throw itemsRes.error;
  if (lotsRes.error) throw lotsRes.error;
  if (profilesRes.error) throw profilesRes.error;

  const profiles = (profilesRes.data || []) as InventoryProfileSummary[];
  const profileMap = new Map<string, InventoryProfileSummary>(profiles.map((p) => [p.id, p]));

  const lotsByItem = new Map<number, InventoryLotWithRelations[]>();
  for (const rawLot of (lotsRes.data || []) as inventory_lots[]) {
    const lot: InventoryLotWithRelations = {
      ...rawLot,
      holder: rawLot.checked_out_by ? profileMap.get(rawLot.checked_out_by) || null : null,
    };
    const arr = lotsByItem.get(lot.item_id) || [];
    arr.push(lot);
    lotsByItem.set(lot.item_id, arr);
  }

  const items: InventoryItemWithRelations[] = ((itemsRes.data || []) as inventory_items[]).map((item) => ({
    ...item,
    lots: lotsByItem.get(item.id) || [],
    primary_responsible: item.primary_responsible_id ? profileMap.get(item.primary_responsible_id) || null : null,
    secondary_responsible: item.secondary_responsible_id ? profileMap.get(item.secondary_responsible_id) || null : null,
  }));

  return { items, profiles };
}

export async function fetchInventoryTransactions(options: {
  itemId?: number;
  lotId?: number;
  userId?: string;
  limit?: number;
  offset?: number;
} = {}): Promise<InventoryTransactionWithRelations[]> {
  const { itemId, lotId, userId, limit = 100, offset = 0 } = options;
  let query = supabase
    .from('inventory_transactions')
    .select(
      '*, item:inventory_items(id, name, major_category, subcategory, unit), lot:inventory_lots(id, lot_number, box_code, part_number), user:profiles!inventory_transactions_user_id_fkey(id, first_name, last_name, email, phone, job_title), actor:profiles!inventory_transactions_performed_by_fkey(id, first_name, last_name, email, phone, job_title)'
    )
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (itemId !== undefined) query = query.eq('item_id', itemId);
  if (lotId !== undefined) query = query.eq('lot_id', lotId);
  if (userId !== undefined) query = query.eq('user_id', userId);

  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as InventoryTransactionWithRelations[];
}

export async function fetchInventoryRequests(statusFilter?: string): Promise<InventoryRequestWithRelations[]> {
  let query = supabase
    .from('inventory_requests')
    .select(
      '*, item:inventory_items(id, name, major_category, unit), lot:inventory_lots(id, lot_number, box_code), requester:profiles!inventory_requests_user_id_fkey(id, first_name, last_name, email, phone, job_title), reviewer:profiles!inventory_requests_reviewed_by_fkey(id, first_name, last_name, email, phone, job_title)'
    )
    .order('created_at', { ascending: false });

  if (statusFilter && statusFilter !== 'all') {
    query = query.eq('status', statusFilter);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as InventoryRequestWithRelations[];
}

export const withdrawLot = (params: {
  lotId: number;
  quantity: number;
  project?: string;
  bookingId?: number | null;
  notes?: string;
  fromReserve?: boolean;
}): Promise<inventory_lots> =>
  rpcCommand('withdraw_inventory_lot', {
    p_lot_id: params.lotId,
    p_quantity: params.quantity,
    p_project: params.project?.trim() || 'General',
    p_booking_id: (params.bookingId ?? null) as unknown as number,
    p_notes: (params.notes?.trim() || null) as unknown as string,
    p_from_reserve: Boolean(params.fromReserve),
  });

export const checkoutLot = (params: {
  lotId: number;
  project?: string;
  expectedReturnDate?: string | null;
  notes?: string;
}): Promise<inventory_lots> =>
  rpcCommand('checkout_inventory_lot', {
    p_lot_id: params.lotId,
    p_project: params.project?.trim() || 'General',
    p_expected_return_date: (params.expectedReturnDate || null) as unknown as string,
    p_notes: (params.notes?.trim() || null) as unknown as string,
  });

export const returnLot = (params: {
  lotId: number;
  quantityRemaining?: number | null;
  markDepleted?: boolean;
  notes?: string;
}): Promise<inventory_lots> =>
  rpcCommand('return_inventory_lot', {
    p_lot_id: params.lotId,
    p_quantity_remaining: (params.quantityRemaining ?? null) as unknown as number,
    p_mark_depleted: Boolean(params.markDepleted),
    p_notes: (params.notes?.trim() || null) as unknown as string,
  });

export const restockLot = (params: {
  lotId: number;
  quantityDelta?: number;
  reserveDelta?: number;
  notes?: string;
}): Promise<inventory_lots> =>
  rpcCommand('restock_inventory_lot', {
    p_lot_id: params.lotId,
    p_quantity_delta: params.quantityDelta ?? 0,
    p_reserve_delta: params.reserveDelta ?? 0,
    p_notes: (params.notes?.trim() || null) as unknown as string,
  });

export const submitInventoryRequest = (params: {
  itemId: number;
  lotId?: number | null;
  requestType: 'withdraw' | 'checkout';
  quantity: number;
  project?: string;
  expectedReturnDate?: string | null;
  notes?: string;
}): Promise<inventory_requests> =>
  rpcCommand('submit_inventory_request', {
    p_item_id: params.itemId,
    p_lot_id: (params.lotId ?? null) as unknown as number,
    p_request_type: params.requestType,
    p_quantity: params.quantity,
    p_project: params.project?.trim() || 'General',
    p_expected_return_date: (params.expectedReturnDate || null) as unknown as string,
    p_notes: (params.notes?.trim() || null) as unknown as string,
  });

export const reviewInventoryRequest = (params: {
  requestId: number;
  approve: boolean;
  reviewNotes?: string;
}): Promise<inventory_requests> =>
  rpcCommand('review_inventory_request', {
    p_request_id: params.requestId,
    p_approve: params.approve,
    p_review_notes: (params.reviewNotes?.trim() || null) as unknown as string,
  });

export async function cancelInventoryRequest(requestId: number): Promise<inventory_requests> {
  const { data, error } = await supabase
    .from('inventory_requests')
    .update({ status: 'cancelled' })
    .eq('id', requestId)
    .eq('status', 'pending')
    .select()
    .single();
  if (error) throw error;
  return data as inventory_requests;
}

export type InventoryItemInput = {
  name: string;
  major_category: string;
  subcategory: string;
  description?: string | null;
  unit: string;
  default_container_size?: number | null;
  min_stock_threshold?: number;
  cas_number?: string | null;
  ghs_hazards?: string[];
  storage_condition?: string;
  sds_url?: string | null;
  product_url?: string | null;
  supplier?: string | null;
  requires_approval?: boolean;
  is_returnable?: boolean;
  specs?: Json;
  primary_responsible_id?: string | null;
  secondary_responsible_id?: string | null;
};

export async function createInventoryItem(input: InventoryItemInput): Promise<inventory_items> {
  const { data, error } = await supabase
    .from('inventory_items')
    .insert({
      ...input,
      ghs_hazards: input.ghs_hazards || [],
      specs: input.specs || {},
    })
    .select()
    .single();
  if (error) throw error;
  return data as inventory_items;
}

export async function updateInventoryItem(
  itemId: number,
  updates: Partial<InventoryItemInput> & { is_archived?: boolean }
): Promise<inventory_items> {
  const { data, error } = await supabase
    .from('inventory_items')
    .update(updates)
    .eq('id', itemId)
    .select()
    .single();
  if (error) throw error;
  return data as inventory_items;
}

export async function archiveInventoryItem(itemId: number): Promise<inventory_items> {
  return updateInventoryItem(itemId, { is_archived: true });
}

export type InventoryLotInput = {
  item_id: number;
  lot_number?: string | null;
  box_code?: string | null;
  part_number?: string | null;
  status?: string;
  quantity_remaining: number;
  quantity_initial?: number | null;
  reserve_quantity?: number;
  storage_location?: string | null;
  funding_project?: string | null;
  owner_label?: string | null;
  purchased_at?: string | null;
  opened_at?: string | null;
  expires_at?: string | null;
  lot_specs?: Json;
  notes?: string | null;
};

export async function createInventoryLot(input: InventoryLotInput): Promise<inventory_lots> {
  const { data, error } = await supabase
    .from('inventory_lots')
    .insert({
      ...input,
      lot_specs: input.lot_specs || {},
    })
    .select()
    .single();
  if (error) throw error;
  return data as inventory_lots;
}

export async function updateInventoryLot(
  lotId: number,
  updates: Partial<Omit<InventoryLotInput, 'item_id'>>
): Promise<inventory_lots> {
  const { data, error } = await supabase
    .from('inventory_lots')
    .update(updates)
    .eq('id', lotId)
    .select()
    .single();
  if (error) throw error;
  return data as inventory_lots;
}

export async function bulkImportInventory(
  records: Array<{ item: InventoryItemInput; lot: Omit<InventoryLotInput, 'item_id'> }>,
  existingItems: InventoryItemWithRelations[] = []
): Promise<{ createdItems: number; createdLots: number }> {
  const itemKeyMap = new Map<string, number>();
  for (const existing of existingItems) {
    const key = `${existing.major_category}::${existing.subcategory.toLowerCase()}::${existing.name.trim().toLowerCase()}`;
    itemKeyMap.set(key, existing.id);
  }

  let createdItems = 0;
  let createdLots = 0;

  for (const entry of records) {
    const key = `${entry.item.major_category}::${entry.item.subcategory.toLowerCase()}::${entry.item.name.trim().toLowerCase()}`;
    let itemId = itemKeyMap.get(key);
    if (!itemId) {
      const created = await createInventoryItem(entry.item);
      itemId = created.id;
      itemKeyMap.set(key, itemId);
      createdItems++;
    }
    await createInventoryLot({
      ...entry.lot,
      item_id: itemId,
    });
    createdLots++;
  }

  return { createdItems, createdLots };
}
