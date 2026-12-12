import { useRealtimeRefresh } from '@/app/providers/RealtimeProvider';
import { TreatmentHistory } from './TreatmentHistory';
import { ConsultationChat } from './ConsultationChat';
import { statusLabel } from '../../cultivation/domain/sessionWorkflow';
import { ConsultationFilterSelect } from './ConsultationFilterSelect';
import { matchesIssueStatus, type IssueStatusFilter } from './issue-status-filters';
import { AppAlert as Alert, AppModal as Modal } from '../../../shared/components/feedback/AppDialog';
import { Ionicons } from '@expo/vector-icons';
import { TicketConclusion, TicketHeading, TicketPhotoPreview, TicketReport, ticketStyles } from './TicketDetails';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { theme } from '../../../core/theme';
import { useAuth } from '../../auth';
import { expertConsultationRepository } from '../data/repositories/expert-consultation-repository';
import {
  ExpertConsultation,
  ExpertIssue,
} from '../domain/entities/expert-consultation';
import {
  AppButton,
  AppCard,
  AppEmptyState,
  AppHeader,
  AppInput,
  AppText,
  ScreenContainer,
} from '../../../shared/components';

import { issueTypeLabels } from './IssueTypeSelect';

const severityLabels: Record<string, string> = {
  LOW: 'Nhẹ', MEDIUM: 'Vừa', HIGH: 'Nghiêm trọng',
};

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function formatDate(value?: string | null): string {
  if (!value) return 'Chưa có';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Chưa có' : date.toLocaleString('vi-VN');
}

function isAssignedTo(consultation: ExpertConsultation, userId?: number): boolean {
  return consultation.expert_id != null && String(consultation.expert_id) === String(userId);
}

function shouldShowResolution(
  issue?: ExpertIssue | null,
  consultation?: ExpertConsultation | null,
  userId?: number,
): boolean {
  return Boolean(
    issue?.status === 'MONITORING' &&
      consultation?.expert_id != null &&
      String(consultation.expert_id) === String(userId)
  );
}

