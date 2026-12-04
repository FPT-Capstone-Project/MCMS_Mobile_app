import { AppAlert as Alert, AppModal as Modal } from '../../../../shared/components/feedback/AppDialog';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { theme } from '../../../../core/theme';
import { useRealtimeRefresh } from '../../../../app/providers/RealtimeProvider';
import {
  AppButton,
  AppCard,
  AppDivider,
  AppHeader,
  AppText,
  ScreenContainer,
} from '../../../../shared/components';
import { useAuth } from '../../../auth';
import { cultivationRepository } from '../../../cultivation/data/repositories/CultivationRepository';
import type { CultivationRoom } from '../../../cultivation/domain/entities/Cultivation';
import {
  FloorMapping,
  IotMaster,
  IotSsr,
  IotSsrChannel,
} from '../../domain/entities/Iot';
import { iotRepository } from '../../data/repositories/IotRepository';
import { formatMistingCode } from '../../utils/mistingI18n';

type Device = {
  name: string;
  kind: 'fan' | 'valve' | 'light';
  master?: IotMaster;
  channel?: number | null;
  configure?: () => void;
};

function confirmedState(master?: IotMaster, channel?: IotSsrChannel) {
  if (master?.reportedStatus !== 'online' || !channel?.lastReportedAt || channel.reportedRetained !== false) return null;
  return channel.reportedState;
}

