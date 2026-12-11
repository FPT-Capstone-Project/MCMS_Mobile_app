import React from 'react';
import { useAuth } from '../../../auth';
import { useGetOrderShipmentsQuery } from '../../data/shipmentApi';
import { latestShipment } from '../../domain/shipment';
import { ShipmentTrackingButton } from './ShipmentTracking';

export function OrderDeliveryActions({
  orderId,
  deliverySelected,
}: {
  orderId: number;
  deliverySelected: boolean;
}) {
  const { user } = useAuth();
  const { currentData: shipments } = useGetOrderShipmentsQuery(
    { orderId, accountId: user?.id || '' },
    {
      skip: !deliverySelected || !user,
      refetchOnMountOrArgChange: true,
    },
  );
  const latest = latestShipment(shipments || []);

  return deliverySelected && latest?.status !== 'DELIVERED'
    ? <ShipmentTrackingButton orderId={orderId} />
    : null;
}
