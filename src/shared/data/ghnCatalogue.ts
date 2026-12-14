import { baseApi } from '../../core/api/baseApi';

import { API_ENDPOINTS } from '../../core/api/endpoints';

export interface LocationOption { _id: number; name: string }

const catalogue = baseApi.injectEndpoints({
  endpoints: builder => ({
    ghnProvinces: builder.query<LocationOption[], void>({
      query: () => ({ url: API_ENDPOINTS.GHN.PROVINCES }),
      transformResponse: (result: { data: LocationOption[] }) => result.data,
      keepUnusedDataFor: 3600,
    }),
    ghnWards: builder.query<LocationOption[], number>({
      query: id => ({ url: API_ENDPOINTS.GHN.WARDS(id) }),
      transformResponse: (result: { data: LocationOption[] }) => result.data,
      keepUnusedDataFor: 3600,
    }),
  }),
});

export const { useGhnProvincesQuery, useGhnWardsQuery } = catalogue;
