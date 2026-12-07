import { CustomerReceiptButton } from '../components/CustomerReceiptButton';
import { useRealtimeRefresh } from '@/app/providers/RealtimeProvider';
import { Ionicons } from '@expo/vector-icons';
import { Href, useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, ScrollViewInstance, StyleSheet, View } from 'react-native';
import { theme } from '../../../../core/theme';
import { AppError } from '../../../../core/errors/appError';
import { formatVND } from '../../../../core/utils/currency';
import { GROWTH_STAGE_LABELS } from '../../../../core/constants/growthStages';
import { AppButton, AppCard, AppEmptyState, AppHeader, AppText, ScreenContainer, ScrollToTopButton } from '../../../../shared/components';
import { AppAlert, AppModal } from '../../../../shared/components/feedback/AppDialog';
import { MushroomImage } from '../../../../shared/components/MushroomImage';
import { useAuth } from '../../../auth';
import { ABOUT_US_INFO } from '../../../profile/data/policiesData';
import {
  isPreCultivationStatus,
  lifecycleStatusLabel,
  statusLabel,
} from '../../../cultivation/domain/sessionWorkflow';
import type { CustomerTrayCard } from '../../../tray/domain/entities/Tray';
import { CustomerTrayDetail } from '../../../tray/presentation/components/CustomerTrayDetail';
import { useGetMyComplaintsQuery, type OrderComplaint } from '../../data/complaintApi';
import { useGetAllCustomerSessionsQuery } from '../../data/customerSessionApi';
import { orderRepository } from '../../data/repositories/OrderRepository';
import { completedOrdersLast } from '../../domain/orderList';
import { useCancelHarvestRequestMutation, useGetOrderShipmentsQuery, useLazyGetOrderShipmentsQuery } from '../../data/shipmentApi';
import { CompletedOrderReportModal } from '../components/CompletedOrderReportModal';
import { HarvestReceivingModal } from '../components/HarvestReceivingModal';
import { OrderComplaintHistory } from '../components/OrderComplaintHistory';
import { OrderDeliveryActions } from '../components/OrderDeliveryActions';
import { SpawnProgressDetail } from '../components/SpawnProgressTimeline';
import { canCustomerUpdateHarvestMethod } from '../../domain/harvestSchedule';
import {
  canCustomerConfirmDeliveryReceipt,
  canTrackSessionShipment,
  harvestShipmentIssueMessage,
  shipmentForRequest,
  shipmentLabel,
} from '../../domain/shipment';
import {
  customerSessionDeviceHistoryAvailable,
  customerCanCancelHarvestRequest,
  customerCanChooseHarvestMethod,
  customerSessionMatchesFilter,
  customerSessionTrayLabel,
  customerTrayDisplayName,
  customerSessionTrayDetail,
  customerTrayLocation,
} from '../../domain/customerSessions';
import type {
  CustomerCultivationStatus,
  CustomerOrder,
  CustomerSessionFilter,
  CustomerSession,
  CustomerSessionTray,
} from '../../domain/entities/Order';

async function retryOrderRead<T>(read: () => Promise<T>, isCurrent: () => boolean): Promise<T> {
  try {
    return await read();
  } catch (error) {
    const status = error instanceof AppError ? error.statusCode
      : typeof error === 'object' && error && 'status' in error ? Number(error.status) : undefined;
    const transient = status === 0 || status === 408 || status === 429 || (status != null && status >= 500);
    if (!transient || !isCurrent()) throw error;
    await new Promise(resolve => setTimeout(resolve, 1000));
    if (!isCurrent()) throw error;
    return read();
  }
}

type CultivationSession = CustomerCultivationStatus['sessions'][number];
type SessionTimelineFilter = CustomerSessionFilter | 'RECEIVING_METHOD' | 'SHIPMENTS';
type CultivationLoadState = {
  data?: CustomerCultivationStatus;
  error?: string;
  loading?: boolean;
};

const sessionFilters: { value: SessionTimelineFilter; label: string }[] = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'GROWING', label: 'Đang nuôi' },
  { value: 'RECEIVING_METHOD', label: 'Cần chọn cách nhận' },
  { value: 'SHIPMENTS', label: 'Vận đơn' },
  { value: 'COMPLETED', label: 'Đã hoàn thành' },
];

function normalizeMushroomName(name?: string | null): string {
  return name?.replace(/[đĐ]/g, 'd').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '') ?? '';
}

