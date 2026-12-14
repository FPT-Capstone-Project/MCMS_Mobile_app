import { baseApi } from '../../../core/api/baseApi';
import { API_ENDPOINTS } from '../../../core/api/endpoints';
import type { CameraLocation } from '../domain/floorCameras';

const cameraLocationsApi = baseApi.injectEndpoints({
  endpoints: build => ({
    cameraLocations: build.query<CameraLocation[], void>({
      query: () => ({ url: API_ENDPOINTS.CAMERAS.LOCATIONS }),
      transformResponse: (response: { data: CameraLocation[] }) => response.data,
    }),
  }),
});

export const { useCameraLocationsQuery } = cameraLocationsApi;
