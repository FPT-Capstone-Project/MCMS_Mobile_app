import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Fragment, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppCard, AppIconButton, AppText } from '../../../shared/components';
import { AppModal } from '../../../shared/components/feedback/AppDialog';
import type { ExpertIssue, ExpertConsultation, ExpertIssueMedia } from '../domain/entities/expert-consultation';
import { issueStatusLabel } from './issue-status-filters';

const tones: Record<string, readonly [string, string]> = {
  OPEN: ['#F1F3F6', '#475569'], WAITING_EXPERT: ['#FFF3E8', '#965214'],
  IN_PROGRESS: ['#EAF3FF', '#225DA1'], WAITING_REVIEW: ['#F1EBFA', '#6944A1'],
  MONITORING: ['#E5F4F4', '#256465'], RESOLVED: ['#E6F2E8', '#287A3E'],
};

export function TicketStatus({ status, label }: { status: string; label?: string }) {
  const [backgroundColor, color] = tones[status] ?? tones.OPEN;
  return <View style={[ticketStyles.pill, { backgroundColor }]}>
    <AppText variant="caption" weight="600" color={color}>{label ?? issueStatusLabel(status)}</AppText>
  </View>;
}

export function TicketHeading({ id, title, status, label }: {
  id: ExpertIssue['issue_id']; title: string; status: string; label?: string;
}) {
  return <>
    <View style={ticketStyles.header}>
      <AppText variant="caption" weight="600">Yêu cầu #{id}</AppText>
      <TicketStatus status={status} label={label} />
    </View>
    <AppText style={{ fontSize: 16 }} weight="600">{title}</AppText>
  </>;
}

export function TicketSummary({ issue, label, expanded, children }: {
  issue: ExpertIssue; label?: string; expanded?: boolean; children?: ReactNode;
}) {
  return <>
    <TicketHeading id={issue.issue_id} title={issue.title} status={issue.status} label={label} />
              <View style={ticketStyles.sender}><Ionicons name="leaf-outline" size={18} color="#287A3E" /><AppText style={{ flex: 1 }}>{issue.mushroom_name || 'Nấm'}</AppText></View>
              <View style={ticketStyles.sender}><Ionicons name="cube-outline" size={18} color="#64748B" /><AppText variant="bodySmall" style={{ flex: 1 }}>
                {issue.order_id != null ? `Đơn hàng #${issue.order_id}` : 'Chưa xác định đơn hàng'}{issue.tray_id ? ` · Mã khay #${issue.tray_id}` : ' · Phôi giống'}
              </AppText></View>
              {children}
              <View style={ticketStyles.divider} />
              <View style={ticketStyles.header}><AppText weight="600" color="#287A3E">{expanded ? 'Thu gọn' : 'Xem yêu cầu và phản hồi'}</AppText><Ionicons name={expanded ? "chevron-up" : "chevron-forward"} size={18} color="#287A3E" /></View>
  </>;
}

export function TicketPhotoPreview({ uri, onClose }: { uri: string | null; onClose: () => void }) {
  return <AppModal visible={!!uri} transparent animationType="fade" onRequestClose={onClose}>
    <View style={ticketStyles.backdrop}>
      <AppIconButton accessibilityLabel="Đóng ảnh" size="lg" onPress={onClose}
        icon={<Ionicons name="close" size={24} color="#FFFFFF" />} />
      {uri && <Image source={{ uri }} contentFit="contain" style={ticketStyles.fullImage} />}
    </View>
  </AppModal>;
}