function sessionMushroomImage(order: CustomerOrder, session: CultivationSession): string | undefined {
  if (session.mushroom_image_url?.trim()) return session.mushroom_image_url.trim();
  const items = order.items ?? order.order_items ?? [];
  const itemIndex = items.findIndex((item) =>
    (session.mushroom_type_id != null && item.mushroom_type_id === session.mushroom_type_id) ||
    normalizeMushroomName(item.mushroom_name) === normalizeMushroomName(session.mushroom_name),
  );
  const item = itemIndex >= 0 ? items[itemIndex] : undefined;
  if (item?.image_url?.trim()) return item.image_url.trim();
  const imageUrls = (order.mushroom_image_url || order.image_url || '')
    .split(',').map((url) => url.trim()).filter(Boolean);
  return imageUrls[itemIndex >= 0 ? itemIndex : 0] || imageUrls[0];
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Chưa ghi nhận';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Chưa ghi nhận' : date.toLocaleDateString('vi-VN');
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return 'Chưa ghi nhận';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Chưa ghi nhận'
    : date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

function isHarvestReady(session: CultivationSession): boolean {
  return session.status.toUpperCase() === 'HARVEST_READY' ||
    session.harvest_status?.toUpperCase() === 'HARVEST_READY';
}

function sessionProgressLabel(session: CultivationSession): string {
  if (session.harvest_method === 'DELIVERY' && session.shipment_status) {
    return shipmentLabel(session.shipment_status);
  }
  if (!['HARVESTING', 'COMPLETED', 'CANCELLED'].includes(session.status) && isHarvestReady(session)) {
    return 'Sẵn sàng thu hoạch';
  }
  if (session.status === 'COMPLETED' && session.harvest_method === 'DELIVERY') return 'Đang chờ thông tin vận đơn';
  const stage = session.current_stage?.trim().toUpperCase();
  if (session.status === 'CULTIVATING' && stage && stage in GROWTH_STAGE_LABELS) {
    return GROWTH_STAGE_LABELS[stage as keyof typeof GROWTH_STAGE_LABELS];
  }
  return lifecycleStatusLabel(session.status);
}

function SessionHandoverDetails({
  session,
  shipment,
  isFetching,
  isError,
  canConfirmReceipt,
  orderId,
  onConfirmReceipt,
}: {
  session: CultivationSession;
  shipment: ReturnType<typeof shipmentForRequest>;
  isFetching: boolean;
  isError: boolean;
  canConfirmReceipt: boolean;
  orderId: number;
  onConfirmReceipt: () => void;
}) {
  if (!session.harvest_method) {
    return (
      <AppText variant="caption" color={theme.colors.text.secondary}>
        Chưa chọn phương thức nhận nấm.
      </AppText>
    );
  }

  if (session.harvest_method === 'PICKUP') {
    return (
      <View style={styles.handoverDetails}>
        <AppText variant="captionMedium" weight="bold">Đến trang trại nhận nấm</AppText>
        <AppText variant="caption" color={theme.colors.text.secondary}>
          Lịch hẹn: {formatDateTime(session.scheduled_at)}
        </AppText>
        <AppText variant="caption" color={theme.colors.text.secondary}>
          Địa chỉ: {ABOUT_US_INFO.contact.address}
        </AppText>
        <AppText variant="caption" color={theme.colors.text.secondary}>
          Liên hệ: {ABOUT_US_INFO.contact.phone}
        </AppText>
      </View>
    );
  }

  if (isFetching && !shipment) {
    return <AppText variant="caption" color={theme.colors.text.secondary}>Đang tải thông tin vận chuyển...</AppText>;
  }
  if (isError) {
    return <AppText variant="caption" color={theme.colors.error.main}>Không tải được thông tin vận chuyển.</AppText>;
  }
  if (!shipment) {
    return <AppText variant="caption" color={theme.colors.text.secondary}>Trang trại đang chuẩn bị thông tin vận đơn.</AppText>;
  }

  const issueMessage = harvestShipmentIssueMessage(shipment.status, false, ABOUT_US_INFO.contact.phone);
  return (
    <View style={styles.handoverDetails}>
      <AppText variant="captionMedium" weight="bold">Thông tin vận chuyển</AppText>
      <AppText variant="caption" color={theme.colors.text.secondary}>Trạng thái: {shipmentLabel(shipment.status)}</AppText>
      {issueMessage ? (
        <AppText variant="caption" color={theme.colors.error.main}>
          {issueMessage}
        </AppText>
      ) : null}
      <AppText variant="caption" color={theme.colors.text.secondary}>
        Người nhận: {shipment.recipient_name} · {shipment.recipient_phone}
      </AppText>
      <AppText variant="caption" color={theme.colors.text.secondary}>
        Địa chỉ: {shipment.address || session.delivery_address || 'Chưa cập nhật'}
      </AppText>
      <AppText variant="caption" color={theme.colors.text.secondary}>
        Đơn vị vận chuyển: {shipment.carrier || 'Chưa cập nhật'}
      </AppText>
      <AppText variant="caption" color={theme.colors.text.secondary}>
        Phí giao hàng: {shipment.status === 'PENDING' ? 'Chưa cập nhật' : formatVND(Number(shipment.shipping_fee))}
      </AppText>
      {shipment.shipped_at ? (
        <AppText variant="caption" color={theme.colors.text.secondary}>
          Bàn giao vận chuyển: {formatDateTime(shipment.shipped_at)}
        </AppText>
      ) : null}
      {shipment.delivered_at ? (
        <AppText variant="caption" color={theme.colors.text.secondary}>
          Giao hàng lúc: {formatDateTime(shipment.delivered_at)}
        </AppText>
      ) : null}
      {canConfirmReceipt ? (
        <CustomerReceiptButton orderId={orderId} shipmentId={shipment.shipment_id} onConfirmed={onConfirmReceipt} />
      ) : null}
    </View>
  );
}

function SessionTimelineCard({
  orderId,
  session,
  imageUri,
  sessionDetail,
  accountId,
  onReceiptConfirmed,
  onOpen,
}: {
  orderId: number;
  session: CultivationSession;
  imageUri?: string;
  sessionDetail?: CustomerSession;
  accountId: string;
  onReceiptConfirmed: () => void;
  onOpen: () => void;
}) {
  const isDelivery = session.harvest_method === 'DELIVERY';
  const shipmentQuery = useGetOrderShipmentsQuery(
    { orderId, accountId },
    { skip: !isDelivery || !accountId, refetchOnMountOrArgChange: true },
  );
  const sessionShipment = shipmentForRequest(shipmentQuery.currentData ?? [], session.harvest_request_id);
  const [cancelRequest, cancelState] = useCancelHarvestRequestMutation();
  const canConfirmReceipt = canCustomerConfirmDeliveryReceipt(
    session,
    shipmentQuery.currentData ?? [],
  );
  const canCancel = customerCanCancelHarvestRequest(session);

  return (
    <AppCard variant="outlined" style={styles.sessionCard}>
      <View style={styles.cardHeading}>
        <MushroomImage uri={imageUri} name={session.mushroom_name} compact />
        <View style={styles.cardTitle}>
          <AppText variant="bodyMedium" weight="bold">{session.mushroom_name}</AppText>
          <AppText variant="caption" color={theme.colors.text.secondary}>
            {sessionProgressLabel(session)}
          </AppText>
        </View>
        <Ionicons name="leaf-outline" size={22} color={theme.colors.primary[600]} />
      </View>
      <AppText variant="caption" color={theme.colors.text.secondary}>
        Bắt đầu: {formatDate(session.start_at)} · Kết thúc: {formatDate(session.end_at)}
        {' · '}{session.tray_quantity ?? session.assigned_trays.length} khay
      </AppText>
      {isHarvestReady(session) &&
      !['COMPLETED', 'CANCELLED'].includes(session.status) &&
      session.harvest_request_status !== 'COMPLETED' ? (
        <View style={styles.harvestNotice}>
          <AppText variant="captionMedium" weight="bold" color={theme.colors.success.dark}>
            Đã sẵn sàng thu hoạch
          </AppText>
          {session.has_harvest === true && session.status !== 'HARVESTING' ? (
            <AppText variant="caption" color={theme.colors.text.secondary}>
              Đợt thu hoạch đã được tạo, không thể chọn, thay đổi hoặc hủy yêu cầu nhận.
            </AppText>
          ) : typeof session.has_harvest !== 'boolean' ? (
            <AppText variant="caption" color={theme.colors.error.main}>
              Không thể kiểm tra trạng thái thu hoạch. Vui lòng tải lại hoặc liên hệ hỗ trợ.
            </AppText>
          ) : null}
          {canCancel && <AppButton title="Hủy yêu cầu nhận" variant="ghost" loading={cancelState.isLoading} onPress={() =>
            AppAlert.alert('Hủy yêu cầu nhận nấm?', 'Bạn có thể chọn lại phương thức nhận trước khi thu hoạch.', [
              { text: 'Quay lại', style: 'cancel' }, { text: 'Hủy yêu cầu', onPress: async () => {
                try { await cancelRequest(Number(session.harvest_request_id)).unwrap(); onReceiptConfirmed(); }
                catch (e) {
                  if (typeof e === 'object' && e !== null && 'status' in e && e.status === 409) {
                    onReceiptConfirmed();
                    AppAlert.alert('Chưa hủy được', 'Yêu cầu không còn hợp lệ hoặc tiến độ nuôi trồng đã thay đổi. Vui lòng kiểm tra lại.');
                  } else {
                    AppAlert.alert('Chưa hủy được', typeof e === 'object' && e && 'message' in e ? String(e.message) : 'Vui lòng tải lại đơn hàng.');
                  }
                }
              } },
            ])} />}
        </View>
      ) : null}
      <SessionHandoverDetails
        session={session}
        shipment={sessionShipment}
        isFetching={shipmentQuery.isFetching}
        isError={shipmentQuery.isError}
        canConfirmReceipt={canConfirmReceipt}
        orderId={orderId}
        onConfirmReceipt={onReceiptConfirmed}
      />
      {sessionDetail ? (
        <AppButton title="Xem chi tiết nuôi trồng và khay" variant="outline" size="sm" onPress={onOpen} />
      ) : (
        <AppText variant="caption" color={theme.colors.text.secondary}>
          Chi tiết khay chưa tải được.
        </AppText>
      )}
    </AppCard>
  );
}

function OrderTimelineCard({
  order,
  customerName,
  cultivation,
  sessionDetails,
  sessionFilter,
  complaints,
  complaintsReady,
  accountId,
  onRetryCultivation,
  onReceiptConfirmed,
  onOpenSession,
  onChooseReceiving,
  onOpenReport,
}: {
  order: CustomerOrder;
  customerName: string;
  cultivation: CultivationLoadState | undefined;
  sessionDetails: Map<number, CustomerSession>;
  sessionFilter: SessionTimelineFilter;
  complaints: OrderComplaint[];
  complaintsReady: boolean;
  accountId: string;
  onRetryCultivation: () => void;
  onReceiptConfirmed: (orderId: number) => void;
  onOpenSession: (session: CustomerSession, mushroomImageUri?: string) => void;
  onChooseReceiving: (session: CultivationSession) => void;
  onOpenReport: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const sessions = cultivation?.data?.sessions ?? [];
  const visibleSessions = sessions.filter((session) => customerSessionMatchesFilter(session, sessionFilter));
  const deliverySelected = sessions.some((session) =>
    session.harvest_method === 'DELIVERY' && canTrackSessionShipment(session)
  );
  const completed = order.order_status === 'COMPLETED' &&
    sessions.length > 0 && sessions.every(session => customerSessionMatchesFilter(session, 'COMPLETED'));

  return (
    <AppCard elevation="sm" style={styles.orderCard}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)} style={styles.orderHeading}>
        <View style={styles.cardTitle}>
          <AppText variant="bodyMedium" weight="bold">Đơn hàng #{order.order_id}</AppText>
          <AppText variant="caption" color={theme.colors.text.secondary}>
            {customerName} · {formatDate(order.created_at)}
            {' · '}{order.payment_status === 'PENDING' ? 'Chưa thanh toán' : statusLabel(order.payment_status)}
          </AppText>
        </View>
        <AppText variant="captionMedium" weight="bold" color={theme.colors.success.dark}>
          {formatVND(order.total_amount)}
        </AppText>
      </Pressable>
      <AppText>{[order.package_name, order.mushroom_name].filter(Boolean).join(' · ') || 'Chưa có thông tin sản phẩm'}</AppText>
      <AppButton title={expanded ? 'Thu gọn' : 'Xem đơn hàng'} variant="outline" size="sm" onPress={() => setExpanded(!expanded)} />
      {sessionFilter === 'SHIPMENTS' && visibleSessions.map(session => (
        <View key={session.session_id}>
          <AppText>{session.shipment_id != null ? `Vận đơn #${session.shipment_id} · ${shipmentLabel(session.shipment_status ?? '')}` : 'Đang chờ thông tin vận đơn'}</AppText>
          {session.shipment_status === 'SHIPPED' && session.shipment_id != null && !expanded && (
            <CustomerReceiptButton orderId={order.order_id} shipmentId={session.shipment_id}
              onConfirmed={() => onReceiptConfirmed(order.order_id)} />
          )}
        </View>
      ))}
      {visibleSessions.filter(customerCanChooseHarvestMethod).map((session) => (
        <AppButton
          key={session.session_id}
          title={sessions.length > 1
            ? `Chọn cách nhận nấm · ${session.mushroom_name} (#${session.session_id})`
            : 'Chọn cách nhận nấm'}
          variant="outline"
          size="sm"
          onPress={() => onChooseReceiving(session)}
        />
      ))}
      {visibleSessions.filter((session) =>
        customerCanCancelHarvestRequest(session) && canCustomerUpdateHarvestMethod(session.harvest_ready_at)
      ).map((session) => (
        <AppButton
          key={session.session_id}
          title={sessions.length > 1
            ? `Cập nhật phương thức nhận · ${session.mushroom_name} (#${session.session_id})`
            : 'Cập nhật phương thức nhận'}
          variant="outline"
          size="sm"
          onPress={() => onChooseReceiving(session)}
        />
      ))}
      {sessionFilter !== 'RECEIVING_METHOD' && accountId && complaints.length > 0 ? (
        <OrderComplaintHistory orderId={order.order_id} accountId={accountId} complaints={complaints} />
      ) : null}
      {sessionFilter !== 'RECEIVING_METHOD' && completed ? (
        <AppButton
          title="Xem tổng kết đơn hàng"
          variant="outline"
          size="sm"
          leftIcon={<Ionicons name="document-text-outline" size={17} color={theme.colors.primary[600]} />}
          onPress={onOpenReport}
        />
      ) : null}
      {expanded && <>
      <AppText variant="label" weight="bold">Tiến trình đơn hàng</AppText>
      {cultivation?.loading ? <ActivityIndicator color={theme.colors.primary[600]} /> : null}
      {cultivation?.error ? (
        <View style={styles.errorRow}>
          <AppText variant="caption" color={theme.colors.error.main}>
            {cultivation.error}
          </AppText>
          <AppButton title="Thử lại" variant="outline" size="sm" onPress={onRetryCultivation} />
        </View>
      ) : null}
      {!cultivation?.loading && !cultivation?.error && sessions.length === 0 ? (
        <AppText variant="bodySmall" color={theme.colors.text.secondary}>
          {order.order_status === 'CANCELLED' ? 'Đơn hàng đã hủy.' : order.payment_status === 'PAID' ? 'Trang trại đang chuẩn bị nuôi trồng.' : 'Đơn hàng chưa bắt đầu nuôi trồng.'}
        </AppText>
      ) : null}
      {visibleSessions.map((session) => (
        <SessionTimelineCard
          key={session.session_id}
          orderId={order.order_id}
          session={session}
          imageUri={sessionMushroomImage(order, session)}
          sessionDetail={sessionDetails.get(session.session_id)}
          accountId={accountId}
          onReceiptConfirmed={() => onReceiptConfirmed(order.order_id)}
          onOpen={() => {
            const detail = sessionDetails.get(session.session_id);
            if (detail) onOpenSession(detail, sessionMushroomImage(order, session));
          }}
        />
      ))}

      {sessionFilter !== 'RECEIVING_METHOD' &&
      order.payment_status?.toUpperCase() === 'PAID' &&
      !['PENDING', 'CANCELLED'].includes(order.order_status) ? (
        <OrderDeliveryActions
          orderId={order.order_id}
          alreadySubmitted={complaints.length > 0}
          complaintsReady={complaintsReady}
          deliverySelected={deliverySelected}
          onReceiptConfirmed={() => onReceiptConfirmed(order.order_id)}
          pickupCompletedAt={sessions
            .filter((session) => session.harvest_method === 'PICKUP' && session.harvest_request_status === 'COMPLETED')
            .map((session) => session.handover_completed_at)}
        />
      ) : null}
      </>}
    </AppCard>
  );
}

