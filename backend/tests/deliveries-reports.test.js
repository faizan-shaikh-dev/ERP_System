import assert from 'node:assert/strict';
import test from 'node:test';
import { setupAppTestEnv } from './helpers/test-env.js';

test('deliveries snapshot immutability and report reconciliation', async () => {
  const env = await setupAppTestEnv({ prefix: 'erp_rep_test' });
  try {
    const { app, loginAsAdmin } = env;
    const { authHeaders, readHeaders } = await loginAsAdmin();

    const d1 = (await app.inject({ method: 'POST', url: '/api/distributors', headers: authHeaders, payload: { name: 'Route North', vanNumber: 'MH-12-VAN-1' } })).json().distributor;
    const d2 = (await app.inject({ method: 'POST', url: '/api/distributors', headers: authHeaders, payload: { name: 'Route South' } })).json().distributor;

    const c1 = (await app.inject({ method: 'POST', url: '/api/customers', headers: authHeaders, payload: { distributorId: d1.id, accountNumber: 'A001', name: 'अमित पाटील', address: 'MG Road', contactPhone: '0999900001' } })).json().customer;
    const c2 = (await app.inject({ method: 'POST', url: '/api/customers', headers: authHeaders, payload: { distributorId: d1.id, accountNumber: 'A002', name: 'Sunita More' } })).json().customer;
    const c3 = (await app.inject({ method: 'POST', url: '/api/customers', headers: authHeaders, payload: { distributorId: d2.id, accountNumber: 'B001', name: 'Other Route' } })).json().customer;
    const p1 = (await app.inject({ method: 'POST', url: '/api/products', headers: authHeaders, payload: { sku: 'JAR20', name: '20L Jar', unitName: 'jar', defaultPricePaise: 5000 } })).json().product;

    // Transactions: c1 owes 6000 (10000 - 4000 + 5000 - 5000); c2 has advance 3000 (-3000)
    const inv1 = (await app.inject({ method: 'POST', url: '/api/invoices', headers: authHeaders, payload: { billNumber: 'B-101', customerId: c1.id, invoiceDate: '2026-12-10', items: [{ productId: p1.id, quantity: 2 }] } })).json().invoice;
    await app.inject({ method: 'POST', url: '/api/payments', headers: authHeaders, payload: { receiptNumber: 'R-101', customerId: c1.id, invoiceId: inv1.id, paymentDate: '2026-12-15', amountPaise: 4000 } });
    const inv2 = (await app.inject({ method: 'POST', url: '/api/invoices', headers: authHeaders, payload: { billNumber: 'B-102', customerId: c1.id, invoiceDate: '2026-12-20', items: [{ productId: p1.id, quantity: 1 }] } })).json().invoice;
    await app.inject({ method: 'POST', url: '/api/payments', headers: authHeaders, payload: { receiptNumber: 'R-102', customerId: c1.id, invoiceId: inv2.id, paymentDate: '2026-12-22', amountPaise: 5000 } });
    await app.inject({ method: 'POST', url: '/api/payments', headers: authHeaders, payload: { receiptNumber: 'R-201', customerId: c2.id, paymentDate: '2026-12-18', amountPaise: 3000 } });

    // Cross-distributor stop rejected (A2)
    assert.equal((await app.inject({
      method: 'POST',
      url: '/api/deliveries',
      headers: authHeaders,
      payload: { runNumber: 'RUN-BAD', distributorId: d1.id, deliveryDate: '2026-12-28', stops: [{ customerId: c3.id, stopNumber: 1 }] },
    })).statusCode, 400);

    // Create delivery run
    const run = (await app.inject({
      method: 'POST',
      url: '/api/deliveries',
      headers: authHeaders,
      payload: {
        runNumber: 'RUN-001',
        distributorId: d1.id,
        deliveryDate: '2026-12-28',
        stops: [
          { customerId: c1.id, invoiceId: inv2.id, stopNumber: 1, deliveredQuantity: 4, milkQuantity: 1.5, emptyCansReturned: 3, cashCollectedPaise: 2000, status: 'delivered' },
          { customerId: c2.id, stopNumber: 2, deliveredQuantity: 3, milkQuantity: 2, emptyCansReturned: 1, cashCollectedPaise: 1500, status: 'delivered' },
        ],
      },
    })).json().deliveryRun;

    // Master edits do not alter historical snapshots
    await app.inject({ method: 'PATCH', url: `/api/distributors/${d1.id}`, headers: authHeaders, payload: { vanNumber: 'NEW-VAN' } });
    await app.inject({ method: 'PATCH', url: `/api/customers/${c1.id}`, headers: authHeaders, payload: { name: 'Renamed' } });

    const reloaded = (await app.inject({ method: 'GET', url: `/api/deliveries/${run.id}`, headers: readHeaders })).json().deliveryRun;
    assert.equal(reloaded.vanNumberSnapshot, 'MH-12-VAN-1');
    assert.equal(reloaded.stops[0].customerNameSnapshot, 'अमित पाटील');

    // Balances report
    const balances = (await app.inject({ method: 'GET', url: '/api/reports/balances', headers: readHeaders })).json();
    assert.equal(balances.summary.totalReceivablePaise, 6000);
    assert.equal(balances.summary.totalAdvancePaise, 3000);
    assert.equal(balances.summary.netBalancePaise, 3000);

    // Non-zero filter excludes c3
    const nz = (await app.inject({ method: 'GET', url: '/api/reports/balances?nonZeroOnly=true', headers: readHeaders })).json();
    assert.equal(nz.pagination.total, 2);

    // Statement opening/running/closing reconciliation
    const stmt = (await app.inject({
      method: 'GET',
      url: `/api/reports/customer-statement?customerId=${c1.id}&fromDate=2026-12-16&toDate=2026-12-31`,
      headers: readHeaders,
    })).json();
    assert.equal(stmt.openingBalancePaise, 6000);
    assert.equal(stmt.entries.length, 2);
    assert.equal(stmt.entries[0].runningBalancePaise, 11000);
    assert.equal(stmt.entries[1].runningBalancePaise, 6000);
    assert.equal(stmt.closingBalancePaise, 6000);

    // Paid bills report includes only fully paid B-102
    const paid = (await app.inject({ method: 'GET', url: '/api/reports/paid-bills', headers: readHeaders })).json();
    assert.equal(paid.items.length, 1);
    assert.equal(paid.items[0].billNumber, 'B-102');

    // Delivery sheet summary totals (A3 single-jar counts)
    const sheet = (await app.inject({
      method: 'GET',
      url: `/api/reports/delivery-sheet?deliveryDate=2026-12-28&distributorId=${d1.id}`,
      headers: readHeaders,
    })).json();
    assert.equal(sheet.summary.totalStops, 2);
    assert.equal(sheet.summary.totalDeliveredQuantity, 7);
    assert.equal(sheet.summary.totalMilkQuantity, 3.5);
    assert.equal(sheet.summary.totalEmptyCansReturned, 4);
    assert.equal(sheet.summary.totalCashCollectedPaise, 3500);
  } finally {
    await env.teardown();
  }
});
