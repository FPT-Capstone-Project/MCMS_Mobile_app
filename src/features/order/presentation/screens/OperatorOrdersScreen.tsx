import { useRealtimeRefresh } from '@/app/providers/RealtimeProvider';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { theme } from '../../../../core/theme';
import type { AdminHarvestRequest } from '../../../iot/domain/entities/Iot';
import { iotRepository } from '../../../iot/data/repositories/IotRepository';
import { AppButton, AppCard, AppEmptyState, AppHeader, AppText, ScreenContainer } from '../../../../shared/components';
import { shipmentLabel } from '../../domain/shipment';
import { ShipmentTrackingButton } from '../components/ShipmentTracking';
import { useGetAdminShipmentsQuery } from '../../data/shipmentApi';
import { AdminOrdersScreen } from './AdminOrdersScreen';
import { CompletedHarvestDetails, type CompletedHarvestSelection } from '../components/CompletedHarvestDetails';

type OrderFilter = 'ALL' | 'DELIVERY_IN_PROGRESS' | 'PICKUP' | 'WAITING_DELIVERY' | 'COMPLETED';
type TrackedOrder = { orderId: number; customerName: string; requests: AdminHarvestRequest[] };

const filters: { value: OrderFilter; label: string }[] = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'WAITING_DELIVERY', label: 'Chờ giao hàng' },
  { value: 'DELIVERY_IN_PROGRESS', label: 'Đã bàn giao vận chuyển' },
  { value: 'PICKUP', label: 'Thu hoạch tại trại' },
  { value: 'COMPLETED', label: 'Khách đã nhận' },
];

function isHarvestCompleted(request: AdminHarvestRequest): boolean {
  return request.harvest_request_status.toUpperCase() === 'COMPLETED' ||
    request.session_status?.toUpperCase() === 'COMPLETED';
}

function formatDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString('vi-VN');
}

export function OperatorOrdersScreen() {
  const [section, setSection] = useState<'harvest' | 'delivery'>('harvest');
  const [deliveryFilter, setDeliveryFilter] = useState<OrderFilter>('ALL');
  const openHandover = useCallback((method: 'DELIVERY' | 'PICKUP') => {
    setDeliveryFilter(method === 'DELIVERY' ? 'WAITING_DELIVERY' : 'PICKUP');
    setSection('delivery');
  }, []);
  const tabs = (
    <View style={styles.sectionTabs}>
      {(['harvest', 'delivery'] as const).map((value) => (
        <AppButton
          key={value}
          title={value === 'harvest' ? 'Thu hoạch' : 'Giao hàng / Thu hoạch tại trại'}
          variant={section === value ? 'primary' : 'outline'}
          size="sm"
          accessibilityState={{ selected: section === value }}
          onPress={() => setSection(value)}
        />
      ))}
    </View>
  );

  return section === 'harvest'
    ? <AdminOrdersScreen workflow="harvest" headerAccessory={tabs} onHandover={openHandover} />
    : <DeliveryOrdersScreen initialFilter={deliveryFilter} headerAccessory={tabs} />;
}

