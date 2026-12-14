import { baseApi } from '../../../core/api/baseApi';
import { API_ENDPOINTS } from '../../../core/api/endpoints';
import { isMobileNotification, type CustomerNotification } from '../domain/entities/Notification';

export const notificationApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // Account ID scopes the cache; authentication determines the API recipient.
    getUnreadNotificationCount: builder.query<number, string>({
      async queryFn(_account, api, _options, fetchPage) {
        const visibleIds = new Set<number>();
        let page = 1;
        let totalPages: number;
        do {
          const response = await fetchPage({
            url: API_ENDPOINTS.NOTIFICATIONS.BASE, params: { page, pageSize: 100, isRead: false },
          });
          if (response.error) return { error: response.error };
          const list = response.data as { data: CustomerNotification[]; pagination: { totalPages: number } };
          for (const item of list.data) {
            if (!item.is_read && isMobileNotification(item)) visibleIds.add(item.notification_id);
          }
          totalPages = list.pagination.totalPages;
          page += 1;
        } while (page <= totalPages && !api.signal.aborted);
        return { data: visibleIds.size };
      },
      providesTags: ['Notification'],
      keepUnusedDataFor: 0,
    }),
    readNotification: builder.mutation<CustomerNotification, number>({
      query: (id) => ({ url: API_ENDPOINTS.NOTIFICATIONS.READ(id), method: 'PATCH' }),
      transformResponse: (response: { data: CustomerNotification }) => response.data,
      invalidatesTags: ['Notification'],
    }),
    readAllNotifications: builder.mutation<unknown, void>({
      query: () => ({ url: API_ENDPOINTS.NOTIFICATIONS.READ_ALL, method: 'PATCH' }),
      invalidatesTags: ['Notification'],
    }),
  }),
});

export const { useGetUnreadNotificationCountQuery, useReadNotificationMutation, useReadAllNotificationsMutation } = notificationApi;
