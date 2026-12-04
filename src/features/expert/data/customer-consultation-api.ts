import { baseApi } from '../../../core/api/baseApi';
import { API_ENDPOINTS } from '../../../core/api/endpoints';
import type { ExpertConsultation, ExpertIssue, ExpertIssueMedia, TreatmentReview } from '../domain/entities/expert-consultation';

interface CustomerIssue {
  issue_id: number | string;
  title: string;
  session_tray_id: number | string | null;
  tray_id: number | string | null;
  spawn_inspection_id: number | string | null;
}

export interface CustomerIssueConversation {
  issue: ExpertIssue;
  media: ExpertIssueMedia[];
  reviews: TreatmentReview[];
  consultations: ExpertConsultation[];
}

type ConversationScope =
  | { type: 'spawn' }
  | { type: 'tray'; trayId: number; sessionTrayId?: number };

function isId(value: unknown): value is number | string {
  return (typeof value === 'number' || typeof value === 'string')
    && Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

function isCustomerIssue(value: unknown): value is CustomerIssue {
  if (!value || typeof value !== 'object') return false;
  const issue = value as Record<string, unknown>;
  return isId(issue.issue_id) && typeof issue.title === 'string'
    && (issue.session_tray_id === null || isId(issue.session_tray_id))
    && (issue.tray_id === null || isId(issue.tray_id))
    && (issue.spawn_inspection_id === null || isId(issue.spawn_inspection_id));
}

export const customerConsultationApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    customerConversations: builder.query<CustomerIssueConversation[], {
      sessionId: number;
      accountId: string;
      scope: ConversationScope;
    }>({
      async queryFn({ sessionId, scope }, _api, _options, query) {
        const issuesResult = await query({ url: API_ENDPOINTS.CUSTOMER.SESSION_ISSUES(sessionId) });
        if (issuesResult.error) return { error: issuesResult.error };
        const response = issuesResult.data as { data?: unknown };
        if (!Array.isArray(response?.data) || !response.data.every(isCustomerIssue)) {
          return { error: { code: 'INVALID_RESPONSE', message: 'Dữ liệu trao đổi từ máy chủ không hợp lệ.' } };
        }
        const issues = response.data.filter((issue) => scope.type === 'spawn'
          ? issue.spawn_inspection_id != null && issue.session_tray_id == null
          : issue.session_tray_id != null && (scope.sessionTrayId != null
            ? Number(issue.session_tray_id) === scope.sessionTrayId
            : Number(issue.tray_id) === scope.trayId));
        const results = await Promise.all(issues.map((issue) =>
          query({ url: API_ENDPOINTS.CUSTOMER.ISSUE_TIMELINE(issue.issue_id) })
        ));
        const conversations: CustomerIssueConversation[] = [];
        for (const result of results) {
          if (result.error) return { error: result.error };
          const timeline = (result.data as { data?: CustomerIssueConversation })?.data;
          if (!timeline?.issue || !Array.isArray(timeline.media) || !Array.isArray(timeline.reviews)
            || !Array.isArray(timeline.consultations)) {
            return { error: { code: 'INVALID_RESPONSE', message: 'Lịch sử trao đổi từ máy chủ không hợp lệ.' } };
          }
          if (timeline.consultations.length) {
            const lastIndex = timeline.consultations.length - 1;
            const completion = timeline.reviews.find((review) =>
              review.review_result === 'RESOLVED' && review.treatment_log_id == null);
            conversations.push({
              ...timeline,
              consultations: timeline.consultations.map((consultation, index) =>
                index === lastIndex && consultation.status === 'CLOSED' && completion
                  ? { ...consultation, completion_review: completion }
                  : consultation),
            });
          }
        }
        return { data: conversations };
      },
      keepUnusedDataFor: 0,
    }),
  }),
});

export const { useCustomerConversationsQuery } = customerConsultationApi;
