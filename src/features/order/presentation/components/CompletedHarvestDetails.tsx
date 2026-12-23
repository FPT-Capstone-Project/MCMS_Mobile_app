import { ConfirmPickupButton } from './ConfirmPickupButton';
import React from 'react';
import { ActivityIndicator, Image, ScrollView, View } from 'react-native';
import { AppBottomSheet, AppButton, AppText } from '../../../../shared/components';
import { theme } from '../../../../core/theme';
import { useGetAdminHarvestResultsQuery } from '../../data/shipmentApi';
import { ShipmentTracking } from './ShipmentTracking';

export interface CompletedHarvestSelection {
  sessionId: number;
  orderId?: number | null;
  requestId?: number;
}

export function CompletedHarvestDetails({ selection, onClose, onConfirmed }: {
  selection: CompletedHarvestSelection;
  onClose: () => void;
  onConfirmed?: () => void;
}) {
  const { sessionId, orderId, requestId } = selection;
  const { currentData, isFetching, isError, refetch } = useGetAdminHarvestResultsQuery(orderId ?? null);
  const harvest = currentData?.find(item => item.session_id === sessionId &&
    (requestId == null || item.harvest_request_id === requestId || item.harvest_request_id == null));

  const shipmentOrder = orderId ?? harvest?.order_id;
  const weight = (value?: number | null) => value == null ? 'Chưa ghi nhận' : `${Number(value).toLocaleString('vi-VN')} kg`;
  const time = (value: string) => new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  return (
    <AppBottomSheet visible onClose={onClose} title="Chi tiết thu hoạch và bàn giao"
      subtitle={`${orderId ? `Đơn hàng #${orderId} · ` : ''}Phiên #${sessionId}`} contentStyle={{ flexShrink: 1 }}>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: theme.spacing.sm }}>
        {isFetching ? <ActivityIndicator /> : isError ? <>
          <AppText>Không tải được kết quả thu hoạch.</AppText>
          <AppButton title="Thử lại" onPress={refetch} />
        </> : harvest ? <>
          <AppText weight="bold">Kết quả thu hoạch</AppText>
          {harvest.harvest_date && <AppText>Ngày thu hoạch: {new Date(harvest.harvest_date).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</AppText>}
          <AppText>Tổng sản lượng: {weight(harvest.total_weight_kg)}</AppText>
          <AppText>Đạt chuẩn: {weight(harvest.usable_weight_kg)}</AppText>
          <AppText>Loại bỏ: {weight(harvest.rejected_weight_kg)}</AppText>
          {harvest.notes && <AppText>Ghi chú: {harvest.notes}</AppText>}
          {!!harvest.images?.length && <>
            <AppText weight="bold">Ảnh thu hoạch</AppText>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.xs }}>
              {harvest.images.map((photo, index) => (
                <Image key={photo.url} source={{ uri: photo.url }} resizeMode="cover"
                  style={{ width: 72, flexShrink: 1, aspectRatio: 1, borderRadius: theme.borderRadius.md, backgroundColor: theme.colors.background.subtle }}
                  accessible accessibilityLabel={`Ảnh thu hoạch ${index + 1} của phiên ${sessionId}`} />
              ))}
            </View>
          </>}
          <AppText weight="bold">Bàn giao</AppText>
          <AppText>{harvest.harvest_method === 'PICKUP' ? 'Nhận tại trại' : harvest.harvest_method === 'DELIVERY' ? 'Giao hàng tận nơi' : 'Chưa ghi nhận phương thức nhận'}</AppText>
          {harvest.harvest_method === 'PICKUP' && harvest.scheduled_at && <AppText>Lịch hẹn: {time(harvest.scheduled_at)}</AppText>}
          {harvest.harvest_method === 'PICKUP' && <AppText>{harvest.confirmed_at ? `Khách đã nhận tại trại lúc ${time(harvest.confirmed_at)}` : 'Chờ xác nhận khách đã nhận nấm tại trại'}</AppText>}
          {harvest.harvest_method === 'PICKUP' && harvest.status === 'COMPLETED' && !harvest.confirmed_at && !!harvest.harvest_request_id && (
            <ConfirmPickupButton requestId={harvest.harvest_request_id} onConfirmed={() => { void refetch(); onConfirmed?.(); }} />
          )}
          {harvest.harvest_method === 'DELIVERY' && !!shipmentOrder && (
            <ShipmentTracking orderId={shipmentOrder} cultivationOrder readOnly requestId={harvest.harvest_request_id ?? requestId} />
          )}
        </> : <AppText>Chưa có bản ghi thu hoạch cho phiên này.</AppText>}
      </ScrollView>
    </AppBottomSheet>
  );
}
