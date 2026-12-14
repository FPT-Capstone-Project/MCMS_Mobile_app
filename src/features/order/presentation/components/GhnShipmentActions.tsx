import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { theme } from '../../../../core/theme';
import { formatVND } from '../../../../core/utils/currency';
import { AppButton, AppInput, AppSelect, AppText } from '../../../../shared/components';
import { AppAlert } from '../../../../shared/components/feedback/AppDialog';
import {
  useQuoteGhnMutation, useApproveGhnMutation, useCreateGhnMutation, useSaveGhnParcelMutation,
  useConfirmDeliveryReceiptMutation, useSyncGhnStatusMutation,
} from '../../data/shipmentApi';
import { ghnDeliveryInstructions, type GhnInstruction, needsGhnDeliveryVerification, receiptAvailable, shipmentError, type Parcel, type Shipment } from '../../domain/shipment';

const labels = { weight: 'Khối lượng (g)', length: 'Dài (cm)', width: 'Rộng (cm)', height: 'Cao (cm)' };
const fields = Object.keys(labels) as (keyof Parcel)[];

export function GhnShipmentActions({ shipment, admin, disabled }: { shipment: Shipment; admin: boolean; disabled: boolean }) {
  const shipmentId = shipment.shipment_id;
  const [draft, setDraft] = useState<Partial<Record<keyof Parcel, string>>>({});
  const [draftInstruction, setInstruction] = useState<GhnInstruction>();
  const savedQuote = shipment.ghn_quote;
  const instruction = draftInstruction ?? savedQuote?.requiredNote ?? 'KHONGCHOXEMHANG';
  const parcelValue = (key: keyof Parcel) => draft[key] ?? String(shipment.ghn_parcel?.[key] ?? '');
  const parcelChanged = fields.some(k => parcelValue(k) !== String(shipment.ghn_parcel?.[k] ?? ''));
  const quote = !parcelChanged && instruction === savedQuote?.requiredNote ? savedQuote : undefined;
  const pending = ['CREATING', 'CREATE_UNKNOWN'].includes(shipment.ghn_order_state ?? '');
  const [orderCode, setOrderCode] = useState('');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [working, setWorking] = useState(false);
  const lock = useRef(false);
  const [save] = useSaveGhnParcelMutation();
  const [getQuote] = useQuoteGhnMutation();
  const [approve] = useApproveGhnMutation();
  const [create] = useCreateGhnMutation();
  const [confirm] = useConfirmDeliveryReceiptMutation();
  const [sync] = useSyncGhnStatusMutation();
  const busy = disabled || working;
  const editable = shipment.status === 'PENDING' && !shipment.ghn_order_code && !orderCode;
  const valid = fields.every(k => /^\d+$/.test(parcelValue(k)) && Number(parcelValue(k)) > 0 && Number(parcelValue(k)) <= (k === 'weight' ? 50000 : 200));
  const [checkedAt, setCheckedAt] = useState(() => Date.now());
  const expired = !!quote && Date.parse(quote.expiresAt) <= checkedAt;
  useEffect(() => {
    if (!quote) return;
    const timer = setTimeout(() => {
      setCheckedAt(Date.now());
    }, Math.max(0, Date.parse(quote.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [quote]);

  async function run(work: () => Promise<string>) {
    if (lock.current || disabled) return;
    lock.current = true;
    setWorking(true);
    setMessage('');
    try { setMessage(await work()); }
    catch (error) { setMessage(shipmentError(error)); }
    finally { lock.current = false; setWorking(false); }
  }

  const requestQuote = () => void run(async () => {
    if (parcelChanged) {
      await save({ shipmentId, parcel: { weight: Number(parcelValue('weight')), length: Number(parcelValue('length')),
        width: Number(parcelValue('width')), height: Number(parcelValue('height')) } }).unwrap();
    }
    await getQuote({ shipmentId, requiredNote: instruction }).unwrap();
    setDraft({});
    setInstruction(undefined);
    return 'Đã lưu báo giá cho kiện hàng.';
  });

  const createOrder = () => void run(async () => {
    const result = await create(shipmentId).unwrap();
    if (result.state === 'CREATED' && result.ghnOrderCode) {
      setOrderCode(result.ghnOrderCode);
      return 'Đã tạo vận đơn GHN: ' + result.ghnOrderCode;
    }
    return 'GHN đang xử lý. Nhấn kiểm tra lại để đối soát vận đơn này.';
  });

  return <View style={{ gap: theme.spacing.sm }}>
    {shipment.ghn_order_code && shipment.ghn_raw_status === 'delivered' && needsGhnDeliveryVerification(shipment) && (
      <AppButton title="Đối soát trạng thái với GHN" variant="outline" disabled={busy} onPress={() => void run(async () => {
        await sync({ shipmentId, orderId: shipment.order_id }).unwrap();
        return 'Đã kiểm tra trạng thái vận đơn với GHN.';
      })} />
    )}
    {editable && !pending && <>
      <AppText variant="label">Kiện hàng GHN</AppText>
      {fields.map(k => <AppInput key={k} label={labels[k]} keyboardType="number-pad" value={parcelValue(k)}
        editable={!busy} onChangeText={v => setDraft(old => ({ ...old, [k]: v }))} />)}
      <AppSelect label="Yêu cầu khi giao hàng" options={ghnDeliveryInstructions}
        value={instruction} disabled={busy} onChange={setInstruction} />
      <AppButton title={parcelChanged ? 'Lưu kiện và lấy báo giá GHN' : quote ? 'Lấy báo giá mới' : 'Lấy báo giá GHN'} variant="outline"
        disabled={busy || !valid} onPress={() => {
          if (savedQuote?.approvalStatus === 'APPROVED' && !expired) {
            AppAlert.alert('Lấy báo giá mới?', 'Báo giá mới cần được duyệt lại trước khi tạo vận đơn.', [
              { text: 'Quay lại', style: 'cancel' }, { text: 'Lấy báo giá mới', onPress: requestQuote },
            ]);
          } else requestQuote();
        }} />
      {quote && <AppText>Báo giá GHN: {formatVND(quote.estimatedShippingFee)} · {expired ? 'Đã hết hạn' : quote.approvalStatus === 'APPROVED' ? 'Đã duyệt' : 'Chờ trang trại duyệt'}</AppText>}
      {quote?.approvalStatus === 'PENDING' && !expired && !admin && <AppButton title="Duyệt báo giá" disabled={busy} onPress={() => void run(async () => {
        await approve({ shipmentId, revision: quote.revision }).unwrap();
        return 'Đã duyệt báo giá.';
      })} />}
    </>}
    {editable && (pending || (quote?.approvalStatus === 'APPROVED' && !expired)) &&
      <AppButton title={pending ? 'Kiểm tra lại vận đơn GHN' : 'Tạo vận đơn từ báo giá đã duyệt'} disabled={busy}
        onPress={() => pending ? createOrder() : AppAlert.alert('Tạo vận đơn GHN', 'Gửi yêu cầu giao kiện hàng theo báo giá đã duyệt trên hệ thống?', [
          { text: 'Quay lại', style: 'cancel' }, { text: 'Tạo vận đơn', onPress: createOrder },
        ])} />}
    {(admin ? shipment.adminConfirmation?.eligible : receiptAvailable(shipment)) && <>
      {admin && <AppInput label="Ghi chú xác minh (ít nhất 10 ký tự)" value={note} onChangeText={setNote} maxLength={1000} />}
      <AppButton title="Xác nhận đã giao cho khách" disabled={busy || (admin && note.trim().length < 10)}
        onPress={() => AppAlert.alert('Xác minh giao hàng', 'Bạn đã xác minh khách nhận đủ nấm?', [
          { text: 'Quay lại', style: 'cancel' }, { text: 'Đã xác minh', onPress: () => void run(async () => {
            await confirm({ orderId: shipment.order_id, shipmentId, ...(admin ? { verificationNote: note.trim() } : { deliveryVerified: true }) }).unwrap();
            return 'Đã xác nhận giao hàng.';
          }) },
        ])} />
    </>}
    {!!message && <AppText>{message}</AppText>}
  </View>;
}