export function ExpertConsultationsScreen() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const userId = user?.user_id ?? Number(user?.id);
  const [consultations, setConsultations] = useState<ExpertConsultation[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const pageRef = useRef(1);
  const [preview, setPreview] = useState<string | null>(null);
  const [filter, setFilter] = useState<IssueStatusFilter>('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedConsultation, setSelectedConsultation] =
    useState<ExpertConsultation | null>(null);
  const [selectedIssue, setSelectedIssue] = useState<ExpertIssue | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [solution, setSolution] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const updateConversation = useCallback((data: ExpertConsultation) => {
    setSelectedConsultation(data);
    setSelectedIssue((current) => current ? { ...current, status: data.issue_status } : current);
  }, []);

  const loadConsultations = useCallback(async (refresh = false, append = false) => {
    if (append) setLoadingMore(true);
    else if (refresh) setRefreshing(true);
    else setLoading(true);
    setErrorMessage(null);
    try {
      const requestedPage = append ? pageRef.current + 1 : 1;
      const result = await expertConsultationRepository.listConsultations(requestedPage);
      setConsultations((current) =>
        append ? [...current, ...result.consultations] : result.consultations
      );
      pageRef.current = result.page;
      setPage(result.page);
      setTotalPages(result.totalPages);
    } catch (error: unknown) {
      setErrorMessage(getErrorMessage(error, 'Không thể tải yêu cầu tư vấn.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  }, []);

  useRealtimeRefresh('consultation:queue.updated', () => loadConsultations(true));
  useFocusEffect(
    useCallback(() => {
      void loadConsultations();
    }, [loadConsultations])
  );

  const visibleConsultations = useMemo(
    () =>
      consultations
        .filter(
          (consultation) =>
            consultation.issue_status === 'RESOLVED' ||
            consultation.expert_id == null ||
            isAssignedTo(consultation, userId)
        )
        .filter((consultation) => matchesIssueStatus(consultation, filter)),
    [consultations, filter, userId]
  );

  const loadDetails = useCallback(async (consultation: ExpertConsultation) => {
    setDetailLoading(true);
    setDetailError(null);
    setSelectedConsultation(consultation);
    setSelectedIssue(null);
    setSuggestion('');
    setDiagnosis('');
    setSolution('');
    setReviewComment('');
    try {
      const [detail, issue] = await Promise.all([
        expertConsultationRepository.getConsultation(consultation.consultation_id),
        expertConsultationRepository.getIssue(consultation.issue_id),
      ]);
      setSelectedConsultation(detail);
      setSelectedIssue(issue);
      setDiagnosis(detail.diagnosis ?? '');
      setSolution(detail.solution ?? '');
    } catch (error: unknown) {
      setDetailError(getErrorMessage(error, 'Không thể tải chi tiết yêu cầu tư vấn.'));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const refreshSelectedDetails = useCallback(async () => {
    if (!selectedConsultation) return;
    await loadDetails(selectedConsultation);
  }, [loadDetails, selectedConsultation]);

  const handleAssign = async () => {
    if (!selectedConsultation) return;
    setActionLoading(true);
    setDetailError(null);
    try {
      await expertConsultationRepository.assignToSelf(
        selectedConsultation.consultation_id
      );
      await Promise.all([
        refreshSelectedDetails(),
        loadConsultations(true),
      ]);
    } catch (error: unknown) {
      setDetailError(getErrorMessage(error, 'Không thể nhận yêu cầu tư vấn.'));
    } finally {
      setActionLoading(false);
    }
  };

  const closeConsultation = async (reply: string) => {
    if (!selectedConsultation || !reply.trim() || actionLoading) return;
    setActionLoading(true);
    setDetailError(null);
    try {
      await expertConsultationRepository.close(selectedConsultation.consultation_id, reply.trim());
      await Promise.all([refreshSelectedDetails(), loadConsultations(true)]);
    } catch (error) {
      setDetailError(getErrorMessage(error, 'Chưa thể đóng tư vấn.'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleRespond = async () => {
    if (!selectedConsultation) return;
    if (!diagnosis.trim()) {
      setDetailError('Vui lòng nhập nội dung chẩn đoán trước khi gửi.');
      return;
    }
    setActionLoading(true);
    setDetailError(null);
    try {
      await expertConsultationRepository.respond(
        selectedConsultation.consultation_id,
        {
          diagnosis: diagnosis.trim(),
          solution: solution.trim() || undefined,
          needsMoreInfo: false,
        }
      );
      await Promise.all([
        refreshSelectedDetails(),
        loadConsultations(true),
      ]);
    } catch (error: unknown) {
      const message = getErrorMessage(error, 'Không thể gửi phản hồi chẩn đoán.');
      setDetailError(message.includes('solution is required')
        ? 'Chưa có hướng xử lý phù hợp trong kho kiến thức. Vui lòng nhập hướng xử lý.'
        : message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleReviewTreatment = async (
    result: 'APPROVED' | 'NEEDS_MORE_ACTION'
  ) => {
    const treatment =
      selectedConsultation?.treatments?.[
        (selectedConsultation?.treatments?.length ?? 0) - 1
      ];
    if (!treatment) return;
    setActionLoading(true);
    setDetailError(null);
    try {
      await expertConsultationRepository.reviewTreatment(
        treatment.treatment_log_id,
        result,
        reviewComment.trim() || undefined,
      );
      setReviewComment('');
      await Promise.all([
        refreshSelectedDetails(),
        loadConsultations(true),
      ]);
    } catch (error: unknown) {
      setDetailError(getErrorMessage(error, 'Không thể duyệt kết quả xử lý.'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleResolveIssue = () => {
    if (!selectedIssue) return;
    Alert.alert(
      'Xác nhận giải quyết',
      'Bạn xác nhận sự cố đã được xử lý và có thể đóng?',
      [
        { text: 'Để sau', style: 'cancel' },
        {
          text: 'Giải quyết sự cố',
          onPress: async () => {
            setActionLoading(true);
            setDetailError(null);
            try {
              await expertConsultationRepository.resolveIssue(selectedIssue.issue_id);
              await Promise.all([
                refreshSelectedDetails(),
                loadConsultations(true),
              ]);
            } catch (error: unknown) {
              setDetailError(getErrorMessage(error, 'Không thể giải quyết sự cố.'));
            } finally {
              setActionLoading(false);
            }
          },
        },
      ]
    );
  };

  const handleLogout = async () => {
    try {
      await logout();
      router.replace('/(auth)/login');
    } catch (error: unknown) {
      Alert.alert('Không thể đăng xuất', getErrorMessage(error, 'Vui lòng thử lại.'));
    }
  };

  const assignedToCurrentUser = selectedConsultation
    ? isAssignedTo(selectedConsultation, userId)
    : false;
  const readOnly = selectedIssue?.status === 'RESOLVED' ||
    selectedConsultation?.issue_status === 'RESOLVED';
  const canRespond =
    selectedIssue?.status === 'WAITING_EXPERT' && (
      (selectedConsultation?.status === 'PENDING' && selectedConsultation.expert_id == null) ||
      (selectedConsultation?.status === 'IN_PROGRESS' && assignedToCurrentUser)
    );
  const suggestionIssueId = canRespond ? selectedIssue?.issue_id : undefined;
  useEffect(() => {
    let active = true;
    if (suggestionIssueId != null) {
      expertConsultationRepository.getSuggestedSolution(suggestionIssueId).then(solution => {
        if (active) setSuggestion(solution ?? 'Chưa tìm thấy hướng xử lý phù hợp.');
      }).catch(() => {
        if (active) setSuggestion('Chưa tải được gợi ý từ kho kiến thức.');
      });
    }
    return () => { active = false; };
  }, [suggestionIssueId]);

  const canCloseDirectly = canRespond && assignedToCurrentUser && selectedIssue != null &&
    !selectedConsultation?.treatments?.length &&
    !['WAITING_REVIEW', 'MONITORING', 'RESOLVED'].includes(selectedIssue.status);
  const latestTreatment =
    selectedConsultation?.treatments?.[
      (selectedConsultation?.treatments?.length ?? 0) - 1
    ];
  const canReviewTreatment =
    !readOnly && selectedIssue?.status === 'WAITING_REVIEW' &&
    selectedConsultation?.status === 'ANSWERED' &&
    assignedToCurrentUser &&
    latestTreatment != null &&
    !latestTreatment.reviews?.length;

  return (
    <>
      <ScreenContainer
        scrollable
        edges={['left', 'right']}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadConsultations(true)}
            tintColor={theme.colors.primary[500]}
          />
        }
      >
        <AppHeader
          prominent
          title="Yêu cầu tư vấn"
          rightAction={
            <AppButton
              title="Đăng xuất"
              size="sm"
              variant="ghost"
              onPress={() => void handleLogout()}
            />
          }
        />
        <View style={styles.content}>
          <ConsultationFilterSelect value={filter} onChange={setFilter} />

          {loading ? (
            <AppText variant="bodySmall" color={theme.colors.text.secondary}>
              Đang tải yêu cầu tư vấn...
            </AppText>
          ) : errorMessage && consultations.length === 0 ? (
            <View style={styles.errorState}>
              <AppText variant="bodySmall" color={theme.colors.error.main}>
                {errorMessage}
              </AppText>
              <AppButton
                title="Thử lại"
                size="sm"
                variant="outline"
                onPress={() => void loadConsultations()}
              />
            </View>
          ) : visibleConsultations.length === 0 ? (
            <>
              <AppEmptyState
                icon={
                  <Ionicons
                    name="chatbubbles-outline"
                    size={44}
                    color={theme.colors.text.muted}
                  />
                }
                title="Chưa có yêu cầu tư vấn"
                description={
                  page < totalPages
                    ? 'Có thể còn yêu cầu khác ở trang tiếp theo.'
                    : 'Yêu cầu mới từ trang trại sẽ hiển thị tại đây.'
                }
              />
              {page < totalPages ? (
                <AppButton
                  title="Tải thêm yêu cầu"
                  variant="outline"
                  loading={loadingMore}
                  onPress={() => void loadConsultations(false, true)}
                />
              ) : null}
            </>
          ) : (
            <>
              {errorMessage ? (
                <AppText variant="caption" color={theme.colors.error.main}>
                  {errorMessage}
                </AppText>
              ) : null}
              {visibleConsultations.map(consultation => (
                <Pressable
                  key={consultation.consultation_id}
                  accessibilityRole="button"
                  accessibilityLabel={`Mở yêu cầu ${consultation.issue_title}`}
                  onPress={() => void loadDetails(consultation)}
                >
                  <AppCard elevation="none" style={ticketStyles.card}>
                    <TicketHeading id={consultation.issue_id} title={consultation.issue_title} status={consultation.issue_status} />
                    <AppText variant="bodySmall" color={theme.colors.text.secondary}>
                      Tư vấn #{consultation.consultation_id} · {consultation.order_id != null
                        ? `Đơn hàng #${consultation.order_id}` : 'Chưa xác định đơn hàng'}
                    </AppText>
                    <AppText numberOfLines={2}>{consultation.question}</AppText>
                    <View style={ticketStyles.header}>
                      <AppText variant="caption" color={theme.colors.text.secondary}>
                        {consultation.reported_by_name || 'Nhân viên nông trại'}
                      </AppText>
                      <AppText variant="caption" color={theme.colors.text.secondary}>{formatDate(consultation.created_at)}</AppText>
                    </View>
                    <View style={ticketStyles.divider} />
                    <View style={ticketStyles.header}>
                      <AppText weight="600" color={theme.colors.primary[700]}>Xem yêu cầu và phản hồi</AppText>
                      <Ionicons name="chevron-forward" size={18} color={theme.colors.primary[700]} />
                    </View>
                  </AppCard>
                </Pressable>
              ))}
              {page < totalPages ? (
                <AppButton
                  title="Tải thêm yêu cầu"
                  variant="outline"
                  loading={loadingMore}
                  onPress={() => void loadConsultations(false, true)}
                />
              ) : null}
            </>
          )}
        </View>
      </ScreenContainer>

      <Modal
        visible={Boolean(selectedConsultation)}
        animationType="slide"
        onRequestClose={() => {
          setSelectedConsultation(null);
          setSelectedIssue(null);
          setDetailError(null);
        }}
      >
        <KeyboardAvoidingView
          style={styles.modalRoot}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <AppHeader
            prominent
            title="Chi tiết tư vấn"
            subtitle={
              selectedConsultation
                ? `Yêu cầu #${selectedConsultation.issue_id} · Tư vấn #${selectedConsultation.consultation_id}`
                : undefined
            }
            showBack
            onBack={() => {
              setSelectedConsultation(null);
              setSelectedIssue(null);
              setDetailError(null);
            }}
          />
          <ScrollView
            contentContainerStyle={styles.modalContent}
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
          >
            {detailLoading ? (
              <AppText variant="bodySmall" color={theme.colors.text.secondary}>
                Đang tải chi tiết...
              </AppText>
            ) : selectedConsultation && selectedIssue ? (
              <>
                <TicketReport issue={selectedIssue} media={selectedIssue.media ?? []} onPreview={setPreview} />
                <AppCard elevation="none" style={ticketStyles.card}>
                  <AppText weight="600">{selectedIssue.mushroom_name || 'Loại nấm chưa xác định'}</AppText>
                  {selectedIssue.tray_id != null && <AppText variant="bodySmall">Mã khay #{selectedIssue.tray_id}</AppText>}
                  <AppText variant="bodySmall">
                    Loại sự cố: {issueTypeLabels[selectedIssue.issue_type?.trim().toUpperCase()] ?? (selectedIssue.issue_type || 'Chưa xác định')}{selectedIssue.severity ? ` · Mức độ: ${severityLabels[selectedIssue.severity.trim().toUpperCase()] ?? 'Chưa xác định'}` : ''}
                  </AppText>
                  {!!(selectedIssue.reported_stage || selectedIssue.growth_stage || selectedIssue.spawn_stage) && (
                    <AppText variant="bodySmall">Giai đoạn: {statusLabel(selectedIssue.reported_stage || selectedIssue.growth_stage || selectedIssue.spawn_stage)}</AppText>
                  )}
                  {selectedIssue.status === 'WAITING_EXPERT' && selectedConsultation.expert_id != null && (
                    <AppText variant="bodySmall">{selectedConsultation.diagnosis ? 'Chờ trang trại bổ sung' : 'Chuyên gia đang xem xét'}</AppText>
                  )}
                </AppCard>

                {selectedConsultation.diagnosis ? (
                  <AppCard elevation="none" style={selectedConsultation.status === 'CLOSED' ? ticketStyles.closedCard : ticketStyles.card}>
                    <TicketConclusion closed={selectedConsultation.status === 'CLOSED'} title={
                      selectedConsultation.status === 'CLOSED' ? 'Đã kết thúc tư vấn' :
                        selectedConsultation.status === 'IN_PROGRESS' ? 'Thông tin đã yêu cầu bổ sung' : 'Chẩn đoán đã gửi'
                    } />
                    <AppText variant="caption">Chuyên gia · {selectedConsultation.expert_name || `#${selectedConsultation.expert_id}`}</AppText>
                    <AppText variant="bodySmall" selectable>
                      {selectedConsultation.diagnosis}
                    </AppText>
                    {selectedConsultation.solution ? (
                      <>
                        <AppText variant="label" weight="bold">
                          Hướng xử lý
                        </AppText>
                        <AppText variant="bodySmall" selectable>
                          {selectedConsultation.solution}
                        </AppText>
                      </>
                    ) : null}
                  </AppCard>
                ) : null}

                <TreatmentHistory consultation={selectedConsultation} />

                {readOnly && (
                  <AppText variant="caption" color={theme.colors.text.secondary}>
                    Yêu cầu đã hoàn tất · Chỉ xem
                  </AppText>
                )}

                {!readOnly && selectedConsultation.status === 'PENDING' &&
                selectedConsultation.expert_id == null ? (
                  <AppButton
                    title="Nhận tư vấn này"
                    fullWidth
                    loading={actionLoading}
                    onPress={() => void handleAssign()}
                  />
                ) : null}

                <ConsultationChat key={selectedConsultation.consultation_id}
                  id={selectedConsultation.consultation_id} expert onUpdate={updateConversation}
                  readOnly={readOnly} actionBusy={actionLoading} onReplyAndClose={canCloseDirectly ? closeConsultation : undefined} />

                {canRespond ? (
                  <AppCard elevation="none" style={ticketStyles.card}>
                    <AppText variant="label" weight="bold">
                      Gửi phản hồi chuyên môn
                    </AppText>
                    <AppInput
                      label="Chẩn đoán"
                      placeholder="Mô tả nguyên nhân hoặc nhận định chuyên môn"
                      value={diagnosis}
                      onChangeText={setDiagnosis}
                      multiline
                      inputStyle={styles.multilineInput}
                    />
                    {!!suggestion && <View>
                      <AppText variant="label" weight="bold">Gợi ý từ kho kiến thức đã duyệt</AppText>
                      <AppText variant="bodySmall" selectable>{suggestion}</AppText>
                    </View>}
                    <AppInput
                      label="Hướng xử lý"
                      placeholder="Đề xuất biện pháp xử lý cho trang trại"
                      value={solution}
                      onChangeText={setSolution}
                      multiline
                      inputStyle={styles.multilineInput}
                      helperText="Hệ thống ưu tiên hướng xử lý phù hợp trong kho kiến thức đã duyệt. Nếu chưa có kết quả, hãy nhập hướng xử lý."
                    />
                    <AppButton
                      title="Gửi hướng xử lý và đóng sự cố"
                      fullWidth
                      loading={actionLoading}
                      onPress={() => void handleRespond()}
                    />
                    {canCloseDirectly &&
                      <AppButton title="Gửi kết luận và kết thúc yêu cầu" variant="outline" disabled={!diagnosis.trim() || actionLoading} onPress={() => void closeConsultation(diagnosis)} />}
                  </AppCard>
                ) : null}

                {canReviewTreatment ? (
                  <AppCard elevation="none" style={ticketStyles.card}>
                    <AppText variant="label" weight="bold">
                      Duyệt kết quả xử lý
                    </AppText>
                    <AppText variant="caption" color={theme.colors.text.secondary}>
                      Kiểm tra mô tả và hình ảnh của bản cập nhật mới nhất trước khi quyết định.
                    </AppText>
                    <AppInput
                      label="Nhận xét"
                      placeholder="Nhập nhận xét hoặc yêu cầu xử lý tiếp theo"
                      value={reviewComment}
                      onChangeText={setReviewComment}
                      multiline
                      inputStyle={styles.multilineInput}
                    />
                    <AppButton
                      title="Duyệt và chuyển sang theo dõi"
                      fullWidth
                      loading={actionLoading}
                      onPress={() => void handleReviewTreatment('APPROVED')}
                    />
                    <AppButton
                      title="Yêu cầu xử lý bổ sung"
                      variant="outline"
                      fullWidth
                      disabled={actionLoading}
                      onPress={() => void handleReviewTreatment('NEEDS_MORE_ACTION')}
                    />
                  </AppCard>
                ) : null}

                {!readOnly && shouldShowResolution(selectedIssue, selectedConsultation, userId) ? (
                  <AppButton
                    title="Đã ổn — Hoàn tất yêu cầu"
                    fullWidth
                    loading={actionLoading}
                    onPress={handleResolveIssue}
                  />
                ) : null}

                {detailError ? (
                  <AppText variant="caption" color={theme.colors.error.main} selectable>
                    {detailError}
                  </AppText>
                ) : null}
              </>
            ) : detailError ? (
              <AppEmptyState
                icon={
                  <Ionicons
                    name="alert-circle-outline"
                    size={40}
                    color={theme.colors.error.main}
                  />
                }
                title="Không thể tải yêu cầu"
                description={detailError}
                actionTitle="Thử lại"
                onAction={() => {
                  if (selectedConsultation) void loadDetails(selectedConsultation);
                }}
              />
            ) : null}
          </ScrollView>
          <TicketPhotoPreview uri={preview} onClose={() => setPreview(null)} />
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing['2xl'],
    gap: theme.spacing.md,
  },
  errorState: {
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  modalRoot: {
    flex: 1,
    backgroundColor: theme.colors.background.default,
  },
  modalContent: {
    padding: theme.spacing.lg,
    paddingBottom: theme.spacing['2xl'],
    gap: theme.spacing.md,
  },
  multilineInput: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
});
