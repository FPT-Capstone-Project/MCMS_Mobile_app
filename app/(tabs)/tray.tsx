import { trayUsageLabel } from '../../src/features/tray/domain/entities/Tray';
import { findFloorCamera } from '../../src/features/monitoring/domain/floorCameras';
import { useCameraLocationsQuery } from '../../src/features/monitoring/data/cameraLocationsApi';
import { useRealtimeRefresh } from '@/app/providers/RealtimeProvider';
import { AppAlert as Alert, AppModal as Modal } from '../../src/shared/components/feedback/AppDialog';
import { TrayMushroomImage } from '../../src/features/iot/presentation/components/TrayMushroomImage';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { AppError } from '../../src/core/errors/appError';
import { theme } from '../../src/core/theme';
import {
  AppButton,
  AppBottomSheet,
  AppCard,
  AppHeader,
  AppIconButton,
  AppText,
  ScreenContainer,
} from '../../src/shared/components';
import {
  CustomerFloorRack,
  CustomerTrayCard,
} from '../../src/features/tray';
import { trayRepository } from '../../src/features/tray/data/repositories/TrayRepository';
import { CustomerTrayDetail } from '../../src/features/tray/presentation/components/CustomerTrayDetail';
import { useAuth } from '../../src/features/auth';
import {
  CultivationSessionAdmin,
  iotRepository,
  AssignSessionModal,
} from '../../src/features/iot';
import {
  DailyTrayInspectionHistoryModal,
  DailyTrayInspectionModal,
} from '../../src/features/cultivation';

type TrayLoadState = 'loading' | 'ready' | 'error';

