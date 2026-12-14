import { AppModal as Modal } from '../../../../shared/components/feedback/AppDialog';
import { GROWTH_STAGE_DESCRIPTIONS } from '../../../../core/constants/growthStages';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { theme } from '../../../../core/theme';
import { formatVND } from '../../../../core/utils/currency';
import { AppButton, AppCard, AppText } from '../../../../shared/components';
import { MushroomImage } from '../../../../shared/components/MushroomImage';
import { useAuth } from '../../../auth';
import { CompletedSessionReportData, CultivationProgressEntry, CustomerCultivationStatus, OrderHarvestHistory } from '../../domain/entities/Order';
import { orderRepository } from '../../data/repositories/OrderRepository';
import { useGetOrderShipmentsQuery } from '../../data/shipmentApi';
import { latestShipment, shipmentForRequest, shipmentLabel, shipmentFee } from '../../domain/shipment';
import { lifecycleStatusLabel } from '../../../cultivation/domain/sessionWorkflow';
import { CustomerEnvironmentHistoryChart } from '../../../tray/presentation/components/CustomerEnvironmentHistoryChart';

const LIFECYCLE_STAGES = [
  { code: 'RECEIVED', description: 'Phôi đã được tiếp nhận' },
  { code: 'RESTING', description: 'Phôi đang nghỉ và ổn định' },
  { code: 'DEVELOPING', description: 'Tơ nấm phát triển' },
  { code: 'THERMAL_SHOCK', description: 'Sốc nhiệt trước khi đưa phôi lên giàn' },
  { code: 'READY_FOR_CULTIVATION', description: 'Phôi khỏe mạnh, tơ đạt yêu cầu' },
  { code: 'FRUITING_INITIATION', description: GROWTH_STAGE_DESCRIPTIONS.FRUITING_INITIATION },
  { code: 'PINNING', description: GROWTH_STAGE_DESCRIPTIONS.PINNING },
  { code: 'YOUNG_FRUITING', description: GROWTH_STAGE_DESCRIPTIONS.YOUNG_FRUITING },
  { code: 'MATURATION', description: GROWTH_STAGE_DESCRIPTIONS.MATURATION },
  { code: 'HARVEST_READY', description: 'Sẵn sàng thu hoạch' },
] as const;

function normalizeLifecycleStage(value: string | null): string | null {
  if (!value) return null;
  const normalized = value.trim().toUpperCase();
  if (normalized === 'SPAWN_RESTING') return 'RESTING';
  if (normalized === 'MYCELIAL_DEVELOPMENT') return 'DEVELOPING';
  return normalized;
}

interface CompletedOrderReportModalProps {
  visible: boolean;
  orderId: number | null;
  cultivation?: CustomerCultivationStatus;
  onClose: () => void;
}

function formatDate(value?: string | null): string {
  if (!value) return 'Chưa có dữ liệu';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('vi-VN');
}