function TrayCard({ tray, label, onOpen }: {
  tray: CustomerSessionTray;
  label: string;
  onOpen: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Xem chi tiết ${label}`}
      onPress={onOpen}
    >
      <AppCard variant="outlined" style={styles.card}>
        <AppText variant="bodyMedium" weight="bold">{label}</AppText>
        <AppText variant="caption" color={theme.colors.text.secondary}>Mã khay #{tray.tray_id}</AppText>
        <View style={styles.location}>
          <Ionicons name="location-outline" size={17} color={theme.colors.primary[700]} />
          <AppText variant="bodySmall" color={theme.colors.text.secondary} style={styles.locationText}>
            {customerTrayLocation(tray)}
          </AppText>
        </View>
        <AppText variant="captionMedium" weight="bold" color={theme.colors.primary[700]}>Xem chi tiết khay ›</AppText>
      </AppCard>
    </Pressable>
  );
}

function SessionDetail({ session, mushroomImageUri, onClose }: {
  session: CustomerSession;
  mushroomImageUri?: string;
  onClose: () => void;
}) {
  const [selectedTray, setSelectedTray] = useState<CustomerTrayCard | null>(null);
  const [showSpawnHistory, setShowSpawnHistory] = useState(false);
  const deviceHistoryUnavailable = !customerSessionDeviceHistoryAvailable(session);

  const isPreCultivation = isPreCultivationStatus(session.status);

  return (
    <AppModal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <AppHeader title="Chi tiết nuôi trồng" subtitle={`Đơn hàng #${session.order_id}`} showBack onBack={onClose} />
        <ScreenContainer edges={['left', 'right', 'bottom']} keyboardAvoiding={false}>
          {isPreCultivation ? (
            // Pre-cultivation: Show spawn progress only
            <ScrollView contentContainerStyle={styles.list}>
              <SpawnProgressDetail session={session} history={session.spawn_progress_history ?? []} mushroomImageUri={mushroomImageUri} />
            </ScrollView>
          ) : (
            // Post-cultivation: Show trays, spawn history as collapsible button
            <FlatList
              data={session.trays}
              keyExtractor={(tray) => String(tray.session_tray_id)}
              renderItem={({ item }) => (
                <TrayCard
                  tray={item}
                  label={customerTrayDisplayName(session.mushroom_name, customerSessionTrayLabel(session, item))}
                  onOpen={() => setSelectedTray(customerSessionTrayDetail(session, item))}
                />
              )}
              contentInsetAdjustmentBehavior="automatic"
              contentContainerStyle={styles.list}
              ListHeaderComponent={
                <View style={styles.summary}>
                  <AppText variant="title" weight="bold">{session.mushroom_name}</AppText>
                  <AppText variant="bodySmall">Đơn hàng #{session.order_id} · {lifecycleStatusLabel(session.status)}</AppText>
                  <AppText variant="caption" color={theme.colors.text.secondary}>
                    Bắt đầu: {formatDate(session.start_at)} · Kết thúc: {formatDate(session.end_at)}
                  </AppText>
                  <AppText variant="bodyMedium" weight="bold">Khay nuôi trồng ({session.trays.length})</AppText>
                </View>
              }
              ListFooterComponent={
                  <View style={styles.spawnHistorySection}>
                    {!showSpawnHistory ? (
                      <AppButton
                        title="📋 Xem báo cáo phôi"
                        variant="outline"
                        onPress={() => setShowSpawnHistory(true)}
                      />
                    ) : (
                      <>
                        <AppButton
                          title="📋 Ẩn báo cáo phôi"
                          variant="primary"
                          onPress={() => setShowSpawnHistory(false)}
                        />
                        <SpawnProgressDetail session={session} history={session.spawn_progress_history ?? []} mushroomImageUri={mushroomImageUri} />
                      </>
                    )}
                  </View>
              }
              ListEmptyComponent={session.status === 'COMPLETED' ? undefined :
                <AppEmptyState title="Chưa có khay được gán" description="Vị trí và trạng thái sẽ xuất hiện khi trang trại xếp khay." />
              }
            />
          )}
        </ScreenContainer>
        {selectedTray ? (
          <AppModal visible transparent animationType="slide" onRequestClose={() => setSelectedTray(null)}>
            <CustomerTrayDetail
              selectedTray={selectedTray}
              displayName={customerTrayDisplayName(session.mushroom_name, selectedTray.code)}
              onClose={() => setSelectedTray(null)}
              deviceHistoryUnavailable={deviceHistoryUnavailable}
            />
          </AppModal>
        ) : null}
      </View>
    </AppModal>
  );
}

