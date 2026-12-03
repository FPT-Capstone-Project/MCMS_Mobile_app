import { useRealtimeRefresh } from '@/app/providers/RealtimeProvider';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { theme } from '../../../../core/theme';
import { AppButton, AppCard, AppText } from '../../../../shared/components';
import { AppModal } from '../../../../shared/components/feedback/AppDialog';
import { MushroomImage } from '../../../../shared/components/MushroomImage';
import { useAuth } from '../../../auth';
import { spawnStageLabel } from '../../../cultivation/domain/sessionWorkflow';
import { useGetCustomerSpawnInspectionsQuery } from '../../data/customerSessionApi';
import type { CustomerSpawnInspection } from '../../domain/entities/Order';

type ReportImage = CustomerSpawnInspection['images'][number];

const conditionLabels: Record<string, string> = {
  NORMAL: 'Bình thường',
  WARNING: 'Cần theo dõi',
  ABNORMAL: 'Bất thường',
};

const conditionAppearance: Record<string, {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  color: string;
  backgroundColor: string;
}> = {
  NORMAL: { icon: 'checkmark-circle', color: theme.colors.success.dark, backgroundColor: theme.colors.success.light },
  WARNING: { icon: 'alert-circle', color: theme.colors.warning.dark, backgroundColor: theme.colors.warning.light },
  ABNORMAL: { icon: 'close-circle', color: theme.colors.error.dark, backgroundColor: theme.colors.error.light },
};

const unknownConditionAppearance = {
  icon: 'help-circle' as const,
  color: theme.colors.text.secondary,
  backgroundColor: theme.colors.neutral[100],
};

function ReportMetric({ label, value, icon, color }: {
  label: string;
  value: number;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  color: string;
}) {
  return (
    <View style={styles.metric}>
      <View style={styles.metricLabel}>
        <Ionicons name={icon} size={15} color={color} />
        <AppText variant="caption" color={theme.colors.text.secondary} style={styles.metricLabelText}>
          {label}
        </AppText>
      </View>
      <AppText variant="bodyMedium" weight="bold" color={theme.colors.text.primary}>
        {value} bịch
      </AppText>
    </View>
  );
}

