import { useRealtimeRefresh } from '@/app/providers/RealtimeProvider';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { theme } from '../../../core/theme';
import { AppButton, AppCard, AppText } from '../../../shared/components';
import { AppModal } from '../../../shared/components/feedback/AppDialog';
import { useAuth } from '../../auth';
import { useCustomerConversationsQuery } from '../data/customer-consultation-api';
import type { ExpertConsultation, ExpertIssue, ExpertIssueMedia } from '../domain/entities/expert-consultation';
import { TreatmentHistory } from './TreatmentHistory';

type Props = {
  sessionId: number;
} & ({ type: 'spawn' } | { type: 'tray'; trayId: number; sessionTrayId?: number });

const statusLabels: Record<string, string> = {
  PENDING: 'Chờ chuyên gia',
  IN_PROGRESS: 'Đang trao đổi',
  ANSWERED: 'Đã phản hồi',
  CLOSED: 'Đã kết thúc tư vấn',
};
const issueStatusLabels: Record<string, string> = {
  OPEN: 'Mới báo cáo',
  WAITING_EXPERT: 'Chờ chuyên gia',
  IN_PROGRESS: 'Đang xử lý',
  WAITING_REVIEW: 'Chờ chuyên gia duyệt',
  MONITORING: 'Đang theo dõi',
  RESOLVED: 'Hoàn tất',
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
  const [expandedId, setExpandedId] = useState<string | null>(null);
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
        <AppText variant="bodyMedium" weight="bold">
          Danh sách đánh giá {props.type === 'spawn' ? 'phôi' : 'khay'} với chuyên gia
        </AppText>
      </View>
      <AppText variant="caption" color={theme.colors.text.secondary}>
        {props.type === 'spawn' ? 'Đánh giá về phôi của bạn.' : 'Đánh giá về khay.'}
      </AppText>
      {!accountId ? (
        <AppText variant="caption">Vui lòng đăng nhập để xem đánh giá.</AppText>
      ) : error ? (
        <View style={styles.state}>
          <AppText variant="caption" color={theme.colors.error.main}>Không thể tải đánh giá. Vui lòng thử lại.</AppText>
          <AppButton title="Thử lại" variant="outline" size="sm" onPress={() => void refetch()} />
        </View>
      ) : !currentData && isFetching ? (
        <View style={styles.state}>
          <ActivityIndicator color={theme.colors.primary[600]} />
          <AppText variant="caption">Đang tải đánh giá...</AppText>
        </View>
      ) : currentData?.length ? currentData.flatMap(({ issue, media, consultations }) =>
        consultations.map((consultation) => {
          const id = String(consultation.consultation_id);
          return (
            <CustomerConsultationEntry
              key={id}
              issue={issue}
              media={media}
              consultation={consultation}
              expanded={expandedId === id}
              onToggle={() => setExpandedId((current) => current === id ? null : id)}
              onPreview={setPreview}
            />
          );
        })
      ) : (
        <AppText variant="caption" color={theme.colors.text.secondary}>Chưa có đánh giá của chuyên gia.</AppText>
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

export function CustomerConsultationEntry({ issue, media, consultation, expanded, onToggle, onPreview }: {
  issue: ExpertIssue;
  media: ExpertIssueMedia[];
  consultation: ExpertConsultation;
  expanded: boolean;
  onToggle: () => void;
  onPreview: (url: string) => void;
}) {
  const question = consultation.messages?.find((message) => message.message_id === 'legacy-0');
  const createdAt = new Date(consultation.created_at);
  return (
    <View style={styles.card}>
      <AppCard elevation="xs" style={styles.card}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Xem đánh giá ${issue.title}`}
          accessibilityState={{ expanded }}
          onPress={onToggle}
          style={styles.entryHeading}
        >
          <View style={styles.entryTitle}>
            <AppText variant="bodyMedium" weight="bold">{issue.title}</AppText>
            <AppText variant="caption" color={theme.colors.text.secondary}>
              {Number.isNaN(createdAt.getTime()) ? 'Chưa ghi nhận ngày gửi' : `Ngày gửi: ${createdAt.toLocaleDateString('vi-VN')}`}
            </AppText>
            <AppText variant="caption" weight="semibold" color={theme.colors.primary[700]}>
              {statusLabels[consultation.status] ?? consultation.status}
            </AppText>
          </View>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={theme.colors.primary[700]} />
        </Pressable>
      </AppCard>
      {expanded && <>
          <AppCard elevation="xs" style={styles.card}>
            <AppText variant="bodyMedium" weight="bold">Báo cáo sự cố</AppText>
            <AppText variant="bodyMedium" weight="bold">{issue.title}</AppText>
            <AppText variant="caption">
              {issueStatusLabels[issue.status] ?? issue.status}
              {issue.order_id != null ? ` · Đơn hàng #${issue.order_id}` : ''}
            </AppText>
            <AppText variant="caption">Người báo: {issue.reported_by_name || 'Chưa ghi nhận tên'}</AppText>
            {!!issue.description && <AppText selectable variant="bodySmall"><AppText weight="bold">Mô tả: </AppText>{issue.description}</AppText>}
            {!!media.length && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mediaList}>
              {media.map((item) => (
                <Pressable key={item.media_id} accessibilityRole="imagebutton" accessibilityLabel={item.caption || 'Xem ảnh báo cáo sự cố'} onPress={() => onPreview(item.media_url)}>
                  <Image source={{ uri: item.media_url }} style={styles.image} contentFit="cover" />
                </Pressable>
              ))}
            </ScrollView>}
          </AppCard>
              <AppCard elevation="xs" style={styles.card}>
                <AppText variant="bodyMedium" weight="bold">{statusLabels[consultation.status] ?? consultation.status}</AppText>
                <AppText variant="caption">Chuyên gia: {consultation.expert_name || (consultation.expert_id != null ? `#${consultation.expert_id}` : 'Chưa có chuyên gia tiếp nhận')}</AppText>
                <AppText variant="caption">Người hỏi: {question?.sender_name || 'Chưa ghi nhận tên'}</AppText>
                <AppText selectable variant="bodySmall"><AppText weight="bold">Câu hỏi của trang trại: </AppText>{question?.message || consultation.question}</AppText>
                {!!consultation.diagnosis && <AppText selectable variant="bodySmall"><AppText weight="bold">Chẩn đoán / phản hồi: </AppText>{consultation.diagnosis}</AppText>}
                {!!consultation.solution && <AppText selectable variant="bodySmall"><AppText weight="bold">Hướng dẫn xử lý: </AppText>{consultation.solution}</AppText>}
              </AppCard>
              <TreatmentHistory consultation={consultation} showEmpty />
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.spacing.sm },
  heading: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
  state: { alignItems: 'center', gap: theme.spacing.sm, padding: theme.spacing.md },
  card: { gap: theme.spacing.sm },
  entryHeading: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
  entryTitle: { flex: 1, gap: theme.spacing.xs },
  image: { width: 180, height: 140, borderRadius: theme.borderRadius.md },
  mediaList: { gap: theme.spacing.sm },
  photoBackdrop: { flex: 1, backgroundColor: '#000000', justifyContent: 'center', paddingHorizontal: theme.spacing.md },
  closePhoto: { position: 'absolute', top: 56, right: theme.spacing.md, zIndex: 1 },
  fullscreenPhoto: { width: '100%', height: '72%' },
});
