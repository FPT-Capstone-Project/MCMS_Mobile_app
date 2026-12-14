import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Module from 'node:module';
import test from 'node:test';
import ts from 'typescript';

test('rack occupancy follows tray status even with missing or stale assignments', async () => {
  const statuses = ['OCCUPIED', 'MAINTENANCE', 'AVAILABLE', 'INACTIVE', 'OCCUPIED'];
  const trays = statuses.map((status, i) => ({ tray_id: i + 1, floor_id: 1, status }));
  const assigned = trays.slice(1).map(tray => ({ ...tray, assignment_status: 'ACTIVE' }));
  const session = { session_id: 8, status: 'CULTIVATING', assigned_trays: assigned, trays: assigned };
  const dependencies = {
    trayMockData: { MOCK_TRAYS: [] },
    IotRepository: { iotRepository: {
      getFloors: async () => [
        { floor_id: 1, room_id: 10, floor_number: 1, status: 'ACTIVE' },
        { floor_id: 2, room_id: 10, floor_number: 2, status: 'ACTIVE' },
        { floor_id: 3, room_id: 20, floor_number: 1, status: 'ACTIVE' },
      ],
      getAdminCultivationSessions: async () => [session],
    } },
    CultivationRepository: { cultivationRepository: {
      getTrays: async () => trays,
      getRooms: async () => [{ room_id: 10, room_name: 'Phòng A', room_code: 'A' },
        { room_id: 20, room_name: 'Phòng B', room_code: 'B' }],
    } },
    OrderRepository: { orderRepository: {
      getCustomerOrders: async () => [{ order_id: 2, payment_status: 'PAID' }],
      getCustomerCultivationStatus: async () => ({ orderId: 2, sessions: [session] }),
    } },
    mushroomImages: { getMushroomImages: async () => [], findMushroomImage: () => undefined },
  };
  const url = new URL('../src/features/tray/data/repositories/TrayRepository.ts', import.meta.url);
  const loaded = new Module('rack-status-test');
  loaded.require = name => dependencies[name.split('/').pop()] ?? {};
  loaded._compile(ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, 'TrayRepository.js');

  const racks = await loaded.exports.trayRepository.getCustomerFloorRacks();
  assert.deepEqual(racks.map(r => [r.roomId, r.roomLabel, r.floorNumber]), [
    [10, 'Phòng A · A', 1], [10, 'Phòng A · A', 2], [20, 'Phòng B · B', 1],
  ]);
  const [rack] = racks;
  assert.deepEqual(rack.trays.map(tray => tray.usage),
    ['OTHER_CULTIVATION', 'MAINTENANCE', 'AVAILABLE', 'INACTIVE', 'MY_CULTIVATION']);
  assert.deepEqual(rack.trays.map(tray => tray.sessionId), [undefined, undefined, undefined, undefined, 8]);
});
