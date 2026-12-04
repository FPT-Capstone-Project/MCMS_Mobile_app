import { useRealtimeRefresh } from '@/app/providers/RealtimeProvider';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { theme } from '../../../core/theme';
import { AppButton, AppCard, AppText } from '../../../shared/components';
import { AppModal } from '../../../shared/components/feedback/AppDialog';
import { useAuth } from '../../auth';
import { useCustomerConversationsQuery } from '../data/customer-consultation-api';

type Props = {
  sessionId: number;
} & ({ type: 'spawn' } | { type: 'tray'; trayId: number; sessionTrayId?: number });

const statusLabels: Record<string, string> = {
  PENDING: 'Chờ chuyên gia',
  IN_PROGRESS: 'Đang trao đổi',
  ANSWERED: 'Đã phản hồi',
  CLOSED: 'Hoàn tất',
};

export function CustomerConsultations(props: Props) {
  const { user } = useAuth();
  const accountId = user?.id ? String(user.id) : '';
  const scope = props.type === 'spawn'
    ? { type: 'spawn' as const }
    : { type: 'tray' as const, trayId: props.trayId, sessionTrayId: props.sessionTrayId };
  const { currentData, error, isFetching, refetch } = useCustomerConversationsQuery(
    { sessionId: props.sessionId, accountId, scope },
    { skip: !accountId, refetchOnMountOrArgChange: true, pollingInterval: 30000 },
  );
  const [preview, setPreview] = useState<string | null>(null);
  const consultationIds = currentData?.flatMap(({ consultations }) =>
    consultations.map(({ consultation_id }) => Number(consultation_id))) ?? [];
  useRealtimeRefresh('consultation:updated', refetch, {
    enabled: !!accountId,
    roomType: 'consultation',
    ids: consultationIds,
  });

  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Ionicons name="chatbubbles-outline" size={18} color={theme.colors.primary[700]} />
        <AppText variant="bodyMedium" weight="bold">Đánh giá với chuyên gia</AppText>
      </View>
      <AppText variant="caption" color={theme.colors.text.secondary}>
        {props.type === 'spawn' ? 'Trao đổi, đánh giá về phôi của bạn.' : 'Trao đổi, đánh giá về khay.'}
      </AppText>
      {!accountId ? (
        <AppText variant="caption">Vui lòng đăng nhập để xem trao đổi.</AppText>
      ) : error ? (
        <View style={styles.state}>
          <AppText variant="caption" color={theme.colors.error.main}>Không thể tải lịch sử trao đổi. Vui lòng thử lại.</AppText>
          <AppButton title="Thử lại" variant="outline" size="sm" onPress={() => void refetch()} />
        </View>
      ) : !currentData && isFetching ? (
        <View style={styles.state}>
          <ActivityIndicator color={theme.colors.primary[600]} />
          <AppText variant="caption">Đang tải trao đổi...</AppText>
        </View>
      ) : currentData?.length ? currentData.map(({ issue, consultations }) => (
        <AppCard key={issue.issue_id} elevation="xs" style={styles.card}>
          <AppText variant="bodyMedium" weight="bold">{issue.title}</AppText>
          {consultations.map((consultation) => (
            <View key={consultation.consultation_id} style={styles.conversation}>
              <AppText variant="caption" weight="semibold" color={theme.colors.primary[700]}>
                {statusLabels[consultation.status] ?? consultation.status}
              </AppText>
              {consultation.messages?.length ? consultation.messages.map((message) => (
                <View key={message.message_id} style={styles.message}>
                  <AppText variant="caption" weight="bold">
                    {String(message.sender_id) === String(consultation.expert_id) ? 'Chuyên gia' : 'Trang trại'}
                    {message.sender_name ? ` · ${message.sender_name}` : ''}
                  </AppText>
                  {!!message.message && <AppText selectable variant="bodySmall">{message.message}</AppText>}
                  {!!message.media_url && (
                    <Pressable accessibilityRole="imagebutton" accessibilityLabel="Xem ảnh trao đổi" onPress={() => setPreview(message.media_url || null)}>
                      <Image source={{ uri: message.media_url }} style={styles.image} contentFit="cover" />
                    </Pressable>
                  )}
                  <AppText variant="caption" color={theme.colors.text.muted}>
                    {new Date(message.created_at).toLocaleString('vi-VN')}
                  </AppText>
                </View>
              )) : <AppText variant="caption">Chưa có nội dung trao đổi.</AppText>}
            </View>
          ))}
        </AppCard>
      )) : (
        <AppText variant="caption" color={theme.colors.text.secondary}>Chưa có trao đổi giữa nhân viên và chuyên gia.</AppText>
      )}
      <AppModal visible={preview !== null} transparent animationType="fade" onRequestClose={() => setPreview(null)}>
        <View style={styles.photoBackdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel="Đóng ảnh" onPress={() => setPreview(null)} style={styles.closePhoto}>
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </Pressable>
          {preview && <Image source={{ uri: preview }} style={styles.fullscreenPhoto} contentFit="contain" />}
        </View>
      </AppModal>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.spacing.sm },
  heading: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
  state: { alignItems: 'center', gap: theme.spacing.sm, padding: theme.spacing.md },
  card: { gap: theme.spacing.sm },
  conversation: { gap: theme.spacing.sm },
  message: { gap: theme.spacing.xs, padding: theme.spacing.sm, borderRadius: theme.borderRadius.md, backgroundColor: theme.colors.neutral[50] },
  image: { width: 180, height: 140, borderRadius: theme.borderRadius.md },
  photoBackdrop: { flex: 1, backgroundColor: '#000000', justifyContent: 'center', paddingHorizontal: theme.spacing.md },
  closePhoto: { position: 'absolute', top: 56, right: theme.spacing.md, zIndex: 1 },
  fullscreenPhoto: { width: '100%', height: '72%' },
});
