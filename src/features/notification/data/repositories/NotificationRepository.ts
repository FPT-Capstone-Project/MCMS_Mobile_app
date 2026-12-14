import { axiosClient } from '../../../../core/api/axiosClient';
import { API_ENDPOINTS } from '../../../../core/api/endpoints';
import { AppError } from '../../../../core/errors/appError';
import { handleApiError } from '../../../../core/errors/errorHandler';
import {
  ConfirmRepairResponse,
  CustomerNotification,
  NotificationListResponse,
  isMobileNotification,
} from '../../domain/entities/Notification';

interface NotificationListDto {
  data: CustomerNotification[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export class NotificationRepository {
  async getNotifications(options: {
    page?: number;
    pageSize?: number;
    isRead?: boolean;
  } = {}): Promise<NotificationListResponse> {
    try {
      let page = options.page ?? 1;
      let result: NotificationListDto;
      let visible: CustomerNotification[];
      do {
        const response = await axiosClient.get<NotificationListDto>(API_ENDPOINTS.NOTIFICATIONS.BASE, {
          params: { page, pageSize: options.pageSize ?? 20, isRead: options.isRead },
        });
        result = response.data;
        if (!Array.isArray(result?.data) || !result.pagination || result.pagination.page !== page) {
          throw new AppError('Dữ liệu thông báo từ máy chủ không hợp lệ.', 'API_ERROR', 500);
        }
        visible = result.data.filter(isMobileNotification);
        page += 1;
      } while (visible.length === 0 && page <= result.pagination.totalPages);

      const normalizedNotifications = visible.map((item) => ({
        ...item,
        device_incident: item.device_incident
          ? {
              ...item.device_incident,
              can_confirm_repair: Boolean(item.device_incident.can_confirm_repair),
            }
          : null,
      }));

      return {
        notifications: normalizedNotifications,
        page: result.pagination.page,
        pageSize: result.pagination.pageSize,
        total: result.pagination.total,
        totalPages: result.pagination.totalPages,
      };
    } catch (error) {
      throw error instanceof AppError ? error : handleApiError(error);
    }
  }

  async markAsRead(notificationId: number): Promise<CustomerNotification> {
    try {
      const response = await axiosClient.patch<{ data: CustomerNotification }>(
        API_ENDPOINTS.NOTIFICATIONS.READ(notificationId)
      );
      if (!response.data?.data) {
        throw new AppError('Không cập nhật được trạng thái thông báo.', 'API_ERROR', 500);
      }
      return response.data.data;
    } catch (error) {
      throw error instanceof AppError ? error : handleApiError(error);
    }
  }

  async markAllAsRead(): Promise<number> {
    try {
      const response = await axiosClient.patch<{ data: { updated: number } }>(
        API_ENDPOINTS.NOTIFICATIONS.READ_ALL
      );
      if (typeof response.data?.data?.updated !== 'number') {
        throw new AppError('Phản hồi đánh dấu thông báo đã đọc không hợp lệ.', 'API_ERROR', 500);
      }
      return response.data.data.updated;
    } catch (error) {
      throw error instanceof AppError ? error : handleApiError(error);
    }
  }

  /**
   * Confirm repair for IoT device incident
   * Endpoint: PATCH /api/notifications/:notificationId/confirm-repair
   * Payload: { repairNote?: string } (or {} if no note provided)
   */
  async confirmRepair(
    notificationId: number,
    repairNote?: string
  ): Promise<ConfirmRepairResponse> {
    try {
      const payload: Record<string, string> = {};
      if (repairNote && repairNote.trim()) {
        payload.repairNote = repairNote.trim();
      }

      const response = await axiosClient.patch<ConfirmRepairResponse>(
        API_ENDPOINTS.NOTIFICATIONS.CONFIRM_REPAIR(notificationId),
        payload
      );
      return response.data;
    } catch (error) {
      throw error instanceof AppError ? error : handleApiError(error);
    }
  }
}

export const notificationRepository = new NotificationRepository();
