import React from 'react';
import { AppButton } from '../../../../shared/components';
import { AppAlert } from '../../../../shared/components/feedback/AppDialog';
import { useConfirmDeliveryReceiptMutation } from '../../data/shipmentApi';

export function CustomerReceiptButton({ orderId, shipmentId, onConfirmed }: {
  orderId: number;
  shipmentId: number;
  onConfirmed?: () => void;
}) {
  const [confirmReceipt, confirmReceiptState] = useConfirmDeliveryReceiptMutation();
  const confirmReceived = () => {
    if (confirmReceiptState.isLoading) return;
    AppAlert.alert(
      'Xác nhận đã nhận nấm',
      `Bạn xác nhận đã nhận đầy đủ nấm của đơn hàng #${orderId}?`,
      [
        { text: 'Chưa nhận', style: 'cancel' },
        {
          text: 'Đã nhận nấm',
          onPress: async () => {
            try {
              await confirmReceipt({
                orderId,
                shipmentId,
              }).unwrap();
              onConfirmed?.();
              AppAlert.alert('Đã xác nhận', 'Đã ghi nhận bạn nhận đủ nấm.');
            } catch (error) {
              const message = typeof error === 'object' && error !== null && 'message' in error
                ? String(error.message)
                : 'Không thể xác nhận nhận nấm. Vui lòng thử lại.';
              AppAlert.alert('Chưa xác nhận được', message);
            }
          },
        },
      ],
    );
  };

  return (
    <AppButton title="Xác nhận đã nhận nấm" size="sm" loading={confirmReceiptState.isLoading}
      disabled={confirmReceiptState.isLoading} onPress={confirmReceived} />
  );
}
