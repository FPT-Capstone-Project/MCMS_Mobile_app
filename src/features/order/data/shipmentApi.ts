import { baseApi } from '../../../core/api/baseApi';
import { API_ENDPOINTS } from '../../../core/api/endpoints';
import type { HarvestItem } from '../../iot/domain/entities/Iot';
import type {
  GhnInstruction,
  GhnQuote,
  Parcel,
  CreateShipment,
  Shipment,
  ShipmentStatus,
  UpdateShipmentDetails,
} from '../domain/shipment';

export const shipmentApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getAdminHarvestResults: builder.query<HarvestItem[], number | null>({
      query: orderId => ({ url: API_ENDPOINTS.HARVESTS.ADMIN_LIST, params: { orderId: orderId ?? undefined } }),
      transformResponse: (response: { data: HarvestItem[] } | HarvestItem[]) => Array.isArray(response) ? response : response.data,
      keepUnusedDataFor: 0,
    }),
    getAdminShipments: builder.query<Shipment[], void>({
      query: () => ({ url: API_ENDPOINTS.SHIPMENTS.ADMIN_LIST }),
      transformResponse: (response: { data: Shipment[] }) => response.data,
      providesTags: (result) => [
        { type: 'Shipment', id: 'LIST' },
        ...(result || []).map(({ order_id }) => ({ type: 'Shipment' as const, id: order_id })),
      ],
    }),
    getOrderShipments: builder.query<Shipment[], { orderId: number; accountId: string }>({
      query: ({ orderId }) => ({ url: API_ENDPOINTS.SHIPMENTS.ORDER(orderId) }),
      transformResponse: (response: { data: Shipment[] }) => response.data,
      providesTags: (_result, _error, { orderId }) => [{ type: 'Shipment', id: orderId }],
      keepUnusedDataFor: 0,
    }),
    updateShipmentStatus: builder.mutation<
      Shipment,
      { orderId: number; shipmentId: number; status: ShipmentStatus; deliveredAt?: string }
    >({
      query: ({ shipmentId, status, deliveredAt }) => ({
        url: API_ENDPOINTS.SHIPMENTS.STATUS(shipmentId),
        method: 'PATCH',
        data: { status, ...(deliveredAt ? { deliveredAt } : {}) },
      }),
      transformResponse: (response: { data: Shipment }) => response.data,
      invalidatesTags: (_result, _error, { orderId }) => [
        { type: 'Shipment', id: orderId },
        { type: 'Shipment', id: 'LIST' },
      ],
    }),
    updateShipmentDetails: builder.mutation<Shipment, UpdateShipmentDetails>({
      query: ({
        shipmentId,
        carrier,
        trackingCode,
        shippingFee,
        shippedAt,
        deliveredAt,
      }) => ({
        url: API_ENDPOINTS.SHIPMENTS.DETAILS(shipmentId),
        method: 'PATCH',
        data: {
          carrier,
          trackingCode,
          shippingFee,
          ...(shippedAt !== undefined ? { shippedAt } : {}),
          ...(deliveredAt !== undefined ? { deliveredAt } : {}),
        },
      }),
      transformResponse: (response: { data: Shipment }) => response.data,
      invalidatesTags: (_result, _error, { orderId }) => [
        { type: 'Shipment', id: orderId },
        { type: 'Shipment', id: 'LIST' },
      ],
    }),
    createShipment: builder.mutation<Shipment, CreateShipment>({
      query: (data) => ({ url: API_ENDPOINTS.SHIPMENTS.BASE, method: 'POST', data }),
      transformResponse: (response: { data: Shipment }) => response.data,
      invalidatesTags: (_result, _error, shipment) => [
        { type: 'Shipment', id: shipment.orderId },
        { type: 'Shipment', id: 'LIST' },
      ],
    }),
    cancelHarvestRequest: builder.mutation<void, number>({
      query: id => ({ url: `/api/harvest-requests/${id}/cancel`, method: 'PATCH' }),
      invalidatesTags: ['Order', 'IoT'],
    }),
    saveGhnParcel: builder.mutation<unknown, { shipmentId: number; parcel: Parcel }>({
      query: ({ shipmentId, parcel }) => ({ url: API_ENDPOINTS.SHIPMENTS.DETAILS(shipmentId), method: 'PATCH', data: parcel }),
      invalidatesTags: ['Shipment'],
    }),
    quoteGhn: builder.mutation<GhnQuote, { shipmentId: number; requiredNote: GhnInstruction }>({
      query: ({ shipmentId, requiredNote }) => ({ url: API_ENDPOINTS.SHIPMENTS.GHN_QUOTE(shipmentId), method: 'POST', data: { requiredNote } }),
      transformResponse: (result: { data: GhnQuote }) => result.data,
      invalidatesTags: ['Shipment'],
    }),
    approveGhn: builder.mutation<GhnQuote, { shipmentId: number; revision: number }>({
      query: ({ shipmentId, revision }) => ({ url: API_ENDPOINTS.SHIPMENTS.GHN_APPROVE(shipmentId), method: 'POST', data: { revision } }),
      transformResponse: (result: { data: GhnQuote }) => result.data,
      invalidatesTags: ['Shipment'],
    }),
    createGhn: builder.mutation<{ state: string; ghnOrderCode?: string | null }, number>({
      query: id => ({ url: API_ENDPOINTS.SHIPMENTS.GHN_CREATE(id), method: 'POST', data: {} }),
      transformResponse: (result: { data: { state: string; ghnOrderCode?: string | null } }) => result.data,
      invalidatesTags: ['Shipment'],
    }),
    syncGhnStatus: builder.mutation<unknown, { shipmentId: number; orderId: number }>({
      query: ({ shipmentId }) => ({ url: `/api/shipments/${shipmentId}/sync-ghn-status`, method: 'POST', data: {} }),
      invalidatesTags: (_result, _error, { orderId }) => [{ type: 'Shipment', id: orderId }],
    }),
    confirmDeliveryReceipt: builder.mutation<void, { orderId: number; shipmentId: number; verificationNote?: string; deliveryVerified?: boolean }>({
      query: ({ shipmentId, verificationNote, deliveryVerified }) => ({
        url: `/api/shipments/${shipmentId}/confirm-received`,
        data: { verificationNote, deliveryVerified },
        method: 'PATCH',
      }),
      invalidatesTags: (_result, _error, { orderId }) => [
        { type: 'Shipment', id: orderId },
        { type: 'Shipment', id: 'LIST' },
        'Order',
        'IoT',
        'Tray',
        'Notification',
      ],
    }),
  }),
});

export const {
  useGetAdminHarvestResultsQuery,
  useGetAdminShipmentsQuery,
  useGetOrderShipmentsQuery,
  useLazyGetOrderShipmentsQuery,
  useUpdateShipmentStatusMutation,
  useUpdateShipmentDetailsMutation,
  useCreateShipmentMutation,
  useSaveGhnParcelMutation,
  useQuoteGhnMutation,
  useApproveGhnMutation,
  useCreateGhnMutation,
  useSyncGhnStatusMutation,
  useConfirmDeliveryReceiptMutation,
  useCancelHarvestRequestMutation,
} = shipmentApi;