function getErrorMessage(error: unknown, fallback = 'Không thể tải sơ đồ khay.'): string {
  if (error instanceof AppError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

export default function TrayScreen() {
  const router = useRouter();
  const { data: cameras = [] } = useCameraLocationsQuery();
  const { width, fontScale } = useWindowDimensions();
  const [actionTrayId, setActionTrayId] = useState<number | null>(null);
  const params = useLocalSearchParams<{ sessionId?: string; floorId?: string }>();
  const { canControlIot } = useAuth();
  const [expectedTray, setExpectedTray] = useState<CustomerTrayCard | null>(null);
  const [racks, setRacks] = useState<CustomerFloorRack[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null);
  const accessibleRacks = canControlIot
    ? racks
    : racks.filter((rack) => rack.trays.some((tray) => tray.usage === 'MY_CULTIVATION'));
  const actionTray = actionTrayId === null ? undefined : racks.flatMap(rack => rack.trays).find(tray => tray.id === actionTrayId && isGrowing(tray));
  const [loadState, setLoadState] = useState<TrayLoadState>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Tray Details Modal state
  const [selectedTray, setSelectedTray] = useState<CustomerTrayCard | null>(null);
  // Staff Assign Trays workflow state
  const [assignModalVisible, setAssignModalVisible] = useState(false);
  const [assigningSession, setAssigningSession] = useState<CultivationSessionAdmin | null>(null);
  const [selectedFloorIdForAssign, setSelectedFloorIdForAssign] = useState<number | null>(null);
  const [selectedTrayIdsForAssign, setSelectedTrayIdsForAssign] = useState<number[]>([]);
  const rooms = new Map(accessibleRacks.map(rack => [rack.roomId, rack.roomLabel]));
  const assignmentRoomId = assigningSession
    ? accessibleRacks.find(rack => rack.id === selectedFloorIdForAssign)?.roomId
    : undefined;
  const activeRoomId = assignmentRoomId ?? (selectedRoomId !== null && rooms.has(selectedRoomId)
    ? selectedRoomId : accessibleRacks[0]?.roomId);
  const visibleRacks = accessibleRacks.filter(rack => rack.roomId === activeRoomId);
  const [assignSubmitting, setAssignSubmitting] = useState(false);
  const [availableTrayIdsByFloor, setAvailableTrayIdsByFloor] = useState<Map<number, Set<number>>>(new Map());

  // Daily Inspection workflow state
  const [cultivatingSessionsMap, setCultivatingSessionsMap] = useState<Map<number, CultivationSessionAdmin>>(new Map());
  const [dailyReportSession, setDailyReportSession] = useState<CultivationSessionAdmin | null>(null);
  const [dailyReportSessionTrayId, setDailyReportSessionTrayId] = useState<number | null>(null);
  const [initialQrAction, setInitialQrAction] = useState<'issue' | 'sanitation'>();
  const [dailyModalVisible, setDailyModalVisible] = useState(false);
  const [historyModalVisible, setHistoryModalVisible] = useState(false);

  const openScanner = (tray: CustomerTrayCard | null = null, mode?: 'issue' | 'sanitation') => {
    setInitialQrAction(mode);
    setExpectedTray(tray);
    setDailyReportSession(null);
    setDailyReportSessionTrayId(null);
    setDailyModalVisible(true);
  };

  const loadRacks = useCallback(async () => {
    try {
      setErrorMessage(null);
      const loadedRacks = await trayRepository.getCustomerFloorRacks();
      setRacks(loadedRacks);

      if (canControlIot) {
        try {
          const sessions = await iotRepository.getAdminCultivationSessions();
          setCultivatingSessionsMap(new Map(sessions.map(s => [s.session_id, s])));
        } catch (iotErr) {
          console.warn('Could not load cultivation sessions:', iotErr);
        }
      }

      setLoadState('ready');
    } catch (error: unknown) {
      setErrorMessage(getErrorMessage(error));
      setLoadState('error');
    }
  }, [canControlIot]);
  useRealtimeRefresh('cultivation:session.updated', loadRacks, {
    roomType: 'session',
    ids: racks.flatMap(rack => rack.trays.filter(tray => canControlIot || tray.usage === 'MY_CULTIVATION').map(tray => tray.sessionId)),
  });
  useFocusEffect(
    useCallback(() => {
      void loadRacks();
    }, [loadRacks])
  );

  // Activate Assign Session from navigation query param (e.g. from AdminOrdersScreen)
  useEffect(() => {
    if (!canControlIot || !params.sessionId) return;
    const sId = Number(params.sessionId);
    if (!sId) return;

    let isMounted = true;
    async function activateAssignSessionFromParams() {
      try {
        const readySessions = await iotRepository.getReadyCultivationSessions();
        let target = readySessions.find((s) => s.session_id === sId);
        if (!target) {
          const allSessions = await iotRepository.getAdminCultivationSessions();
          target = allSessions.find((s) => s.session_id === sId);
        }
        if (!isMounted) return;
        if (target) {
          setAssigningSession(target);
          setSelectedTrayIdsForAssign([]);
          if (params.floorId) {
            setSelectedFloorIdForAssign(Number(params.floorId));
          } else {
            setSelectedFloorIdForAssign(null);
          }
        }
      } catch (err) {
        console.warn('Error loading session from params:', err);
      }
    }

    void activateAssignSessionFromParams();
    return () => {
      isMounted = false;
    };
  }, [canControlIot, params.sessionId, params.floorId]);

  // Requirement 3: Fetch available trays for floors from GET /api/cultivation-sessions/admin/available-trays?floorId=...
  useEffect(() => {
    if (!assigningSession) return;

    let isMounted = true;
    async function fetchAvailableTrays() {
      try {
        const floorIds = selectedFloorIdForAssign != null
          ? [selectedFloorIdForAssign]
          : racks.map((r) => r.id);

        const results = await Promise.all(
          floorIds.map(async (fId) => {
            const list = await iotRepository.getAvailableTraysForFloor(fId).catch(() => []);
            return [fId, new Set(list.map((t) => Number(t.tray_id)))] as const;
          })
        );

        if (!isMounted) return;
        setAvailableTrayIdsByFloor((prev) => {
          const next = new Map(prev);
          results.forEach(([fId, set]) => {
            next.set(fId, set);
          });
          return next;
        });
      } catch {
        // Fall back gracefully
      }
    }

    void fetchAvailableTrays();

    return () => {
      isMounted = false;
    };
  }, [assigningSession, selectedFloorIdForAssign, racks]);

  const selectRoom = (roomId: number) => {
    if (roomId === activeRoomId || assignSubmitting) return;
    const switchRoom = () => {
      setSelectedRoomId(roomId);
      setSelectedFloorIdForAssign(null);
      setSelectedTrayIdsForAssign([]);
    };
    if (assigningSession && selectedTrayIdsForAssign.length > 0) {
      Alert.alert('Đổi phòng nuôi?', 'Đổi phòng sẽ bỏ chọn các khay đang xếp cho phiên này.', [
        { text: 'Ở lại', style: 'cancel' }, { text: 'Đổi phòng', onPress: switchRoom },
      ]);
    } else {
      switchRoom();
    }
  };

  const handleRetry = () => {
    setLoadState('loading');
    void loadRacks();
  };

  const handleViewCamera = (cameraId: string) => {
    router.push({
      pathname: '/camera/[cameraId]',
      params: { cameraId },
    });
  };

  const handleViewDetails = (tray: CustomerTrayCard) => setSelectedTray(tray);

  // Assign mode actions
  const handleStartAssignWorkflow = (floorId?: number) => {
    if (floorId != null) {
      setSelectedFloorIdForAssign(floorId);
    }
    setAssignModalVisible(true);
  };

  const handleToggleSelectTrayForAssign = (tray: CustomerTrayCard, floorId: number) => {
    if (!assigningSession) return;
    const requiredTrays = assigningSession.required_trays || assigningSession.tray_quantity || 1;

    if (selectedFloorIdForAssign !== null && selectedFloorIdForAssign !== floorId) {
      Alert.alert(
        'Khác tầng nuôi trồng',
        'Tất cả các khay của một phiên nuôi trồng phải thuộc cùng một tầng. Bạn có muốn đổi sang chọn tầng này không?',
        [
          { text: 'Hủy', style: 'cancel' },
          {
            text: 'Đổi tầng',
            onPress: () => {
              setSelectedFloorIdForAssign(floorId);
              setSelectedTrayIdsForAssign([tray.id]);
            },
          },
        ]
      );
      return;
    }

    if (selectedTrayIdsForAssign.includes(tray.id)) {
      const next = selectedTrayIdsForAssign.filter((id) => id !== tray.id);
      setSelectedTrayIdsForAssign(next);
      if (next.length === 0) {
        setSelectedFloorIdForAssign(null);
      }
    } else {
      if (selectedTrayIdsForAssign.length >= requiredTrays) {
        Alert.alert(
          'Đã chọn đủ số lượng',
          `Phiên nuôi trồng này yêu cầu ${requiredTrays} khay. Vui lòng bỏ chọn một khay nếu muốn đổi vị trí.`
        );
        return;
      }
      setSelectedFloorIdForAssign(floorId);
      setSelectedTrayIdsForAssign([...selectedTrayIdsForAssign, tray.id]);
    }
  };

  const handleConfirmAssign = async () => {
    if (!assigningSession || selectedFloorIdForAssign === null) return;
    const requiredTrays = assigningSession.required_trays || assigningSession.tray_quantity || 1;
    if (selectedTrayIdsForAssign.length !== requiredTrays) {
      Alert.alert(
        'Chưa đủ số khay',
        `Phiên nuôi trồng này yêu cầu chọn đủ ${requiredTrays} khay (hiện đã chọn ${selectedTrayIdsForAssign.length} khay).`
      );
      return;
    }

    const targetFloor = racks.find((r) => r.id === selectedFloorIdForAssign);
    const floorLabel = targetFloor ? `Tầng ${targetFloor.floorNumber}` : `Tầng #${selectedFloorIdForAssign}`;

    Alert.alert(
      'Xác nhận xếp khay',
      `Bạn có chắc chắn muốn xếp ${selectedTrayIdsForAssign.length} khay đã chọn vào ${floorLabel} cho Phiên #${assigningSession.session_id}?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xác nhận',
          onPress: async () => {
            setAssignSubmitting(true);
            try {
              await iotRepository.assignTraysToSession(
                assigningSession.session_id,
                selectedFloorIdForAssign,
                selectedTrayIdsForAssign
              );
              Alert.alert(
                'Xếp khay thành công',
                `Đã phân bổ thành công ${selectedTrayIdsForAssign.length} khay cho Phiên #${assigningSession.session_id}.`
              );
              setAssigningSession(null);
              setSelectedTrayIdsForAssign([]);
              setSelectedFloorIdForAssign(null);
              router.setParams({ sessionId: undefined, floorId: undefined });
              await loadRacks();
            } catch (err: unknown) {
              Alert.alert('Không thể xếp khay', getErrorMessage(err, 'Lỗi kết nối máy chủ khi xếp khay.'));
              void loadRacks();
            } finally {
              setAssignSubmitting(false);
            }
          },
        },
      ]
    );
  };

  // Daily Report actions
  const handleReportIssue = (tray: CustomerTrayCard) => openScanner(tray, 'issue');

  const handleOpenDailyHistory = (tray: CustomerTrayCard) => {
    if (!tray.sessionId) return;
    let sess = cultivatingSessionsMap.get(tray.sessionId);
    if (!sess) {
      sess = {
        session_id: tray.sessionId,
        mushroom_name: tray.mushroomName || 'Nấm giống',
        mushroom_type_id: 1,
        status: 'CULTIVATING',
        customer_name: 'Khách hàng',
        trays: [
          {
            session_tray_id: tray.sessionTrayId || tray.id,
            tray_id: tray.id,
            tray_code: tray.code,
            floor_id: tray.floorId ?? null,
            floor_number: tray.floorNumber ?? null,
            status: 'ACTIVE',
          },
        ],
      };
    }
    setDailyReportSession(sess);
    setDailyReportSessionTrayId(tray.sessionTrayId || tray.id);
    setHistoryModalVisible(true);
  };

  const requiredTraysForAssign = assigningSession
    ? assigningSession.required_trays || assigningSession.tray_quantity || 1
    : 0;

  const compactHeader = canControlIot && !assigningSession && width / fontScale < 440;
  const headerActions = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {compactHeader ? (
        <AppIconButton
          size="md"
          style={styles.tonal}
          icon={<Ionicons name="grid-outline" size={20} color="#287A3E" />}
          accessibilityLabel="Xếp khay"
          onPress={() => handleStartAssignWorkflow()}
        />
      ) : canControlIot && !assigningSession && (
        <AppButton
          title="Xếp khay"
          size="sm"
          variant="secondary" style={styles.tonal} textStyle={{ color: '#287A3E' }}
          leftIcon={<Ionicons name="grid-outline" size={18} color="#287A3E" />}
          onPress={() => handleStartAssignWorkflow()}
        />
      )}
      <AppIconButton
        size={compactHeader ? 'md' : 'lg'} icon={<Ionicons name="refresh-outline" size={20} color={theme.colors.text.primary} />}
        onPress={handleRetry}
        accessibilityLabel="Tải lại sơ đồ khay"
        disabled={loadState === 'loading'}
      />
    </View>
  );

  return (
    <ScreenContainer backgroundColor="#F5F7F9" scrollable={false} edges={['left', 'right']}>
      <AppHeader prominent
        title={canControlIot ? 'Phòng nuôi trồng' : 'Khay của tôi'}
        subtitle={
          canControlIot
            ? 'Sơ đồ phòng, tầng và khay tại SmartMush Farm'
            : 'Sơ đồ khay tại SmartMush Farm'
        }
        rightAction={headerActions}
      />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          assigningSession && { paddingBottom: 100 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {canControlIot && !assigningSession && <AppButton title="Quét QR báo sự cố" style={{ minHeight: 48, borderRadius: 12, backgroundColor: '#287A3E' }} leftIcon={<Ionicons name="scan-outline" size={22} color="white" />} onPress={() => openScanner(null, 'issue')} />}
        {/* Assign Mode Sticky Banner */}
        {assigningSession && (
          <AppCard elevation="sm" style={styles.assignBanner}>
            <View style={styles.assignBannerHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <View style={styles.assignIconBadge}>
                  <Ionicons name="grid" size={20} color={theme.colors.primary[700]} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText variant="bodySmall" weight="bold" color={theme.colors.primary[900]}>
                    Đang xếp khay cho Phiên #{assigningSession.session_id}
                  </AppText>
                  <AppText variant="caption" color={theme.colors.primary[800]}>
                    {assigningSession.mushroom_name || 'Nấm giống'} • {assigningSession.customer_name || 'Khách hàng'}
                  </AppText>
                </View>
              </View>
              <AppButton
                title="Hủy"
                variant="outline"
                size="sm"
                onPress={() => {
                  setAssigningSession(null);
                  setSelectedTrayIdsForAssign([]);
                  setSelectedFloorIdForAssign(null);
                  router.setParams({ sessionId: undefined, floorId: undefined });
                }}
              />
            </View>
            <View style={styles.assignBannerStats}>
              <AppText variant="caption" weight="medium" color={theme.colors.text.secondary}>
                Yêu cầu: <AppText weight="bold">{requiredTraysForAssign} khay</AppText>
                {'  |  '}
                Đã chọn:{' '}
                <AppText
                  weight="bold"
                  color={
                    selectedTrayIdsForAssign.length === requiredTraysForAssign
                      ? theme.colors.success.main
                      : theme.colors.warning.main
                  }
                >
                  {selectedTrayIdsForAssign.length}/{requiredTraysForAssign} khay
                </AppText>
                {selectedFloorIdForAssign !== null &&
                  `  |  Tầng: ${racks.find((r) => r.id === selectedFloorIdForAssign)?.floorNumber ||
                  selectedFloorIdForAssign
                  }`}
              </AppText>
              <AppText variant="caption" color={theme.colors.text.muted} style={{ marginTop: 2 }}>
                💡 Nhấn vào các ô khay trống trên cùng một tầng để chọn vị trí.
              </AppText>
            </View>
          </AppCard>
        )}

        {loadState === 'ready' && rooms.size > 0 && (
          <View style={{ gap: theme.spacing.xs }}>
            <AppText variant="label">Phòng nuôi</AppText>
            {rooms.size === 1 ? <AppText weight="bold">{visibleRacks[0]?.roomLabel}</AppText> : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.sm }}>
                {Array.from(rooms, ([roomId, label]) => (
                  <AppButton key={roomId} title={label} size="sm" disabled={assignSubmitting}
                    accessibilityLabel={roomId === activeRoomId ? `${label}, đang chọn` : label}
                    variant={roomId === activeRoomId ? 'primary' : 'outline'} onPress={() => selectRoom(roomId)} />
                ))}
              </ScrollView>
            )}
          </View>
        )}
        <TrayLegend isStaff={canControlIot} />

        {loadState === 'loading' ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color={theme.colors.primary[600]} />
            <AppText variant="bodySmall" color={theme.colors.text.secondary}>
              Đang tải sơ đồ các tầng...
            </AppText>
          </View>
        ) : null}

        {loadState === 'error' ? (
          <AppCard elevation="sm" style={styles.messageCard}>
            <Ionicons name="cloud-offline-outline" size={34} color={theme.colors.error.main} />
            <AppText variant="title" weight="bold" align="center">
              Không thể tải sơ đồ khay
            </AppText>
            <AppText variant="bodySmall" color={theme.colors.text.secondary} align="center">
              {errorMessage}
            </AppText>
            <AppButton title="Thử lại" onPress={handleRetry} />
          </AppCard>
        ) : null}

        {loadState === 'ready' && visibleRacks.length === 0 ? (
          <AppCard elevation="xs" style={styles.emptyCard}>
            <Ionicons name="layers-outline" size={30} color={theme.colors.text.muted} />
            <AppText variant="bodySmall" color={theme.colors.text.secondary} align="center">
              {canControlIot ? 'Hiện chưa có tầng khay đang hoạt động.' : 'Chưa có khay nào'}
            </AppText>
          </AppCard>
        ) : null}

        {loadState === 'ready'
          ? visibleRacks.map((rack) => {
              const rows = rackRows(rack);
              const camera = findFloorCamera(cameras, rack.roomId, rack.floorNumber);
              const rackWidth = Math.max(width - 32, (rows[0]?.length ?? 1) * (84 * fontScale + 8) - 8);
              return (
                <View key={rack.id} style={styles.floorSection}>
              <View style={styles.floorHeading}>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="title" weight="600" style={styles.floorTitle}>
                    {rack.floorName || `Tầng ${rack.floorNumber}`}
                  </AppText>
                  <AppText variant="caption" color={theme.colors.text.secondary}>
                    {rack.trays.filter(isGrowing).length}/{rack.trays.length} khay đang trồng
                  </AppText>
                </View>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  {camera ? (
                    <AppButton
                      title={`Camera tầng ${rack.floorNumber}`}
                      style={styles.tonal} textStyle={{ color: '#287A3E' }} variant="secondary"
                      size="sm"
                      leftIcon={
                        <Ionicons
                          name="videocam-outline"
                          size={16}
                          color={theme.colors.primary[500]}
                        />
                      }
                      accessibilityLabel={`Xem camera tầng ${rack.floorNumber}`}
                      onPress={() => handleViewCamera(String(camera.camera_id))}
                    />
                  ) : null}
                </View>
              </View>

              {rack.trays.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={rackWidth > width - 32}>
                  <View style={[styles.trayGrid, { width: rackWidth }]}>
                  {rows.map((row, rowIndex) => <View key={rowIndex} style={styles.rackRow}>{row.map((tray, column) => {
                    if (!tray) return <View key={`slot-${column}`} style={styles.emptySlot} />;
                    const isAssignMode = Boolean(assigningSession);
                    const isSelectedForAssign = selectedTrayIdsForAssign.includes(tray.id);

                    // Requirement 3: Use GET /api/cultivation-sessions/admin/available-trays?floorId=...
                    // as source of truth for selectable trays. Trays in available list MUST NOT be blocked.
                    const floorAvailableSet = availableTrayIdsByFloor.get(rack.id);
                    const isTrayAvailableForAssign = tray.usage === 'AVAILABLE' &&
                      (!floorAvailableSet || floorAvailableSet.has(tray.id));

                    const isDisabledForAssign =
                      isAssignMode &&
                      (!isTrayAvailableForAssign ||
                        (selectedFloorIdForAssign !== null &&
                          selectedFloorIdForAssign !== rack.id));

                    return (
                      <TrayTile
                        key={tray.id}
                        tray={tray}
                        isStaff={canControlIot}
                        isAssignMode={Boolean(assigningSession)}
                        isSelectedForAssign={isSelectedForAssign}
                        isDisabledForAssign={isDisabledForAssign}
                        onSelectForAssign={() => handleToggleSelectTrayForAssign(tray, rack.id)}
                        onViewDetails={handleViewDetails}
                        onActions={tray => setActionTrayId(tray.id)}
                        onCompleteSanitation={(tray) => openScanner(tray, 'sanitation')}
                        onStartAssignOnFloor={() => handleStartAssignWorkflow(rack.id)}
                      />
                    );
                  })}</View>)}
                  </View>
                </ScrollView>
              ) : (
                <AppText variant="caption" color={theme.colors.text.secondary}>
                  Tầng này chưa có khay.
                </AppText>
              )}
            </View>
          ); })
          : null}
      </ScrollView>

      {/* Floating Bottom Bar for Assign Mode */}
      {assigningSession && (
        <View style={styles.floatingBottomBar}>
          <View style={styles.bottomBarInfo}>
            <AppText variant="bodySmall" weight="bold" color="#18243B">
              Đã chọn {selectedTrayIdsForAssign.length}/{requiredTraysForAssign} khay
            </AppText>
            <AppText variant="caption" color={theme.colors.text.secondary}>
              {selectedFloorIdForAssign !== null
                ? `Tầng ${racks.find((r) => r.id === selectedFloorIdForAssign)?.floorNumber ??
                selectedFloorIdForAssign
                }`
                : 'Chưa chọn tầng'}
            </AppText>
          </View>
          <View style={styles.bottomBarActions}>
            <AppButton
              title="Hủy"
              variant="outline"
              size="sm"
              onPress={() => {
                setAssigningSession(null);
                setSelectedTrayIdsForAssign([]);
                setSelectedFloorIdForAssign(null);
                router.setParams({ sessionId: undefined, floorId: undefined });
              }}
            />
            <AppButton
              title="Xác nhận xếp"
              variant="primary"
              size="sm"
              disabled={
                selectedTrayIdsForAssign.length !== requiredTraysForAssign || assignSubmitting
              }
              loading={assignSubmitting}
              leftIcon={<Ionicons name="checkmark-done" size={16} color="#FFFFFF" />}
              onPress={handleConfirmAssign}
            />
          </View>
        </View>
      )}

      {/* Assign Session Modal */}
      <AssignSessionModal
        visible={assignModalVisible}
        onClose={() => setAssignModalVisible(false)}
        onSelectSession={(session) => {
          setAssignModalVisible(false);
          setAssigningSession(session);
          setSelectedTrayIdsForAssign([]);
        }}
      />

      {/* Daily Inspection Modal */}
      <DailyTrayInspectionModal initialAction={initialQrAction} visible={dailyModalVisible} session={dailyReportSession}
        expectedTrayId={dailyReportSession ? null : expectedTray?.id} expectedTrayCode={expectedTray?.code} initialSessionTrayId={dailyReportSessionTrayId}
        onClose={() => { setDailyModalVisible(false); setInitialQrAction(undefined); if (dailyReportSession) setHistoryModalVisible(true); }} onSuccess={() => { void loadRacks(); }} />

      {/* Daily Inspection History Modal */}
      {dailyReportSession && (
        <DailyTrayInspectionHistoryModal
          visible={historyModalVisible}
          session={dailyReportSession}
          initialSessionTrayId={dailyReportSessionTrayId}
          onClose={() => setHistoryModalVisible(false)}
          onOpenCreateReport={(sessionTrayId) => {
            setInitialQrAction('issue');
            setHistoryModalVisible(false);
            if (sessionTrayId) {
              setDailyReportSessionTrayId(sessionTrayId);
            }
            setDailyModalVisible(true);
          }}
        />
      )}

      {actionTray && !assigningSession && (
        <AppBottomSheet visible title={actionTray.code} subtitle={actionTray.mushroomName || 'Nấm đang trồng'} onClose={() => setActionTrayId(null)}>
          <View style={{ gap: 8 }}>
            <AppText weight="600" color="#287A3E">Đang trồng</AppText>
            {([
              ['Báo cáo sự cố', 'warning-outline', handleReportIssue],
              ['Lịch sử khay', 'time-outline', handleOpenDailyHistory],
              ['Xem chi tiết khay', 'information-circle-outline', handleViewDetails],
            ] as const).filter(([, , callback]) => canControlIot || callback === handleViewDetails).map(([label, icon, callback]) => (
              <Pressable key={label} accessibilityRole="button" style={[styles.sheetRow, callback === handleReportIssue && { backgroundColor: '#FFF3E8' }]}
                onPress={() => { setActionTrayId(null); callback(actionTray); }}>
                <Ionicons name={icon} size={20} color={callback === handleReportIssue ? '#A65D17' : '#287A3E'} />
                <AppText style={{ flex: 1 }} weight="600" color={callback === handleReportIssue ? '#A65D17' : '#172033'}>{label}</AppText>
                {callback !== handleReportIssue && <Ionicons name="chevron-forward" size={18} color="#287A3E" />}
              </Pressable>
            ))}
          </View>
        </AppBottomSheet>
      )}
      {selectedTray ? (
        <Modal visible transparent animationType="slide" onRequestClose={() => setSelectedTray(null)}>
          <CustomerTrayDetail
            selectedTray={selectedTray}
            onClose={() => setSelectedTray(null)}
            onAssign={canControlIot ? handleStartAssignWorkflow : undefined}
          />
        </Modal>
      ) : null}
    </ScreenContainer>
  );
}

