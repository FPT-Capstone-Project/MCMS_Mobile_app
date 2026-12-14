export const SHIPMENT_LABELS = {
  PENDING: 'Chờ giao hàng',
  IN_TRANSIT: 'Đang giao hàng',
  SHIPPED: 'Đã bàn giao cho đơn vị vận chuyển',
  DELIVERED: 'Đã giao hàng thành công',
  CANCELLED: 'Đã hủy giao hàng',
  RETURNED: 'Đã hoàn hàng',
} as const;

export type ShipmentStatus = keyof typeof SHIPMENT_LABELS;

export function canTrackSessionShipment(session: {
  status?: string;
  harvest_status?: string | null;
  harvest_ready?: boolean;
}): boolean {
  if (session.status === 'CANCELLED') return false;
  return session.status === 'HARVEST_READY' || session.status === 'HARVESTING' ||
    session.status === 'COMPLETED' || session.harvest_status === 'HARVEST_READY' ||
    session.harvest_ready === true;
}

const NEXT_SHIPMENT_STATUSES: Record<ShipmentStatus, readonly ShipmentStatus[]> = {
  PENDING: ['SHIPPED', 'CANCELLED'],
  IN_TRANSIT: [],
  SHIPPED: ['RETURNED'],
  DELIVERED: ['RETURNED'],
  CANCELLED: [],
  RETURNED: [],
};

export function nextShipmentStatuses(status: string): readonly ShipmentStatus[] {
  return Object.prototype.hasOwnProperty.call(NEXT_SHIPMENT_STATUSES, status)
    ? NEXT_SHIPMENT_STATUSES[status as ShipmentStatus] : [];
}
export interface CreateShipment {
  orderId: number;
  address: string;
  recipientName: string;
  recipientPhone: string;
  shippingFee: number | string;
}

export interface UpdateShipmentDetails {
  orderId: number;
  shipmentId: number;
  carrier: string | null;
  trackingCode: string | null;
  shippingFee: number;
  shippedAt?: string | null;
  deliveredAt?: string | null;
}

export const ghnDeliveryInstructions = {
  KHONGCHOXEMHANG: 'Không cho xem hàng',
  CHOXEMHANGKHONGTHU: 'Cho xem hàng, không thử',
  CHOTHUHANG: 'Cho thử hàng',
} as const;
export type GhnInstruction = keyof typeof ghnDeliveryInstructions;

export interface GhnQuote {
  shipmentId: number;
  revision: number;
  estimatedShippingFee: number;
  expiresAt: string;
  approvalStatus: 'APPROVED' | 'PENDING';
}

export interface Parcel { weight: number; length: number; width: number; height: number }

export interface Shipment {
  approved_estimated_fee?: number | string | null;
  ghn_actual_fee?: number | string | null;
  ghn_order_code?: string | null;
  ghn_raw_status?: string | null;
  adminConfirmation?: { eligible: boolean | null };
  harvest_request_id?: number | null;
  shipment_id: number;
  order_id: number;
  status: string;
  address: string;
  recipient_name: string;
  recipient_phone: string;
  shipping_fee: number | string;
  carrier: string | null;
  tracking_code: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
}

export function shipmentFee(shipment?: Shipment) {
  const amount = (value: number | string | null | undefined) =>
    value != null && String(value).trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= 0
      ? Number(value) : null;
  const actual = amount(shipment?.ghn_actual_fee);
  if (actual !== null) return { label: 'Phí giao hàng GHN', amount: actual };
  const estimate = amount(shipment?.approved_estimated_fee);
  if (estimate !== null) return { label: 'Phí giao hàng dự kiến', amount: estimate };
  const legacy = amount(shipment?.shipping_fee);
  const pendingFee = shipment?.ghn_order_code || (shipment?.harvest_request_id != null &&
    (shipment.status === 'PENDING' || legacy === 0));
  return { label: 'Phí giao hàng', amount: pendingFee ? null : legacy };
}

