// Generated from the complete repository migration chain. Run npm run types:generate.
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export interface booking_external_mappings {
 id: string;
 tool_id: number;
 booking_id: number | null;
 external_id: string;
 origin: string;
 service_id: string | null;
 service_name: string | null;
 booker_email: string | null;
 updated_at: string;
}
export interface bookings {
 id: number;
 tool_id: number;
 tool_name: string;
 user_id: string;
 user_name: string;
 project: string;
 date: string;
 time: string;
 end_time: string;
 created_at: string;
 starts_at: string;
 ends_at: string;
 status: string;
 confirmed_by: string | null;
 confirmed_at: string | null;
}
export interface cancellation_events {
 id: string;
 booking_id: number | null;
 tool_id: number;
 user_id: string;
 cancelled_by: string;
 tool_name: string;
 date: string;
 time: string;
 end_time: string;
 notified: boolean;
 notified_at: string | null;
 created_at: string;
 notify_licensed: boolean;
 event_type: string;
}
export interface email_logs {
 id: string;
 sender_id: string;
 recipient_email: string;
 booking_id: number | null;
 created_at: string;
}
export interface inventory_items {
 id: number;
 name: string;
 major_category: string;
 subcategory: string;
 description: string | null;
 unit: string;
 default_container_size: number | null;
 min_stock_threshold: number;
 cas_number: string | null;
 ghs_hazards: string[];
 storage_condition: string;
 sds_url: string | null;
 product_url: string | null;
 supplier: string | null;
 requires_approval: boolean;
 is_returnable: boolean;
 specs: Json;
 primary_responsible_id: string | null;
 secondary_responsible_id: string | null;
 is_archived: boolean;
 created_at: string;
 updated_at: string;
}
export interface inventory_lots {
 id: number;
 item_id: number;
 lot_number: string | null;
 box_code: string | null;
 part_number: string | null;
 status: string;
 quantity_remaining: number;
 quantity_initial: number | null;
 reserve_quantity: number;
 storage_location: string | null;
 funding_project: string | null;
 owner_label: string | null;
 purchased_at: string | null;
 opened_at: string | null;
 expires_at: string | null;
 checked_out_by: string | null;
 checked_out_at: string | null;
 checked_out_project: string | null;
 expected_return_date: string | null;
 lot_specs: Json;
 notes: string | null;
 created_at: string;
 updated_at: string;
}
export interface inventory_requests {
 id: number;
 item_id: number;
 lot_id: number | null;
 user_id: string;
 request_type: string;
 requested_quantity: number;
 project: string;
 expected_return_date: string | null;
 notes: string | null;
 status: string;
 reviewed_by: string | null;
 reviewed_at: string | null;
 review_notes: string | null;
 created_at: string;
}
export interface inventory_transactions {
 id: number;
 item_id: number;
 lot_id: number;
 action: string;
 quantity_delta: number;
 balance_after: number;
 unit: string;
 user_id: string | null;
 performed_by: string | null;
 project: string;
 booking_id: number | null;
 notes: string | null;
 created_at: string;
}
export interface legacy_license_references {
 user_id: string;
 tool_key: string;
 access_level: string;
 recorded_at: string;
}
export interface ms_bookings_staff_mappings {
 tool_id: number;
 user_email: string;
 external_staff_id: string;
 updated_at: string;
}
export interface ms_bookings_sync_queue {
 id: string;
 tool_id: number;
 booking_id: number | null;
 action: string;
 external_id: string | null;
 payload: Json;
 status: string;
 attempts: number;
 available_at: string;
 lease: string | null;
 last_error: string | null;
 created_at: string;
 synced_at: string | null;
}
export interface notification_deliveries {
 id: string;
 event_id: string;
 recipient_id: string;
 email: string;
 status: string;
 attempts: number;
 available_at: string;
 lease: string | null;
 last_error: string | null;
 sent_at: string | null;
}
export interface profiles {
 id: string;
 first_name: string | null;
 last_name: string | null;
 access_level: string;
 is_approved: boolean;
 licenses: Json;
 projects: string[];
 updated_at: string;
 email: string | null;
 phone: string | null;
 job_title: string | null;
 is_super_admin: boolean;
 is_inventory_admin: boolean;
}
export interface slot_watches {
 id: number;
 user_id: string;
 tool_id: number;
 watch_date: string;
 created_at: string;
}
export interface tools {
 id: number;
 name: string;
 category: string;
 status: string;
 location: string | null;
 license_req: boolean;
 description: string | null;
 image_url: string | null;
 created_at: string | null;
 primary_responsible_id: string | null;
 secondary_responsible_id: string | null;
 rate_category: string;
 ms_bookings_email: string | null;
 ms_bookings_service_id: string | null;
 ms_bookings_sync_enabled: boolean;
 max_hours_per_booking: number | null;
 max_advance_days: number | null;
 cooldown_minutes: number | null;
 turnaround_minutes: number | null;
}
export interface training_requests {
 id: number;
 tool_id: number;
 tool_name: string;
 user_id: string;
 user_name: string;
 user_email: string | null;
 description: string;
 preferred_date: string;
 status: string;
 reviewed_by: string | null;
 reviewed_at: string | null;
 notes: string | null;
 created_at: string;
}
export interface user_calendar_tokens {
 user_id: string;
 token_hash: string;
 created_at: string;
}
export interface user_invitations {
 id: string;
 email: string;
 token_hash: string;
 first_name: string | null;
 last_name: string | null;
 job_title: string | null;
 projects: string[];
 invited_by: string;
 invited_user_id: string | null;
 status: string;
 expires_at: string;
 last_sent_at: string;
 accepted_at: string | null;
 created_at: string;
}
export interface user_tool_licenses {
 user_id: string;
 tool_id: number;
 level: string;
 granted_at: string;
 expires_at: string | null;
 granted_by: string | null;
 updated_at: string;
}
export interface RpcArgs {
 cancel_booking_group: {p_ids: number[]; p_notify_users: boolean};
 checkout_inventory_lot: {p_lot_id: number; p_project: string; p_expected_return_date: string; p_notes: string};
 create_bookings: {p_ranges: Json};
 edit_profile_assignment: {p_user_id: string; p_kind: string; p_value: string; p_add: boolean};
 get_invitation_by_token: {p_token_hash: string};
 restock_inventory_lot: {p_lot_id: number; p_quantity_delta: number; p_reserve_delta: number; p_notes: string};
 return_inventory_lot: {p_lot_id: number; p_quantity_remaining: number; p_mark_depleted: boolean; p_notes: string};
 review_inventory_request: {p_request_id: number; p_approve: boolean; p_review_notes: string};
 revoke_user_invitation: {p_invitation_id: string};
 set_user_access_level: {p_user_id: string; p_access_level: string};
 submit_inventory_request: {p_item_id: number; p_lot_id: number; p_request_type: string; p_quantity: number; p_project: string; p_expected_return_date: string; p_notes: string};
 update_booking_group: {p_old_ids: number[]; p_date: string; p_start_time: string; p_end_time: string; p_project: string};
 withdraw_inventory_lot: {p_lot_id: number; p_quantity: number; p_project: string; p_booking_id: number; p_notes: string; p_from_reserve: boolean};
}
