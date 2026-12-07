import { baseApi } from '../../../core/api/baseApi';
import { API_ENDPOINTS } from '../../../core/api/endpoints';
import type { HarvestItem } from '../../iot/domain/entities/Iot';
import type {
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
    confirmDeliveryReceipt: builder.mutation<void, { orderId: number; shipmentId: number }>({
      query: ({ shipmentId }) => ({
        url: `/api/shipments/${shipmentId}/confirm-received`,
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
  useConfirmDeliveryReceiptMutation,
  useCancelHarvestRequestMutation,
} = shipmentApi;