function isGrowing(tray: CustomerTrayCard) {
  return tray.usage === 'MY_CULTIVATION' || tray.usage === 'OTHER_CULTIVATION';
}

function rackRows(rack: CustomerFloorRack) {
  const columns = Math.max(rack.totalColumns ?? 0, ...rack.trays.map(tray => tray.columnNumber ?? 0)) || 3;
  const rowCount = Math.max(rack.totalRows ?? 0, ...rack.trays.map(tray => tray.rowNumber ?? 0));
  const emptyRow = () => Array<CustomerTrayCard | null>(columns).fill(null);
  const rows = Array.from({ length: rowCount }, emptyRow);
  const unpositioned: CustomerTrayCard[] = [];
  for (const tray of rack.trays) {
    const row = tray.rowNumber, col = tray.columnNumber;
    if (row && row > 0 && col && col > 0 && !rows[row - 1][col - 1]) rows[row - 1][col - 1] = tray;
    else unpositioned.push(tray);
  }
  for (let index = 0; index < unpositioned.length; index += columns) {
    const row = emptyRow();
    unpositioned.slice(index, index + columns).forEach((tray, col) => { row[col] = tray; });
    rows.push(row);
  }
  return rows;
}

interface TrayTileProps {
  onCompleteSanitation: (tray: CustomerTrayCard) => void;
  tray: CustomerTrayCard;
  isStaff: boolean;
  isAssignMode: boolean;
  isSelectedForAssign: boolean;
  isDisabledForAssign: boolean;
  onSelectForAssign: () => void;
  onViewDetails: (tray: CustomerTrayCard) => void;
  onActions: (tray: CustomerTrayCard) => void;
  onStartAssignOnFloor: () => void;
}

