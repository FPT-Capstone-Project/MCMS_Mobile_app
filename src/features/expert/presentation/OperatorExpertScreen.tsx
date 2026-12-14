import { Ionicons } from '@expo/vector-icons';
import { TicketConclusion, TicketPhotoPreview, TicketReport, TicketSummary, ticketStyles } from './TicketDetails';
import { useRealtimeRefresh } from '@/app/providers/RealtimeProvider';
import { TreatmentHistory } from './TreatmentHistory';
import { ConsultationChat } from './ConsultationChat';
import { ConsultationPhotoPicker } from './ConsultationPhotoPicker';
import type { ImagePickerAsset } from 'expo-image-picker';
import { AppModal as Modal } from '../../../shared/components/feedback/AppDialog';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator,

  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {
  AppButton,
  AppCard,
  AppHeader,
  AppInput,
  AppIconButton,
  AppText,
  ScreenContainer,
} from '../../../shared/components';
import { theme } from '../../../core/theme';
import { expertConsultationRepository as expert } from '../data/repositories/expert-consultation-repository';
import { operatorConsultationRepository as repository } from '../data/repositories/operator-consultation-repository';
import type { ExpertConsultation, ExpertIssue } from '../domain/entities/expert-consultation';
import { issueStatusFilters, type IssueStatusFilter } from './issue-status-filters';

