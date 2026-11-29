import mongoose from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setTransactionSupportOverride } from '../src/config/db.js';
import { Coupon, Customer, LoyaltyTransaction, Offer, Purchase } from '../src/models/index.js';
import { verifyLedgerConsistency } from '../src/services/loyalty.service.js';
import { buildApp, createTestCustomer, loginAsAdmin, loginAsCustomer, useTestDatabase } from './helpers.js';

useTestDatabase(import.meta.url);
const app = buildApp();
const api = () => request(app);

const PHONE = { category: 'phones', product: { name: 'Vivo V40', imei: '358921104829104' }, price: 20000 };
const CASE = { category: 'accessories', product: { name: 'Back Cover' }, price: 500 };
const PDF = () => Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n%%EOF\n');
const PNG = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);

let auth;
let rohit;

beforeEach(async () => {
  for (const name of ['bills', 'productImages']) {
    await mongoose.connection.db.collection(`${name}.files`).deleteMany({});
    await mongoose.connection.db.collection(`${name}.chunks`).deleteMany({});
  }
  ({ auth } = await loginAsAdmin(app));
  rohit = await createTestCustomer();
});

afterEach(() => {
  vi.restoreAllMocks();
  setTransactionSupportOverride(true);
});

const record = (invoiceNumber, items, extra = {}) =>
  api()
    .post('/api/v1/admin/purchases')
    .set('Authorization', auth)
    .send({
      customerId: String(rohit._id),
      invoiceNumber,
      items,
      payment: { method: 'Cash', status: 'Paid' },
      pricing: { discount: 0 },
      ...extra,
    })
    .expect(201)
    .then((res) => res.body.data.purchases);
const remove = (id) => api().delete(`/api/v1/admin/purchases/${id}`).set('Authorization', auth);
const cancel = (id) => api().post(`/api/v1/admin/purchases/${id}/cancel`).set('Authorization', auth).send({}).expect(200);
const balance = async () => (await Customer.findById(rohit._id).lean()).loyaltyPoints;
const createOffer = () =>
  api()
    .post('/api/v1/admin/offers')
    .set('Authorization', auth)
    .send({ code: 'FLAT100', discount: { type: 'flat', value: 100 } })
    .expect(201);
const offerUses = async () => (await Offer.findOne({ code: 'FLAT100' }).lean()).redeemedCount;
const fileCount = (bucket) => mongoose.connection.db.collection(`${bucket}.files`).countDocuments();

