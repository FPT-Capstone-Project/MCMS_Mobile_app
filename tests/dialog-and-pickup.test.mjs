import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';

function loadTypeScript(relativePath) {
  const filename = fileURLToPath(new URL(relativePath, import.meta.url));
  const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const loaded = new Module(filename);
  loaded._compile(compiled.outputText, filename);
  return loaded.exports;
}

const schedule = loadTypeScript('../src/features/order/domain/harvestSchedule.ts');
const shipmentDomain = loadTypeScript('../src/features/order/domain/shipment.ts');

test('a returned shipment cannot complete handover even when its old delivered timestamp remains', () => {
  const returned = { shipment_id: 12, status: 'RETURNED', delivered_at: '2026-11-17T09:00:00Z' };
  assert.equal(shipmentDomain.deliveryHandoverAllowed([returned]), false);
  assert.equal(shipmentDomain.shipmentLabel(returned.status), 'Đã hoàn hàng');
});

test('cancelled or returned harvest shipments show guidance for customers and operators', () => {
  for (const status of ['CANCELLED', 'RETURNED']) {
    assert.match(shipmentDomain.harvestShipmentIssueMessage(status, false, '0123456789'), /0123456789/);
    assert.match(shipmentDomain.harvestShipmentIssueMessage(status, true, '0123456789'), /chưa thể tạo giao lại/);
  }
  assert.equal(shipmentDomain.harvestShipmentIssueMessage('PENDING', false, '0123456789'), null);
});

test('delivery handover uses the latest attempt, regardless of response ordering or previous delivery', () => {
  const delivered = { shipment_id: 3, status: 'DELIVERED' };
  const retry = { shipment_id: 8, status: 'SHIPPED' };
  assert.equal(shipmentDomain.deliveryHandoverAllowed([delivered, retry]), false);
  assert.equal(shipmentDomain.deliveryHandoverAllowed([retry, delivered]), false);
  assert.equal(shipmentDomain.deliveryHandoverAllowed([delivered, { ...retry, status: 'DELIVERED' }]), true);
});

test('missing, cancelled, pending and unknown delivery statuses do not imply customer receipt', () => {
  assert.equal(shipmentDomain.deliveryHandoverAllowed([]), false);
  for (const status of ['PENDING', 'SHIPPED', 'CANCELLED', 'RETURNED', 'NEW_BACKEND_STATUS']) {
    assert.equal(shipmentDomain.deliveryHandoverAllowed([{ shipment_id: 1, status }]), false);
  }
  assert.match(shipmentDomain.shipmentLabel('NEW_BACKEND_STATUS'), /NEW_BACKEND_STATUS/);
});

test('customers can confirm receipt only for eligible sessions with a shipment', () => {
  const session = {
    status: 'COMPLETED',
    harvest_method: 'DELIVERY',
    harvest_request_id: 12,
    harvest_request_status: 'PENDING',
  };
  assert.equal(shipmentDomain.canCustomerConfirmDeliveryReceipt(session, []), false);
  assert.equal(shipmentDomain.canCustomerConfirmDeliveryReceipt(session, [
    { shipment_id: 2, harvest_request_id: 12, status: 'PENDING' },
    { shipment_id: 3, harvest_request_id: 13, status: 'DELIVERED' },
  ]), false);
  assert.equal(shipmentDomain.canCustomerConfirmDeliveryReceipt(session, [
    { shipment_id: 2, harvest_request_id: 12, status: 'SHIPPED' },
  ]), true);
  assert.equal(shipmentDomain.canCustomerConfirmDeliveryReceipt(session, [
    { shipment_id: 3, harvest_request_id: 13, status: 'PENDING' },
  ]), false);
  assert.equal(shipmentDomain.canCustomerConfirmDeliveryReceipt(session, [
    { shipment_id: 2, harvest_request_id: 12, status: 'DELIVERED' },
  ]), false);
  assert.equal(shipmentDomain.canCustomerConfirmDeliveryReceipt(session, [
    { shipment_id: 2, status: 'RETURNED' },
  ]), false);
  assert.equal(shipmentDomain.canCustomerConfirmDeliveryReceipt(
    { ...session, harvest_request_status: 'COMPLETED' },
    [{ shipment_id: 2, status: 'SHIPPED' }],
  ), false);
});

test('registered text addresses remain usable and GHN delivery sends validated IDs', () => {
  const address = loadTypeScript('../src/shared/utils/address.ts');
  const legacy = address.parseAddress('12, Đường A, Phường B, Tỉnh C');
  assert.equal(address.isAddressComplete(legacy), true);
  assert.equal(address.deliveryAddressInput(legacy), undefined);
  const details = { addressLine: '12, Đường A', wardName: 'Phường B', provinceName: 'Tỉnh C', provinceId: 10, wardId: 12 };
  assert.deepEqual(address.deliveryAddressInput(address.addressPartsFrom(details)), {
    provinceId: 10, wardId: 12, addressLine: '12, Đường A',
  });
});

