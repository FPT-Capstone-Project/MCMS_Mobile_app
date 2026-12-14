import { useRealtimeRefresh } from '@/app/providers/RealtimeProvider';
import React, { useRef, useState } from 'react';
import { AppState, Image, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ImagePickerAsset } from 'expo-image-picker';
import { TicketMessages, TicketPhotoPreview, ticketStyles } from './TicketDetails';
import { AppButton, AppCard, AppIconButton, AppInput, AppText } from '../../../shared/components';
import { theme } from '../../../core/theme';
import { useAuth } from '../../auth';
import { useConsultationChatQuery, useSendConsultationChatMutation } from '../data/consultation-chat-api';
import { ConsultationPhotoPicker } from './ConsultationPhotoPicker';
import type { ExpertConsultation } from '../domain/entities/expert-consultation';

interface ConsultationChatProps {
  id: number | string;
  expert?: boolean;
  onUpdate?: (data: ExpertConsultation) => void;
  onReplyAndClose?: (reply: string) => Promise<void>;
  actionBusy?: boolean;
  readOnly?: boolean;
}

export function ConsultationChat({ id, expert = false, onUpdate, onReplyAndClose, actionBusy = false, readOnly = false }: ConsultationChatProps) {
  const { user } = useAuth();
  const userId = String(user?.user_id ?? user?.id);
  const [active, setActive] = useState(AppState.currentState === 'active');
  React.useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  const { data, error: loadError, isFetching, refetch } = useConsultationChatQuery(id, { pollingInterval: active ? 30000 : 0, refetchOnMountOrArgChange: true });
  const awaitingAssignment = expert && !data?.expert_id;
  useRealtimeRefresh('consultation:updated', refetch, {
    roomType: 'consultation', ids: [Number(id)], enabled: !awaitingAssignment,
  });
  useRealtimeRefresh('consultation:queue.updated', refetch, { enabled: awaitingAssignment });
  React.useEffect(() => {
    if (data && !isFetching && !loadError) onUpdate?.(data);
  }, [data, isFetching, loadError, onUpdate]);
  const [send, { isLoading }] = useSendConsultationChatMutation();
  const [message, setMessage] = useState('');
  const [photo, setPhoto] = useState<ImagePickerAsset | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const closed = readOnly || data?.status === 'CLOSED' || data?.issue_status === 'RESOLVED';
  const canSend = data && !loadError && !closed && (!expert || String(data.expert_id) === userId);
  const submit = async (finish = false) => {
    if (lock.current || actionBusy || !canSend || (!message.trim() && !photo)) return;
    lock.current = true;
    setError('');
    try {
      if (finish) {
        if (onReplyAndClose && message.trim() && !photo) await onReplyAndClose(message.trim());
        return;
      }
      await send({ id, message: message.trim(), photo }).unwrap();
      setMessage(''); setPhoto(null);
    } catch {
      setError('Chưa xác nhận gửi thành công. Hãy tải lại để kiểm tra trước khi gửi lại.');
    } finally { lock.current = false; }
  };
  return <AppCard elevation="none" style={ticketStyles.card}>
    <AppText variant="title" weight="bold">Trao đổi trong yêu cầu</AppText>
    <AppText variant="caption">{closed ? 'Yêu cầu đã hoàn tất. Lịch sử được giữ lại.' : onReplyAndClose ? 'Nếu nấm bình thường, hãy nhập nhận định rồi chọn “Trả lời và kết thúc yêu cầu”.' : 'Hai bên có thể tiếp tục trao đổi trong yêu cầu này.'}</AppText>
    {!!loadError && <AppButton title="Thử tải lại hội thoại" size="sm" variant="ghost" onPress={() => void refetch()} />}
    {!!loadError && <AppText>Không tải được hội thoại. Vui lòng thử lại.</AppText>}
    {!data && !loadError && <AppText>Đang tải hội thoại…</AppText>}
    {data && <TicketMessages consultation={data} userId={userId} onPreview={setPreview} />}
    {canSend && <>
      {photo && <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Image source={{ uri: photo.uri }} style={{ width: 56, height: 56, borderRadius: theme.borderRadius.sm }} accessibilityLabel="Ảnh đính kèm" />
        <AppIconButton icon={<Ionicons name="close" size={18} color={theme.colors.text.secondary} />}
          accessibilityLabel="Bỏ ảnh đính kèm" disabled={isLoading || actionBusy} onPress={() => setPhoto(null)} />
      </View>}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
        <ConsultationPhotoPicker compact photo={photo} onChange={setPhoto} disabled={isLoading || actionBusy} />
        <AppInput accessibilityLabel="Tin nhắn" placeholder="Nhắn tin…" multiline maxLength={5000}
          containerStyle={{ flex: 1, width: 'auto', marginBottom: 0 }} inputStyle={{ maxHeight: 120 }}
          style={{ borderRadius: theme.borderRadius.xl }}
          value={message} onChangeText={setMessage} editable={!isLoading && !actionBusy} />
        <AppIconButton accessibilityLabel="Gửi tin nhắn"
          icon={<Ionicons name="send" size={23} color={theme.colors.primary[700]} />}
          loading={isLoading} disabled={actionBusy || (!message.trim() && !photo)} onPress={() => void submit()} />
      </View>
      {onReplyAndClose && <>
        {photo && <AppText variant="caption">Gửi ảnh trước, sau đó nhập kết luận để kết thúc yêu cầu.</AppText>}
        <AppButton title="Trả lời và kết thúc yêu cầu" variant="outline" disabled={!message.trim() || !!photo || isLoading || actionBusy} onPress={() => void submit(true)} />
      </>}
    </>}
    {expert && data && !closed && !canSend && <AppText>Nhận tư vấn để bắt đầu trả lời.</AppText>}
    {!!error && <AppText color={theme.colors.error.dark}>{error}</AppText>}
    <TicketPhotoPreview uri={preview} onClose={() => setPreview(null)} />
  </AppCard>;
}