export function TicketReport({ issue, media, status = issue.status, statusLabel, onPreview }: {
  issue: ExpertIssue; media: ExpertIssueMedia[]; status?: string; statusLabel?: string; onPreview: (uri: string) => void;
}) {
  return <AppCard elevation="none" style={ticketStyles.card}>
    <View style={ticketStyles.header}><AppText weight="600">Báo cáo sự cố</AppText><TicketStatus status={status} label={statusLabel} /></View>
    <AppText weight="700" style={{ fontSize: 18 }}>{issue.title}</AppText>
    <View style={ticketStyles.header}><AppText color="#64748B">Đơn hàng</AppText><AppText>{issue.order_id == null ? 'Chưa xác định' : `#${issue.order_id}`}</AppText></View>
    <View style={ticketStyles.header}><AppText color="#64748B">Người báo</AppText><AppText>{issue.reported_by_name || 'Chưa ghi nhận tên'}</AppText></View>
    {!!issue.description && <><View style={ticketStyles.divider} /><AppText weight="600">Mô tả sự cố</AppText><AppText selectable>{issue.description}</AppText></>}
    {!!media.length && <>
      <AppText weight="600">Hình ảnh đính kèm</AppText>
      <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
        {media.map(item => <Pressable key={item.media_id} accessibilityRole="imagebutton" accessibilityLabel={item.caption || 'Xem ảnh báo cáo'}
          style={{ width: 116 }} onPress={() => onPreview(item.media_url)}>
          <Image source={{ uri: item.media_url }} contentFit="cover" style={ticketStyles.thumb} />
          {!!item.caption && <AppText variant="caption">{item.caption}</AppText>}
        </Pressable>)}
      </ScrollView>
    </>}
  </AppCard>;
}

export function TicketMessages({ consultation, userId, onPreview }: {
  consultation: ExpertConsultation; userId: string; onPreview: (uri: string) => void;
}) {
  const messages = consultation.messages ?? [];
  const day = (date: string) => new Date(date).toLocaleDateString('vi-VN');
  return <>{messages.map((item, index) => {
    const mine = String(item.sender_id) === userId;
    return <Fragment key={item.message_id}>
      {(index === 0 || day(item.created_at) !== day(messages[index - 1].created_at)) &&
        <AppText variant="caption" align="center" color="#64748B">{day(item.created_at)}</AppText>}
      <View style={[ticketStyles.bubble, mine ? ticketStyles.mine : ticketStyles.theirs]}>
        <View style={ticketStyles.sender}>
          <Ionicons name="person-circle-outline" size={20} color="#64748B" />
          <AppText variant="caption" style={{ flexShrink: 1 }} weight="600">
            {item.sender_name || `Tài khoản #${item.sender_id}`} · {String(item.sender_id) === String(consultation.expert_id) ? 'Chuyên gia' : 'Trang trại'}{mine ? ' (bạn)' : ''}
          </AppText>
        </View>
        {!!item.message && <AppText selectable>{item.message}</AppText>}
        {!!item.media_url && <Pressable accessibilityRole="imagebutton" accessibilityLabel="Xem ảnh đính kèm" onPress={() => onPreview(item.media_url!)}>
          <Image source={{ uri: item.media_url }} style={ticketStyles.thumb} contentFit="cover" />
        </Pressable>}
        <AppText variant="caption" color="#64748B">{new Date(item.created_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</AppText>
      </View>
    </Fragment>;
  })}</>;
}

export function TicketConclusion({ title, closed }: { title: string; closed: boolean }) {
  return <><View style={ticketStyles.sender}>
    {closed && <Ionicons name="checkmark-circle" size={22} color="#287A3E" />}
    <AppText variant="title" weight="600" style={{ flexShrink: 1 }}>{title}</AppText>
  </View>{closed && <AppText variant="caption">Lịch sử trao đổi đã được lưu lại.</AppText>}</>;
}

export const ticketStyles = StyleSheet.create({
  card: { padding: 16, gap: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E4E9ED', borderRadius: 14 },
  closedCard: { padding: 16, gap: 10, borderRadius: 14, backgroundColor: '#E6F2E8' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  pill: { alignSelf: 'flex-start', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  divider: { height: 1, backgroundColor: '#E4E9ED' },
  sender: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bubble: { maxWidth: '92%', gap: 6, padding: 12, borderRadius: 14 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#E6F2E8' },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#F1F3F6' },
  thumb: { width: 116, height: 100, borderRadius: 12 },
  backdrop: { flex: 1, paddingHorizontal: 16, paddingTop: 52, backgroundColor: '#172033', alignItems: 'flex-end' },
  fullImage: { width: '100%', flex: 1 },
});