test('linked GHN shipments require delivery evidence before confirming receipt', () => {
  const linked = { status: 'IN_TRANSIT', ghn_order_code: 'TEST' };
  assert.equal(shipmentDomain.ghnStatusLabel('delivered', linked), 'Chờ xác minh giao thành công từ GHN');
  assert.equal(shipmentDomain.ghnStatusLabel('delivered', { ...linked, ghn_delivery_reported_at: '2026-12-15T01:00:00Z' }), 'GHN đã giao hàng');
  const unverified = { ...linked, ghn_delivery_reported_at: '2026-12-15T01:00:00Z',
    adminConfirmation: { eligible: false, reason: 'GHN_DELIVERY_UNVERIFIED' } };
  assert.equal(shipmentDomain.ghnStatusLabel('delivered', unverified), shipmentDomain.ghnStatusLabel('delivered', linked));
  assert.equal(shipmentDomain.receiptAvailable(unverified), false);
  assert.equal(shipmentDomain.receiptAvailable({ ...linked, status: 'SHIPPED' }), false);
  assert.equal(shipmentDomain.receiptAvailable({ ...linked, adminConfirmation: { eligible: true } }), true);
});

const now = new Date('2026-11-18T08:16:00+07:00');

test('pickup uses quarter-hour slots and keeps the closing-time slot', () => {
  const slots = schedule.getCustomerPickupTimeOptions('2026-11-19', now);
  assert.equal(slots.length, 41);
  assert.equal(slots[0], '07:00');
  assert.equal(slots.at(-1), '17:00');
  assert.ok(slots.every((slot) => /:(00|15|30|45)$/.test(slot)));
  assert.ok(!slots.includes('17:15'));
});

test('today omits elapsed minutes, including a slot at the exact current time', () => {
  assert.equal(schedule.getCustomerPickupTimeOptions('2026-11-18', now)[0], '08:30');
  assert.equal(schedule.getCustomerPickupTimeOptions('2026-11-18', new Date('2026-11-18T08:30:00+07:00'))[0], '08:45');
});

test('past dates and after-closing dates have no selectable hours', () => {
  assert.deepEqual(schedule.getCustomerPickupTimeOptions('2026-11-17', now), []);
  assert.deepEqual(schedule.getCustomerPickupTimeOptions('2026-11-18', new Date('2026-11-18T17:00:00+07:00')), []);
  assert.deepEqual(schedule.getCustomerPickupMinuteOptions('2026-11-18', '18', now), []);
});

test('Vietnam date boundaries do not use the device timezone', () => {
  const midnight = new Date('2026-11-18T17:05:00Z');
  assert.equal(schedule.getVietnamDateKey(midnight), '2026-11-19');
  assert.deepEqual(schedule.getCustomerPickupTimeOptions('2026-11-18', midnight), []);
  assert.equal(schedule.toVietnamDateTime('2026-11-19', '08:15'), '2026-11-19T01:15:00.000Z');
});

test('pickup deadline remains anchored to harvest readiness', () => {
  assert.deepEqual(schedule.getCustomerPickupDateKeys('2026-11-18T07:00:00+07:00', now), ['2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21']);
  assert.deepEqual(schedule.getCustomerPickupDateKeys('2026-11-14T07:00:00+07:00', now), []);
});

test('saved non-quarter-hour schedules cannot be submitted as new slots', () => {
  assert.ok(!schedule.getCustomerPickupTimeOptions('2026-11-19', now).includes('08:17'));
});

function alerts() {
  return loadTypeScript('../src/shared/components/feedback/appAlertStore.ts');
}

test('confirmation callbacks execute once and can enqueue a follow-up message', () => {
  const { AppAlert, appAlertStore } = alerts();
  let actions = 0;
  AppAlert.alert('Confirm', 'Question', [{ text: 'Confirm', onPress: () => { actions++; AppAlert.alert('Saved'); } }]);
  const id = appAlertStore.getSnapshot().requests[0].id;
  appAlertStore.press(id, 0);
  appAlertStore.press(id, 0);
  assert.equal(actions, 1);
  assert.equal(appAlertStore.getSnapshot().requests[0].title, 'Saved');
});

