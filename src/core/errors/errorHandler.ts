import { AxiosError, isAxiosError } from 'axios';
import {
  AppError,
  AuthError,
  NetworkError,
  NotFoundError,
  ServerError,
  ValidationError,
} from './appError';

export interface ApiErrorPayload {
  message?: string;
  code?: string;
  errors?: Record<string, string[] | string>;
}

const commonMessages: Record<string, string> = {
  'A spawn inspection has already been recorded for this session today': 'Phiên trồng này đã có báo cáo kiểm tra phôi hôm nay.',
  'Bearer token is required': 'Vui lòng đăng nhập để tiếp tục.',
  'User is not authorized': 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.',
  'Unauthorized': 'Vui lòng đăng nhập lại để tiếp tục.',
  'Forbidden': 'Bạn không có quyền thực hiện thao tác này.',
  'Internal server error': 'Máy chủ gặp lỗi. Vui lòng thử lại sau.',
  'Bad Gateway': 'Chưa kết nối được dịch vụ. Vui lòng thử lại sau.',
  'Service Unavailable': 'Dịch vụ tạm thời chưa sẵn sàng. Vui lòng thử lại sau.',
  'Too Many Requests': 'Bạn đã gửi nhiều yêu cầu liên tiếp. Vui lòng đợi một lát rồi thử lại.',
};

export function handleApiError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }

  if (isAxiosError(error)) {
    const axiosError = error as AxiosError<ApiErrorPayload>;
    const status = axiosError.response?.status;
    const responseData = axiosError.response?.data;
    const rawMessage = typeof responseData?.message === 'string' ? responseData.message.trim() : undefined;
    const message = rawMessage
      ? (Object.prototype.hasOwnProperty.call(commonMessages, rawMessage) ? commonMessages[rawMessage] : rawMessage)
      : undefined;

    if (!axiosError.response) {
      // Network timeout / offline
      return new NetworkError('Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng.');
    }

    switch (status) {
      case 400:
      case 422:
        return new ValidationError(message, responseData?.errors);
      case 401:
      case 403:
        return new AuthError(message, status);
      case 404:
        return new NotFoundError(message);
      case 500:
      case 502:
      case 503:
      case 504:
        return new ServerError(message, status);
      default:
        return new AppError(message || 'Máy chủ chưa xử lý được yêu cầu. Vui lòng thử lại.', responseData?.code || 'API_ERROR', status, responseData?.errors);
    }
  }

  if (error instanceof Error) {
    return new AppError(error.message, 'UNKNOWN_ERROR');
  }

  return new AppError('Đã xảy ra lỗi không xác định. Vui lòng thử lại.', 'UNKNOWN_ERROR');
}
