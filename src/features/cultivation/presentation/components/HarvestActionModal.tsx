import * as ImagePicker from 'expo-image-picker';
import { ConfirmPickupButton } from '../../../order/presentation/components/ConfirmPickupButton';
import { AppAlert as Alert, AppModal as Modal } from '../../../../shared/components/feedback/AppDialog';
import { useAppDispatch } from '../../../../app/store/hooks';
import { shipmentApi } from '../../../order/data/shipmentApi';
import { ShipmentTracking } from '../../../order/presentation/components/ShipmentTracking';
import { canTrackSessionShipment } from '../../../order/domain/shipment';
import { PickupSchedulePicker } from '../../../order/presentation/components/PickupSchedulePicker';
import { getCustomerPickupDateKeys, getCustomerPickupTimeOptions, getVietnamDateKey } from '../../../order/domain/harvestSchedule';
import { receivingBlocker, parsePickupTime, harvestError } from '../../domain/harvestReceiving';
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { theme } from '../../../../core/theme';
import {
  CultivationSessionAdmin,
  HarvestItem,
} from '../../../iot/domain/entities/Iot';
import { iotRepository } from '../../../iot/data/repositories/IotRepository';
import {
  AppInput,
  AppButton,
  AppCard,
  AppDivider,
  AppIconButton,
  AppText,
} from '../../../../shared/components';

interface HarvestActionModalProps {
  visible: boolean;
  onClose: () => void;
  session: CultivationSessionAdmin | null;
  onSuccess: (handover?: 'DELIVERY' | 'PICKUP') => Promise<void> | void;
}

const formatHarvestActionStatus = (status?: string | null): string => {
  if (!status) return 'Chưa có';
  switch (status) {
    case 'PLANNED':
      return 'Đã lên kế hoạch';
    case 'IN_PROGRESS':
      return 'Đang thu hoạch';
    case 'COMPLETED':
      return 'Đã thu hoạch';
    case 'CANCELLED':
      return 'Đã hủy';
    default:
      return status;
  }
};

const formatSessionStatusInHarvest = (status?: string | null): string => {
  if (!status) return 'Chưa rõ';
  switch (status) {
    case 'PENDING':
      return 'Chờ xử lý';
    case 'SPAWN_RESTING':
      return 'Đang ủ tơ';
    case 'READY_FOR_CULTIVATION':
      return 'Sẵn sàng trồng';
    case 'CULTIVATING':
      return 'Đang nuôi trồng';
    case 'HARVESTING':
      return 'Đang thu hoạch';
    case 'COMPLETED':
      return 'Hoàn thành';
    case 'CANCELLED':
      return 'Đã hủy';
    default:
      return status;
  }
};

const formatHarvestStatusInHarvest = (status?: string | null): string => {
  if (!status) return 'Chưa đánh giá';
  switch (status) {
    case 'HARVEST_READY':
      return 'Sẵn sàng thu hoạch';
    case 'NOT_READY':
      return 'Chưa sẵn sàng';
    default:
      return status;
  }
};

export const HarvestActionModal: React.FC<HarvestActionModalProps> = ({
  visible,
  onClose,
  session,
  onSuccess,
}) => {
  if (!visible || !session) return null;

  return (
    <HarvestActionModalContent
      key={session.session_id}
      visible={visible}
      onClose={onClose}
      session={session}
      onSuccess={onSuccess}
    />
  );
};