function consultationStatus(item: ExpertConsultation) {
  if (item.issue_status === 'WAITING_REVIEW') return 'Chờ chuyên gia duyệt kết quả';
  if (item.issue_status === 'MONITORING') return 'Đã duyệt · Trang trại tiếp tục theo dõi';
  if (item.status === 'IN_PROGRESS' && item.diagnosis && !item.solution) return 'Chờ trang trại bổ sung thông tin';
  if (item.status === 'PENDING')
    return item.expert_id == null ? 'Chờ chuyên gia tiếp nhận' : 'Chuyên gia cần thêm thông tin';
  return {
    IN_PROGRESS: 'Chuyên gia đang xem xét',
    ANSWERED: 'Đã có hướng dẫn xử lý',
    CLOSED: 'Đã kết thúc tư vấn',
  }[item.status];
}
export function OperatorExpertScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ issueId?: string }>();
  const [filter, setFilter] = useState<IssueStatusFilter>('ALL');
  const [issues, setIssues] = useState<ExpertIssue[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const listVersion = useRef(0);
  const selectedId = params.issueId && /^\d+$/.test(params.issueId) ? params.issueId : null;
  const load = useCallback(
    async (requestedPage = 1) => {
      const version = ++listVersion.current;
      setLoading(true);
      setError('');
      try {
        const response = await repository.listIssues(
          requestedPage,
          filter === 'ALL' ? undefined : filter
        );
        if (version !== listVersion.current) return;
        setIssues((current) =>
          requestedPage === 1 ? response.data : [...current, ...response.data]
        );
        setPage(requestedPage);
        setTotalPages(response.pagination.totalPages);
      } catch {
        if (version === listVersion.current) setError('Không tải được yêu cầu. Vui lòng thử lại.');
      } finally {
        if (version === listVersion.current) setLoading(false);
      }
    },
    [filter]
  );
  useRealtimeRefresh('consultation:queue.updated', () => load());
  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        listVersion.current += 1;
      };
    }, [load])
  );
  return (
    <ScreenContainer backgroundColor="#F5F7F9" scrollable={false} edges={['left', 'right', 'bottom']}>
      <AppHeader prominent
        title="Làm việc với chuyên gia"
        subtitle="Theo dõi tư vấn và kết quả xử lý"
        showBack
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
      />
      <View style={styles.filters}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.row}
        >
          {issueStatusFilters.map(([value, label]) => (
            <AppButton
              key={value}
              title={label}
              size="sm"
              variant={filter === value ? 'primary' : 'ghost'}
              accessibilityState={{ selected: filter === value, disabled: loading }}
              style={{ minHeight: 48, borderRadius: 24, backgroundColor: filter === value ? '#287A3E' : '#F1F3F6' }}
              textStyle={{ color: filter === value ? '#FFFFFF' : '#475569' }}
              disabled={loading}
              onPress={() => {
                setIssues([]);
                setFilter(value);
              }}
            />
          ))}
        </ScrollView>
      </View>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      >
        <View style={styles.guide}>
          <Ionicons name="information-circle-outline" size={22} color="#287A3E" />
          <AppText variant="bodySmall" style={{ flex: 1 }} color="#173D27">
            Chọn “Báo cáo sự cố” khi kiểm tra khay hoặc phôi để gửi câu hỏi và hình ảnh cho chuyên gia.
          </AppText>
        </View>
        <AppButton
          title="Mở đơn hàng"
          style={{ minHeight: 48, borderRadius: 12, backgroundColor: '#287A3E' }}
          onPress={() => router.push('/admin-orders')}
        />
        {!!error && (
          <>
            <AppText color={theme.colors.error.dark}>{error}</AppText>
            <AppButton title="Thử lại" variant="outline" onPress={() => void load()} />
          </>
        )}
        {loading && issues.length === 0 ? (
          <ActivityIndicator />
        ) : !error && issues.length === 0 ? (
          <AppText align="center">Chưa có yêu cầu trong mục này.</AppText>
        ) : null}
        {issues.map((issue) => (
          <Pressable
            key={issue.issue_id}
            accessibilityRole="button"
            onPress={() => router.setParams({ issueId: String(issue.issue_id) })}
          >
            <AppCard elevation="none" style={ticketStyles.card}>
              <TicketSummary issue={issue} />
            </AppCard>
          </Pressable>
        ))}
        {page < totalPages && (
          <AppButton
            title="Xem thêm"
            variant="outline"
            loading={loading}
            onPress={() => void load(page + 1)}
          />
        )}
      </ScrollView>
      {selectedId && (
        <IssueDetail
          key={selectedId}
          id={selectedId}
          onClose={() => {
            router.setParams({ issueId: undefined });
            void load();
          }}
        />
      )}
    </ScreenContainer>
  );
}
function IssueDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [issue, setIssue] = useState<ExpertIssue | null>(null);
  const [consultation, setConsultation] = useState<ExpertConsultation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [message, setMessage] = useState('');
  const [action, setAction] = useState('');
  const [result, setResult] = useState('');
  const [notice, setNotice] = useState('');
  const [requestPhoto, setRequestPhoto] = useState<ImagePickerAsset | null>(null);
  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await expert.getIssue(id);
      const detail = data.latest_consultation_id
        ? await expert.getConsultation(data.latest_consultation_id)
        : null;
      setIssue(data);
      setConsultation(detail);
    } catch {
      setError('Không tải được chi tiết. Hãy tải lại trước khi thao tác.');
    } finally {
      setLoading(false);
    }
  }, [id]);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void refresh();
    });
    return () => {
      active = false;
    };
  }, [refresh]);
  useRealtimeRefresh('consultation:queue.updated', refresh, { enabled: !!issue && !consultation });
  const run = async (work: () => Promise<unknown>, success: string) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
      setNotice(success);
      setMessage('');
      setAction('');
      setResult('');
      await refresh();
    } catch {
      setError(
        'Chưa xác nhận được thao tác. Hãy tải lại để kiểm tra trạng thái trước khi thử lại.'
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const openingQuestion = consultation?.messages?.find(item => item.message_id === 'legacy-0');
  const canRequest =
    issue &&
    issue.status === 'OPEN' &&
    (!consultation || consultation.status === 'CLOSED');
  const canTreat =
    ['IN_PROGRESS', 'MONITORING'].includes(consultation?.issue_status ?? '') &&
    consultation &&
    consultation.status === 'ANSWERED' &&
    !!consultation.solution;
  return (
    <Modal
      visible
      animationType="slide"
      statusBarTranslucent presentationStyle="fullScreen"
      onRequestClose={() => {
        if (!lock.current) onClose();
      }}
    >
      <ScreenContainer backgroundColor="#F5F7F9" edges={['left', 'right', 'bottom']}>
        <AppHeader prominent title={`Chi tiết yêu cầu #${id}`} showBack backDisabled={busy}
          onBack={() => { if (!lock.current) onClose(); }}
          rightAction={<AppIconButton accessibilityLabel="Tải lại chi tiết yêu cầu" size="lg" icon={<Ionicons name="refresh" size={22} color="#287A3E" />} disabled={busy || loading} onPress={refresh} />} />
        <ScrollView contentContainerStyle={styles.detail} keyboardShouldPersistTaps="handled">
        {loading && <ActivityIndicator />}
        {!!error && <AppText color={theme.colors.error.dark}>{error}</AppText>}
        {!!notice && <AppText color={theme.colors.success.dark}>{notice}</AppText>}
        {issue && (
          <>
            <TicketReport issue={issue} media={issue.media ?? []} status={consultation?.issue_status ?? issue.status} onPreview={setPreview} />
            <TicketPhotoPreview uri={preview} onClose={() => setPreview(null)} />
            {issue.knowledge_guidance && (
              <AppCard style={styles.card}>
                <AppText weight="bold">Hướng dẫn từ kho kiến thức đã duyệt</AppText>
                <AppText selectable>{issue.knowledge_guidance.problem_title}</AppText>
                {!!issue.knowledge_guidance.diagnosis && <AppText selectable>Chẩn đoán: {issue.knowledge_guidance.diagnosis}</AppText>}
                <AppText selectable>Hướng xử lý: {issue.knowledge_guidance.solution}</AppText>
                {!!issue.knowledge_result && (
                  <><AppText selectable>Đã thực hiện: {issue.action_taken}</AppText>
                    <AppText selectable>Kết quả: {issue.knowledge_result}</AppText></>
                )}
              </AppCard>
            )}
            {consultation && <ConsultationChat key={consultation.consultation_id} id={consultation.consultation_id} onUpdate={setConsultation} />}
            {consultation && (
              <AppCard elevation="none" style={consultation.status === 'CLOSED' ? ticketStyles.closedCard : ticketStyles.card}>
                <TicketConclusion closed={consultation.status === 'CLOSED'} title={consultation.status === 'CLOSED' ? 'Đã kết thúc tư vấn' : consultationStatus(consultation)} />
                <AppText variant="caption">
                  Chuyên gia: {consultation.expert_name || (consultation.expert_id
                    ? `#${consultation.expert_id}`
                    : 'Chưa có chuyên gia tiếp nhận')}
                </AppText>
                {!!openingQuestion?.message && <>
                  <AppText variant="caption">Người hỏi: {openingQuestion.sender_name || `Tài khoản #${openingQuestion.sender_id}`}</AppText>
                  <AppText selectable><AppText weight="bold">Câu hỏi của trang trại: </AppText>{openingQuestion.message}</AppText>
                </>}
                {!!consultation.diagnosis && (
                  <AppText selectable><AppText weight="bold">Chẩn đoán / phản hồi: </AppText>{consultation.diagnosis}</AppText>
                )}
                {!!consultation.solution && (
                  <AppText selectable><AppText weight="bold">{consultation.knowledge_id != null ? 'Hướng xử lý từ kho kiến thức đã duyệt: ' : 'Hướng dẫn xử lý: '}</AppText>{consultation.solution}</AppText>
                )}
              </AppCard>
            )}
            {consultation && <TreatmentHistory consultation={consultation} />}
            {!loading && !error && (
              <>
                {canRequest && (
                  <AppCard style={styles.card}>
                    <AppInput
                      label="Câu hỏi cho chuyên gia"
                      value={message}
                      onChangeText={setMessage}
                      multiline
                      maxLength={5000}
                      editable={!busy}
                    />
                    <ConsultationPhotoPicker photo={requestPhoto} onChange={setRequestPhoto} disabled={busy} />
                    <AppButton
                      title="Gửi yêu cầu tư vấn"
                      loading={busy}
                      disabled={!message.trim()}
                      onPress={() =>
                        run(
                          async () => {
                            if (requestPhoto) {
                              await repository.uploadIssuePhoto(id, requestPhoto);
                              setRequestPhoto(null);
                            }
                            await repository.request(id, message.trim());
                          },
                          'Đã gửi yêu cầu đến chuyên gia.'
                        )
                      }
                    />
                  </AppCard>
                )}
                {((canTreat && consultation) || (issue.knowledge_guidance && issue.status === 'IN_PROGRESS')) && (
                  <AppCard style={styles.card}>
                    <AppText weight="bold">Ghi nhận xử lý theo hướng dẫn</AppText>
                    <AppInput
                      label="Biện pháp trang trại đã thực hiện"
                      placeholder="Mô tả việc đã làm theo hướng dẫn"
                      value={action}
                      onChangeText={setAction}
                      multiline
                      maxLength={5000}
                      editable={!busy}
                    />
                    <AppInput
                      label="Kết quả sau xử lý"
                      placeholder="Ghi thay đổi quan sát được trên khay hoặc phôi"
                      value={result}
                      onChangeText={setResult}
                      multiline
                      maxLength={5000}
                      editable={!busy}
                    />
                    <AppButton
                      title={issue.knowledge_guidance ? 'Lưu kết quả và kết thúc sự cố' : 'Gửi kết quả cho chuyên gia duyệt'}
                      loading={busy}
                      disabled={!action.trim() || !result.trim()}
                      onPress={() =>
                        run(
                          () => {
                            if (issue.knowledge_guidance) return repository.recordKnowledgeTreatment(id, action.trim(), result.trim());
                            if (consultation) return repository.recordTreatment(consultation.consultation_id, action.trim(), result.trim());
                            throw new Error('Chưa tải được yêu cầu tư vấn.');
                          },
                          issue.knowledge_guidance ? 'Đã ghi nhận kết quả và kết thúc sự cố.' : 'Đã gửi kết quả xử lý cho chuyên gia duyệt.'
                        )
                      }
                    />
                  </AppCard>
                )}
              </>
            )}
          </>
        )}
        </ScrollView>
      </ScreenContainer>
    </Modal>
  );
}
const styles = StyleSheet.create({
  content: { padding: 16, gap: 16, paddingBottom: 40 },
  detail: { padding: 16, paddingBottom: 48, gap: 16 },
  card: { padding: 16, gap: 10 },
  filters: { flexShrink: 0, paddingHorizontal: 12, paddingBottom: 8 },
  row: { flexDirection: 'row', gap: 8 },
  block: { gap: 6, borderTopWidth: 1, borderTopColor: theme.colors.border.light, paddingTop: 10 },
  guide: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 16, borderRadius: 14, backgroundColor: '#E6F2E8' },
});