export function CustomerSessionsScreen() {
  const { user } = useAuth();
  return <CustomerOrderTimeline key={user?.id ?? ''} />;
}

function CustomerOrderTimeline() {
  const timelineVersion = useRef(0);
  const detailVersions = useRef(new Map<number, number>());
  const router = useRouter();
  const scrollViewRef = useRef<ScrollViewInstance>(null);
  const [showScrollToTop, setShowScrollToTop] = useState(false);
  const { user, updateProfile } = useAuth();
  const accountId = user?.id ?? '';
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [sessionFilter, setSessionFilter] = useState<SessionTimelineFilter>('ALL');
  const [cultivationByOrder, setCultivationByOrder] = useState<Record<number, CultivationLoadState>>({});
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [selectedSession, setSelectedSession] = useState<{
    session: CustomerSession;
    mushroomImageUri?: string;
  } | null>(null);
  const [reportOrderId, setReportOrderId] = useState<number | null>(null);
  const [pulling, setPulling] = useState(false);
  const [receivingContext, setReceivingContext] = useState<{
    orderId: number;
    session: CultivationSession;
  } | null>(null);
  const {
    currentData: complaints,
    isError: complaintsError,
    refetch: refetchComplaints,
  } = useGetMyComplaintsQuery({ accountId }, { skip: !accountId, refetchOnMountOrArgChange: true });
  const {
    currentData: sessionDetails = [],
    isLoading: sessionsLoading,
    isError: sessionsError,
    refetch: refetchSessions,
  } = useGetAllCustomerSessionsQuery(
    {
      accountId,
      status: 'ALL',
    },
    { skip: !accountId, refetchOnMountOrArgChange: true },
  );
  const complaintsByOrder = useMemo(() => {
    const grouped = new Map<number, OrderComplaint[]>();
    for (const complaint of complaints ?? []) {
      const current = grouped.get(complaint.order_id) ?? [];
      current.push(complaint);
      grouped.set(complaint.order_id, current);
    }
    return grouped;
  }, [complaints]);
  const sessionDetailsById = useMemo(
    () => new Map(sessionDetails.map((session) => [session.session_id, session])),
    [sessionDetails],
  );
  const visibleOrders = useMemo(() => {
    if (sessionFilter === 'ALL') {
      return completedOrdersLast(orders, id => cultivationByOrder[id]?.data?.sessions);
    }
    return orders.filter((order) => {
      if (order.payment_status !== 'PAID') return false;
      const cultivation = cultivationByOrder[order.order_id];
      if (!cultivation?.data) return false;
      return cultivation.data.sessions.some((session) => customerSessionMatchesFilter(session, sessionFilter));
    });
  }, [cultivationByOrder, orders, sessionFilter]);

  const [fetchOrderShipments] = useLazyGetOrderShipmentsQuery();
  const loadCultivationStatus = useCallback(async (orderId: number) => {
    const version = (detailVersions.current.get(orderId) ?? 0) + 1;
    detailVersions.current.set(orderId, version);
    setCultivationByOrder((current) => ({
      ...current,
      [orderId]: { ...current[orderId], loading: !current[orderId]?.data, error: undefined },
    }));
    try {
      const isCurrent = () => detailVersions.current.get(orderId) === version;
      const data = await retryOrderRead(() => orderRepository.getCustomerCultivationStatus(orderId), isCurrent);
      if (detailVersions.current.get(orderId) !== version) return;
      const delivery = data.sessions.some(s => s.harvest_method === 'DELIVERY' &&
        (s.status === 'COMPLETED' || s.shipment_id != null));
      if (delivery) {
        try {
          const shipments = await retryOrderRead(() => fetchOrderShipments({ orderId, accountId }).unwrap(), isCurrent);
          if (!isCurrent()) return;
          const sessions = data.sessions.map(session => {
            if (session.harvest_method !== 'DELIVERY') return session;
            const shipment = shipmentForRequest(shipments, session.harvest_request_id);
            return { ...session, shipment_id: shipment?.shipment_id, shipment_status: shipment?.status };
          });
          setCultivationByOrder(current => ({ ...current, [orderId]: { data: { ...data, sessions } } }));
        } catch {
          if (!isCurrent()) return;
          setCultivationByOrder(current => {
            const sessions = data.sessions.map(session => {
              const previous = current[orderId]?.data?.sessions.find(item => item.session_id === session.session_id &&
                item.harvest_request_id === session.harvest_request_id);
              if (session.shipment_status || !previous?.shipment_status) return session;
              return { ...session, shipment_status: previous.shipment_status, shipment_id: previous.shipment_id };
            });
            return { ...current, [orderId]: { data: { ...data, sessions }, error: 'Chưa cập nhật được thông tin vận đơn.' } };
          });
        }
      } else {
        setCultivationByOrder(current => ({ ...current, [orderId]: { data } }));
      }
    } catch (error: unknown) {
      if (detailVersions.current.get(orderId) !== version) return;
      setCultivationByOrder((current) => ({
        ...current,
        [orderId]: {
          ...current[orderId],
          loading: false,
          error: error instanceof Error ? error.message : 'Không thể tải trạng thái nuôi trồng.',
        },
      }));
    }
  }, [accountId, fetchOrderShipments]);

  const loadTimeline = useCallback(async () => {
    if (!accountId) {
      setOrders([]);
      setLoadingOrders(false);
      return;
    }
    const version = ++timelineVersion.current;
    setLoadingOrders(true);
    setOrdersError(null);
    try {
      const allOrders = await retryOrderRead(() => orderRepository.getCustomerOrders(), () => timelineVersion.current === version);
      if (version !== timelineVersion.current) return;
      const paidOrders = allOrders
        .filter((order) => order.payment_status?.toUpperCase() === 'PAID')
        .sort((left, right) => Date.parse(right.created_at ?? '') - Date.parse(left.created_at ?? ''));
      setOrders(allOrders);
      for (let start = 0; start < paidOrders.length; start += 4) {
        if (version !== timelineVersion.current) return;
        await Promise.all(paidOrders.slice(start, start + 4).map(order => loadCultivationStatus(order.order_id)));
      }
    } catch (error: unknown) {
      if (version !== timelineVersion.current) return;
      setOrdersError(error instanceof Error ? error.message : 'Không thể tải danh sách đơn hàng.');
    } finally {
      if (version === timelineVersion.current) setLoadingOrders(false);
    }
  }, [accountId, loadCultivationStatus]);

  useRealtimeRefresh('order:updated', loadTimeline);
  useRealtimeRefresh('payment:status.updated', loadTimeline);
  useRealtimeRefresh('cultivation:session.updated', () => Promise.all([loadTimeline(), refetchSessions()]), {
    roomType: 'session', ids: sessionDetails.map(session => session.session_id),
  });

  useFocusEffect(
    useCallback(() => {
      void loadTimeline();
    }, [loadTimeline]),
  );

  const refreshAll = useCallback(async () => {
    setPulling(true);
    try {
      await Promise.all([
        loadTimeline(),
        accountId ? refetchSessions() : Promise.resolve(),
        accountId ? refetchComplaints() : Promise.resolve(),
      ]);
    } finally {
      setPulling(false);
    }
  }, [accountId, refetchSessions, refetchComplaints, loadTimeline]);

  return (
    <View style={styles.screen}>
      <AppHeader
        title="Đơn hàng của tôi"
        subtitle="Theo dõi đơn hàng và tiến độ nuôi trồng"
        rightAction={
          <AppButton
            title="Đơn hàng & QR"
            variant="outline"
            size="sm"
            onPress={() => router.push('/customer-orders' as Href)}
          />
        }
      />
      <ScreenContainer
        scrollable
        edges={['left', 'right', 'bottom']}
        keyboardAvoiding={false}
        scrollViewRef={scrollViewRef}
        onScroll={(event) => setShowScrollToTop(event.nativeEvent.contentOffset.y > 300)}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={refreshAll}
            colors={[theme.colors.primary[500]]}
            tintColor={theme.colors.primary[500]}
          />
        }
      >
        <View style={styles.content}>
          <AppText variant="bodySmall" color={theme.colors.text.secondary}>
            Theo dõi quá trình chuẩn bị, nuôi trồng, thu hoạch và nhận nấm của từng đơn hàng.
          </AppText>
          <View style={styles.filters}>
            {sessionFilters.map((filter) => (
              <AppButton
                key={filter.value}
                title={filter.label}
                variant={sessionFilter === filter.value ? 'primary' : 'outline'}
                size="sm"
                accessibilityState={{ selected: sessionFilter === filter.value }}
                onPress={() => setSessionFilter(filter.value)}
              />
            ))}
          </View>
          {complaintsError ? (
            <AppText variant="caption" color={theme.colors.error.main}>
              Không tải được lịch sử khiếu nại. Hãy thử làm mới dữ liệu.
            </AppText>
          ) : null}

          {ordersError ? (
            <AppCard variant="outlined" style={styles.errorCard}>
              <AppText variant="bodySmall" color={theme.colors.error.main}>{ordersError}</AppText>
              <AppButton title="Thử tải lại" variant="outline" size="sm" onPress={refreshAll} />
            </AppCard>
          ) : null}

          {loadingOrders && orders.length === 0 ? (
            <ActivityIndicator color={theme.colors.primary[600]} />
          ) : !ordersError && orders.length === 0 ? (
            <AppEmptyState
              title="Chưa có đơn hàng"
              description="Đơn hàng sẽ xuất hiện tại đây sau khi bạn đặt."
            />
          ) : loadingOrders && visibleOrders.length === 0 ? (
            <ActivityIndicator color={theme.colors.primary[600]} />
          ) : !ordersError && visibleOrders.length === 0 ? (
            <AppEmptyState
              title={
                sessionFilter === 'COMPLETED'
                  ? 'Chưa có đơn hàng hoàn thành'
                  : sessionFilter === 'RECEIVING_METHOD'
                    ? 'Không có đơn hàng cần chọn cách nhận nấm'
                    : sessionFilter === 'SHIPMENTS' ? 'Chưa có vận đơn cần theo dõi' : 'Chưa có đơn hàng đang nuôi'
              }
              description={
                sessionFilter === 'RECEIVING_METHOD'
                  ? 'Đơn hàng sẽ xuất hiện ở đây khi đã sẵn sàng thu hoạch và chưa chọn cách nhận nấm.'
                  : 'Thử chọn trạng thái khác để xem tiến độ của đơn hàng.'
              }
            />
          ) : (
            visibleOrders.map((order) => (
              <OrderTimelineCard
                key={order.order_id}
                order={order}
                customerName={user?.fullName || user?.email || `Khách hàng #${order.user_id}`}
                cultivation={cultivationByOrder[order.order_id]}
                sessionDetails={sessionDetailsById}
                sessionFilter={sessionFilter}
                complaints={complaintsByOrder.get(order.order_id) ?? []}
                complaintsReady={Boolean(complaints) && !complaintsError}
                accountId={accountId}
                onRetryCultivation={() => void loadCultivationStatus(order.order_id)}
                onReceiptConfirmed={(orderId) => void loadCultivationStatus(orderId)}
                onOpenSession={(session, mushroomImageUri) => setSelectedSession({ session, mushroomImageUri })}
                onChooseReceiving={(session) => setReceivingContext({ orderId: order.order_id, session })}
                onOpenReport={() => setReportOrderId(order.order_id)}
              />
            ))
          )}

          {sessionsError ? (
            <AppText variant="caption" color={theme.colors.error.main}>
              Không tải được chi tiết nuôi trồng và khay. Hãy thử làm mới dữ liệu.
            </AppText>
          ) : sessionsLoading && visibleOrders.length > 0 ? (
            <AppText variant="caption" color={theme.colors.text.secondary}>
              Đang tải chi tiết nuôi trồng và khay...
            </AppText>
          ) : null}
        </View>
      </ScreenContainer>
      <ScrollToTopButton
        visible={showScrollToTop}
        onPress={() => scrollViewRef.current?.scrollTo({ y: 0, animated: true })}
      />

      {selectedSession ? (
        <SessionDetail
          session={sessionDetailsById.get(selectedSession.session.session_id) ?? selectedSession.session}
          mushroomImageUri={selectedSession.mushroomImageUri}
          onClose={() => setSelectedSession(null)}
        />
      ) : null}
      <CompletedOrderReportModal
        visible={reportOrderId !== null}
        orderId={reportOrderId}
        cultivation={reportOrderId === null ? undefined : cultivationByOrder[reportOrderId]?.data}
        onClose={() => setReportOrderId(null)}
      />
      <HarvestReceivingModal
        visible={receivingContext !== null}
        session={receivingContext?.session ?? null}
        profileAddress={user?.address ?? ''}
        profilePhone={user?.phone || user?.phoneNumber || ''}
        farmAddress={ABOUT_US_INFO.contact.address}
        onClose={() => setReceivingContext(null)}
        onSavePhone={async (phone) => {
          await updateProfile({
            fullName: user?.fullName || user?.full_name || '',
            phone,
            address: user?.address ?? null,
          });
        }}
        onConfirm={async ({ method, address, scheduledAt }) => {
          if (!receivingContext) return;
          try {
            await orderRepository.saveCustomerHarvestReceiving(
              receivingContext.session.session_id,
              receivingContext.session.harvest_request_status === 'CANCELLED' ? null : receivingContext.session.harvest_request_id,
              { harvestMethod: method, scheduledAt, deliveryAddress: address },
            );
          } catch (error) {
            if (error instanceof AppError && error.statusCode === 409) {
              await loadCultivationStatus(receivingContext.orderId);
              throw new AppError('Yêu cầu không còn hợp lệ hoặc tiến độ nuôi trồng đã thay đổi. Vui lòng đóng và kiểm tra lại.', error.code, error.statusCode);
            }
            throw error;
          }
          await loadCultivationStatus(receivingContext.orderId);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background.default },
  content: { padding: theme.spacing.md, gap: theme.spacing.md, paddingBottom: theme.spacing.xl },
  list: { padding: theme.spacing.md, gap: theme.spacing.md, paddingBottom: theme.spacing.xl },
  summary: { gap: theme.spacing.sm },
  card: { gap: theme.spacing.sm },
  orderCard: { gap: theme.spacing.md },
  sessionCard: { gap: theme.spacing.sm, backgroundColor: theme.colors.background.default },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
  orderHeading: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: theme.spacing.sm },
  cardTitle: { flex: 1, gap: theme.spacing.xs },
  location: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.xs },
  locationText: { flex: 1 },
  handoverDetails: {
    gap: theme.spacing.xs,
    paddingTop: theme.spacing.xs,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border.light,
  },
  harvestNotice: { gap: theme.spacing.xs, padding: theme.spacing.sm, borderRadius: theme.borderRadius.md, backgroundColor: theme.colors.success.light },
  errorRow: { gap: theme.spacing.xs, alignItems: 'flex-start' },
  errorCard: { gap: theme.spacing.sm, borderColor: theme.colors.error.light },
  spawnHistorySection: { gap: theme.spacing.md, padding: theme.spacing.md, borderTopWidth: 1, borderTopColor: theme.colors.border.light, marginTop: theme.spacing.md },
});