const ghnStatusLabels: Record<string, string> = {
  ready_to_pick: 'Chờ GHN lấy hàng', picking: 'GHN đang lấy hàng', money_collect_picking: 'Đang thu tiền khi lấy hàng',
  picked: 'GHN đã lấy hàng', storing: 'Đã nhập kho', sorting: 'Đang phân loại', transporting: 'Đang luân chuyển',
  delivering: 'Shipper đang giao hàng', money_collect_delivering: 'Đang thu tiền khi giao hàng',
  delivered: 'GHN đã giao hàng', delivery_fail: 'Giao hàng chưa thành công', waiting_to_return: 'Chờ hoàn hàng',
  return: 'Chờ chuyển hoàn', return_transporting: 'Đang chuyển hoàn', return_sorting: 'Đang phân loại hàng hoàn',
  returning: 'Đang trả hàng', return_fail: 'Trả hàng chưa thành công', returned: 'Đã hoàn hàng',
  cancel: 'Đã hủy', exception: 'GHN đang xử lý sự cố', lost: 'Thất lạc', damage: 'Hư hỏng', scrap: 'Đã tiêu hủy',
};

export function ghnStatusLabel(status: string): string {
  return ghnStatusLabels[status] ?? status;
}

export function shipmentLabel(status: string): string {
  return Object.prototype.hasOwnProperty.call(SHIPMENT_LABELS, status)
    ? SHIPMENT_LABELS[status as ShipmentStatus] : `Trạng thái khác (${status})`;
}

export function harvestShipmentIssueMessage(status: string, canManage: boolean, supportPhone: string): string | null {
  if (!['CANCELLED', 'RETURNED'].includes(status)) return null;
  return canManage
    ? 'Vận đơn thu hoạch chưa thể tạo giao lại. Vui lòng liên hệ bộ phận phụ trách để xử lý.'
    : `Vui lòng liên hệ hỗ trợ qua ${supportPhone} để được hướng dẫn xử lý vận đơn.`;
}

export function latestShipment(shipments: readonly Shipment[]): Shipment | undefined {
  return shipments.reduce<Shipment | undefined>((latest, shipment) =>
    !latest || shipment.shipment_id > latest.shipment_id ? shipment : latest, undefined);
}

export function shipmentForRequest(shipments: readonly Shipment[], requestId?: number | null): Shipment | undefined {
  return shipments.find(item => item.harvest_request_id != null && Number(item.harvest_request_id) === Number(requestId));
}

export function canCustomerConfirmDeliveryReceipt(
  session: {
    status?: string;
    harvest_method?: string | null;
    harvest_request_id?: number | null;
    harvest_request_status?: string | null;
  },
  shipments: readonly Shipment[],
): boolean {
  const shipment = shipmentForRequest(shipments, session.harvest_request_id);
  if (
    session.harvest_method !== 'DELIVERY' ||
    !session.harvest_request_id ||
    session.harvest_request_status === 'CANCELLED' ||
    !shipment
  ) {
    return false;
  }
  return receiptAvailable(shipment);
}

export function receiptAvailable(shipment: Shipment): boolean {
  if (shipment.ghn_order_code) return shipment.adminConfirmation?.eligible === true;
  return shipment.status === 'SHIPPED';
}

// Shipments belong to an order, not an individual cultivation session.
export function deliveryHandoverAllowed(shipments: readonly Shipment[]): boolean {
  return latestShipment(shipments)?.status === 'DELIVERED';
}

export function shipmentError(error: unknown): string {
  const message = typeof error === 'object' && error !== null && 'message' in error
    ? String(error.message) : '';
  const translations: Record<string, string> = {
    'An active shipment already exists for the order': 'Đơn hàng đã có vận đơn đang xử lý. Hãy tải lại để xem trạng thái mới nhất.',
    'Shipment not found': 'Không tìm thấy vận đơn. Hãy tải lại dữ liệu.',
    'Order not found': 'Không tìm thấy đơn hàng hoặc bạn không có quyền truy cập.',
  };
  return translations[message] || 'Không thể cập nhật vận đơn. Vui lòng tải lại dữ liệu và thử lại.';
}