export const ControlCenterScreen: React.FC = () => {
  const router = useRouter();
  const { canControlIot } = useAuth();

  const [rooms, setRooms] = useState<CultivationRoom[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null);
  const currentRoomIdRef = useRef<number | null>(null);

  const [masters, setMasters] = useState<IotMaster[]>([]);
  const [floors, setFloors] = useState<FloorMapping[]>([]);
  const [ssrData, setSsrData] = useState<Record<string, IotSsr>>({});
  const feedbackWaiters = useRef(new Map<string, (snapshot: IotSsr) => void>());
  const ssrRequests = useRef<Record<string, number>>({});
  const refreshMasterSsr = useCallback(async (masterId: string) => {
    const request = (ssrRequests.current[masterId] ?? 0) + 1;
    ssrRequests.current[masterId] = request;
    const snapshot = await iotRepository.getMasterSsr(masterId);
    if (ssrRequests.current[masterId] === request) {
      setSsrData(previous => ({ ...previous, [masterId]: snapshot }));
      for (const channel of snapshot.channels) feedbackWaiters.current.get(`${masterId}_${channel.channel}`)?.(snapshot);
    }
  }, []);

  const roomMasters = masters.filter(m => m.cultivationRoomId === selectedRoomId);
  useRealtimeRefresh('iot:master.status.updated', async () => setMasters(await iotRepository.getMasters()), {
    roomType: 'room', ids: [selectedRoomId],
  });
  useRealtimeRefresh('iot:ssr.state.updated', () =>
    Promise.allSettled(roomMasters.map(m => refreshMasterSsr(m.masterId))), {
    roomType: 'room',
    ids: [selectedRoomId],
    accepts: event => roomMasters.some(m => m.masterId === event.masterId),
  });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Track command states per valve/channel: key = `${masterId}_${channel}`
  const [channelLoading, setChannelLoading] = useState<Record<string, boolean>>({});
  const [channelStatusMsg, setChannelStatusMsg] = useState<Record<string, string>>({});

  const sendingChannels = useRef(new Set<string>());

  // Light Configuration Modal State
  const [isConfigModalVisible, setIsConfigModalVisible] = useState(false);
  const [selectedConfigMaster, setSelectedConfigMaster] = useState<IotMaster | null>(null);
  const [selectedConfigChannel, setSelectedConfigChannel] = useState<number | null>(null);
  const [configSaving, setConfigSaving] = useState(false);

  // Fan Configuration Modal State
  const [isFanConfigModalVisible, setIsFanConfigModalVisible] = useState(false);
  const [selectedConfigFloor, setSelectedConfigFloor] = useState<FloorMapping | null>(null);
  const [selectedFanChannel, setSelectedFanChannel] = useState<number | null>(null);
  const [fanConfigSaving, setFanConfigSaving] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [roomsData, mastersData, floorsData] = await Promise.all([
        cultivationRepository.getRooms('ACTIVE'),
        iotRepository.getMasters(),
        iotRepository.getFloors(),
      ]);

      setRooms(roomsData);
      setMasters(mastersData);
      setFloors(floorsData);

      if (roomsData.length > 0 && currentRoomIdRef.current === null) {
        setSelectedRoomId(roomsData[0].room_id);
        currentRoomIdRef.current = roomsData[0].room_id;
      }

      // Load SSR states for all masters
      await Promise.allSettled(mastersData.map(m => refreshMasterSsr(m.masterId)));
    } catch (err: unknown) {
      Alert.alert(
        'Lỗi nạp dữ liệu',
        typeof err === 'string'
          ? err
          : err instanceof Error
          ? err.message
          : 'Không thể kết nối đến máy chủ IoT.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [refreshMasterSsr]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const handleSelectRoom = (roomId: number) => {
    if (selectedRoomId === roomId) return;
    setSelectedRoomId(roomId);
    currentRoomIdRef.current = roomId;
  };

  // Find mapping for a specific floor number in the selected room
  const getFloorForNumber = (floorNum: number): FloorMapping | undefined => {
    if (!selectedRoomId) return undefined;
    return floors.find((f) => f.room_id === selectedRoomId && f.floor_number === floorNum);
  };

  const getMasterIdString = (id: number) => masters.find(master => master.id === id)?.masterId;

  // Get SSR channel object
  const getChannelInfo = (masterIdString?: string, channelNum?: number): IotSsrChannel | undefined => {
    if (!masterIdString || !channelNum) return undefined;
    const masterSsr = ssrData[masterIdString];
    return masterSsr?.channels?.find((c) => c.channel === channelNum);
  };

  // Execute manual SSR Command (for Valve or Light)
  const handleSendCommand = async (
    targetName: string,
    masterIdString: string,
    channelNum: number,
    action: 'ON' | 'OFF'
  ) => {
    const key = `${masterIdString}_${channelNum}`;
    if (sendingChannels.current.has(key)) return;
    sendingChannels.current.add(key);

    const actionText = action === 'ON' ? 'BẬT' : 'TẮT';
    setChannelLoading((prev) => ({ ...prev, [key]: true }));
    setChannelStatusMsg((prev) => ({ ...prev, [key]: `Đang gửi lệnh ${actionText}...` }));

    try {
      const command = await iotRepository.sendSsrCommand(masterIdString, channelNum, action);
      const status = formatMistingCode('iotCommandStatus', command.status);
      setChannelStatusMsg(prev => ({ ...prev, [key]: status }));
      if (command.status === 'PUBLISHED') {
        const confirmed = await new Promise<boolean>(resolve => {
          const finish = (received: boolean) => {
            clearTimeout(timer);
            feedbackWaiters.current.delete(key);
            resolve(received);
          };
          const timer = setTimeout(() => finish(false), Math.max(0, Date.parse(command.expiresAt ?? '') - Date.now()));
          feedbackWaiters.current.set(key, snapshot => {
            const relay = snapshot.channels.find(ch => ch.channel === channelNum);
            if (relay?.reportedState === action && relay.desiredState === action && relay.reportedRetained === false &&
                relay.lastReportedAt && relay.lastCommandAt && Date.parse(relay.lastReportedAt) >= Date.parse(relay.lastCommandAt) &&
                Date.parse(relay.lastReportedAt) >= Date.parse(command.requestedAt ?? '')) finish(true);
          });
          void refreshMasterSsr(masterIdString).catch(() => {});
        });
        if (!confirmed) {
          setChannelStatusMsg(prev => ({ ...prev, [key]: 'Đã gửi lệnh, chưa xác nhận được trạng thái relay.' }));
          void refreshMasterSsr(masterIdString).catch(() => {});
        }
      } else {
        void refreshMasterSsr(masterIdString).catch(() => {});
      }
    } catch (err: unknown) {
      const msg =
        typeof err === 'string'
          ? err
          : err instanceof Error
          ? err.message
          : 'Lỗi gửi lệnh điều khiển.';
      setChannelStatusMsg((prev) => ({ ...prev, [key]: `Lỗi: ${msg}` }));
      Alert.alert(`Thất bại: ${targetName}`, msg);
      void refreshMasterSsr(masterIdString).catch(() => {});
    } finally {
      sendingChannels.current.delete(key);
      setChannelLoading(prev => ({ ...prev, [key]: false }));
    }
  };

  // Light configuration handlers
  const handleOpenConfigModal = (master?: IotMaster) => {
    const target = master || roomMasters[0] || null;
    setSelectedConfigMaster(target);
    setSelectedConfigChannel(target?.light_ssr_channel ?? null);
    setIsConfigModalVisible(true);
  };

  const handleSelectModalMaster = (m: IotMaster) => {
    setSelectedConfigMaster(m);
    setSelectedConfigChannel(m.light_ssr_channel ?? null);
  };

  const handleSaveLightConfig = async (masterId: string, channel: number | null) => {
    try {
      setConfigSaving(true);
      await iotRepository.updateMasterLight(masterId, channel);

      const actionDesc =
        channel != null
          ? `Đã cấu hình Đèn phòng cho Master ${masterId} ở Kênh SSR ${channel}.`
          : `Đã bỏ gán kênh đèn của Master ${masterId}.`;
      Alert.alert('Thành công', actionDesc);

      // Reload masters
      const freshMasters = await iotRepository.getMasters();
      setMasters(freshMasters);

      // If channel assigned, refresh SSR state for this master
      if (channel != null) {
        const ssr = await iotRepository.getMasterSsr(masterId);
        setSsrData((prev) => ({ ...prev, [masterId]: ssr }));
      }

      setIsConfigModalVisible(false);
    } catch (err: unknown) {
      let msg = 'Không thể cập nhật cấu hình đèn.';
      if (err && typeof err === 'object') {
        const errorObj = err as any;
        const status = errorObj.statusCode || errorObj.response?.status || errorObj.status;
        if (status === 403) {
          msg = 'Bạn không có quyền cấu hình đèn (yêu cầu quyền iot.automation.manage).';
        } else if (status === 409) {
          msg = 'Xung đột kênh: Kênh SSR đã được dùng cho van hoặc Master chưa thuộc phòng.';
        } else if (status === 404) {
          msg = 'Không tìm thấy thiết bị Master trên hệ thống.';
        } else if (status === 400) {
          msg = 'Dữ liệu không hợp lệ. Kênh SSR phải từ 1 đến 8 hoặc null.';
        } else if (errorObj.message) {
          msg = errorObj.message;
        }
      }
      Alert.alert('Cấu hình thất bại', msg);
    } finally {
      setConfigSaving(false);
    }
  };

  const handleUnassignLight = () => {
    if (!selectedConfigMaster) return;
    Alert.alert(
      'Xác nhận bỏ gán',
      `Bạn có chắc chắn muốn bỏ gán kênh đèn của Master ${selectedConfigMaster.masterId}?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Đồng ý bỏ gán',
          style: 'destructive',
          onPress: () => handleSaveLightConfig(selectedConfigMaster.masterId, null),
        },
      ]
    );
  };

  // Fan configuration handlers
  const handleOpenFanConfigModal = (floor: FloorMapping) => {
    setSelectedConfigFloor(floor);
    setSelectedFanChannel(floor.fan_ssr_channel ?? null);
    setIsFanConfigModalVisible(true);
  };

  const handleSaveFanConfig = async (floorId: number, channel: number | null) => {
    try {
      setFanConfigSaving(true);
      await iotRepository.updateFloorFan(floorId, channel);

      const actionDesc =
        channel != null
          ? `Đã cấu hình Quạt cho tầng ở Kênh SSR ${channel}.`
          : 'Đã bỏ gán kênh quạt của tầng.';
      Alert.alert('Thành công', actionDesc);

      // Reload fresh floors data
      const freshFloors = await iotRepository.getFloors();
      setFloors(freshFloors);

      // Refresh SSR data for the floor's master
      const targetFloor = floors.find((f) => (f.floor_id ?? f.id) === floorId);
      if (targetFloor) {
        const masterStr = getMasterIdString(targetFloor.master_id);
        if (masterStr) {
          const ssr = await iotRepository.getMasterSsr(masterStr);
          setSsrData((prev) => ({ ...prev, [masterStr]: ssr }));
        }
      }

      setIsFanConfigModalVisible(false);
    } catch (err: unknown) {
      let msg = 'Không thể cập nhật cấu hình quạt.';
      if (err && typeof err === 'object') {
        const errorObj = err as any;
        const status = errorObj.statusCode || errorObj.response?.status || errorObj.status;
        if (status === 403) {
          msg = 'Bạn không có quyền cấu hình quạt (yêu cầu quyền iot.automation.manage).';
        } else if (status === 409) {
          msg = 'Kênh đã được dùng cho van, đèn hoặc quạt khác.';
        } else if (status === 404) {
          msg = 'Không tìm thấy tầng nuôi trồng trên hệ thống.';
        } else if (status === 400) {
          msg = 'Dữ liệu không hợp lệ. Kênh SSR phải từ 1 đến 8 hoặc bỏ gán.';
        } else if (errorObj.message) {
          msg = errorObj.message;
        }
      }
      Alert.alert('Cấu hình thất bại', msg);
    } finally {
      setFanConfigSaving(false);
    }
  };

  const handleUnassignFan = () => {
    if (!selectedConfigFloor) return;
    const fid = selectedConfigFloor.floor_id ?? selectedConfigFloor.id;
    if (!fid) return;
    Alert.alert(
      'Xác nhận bỏ gán quạt',
      `Bạn có chắc chắn muốn bỏ gán kênh quạt của ${selectedConfigFloor.floor_name || `Tầng ${selectedConfigFloor.floor_number}`}? Hãy đảm bảo quạt đã được tắt trước khi bỏ gán.`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Đồng ý bỏ gán',
          style: 'destructive',
          onPress: () => handleSaveFanConfig(fid, null),
        },
      ]
    );
  };

  const selectedRoom = rooms.find((r) => r.room_id === selectedRoomId);

  const selectedRoomFloors = floors.filter(f => f.room_id === selectedRoomId)
    .sort((a, b) => a.floor_number - b.floor_number);
  const floorMaster = (floor?: FloorMapping) => roomMasters.find(master => master.id === floor?.master_id);
  // These are the two manual valve controls supported by this screen.
  const valves: Device[] = [1, 2].map(number => {
    const floor = getFloorForNumber(number);
    return { kind: 'valve', name: `Van tầng ${number}`, master: floorMaster(floor), channel: floor?.misting_ssr_channel };
  });
  const fans: Device[] = selectedRoomFloors.map(floor => ({
    kind: 'fan', name: floor.floor_name ? `Quạt ${floor.floor_name}` : `Quạt tầng ${floor.floor_number}`,
    master: floorMaster(floor), channel: floor.fan_ssr_channel, configure: () => handleOpenFanConfigModal(floor),
  }));
  const lights: Device[] = roomMasters.map(master => ({
    kind: 'light', name: roomMasters.length > 1 ? `Đèn phòng (${master.masterId})` : 'Đèn phòng',
    master, channel: master.light_ssr_channel, configure: () => handleOpenConfigModal(master),
  }));
  const deviceState = (device: Device) => confirmedState(device.master, getChannelInfo(device.master?.masterId, device.channel ?? undefined));
  const states = [...valves, ...fans, ...lights].map(deviceState);

  const renderDevice = (device: Device, index: number) => {
    const { master, channel, kind, name } = device;
    const state = deviceState(device);
    const offline = master?.reportedStatus === 'offline';
    const key = `${master?.masterId}_${channel}`;
    const busy = !!channelLoading[key];
    const disabled = busy || !canControlIot || !master || !channel;
    const label = !channel || !master ? 'Chưa cấu hình' : offline ? 'Mất kết nối' :
      state === 'ON' ? 'Đang bật' : state === 'OFF' ? 'Đang tắt' : 'Chưa xác định';
    const send = (action: 'ON' | 'OFF') => {
      if (!disabled && master && channel) void handleSendCommand(kind === 'light' ? 'Đèn phòng' : name, master.masterId, channel, action);
    };
    const [icon, tint, surface] = ({
      fan: ['fan', '#08788A', '#E2F5F8'], valve: ['water-outline', '#2667A6', '#EAF3FF'],
      light: ['lightbulb-outline', '#965214', '#FFF3E8'],
    } as const)[kind];
    return <AppCard key={`${kind}-${master?.id}-${index}`} elevation="none"
      style={{ ...styles.controlCard, borderColor: state === 'ON' ? '#B9D8C3' : '#E2E8F0' }}>
      <View style={styles.cardHeader}>
        <View style={styles.titleWithIcon}>
          <View style={[styles.deviceIconBox, { backgroundColor: state === 'ON' ? surface : '#EDF1F5' }]}>
            <MaterialCommunityIcons name={icon} size={24} color={state === 'ON' ? tint : '#64748B'} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="bodyMedium" weight="600">{name}</AppText>
            <AppText variant="caption" color="#64748B">{selectedRoom?.room_name || 'Chưa chọn phòng'} · {master?.masterId || 'Chưa gán Master'}</AppText>
          </View>
        </View>
        <View style={styles.switchColumn}>
          {busy && <ActivityIndicator accessibilityLabel="Đang chờ phản hồi" color="#287A3E" />}
          {state != null ?
            <Switch accessibilityLabel={name} disabled={disabled} value={state === 'ON'} onValueChange={value => send(value ? 'ON' : 'OFF')}
              trackColor={{ true: '#287A3E', false: '#CBD5E1' }} ios_backgroundColor="#CBD5E1" style={{ minHeight: 48 }} /> :
            <AppButton title="Điều khiển" size="sm" variant="ghost" disabled={disabled} style={{ minHeight: 48 }}
              onPress={() => Alert.alert(name, `${label}. Chọn lệnh muốn gửi đến thiết bị.`, [
                { text: 'Đóng', style: 'cancel' }, { text: 'Bật', onPress: () => send('ON') }, { text: 'Tắt', onPress: () => send('OFF') },
              ])} />}
          <AppText variant="caption" color="#475569">{busy ? 'Đang chờ phản hồi' : label}</AppText>
        </View>
      </View>
      <AppDivider spacing="xs" />
      <View style={styles.mappingInfoBox}>
        <View style={{ flex: 1 }}><AppText variant="caption" color="#64748B">Kênh SSR điều khiển</AppText>
          <AppText variant="bodySmall">{channel ? `Kênh SSR ${channel}` : 'Chưa cấu hình kênh'}</AppText></View>
        {canControlIot && device.configure && <AppButton title={channel ? 'Đổi kênh' : kind === 'fan' ? 'Cấu hình quạt' : 'Cấu hình'}
          size="sm" variant="ghost" style={{ minHeight: 48 }} leftIcon={<Ionicons name="options-outline" size={18} color="#287A3E" />} onPress={device.configure} />}
      </View>
      {!!channelStatusMsg[key] && <AppText accessibilityLiveRegion="polite" variant="caption">{channelStatusMsg[key]}</AppText>}
    </AppCard>;
  };

  if (loading) {
    return (
      <ScreenContainer edges={['top', 'left', 'right']}>
        <AppHeader
          title="Điều khiển thiết bị"
          subtitle="Van phun sương, Quạt & Đèn phòng • Admin & Farm Operator"
          showBack
          onBack={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/(tabs)');
            }
          }}
        />
        <View style={styles.centerLoading}>
          <ActivityIndicator size="large" color={theme.colors.primary[500]} />
          <AppText variant="bodySmall" color={theme.colors.text.secondary} style={styles.loadingText}>
            Đang tải sơ đồ điều khiển thiết bị...
          </AppText>
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer
      backgroundColor="#F5F7F9" scrollable
      edges={['left', 'right']}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void loadData(); }} />}
    >
      <AppHeader
        title="Điều khiển thiết bị"
        subtitle="Van phun sương, Quạt & Đèn phòng • Admin & Farm Operator"
        showBack
        onBack={() => {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace('/(tabs)');
          }
        }}
      />

      <View style={styles.content}>
        {/* Role Access Indicator */}
        <View style={styles.roleAccessBanner}>
          <Ionicons name="shield-checkmark" size={14} color={theme.colors.primary[700]} />
          <AppText variant="caption" weight="bold" color={theme.colors.primary[700]}>
            Quyền vận hành thiết bị: Quản trị viên & Kỹ thuật viên (Admin & Farm Operator)
          </AppText>
        </View>

        {/* Room Selector Pills */}
        <View style={styles.roomSelectorSection}>
          <AppText variant="label" color={theme.colors.text.muted}>
            CHỌN PHÒNG NUÔI TRỒNG
          </AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.roomPills}>
            {rooms.map((room) => {
              const isSelected = room.room_id === selectedRoomId;
              return (
                <Pressable
                  key={room.room_id}
                  onPress={() => handleSelectRoom(room.room_id)}
                  style={[styles.roomPill, isSelected && styles.roomPillActive]}
                >
                  <Ionicons
                    name="business-outline"
                    size={16}
                    color={isSelected ? '#FFFFFF' : theme.colors.text.secondary}
                  />
                  <AppText
                    variant="captionMedium"
                    weight={isSelected ? 'bold' : 'normal'}
                    color={isSelected ? '#FFFFFF' : theme.colors.text.primary}
                  >
                    {room.room_name} ({room.room_code})
                  </AppText>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View style={styles.metrics}>
          {(['ON', 'OFF'] as const).map(state => <AppCard key={state} elevation="none" style={styles.metric}>
            <AppText variant="caption">{state === 'ON' ? 'Thiết bị đang bật' : 'Thiết bị đang tắt'}</AppText>
            <AppText variant="h3" weight="700">{states.filter(value => value === state).length}</AppText>
          </AppCard>)}
        </View>

        {/* ================= SECTION: VAN PHUN SƯƠNG ================= */}
        <AppText variant="bodyMedium" weight="600">
          Van phun sương theo tầng
        </AppText>

        {valves.map(renderDevice)}

        {/* ================= SECTION: QUẠT THEO TẦNG ================= */}
        <AppText variant="bodyMedium" weight="600">
          Quạt theo tầng
        </AppText>

        {selectedRoomFloors.length === 0 ? (
          <AppCard elevation="sm" style={styles.controlCard}>
            <View style={styles.cardHeader}>
              <View style={styles.titleWithIcon}>
                <View style={[styles.deviceIconBox, { backgroundColor: theme.colors.neutral[100] }]}>
                  <Ionicons name="sync-outline" size={24} color={theme.colors.text.muted} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText variant="title" weight="bold">
                    Quạt theo tầng
                  </AppText>
                  <AppText variant="caption" color={theme.colors.text.secondary}>
                    {selectedRoom?.room_name || 'Chưa chọn phòng'} • Chưa có tầng
                  </AppText>
                </View>
              </View>

              <View style={[styles.stateBadge, { backgroundColor: theme.colors.neutral[100] }]}>
                <AppText variant="captionMedium" color={theme.colors.neutral[600]} weight="bold">
                  Chưa có tầng
                </AppText>
              </View>
            </View>

            <AppDivider spacing="xs" />

            <View style={styles.warningNoticeBox}>
              <Ionicons name="information-circle-outline" size={18} color={theme.colors.warning.dark} />
              <AppText variant="caption" color={theme.colors.warning.dark} style={styles.warningNoticeText}>
                Phòng nuôi trồng này hiện chưa có tầng nào. Vui lòng tạo tầng trước khi cấu hình quạt.
              </AppText>
            </View>
          </AppCard>
        ) : (
          fans.map(renderDevice)
        )}

        {/* ================= SECTION: ĐÈN PHÒNG ================= */}
        <View style={styles.sectionHeaderRow}>
          <AppText variant="bodyMedium" weight="600">
            Đèn chiếu sáng phòng
          </AppText>
          {canControlIot && roomMasters.length > 0 && (
            <AppButton
              title="Cấu hình đèn"
              variant="secondary" style={{ backgroundColor: '#E6F2E8', minHeight: 48, borderRadius: 12 }}
              size="sm"
              leftIcon={<Ionicons name="settings-outline" size={14} color={theme.colors.primary[600]} />}
              onPress={() => handleOpenConfigModal()}
            />
          )}
        </View>

        {roomMasters.length === 0 ? (
          <AppCard elevation="sm" style={styles.controlCard}>
            <View style={styles.cardHeader}>
              <View style={styles.titleWithIcon}>
                <View style={[styles.deviceIconBox, { backgroundColor: theme.colors.neutral[100] }]}>
                  <Ionicons name="bulb-outline" size={24} color={theme.colors.text.muted} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText variant="title" weight="bold">
                    Đèn phòng
                  </AppText>
                  <AppText variant="caption" color={theme.colors.text.secondary}>
                    {selectedRoom?.room_name || 'Chưa chọn phòng'} • Chưa có Master
                  </AppText>
                </View>
              </View>

              <View style={[styles.stateBadge, { backgroundColor: theme.colors.neutral[100] }]}>
                <AppText variant="captionMedium" color={theme.colors.neutral[600]} weight="bold">
                  Chưa có Master
                </AppText>
              </View>
            </View>

            <AppDivider spacing="xs" />

            <View style={styles.warningNoticeBox}>
              <Ionicons name="information-circle-outline" size={18} color={theme.colors.warning.dark} />
              <AppText variant="caption" color={theme.colors.warning.dark} style={styles.warningNoticeText}>
                Phòng nuôi trồng này hiện chưa có thiết bị Master nào. Vui lòng gán Master cho phòng trước khi cấu hình đèn.
              </AppText>
            </View>
          </AppCard>
        ) : (
          lights.map(renderDevice)
        )}
      </View>

      {/* ================= MODAL: CẤU HÌNH ĐÈN PHÒNG ================= */}
      <Modal
        visible={isConfigModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!configSaving) setIsConfigModalVisible(false);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <AppText variant="h3" weight="bold">
                  Cấu hình Đèn phòng
                </AppText>
                <AppText variant="caption" color={theme.colors.text.secondary}>
                  Phòng {selectedRoom?.room_name || ''} ({selectedRoom?.room_code || ''})
                </AppText>
              </View>
              <Pressable
                disabled={configSaving}
                onPress={() => setIsConfigModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={24} color={theme.colors.text.muted} />
              </Pressable>
            </View>

            {/* Master selection if room has multiple masters */}
            {roomMasters.length > 1 ? (
              <View style={styles.modalMasterSelectSection}>
                <AppText variant="label" weight="medium" color={theme.colors.text.primary}>
                  Chọn thiết bị Master:
                </AppText>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.modalMasterPills}>
                  {roomMasters.map((m) => {
                    const isMasterSelected = selectedConfigMaster?.id === m.id;
                    return (
                      <Pressable
                        key={m.id}
                        disabled={configSaving}
                        onPress={() => handleSelectModalMaster(m)}
                        style={[
                          styles.modalMasterPill,
                          isMasterSelected && styles.modalMasterPillActive,
                        ]}
                      >
                        <Ionicons
                          name="hardware-chip-outline"
                          size={16}
                          color={isMasterSelected ? '#FFFFFF' : theme.colors.text.secondary}
                        />
                        <AppText
                          variant="captionMedium"
                          weight={isMasterSelected ? 'bold' : 'normal'}
                          color={isMasterSelected ? '#FFFFFF' : theme.colors.text.primary}
                        >
                          {m.masterId} (ID #{m.id})
                        </AppText>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : selectedConfigMaster ? (
              <View style={styles.singleMasterInfo}>
                <Ionicons name="hardware-chip-outline" size={16} color={theme.colors.primary[600]} />
                <AppText variant="captionMedium" color={theme.colors.text.secondary}>
                  Thiết bị điều khiển:{' '}
                  <AppText variant="captionMedium" weight="bold">
                    {selectedConfigMaster.masterId} (ID #{selectedConfigMaster.id})
                  </AppText>
                </AppText>
              </View>
            ) : null}

            {/* Channel Selection List (Channels 1 to 8) */}
            <View style={{ gap: theme.spacing.xs }}>
              <AppText variant="label" weight="medium" color={theme.colors.text.primary}>
                Chọn kênh SSR điều khiển đèn (1 - 8):
              </AppText>
              <ScrollView style={styles.channelList} showsVerticalScrollIndicator={false}>
                {Array.from({ length: 8 }, (_, i) => i + 1).map((ch) => {
                  const valveOnCh = floors.find(
                    (f) => f.master_id === selectedConfigMaster?.id && f.misting_ssr_channel === ch
                  );
                  const fanOnCh = floors.find(
                    (f) => f.master_id === selectedConfigMaster?.id && f.fan_ssr_channel === ch
                  );
                  const isCurrentAssigned = selectedConfigMaster?.light_ssr_channel === ch;
                  const isSelected = selectedConfigChannel === ch;
                  const isBlocked = Boolean(valveOnCh || fanOnCh);

                  return (
                    <Pressable
                      key={ch}
                      disabled={isBlocked || configSaving}
                      onPress={() => setSelectedConfigChannel(ch)}
                      style={[
                        styles.channelItem,
                        isSelected && styles.channelItemSelected,
                        isBlocked && styles.channelItemDisabled,
                      ]}
                    >
                      <View style={styles.channelItemLeft}>
                        <View
                          style={[
                            styles.channelRadio,
                            isSelected && styles.channelRadioSelected,
                            isBlocked && { borderColor: theme.colors.neutral[300] },
                          ]}
                        >
                          {isSelected ? <View style={styles.channelRadioInner} /> : null}
                        </View>
                        <View>
                          <AppText
                            variant="bodySmall"
                            weight={isSelected ? 'bold' : 'medium'}
                            color={isBlocked ? theme.colors.text.muted : theme.colors.text.primary}
                          >
                            Kênh SSR #{ch}
                          </AppText>
                        </View>
                      </View>

                      {/* Status badges */}
                      {isBlocked ? (
                        <View style={styles.channelBlockedBadge}>
                          <AppText variant="caption" color={theme.colors.error.main} weight="bold">
                            {valveOnCh
                              ? `Đã dùng: Van ${valveOnCh.floor_name || `Tầng ${valveOnCh.floor_number}`}`
                              : `Đã dùng: Quạt ${fanOnCh?.floor_name || `Tầng ${fanOnCh?.floor_number}`}`}
                          </AppText>
                        </View>
                      ) : isCurrentAssigned ? (
                        <View style={styles.channelCurrentBadge}>
                          <AppText variant="caption" color={theme.colors.primary[700]} weight="bold">
                            Đang gán hiện tại
                          </AppText>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* Action Buttons in Modal */}
            <View style={styles.modalActionButtons}>
              {selectedConfigMaster?.light_ssr_channel != null && (
                <AppButton
                  title="Bỏ gán đèn"
                  variant="outline"
                  size="md"
                  textStyle={{ color: theme.colors.error.main }}
                  style={{ borderColor: theme.colors.error.light }}
                  loading={configSaving}
                  disabled={configSaving}
                  onPress={handleUnassignLight}
                />
              )}
              <AppButton
                title="Lưu cấu hình"
                variant="primary"
                size="md"
                style={styles.modalSaveBtn}
                loading={configSaving}
                disabled={
                  configSaving ||
                  selectedConfigChannel === null ||
                  selectedConfigChannel === selectedConfigMaster?.light_ssr_channel
                }
                onPress={() =>
                  selectedConfigMaster &&
                  handleSaveLightConfig(selectedConfigMaster.masterId, selectedConfigChannel)
                }
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* ================= MODAL: CẤU HÌNH QUẠT THEO TẦNG ================= */}
      <Modal
        visible={isFanConfigModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!fanConfigSaving) setIsFanConfigModalVisible(false);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <AppText variant="h3" weight="bold">
                  Cấu hình Quạt theo tầng
                </AppText>
                <AppText variant="caption" color={theme.colors.text.secondary}>
                  Phòng {selectedRoom?.room_name || ''} • {selectedConfigFloor?.floor_name || `Tầng ${selectedConfigFloor?.floor_number}`}
                </AppText>
              </View>
              <Pressable
                disabled={fanConfigSaving}
                onPress={() => setIsFanConfigModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={24} color={theme.colors.text.muted} />
              </Pressable>
            </View>

            {/* Master Gateway Info */}
            <View style={styles.singleMasterInfo}>
              <Ionicons name="hardware-chip-outline" size={16} color={theme.colors.primary[600]} />
              <AppText variant="captionMedium" color={theme.colors.text.secondary}>
                Thiết bị điều khiển:{' '}
                <AppText variant="captionMedium" weight="bold">
                  {selectedConfigFloor ? (getMasterIdString(selectedConfigFloor.master_id) || `Master ID #${selectedConfigFloor.master_id}`) : '—'}
                </AppText>
              </AppText>
            </View>

            {/* Change Channel Caution Note */}
            <View style={styles.modalNoticeBox}>
              <Ionicons name="information-circle-outline" size={18} color="#0284C7" />
              <AppText variant="caption" color="#0369A1" style={{ flex: 1 }}>
                Lưu ý: Thay đổi hoặc bỏ gán kênh sẽ không tự động tắt quạt ở kênh cũ. Vui lòng tắt quạt và kiểm tra phản hồi trước khi thay đổi.
              </AppText>
            </View>

            {/* Channel Selection List (Channels 1 to 8) */}
            <View style={{ gap: theme.spacing.xs }}>
              <AppText variant="label" weight="medium" color={theme.colors.text.primary}>
                Chọn kênh SSR điều khiển quạt (1 - 8):
              </AppText>
              <ScrollView style={styles.channelList} showsVerticalScrollIndicator={false}>
                {Array.from({ length: 8 }, (_, i) => i + 1).map((ch) => {
                  const targetMaster = masters.find((m) => m.id === selectedConfigFloor?.master_id);

                  // Check if channel is used by misting valve on same master
                  const valveOnCh = floors.find(
                    (f) => f.master_id === selectedConfigFloor?.master_id && f.misting_ssr_channel === ch
                  );

                  // Check if channel is used by light on same master
                  const lightOnCh = targetMaster?.light_ssr_channel === ch;

                  // Check if channel is used by fan of another floor on same master
                  const otherFanOnCh = floors.find(
                    (f) =>
                      f.master_id === selectedConfigFloor?.master_id &&
                      (f.floor_id ?? f.id) !== (selectedConfigFloor?.floor_id ?? selectedConfigFloor?.id) &&
                      f.fan_ssr_channel === ch
                  );

                  const isCurrentAssigned = selectedConfigFloor?.fan_ssr_channel === ch;
                  const isSelected = selectedFanChannel === ch;
                  const isBlocked = Boolean(valveOnCh || lightOnCh || otherFanOnCh);

                  let blockedLabel = '';
                  if (valveOnCh) {
                    blockedLabel = `Đã dùng: Van ${valveOnCh.floor_name || `Tầng ${valveOnCh.floor_number}`}`;
                  } else if (lightOnCh) {
                    blockedLabel = 'Đã dùng: Đèn phòng';
                  } else if (otherFanOnCh) {
                    blockedLabel = `Đã dùng: Quạt ${otherFanOnCh.floor_name || `Tầng ${otherFanOnCh.floor_number}`}`;
                  }

                  return (
                    <Pressable
                      key={`fan-ch-${ch}`}
                      disabled={isBlocked || fanConfigSaving}
                      onPress={() => setSelectedFanChannel(ch)}
                      style={[
                        styles.channelItem,
                        isSelected && styles.channelItemSelected,
                        isBlocked && styles.channelItemDisabled,
                      ]}
                    >
                      <View style={styles.channelItemLeft}>
                        <View
                          style={[
                            styles.channelRadio,
                            isSelected && styles.channelRadioSelected,
                            isBlocked && { borderColor: theme.colors.neutral[300] },
                          ]}
                        >
                          {isSelected ? <View style={styles.channelRadioInner} /> : null}
                        </View>
                        <View>
                          <AppText
                            variant="bodySmall"
                            weight={isSelected ? 'bold' : 'medium'}
                            color={isBlocked ? theme.colors.text.muted : theme.colors.text.primary}
                          >
                            Kênh SSR #${ch}
                          </AppText>
                        </View>
                      </View>

                      {/* Status badges */}
                      {isBlocked ? (
                        <View style={styles.channelBlockedBadge}>
                          <AppText variant="caption" color={theme.colors.error.main} weight="bold">
                            {blockedLabel}
                          </AppText>
                        </View>
                      ) : isCurrentAssigned ? (
                        <View style={styles.channelCurrentBadge}>
                          <AppText variant="caption" color={theme.colors.primary[700]} weight="bold">
                            Đang gán hiện tại
                          </AppText>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* Action Buttons in Modal */}
            <View style={styles.modalActionButtons}>
              {selectedConfigFloor?.fan_ssr_channel != null && (
                <AppButton
                  title="Bỏ gán quạt"
                  variant="outline"
                  size="md"
                  textStyle={{ color: theme.colors.error.main }}
                  style={{ borderColor: theme.colors.error.light }}
                  loading={fanConfigSaving}
                  disabled={fanConfigSaving}
                  onPress={handleUnassignFan}
                />
              )}
              <AppButton
                title="Lưu cấu hình"
                variant="primary"
                size="md"
                style={styles.modalSaveBtn}
                loading={fanConfigSaving}
                disabled={
                  fanConfigSaving ||
                  selectedFanChannel === null ||
                  selectedFanChannel === selectedConfigFloor?.fan_ssr_channel
                }
                onPress={() => {
                  const fid = selectedConfigFloor?.floor_id ?? selectedConfigFloor?.id;
                  if (fid) {
                    handleSaveFanConfig(fid, selectedFanChannel);
                  }
                }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing['2xl'],
    gap: theme.spacing.md,
  },
  centerLoading: {
    paddingVertical: theme.spacing['2xl'],
    alignItems: 'center',
  },
  loadingText: {
    marginTop: theme.spacing.sm,
  },
  roomSelectorSection: {
    gap: theme.spacing.xs,
    marginBottom: theme.spacing.xs,
  },
  roomPills: {
    gap: theme.spacing.xs,
    paddingVertical: theme.spacing.xs,
  },
  roomPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    backgroundColor: '#FFFFFF',
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border.light,
  },
  roomPillActive: {
    backgroundColor: theme.colors.primary[600],
    borderColor: theme.colors.primary[600],
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: theme.spacing.xs,
  },
  metrics: { flexDirection: 'row', gap: 12 },
  metric: { flex: 1, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 14, padding: 14, gap: 4 },
  switchColumn: { alignItems: 'center', maxWidth: '42%', gap: 2 },
  controlCard: {
    borderWidth: 1, borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    gap: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  titleWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    flex: 1,
  },
  deviceIconBox: {
    width: 44,
    height: 44,
    borderRadius: theme.borderRadius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stateBadge: {
    backgroundColor: theme.colors.neutral[50],
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border.light,
  },
  mappingInfoBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusMsgRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    backgroundColor: theme.colors.primary[50],
    padding: theme.spacing.xs,
    borderRadius: theme.borderRadius.sm,
  },
  statusMsgText: {
    flex: 1,
  },
  warningNoticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.xs,
    backgroundColor: 'rgba(234, 179, 8, 0.1)',
    padding: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
  },
  warningNoticeText: {
    flex: 1,
  },
  actionRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.xs,
  },
  actionBtn: {
    flex: 1,
  },
  ssrBannerCard: {
    backgroundColor: 'rgba(59, 130, 246, 0.08)',
    borderColor: 'rgba(59, 130, 246, 0.25)',
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.xs,
  },
  ssrBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  ssrBannerIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  ssrBannerContent: {
    flex: 1,
    gap: 2,
  },
  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: theme.borderRadius.xl,
    borderTopRightRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalCloseBtn: {
    padding: theme.spacing.xs,
  },
  modalMasterSelectSection: {
    gap: theme.spacing.xs,
  },
  modalMasterPills: {
    gap: theme.spacing.xs,
    paddingVertical: 2,
  },
  modalMasterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border.light,
    backgroundColor: theme.colors.neutral[50],
  },
  modalMasterPillActive: {
    backgroundColor: theme.colors.primary[600],
    borderColor: theme.colors.primary[600],
  },
  singleMasterInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    backgroundColor: theme.colors.primary[50],
    padding: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
  },
  channelList: {
    gap: theme.spacing.xs,
    maxHeight: 260,
  },
  channelItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border.light,
    backgroundColor: '#FFFFFF',
    marginBottom: theme.spacing.xs,
  },
  channelItemSelected: {
    borderColor: theme.colors.primary[500],
    backgroundColor: theme.colors.primary[50],
  },
  channelItemDisabled: {
    opacity: 0.55,
    backgroundColor: theme.colors.neutral[100],
    borderColor: theme.colors.border.light,
  },
  channelItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  channelRadio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: theme.colors.neutral[300],
    justifyContent: 'center',
    alignItems: 'center',
  },
  channelRadioSelected: {
    borderColor: theme.colors.primary[600],
  },
  channelRadioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: theme.colors.primary[600],
  },
  channelBlockedBadge: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    paddingHorizontal: theme.spacing.xs,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.sm,
  },
  channelCurrentBadge: {
    backgroundColor: theme.colors.primary[50],
    paddingHorizontal: theme.spacing.xs,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.sm,
  },
  modalNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0F9FF',
    borderColor: '#BAE6FD',
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
  },
  modalActionButtons: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.xs,
  },
  modalSaveBtn: {
    flex: 1,
  },
  roleAccessBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.primary[50],
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 6,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.primary[200],
  },
});
