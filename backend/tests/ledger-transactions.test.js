import assert from 'node:assert/strict';
import test from 'node:test';
import { setupAppTestEnv } from './helpers/test-env.js';

test('master rules, orders, invoice/payment/ledger atomicity, and reversals', async () => {
  const env = await setupAppTestEnv({ prefix: 'erp_tx_test' });
  try {
    const { app, db, loginAsAdmin } = env;
    const { authHeaders, readHeaders } = await loginAsAdmin();

    // Distributors
    const d1 = (await app.inject({
      method: 'POST',
      url: '/api/distributors',
      headers: authHeaders,
      payload: { accountNumber: '001', name: 'Route East', contactPhone: '09876543210' },
    })).json().distributor;
    const d2 = (await app.inject({
      method: 'POST',
      url: '/api/distributors',
      headers: authHeaders,
      payload: { accountNumber: '002', name: 'Route West' },
    })).json().distributor;
    assert.equal(d1.accountNumber, '001');

    // Duplicate distributor account_number -> 409
    assert.equal((await app.inject({
      method: 'POST',
      url: '/api/distributors',
      headers: authHeaders,
      payload: { accountNumber: '001', name: 'Dup' },
    })).statusCode, 409);

    // Customers (Marathi Unicode + leading zeroes + A2 fixed distributor)
    const c1 = (await app.inject({
      method: 'POST',
      url: '/api/customers',
      headers: authHeaders,
      payload: { distributorId: d1.id, accountNumber: '00042', name: 'मधुकर ग्राहक १००%', contactPhone: '02012345678' },
    })).json().customer;
    const c2 = (await app.inject({
      method: 'POST',
      url: '/api/customers',
      headers: authHeaders,
      payload: { distributorId: d1.id, accountNumber: '00043', name: 'Plain Customer' },
    })).json().customer;

    assert.equal(c1.accountNumber, '00042');
    assert.equal(c1.name, 'मधुकर ग्राहक १००%');

    // A2: Transferring or clearing distributor blocked -> 409
    const transfer = await app.inject({
      method: 'PATCH',
      url: `/api/customers/${c1.id}`,
      headers: authHeaders,
      payload: { distributorId: d2.id },
    });
    assert.equal(transfer.statusCode, 409);
    assert.equal(transfer.json().code, 'DISTRIBUTOR_FIXED');

    // LIKE wildcard escaping
    const wild = (await app.inject({
      method: 'GET',
      url: '/api/customers?search=' + encodeURIComponent('%'),
      headers: readHeaders,
    })).json();
    assert.equal(wild.items.length, 1);
    assert.equal(wild.items[0].id, c1.id);

    // Products (water + milk categories)
    const p1 = (await app.inject({
      method: 'POST',
      url: '/api/products',
      headers: authHeaders,
      payload: { sku: 'JAR20', name: '२० लिटर जार', unitName: 'jar', category: 'water', defaultPricePaise: 5000 },
    })).json().product;
    const pMilk = (await app.inject({
      method: 'POST',
      url: '/api/products',
      headers: authHeaders,
      payload: { sku: 'MILK1L', name: 'गायीचे दूध', unitName: 'litre', category: 'milk', defaultPricePaise: 6000 },
    })).json().product;
    assert.equal(p1.category, 'water');
    assert.equal(pMilk.category, 'milk');
    const milkOnly = (await app.inject({ method: 'GET', url: '/api/products?category=milk', headers: readHeaders })).json();
    assert.equal(milkOnly.items.length, 1);
    assert.equal(milkOnly.items[0].id, pMilk.id);

    // Order lifecycle
    const order = (await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: authHeaders,
      payload: { orderNumber: 'ORD-001', customerId: c1.id, orderDate: '2026-12-28', items: [{ productId: p1.id, quantity: 2 }] },
    })).json().order;
    assert.equal(order.items[0].lineTotalPaise, 10000);
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/orders/${order.id}/status`, headers: authHeaders, payload: { status: 'fulfilled' } })).statusCode, 200);
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/orders/${order.id}/status`, headers: authHeaders, payload: { status: 'cancelled' } })).statusCode, 409);

    // Spoofed invoice total rejected strictly (removeAdditional: false)
    assert.equal((await app.inject({
      method: 'POST',
      url: '/api/invoices',
      headers: authHeaders,
      payload: { billNumber: 'B-SPOOF', customerId: c1.id, invoiceDate: '2026-12-28', totalPaise: 1, items: [{ productId: p1.id, quantity: 2 }] },
    })).statusCode, 400);

    // Cross-customer order rejected
    assert.equal((await app.inject({
      method: 'POST',
      url: '/api/invoices',
      headers: authHeaders,
      payload: { billNumber: 'B-WRONG', customerId: c2.id, orderId: order.id, invoiceDate: '2026-12-28', items: [{ productId: p1.id, quantity: 1 }] },
    })).statusCode, 400);

    // Draft invoice with fixed discount + GST stays off ledger
    const draftRes = await app.inject({
      method: 'POST',
      url: '/api/invoices',
      headers: authHeaders,
      payload: {
        billNumber: 'INV-001',
        customerId: c1.id,
        invoiceDate: '2026-12-28',
        status: 'draft',
        discountType: 'fixed',
        discountPaise: 1000,
        taxRatePercent: 18,
        items: [{ productId: p1.id, quantity: 2 }], // 10000 - 1000 + 1620 = 10620
      },
    });
    assert.equal(draftRes.statusCode, 201);
    const inv = draftRes.json().invoice;
    assert.equal(inv.totalPaise, 10620);
    assert.equal(draftRes.json().customerBalancePaise, 0);

    // Post draft -> debits ledger atomically
    const posted = (await app.inject({ method: 'POST', url: `/api/invoices/${inv.id}/post`, headers: authHeaders })).json();
    assert.equal(posted.customerBalancePaise, 10620);

    // Duplicate billNumber rolls back cleanly (zero orphan ledger row)
    assert.equal((await app.inject({
      method: 'POST',
      url: '/api/invoices',
      headers: authHeaders,
      payload: { billNumber: 'INV-001', customerId: c1.id, invoiceDate: '2026-12-28', items: [{ productId: p1.id, quantity: 1 }] },
    })).statusCode, 409);
    const [[ledCountAfterDup]] = await db.query('SELECT COUNT(*) AS c FROM account_ledger WHERE customer_id = ?', [c1.id]);
    assert.equal(Number(ledCountAfterDup.c), 1);

    // Product rename does not mutate issued invoice snapshot; phone & category returned for WhatsApp bill
    await app.inject({ method: 'PATCH', url: `/api/products/${p1.id}`, headers: authHeaders, payload: { name: 'Renamed Jar', defaultPricePaise: 9999 } });
    const snap = (await app.inject({ method: 'GET', url: `/api/invoices/${inv.id}`, headers: readHeaders })).json().invoice;
    assert.equal(snap.items[0].productName, '२० लिटर जार');
    assert.equal(snap.items[0].unitPricePaise, 5000);
    assert.equal(snap.items[0].productCategory, 'water');
    assert.equal(snap.customerContactPhone, '02012345678');

    // 100% discount invoice skips 0/0 ledger entry
    const freeRes = await app.inject({
      method: 'POST',
      url: '/api/invoices',
      headers: authHeaders,
      payload: {
        billNumber: 'INV-FREE',
        customerId: c1.id,
        invoiceDate: '2026-12-28',
        discountType: 'percent',
        discountPercent: 100,
        taxRatePercent: 18,
        items: [{ productId: p1.id, quantity: 1, unitPricePaise: 5000 }],
      },
    });
    assert.equal(freeRes.statusCode, 201);
    assert.equal(freeRes.json().invoice.totalPaise, 0);
    assert.equal(freeRes.json().customerBalancePaise, 10620);

    // Partial linked payment + advance unallocated payment
    const pay1 = (await app.inject({
      method: 'POST',
      url: '/api/payments',
      headers: authHeaders,
      payload: { receiptNumber: 'RCP-001', customerId: c1.id, invoiceId: inv.id, paymentDate: '2026-12-28', amountPaise: 6000, method: 'upi' },
    })).json();
    assert.equal(pay1.customerBalancePaise, 4620);

    const adv = (await app.inject({
      method: 'POST',
      url: '/api/payments',
      headers: authHeaders,
      payload: { receiptNumber: 'RCP-ADV', customerId: c1.id, invoiceId: null, paymentDate: '2026-12-28', amountPaise: 5000, method: 'cash' },
    })).json();
    assert.equal(adv.customerBalancePaise, -380);

    // Void blocked while active linked payment exists
    const voidBlocked = await app.inject({
      method: 'POST',
      url: `/api/invoices/${inv.id}/void`,
      headers: authHeaders,
      payload: { reason: 'Attempt void' },
    });
    assert.equal(voidBlocked.statusCode, 409);
    assert.equal(voidBlocked.json().code, 'LINKED_PAYMENTS_EXIST');

    // Reversals & void reconcile ledger back to exact 0
    await app.inject({ method: 'POST', url: `/api/payments/${pay1.payment.id}/reverse`, headers: authHeaders, payload: { reason: 'Bounced' } });
    await app.inject({ method: 'POST', url: `/api/invoices/${inv.id}/void`, headers: authHeaders, payload: { reason: 'Reissue' } });
    const revAdv = (await app.inject({ method: 'POST', url: `/api/payments/${adv.payment.id}/reverse`, headers: authHeaders, payload: { reason: 'Refund' } })).json();
    assert.equal(revAdv.customerBalancePaise, 0);

    const [[finalCount]] = await db.query('SELECT COUNT(*) AS c FROM account_ledger WHERE customer_id = ?', [c1.id]);
    assert.equal(Number(finalCount.c), 6);

    // Append-only trigger protection
    await assert.rejects(() => db.execute('DELETE FROM account_ledger WHERE customer_id = ?', [c1.id]));
    await assert.rejects(() => db.execute('UPDATE account_ledger SET memo = \'x\' WHERE customer_id = ?', [c1.id]));
  } finally {
    await env.teardown();
  }
});
