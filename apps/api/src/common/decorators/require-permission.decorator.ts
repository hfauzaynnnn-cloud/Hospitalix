import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'permissions';

export const RequirePermission = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

// All available action-level permissions
export const Permissions = {
  // Reservations
  CREATE_RESERVATION: 'can_create_reservation',
  MODIFY_RESERVATION: 'can_modify_reservation',
  CANCEL_RESERVATION: 'can_cancel_reservation',
  REINSTATE_RESERVATION: 'can_reinstate_reservation',

  // Front desk
  CHECK_IN: 'can_check_in',
  CHECK_OUT: 'can_check_out',
  FORCE_CHECK_OUT: 'can_force_check_out',

  // Rates
  MODIFY_RATES: 'can_modify_rates',
  OVERRIDE_PRICE: 'can_override_price',
  PUBLISH_INVENTORY: 'can_publish_inventory',

  // Financial
  POST_PAYMENT: 'can_post_payment',
  REFUND_PAYMENT: 'can_refund_payment',
  VOID_FOLIO_POSTING: 'can_void_folio_posting',
  COMP_ROOM: 'can_comp_room',
  VIEW_FINANCIAL_REPORTS: 'can_view_financial_reports',
  EXPORT_REPORTS: 'can_export_reports',

  // Rooms
  MARK_ROOM_OUT_OF_ORDER: 'can_mark_room_out_of_order',

  // Housekeeping
  ASSIGN_HOUSEKEEPING: 'can_assign_housekeeping',
  UPDATE_HK_STATUS: 'can_update_hk_status',
  VIEW_HOUSEKEEPING: 'housekeeping.view',
  MANAGE_HOUSEKEEPING: 'housekeeping.manage',
  INSPECT_HOUSEKEEPING: 'housekeeping.inspect',
  OVERRIDE_ROOM_READINESS: 'room_readiness.override',

  // Maintenance
  VIEW_MAINTENANCE: 'maintenance.view',
  MANAGE_MAINTENANCE: 'maintenance.manage',
  VERIFY_MAINTENANCE: 'maintenance.verify',

  // Lost & Found
  MANAGE_LOST_FOUND: 'lost_found.manage',

  // Channels
  CONNECT_CHANNEL: 'can_connect_channel',
  DISCONNECT_CHANNEL: 'can_disconnect_channel',

  // Night Audit
  RUN_NIGHT_AUDIT: 'can_run_night_audit',
  VIEW_NIGHT_AUDIT: 'can_view_night_audit',
  OVERRIDE_NIGHT_AUDIT: 'can_override_night_audit',
  MANAGE_BUSINESS_DATE: 'can_manage_business_date',
  VIEW_RECONCILIATION: 'can_view_reconciliation',

  // Admin
  MANAGE_USERS: 'can_manage_users',
  MANAGE_PROPERTY_SETTINGS: 'can_manage_property_settings',
} as const;
