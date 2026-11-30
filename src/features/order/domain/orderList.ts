import type { CustomerOrder } from './entities/Order';

// The order API returns newest first. Keep that order within each group.
export function completedOrdersLast(
  orders: CustomerOrder[],
  cultivationFor: (orderId: number) => readonly { status: string }[] | undefined,
): CustomerOrder[] {
  const remaining: CustomerOrder[] = [];
  const completed: CustomerOrder[] = [];
  for (const order of orders) {
    const activities = cultivationFor(order.order_id);
    const allFinished = activities && activities.length > 0 &&
      activities.every(activity => activity.status === 'COMPLETED');
    if (order.order_status === 'COMPLETED' || allFinished) completed.push(order);
    else remaining.push(order);
  }
  return remaining.concat(completed);
}