test('dismissal cannot bypass non-cancelable confirmation or invoke destructive action', () => {
  const { AppAlert, appAlertStore } = alerts();
  let deleted = false;
  AppAlert.alert('Delete', '', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { deleted = true; } }]);
  const id = appAlertStore.getSnapshot().requests[0].id;
  appAlertStore.dismiss(id);
  assert.equal(appAlertStore.getSnapshot().requests.length, 1);
  appAlertStore.press(id, 0);
  assert.equal(deleted, false);
  assert.equal(appAlertStore.getSnapshot().requests.length, 0);
});

test('cancelable backdrop invokes onDismiss once and queued messages remain', () => {
  const { AppAlert, appAlertStore } = alerts();
  let dismissed = 0;
  AppAlert.alert('First', '', undefined, { cancelable: true, onDismiss: () => { dismissed++; } });
  AppAlert.alert('Second');
  const id = appAlertStore.getSnapshot().requests[0].id;
  appAlertStore.dismiss(id);
  appAlertStore.dismiss(id);
  assert.equal(dismissed, 1);
  assert.equal(appAlertStore.getSnapshot().requests[0].title, 'Second');
});

test('nested sheets remain above parents even with child-first React effects', () => {
  const { appAlertStore } = alerts();
  const removeChild = appAlertStore.registerHost('child', 1);
  const removeParent = appAlertStore.registerHost('parent', 0);
  assert.equal(appAlertStore.getSnapshot().hosts.at(-1).id, 'child');
  removeChild();
  assert.equal(appAlertStore.getSnapshot().hosts.at(-1).id, 'parent');
  removeParent();
  assert.equal(appAlertStore.getSnapshot().hosts.length, 0);
});

const { completeDeliveryReceiving } = loadTypeScript('../src/features/order/domain/completeDelivery.ts');

test('shipment transitions move forward and terminal attempts cannot be reopened', () => {
  assert.deepEqual(shipmentDomain.nextShipmentStatuses('PENDING'), ['SHIPPED', 'CANCELLED']);
  assert.deepEqual(shipmentDomain.nextShipmentStatuses('SHIPPED'), ['RETURNED']);
  assert.deepEqual(shipmentDomain.nextShipmentStatuses('DELIVERED'), ['RETURNED']);
  for (const status of ['CANCELLED', 'RETURNED', 'UNKNOWN', 'toString']) {
    assert.deepEqual(shipmentDomain.nextShipmentStatuses(status), []);
  }
});

test('delivery completes eligible sessions only and retries skip already completed requests', async () => {
  const base = { order_id: 8, harvest_method: 'DELIVERY', status: 'COMPLETED', cultivation_status: 'HARVESTING', harvest_request_status: 'CONFIRMED' };
  const rows = [
    { ...base, harvest_request_id: 1 },
    { ...base, harvest_request_id: 2 },
    { ...base, harvest_request_id: 3, harvest_method: 'PICKUP' },
    { ...base, harvest_request_id: 4, status: 'IN_PROGRESS' },
    { ...base, harvest_request_id: 5, order_id: 9 },
    { ...base, harvest_request_id: 6, harvest_request_status: 'COMPLETED' },
    { ...base, harvest_request_id: 7, harvest_request_status: 'CANCELLED' },
  ];
  const calls = [];
  let fail = true;
  const repository = {
    getAdminHarvests: async ({ orderId }) => { assert.equal(orderId, 8); return rows; },
    completeHarvestReceiving: async (id) => {
      calls.push(id);
      if (id === 2 && fail) throw new Error('network');
      rows.find(row => row.harvest_request_id === id).harvest_request_status = 'COMPLETED';
    },
  };
  await assert.rejects(completeDeliveryReceiving(8, repository), /network/);
  fail = false;
  assert.equal(await completeDeliveryReceiving(8, repository), 1);
  assert.deepEqual(calls, [1, 2, 2]);
  assert.equal(await completeDeliveryReceiving(8, repository), 0);
});

test('harvest delivery fee shows an approved estimate, then the actual GHN fee including zero', () => {
  const shipment = { harvest_request_id: 5, shipping_fee: '0', status: 'PENDING' };
  assert.equal(shipmentDomain.shipmentFee(shipment).amount, null);
  const approved = { ...shipment, approved_estimated_fee: '23000' };
  assert.deepEqual(shipmentDomain.shipmentFee(approved), { label: 'Phí giao hàng dự kiến', amount: 23000 });
  assert.equal(shipmentDomain.shipmentFee({ ...approved, ghn_order_code: 'GHN1' }).amount, 23000);
  assert.deepEqual(shipmentDomain.shipmentFee({ ...approved, ghn_actual_fee: '0' }), { label: 'Phí giao hàng GHN', amount: 0 });
});