function DeliveryOrdersScreen({ headerAccessory, initialFilter }: { headerAccessory: React.ReactNode; initialFilter: OrderFilter }) {
  const router = useRouter();
  const [requests, setRequests] = useState<AdminHarvestRequest[]>([]);
  const [filter, setFilter] = useState<OrderFilter>(initialFilter);
  const [completedHarvest, setCompletedHarvest] = useState<CompletedHarvestSelection | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loaded = useRef(false);
  const {
    data: shipments = [],
    isLoading: shipmentsLoading,
    isError: shipmentsError,
    isFetching: shipmentsFetching,
    refetch: refetchShipments,
  } = useGetAdminShipmentsQuery(undefined, { refetchOnMountOrArgChange: true });

  const loadRequests = useCallback(async () => {
    setError(null);
    if (!loaded.current) setLoading(true);
    try {
      setRequests(await iotRepository.getAdminHarvestRequests());
      loaded.current = true;
    } catch (loadError: unknown) {
      setError(loadError instanceof Error ? loadError.message : 'Không thể tải đơn nhận nấm.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useRealtimeRefresh('order:updated', () => Promise.all([loadRequests(), refetchShipments()]));
  useFocusEffect(useCallback(() => {
    void loadRequests();
  }, [loadRequests]));

  const shipmentByRequest = useMemo(() => {
    const latest = new Map<number, (typeof shipments)[number]>();
    for (const shipment of shipments) {
      if (shipment.harvest_request_id == null) continue;
      const id = Number(shipment.harvest_request_id);
      if ((latest.get(id)?.shipment_id ?? 0) < shipment.shipment_id) latest.set(id, shipment);
    }
    return latest;
  }, [shipments]);

  const orderGroups = useMemo(() => {
    const grouped = new Map<number, TrackedOrder>();
    for (const request of requests) {
      const current = grouped.get(request.order_id);
      if (current) {
        current.requests.push(request);
      } else {
        grouped.set(request.order_id, {
          orderId: request.order_id,
          customerName: request.customer_name || 'Khách hàng',
          requests: [request],
        });
      }
    }

    const sortedOrders = [...grouped.values()].sort((left, right) => right.orderId - left.orderId);
    return filters.map(({ value, label }) => ({
      value,
      label,
      needsShipments: value !== 'ALL' && value !== 'PICKUP',
      orders: sortedOrders.filter(order => {
        if (value === 'ALL') return true;
        const active = order.requests.filter(request => request.harvest_request_status !== 'CANCELLED');
        if (value === 'PICKUP') return active.some(request => request.harvest_method === 'PICKUP' && !request.confirmed_at);
        if (value === 'COMPLETED') {
          return active.length > 0 && active.every(request => request.harvest_method === 'PICKUP'
            ? Boolean(request.confirmed_at)
            : request.harvest_method === 'DELIVERY' && shipmentByRequest.get(Number(request.harvest_request_id))?.status === 'DELIVERED');
        }
        return active.some(request => {
          if (request.harvest_method !== 'DELIVERY') return false;
          const status = shipmentByRequest.get(Number(request.harvest_request_id))?.status;
          return value === 'WAITING_DELIVERY' ? status === 'PENDING' : status === 'SHIPPED' || status === 'IN_TRANSIT';
        });
      }),
    }));
  }, [requests, shipmentByRequest]);

  const selectedGroup = orderGroups.find(group => group.value === filter);
  const orders = selectedGroup?.orders ?? [];
  const needsShipments = selectedGroup?.needsShipments;
  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([loadRequests(), refetchShipments()]);
  };

  return (
    <View style={styles.screen}>
      <AppHeader
        title="Thu hoạch và giao hàng"
        subtitle="Giao hàng và thu hoạch tại trại"
        showBack
        onBack={() => router.canGoBack() ? router.back() : router.replace('/(tabs)')}
      />
      {headerAccessory}
      <ScreenContainer edges={['left', 'right', 'bottom']} keyboardAvoiding={false}>
        <FlatList
          data={orders}
          keyExtractor={(order) => String(order.orderId)}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.list}
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          renderItem={({ item }) => (
            <AppCard variant="outlined" style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.cardTitle}>
                  <AppText variant="bodyMedium" weight="bold">Đơn hàng #{item.orderId}</AppText>
                  <AppText variant="caption" color={theme.colors.text.secondary}>{item.customerName}</AppText>
                </View>
                <Ionicons name="receipt-outline" size={22} color={theme.colors.primary[600]} />
              </View>
              <AppText variant="captionMedium" weight="bold">Yêu cầu nhận nấm ({item.requests.length})</AppText>
              {item.requests.map((request) => {
                const shipment = shipmentByRequest.get(Number(request.harvest_request_id));
                const status = request.harvest_request_status === 'CANCELLED' ? 'Đã hủy yêu cầu'
                  : request.harvest_method === 'DELIVERY'
                    ? shipment ? (shipment.status === 'IN_TRANSIT' ? 'Đang vận chuyển' : shipmentLabel(shipment.status)) : 'Chờ tạo vận đơn'
                    : request.confirmed_at ? 'Khách đã nhận tại trại' : 'Chờ khách đến nhận';
                return (
                <View key={request.harvest_request_id} style={styles.requestRow}>
                  <AppText variant="bodySmall">
                    Phiên #{request.session_id} · {request.harvest_method === 'DELIVERY' ? 'Giao hàng' : request.harvest_method === 'PICKUP' ? 'Thu hoạch tại trại' : 'Chưa chọn cách nhận'}
                  </AppText>
                  <AppText variant="caption" color={theme.colors.text.secondary}>
                    {status}
                    {formatDate(request.scheduled_at) ? ` · ${formatDate(request.scheduled_at)}` : ''}
                  </AppText>
                  {isHarvestCompleted(request) && <AppButton title="Xem thu hoạch và bàn giao" variant="outline" size="sm"
                    onPress={() => setCompletedHarvest({ sessionId: request.session_id, orderId: item.orderId, requestId: request.harvest_request_id })} />}
                </View>
                );
              })}
              {item.requests.some((request) => request.harvest_method === 'DELIVERY') ? (
                <ShipmentTrackingButton cultivationOrder orderId={item.orderId} />
              ) : null}
            </AppCard>
          )}
          ListHeaderComponent={
            <View style={styles.header}>
              <AppText variant="bodySmall" color={theme.colors.text.secondary}>
                Lọc theo hình thức nhận nấm, trạng thái đơn hoặc trạng thái vận đơn.
              </AppText>
              <View style={styles.filters}>
                {orderGroups.map((option) => (
                  <AppButton
                    key={option.value}
                    title={`${option.label} (${loading || error || (option.needsShipments && (shipmentsLoading || shipmentsError)) ? '…' : option.orders.length})`}
                    variant={filter === option.value ? 'primary' : 'outline'}
                    size="sm"
                    accessibilityState={{ selected: filter === option.value }}
                    onPress={() => setFilter(option.value)}
                  />
                ))}
              </View>
              {error ? (
                <AppCard variant="outlined" style={styles.errorCard}>
                  <AppText variant="bodySmall" color={theme.colors.error.main}>{error}</AppText>
                  <AppButton title="Thử lại" variant="outline" size="sm" onPress={() => void loadRequests()} />
                </AppCard>
              ) : null}
              {needsShipments && shipmentsError ? (
                <AppCard variant="outlined" style={styles.errorCard}>
                  <AppText variant="bodySmall" color={theme.colors.error.main}>Không tải được trạng thái vận đơn.</AppText>
                  <AppButton title="Thử lại" variant="outline" size="sm" onPress={() => void refetchShipments()} />
                </AppCard>
              ) : null}
              {!loading && !error && !(needsShipments && shipmentsError) ? (
                <AppText variant="caption">{orders.length} đơn hàng</AppText>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            loading || (needsShipments && shipmentsFetching)
              ? <ActivityIndicator color={theme.colors.primary[600]} />
              : !error && !(needsShipments && shipmentsError)
                ? <AppEmptyState
                    title="Không có đơn phù hợp"
                    description={filter === 'WAITING_DELIVERY'
                      ? 'Không có vận đơn nào đang chờ giao hàng.'
                      : 'Các yêu cầu giao hàng hoặc thu hoạch tại trại sẽ hiển thị tại đây.'}
                  />
                : undefined
          }
        />
      </ScreenContainer>
      {completedHarvest && <CompletedHarvestDetails selection={completedHarvest} onConfirmed={() => void loadRequests()} onClose={() => setCompletedHarvest(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionTabs: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm, padding: theme.spacing.md },
  screen: { flex: 1, backgroundColor: theme.colors.background.default },
  list: { padding: theme.spacing.md, gap: theme.spacing.md, paddingBottom: theme.spacing.xl },
  header: { gap: theme.spacing.sm },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
  card: { gap: theme.spacing.sm },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
  cardTitle: { flex: 1, gap: theme.spacing.xs },
  requestRow: { gap: theme.spacing.xs, paddingVertical: theme.spacing.xs },
  errorCard: { gap: theme.spacing.sm, borderColor: theme.colors.error.light },
});
