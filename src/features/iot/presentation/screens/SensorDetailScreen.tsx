import { useRealtimeRefresh } from '@/app/providers/RealtimeProvider';
import { EnvironmentFloorPicker } from '../../../analytics/presentation/components/EnvironmentFloorPicker';
import { useLiveEnvironment } from '../../../analytics/presentation/hooks/useLiveEnvironment';
import { useAuth } from '../../../auth';
import { AppAlert as Alert } from '../../../../shared/components/feedback/AppDialog';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { theme } from '../../../../core/theme';
import {
  AppButton,
  AppCard,
  AppDivider,
  AppHeader,
  AppText,
  ScreenContainer,
} from '../../../../shared/components';
import {
  FloorMapping,
  IotMaster,
  IotSensor,
} from '../../domain/entities/Iot';
import { iotRepository } from '../../data/repositories/IotRepository';
import { formatMistingBoolean, formatMistingCode } from '../../utils/mistingI18n';
import {
  FloorEnvironmentChartCard,
} from '../../../analytics';

export const SensorDetailScreen: React.FC = () => {
  const router = useRouter();
  const { floorId } = useLocalSearchParams<{ floorId?: string }>();
  // Hardware Masters & Sensors State
  const [masters, setMasters] = useState<IotMaster[]>([]);
  const [selectedMasterId, setSelectedMasterId] = useState<string>('');
  const currentMaster = React.useRef('');
  const [sensors, setSensors] = useState<IotSensor[]>([]);
  const [sensorKey, setSensorKey] = useState<string | null>(null);
  const [floors, setFloors] = useState<FloorMapping[] | null>(null);
  const [loading, setLoading] = useState(true);

  // Shared rolling live series; no full-history request on this screen.
  const { user } = useAuth();
  const liveEnvironment = useLiveEnvironment(user?.id || '', !!user);
  const chartHistory = liveEnvironment.chart;
  const envLoading = liveEnvironment.isFetching;
  const envError = liveEnvironment.error?.message;
  const [pullRefreshing, setPullRefreshing] = useState(false);


  const chartFloors = chartHistory?.floors ?? [];
  const chartFloor = chartFloors.find(floor => String(floor.floorId) === floorId) ?? chartFloors[0];

  const master = masters.find(item => item.masterId === selectedMasterId);
  const floorsByNode = new Map(
    (floors ?? []).filter(floor => master && String(floor.master_id) === String(master.id))
      .map(floor => [Number(floor.node_address), floor])
  );
  const assignedSensors = sensors.flatMap(sensor => {
    const floor = floorsByNode.get(Number(sensor.nodeId));
    if (!floor || sensor.masterId !== selectedMasterId) return [];
    return [{
      sensor,
      key: `${sensor.masterId}/${sensor.nodeId}/${sensor.sensorId}`,
      label: `${liveEnvironment.getRoomName(floor.room_id)} · Tầng ${floor.floor_number}`,
      floorName: floor.floor_name,
    }];
  });
  const selection = assignedSensors.find(item => item.key === sensorKey) ?? assignedSensors[0];
  const selectedSensor = selection?.sensor;

  const refetchLive = liveEnvironment.refetch;

  // Load masters, floors & hardware sensors
  const loadMasters = useCallback(async () => {
    try {
      setLoading(true);
      const [mastersData, floorsData] = await Promise.all([
        iotRepository.getMasters(),
        iotRepository.getFloors().catch(() => null),
      ]);
      setMasters(mastersData);
      setFloors(floorsData);

      if (mastersData.length > 0) {
        const firstMasterId = mastersData.find(master => master.masterId === currentMaster.current)?.masterId ?? mastersData[0].masterId;
        currentMaster.current = firstMasterId;
        setSelectedMasterId(firstMasterId);

        const sensorsData = await iotRepository.getMasterSensors(firstMasterId);
        if (currentMaster.current !== firstMasterId) return;
        setSensors(sensorsData);
      }
    } catch (err: unknown) {
      Alert.alert(
        'Lỗi nạp cảm biến',
        typeof err === 'string'
          ? err
          : err instanceof Error
          ? err.message
          : 'Không thể kết nối đến máy chủ IoT.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void loadMasters(); }, [loadMasters]));

  // Manual pull-to-refresh
  const handlePullRefresh = useCallback(async () => {
    setPullRefreshing(true);
    try {
      await Promise.all([
        loadMasters(),
        refetchLive(),
      ]);
    } finally {
      setPullRefreshing(false);
    }
  }, [loadMasters, refetchLive]);

  // When master selection changes
  const handleSelectMaster = async (masterId: string) => {
    currentMaster.current = masterId;
    setSelectedMasterId(masterId);
    setSensors([]);
    try {
      const sensorsData = await iotRepository.getMasterSensors(masterId);
      if (currentMaster.current !== masterId) return;
      setSensors(sensorsData);
    } catch {
      // Ignore
    }
  };

  const room = {
    roomType: 'room' as const,
    ids: [masters.find(master => master.masterId === selectedMasterId)?.cultivationRoomId],
    accepts: (event: { masterId?: string }) => event.masterId === selectedMasterId,
  };
  useRealtimeRefresh('iot:sensor.updated', async () => {
    const readings = await iotRepository.getMasterSensors(selectedMasterId);
    if (currentMaster.current !== selectedMasterId) return;
    setSensors(readings);
    await refetchLive();
  }, room);
  useRealtimeRefresh('iot:master.status.updated', async () => setMasters(await iotRepository.getMasters()), room);

  return (
    <ScreenContainer
      scrollable
      edges={['left', 'right']}
      refreshControl={
        <RefreshControl
          refreshing={pullRefreshing}
          onRefresh={handlePullRefresh}
          colors={[theme.colors.primary[500]]}
          tintColor={theme.colors.primary[500]}
        />
      }
    >
      <AppHeader
        title="Cảm biến & Biểu đồ"
        showBack
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/(tabs)');
        }}
      />

      <View style={styles.content}>
        {/* Live climate curves with independent temperature and humidity axes. */}
        <View style={styles.chartSection}>
          <View style={styles.sectionTitleRow}>
            <Ionicons name="stats-chart" size={18} color={theme.colors.primary[600]} />
            <AppText variant="label" weight="bold">
              BIỂU ĐỒ VI KHÍ HẬU TRỰC TIẾP
            </AppText>
          </View>

          {liveEnvironment.error && chartHistory && (
            <AppText variant="caption" color={theme.colors.text.secondary}>
              Mất kết nối cảm biến. Đang hiển thị dữ liệu gần nhất.
            </AppText>
          )}
          {envLoading && !chartHistory ? (
            <AppCard elevation="xs" style={styles.loadingCard}>
              <ActivityIndicator size="small" color={theme.colors.primary[500]} />
              <AppText variant="bodySmall" color={theme.colors.text.secondary}>
                Đang nạp dữ liệu biểu đồ từ máy chủ...
              </AppText>
            </AppCard>
          ) : envError && !chartHistory ? (
            <AppCard elevation="xs" style={styles.errorCard}>
              <View style={styles.errorHeader}>
                <Ionicons name="alert-circle" size={20} color={theme.colors.error.main} />
                <AppText variant="bodySmall" weight="bold" color={theme.colors.error.main}>
                  Lỗi nạp dữ liệu vi khí hậu
                </AppText>
              </View>
              <AppText variant="caption" color={theme.colors.text.secondary}>
                {envError}
              </AppText>
              <AppButton
                title="Thử lại"
                variant="outline"
                size="sm"
                onPress={() => refetchLive()}
                style={styles.retryButton}
              />
            </AppCard>
          ) : chartFloor ? (
            <View style={styles.floorsListContainer}>
              <EnvironmentFloorPicker getRoomName={liveEnvironment.getRoomName} floors={chartFloors} selectedId={chartFloor.floorId} onSelect={id => router.setParams({ floorId: String(id) })} />
              {chartFloor.points.length > 0 ? (
                <FloorEnvironmentChartCard
                  key={chartFloor.floorId}
                  floor={chartFloor}
                  roomName={liveEnvironment.getRoomName(chartFloor.roomId)}
                  from={chartHistory?.from}
                  to={chartHistory?.to}
                  bucketMs={chartHistory?.bucketMs}
                  live
                />
              ) : <AppText variant="bodySmall">Chưa có số đo cho tầng này.</AppText>}
            </View>
          ) : (
            <AppCard elevation="xs" style={styles.emptyCard}>
              <Ionicons name="information-circle-outline" size={24} color={theme.colors.text.muted} />
              <AppText variant="bodySmall" color={theme.colors.text.secondary}>
                Chưa có dữ liệu tầng
              </AppText>
            </AppCard>
          )}
        </View>

        {/* ================= 2. CHI TIẾT CẢM BIẾN VẬT LÝ THEO MASTER & TẦNG ================= */}
        <View style={styles.hardwareSection}>
          <View style={styles.sectionTitleRow}>
            <Ionicons name="hardware-chip-outline" size={18} color={theme.colors.primary[600]} />
            <AppText variant="label" weight="bold">
              THÔNG SỐ CẢM BIẾN VẬT LÝ THỜI GIAN THỰC
            </AppText>
          </View>

          {loading && <ActivityIndicator color={theme.colors.primary[500]} />}
          {/* Master Selector */}
          <View style={styles.selectorGroup}>
            <AppText variant="label" color={theme.colors.text.muted}>
              CHỌN MASTER IOT:
            </AppText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsRow}>
              {masters.map((m) => {
                const isSel = m.masterId === selectedMasterId;
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => handleSelectMaster(m.masterId)}
                    style={[styles.pill, isSel && styles.pillActive]}
                  >
                    <Ionicons
                      name="hardware-chip-outline"
                      size={16}
                      color={isSel ? '#FFFFFF' : theme.colors.text.secondary}
                    />
                    <AppText
                      variant="caption"
                      weight={isSel ? 'bold' : 'normal'}
                      color={isSel ? '#FFFFFF' : theme.colors.text.primary}
                    >
                      {m.masterId} ({formatMistingCode('reportedStatus', m.reportedStatus)})
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Sensors of Selected Master */}
          {assignedSensors.length > 0 && (
            <View style={styles.selectorGroup}>
              <AppText variant="label" color={theme.colors.text.muted}>
                CHỌN TẦNG NUÔI TRỒNG (CẢM BIẾN VI KHÍ HẬU):
              </AppText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsRow}>
                {assignedSensors.map(({ sensor: s, key, label }) => {
                  const isSel = selection?.key === key;
                  return (
                    <Pressable
                      key={key}
                      onPress={() => setSensorKey(key)}
                      style={[styles.pill, isSel && styles.pillActive]}
                    >
                      <Ionicons
                        name="layers-outline"
                        size={16}
                        color={isSel ? '#FFFFFF' : theme.colors.text.secondary}
                      />
                      <AppText
                        variant="caption"
                        weight={isSel ? 'bold' : 'normal'}
                        color={isSel ? '#FFFFFF' : theme.colors.text.primary}
                      >
                        {label} (Node {s.nodeId}) • Cảm biến {s.sensorId}
                      </AppText>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Current Sensor Realtime Overview Card */}
          {selectedSensor ? (
            <AppCard elevation="sm" style={styles.sensorCard}>
              <View style={styles.cardHeaderRow}>
                <View>
                  <AppText variant="title" weight="bold">
                    {selection.label} — Cảm biến {selectedSensor.sensorId}
                  </AppText>
                  <AppText variant="caption" color={theme.colors.text.secondary}>
                    {selection.floorName
                      ? `${selection.floorName} • `
                      : ''}
                    Phần cứng: Node #{selectedSensor.nodeId} • Master: {selectedSensor.masterId}
                  </AppText>
                </View>

                <View
                  style={[
                    styles.okBadge,
                    {
                      backgroundColor: selectedSensor.ok
                        ? 'rgba(34, 197, 94, 0.15)'
                        : 'rgba(239, 68, 68, 0.15)',
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    weight="bold"
                    color={selectedSensor.ok ? theme.colors.success.dark : theme.colors.error.main}
                  >
                    {formatMistingBoolean('sensorValid', selectedSensor.ok)}
                  </AppText>
                </View>
              </View>

              <AppDivider spacing="sm" />

              {/* Metrics */}
              <View style={styles.metricsRow}>
                <View style={styles.metricItem}>
                  <AppText variant="caption" color={theme.colors.text.muted}>
                    Nhiệt độ hiện tại
                  </AppText>
                  <AppText variant="h2" weight="bold" color="#8B5CF6">
                    {selectedSensor.temperature != null ? `${Number(selectedSensor.temperature).toFixed(2)} °C` : '—'}
                  </AppText>
                </View>

                <AppDivider orientation="vertical" spacing="md" />

                <View style={styles.metricItem}>
                  <AppText variant="caption" color={theme.colors.text.muted}>
                    Độ ẩm hiện tại
                  </AppText>
                  <AppText variant="h2" weight="bold" color="#14B8A6">
                    {selectedSensor.humidity != null ? `${Number(selectedSensor.humidity).toFixed(2)} %` : '—'}
                  </AppText>
                </View>
              </View>

              <AppDivider spacing="xs" />

              {/* Timestamps */}
              <View style={styles.timestampBox}>
                <View style={styles.tsRow}>
                  <AppText variant="caption" color={theme.colors.text.secondary}>
                    Thời điểm nhận backend:
                  </AppText>
                  <AppText variant="captionMedium">
                    {selectedSensor.lastReceivedAt
                      ? new Date(selectedSensor.lastReceivedAt).toLocaleTimeString('vi-VN')
                      : 'Chưa nhận'}
                  </AppText>
                </View>
                <View style={styles.tsRow}>
                  <AppText variant="caption" color={theme.colors.text.secondary}>
                    Giá trị hợp lệ gần nhất:
                  </AppText>
                  <AppText variant="captionMedium">
                    {selectedSensor.lastValidAt
                      ? new Date(selectedSensor.lastValidAt).toLocaleTimeString('vi-VN')
                      : 'N/A'}
                  </AppText>
                </View>
                {selectedSensor.retained && (
                  <View style={styles.tsRow}>
                    <AppText variant="caption" color={theme.colors.warning.dark}>
                      Trạng thái bản tin:
                    </AppText>
                    <AppText variant="caption" color={theme.colors.warning.dark}>
                      Retained (Có thể đã cũ từ broker)
                    </AppText>
                  </View>
                )}
              </View>
            </AppCard>
          ) : (
            <View style={styles.emptyCard}>
              <AppText variant="bodySmall" color={theme.colors.text.secondary}>
                {loading ? 'Đang tải cảm biến…' : floors === null ? 'Chưa tải được thông tin tầng.' : 'Master này chưa có dữ liệu cảm biến từ node đã gán tầng.'}
              </AppText>
            </View>
          )}
        </View>
      </View>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing['2xl'],
    gap: theme.spacing.lg,
  },
  centerLoading: {
    paddingVertical: theme.spacing['2xl'],
    alignItems: 'center',
  },
  loadingText: {
    marginTop: theme.spacing.sm,
  },
  chartSection: {
    gap: theme.spacing.sm,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  floorsListContainer: {
    gap: theme.spacing.md,
  },
  loadingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
  },
  errorCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    gap: theme.spacing.xs,
    borderWidth: 1,
    borderColor: theme.colors.error.light,
  },
  errorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: theme.spacing.xs,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.xs,
  },
  hardwareSection: {
    gap: theme.spacing.sm,
  },
  selectorGroup: {
    gap: theme.spacing.xs,
  },
  pillsRow: {
    gap: theme.spacing.xs,
    paddingVertical: theme.spacing.xs,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
    backgroundColor: '#FFFFFF',
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border.light,
  },
  pillActive: {
    backgroundColor: theme.colors.primary[600],
    borderColor: theme.colors.primary[600],
  },
  sensorCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    gap: theme.spacing.xs,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  okBadge: {
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.full,
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
  },
  metricItem: {
    alignItems: 'center',
    flex: 1,
  },
  timestampBox: {
    gap: 4,
    paddingTop: theme.spacing.xs,
  },
  tsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});
