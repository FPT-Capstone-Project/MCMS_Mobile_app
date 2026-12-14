import { baseApi } from '../../../core/api/baseApi';
import { API_ENDPOINTS } from '../../../core/api/endpoints';

const traySpawnConfigApi = baseApi.injectEndpoints({
  endpoints: builder => ({
    getSpawnCountPerTray: builder.query<number, void>({
      query: () => ({ url: API_ENDPOINTS.TRAY_SPAWN_CONFIG }),
      transformResponse: (response: { data: { spawn_count_per_tray: number } }) =>
        response.data.spawn_count_per_tray,
    }),
  }),
});

export const { useGetSpawnCountPerTrayQuery } = traySpawnConfigApi;
