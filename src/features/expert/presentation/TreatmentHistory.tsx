import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { AppCard, AppText } from '../../../shared/components';
import { theme } from '../../../core/theme';
import type { ExpertConsultation, TreatmentReview } from '../domain/entities/expert-consultation';

const decisions: Record<TreatmentReview['review_result'], string> = {
  APPROVED: 'Đã duyệt · Tiếp tục theo dõi',
  NEEDS_MORE_ACTION: 'Yêu cầu xử lý thêm',
  NEEDS_MORE_INFORMATION: 'Yêu cầu bổ sung thông tin',
  RESOLVED: 'Đã xác nhận hoàn tất',
};

function author(name?: string | null, id?: string | number) {
  return name?.trim() || (id != null ? `Tài khoản #${id}` : 'Chưa ghi nhận tên');
}

function Review({ review }: { review: TreatmentReview }) {
  return <View style={styles.review}>
    <AppText weight="semibold">Chuyên gia: {author(review.reviewed_by_name, review.reviewed_by)}</AppText>
    <AppText variant="caption">{new Date(review.created_at).toLocaleString('vi-VN')}</AppText>
    <AppText weight="semibold">{decisions[review.review_result]}</AppText>
    {!!review.review_comment && <AppText selectable><AppText weight="bold">Nhận xét: </AppText>{review.review_comment}</AppText>}
  </View>;
}

export function TreatmentHistory({ consultation, showEmpty = false }: { consultation: ExpertConsultation; showEmpty?: boolean }) {
  const isEmpty = !consultation.treatments?.length && !consultation.completion_review;
  if (isEmpty && !showEmpty) return null;
  return <AppCard style={styles.card}>
    <AppText variant="title" weight="bold">Lịch sử xử lý</AppText>
    {isEmpty && <AppText variant="caption" color={theme.colors.text.secondary}>Chưa có lịch sử xử lý.</AppText>}
    {consultation.treatments?.map(item => <View key={item.treatment_log_id} style={styles.entry}>
      <AppText weight="semibold">Trang trại: {author(item.performed_by_name, item.performed_by)}</AppText>
      <AppText variant="caption">{new Date(item.performed_at).toLocaleString('vi-VN')}</AppText>
      <AppText selectable><AppText weight="bold">Việc đã thực hiện: </AppText>{item.action_description}</AppText>
      {!!item.result_description && (
        <AppText selectable><AppText weight="bold">Kết quả quan sát: </AppText>{item.result_description}</AppText>
      )}
      {!!item.media?.length && <ScrollView horizontal>
        {item.media.map(media => <Image key={media.media_id} source={{ uri: media.media_url }}
          accessibilityLabel={media.caption || 'Ảnh kết quả xử lý'} style={styles.photo} />)}
      </ScrollView>}
      {item.reviews?.map(review => <Review key={review.review_id} review={review} />)}
    </View>)}
    {consultation.completion_review && <Review review={consultation.completion_review} />}
  </AppCard>;
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 12 },
  entry: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border.light, paddingTop: 12, gap: 6 },
  review: { borderLeftWidth: 3, borderColor: theme.colors.primary[500], paddingLeft: 12, marginTop: 6, gap: 4 },
  photo: { width: 160, height: 120, borderRadius: 8, marginRight: 8 },
});