const TrayTile: React.FC<TrayTileProps> = ({
  onCompleteSanitation,
  tray,
  isStaff,
  isAssignMode,
  isSelectedForAssign,
  isDisabledForAssign,
  onSelectForAssign,
  onViewDetails,
  onActions,
  onStartAssignOnFloor,
}) => {
  const isMine = tray.usage === 'MY_CULTIVATION';
  const isInUse = isGrowing(tray);
  const isBlocked = tray.usage === 'MAINTENANCE' || tray.usage === 'INACTIVE';
  const accent = isSelectedForAssign ? '#0D9488' : isBlocked ? '#D97706' : isInUse ? '#287A3E' : '#94A3B8';
  // Handle tile click
  const handleTilePress = () => {
    if (isAssignMode) {
      if (!isDisabledForAssign) {
        onSelectForAssign();
      }
    } else if (isInUse && !tray.sessionId) {
      onViewDetails(tray);
    } else if (isInUse) {
      onActions(tray);
    } else if (isBlocked) {
      onViewDetails(tray);
    } else if (isStaff) {
      onStartAssignOnFloor();
    } else {
      onViewDetails(tray);
    }
  };

  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{ selected: isSelectedForAssign, disabled: isAssignMode && isDisabledForAssign }}
      onPress={handleTilePress}
      disabled={isAssignMode && isDisabledForAssign}
      style={({ pressed }) => [
        styles.trayTile,
        {
          backgroundColor: isSelectedForAssign ? '#E6F2E8' : isBlocked ? '#FFF3E8' : isInUse ? '#FFFFFF' : '#F0F3F6',
          borderColor: isSelectedForAssign ? accent : '#DFE5EB',
          borderWidth: isSelectedForAssign ? 2 : 1,
        },
        isDisabledForAssign && { opacity: 0.4 },
        pressed && !isDisabledForAssign && { opacity: 0.8 },
      ]}
      accessibilityLabel={`${tray.code}, ${isMine
          ? `khay của tôi, đang trồng ${tray.mushroomName ?? 'nấm'}`
          : isInUse
            ? `đang trồng ${tray.mushroomName ?? 'nấm'}`
            : trayUsageLabel(tray.usage)
        }`}
    >
      <View style={styles.tileHeading}>
        <AppText variant="caption" weight="600" style={styles.tileCode}>{tray.code}</AppText>
        {isSelectedForAssign ? <Ionicons name="checkmark-circle" size={18} color={accent} /> :
          <View style={[styles.legendDot, { backgroundColor: accent }]} />}
      </View>
      {isInUse && <TrayMushroomImage rack uri={tray.mushroomImageUrl} name={tray.mushroomName} />}
      <View style={styles.tileCenterContent}>
        {!isInUse && <MaterialCommunityIcons name={isBlocked ? 'tools' : 'package-variant'} size={24} color={accent} />}
        <AppText variant="caption" align="center" color="#475569">
          {trayUsageLabel(tray.usage)}{isInUse && tray.mushroomName ? ` · ${tray.mushroomName}` : ''}
        </AppText>
        {!isStaff && isMine && <AppText variant="caption" color="#287A3E">Khay của tôi</AppText>}
        {isAssignMode && <AppText variant="caption" align="center">{isSelectedForAssign ? 'Đã chọn' : isDisabledForAssign ? 'Không khả dụng' : 'Chạm để chọn'}</AppText>}
      </View>
      {/* Bottom Action Area */}
      {!isAssignMode && isStaff && tray.usage === 'MAINTENANCE' && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Xác nhận đã vệ sinh xong khay ${tray.code}`}
          onPress={e => { e.stopPropagation(); onCompleteSanitation(tray); }}
          style={[styles.reportNowButton, { minHeight: 48 }]}
        >
          <AppText variant="caption" color="#FFFFFF" weight="bold" align="center">Quét QR vệ sinh</AppText>
        </Pressable>
      )}
      {!isAssignMode && isInUse && <View style={styles.tileHeading}>
        <AppText variant="caption" style={{ flexShrink: 1 }} color="#287A3E">{isStaff && tray.sessionId ? 'Thao tác' : 'Chi tiết'}</AppText>
        <Ionicons name="chevron-forward" size={16} color="#287A3E" />
      </View>}
    </Pressable>
  );
};

const TrayLegend: React.FC<{ isStaff?: boolean }> = ({ isStaff }) => (
  <View style={styles.legend}>
    {!isStaff && <LegendItem color="#287A3E" label="Khay của tôi" />}
    <LegendItem color="#287A3E" label="Đang trồng" />
    <LegendItem color="#94A3B8" label="Chưa sử dụng" />
    <LegendItem color="#D97706" label="Đang vệ sinh" />
    {isStaff && <LegendItem color="#0D9488" label="Đang chọn xếp" />}
  </View>
);

const LegendItem: React.FC<{ color: string; label: string }> = ({ color, label }) => (
  <View style={styles.legendItem}>
    <View style={[styles.legendDot, { backgroundColor: color }]} />
    <AppText variant="caption" color={theme.colors.text.secondary}>
      {label}
    </AppText>
  </View>
);

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing['2xl'],
    gap: theme.spacing.md,
  },
  assignBanner: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1.5,
    borderColor: '#10B981',
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    gap: theme.spacing.xs,
  },
  assignBannerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  assignIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  assignBannerStats: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(16, 185, 129, 0.2)',
    paddingTop: theme.spacing.xs,
  },
  centerState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: theme.spacing['2xl'],
    gap: theme.spacing.sm,
  },
  messageCard: {
    alignItems: 'center',
    gap: theme.spacing.md,
    padding: theme.spacing.lg,
  },
  emptyCard: {
    alignItems: 'center',
    gap: theme.spacing.sm,
    padding: theme.spacing.lg,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: theme.borderRadius.full,
  },
  floorSection: {
    gap: theme.spacing.sm,
    marginTop: theme.spacing.xs,
  },
  floorTitle: {
    color: '#18243B',
  },
  floorHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  trayGrid: { gap: 8 },
  rackRow: { flexDirection: 'row', gap: 8, minHeight: 48 },
  emptySlot: { flex: 1, padding: 8, borderWidth: 1, borderColor: 'transparent' },
  trayTile: { flex: 1, minWidth: 0, minHeight: 104, borderRadius: 12, padding: 8, gap: 6 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 12, borderRadius: 12, gap: 10 },
  tonal: { minHeight: 48, backgroundColor: '#E6F2E8', borderRadius: 12 },
  tileHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 2,
  },
  tileCode: {
    flexShrink: 1,
  },
  tileCenterContent: {
    gap: 3,
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  },
  reportNowButton: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 4,
    borderRadius: 6,
    backgroundColor: '#0D9488',
  },
  floatingBottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: theme.colors.border.light,
    paddingHorizontal: theme.spacing.screenHorizontal,
    paddingVertical: theme.spacing.sm,
    gap: theme.spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 8,
  },
  bottomBarInfo: {
    flex: 1,
    gap: 2,
  },
  bottomBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },

});
