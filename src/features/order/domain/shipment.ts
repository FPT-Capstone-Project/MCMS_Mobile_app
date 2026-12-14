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
  ghn_parcel?: Parcel | null;
  ghn_quote?: (GhnQuote & { requiredNote?: GhnInstruction }) | null;
  ghn_order_state?: string | null;
  approved_estimated_fee?: number | string | null;
  ghn_actual_fee?: number | string | null;
  ghn_order_code?: string | null;
  ghn_raw_status?: string | null;
  ghn_delivery_reported_at?: string | null;
  adminConfirmation?: { eligible: boolean | null; reason?: string };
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

export function needsGhnDeliveryVerification(shipment: Shipment) {
  return ['PENDING', 'SHIPPED', 'IN_TRANSIT'].includes(shipment.status)
    && (!shipment.ghn_delivery_reported_at || shipment.adminConfirmation?.reason === 'GHN_DELIVERY_UNVERIFIED');
}

export function ghnStatusLabel(status: string, shipment?: Shipment): string {
  if (status === 'delivered' && shipment && needsGhnDeliveryVerification(shipment)) {
    return 'Chờ xác minh giao thành công từ GHN';
  }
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

const shippingMessages: Record<string, string> = {
    'An active shipment already exists for the order': 'Đơn hàng đã có vận đơn đang xử lý. Hãy tải lại để xem trạng thái mới nhất.',
    'Shipment not found': 'Không tìm thấy vận đơn. Hãy tải lại dữ liệu.',
    'Order not found': 'Không tìm thấy đơn hàng hoặc bạn không có quyền truy cập.',
    'An active shipment already exists for this order': 'Đơn hàng đã có vận đơn đang xử lý. Hãy tải lại danh sách.',
    'Save package dimensions before quoting': 'Hãy lưu khối lượng và kích thước kiện trước khi lấy báo giá.',
    'Valid parcel weight and all three dimensions are required': 'Hãy nhập khối lượng và đủ chiều dài, rộng, cao của kiện.',
    'Parcel weight cannot be lower than the recorded usable harvest weight': 'Khối lượng kiện không được nhỏ hơn khối lượng nấm dùng được đã ghi nhận. Kiểm tra lại số gam đã nhập.',
    'This shipment requires a normalized customer delivery address before quoting': 'Khách hàng cần cập nhật địa chỉ nhận theo danh mục GHN trước khi lấy báo giá.',
    'Update your profile with a GHN province, ward and street address before choosing delivery': 'Hãy chọn tỉnh/thành, phường/xã và nhập địa chỉ cụ thể trong hồ sơ trước khi chọn giao tận nơi.',
    'Province is not active in the GHN catalogue': 'Tỉnh/thành đã chọn không còn trong danh mục GHN. Vui lòng chọn lại.',
    'Ward is not active in the selected GHN province': 'Phường/xã không còn thuộc tỉnh/thành đã chọn trong danh mục GHN. Vui lòng chọn lại.',
    'Invalid alternateDeliveryAddress': 'Địa chỉ nhận thay thế chưa hợp lệ. Hãy kiểm tra lại.',
    'Delivery address is required': 'Vui lòng nhập địa chỉ nhận hàng.',
    'provinceId, wardId and addressLine are required': 'Vui lòng chọn tỉnh/thành, phường/xã và nhập địa chỉ cụ thể.',
    'Full delivery address exceeds 1024 characters': 'Địa chỉ nhận hàng được dài tối đa 1.024 ký tự.',
    'A valid customer profile phone is required for delivery': 'Khách hàng cần cập nhật số điện thoại hợp lệ trong hồ sơ để nhận hàng.',
    'Delivery requires a customer profile name and a valid recipient phone': 'Vui lòng cập nhật họ tên trong hồ sơ và số điện thoại người nhận.',
    'Customer profile name is required for delivery': 'Vui lòng cập nhật họ tên trong hồ sơ khách hàng.',
    'Shipment recipient and address are incomplete': 'Vui lòng bổ sung thông tin người nhận và địa chỉ giao hàng.',
    'Invalid GHN delivery instruction': 'Vui lòng chọn lại yêu cầu khi giao hàng.',
    'The cultivation shipment requires a valid mushroom type name': 'Đơn thu hoạch cần có tên loại nấm hợp lệ để tạo kiện hàng.',
    'A current GHN quote and Farm approval are required': 'Báo giá chưa được duyệt hoặc không còn hiệu lực. Hãy kiểm tra báo giá và duyệt lại trước khi tạo vận đơn.',
    'Shipment changed while GHN calculated the quote': 'Thông tin kiện đã thay đổi trong lúc tính phí. Vui lòng lấy báo giá mới.',
    'An order already uses this quote': 'Báo giá này đã được dùng cho một vận đơn. Hãy tải lại thông tin.',
    'GHN denied access': 'GHN từ chối quyền truy cập. Vui lòng liên hệ quản trị viên kiểm tra tài khoản GHN.',
    'GHN rate limit reached': 'GHN nhận quá nhiều yêu cầu. Vui lòng đợi một lát rồi thử lại.',
    'GHN did not respond in time or is unavailable': 'GHN chưa phản hồi. Hãy tải lại trạng thái trước khi thử lại.',
    'GHN returned an unexpected response': 'Phản hồi từ GHN chưa hợp lệ. Vui lòng kiểm tra lại trạng thái vận đơn.',
    'GHN rejected the shipment details or route': 'GHN từ chối thông tin kiện hàng hoặc tuyến giao. Hãy kiểm tra địa chỉ và thông số kiện.',
    'Incomplete or invalid GHN configuration': 'Cấu hình kết nối GHN chưa hợp lệ. Vui lòng liên hệ quản trị viên.',
    'Incomplete or invalid GHN_FROM_* pickup configuration': 'Thông tin điểm lấy hàng của trại chưa đầy đủ. Vui lòng liên hệ quản trị viên.',
    'Configured GHN farm province or ward name does not match its ID': 'Tên tỉnh/thành hoặc phường/xã của điểm lấy hàng chưa khớp danh mục GHN.',
    'Configured GHN farm pickup address is invalid': 'Địa chỉ lấy hàng của trại chưa hợp lệ theo danh mục GHN.',
    'Resolve the current GHN order before quoting again': 'Hãy kiểm tra và xử lý vận đơn GHN hiện tại trước khi lấy báo giá mới.',
    'Resolve the GHN order before changing shipping details': 'Hãy xử lý vận đơn GHN hiện tại trước khi sửa thông tin kiện.',
    'Resolve the GHN order before changing fulfillment': 'Hãy xử lý vận đơn GHN hiện tại trước khi đổi phương thức nhận.',
    'Resolve the GHN order before changing delivery address': 'Hãy xử lý vận đơn GHN hiện tại trước khi đổi địa chỉ.',
    'The previous GHN order must be resolved': 'Hãy kiểm tra trạng thái vận đơn GHN trước đó trước khi tiếp tục.',
    'Shipment belongs to a different GHN environment or shop': 'Vận đơn thuộc cửa hàng hoặc môi trường GHN khác. Vui lòng liên hệ quản trị viên.',
    'GHN order could not be verified against this shipment attempt': 'Chưa đối chiếu được vận đơn GHN với yêu cầu tạo đơn. Hãy tải lại để kiểm tra.',
    'GHN manages the status of this shipment': 'Trạng thái vận đơn này được cập nhật từ GHN.',
    'GHN delivery must be reported before confirming receipt': 'GHN chưa xác nhận giao thành công. Vui lòng kiểm tra lại sau.',
    'Admin confirmation requires the current linked GHN order to be delivered': 'Chỉ có thể xác nhận sau khi GHN báo giao thành công cho vận đơn này.',
    'Admin verificationNote must be between 10 and 1000 characters': 'Ghi chú xác minh cần từ 10 đến 1.000 ký tự.',
    'Farm Operator must manually verify delivery before confirming receipt': 'Vui lòng xác minh khách đã nhận hàng trước khi xác nhận.',
    'Shipment receipt has already been confirmed or shipment is closed': 'Vận đơn đã được xác nhận nhận hàng hoặc đã đóng. Hãy tải lại trạng thái.',
    'Shipment must be linked to a completed delivery harvest': 'Vận đơn phải thuộc một đợt thu hoạch đã hoàn tất và có phương thức giao tận nơi.',
    'Only shipped harvest shipments can be confirmed': 'Chỉ có thể xác nhận nhận hàng sau khi kiện đã được gửi đi.',
    'Invalid manual shipment status transition': 'Không thể chuyển vận đơn sang trạng thái đã chọn. Hãy tải lại trạng thái hiện tại.',
    'Shipment is already closed': 'Vận đơn đã đóng nên không thể cập nhật.',
    'carrier is required': 'Vui lòng nhập đơn vị vận chuyển.',
    'trackingCode is required': 'Vui lòng nhập mã vận đơn.',
    'shippingFee is required': 'Vui lòng nhập phí giao hàng.',
    'shippingFee must be between 0 and 9999999999.99': 'Phí giao hàng phải từ 0 đến 9.999.999.999,99 đồng.',
    'shippedAt is required': 'Vui lòng nhập thời điểm bàn giao kiện hàng.',
    'Receipt confirmation is required': 'Vui lòng dùng chức năng xác nhận nhận hàng để hoàn tất giao hàng.',
    'Delivery time is set by receipt confirmation': 'Thời điểm giao thành công được ghi nhận khi xác nhận nhận hàng.',
    'GHN manages dispatch for harvest shipments': 'Việc bàn giao kiện thu hoạch được cập nhật qua GHN.',
    'Linked GHN order was not found': 'GHN chưa tìm thấy vận đơn đã liên kết. Hãy kiểm tra mã vận đơn.',
    'Shipment has no GHN order code': 'Kiện hàng chưa có mã vận đơn GHN.',
    'Parcel details require a pending shipment for a completed delivery harvest': 'Chỉ có thể sửa kiện khi đã hoàn tất thu hoạch và vận đơn còn chờ giao.',
    'Customers may update the receiving method only on the harvest-ready day and the following day': 'Khách chỉ có thể đổi phương thức nhận trong ngày nấm sẵn sàng thu hoạch và ngày kế tiếp.',
    'Fulfillment method cannot change after shipment handoff or delivery outcome': 'Kiện đã bàn giao hoặc đã có kết quả giao hàng nên không thể đổi phương thức nhận.',
    'scheduledAt is required for PICKUP': 'Vui lòng chọn ngày và giờ đến nhận nấm tại trại.',
    'shippingFee must be a non-negative number': 'Phí giao hàng phải là số từ 0 trở lên.',
    'Delivery time cannot be earlier than handoff time': 'Thời điểm giao thành công phải từ lúc bàn giao kiện trở đi.',
    'Pickup schedule is invalid': 'Lịch hẹn nhận tại trại chưa hợp lệ.',
    'Customer pickup schedule cannot be in the past': 'Hãy chọn giờ nhận tại trại sau thời điểm hiện tại.',
    'Customer pickup time must be between 09:00 and 17:00 Vietnam time': 'Hãy chọn giờ nhận tại trại từ 09:00 đến 17:00 theo giờ Việt Nam.',
    'Customer pickup must be scheduled from today through three days after harvest readiness': 'Hãy chọn ngày nhận từ hôm nay đến chậm nhất 3 ngày sau khi nấm sẵn sàng thu hoạch.',
    'Completed or cancelled harvest requests cannot be changed': 'Yêu cầu đã hoàn tất hoặc đã hủy nên không thể chỉnh sửa.',
    'Customers can no longer change the fulfillment method after harvesting has been completed': 'Đã hoàn tất thu hoạch nên khách hàng không thể đổi phương thức nhận.',
    'Harvest request not found': 'Không tìm thấy yêu cầu nhận nấm. Vui lòng tải lại.',
    'Pickup is ineligible for confirmation': 'Yêu cầu nhận tại trại chưa đủ điều kiện xác nhận bàn giao.',
    'usableWeightKg and rejectedWeightKg must equal totalWeightKg': 'Khối lượng dùng được cộng với khối lượng loại bỏ phải bằng tổng sản lượng.',
    'Upload between 1 and 5 harvest photos in the images field': 'Vui lòng đính kèm từ 1 đến 5 ảnh thu hoạch.',
    'Harvest images must be at most 5 MB each': 'Mỗi ảnh thu hoạch được tối đa 5 MB.',
    'Harvest images must be valid JPEG, PNG or WebP files': 'Ảnh thu hoạch cần có định dạng JPEG, PNG hoặc WebP.',
    'The customer must update the delivery address before recording this harvest': 'Khách hàng cần cập nhật địa chỉ giao hàng trước khi trại ghi nhận sản lượng.',
    'Session must be ready or have an in-progress harvest to submit yield': 'Phiên phải sẵn sàng thu hoạch hoặc đang thu hoạch để ghi nhận sản lượng.',
    'Harvest already completed for this session': 'Phiên này đã hoàn tất thu hoạch. Hãy tải lại kết quả.',
    'Harvest save outcome is unknown. Check the session before retrying.': 'Chưa xác định được kết quả lưu. Hãy tải lại phiên trước khi thử lại.',
};

export function shipmentError(error: unknown, fallback = 'Không thể cập nhật vận đơn. Vui lòng tải lại dữ liệu và thử lại.'): string {
  const message = typeof error === 'string' ? error.trim() : typeof error === 'object' && error !== null && 'message' in error
    ? String(error.message).trim() : '';
  if (Object.prototype.hasOwnProperty.call(shippingMessages, message)) return shippingMessages[message];
  const vietnamese = /[ăâđêôơưáàãéèíìóòõúùýỳạ-ỹ]/iu;
  const prefix = 'GHN từ chối:';
  if (message.startsWith(prefix)) {
    const reason = message.slice(prefix.length).trim();
    if (vietnamese.test(reason)) return message;
    if (/phone/i.test(reason)) return 'GHN từ chối số điện thoại. Hãy kiểm tra số người gửi và người nhận.';
    if (/ward|province|district|address|route/i.test(reason)) return 'GHN từ chối địa chỉ hoặc tuyến giao. Hãy kiểm tra điểm lấy hàng và địa chỉ nhận.';
    if (/weight|dimension|height|length|width/i.test(reason)) return 'GHN từ chối thông số kiện. Hãy kiểm tra khối lượng và kích thước.';
    return 'GHN từ chối yêu cầu tạo vận đơn. Vui lòng kiểm tra thông tin kiện và liên hệ GHN nếu lỗi lặp lại.';
  }
  return vietnamese.test(message) ? message : fallback;
}