const HarvestActionModalContent: React.FC<{
  visible: boolean;
  onClose: () => void;
  session: CultivationSessionAdmin;
  onSuccess: (handover?: 'DELIVERY' | 'PICKUP') => Promise<void> | void;
}> = ({ visible, onClose, session, onSuccess }) => {
  const dispatch = useAppDispatch();
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [harvest, setHarvest] = useState<HarvestItem | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [receiving, setReceiving] = useState<Partial<HarvestItem> | null>(null);
  const deliveryOrderId = session.order_id || harvest?.order_id;
  const savedReceiving = receiving?.harvest_method ? receiving : harvest;
  const isPickup = savedReceiving?.harvest_method === 'PICKUP';
  const isDelivery = savedReceiving?.harvest_method === 'DELIVERY';
  const [editingReceiving, setEditingReceiving] = useState(false);
  const canEditReceiving = !!receiving?.harvest_request_id && !harvest && !['CANCELLED', 'COMPLETED'].includes(receiving.harvest_request_status ?? '');
  const dateOptions = getCustomerPickupDateKeys(session.harvest_ready_at);
  const [receivingMethod, setReceivingMethod] = useState<'PICKUP' | 'DELIVERY' | null>(null);
  const [pickupDate, setPickupDate] = useState('');
  const [pickupTime, setPickupTime] = useState('');
  const [receivingNote, setReceivingNote] = useState('');
  const dateKey = getVietnamDateKey(parsePickupTime(pickupDate, '12:00') || '');
  const blocker = receivingBlocker(receiving || {});
  const receivingChanged = editingReceiving && (
    receivingMethod !== (receiving?.harvest_method || null) ||
    receivingNote.trim() !== (receiving?.customer_note || '').trim() ||
    (receivingMethod === 'PICKUP' && Date.parse(parsePickupTime(pickupDate, pickupTime) || '') !== Date.parse(receiving?.scheduled_at || ''))
  );
  const handoverCompleted = isPickup && Boolean(harvest?.confirmed_at || receiving?.confirmed_at);
  const currentSessionStatus = harvest?.cultivation_status || session.status;
  const sessionStatusLabel = harvest?.status === 'COMPLETED' && !handoverCompleted && currentSessionStatus === 'HARVESTING'
    ? 'Đã thu hoạch · Chờ bàn giao' : formatSessionStatusInHarvest(currentSessionStatus);
  // Yield inputs
  const [totalWeight, setTotalWeight] = useState('');
  const [usableWeight, setUsableWeight] = useState('');
  const [rejectedWeight, setRejectedWeight] = useState('');
  const [photos, setPhotos] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [yieldNotes, setYieldNotes] = useState('');

  // Fetch or find harvest record for this session
  const fetchHarvestInfo = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [harvests, request] = await Promise.all([
        iotRepository.getAdminHarvests({ orderId: session.order_id || undefined }),
        iotRepository.getSessionReceiving(session.session_id),
      ]);
      setReceiving(request);
      setEditingReceiving(false);

      // Find harvest belonging to this session
      const found = harvests.find((h) => h.session_id === session.session_id);
      if (found) {
        // Fetch fresh detail
        try {
          const detail = await iotRepository.getHarvestDetail(found.harvest_id || (found as any).id);
          setHarvest(detail);
          if (detail.total_weight_kg != null) {
            setTotalWeight(String(detail.total_weight_kg));
          }
          if (detail.usable_weight_kg != null) {
            setUsableWeight(String(detail.usable_weight_kg));
          }
          if (detail.rejected_weight_kg != null) {
            setRejectedWeight(String(detail.rejected_weight_kg));
          }
          if (detail.notes) {
            setYieldNotes(detail.notes);
          }
        } catch {
          setHarvest(null);
          setErrorMessage('Không tải được chi tiết đợt thu hoạch. Vui lòng tải lại trước khi thao tác.');
        }
      } else {
        setHarvest(null);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Không thể tải thông tin đợt thu hoạch.');
    } finally {
      setLoading(false);
    }
  }, [session.order_id, session.session_id]);

  useEffect(() => {
    let isMounted = true;
    queueMicrotask(() => {
      if (isMounted) {
        void fetchHarvestInfo();
      }
    });
    return () => {
      isMounted = false;
    };
  }, [fetchHarvestInfo]);

  const openReceivingEditor = () => {
    setReceivingMethod(receiving?.harvest_method || null);
    setReceivingNote(receiving?.customer_note || '');
    const scheduled = receiving?.scheduled_at ? new Date(receiving.scheduled_at) : null;
    setPickupDate(scheduled ? scheduled.toLocaleDateString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh' }) : '');
    setPickupTime(scheduled ? scheduled.toLocaleTimeString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }) : '');
    setEditingReceiving(true);
  };

  const handleSaveReceiving = async () => {
    if (!receivingMethod || actionLoading || !canEditReceiving) return;
    const scheduledAt = receivingMethod === 'PICKUP' ? parsePickupTime(pickupDate, pickupTime) : undefined;
    if (receivingMethod === 'PICKUP' && (!scheduledAt || !dateKey || !dateOptions.includes(dateKey) || Date.parse(scheduledAt) <= new Date().getTime() || !getCustomerPickupTimeOptions(dateKey).includes(pickupTime))) {
      Alert.alert('Lịch hẹn chưa hợp lệ', 'Chọn ngày trong vòng 3 ngày từ khi nấm sẵn sàng, giờ từ 09:00 đến 17:00 theo mốc 15 phút và sau thời điểm hiện tại.');
      return;
    }
    setActionLoading(true); setErrorMessage(null);
    try {
      await iotRepository.saveHarvestReceiving(session.session_id, receiving?.harvest_request_id, {
        harvestMethod: receivingMethod, scheduledAt: scheduledAt || undefined,
        customerNote: receivingNote.trim() || undefined,
      });
      await fetchHarvestInfo();
      Alert.alert('Đã lưu phương thức nhận', 'Thông tin nhận nấm đã được lưu. Bạn có thể tiếp tục bắt đầu thu hoạch khi đủ điều kiện.');
    } catch (error) {
      setErrorMessage(harvestError(error, 'Chưa xác nhận được thông tin đã lưu. Hãy tải lại để kiểm tra trước khi thử lại.'));
    } finally { setActionLoading(false); }
  };

  // 2. Start Harvest
  const handleStartHarvest = async () => {
    if (actionLoading || errorMessage) return;
    const reason = receivingChanged ? 'Hãy lưu thay đổi phương thức nhận trước khi bắt đầu thu hoạch.' : receivingBlocker(receiving || {});
    if (reason) { Alert.alert('Chưa thể thu hoạch', reason); return; }
    setActionLoading(true);
    setErrorMessage(null);
    try {
      if (!harvest) return;
      const harvestId = harvest.harvest_id;
      await iotRepository.startHarvest(harvestId);
      Alert.alert(
        'Bắt đầu thu hoạch',
        `Đợt thu hoạch #${harvestId} đã bắt đầu. Đơn hàng đã chuyển sang trạng thái Đang thu hoạch.`
      );
      await fetchHarvestInfo();
      await onSuccess();
    } catch (err: any) {
      const msg = harvestError(err, 'Không thể bắt đầu thu hoạch. Hãy tải lại thông tin và thử lại.');
      setErrorMessage(msg);
      Alert.alert('Lỗi bắt đầu thu hoạch', msg);
    } finally {
      setActionLoading(false);
    }
  };

  const chooseHarvestPhotos = async () => {
    const remaining = 5 - photos.length;
    if (remaining <= 0) return;
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: remaining, quality: 1,
      });
      if (picked.canceled) return;
      const images: ImagePicker.ImagePickerAsset[] = [];
      for (const asset of picked.assets) {
        const extension = (asset.fileName || asset.uri).split('?')[0].split('.').pop()?.toLowerCase();
        const mimeType = asset.file?.type || asset.mimeType || (extension === 'jpg' ? 'image/jpeg' : 'image/' + extension);
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType) || (asset.file?.size ?? asset.fileSize ?? 0) > 5 * 1024 * 1024) {
          Alert.alert('Ảnh thu hoạch chưa hợp lệ', 'Vui lòng chọn ảnh JPEG, PNG hoặc WebP, tối đa 5 MB mỗi ảnh.');
          return;
        }
        images.push({ ...asset, mimeType });
      }
      setPhotos(current => [...current, ...images].slice(0, 5));
    } catch {
      Alert.alert('Không mở được thư viện ảnh', 'Vui lòng thử chọn ảnh lại.');
    }
  };

  // 3. Record Yield
  const handleRecordYield = async () => {
    if (actionLoading || harvest || blocker || receivingChanged || !photos.length) return;
    const total = parseFloat(totalWeight.replace(',', '.'));
    const usable = parseFloat(usableWeight.replace(',', '.'));
    const rejected = parseFloat(rejectedWeight.replace(',', '.'));

    if (isNaN(total) || total <= 0) {
      Alert.alert('Lỗi nhập liệu', 'Vui lòng nhập tổng khối lượng thu hoạch hợp lệ (> 0 kg).');
      return;
    }
    if (isNaN(usable) || usable < 0) {
      Alert.alert('Lỗi nhập liệu', 'Vui lòng nhập khối lượng đạt chuẩn hợp lệ (>= 0 kg).');
      return;
    }
    if (isNaN(rejected) || rejected < 0) {
      Alert.alert('Lỗi nhập liệu', 'Vui lòng nhập khối lượng loại bỏ hợp lệ (>= 0 kg).');
      return;
    }

    // Backend validation: usable + rejected must equal total (allowing slight float epsilon)
    if (Math.abs(usable + rejected - total) > 0.001) {
      Alert.alert(
        'Sai lệch khối lượng',
        `Tổng khối lượng (${total} kg) phải bằng chính xác: Đạt chuẩn (${usable} kg) + Loại bỏ (${rejected} kg) = ${Number((usable + rejected).toFixed(3))} kg.`
      );
      return;
    }

    setActionLoading(true);
    setErrorMessage(null);
    try {
      const weights = {
        totalWeightKg: total,
        usableWeightKg: usable,
        rejectedWeightKg: rejected,
        notes: yieldNotes.trim() || 'Không có ghi chú',
      };
      const saved = await iotRepository.createHarvest(session.session_id, weights, photos);
      setHarvest(saved);
      Alert.alert('Đã ghi nhận sản lượng', isDelivery ? 'Theo dõi vận đơn tại mục Chờ giao hàng.' : 'Xác nhận bàn giao khi khách đến nhận nấm tại trại.');
      await fetchHarvestInfo();
      await onSuccess(saved.status === 'COMPLETED' ? (isDelivery ? 'DELIVERY' : 'PICKUP') : undefined);
    } catch (err: any) {
      const msg = err?.message || 'Không thể ghi nhận sản lượng.';
      setErrorMessage(msg);
      Alert.alert('Lỗi ghi nhận sản lượng', msg);
    } finally {
      setActionLoading(false);
    }
  };

  // 4. Complete Harvest
  const handleCompleteHarvest = async () => {
    if (!harvest) return;
    const harvestId = harvest.harvest_id || (harvest as any).id;

    if (!harvest.total_weight_kg && !totalWeight) {
      Alert.alert('Chưa ghi nhận sản lượng', 'Bạn cần ghi nhận sản lượng trước khi hoàn thành đợt thu hoạch.');
      return;
    }

    Alert.alert(
      'Xác nhận hoàn thành thu hoạch',
      `Bạn có chắc chắn muốn kết thúc đợt thu hoạch #${harvestId}? Với đơn nhận tại trại, hãy xác nhận bàn giao khi khách thực nhận. Nếu giao tận nơi, hệ thống sẽ tạo vận đơn.`,
      [
        { text: 'Kiểm tra lại', style: 'cancel' },
        {
          text: 'Hoàn thành',
          style: 'default',
          onPress: async () => {
            setActionLoading(true);
            setErrorMessage(null);
            try {
              await iotRepository.completeHarvest(harvestId);
              if (deliveryOrderId) {
                dispatch(shipmentApi.util.invalidateTags([
                  { type: 'Shipment', id: deliveryOrderId },
                  { type: 'Shipment', id: 'LIST' },
                ]));
              }
              Alert.alert(
                'Hoàn thành thu hoạch',
                `Đợt thu hoạch #${harvestId} đã hoàn thành. ${isPickup ? 'Hãy xác nhận khi khách đã nhận nấm tại trại.' : 'Đã tạo vận đơn. Vui lòng cập nhật phí và đơn vị vận chuyển để bàn giao.'}`
              );
              await fetchHarvestInfo();
              await onSuccess(isDelivery ? 'DELIVERY' : 'PICKUP');
            } catch (err: any) {
              const msg = err?.message || 'Không thể hoàn tất đợt thu hoạch.';
              setErrorMessage(msg);
              Alert.alert('Lỗi hoàn tất thu hoạch', msg);
            } finally {
              setActionLoading(false);
            }
          },
        },
      ]
    );
  };

  const calcSum = () => {
    const u = parseFloat(usableWeight.replace(',', '.')) || 0;
    const r = parseFloat(rejectedWeight.replace(',', '.')) || 0;
    return Number((u + r).toFixed(3));
  };

  const parsedTotal = parseFloat(totalWeight.replace(',', '.')) || 0;
  const isYieldBalanced = parsedTotal > 0 && Math.abs(calcSum() - parsedTotal) <= 0.001;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.sheetContainer}>
          {/* Header */}
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <AppText variant="h3" weight="bold">
                Quy trình Thu hoạch
              </AppText>
              <AppText variant="caption" color={theme.colors.text.secondary}>
                {session.order_id ? `Đơn hàng #${session.order_id} • ` : ''}{session.mushroom_name || 'Nấm giống'}
              </AppText>
            </View>
            <AppIconButton
              icon={<Ionicons name="refresh-outline" size={20} color={theme.colors.text.secondary} />}
              size="sm"
              accessibilityLabel="Tải lại thông tin thu hoạch"
              disabled={loading || actionLoading}
              onPress={fetchHarvestInfo}
            />
            <AppIconButton
              icon={<Ionicons name="close" size={22} color={theme.colors.text.secondary} />}
              size="sm"
              accessibilityLabel="Đóng"
              onPress={onClose}
            />
          </View>

          <AppDivider spacing="none" />

          <ScrollView
            style={styles.content}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {loading ? (
              <View style={styles.centerBox}>
                <ActivityIndicator size="large" color={theme.colors.primary[600]} />
                <AppText variant="caption" color={theme.colors.text.secondary} style={{ marginTop: 8 }}>
                  Đang tải thông tin thu hoạch...
                </AppText>
              </View>
            ) : (
              <>
                {/* Session Context Banner */}
                <AppCard elevation="none" style={styles.contextCard}>
                  <View style={styles.contextRow}>
                    <Ionicons name="leaf" size={20} color={theme.colors.primary[600]} />
                    <View style={{ flex: 1 }}>
                      <AppText variant="bodySmall" weight="bold">
                        Thông tin nuôi trồng:
                      </AppText>
                      <AppText variant="caption" color={theme.colors.text.secondary}>
                        • Khách hàng: <AppText variant="caption" weight="bold">{session.customer_name || 'Khách hàng SmartMush'}</AppText>
                      </AppText>
                      <AppText variant="caption" color={theme.colors.text.secondary}>
                        • Trạng thái nuôi trồng: <AppText variant="caption" weight="bold">{sessionStatusLabel}</AppText>
                      </AppText>
                      <AppText variant="caption" color={theme.colors.text.secondary}>
                        • Đánh giá thu hoạch: <AppText variant="caption" weight="bold" color={theme.colors.success.dark}>{formatHarvestStatusInHarvest(session.harvest_status || (session.harvest_ready ? 'HARVEST_READY' : 'NOT_READY'))}</AppText>
                      </AppText>
                    </View>
                  </View>
                </AppCard>

                {/* Error Banner */}
                {errorMessage && (
                  <View style={styles.errorBox}>
                    <Ionicons name="alert-circle" size={18} color={theme.colors.error.main} />
                    <AppText variant="caption" color={theme.colors.error.dark} style={{ flex: 1 }}>
                      {errorMessage}
                    </AppText>
                  </View>
                )}

                {savedReceiving?.harvest_method ? (
                  <AppCard variant="outlined">
                    <View style={styles.contextRow}>
                      <Ionicons name={isPickup ? 'location-outline' : 'car-outline'} size={24} color={theme.colors.primary[600]} />
                      <View style={{ flex: 1 }}>
                        <AppText variant="caption" color={theme.colors.text.secondary}>Phương thức nhận đã xác nhận với khách</AppText>
                        <AppText weight="bold">{isPickup ? 'Khách đến nhận tại trại' : 'Giao hàng tận nơi'}</AppText>
                        {isPickup && savedReceiving.scheduled_at && <AppText>Lịch hẹn: {new Date(savedReceiving.scheduled_at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</AppText>}
                        {isDelivery && savedReceiving.delivery_address && <AppText>Địa chỉ: {savedReceiving.delivery_address}</AppText>}
                        {savedReceiving.customer_note && <AppText>Ghi chú: {savedReceiving.customer_note}</AppText>}
                      </View>
                    </View>
                  </AppCard>
                ) : !errorMessage && <AppText>Đang chờ khách chọn phương thức nhận nấm.</AppText>}
                {canEditReceiving && !editingReceiving && !errorMessage && (
                  <AppButton title={savedReceiving?.harvest_method ? 'Chỉnh sửa phương thức nhận' : 'Ghi nhận lựa chọn của khách'} variant="outline" disabled={actionLoading} onPress={openReceivingEditor} />
                )}
                    {canEditReceiving && editingReceiving && (
                      <View style={styles.actionSection}>
                        <AppText weight="bold">Chỉnh sửa phương thức nhận</AppText>
                        <AppText variant="caption">Ghi nhận phương thức nhận đã thống nhất với khách.</AppText>
                        <AppButton title="Khách đến nhận tại nông trại" variant={receivingMethod === 'PICKUP' ? 'primary' : 'outline'} disabled={actionLoading} onPress={() => setReceivingMethod('PICKUP')} />
                        <AppButton title="Giao hàng tận nơi" variant={receivingMethod === 'DELIVERY' ? 'primary' : 'outline'} disabled={actionLoading} onPress={() => setReceivingMethod('DELIVERY')} />
                        {receivingMethod === 'PICKUP' && <>
                          <AppText variant="caption">Chọn ngày trong vòng 3 ngày từ khi nấm sẵn sàng.</AppText>
                          <PickupSchedulePicker
                            dates={dateOptions}
                            date={dateKey || ''}
                            time={pickupTime}
                            disabled={actionLoading}
                            onChange={(date, time) => {
                              setPickupDate(date.split('-').reverse().join('/'));
                              setPickupTime(time);
                            }}
                          />
                        </>}
                        {receivingMethod === 'DELIVERY' && <AppText>{receiving?.delivery_address || 'Sử dụng địa chỉ giao hàng trong hồ sơ khách hàng.'}</AppText>}
                        <AppInput label="Ghi chú nhận nấm" value={receivingNote} onChangeText={setReceivingNote} multiline maxLength={2000} editable={!actionLoading} />
                        <AppButton title="Lưu phương thức nhận" variant="outline" loading={actionLoading} disabled={!receivingMethod || !receivingChanged || actionLoading} onPress={handleSaveReceiving} />
                        <AppButton title="Hủy chỉnh sửa" variant="outline" disabled={actionLoading} onPress={() => setEditingReceiving(false)} />
                      </View>
                    )}
                {(!harvest || (harvest.status === 'IN_PROGRESS' && harvest.total_weight_kg == null)) && !errorMessage && (
                      <View style={styles.yieldFormBox}>
                        <AppText variant="label" weight="bold" style={styles.sectionLabel}>
                          2. Cân và ghi nhận sản lượng
                        </AppText>

                        {/* Total weight */}
                        <View style={styles.inputGroup}>
                          <AppText variant="caption" weight="medium">
                            Tổng khối lượng thu hoạch (kg) *
                          </AppText>
                          <TextInput
                            style={styles.input}
                            placeholder="VD: 5.5"
                            placeholderTextColor={theme.colors.text.muted}
                            keyboardType="numeric"
                            value={totalWeight}
                            onChangeText={setTotalWeight}
                          />
                        </View>

                        <View style={styles.twoColRow}>
                          {/* Usable weight */}
                          <View style={[styles.inputGroup, { flex: 1 }]}>
                            <AppText variant="caption" weight="medium">
                              Đạt chuẩn (kg) *
                            </AppText>
                            <TextInput
                              style={styles.input}
                              placeholder="VD: 5.0"
                              placeholderTextColor={theme.colors.text.muted}
                              keyboardType="numeric"
                              value={usableWeight}
                              onChangeText={setUsableWeight}
                            />
                          </View>

                          {/* Rejected weight */}
                          <View style={[styles.inputGroup, { flex: 1 }]}>
                            <AppText variant="caption" weight="medium">
                              Loại bỏ (kg) *
                            </AppText>
                            <TextInput
                              style={styles.input}
                              placeholder="VD: 0.5"
                              placeholderTextColor={theme.colors.text.muted}
                              keyboardType="numeric"
                              value={rejectedWeight}
                              onChangeText={setRejectedWeight}
                            />
                          </View>
                        </View>

                        {/* Balance verification indicator */}
                        {parsedTotal > 0 && (
                          <View
                            style={[
                              styles.balanceNotice,
                              isYieldBalanced ? styles.balanceValid : styles.balanceInvalid,
                            ]}
                          >
                            <Ionicons
                              name={isYieldBalanced ? 'checkmark-circle' : 'close-circle'}
                              size={16}
                              color={isYieldBalanced ? theme.colors.success.dark : theme.colors.error.dark}
                            />
                            <AppText
                              variant="caption"
                              color={isYieldBalanced ? theme.colors.success.dark : theme.colors.error.dark}
                              weight="medium"
                            >
                              Đạt chuẩn ({usableWeight || 0}) + Loại bỏ ({rejectedWeight || 0}) = {calcSum()} kg / Tổng ({parsedTotal} kg)
                            </AppText>
                          </View>
                        )}

                        {/* Notes */}
                        <View style={styles.inputGroup}>
                          <AppText variant="caption" weight="medium">
                            Ghi chú sản lượng
                          </AppText>
                          <TextInput
                            style={[styles.input, { height: 60, textAlignVertical: 'top' }]}
                            placeholder="Không có ghi chú"
                            placeholderTextColor={theme.colors.text.muted}
                            multiline
                            numberOfLines={2}
                            maxLength={2000}
                            value={yieldNotes}
                            onChangeText={setYieldNotes}
                          />
                        </View>

                        <View style={styles.inputGroup}>
                          <AppText weight="medium">Ảnh thu hoạch ({photos.length}/5)</AppText>
                          <AppText variant="caption">Chọn từ 1 đến 5 ảnh JPEG, PNG hoặc WebP, tối đa 5 MB mỗi ảnh.</AppText>
                          {photos.map((photo, index) => (
                            <View key={photo.uri + index} style={styles.twoColRow}>
                              <Image source={{ uri: photo.uri }} style={{ width: 64, height: 64 }} accessibilityLabel={`Ảnh thu hoạch ${index + 1}`} />
                              <AppButton title={`Bỏ ảnh ${index + 1}`} variant="ghost" size="sm" disabled={actionLoading}
                                onPress={() => setPhotos(current => current.filter((_, i) => i !== index))} />
                            </View>
                          ))}
                          {photos.length < 5 && <AppButton title="Chọn ảnh thu hoạch" variant="outline" size="sm"
                            disabled={actionLoading} onPress={chooseHarvestPhotos} />}
                        </View>
                        <AppButton
                          title={actionLoading ? 'Đang lưu...' : 'Ghi nhận thu hoạch'}
                          variant="secondary"
                          size="sm"
                          onPress={handleRecordYield}
                          disabled={actionLoading || !photos.length || !isYieldBalanced || !!blocker || receivingChanged}
                          leftIcon={<Ionicons name="save-outline" size={16} color={theme.colors.primary[600]} />}
                        />

                      </View>
                )}

                {/* CASE 2: Harvest Exists */}
                {harvest && (
                  <View style={styles.harvestDetailBox}>
                    {/* Harvest status summary */}
                    <View style={styles.harvestStatusHeader}>
                      <View>
                        <AppText variant="bodySmall" weight="bold">
                          Đợt thu hoạch #{harvest.harvest_id || (harvest as any).id}
                        </AppText>
                        <AppText variant="caption" color={theme.colors.text.muted}>
                          Phương thức nhận: {harvest.harvest_method === 'PICKUP' ? 'Khách đến nhận tại nông trại' : harvest.harvest_method === 'DELIVERY' ? 'Giao hàng tận nơi' : 'Chưa chọn'}
                        </AppText>
                        {harvest.scheduled_at && (
                          <AppText variant="caption" color={theme.colors.text.muted}>
                            Lịch hẹn: {new Date(harvest.scheduled_at).toLocaleString('vi-VN')}
                          </AppText>
                        )}
                      </View>
                      <View
                        style={[
                          styles.statusBadge,
                          harvest.status === 'PLANNED'
                            ? styles.badgePlanned
                            : harvest.status === 'IN_PROGRESS'
                            ? styles.badgeInProgress
                            : styles.badgeCompleted,
                        ]}
                      >
                        <AppText
                          variant="caption"
                          weight="bold"
                          color={
                            harvest.status === 'PLANNED'
                              ? theme.colors.warning.dark
                              : harvest.status === 'IN_PROGRESS'
                              ? theme.colors.info.dark
                              : theme.colors.success.dark
                          }
                        >
                          {handoverCompleted ? 'Đã bàn giao' : formatHarvestActionStatus(harvest.status)}
                        </AppText>
                      </View>
                    </View>

                    <AppDivider spacing="sm" />

                    {receivingChanged && !blocker && harvest.status === 'PLANNED' && <AppText color={theme.colors.warning.dark}>Có thay đổi chưa lưu. Bấm Lưu phương thức nhận để áp dụng.</AppText>}
                    {!!blocker && harvest.status === 'PLANNED' && <AppText color={theme.colors.warning.dark}>{blocker}</AppText>}
                    {/* SUB-STEP A: Start Harvest (if PLANNED) */}
                    {harvest.status === 'PLANNED' && (
                      <View style={styles.actionSection}>
                        <AppText variant="caption" color={theme.colors.text.secondary}>
                          Bắt đầu quy trình thu hoạch sẽ chuyển trạng thái nuôi trồng sang Đang thu hoạch.
                        </AppText>
                        <AppButton
                          title={actionLoading ? 'Đang khởi động...' : 'Bắt đầu thu hoạch ngay'}
                          variant="primary"
                          size="md"
                          onPress={handleStartHarvest}
                          disabled={actionLoading || !!blocker || receivingChanged}
                          leftIcon={<Ionicons name="play" size={18} color="#FFFFFF" />}
                        />
                      </View>
                    )}

                    {/* SUB-STEP B: In Progress -> Yield Recording Form & Complete */}
                    {harvest.status === 'IN_PROGRESS' && (
                      <View>
                        {/* Complete Harvest */}
                        <View style={styles.completeBox}>
                          <AppText variant="caption" color={theme.colors.text.secondary}>
                            Sau khi đã lưu đủ sản lượng, bấm nút bên dưới để hoàn thành đợt thu hoạch.
                          </AppText>
                          <AppButton
                            title={actionLoading ? 'Đang hoàn tất...' : 'Hoàn thành thu hoạch'}
                            variant="primary"
                            size="md"
                            onPress={handleCompleteHarvest}
                            disabled={actionLoading || harvest.total_weight_kg == null}
                            leftIcon={<Ionicons name="checkmark-done" size={18} color="#FFFFFF" />}
                          />
                        </View>
                      </View>
                    )}

                    {/* SUB-STEP C: Completed */}
                    {harvest.status === 'COMPLETED' && (
                      <View style={styles.completedSummaryBox}>
                        <View style={styles.completedHeader}>
                          <Ionicons name="ribbon" size={24} color={theme.colors.success.main} />
                          <View style={{ flex: 1 }}>
                            <AppText variant="bodySmall" weight="bold" color={theme.colors.success.dark}>
                              {isDelivery ? '3. Theo dõi bàn giao qua vận đơn' : handoverCompleted ? 'Đã bàn giao tại trại' : '3. Bàn giao nấm tại trại'}
                            </AppText>
                            <AppText variant="caption" color={theme.colors.text.secondary}>
                              {handoverCompleted && (harvest.confirmed_at || receiving?.confirmed_at)
                                ? `Bàn giao lúc: ${new Date((harvest.confirmed_at || receiving?.confirmed_at)!).toLocaleString('vi-VN')}`
                                : isDelivery ? 'Xem trạng thái vận chuyển và xác nhận nhận hàng trên vận đơn bên dưới.' : 'Chỉ xác nhận sau khi khách đã nhận đủ nấm.'}
                            </AppText>
                          </View>
                        </View>

                        <View style={styles.yieldSummaryGrid}>
                          <View style={styles.yieldGridItem}>
                            <AppText variant="caption" color={theme.colors.text.muted}>
                              Tổng thu hoạch
                            </AppText>
                            <AppText variant="body" weight="bold">
                              {harvest.total_weight_kg ?? totalWeight} kg
                            </AppText>
                          </View>
                          <View style={styles.yieldGridItem}>
                            <AppText variant="caption" color={theme.colors.text.muted}>
                              Đạt chuẩn
                            </AppText>
                            <AppText variant="body" weight="bold" color={theme.colors.success.dark}>
                              {harvest.usable_weight_kg ?? usableWeight} kg
                            </AppText>
                          </View>
                          <View style={styles.yieldGridItem}>
                            <AppText variant="caption" color={theme.colors.text.muted}>
                              Loại bỏ
                            </AppText>
                            <AppText variant="body" weight="bold" color={theme.colors.warning.dark}>
                              {harvest.rejected_weight_kg ?? rejectedWeight} kg
                            </AppText>
                          </View>
                        </View>

                        {isPickup && !handoverCompleted && harvest.harvest_request_id && currentSessionStatus === 'COMPLETED' && (
                          <ConfirmPickupButton requestId={harvest.harvest_request_id} onConfirmed={() => { void fetchHarvestInfo(); void onSuccess(); }} />
                        )}
                        {!handoverCompleted && !harvest.harvest_request_id && (
                          <AppText color={theme.colors.warning.dark}>Chưa có mã yêu cầu nhận nấm. Hãy tải lại thông tin bằng nút ở góc tiêu đề.</AppText>
                        )}
                        <View style={styles.handoverNotice}>
                          <Ionicons name="cube-outline" size={16} color={theme.colors.info.dark} />
                          <AppText variant="caption" color={theme.colors.info.dark} style={{ flex: 1 }}>
                            {handoverCompleted ? 'Khách đã nhận nấm. Khay chuyển sang chờ vệ sinh trước khi sử dụng cho đơn hàng mới.' : harvest.harvest_method === 'DELIVERY' ? 'Vận đơn ghi nhận hai mốc: bàn giao cho đơn vị vận chuyển và khách xác nhận đã nhận nấm.' : 'Chờ khách đến nhận nấm tại nông trại theo lịch hẹn.'}
                          </AppText>
                        </View>
                      </View>
                    )}
                  </View>
                )}
              </>
            )}

            {isDelivery && deliveryOrderId && canTrackSessionShipment({ ...session, status: currentSessionStatus, harvest_status: harvest?.harvest_status ?? session.harvest_status }) ? (
              <View style={{ marginTop: 16 }}>
                <ShipmentTracking orderId={deliveryOrderId} disabled={actionLoading} cultivationOrder />
              </View>
            ) : null}
            <View style={{ height: 20 }} />
          </ScrollView>

          {/* Footer */}
          <View style={styles.footer}>
            <AppButton
              title="Đóng"
              variant="outline"
              size="md"
              onPress={onClose}
              disabled={actionLoading}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: theme.borderRadius.xl,
    borderTopRightRadius: theme.borderRadius.xl,
    maxHeight: '90%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
  },
  content: {
    maxHeight: 560,
  },
  scrollContent: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    gap: 16,
  },
  centerBox: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contextCard: {
    backgroundColor: theme.colors.neutral[50],
    padding: 12,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border.light,
  },
  contextRow: {
    flexDirection: 'row',
    gap: 10,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    padding: 10,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  stepContainer: {
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    borderRadius: theme.borderRadius.md,
    padding: 16,
    gap: 12,
    backgroundColor: theme.colors.neutral[50],
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepBadge: {
    backgroundColor: theme.colors.primary[600],
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  harvestDetailBox: {
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    borderRadius: theme.borderRadius.md,
    padding: 14,
    backgroundColor: '#FFFFFF',
    gap: 12,
  },
  harvestStatusHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.full,
  },
  badgePlanned: {
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
  },
  badgeInProgress: {
    backgroundColor: 'rgba(14, 165, 233, 0.15)',
  },
  badgeCompleted: {
    backgroundColor: 'rgba(34, 197, 94, 0.15)',
  },
  actionSection: {
    gap: 10,
  },
  yieldFormBox: {
    gap: 12,
  },
  sectionLabel: {
    letterSpacing: 0.5,
    color: theme.colors.text.secondary,
  },
  inputGroup: {
    gap: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    borderRadius: theme.borderRadius.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: theme.colors.text.primary,
    backgroundColor: theme.colors.neutral[50],
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  balanceNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 8,
    borderRadius: theme.borderRadius.sm,
  },
  balanceValid: {
    backgroundColor: 'rgba(34, 197, 94, 0.1)',
  },
  balanceInvalid: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
  },
  completeBox: {
    gap: 8,
  },
  completedSummaryBox: {
    gap: 12,
  },
  completedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(34, 197, 94, 0.1)',
    padding: 12,
    borderRadius: theme.borderRadius.md,
  },
  yieldSummaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  yieldGridItem: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: theme.colors.neutral[50],
    padding: 10,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border.light,
  },
  handoverNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(14, 165, 233, 0.08)',
    padding: 10,
    borderRadius: theme.borderRadius.sm,
  },
  footer: {
    flexDirection: 'row',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border.light,
    backgroundColor: '#FFFFFF',
  },
});
