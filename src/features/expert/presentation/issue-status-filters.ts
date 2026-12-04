import type { CultivationIssueStatus, ExpertConsultation } from '../domain/entities/expert-consultation';

export type IssueStatusFilter = 'ALL' | CultivationIssueStatus;

export const issueStatusFilters: readonly (readonly [IssueStatusFilter, string])[] = [
  ['ALL', 'Tất cả'],
  ['OPEN', 'Chưa gửi'],
  ['WAITING_EXPERT', 'Chờ tư vấn'],
  ['IN_PROGRESS', 'Đang xử lý'],
  ['WAITING_REVIEW', 'Chờ chuyên gia duyệt'],
  ['MONITORING', 'Đang theo dõi'],
  ['RESOLVED', 'Hoàn tất'],
];

export function issueStatusLabel(status: string): string {
  return issueStatusFilters.find(([value]) => value === status)?.[1] ?? 'Chưa xác định';
}

export function matchesIssueStatus(
  consultation: ExpertConsultation,
  filter: IssueStatusFilter,
): boolean {
  return filter === 'ALL' || consultation.issue_status === filter;
}