function formatTimestamp(value?: string | null): string {
  if (!value) return 'Chưa ghi nhận';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Chưa ghi nhận'
    : date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

function kg(value: number | string | null | undefined): string {
  const amount = Number(value);
  return Number.isFinite(amount) ? `${amount.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} kg` : 'Chưa ghi nhận';
}

export function CompletedOrderReportModal({
  visible,
  orderId,
  cultivation,
  onClose,
}: CompletedOrderReportModalProps) {
  const [report, setReport] = useState<OrderHarvestHistory | null>(null);
  const [sessionData, setSessionData] = useState<Record<number, CompletedSessionReportData>>({});
  const [progressHistory, setProgressHistory] = useState<CultivationProgressEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingSections, setLoadingSections] = useState<Record<string, boolean>>({});
  const [expandedSections, setExpandedSections] = useState<Record<number, number | null>>({});
  const [environmentErrors, setEnvironmentErrors] = useState<Record<number, boolean>>({});
  const requestedSections = useRef(new Set<string>());

  useEffect(() => {
    if (!visible || orderId === null) return;
    let mounted = true;
    requestedSections.current = new Set();
    void Promise.resolve().then(async () => {
      if (mounted) {
        setLoading(true);
      }
      const [historyResult] = await Promise.allSettled([orderRepository.getCustomerHarvestHistory(orderId)]);
      const history = historyResult.status === 'fulfilled' ? historyResult.value : null;
      if (mounted) {
        setReport(history);
      }
    })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [orderId, visible]);

  const completedSessions = useMemo(
    () => (cultivation?.sessions ?? []).filter((session) => session.status === 'COMPLETED'),
    [cultivation]
  );
  const completedReports = (report?.harvests ?? []).filter((item) =>
    completedSessions.some((session) => session.session_id === item.session_id)
  );
  const totalYield = completedReports.reduce((sum, item) => sum + Number(item.harvest?.total_weight_kg || 0), 0);
  const usableYield = completedReports.reduce((sum, item) => sum + Number(item.harvest?.usable_weight_kg || 0), 0);
  const rejectedYield = completedReports.reduce((sum, item) => sum + Number(item.harvest?.rejected_weight_kg || 0), 0);
  const getTrayQuantity = (session: CustomerCultivationStatus['sessions'][number]) =>
    Number.isFinite(Number(session.tray_quantity)) && Number(session.tray_quantity) > 0
      ? Number(session.tray_quantity)
      : (session.assigned_trays?.length ?? 0);
  const totalTrays = completedSessions.reduce((sum, session) => sum + getTrayQuantity(session), 0);

  const loadSection = (session: CustomerCultivationStatus['sessions'][number], section: number) => {
    if (section !== 2 && section !== 3 && section !== 4) return;
    const key = section === 2 ? `progress:${orderId}` : `${section}:${session.session_id}`;
    if (requestedSections.current.has(key) || orderId === null) return;
    const requests = requestedSections.current;
    requests.add(key);
    setLoadingSections((current) => ({ ...current, [key]: true }));
    const finish = () => {
      if (requests === requestedSections.current) setLoadingSections((current) => ({ ...current, [key]: false }));
    };
    if (section === 2) {
      void orderRepository.getCustomerCultivationProgress(orderId)
        .then(setProgressHistory)
        .catch(() => setProgressHistory([]))
        .finally(finish);
    } else if (section === 3) {
      setEnvironmentErrors((current) => ({ ...current, [session.session_id]: false }));
      void orderRepository.getSessionEnvironmentReport(
        session.session_id,
        session.mushroom_type_id,
        session.start_at,
        session.end_at
      ).then((environmentReport) => {
        if (requests !== requestedSections.current) return;
        setSessionData((current) => ({
          ...current,
          [session.session_id]: {
            inspectionCount: current[session.session_id]?.inspectionCount ?? null,
            environmentReport,
          },
        }));
      }).catch(() => {
        if (requests !== requestedSections.current) return;
        requests.delete(key);
        setEnvironmentErrors((current) => ({ ...current, [session.session_id]: true }));
      }).finally(finish);
    } else if (section === 4) {
      void orderRepository.getSessionInspectionCount(session.session_id)
        .then((inspectionCount) => {
          setSessionData((current) => ({
            ...current,
            [session.session_id]: {
              environmentReport: current[session.session_id]?.environmentReport ?? null,
              inspectionCount,
            },
          }));
        }).finally(finish);
    }
  };

  const toggleSection = (session: CustomerCultivationStatus['sessions'][number], section: number) => {
    const opening = expandedSections[session.session_id] !== section;
    setExpandedSections((current) => ({ ...current, [session.session_id]: opening ? section : null }));
    if (opening) loadSection(session, section);
  };

  const closeReport = () => {
    setExpandedSections({});
    setLoadingSections({});
    setSessionData({});
    setProgressHistory([]);
    requestedSections.current = new Set();
    setEnvironmentErrors({});
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={closeReport}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <View style={styles.headerIcon}><Ionicons name="document-text-outline" size={22} color={theme.colors.primary[700]} /></View>
          <View style={styles.headerCopy}>
            <AppText variant="title" weight="bold">Báo cáo tổng kết</AppText>
            <AppText variant="caption" color={theme.colors.text.secondary}>Đơn hàng #{orderId}</AppText>
          </View>
          <AppButton title="Đóng" variant="ghost" size="sm" onPress={closeReport} />
        </View>

        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
          {loading ? <ActivityIndicator color={theme.colors.primary[600]} /> : null}
          {!loading && completedSessions.length === 0 ? (
            <AppCard variant="outlined"><AppText>Đơn hàng chưa hoàn tất nuôi trồng.</AppText></AppCard>
          ) : null}

          {!loading && completedSessions.length > 0 ? (
            <>
              <AppCard variant="filled" style={styles.overview}>
                <AppText variant="title" weight="bold">Kết quả thu hoạch</AppText>
                <View style={styles.metrics}>
                  <Metric label="Tổng thu hoạch" value={kg(totalYield)} />
                  <Metric label="Sử dụng được" value={kg(usableYield)} />
                  <Metric label="Loại bỏ" value={kg(rejectedYield)} />
                </View>
                <AppText variant="caption" color={theme.colors.text.secondary}>
                  {totalTrays} khay
                </AppText>
              </AppCard>

              {completedSessions.map((session) => {
                const item = completedReports.find((record) => record.session_id === session.session_id);
                const harvest = item?.harvest;
                const handoverMethod = session.harvest_method ?? harvest?.harvest_method;
                const details = sessionData[session.session_id];
                const environment = details?.environmentReport;
                return (
                  <AppCard key={session.session_id} variant="outlined" style={styles.sessionCard}>
                    <View style={styles.sessionTitle}>
                      <MushroomImage name={session.mushroom_name} tiny />
                      <View style={styles.headerCopy}>
                        <AppText variant="title" weight="bold">{session.mushroom_name}</AppText>
                        <AppText variant="caption" color={theme.colors.text.secondary}>Đơn hàng #{orderId}</AppText>
                      </View>
                      <AppText variant="captionMedium" color={theme.colors.success.dark} weight="bold">{lifecycleStatusLabel(session.status)}</AppText>
                    </View>

                    <ReportSection title="01 · Tổng quan nuôi trồng" description="Thông tin và thời gian thực hiện" expanded={expandedSections[session.session_id] === 1} onPress={() => toggleSection(session, 1)}>
                      <ReportRow label="Trạng thái nuôi trồng" value={lifecycleStatusLabel(session.status)} />
                      <ReportRow label="Ngày bắt đầu" value={formatDate(session.start_at)} />
                      <ReportRow label="Ngày kết thúc" value={formatDate(session.end_at)} />
                      <ReportRow label="Số khay" value={`${getTrayQuantity(session)}`} />
                      {session.assigned_trays?.length ? (
                        <ReportRow label="Mã khay" value={session.assigned_trays.map((tray) => tray.tray_code || `#${tray.tray_id}`).join(', ')} />
                      ) : null}
                    </ReportSection>
                    <ReportSection title="02 · Quá trình phát triển" description="Các giai đoạn trồng nấm" expanded={expandedSections[session.session_id] === 2} onPress={() => toggleSection(session, 2)}>
                      {loadingSections[`progress:${orderId}`] ? <ActivityIndicator color={theme.colors.primary[600]} /> : null}
                      <ReportRow label="Ngày thu hoạch" value={formatDate(harvest?.harvest_date || session.harvest_date)} />
                      <View style={styles.lifecycleList}>
                        {LIFECYCLE_STAGES.filter(stage => stage.code !== 'THERMAL_SHOCK' || progressHistory.some(entry =>
                          entry.session_id === session.session_id && entry.current_stage === 'THERMAL_SHOCK'
                        )).map((stage, index) => {
                          const recordedAt = progressHistory.find((entry) =>
                            entry.session_id === session.session_id &&
                            normalizeLifecycleStage(entry.current_stage) === stage.code
                          )?.updated_at;
                          return (
                            <View key={stage.code} style={styles.lifecycleItem}>
                              <View style={styles.lifecycleMarker}>
                                <AppText variant="captionMedium" weight="bold" color={theme.colors.success.dark}>{index + 1}</AppText>
                              </View>
                              <View style={styles.lifecycleCopy}>
                                <AppText variant="captionMedium" weight="bold">{lifecycleStatusLabel(stage.code)}</AppText>
                                <AppText variant="caption" color={theme.colors.text.secondary}>{stage.description}</AppText>
                                {recordedAt ? <AppText variant="caption" color={theme.colors.text.muted}>{formatDate(recordedAt)}</AppText> : null}
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    </ReportSection>
                    <ReportSection title="03 · Môi trường IoT" description="Nhiệt độ, độ ẩm và cảnh báo" expanded={expandedSections[session.session_id] === 3} onPress={() => toggleSection(session, 3)}>
                      {loadingSections[`3:${session.session_id}`] ? <ActivityIndicator color={theme.colors.primary[600]} /> : environmentErrors[session.session_id] ? (
                        <View>
                          <AppText variant="caption" color={theme.colors.error.main}>Không tải được báo cáo môi trường của đợt nuôi trồng này.</AppText>
                          <AppButton title="Thử lại" variant="outline" size="sm" onPress={() => loadSection(session, 3)} />
                        </View>
                      ) : environment?.points.some((point) => point.temperature_avg != null || point.humidity_avg != null) ? (
                        <>
                          <View style={styles.environmentMetrics}>
                            <Metric label="Nhiệt độ trung bình" value={environment.summary.averageTemperature == null ? '—' : `${environment.summary.averageTemperature.toFixed(1)} °C`} />
                            <Metric label="Độ ẩm trung bình" value={environment.summary.averageHumidity == null ? '—' : `${environment.summary.averageHumidity.toFixed(1)}%`} />
                            <Metric label="Khoảng vượt ngưỡng" value={environment.summary.exceededBucketCount == null ? 'Chưa cấu hình ngưỡng' : `${environment.summary.exceededBucketCount}`} />
                          </View>
                          <AppText variant="caption" color={theme.colors.text.secondary}>
                            Nhiệt độ vượt: {environment.summary.temperatureExceedanceCount ?? '—'} khoảng · Độ ẩm vượt: {environment.summary.humidityExceedanceCount ?? '—'} khoảng
                          </AppText>
                          <AppText variant="caption" color={theme.colors.text.muted}>
                            Ngưỡng nhiệt độ: {environment.thresholds.temperatureMin ?? '—'}–{environment.thresholds.temperatureMax ?? '—'} °C · Độ ẩm: {environment.thresholds.humidityMin ?? '—'}–{environment.thresholds.humidityMax ?? '—'}%
                          </AppText>
                          <CustomerEnvironmentHistoryChart
                            points={environment.points}
                            loading={false}
                            error={null}
                            showRangeControls={false}
                            selectDay
                            timeLabelMode="time"
                          />
                        </>
                      ) : (
                        <AppText variant="caption" color={theme.colors.text.secondary}>Chưa ghi nhận nhiệt độ hoặc độ ẩm trong thời gian khay được gán cho đợt nuôi trồng này.</AppText>
                      )}
                    </ReportSection>
                    <ReportSection title="04 · Hoạt động chăm sóc" description="Nhật ký chăm sóc" expanded={expandedSections[session.session_id] === 4} onPress={() => toggleSection(session, 4)}>
                      {loadingSections[`4:${session.session_id}`] ? <ActivityIndicator color={theme.colors.primary[600]} /> : (
                        <>
                          <ReportRow label="Lượt kiểm tra khay" value={details?.inspectionCount == null ? 'Chưa tải được' : `${details.inspectionCount} lượt`} />
                          <AppText variant="caption" color={theme.colors.text.secondary}>Chi tiết nhật ký được lưu theo từng khay trong lịch sử nuôi trồng.</AppText>
                        </>
                      )}
                    </ReportSection>
                    <ReportSection title="05 · Kết quả thu hoạch" description="Sản lượng và chất lượng nấm" expanded={expandedSections[session.session_id] === 5} onPress={() => toggleSection(session, 5)}>
                      <ReportRow label="Tổng khối lượng" value={kg(harvest?.total_weight_kg)} />
                      <ReportRow label="Dùng được" value={kg(harvest?.usable_weight_kg)} />
                      <ReportRow label="Loại bỏ" value={kg(harvest?.rejected_weight_kg)} />
                      {!!harvest?.images?.length && (
                        <View style={styles.harvestPhotos}>
                          <AppText variant="captionMedium" weight="bold">Ảnh thu hoạch</AppText>
                          {harvest.images.map((photo, index) => (
                            <Image
                              key={photo.url}
                              source={{ uri: photo.url }}
                              resizeMode="contain"
                              style={styles.harvestPhoto}
                              accessible
                              accessibilityLabel={`Ảnh thu hoạch ${index + 1} của phiên ${session.session_id}`}
                            />
                          ))}
                        </View>
                      )}
                    </ReportSection>
                    <ReportSection title="06 · Bàn giao" description="Kết quả cuối cùng, bàn giao" expanded={expandedSections[session.session_id] === 6} onPress={() => toggleSection(session, 6)}>
                      <HandoverDetails orderId={orderId} session={session} method={handoverMethod} />
                    </ReportSection>
                  </AppCard>
                );
              })}

            </>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

function HandoverDetails({ orderId, session, method }: {
  orderId: number | null;
  session: CustomerCultivationStatus['sessions'][number];
  method?: 'PICKUP' | 'DELIVERY' | null;
}) {
  const { user } = useAuth();
  const { currentData, isFetching, isError, refetch } = useGetOrderShipmentsQuery(
    { orderId: orderId ?? 0, accountId: user?.id || '' },
    { skip: !user || orderId === null || method !== 'DELIVERY', refetchOnMountOrArgChange: true, pollingInterval: 30000 }
  );
  const shipment = currentData?.some(item => item.harvest_request_id != null)
    ? shipmentForRequest(currentData, session.harvest_request_id)
    : latestShipment(currentData ?? []);
  const fee = shipmentFee(shipment);

  return (
    <>
      <ReportRow label="Phương thức" value={method === 'PICKUP' ? 'Khách nhận tại trại' : method === 'DELIVERY' ? 'Giao hàng tận nơi' : 'Chưa ghi nhận'} />
      <ReportRow label="Trạng thái" value={session.harvest_request_status === 'COMPLETED' ? 'Đã xác nhận hoàn tất' : 'Chưa có xác nhận bàn giao'} />
      <ReportRow label="Hoàn tất bàn giao" value={formatTimestamp(session.handover_completed_at)} />
      {method === 'PICKUP' ? (
        <ReportRow label="Lịch hẹn nhận" value={formatTimestamp(session.scheduled_at)} />
      ) : method === 'DELIVERY' ? (
        <>
          <ReportRow label="Địa chỉ đã chọn" value={session.delivery_address || 'Chưa ghi nhận'} />
          <AppText variant="captionMedium" weight="bold" style={styles.shipmentHeading}>Vận đơn mới nhất của đơn hàng</AppText>
          <AppText variant="caption" color={theme.colors.text.secondary}>
            Vận đơn này dùng chung cho cả đơn hàng.
          </AppText>
          {!user ? (
            <AppText variant="caption" color={theme.colors.error.main}>Vui lòng đăng nhập để xem vận đơn.</AppText>
          ) : orderId === null ? (
            <AppText variant="caption" color={theme.colors.error.main}>Không xác định được đơn hàng để xem vận đơn.</AppText>
          ) : isError ? (
            <>
              <AppText variant="caption" color={theme.colors.error.main}>Không tải được thông tin vận đơn.</AppText>
              <AppButton title="Thử lại" variant="outline" size="sm" onPress={() => void refetch()} />
            </>
          ) : isFetching && !currentData ? (
            <ActivityIndicator color={theme.colors.primary[600]} />
          ) : !shipment ? (
            <AppText variant="caption" color={theme.colors.text.secondary}>Chưa có vận đơn cho đơn hàng.</AppText>
          ) : (
            <>
              <ReportRow label="Trạng thái giao" value={shipmentLabel(shipment.status)} />
              <ReportRow label="Người nhận" value={shipment.recipient_name || 'Chưa ghi nhận'} />
              <ReportRow label="Số điện thoại" value={shipment.recipient_phone || 'Chưa ghi nhận'} />
              <ReportRow label="Địa chỉ vận đơn" value={shipment.address || 'Chưa ghi nhận'} />
              <ReportRow label="Đơn vị vận chuyển" value={shipment.carrier || 'Chưa cập nhật'} />
              <ReportRow label={fee.label} value={fee.amount == null ? 'Chưa cập nhật' : formatVND(fee.amount)} />
              <ReportRow label="Gửi vận chuyển" value={formatTimestamp(shipment.shipped_at)} />
              {shipment.status === 'DELIVERED' || shipment.status === 'RETURNED' ? (
                <ReportRow label={shipment.status === 'RETURNED' ? 'Lần giao trước' : 'Đã giao lúc'} value={formatTimestamp(shipment.delivered_at)} />
              ) : null}
            </>
          )}
        </>
      ) : null}
    </>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <View style={styles.metric}><AppText variant="caption" color={theme.colors.text.secondary}>{label}</AppText><AppText variant="title" weight="bold">{value}</AppText></View>;
}

function ReportSection({
  title,
  description,
  expanded,
  onPress,
  children,
}: React.PropsWithChildren<{ title: string; description: string; expanded: boolean; onPress: () => void }>) {
  return (
    <View style={styles.section}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={onPress} style={styles.sectionHeader}>
        <View style={styles.sectionNumber}>
          <AppText variant="caption" weight="bold">{title.slice(0, 2)}</AppText>
        </View>
        <View style={styles.sectionHeading}>
          <AppText variant="captionMedium" weight="bold" color={theme.colors.text.primary}>{title.slice(5)}</AppText>
          <AppText variant="caption" color={theme.colors.text.secondary}>{description}</AppText>
        </View>
        <Ionicons name={expanded ? 'chevron-down' : 'chevron-forward'} size={16} color={theme.colors.text.muted} />
      </Pressable>
      {expanded ? <View style={styles.sectionContent}>{children}</View> : null}
    </View>
  );
}

function ReportRow({ label, value }: { label: string; value: string }) {
  return <View style={styles.row}><AppText variant="caption" numberOfLines={1} color={theme.colors.text.secondary}>{label}</AppText><AppText variant="captionMedium" weight="bold" style={styles.rowValue}>{value}</AppText></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background.default },
  header: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, padding: theme.spacing.base, borderBottomWidth: 1, borderBottomColor: theme.colors.border.light, backgroundColor: theme.colors.background.paper },
  headerIcon: { width: 42, height: 42, borderRadius: theme.borderRadius.md, backgroundColor: theme.colors.primary[50], alignItems: 'center', justifyContent: 'center' },
  headerCopy: { flex: 1, gap: 2 },
  content: { padding: theme.spacing.base, gap: theme.spacing.md, paddingBottom: theme.spacing['2xl'] },
  overview: { gap: theme.spacing.md },
  environmentMetrics: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.md },
  metric: { flexGrow: 1, minWidth: '28%', gap: 3 },
  sessionCard: { gap: theme.spacing.md },
  sessionTitle: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
  section: { borderTopWidth: 1, borderTopColor: theme.colors.border.light },
  sectionHeader: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, paddingVertical: theme.spacing.xs },
  sectionNumber: { width: 24, height: 24, borderRadius: theme.borderRadius.sm, backgroundColor: theme.colors.background.subtle, alignItems: 'center', justifyContent: 'center' },
  sectionHeading: { flex: 1, gap: 1 },
  sectionContent: { gap: theme.spacing.xs, paddingBottom: theme.spacing.sm, paddingLeft: 32 },
  harvestPhotos: { gap: theme.spacing.sm, marginTop: theme.spacing.sm },
  harvestPhoto: { width: '100%', aspectRatio: 4 / 3, borderRadius: theme.borderRadius.md, backgroundColor: theme.colors.background.subtle },
  shipmentHeading: { marginTop: theme.spacing.sm },
  lifecycleList: { gap: theme.spacing.sm, paddingTop: theme.spacing.xs },
  lifecycleItem: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.sm },
  lifecycleMarker: { width: 24, height: 24, borderRadius: theme.borderRadius.full, backgroundColor: theme.colors.success.light, alignItems: 'center', justifyContent: 'center' },
  lifecycleCopy: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: theme.spacing.sm },
  rowValue: { flexShrink: 1, textAlign: 'right' },
});
