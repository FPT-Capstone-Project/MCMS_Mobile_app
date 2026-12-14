import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Module from 'node:module';
import test from 'node:test';
import ts from 'typescript';

function load(path, dependencies = {}) {
  const url = new URL(path, import.meta.url);
  const module = new Module(path);
  module.require = name => {
    assert.ok(Object.hasOwn(dependencies, name), name);
    return dependencies[name];
  };
  const source = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(source.outputText, path);
  return module.exports;
}

const endpoints = load('../src/core/api/endpoints.ts');
const identity = definition => definition;
test('shipping errors explain the blocked step in Vietnamese for API and carrier responses', () => {
  const { shipmentError } = load('../src/features/order/domain/shipment.ts');
  assert.match(shipmentError(new Error('A current GHN quote and Farm approval are required')), /duyệt lại/);
  assert.match(shipmentError({ message: 'GHN từ chối: invalid phone' }), /số điện thoại/);
  assert.equal(shipmentError({ message: 'GHN từ chối: Tuyến giao tạm ngừng' }), 'GHN từ chối: Tuyến giao tạm ngừng');
  assert.match(shipmentError({ message: 'GHN delivery must be reported before confirming receipt' }), /GHN chưa xác nhận/);
  assert.equal(shipmentError({ message: 'Unexpected gateway response' }, 'Chưa thể lưu kiện.'), 'Chưa thể lưu kiện.');
});

test('address selector requests provinces and the wards of the selected province', () => {
  let queries;
  load('../src/shared/data/ghnCatalogue.ts', {
    '../../core/api/endpoints': endpoints,
    '../../core/api/baseApi': { baseApi: {
      injectEndpoints: ({ endpoints: build }) => (queries = build({ query: identity })),
    } },
  });
  assert.deepEqual(queries.ghnProvinces.query(), { url: '/api/ghn/master-data/provinces' });
  assert.deepEqual(queries.ghnWards.query(42), { url: '/api/ghn/master-data/provinces/42/wards' });
});

const { shipmentApi } = load('../src/features/order/data/shipmentApi.ts', {
  '../../../core/api/endpoints': endpoints,
  '../../../core/api/baseApi': { baseApi: {
    injectEndpoints: ({ endpoints: build }) => build({ mutation: identity, query: identity }),
  } },
});

test('GHN parcel, quote, approval and creation use the shipment ID and the returned quote revision', () => {
  const shipmentId = 42;
  const parcel = { weight: 2400, length: 30, width: 20, height: 15 };
  const base = '/api/shipments/42';
  assert.deepEqual(shipmentApi.saveGhnParcel.query({ shipmentId, parcel }), {
    url: base + '/details', method: 'PATCH', data: parcel,
  });
  const requiredNote = 'KHONGCHOXEMHANG';
  assert.deepEqual(shipmentApi.quoteGhn.query({ shipmentId, requiredNote }), {
    url: base + '/ghn/quote', method: 'POST', data: { requiredNote },
  });
  const quote = shipmentApi.quoteGhn.transformResponse({ data: { shipmentId, revision: 7, estimatedShippingFee: 28000,
    approvalStatus: 'PENDING', expiresAt: '2026-12-15T03:00:00.000Z' } });
  assert.equal(quote.estimatedShippingFee, 28000);
  assert.deepEqual(shipmentApi.approveGhn.query(quote), {
    url: base + '/ghn/approve', method: 'POST', data: { revision: 7 },
  });
  const pending = shipmentApi.createGhn.transformResponse({ data: { shipmentId, state: 'CREATE_UNKNOWN', ghnOrderCode: null } });
  assert.equal(pending.ghnOrderCode, null);
  assert.deepEqual(shipmentApi.createGhn.query(pending.shipmentId), { url: base + '/ghn/create', method: 'POST', data: {} });
  const linked = shipmentApi.createGhn.transformResponse({ data: { shipmentId, state: 'CREATED', ghnOrderCode: 'TEST42' } });
  assert.equal(linked.ghnOrderCode, 'TEST42');
});