describe('Deleting a bill', () => {
  it('needs an admin: no sign-in and customers are refused, and nothing is deleted', async () => {
    const [line] = await record('D/1', [PHONE]);
    await api().delete(`/api/v1/admin/purchases/${line.id}`).expect(401);
    const customer = await loginAsCustomer(app, rohit.mobile);
    const res = await api().delete(`/api/v1/admin/purchases/${line.id}`).set('Authorization', customer.auth);
    expect([401, 403]).toContain(res.status);
    expect(await Purchase.countDocuments()).toBe(1);
  });

  it('deletes every product on the bill, only that bill, and frees its invoice number', async () => {
    const lines = await record('D/1', [PHONE, CASE]);
    const [other] = await record('D/2', [CASE]);

    const res = await remove(lines[1].id).expect(200);
    expect(res.body.data).toMatchObject({
      invoiceNumber: 'D/1',
      itemsDeleted: 2,
      loyalty: { pointsReversed: 205, reversalShortfall: 0, pointsRefunded: 0 },
    });
    expect((await Purchase.find().lean()).map((p) => p._id.toString())).toEqual([other.id]);
    expect(await balance()).toBe(5);
    expect(await verifyLedgerConsistency(rohit._id)).toMatchObject({ consistent: true });

    await remove(lines[0].id).expect(404);
    await remove('not-an-id').expect(404);

    // Gone from the customer's app; the points history still loads
    const customer = await loginAsCustomer(app, rohit.mobile);
    await api().get(`/api/v1/customer/purchases/${lines[0].id}`).set('Authorization', customer.auth).expect(404);
    const history = await api().get('/api/v1/admin/loyalty/transactions').set('Authorization', auth).expect(200);
    const entry = history.body.data.items.find((t) => t.title === 'Bill Deleted');
    expect(entry).toMatchObject({ points: -205, description: 'Bill D/1', purchaseId: null });

    await record('D/1', [CASE]);
  });

  it('returns points spent on the bill, and never takes the balance below zero', async () => {
    const adjust = (type, points) =>
      api()
        .post('/api/v1/admin/loyalty/adjust')
        .set('Authorization', auth)
        .send({ customerId: String(rohit._id), type, points, reason: 'Test adjustment' })
        .expect((r) => expect(r.status).toBeLessThan(300));
    await adjust('add', 1000);
    const [spent] = await record('D/1', [PHONE, CASE], { loyaltyRedemption: { points: 600 } }); // -600, +199
    expect(await balance()).toBe(599);
    await adjust('deduct', 599);

    // The 600 points come back first, so all 199 earned points can be taken back
    const first = await remove(spent.id).expect(200);
    expect(first.body.data.loyalty).toEqual({ pointsReversed: 199, reversalShortfall: 0, pointsRefunded: 600 });
    expect(await balance()).toBe(401);

    const [earned] = await record('D/2', [PHONE]); // +200
    await adjust('deduct', 551);
    const second = await remove(earned.id).expect(200);
    expect(second.body.data.loyalty).toEqual({ pointsReversed: 50, reversalShortfall: 150, pointsRefunded: 0 });
    expect(await balance()).toBe(0);
    expect(await verifyLedgerConsistency(rohit._id)).toMatchObject({ consistent: true });
  });

  it('gives the coupon back, also when one product was cancelled earlier', async () => {
    await createOffer();
    const lines = await record('D/1', [PHONE, CASE], { couponCode: 'FLAT100' });
    await cancel(lines[0].id);
    const afterCancel = await balance();
    expect(afterCancel).toBe(lines[1].loyalty.pointsEarned);
    expect((await Coupon.findOne().lean()).status).toBe('redeemed');

    const res = await remove(lines[0].id).expect(200);
    expect(res.body.data).toMatchObject({ itemsDeleted: 2, couponRestored: true });
    expect(res.body.data.loyalty.pointsReversed).toBe(afterCancel);
    expect(await Coupon.findOne().lean()).toMatchObject({ status: 'active', purchaseId: null });
    expect(await offerUses()).toBe(0);
    expect(await balance()).toBe(0);
  });

  it('a cancelled bill is not undone twice, even when its coupon is in use on a newer bill', async () => {
    await createOffer();
    const [old] = await record('D/1', [PHONE], { couponCode: 'FLAT100' });
    await cancel(old.id);
    const [newer] = await record('D/2', [PHONE], { couponCode: 'FLAT100' });
    const before = await balance();
    const entries = await LoyaltyTransaction.countDocuments();

    const res = await remove(old.id).expect(200);
    expect(res.body.data).toMatchObject({
      couponRestored: false,
      loyalty: { pointsReversed: 0, reversalShortfall: 0, pointsRefunded: 0 },
    });
    expect(await balance()).toBe(before);
    expect(await LoyaltyTransaction.countDocuments()).toBe(entries);
    const coupon = await Coupon.findOne().lean();
    expect(coupon.status).toBe('redeemed');
    expect(coupon.purchaseId.toString()).toBe(newer.id);
    expect(await offerUses()).toBe(1);
  });

  it('deletes an old sale saved before bills could have several products', async () => {
    const [line] = await record('D/1', [PHONE]);
    const [other] = await record('D/2', [PHONE]);
    await Purchase.collection.updateMany({}, { $unset: { order: 1 } });
    await remove(line.id).expect(200);
    expect((await Purchase.find().lean()).map((p) => p._id.toString())).toEqual([other.id]);
  });

  it('deletes the bill file and product photos too', async () => {
    const lines = await record('D/1', [PHONE, CASE]);
    const send = (path, body) =>
      api()
        .post(`/api/v1/admin/purchases/${lines[0].id}/${path}`)
        .set('Authorization', auth)
        .set('Content-Type', 'application/octet-stream')
        .send(body)
        .expect(200);
    await send('bill?filename=bill.pdf', PDF());
    await send('image', PNG());
    expect([await fileCount('bills'), await fileCount('productImages')]).toEqual([1, 1]);

    await remove(lines[1].id).expect(200);
    expect([await fileCount('bills'), await fileCount('productImages')]).toEqual([0, 0]);
  });

  it('two deletes at the same moment undo the points only once', async () => {
    await record('D/1', [PHONE]);
    const [line] = await record('D/2', [PHONE]);
    const results = await Promise.all([remove(line.id), remove(line.id)]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect([404, 409]).toContain(results.find((r) => r.status !== 200).status);
    expect(await balance()).toBe(200);
    expect(await verifyLedgerConsistency(rohit._id)).toMatchObject({ consistent: true });
  });

  it.each([
    ['transaction', true],
    ['compensating rollback', false],
  ])('keeps the whole bill when the points cannot be updated (%s)', async (_label, transactions) => {
    setTransactionSupportOverride(transactions);
    const lines = await record('D/1', [PHONE, CASE]);
    const before = await Purchase.find().sort({ 'order.lineNo': 1 }).lean();

    vi.spyOn(LoyaltyTransaction, 'create').mockRejectedValue(new Error('Simulated ledger write failure'));
    await remove(lines[0].id).expect(500);

    expect(await Purchase.find().sort({ 'order.lineNo': 1 }).lean()).toEqual(before);
    expect(await balance()).toBe(205);
  });
});
