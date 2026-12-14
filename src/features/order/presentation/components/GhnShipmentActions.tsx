import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { theme } from '../../../../core/theme';
import { formatVND } from '../../../../core/utils/currency';
import { AppButton, AppInput, AppSelect, AppText } from '../../../../shared/components';
import { AppAlert } from '../../../../shared/components/feedback/AppDialog';
import {
  useQuoteGhnMutation, useApproveGhnMutation, useCreateGhnMutation, useSaveGhnParcelMutation,
  useConfirmDeliveryReceiptMutation,
} from '../../data/shipmentApi';
import { ghnDeliveryInstructions, type GhnInstruction, receiptAvailable, type GhnQuote, type Parcel, type Shipment } from '../../domain/shipment';

const labels = { weight: 'Khối lượng (g)', length: 'Dài (cm)', width: 'Rộng (cm)', height: 'Cao (cm)' };
const fields = Object.keys(labels) as (keyof Parcel)[];

export function GhnShipmentActions({ shipment, admin, disabled }: { shipment: Shipment; admin: boolean; disabled: boolean }) {
  const shipmentId = shipment.shipment_id;
  const [parcel, setParcel] = useState({ weight: '', length: '', width: '', height: '' });
  const [instruction, setInstruction] = useState<GhnInstruction>('KHONGCHOXEMHANG');
  const [quote, setQuote] = useState<GhnQuote>();
  const [pending, setPending] = useState(false);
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
  const busy = disabled || working;
  const editable = shipment.status === 'PENDING' && !shipment.ghn_order_code && !orderCode;
  const hasDimensions = fields.some(k => parcel[k] !== '');
  const valid = fields.every(k => /^\d+$/.test(parcel[k]) && Number(parcel[k]) > 0 && Number(parcel[k]) <= (k === 'weight' ? 50000 : 200));
  useEffect(() => {
    if (!quote) return;
    const timer = setTimeout(() => {
      setQuote(undefined);
      setMessage('Báo giá đã hết hạn. Vui lòng lấy báo giá mới.');
    }, Math.max(0, Date.parse(quote.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [quote]);

  async function run(work: () => Promise<string>) {
    if (lock.current || disabled) return;
    lock.current = true;
    setWorking(true);
    setMessage('');
    try { setMessage(await work()); }
    catch (error) { setMessage(error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Thao tác thất bại. Vui lòng thử lại.'); }
    finally { lock.current = false; setWorking(false); }
  }

  const requestQuote = () => void run(async () => {
    setQuote(undefined);
    if (hasDimensions) {
      await save({ shipmentId, parcel: { weight: Number(parcel.weight), length: Number(parcel.length),
        width: Number(parcel.width), height: Number(parcel.height) } }).unwrap();
    }
    setQuote(await getQuote({ shipmentId, requiredNote: instruction }).unwrap());
    return '';
  });

  const createOrder = () => void run(async () => {
    const result = await create(shipmentId).unwrap();
    if (result.state === 'CREATED' && result.ghnOrderCode) {
      setOrderCode(result.ghnOrderCode);
      setPending(false);
      return 'Đã tạo vận đơn GHN: ' + result.ghnOrderCode;
    }
    setQuote(undefined);
    setPending(true);
    return 'GHN đang xử lý. Nhấn kiểm tra lại để đối soát vận đơn này.';
  });

  return <View style={{ gap: theme.spacing.sm }}>
    {editable && !pending && <>
      <AppText variant="label">Kiện hàng GHN</AppText>
      <AppText variant="caption">Nhập khối lượng và kích thước, hoặc để trống cả bốn ô để dùng kiện đã lưu.</AppText>
      {fields.map(k => <AppInput key={k} label={labels[k]} keyboardType="number-pad" value={parcel[k]}
        editable={!busy} onChangeText={v => { setParcel(old => ({ ...old, [k]: v })); setQuote(undefined); }} />)}
      <AppSelect label="Yêu cầu khi giao hàng" options={ghnDeliveryInstructions}
        value={instruction} disabled={busy} onChange={value => { setInstruction(value); setQuote(undefined); }} />
      <AppButton title={hasDimensions ? 'Lưu kiện và lấy báo giá GHN' : 'Báo giá kiện đã lưu'} variant="outline"
        disabled={busy || (hasDimensions && !valid)} onPress={requestQuote} />
      {quote && <AppText>Báo giá GHN: {formatVND(quote.estimatedShippingFee)} · {quote.approvalStatus === 'APPROVED' ? 'Đã duyệt' : 'Chờ trang trại duyệt'}</AppText>}
      {quote?.approvalStatus === 'PENDING' && !admin && <AppButton title="Duyệt báo giá" disabled={busy} onPress={() => void run(async () => {
        setQuote(await approve({ shipmentId, revision: quote.revision }).unwrap());
        return 'Đã duyệt báo giá.';
      })} />}
    </>}
    {editable && (pending || quote?.approvalStatus === 'APPROVED' || (!hasDimensions && !quote)) &&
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