function dateKey(timestamp: string): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dateLabel(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function CustomerSpawnReports({ orderId, sessionId, mushroomName, mushroomImageUri }: {
  orderId: number;
  sessionId: number;
  mushroomName: string;
  mushroomImageUri?: string;
}) {
  const { user } = useAuth();
  const accountId = user?.id ? String(user.id) : '';
  const { currentData, isLoading, isFetching, error, refetch } = useGetCustomerSpawnInspectionsQuery(
    { orderId, sessionId, accountId },
    { skip: !accountId, refetchOnMountOrArgChange: true },
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [photo, setPhoto] = useState<ReportImage | null>(null);
  const dates = useMemo(
    () => [...new Set((currentData ?? []).map((report) => dateKey(report.inspected_at)))].sort().reverse(),
    [currentData],
  );
  const activeDate = selectedDate && dates.includes(selectedDate) ? selectedDate : dates[0];
  const reports = currentData?.filter((report) => dateKey(report.inspected_at) === activeDate) ?? [];

  useRealtimeRefresh('cultivation:session.updated', refetch, {
    enabled: !!accountId,
    roomType: 'session',
    ids: [sessionId],
    accepts: (event) => !!event.changeType?.startsWith('SPAWN_INSPECTION')
      || event.changeType === 'SPAWN_REPLACEMENT_ISSUED',
  });

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeading}>
        <View style={styles.sectionTitle}>
          <Ionicons name="calendar-outline" size={18} color={theme.colors.primary[700]} />
          <AppText variant="bodyMedium" weight="bold">Báo cáo phôi</AppText>
        </View>
        {activeDate ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Chọn ngày xem báo cáo phôi"
            onPress={() => setDatePickerVisible(true)}
            style={styles.dateSelector}
          >
            <AppText variant="captionMedium" weight="semibold" color={theme.colors.primary[700]}>
              {dateLabel(activeDate)}
            </AppText>
            <Ionicons name="chevron-down" size={15} color={theme.colors.primary[700]} />
          </Pressable>
        ) : null}
      </View>

      {!accountId ? (
        <AppText variant="caption" color={theme.colors.text.secondary}>Vui lòng đăng nhập để xem báo cáo phôi.</AppText>
      ) : isLoading || (!currentData && isFetching) ? (
        <View style={styles.state}>
          <ActivityIndicator color={theme.colors.primary[600]} />
          <AppText variant="caption" color={theme.colors.text.secondary}>Đang tải báo cáo phôi...</AppText>
        </View>
      ) : error ? (
        <View style={styles.state}>
          <AppText variant="caption" color={theme.colors.error.main} align="center">
            {error.message || 'Không thể tải báo cáo phôi.'}
          </AppText>
          <AppButton title="Thử lại" variant="outline" size="sm" onPress={() => void refetch()} />
        </View>
      ) : reports.length === 0 ? (
        <View style={styles.state}>
          <AppText variant="caption" color={theme.colors.text.secondary} align="center">
            Chưa có báo cáo kiểm tra phôi cho phiên này.
          </AppText>
        </View>
      ) : reports.map((report) => {
        const condition = conditionAppearance[report.condition] ?? unknownConditionAppearance;
        return (
        <AppCard key={report.inspection_id} elevation="xs" style={styles.reportCard}>
          <View style={styles.reportHeader}>
            <MushroomImage uri={mushroomImageUri} name={mushroomName} compact />
            <View style={styles.reportHeading}>
              <AppText variant="bodyMedium" weight="bold">
                {spawnStageLabel(report.stage === 'RESTING' ? 'SPAWN_RESTING' : report.stage)}
              </AppText>
              <View style={styles.reportMeta}>
                <Ionicons name="time-outline" size={14} color={theme.colors.text.secondary} />
                <AppText variant="caption" color={theme.colors.text.secondary} style={styles.reportMetaText}>
                  {new Date(report.inspected_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                  {report.inspected_by_name ? ` · ${report.inspected_by_name}` : ''}
                </AppText>
              </View>
            </View>
          </View>

          <View style={styles.summary}>
            <View style={styles.summaryHeader}>
              <View style={styles.summaryLabel}>
                <Ionicons name="clipboard-outline" size={17} color={theme.colors.primary[700]} />
                <AppText variant="caption" weight="semibold" color={theme.colors.text.secondary}>
                  Đã kiểm tra
                </AppText>
              </View>
              <AppText variant="bodyMedium" weight="bold">{report.total_checked} bịch</AppText>
            </View>
            <View style={styles.conditionRow}>
              <AppText variant="caption" color={theme.colors.text.secondary}>Tình trạng</AppText>
              <View style={[styles.conditionBadge, { backgroundColor: condition.backgroundColor }]}>
                <Ionicons name={condition.icon} size={15} color={condition.color} />
                <AppText variant="caption" weight="semibold" color={condition.color}>
                  {conditionLabels[report.condition] ?? report.condition}
                </AppText>
              </View>
            </View>
            <View style={styles.metrics}>
              <ReportMetric label="Bình thường" value={report.normal_quantity} icon="checkmark-circle-outline" color={theme.colors.success.dark} />
              <ReportMetric label="Cần theo dõi" value={report.warning_quantity} icon="alert-circle-outline" color={theme.colors.warning.dark} />
              <ReportMetric label="Bất thường" value={report.abnormal_quantity} icon="close-circle-outline" color={theme.colors.error.dark} />
            </View>
          </View>
          <View style={styles.extraDetails}>
            <View style={styles.detailRow}>
              <Ionicons name="swap-horizontal-outline" size={17} color={theme.colors.primary[700]} />
              <AppText variant="caption" color={theme.colors.text.secondary}>
                Đã thay: <AppText variant="caption" weight="semibold">{report.replacement_quantity} bịch</AppText>
              </AppText>
            </View>
            {report.next_check_at ? (
              <View style={styles.detailRow}>
                <Ionicons name="calendar-outline" size={17} color={theme.colors.primary[700]} />
                <AppText variant="caption" color={theme.colors.text.secondary} style={styles.detailText}>
                  Kiểm tra tiếp: <AppText variant="caption" weight="semibold">{new Date(report.next_check_at).toLocaleString('vi-VN')}</AppText>
                </AppText>
              </View>
            ) : null}
          </View>
          {report.notes ? (
            <View style={styles.notes}>
              <View style={styles.detailRow}>
                <Ionicons name="document-text-outline" size={17} color={theme.colors.primary[700]} />
                <AppText variant="caption" weight="bold">Ghi chú chi tiết</AppText>
              </View>
              <AppText variant="bodySmall" color={theme.colors.text.secondary}>{report.notes}</AppText>
            </View>
          ) : null}
          {report.images.length ? (
            <View style={styles.notes}>
              <View style={styles.detailRow}>
                <Ionicons name="images-outline" size={17} color={theme.colors.primary[700]} />
                <AppText variant="caption" weight="bold">Ảnh thực tế ({report.images.length})</AppText>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoList}>
                {report.images.map((image) => (
                  <Pressable
                    key={image.image_id}
                    accessibilityRole="imagebutton"
                    accessibilityLabel={image.caption || 'Mở ảnh báo cáo phôi'}
                    onPress={() => setPhoto(image)}
                    style={styles.photoButton}
                  >
                    <Image source={{ uri: image.image_url }} style={styles.thumbnail} contentFit="cover" />
                    <View style={styles.photoZoom}>
                      <Ionicons name="expand-outline" size={14} color={theme.colors.text.inverse} />
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : (
            <AppText variant="caption" color={theme.colors.text.muted}>Báo cáo này chưa có ảnh thực tế.</AppText>
          )}
        </AppCard>
        );
      })}

      <AppModal visible={datePickerVisible} transparent animationType="slide" onRequestClose={() => setDatePickerVisible(false)}>
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setDatePickerVisible(false)} />
          <View style={styles.dateModal}>
            <View style={styles.modalHeader}>
              <AppText variant="bodyMedium" weight="bold">Chọn ngày báo cáo phôi</AppText>
              <Pressable accessibilityRole="button" accessibilityLabel="Đóng chọn ngày" onPress={() => setDatePickerVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={theme.colors.text.secondary} />
              </Pressable>
            </View>
            <ScrollView>
              {dates.map((date) => (
                <Pressable
                  key={date}
                  accessibilityRole="button"
                  accessibilityState={{ selected: date === activeDate }}
                  style={[styles.dateRow, date === activeDate && styles.dateRowSelected]}
                  onPress={() => { setSelectedDate(date); setDatePickerVisible(false); }}
                >
                  <AppText variant="bodySmall" weight={date === activeDate ? 'bold' : 'medium'}>{dateLabel(date)}</AppText>
                  {date === activeDate ? <Ionicons name="checkmark-circle" size={20} color={theme.colors.primary[700]} /> : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </AppModal>
      <AppModal visible={photo !== null} transparent animationType="fade" onRequestClose={() => setPhoto(null)}>
        <View style={styles.photoBackdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel="Đóng ảnh" onPress={() => setPhoto(null)} style={styles.closePhoto}>
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </Pressable>
          {photo ? (
            <>
              <Image source={{ uri: photo.image_url }} style={styles.fullscreenPhoto} contentFit="contain" />
              {photo.caption ? <AppText variant="bodySmall" color="#FFFFFF">{photo.caption}</AppText> : null}
            </>
          ) : null}
        </View>
      </AppModal>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.spacing.sm },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.xs },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs, flex: 1 },
  dateSelector: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.spacing.sm, paddingVertical: theme.spacing.xs, borderRadius: theme.borderRadius.md, backgroundColor: theme.colors.primary[50] },
  state: { alignItems: 'center', gap: theme.spacing.sm, padding: theme.spacing.md },
  reportCard: { gap: theme.spacing.md },
  reportHeader: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
  reportHeading: { flex: 1, gap: theme.spacing.xxs },
  reportMeta: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
  reportMetaText: { flexShrink: 1 },
  summary: { gap: theme.spacing.sm, padding: theme.spacing.md, borderRadius: theme.borderRadius.md, backgroundColor: theme.colors.neutral[50] },
  summaryHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: theme.spacing.sm },
  summaryLabel: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs, flexShrink: 1 },
  conditionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: theme.spacing.xs },
  conditionBadge: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs, paddingHorizontal: theme.spacing.sm, paddingVertical: theme.spacing.xs, borderRadius: theme.borderRadius.full },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs, paddingTop: theme.spacing.sm, borderTopWidth: 1, borderTopColor: theme.colors.border.default },
  metric: { flex: 1, minWidth: '29%', gap: theme.spacing.xs },
  metricLabel: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.xxs },
  metricLabelText: { flexShrink: 1 },
  extraDetails: { gap: theme.spacing.xs },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
  detailText: { flex: 1 },
  notes: { gap: theme.spacing.xs },
  photoList: { gap: theme.spacing.sm },
  photoButton: { position: 'relative' },
  thumbnail: { width: 104, height: 88, borderRadius: theme.borderRadius.md, backgroundColor: theme.colors.neutral[100] },
  photoZoom: { position: 'absolute', right: theme.spacing.xs, bottom: theme.spacing.xs, padding: theme.spacing.xs, borderRadius: theme.borderRadius.sm, backgroundColor: theme.colors.overlay },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.45)' },
  dateModal: { maxHeight: '75%', padding: theme.spacing.md, gap: theme.spacing.sm, borderTopLeftRadius: theme.borderRadius.xl, borderTopRightRadius: theme.borderRadius.xl, backgroundColor: theme.colors.background.paper },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dateRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: theme.spacing.sm, borderRadius: theme.borderRadius.md },
  dateRowSelected: { backgroundColor: theme.colors.primary[50] },
  photoBackdrop: { flex: 1, backgroundColor: '#000000', justifyContent: 'center', paddingHorizontal: theme.spacing.md },
  closePhoto: { position: 'absolute', top: 56, right: theme.spacing.md, zIndex: 1 },
  fullscreenPhoto: { width: '100%', height: '72%' },
});
