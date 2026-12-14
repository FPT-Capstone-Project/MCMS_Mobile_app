export type NotificationType =
  | 'CULTIVATION_STARTED'
  | 'CULTIVATION_COMPLETED'
  | 'CULTIVATION_CANCELLED'
  | 'CULTIVATION_STATUS'
  | 'PAYMENT_REFUND_REQUIRED'
  | 'OPERATOR_MESSAGE'
  | 'MUSHROOM_DISEASE'
  | 'DEVICE_ISSUE'
  | 'DEVICE_INCIDENT';

export type DeviceType = 'MASTER' | 'NODE' | 'SENSOR';
export type DeviceIncidentStatus = 'OPEN' | 'RESOLVED';

export interface DeviceIncident {
  incident_id: number;
  device_type: DeviceType | string;
  status: DeviceIncidentStatus | string;
  reason: string;
  floor_id?: number | null;
  master_id?: number | null;
  node_address?: number | null;
  sensor_address?: number | null;
  detected_at: string;
  resolved_at?: string | null;
  resolved_by?: number | string | null;
  repair_note?: string | null;
  can_confirm_repair?: boolean;
}

export interface CustomerNotification {
  notification_id: number;
  notification_type: NotificationType | string;
  reference_type?: string | null;
  reference_id?: number | string | null;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
  read_at: string | null;
  rental_id?: number | null;
  device_incident?: DeviceIncident | null;
}

// Older server inboxes can still contain messages for retired mobile features.
export function isMobileNotification(item: Pick<CustomerNotification, 'notification_type' | 'reference_type'>): boolean {
  return item.notification_type !== 'COMPLAINT_UPDATE' && item.reference_type !== 'COMPLAINT';
}

export interface NotificationListResponse {
  notifications: CustomerNotification[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ConfirmRepairResponse {
  message: string;
  data: DeviceIncident;
}
