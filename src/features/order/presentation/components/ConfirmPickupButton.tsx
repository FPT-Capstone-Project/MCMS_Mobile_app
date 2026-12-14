import React, { useState } from 'react';
import { shipmentError } from '../../domain/shipment';
import { AppButton } from '../../../../shared/components';
import { AppAlert } from '../../../../shared/components/feedback/AppDialog';
import { useAuth } from '../../../auth';
import { iotRepository } from '../../../iot/data/repositories/IotRepository';

export function ConfirmPickupButton({ requestId, onConfirmed }: { requestId: number; onConfirmed: () => void }) {
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);
  if (user?.role !== 'FARM_OPERATOR') return null;
  const confirm = () => AppAlert.alert('Xác nhận bàn giao tại trại', 'Khách đã nhận đủ nấm tại trang trại?', [
    { text: 'Chưa nhận', style: 'cancel' },
    { text: 'Khách đã nhận', onPress: async () => {
      setSaving(true);
      try {
        await iotRepository.confirmPickupReceipt(requestId);
        onConfirmed();
        AppAlert.alert('Đã bàn giao', 'Đã ghi nhận khách nhận nấm tại trại.');
      } catch (error) {
        AppAlert.alert('Chưa xác nhận được', shipmentError(error, 'Vui lòng tải lại thông tin bàn giao.'));
      } finally { setSaving(false); }
    } },
  ]);
  return <AppButton title="Xác nhận khách đã nhận nấm" loading={saving} disabled={saving} onPress={confirm} />;
}
