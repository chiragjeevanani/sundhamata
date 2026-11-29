// Sundhamata Mobile - Admin Purchase Service
// Recording, editing, cancelling and listing purchases in the Store Admin Panel.

import { adminApi } from './api/apiClient';
import { toUiPurchase } from './api/adapters';
import { dateInputToTimestamp } from '../utils/purchaseDates';

const PAYMENT_STATUS_FILTER = { paid: 'Paid', pending: 'Pending', 'partially paid': 'Partially Paid', cancelled: 'Cancelled' };
const IMEI_PATTERN = /^\d{15}$/;

export const adminPurchaseService = {
  /**
   * @param {{search?: string, paymentStatus?: string, status?: string, category?: string, customerId?: string, limit?: number}} params
   */
  async getPurchases({ search = '', paymentStatus = 'all', status = 'all', category = 'all', customerId, limit = 100 } = {}) {
    const data = await adminApi.get('/admin/purchases', {
      search: search.trim() || undefined,
      paymentStatus: PAYMENT_STATUS_FILTER[paymentStatus?.toLowerCase()] ?? 'all',
      status,
      category,
      customerId,
      limit,
    });
    return data.items.map(toUiPurchase);
  },

  async getRecentPurchases(limit = 5) {
    const data = await adminApi.get('/admin/purchases', { limit, sort: '-createdAt' });
    return data.items.map(toUiPurchase);
  },

  async getPurchaseById(id) {
    const data = await adminApi.get(`/admin/purchases/${encodeURIComponent(id)}`);
    return toUiPurchase(data.purchase);
  },

  /**
   * Records a bill with one or more products. Loyalty points are calculated by the
   * server — any client estimate is display-only and never sent.
   * @param {{ items: Array<{ product, category, price, warranty }> }} bill
   */
  async createPurchase({ customerId, newCustomer, couponCode, invoiceNumber, items, purchaseDate, paymentMethod, finance, paymentStatus = 'Paid', discount = 0, pointsToRedeem = 0, notes }) {
    const data = await adminApi.post('/admin/purchases', {
      // An existing customer, or { mobile, name? } of someone who has not signed up yet
      ...(newCustomer ? { newCustomer } : { customerId }),
      invoiceNumber: invoiceNumber.trim(),
      items: items.map(({ product, category, price, warranty }) => {
        const identifier = (product.imei || '').replace(/[\s-]/g, '');
        return {
          category: category || 'phones',
          product: {
            name: product.name.trim(),
            ...(product.brand?.trim() ? { brand: product.brand.trim() } : {}),
            ...(product.model?.trim() ? { model: product.model.trim() } : {}),
            ...(product.variant?.trim() ? { variant: product.variant.trim() } : {}),
            ...(product.color?.trim() ? { color: product.color.trim() } : {}),
            ...(identifier && IMEI_PATTERN.test(identifier) ? { imei: identifier } : {}),
            ...(identifier && !IMEI_PATTERN.test(identifier) ? { serialNumber: identifier } : {}),
          },
          price: Number(price),
          ...(warranty ? { warranty: { duration: Number(warranty.duration), unit: warranty.unit } } : {}),
        };
      }),
      purchaseDate: dateInputToTimestamp(purchaseDate),
      payment: {
        method: paymentMethod,
        status: paymentStatus,
        // Bought on a loan: lender, down payment and EMI plan (the server works out the loan amount)
        ...(paymentMethod === 'Finance' && finance
          ? {
              finance: {
                company: finance.company.trim(),
                downPayment: Number(finance.downPayment) || 0,
                emiAmount: Number(finance.emiAmount),
                tenureMonths: Number(finance.tenureMonths),
                firstEmiDate: finance.firstEmiDate,
                ...(finance.loanNumber?.trim() ? { loanNumber: finance.loanNumber.trim() } : {}),
              },
            }
          : {}),
      },
      pricing: { discount: discount || 0 },
      // Only the points; the server applies the store's value per point and all limits.
      ...(pointsToRedeem > 0 ? { loyaltyRedemption: { points: pointsToRedeem } } : {}),
      // The customer's coupon; the server checks it and works out the discount
      ...(couponCode ? { couponCode } : {}),
      ...(notes ? { notes } : {}),
    });
    return {
      ...toUiPurchase(data.purchase),
      // Every product on the bill (one line each), and the bill totals
      purchases: data.purchases.map(toUiPurchase),
      order: data.order,
      customerLoyaltyBalance: data.customerLoyaltyBalance,
      customerCreated: data.customerCreated,
    };
  },

  /**
   * Editable: invoice number, purchase date, warranty, payment status/method and notes.
   * Pricing is immutable once billed. The server recomputes the warranty expiry.
   */
  async updatePurchase(id, { invoiceNumber, purchaseDate, warranty, product, paymentStatus, paymentMethod, finance, notes }) {
    const data = await adminApi.patch(`/admin/purchases/${encodeURIComponent(id)}`, {
      ...(invoiceNumber !== undefined ? { invoiceNumber: invoiceNumber.trim() } : {}),
      ...(purchaseDate ? { purchaseDate: dateInputToTimestamp(purchaseDate) } : {}),
      ...(warranty ? { warranty: { duration: Number(warranty.duration), unit: warranty.unit } } : {}),
      // Empty strings clear a field
      ...(product ? { product } : {}),
      payment: {
        status: paymentStatus,
        method: paymentMethod,
        ...(paymentMethod === 'Finance' && finance
          ? {
              finance: {
                company: finance.company.trim(),
                downPayment: Number(finance.downPayment) || 0,
                emiAmount: Number(finance.emiAmount),
                tenureMonths: Number(finance.tenureMonths),
                firstEmiDate: finance.firstEmiDate,
                ...(finance.loanNumber?.trim() ? { loanNumber: finance.loanNumber.trim() } : {}),
              },
            }
          : {}),
      },
      notes: notes ?? null,
    });
    return toUiPurchase(data.purchase);
  },

  /** Attach or replace the bill (PDF / image / Word / Excel) of a purchase */
  async uploadBill(id, file) {
    const data = await adminApi.upload(`/admin/purchases/${encodeURIComponent(id)}/bill`, file, { filename: file.name });
    return toUiPurchase(data.purchase);
  },

  async removeBill(id) {
    const data = await adminApi.delete(`/admin/purchases/${encodeURIComponent(id)}/bill`);
    return toUiPurchase(data.purchase);
  },

  /** @returns {Promise<Blob>} the bill file */
  downloadBill(id) {
    return adminApi.download(`/admin/purchases/${encodeURIComponent(id)}/bill`);
  },

  /** Attach or replace the product photo (JPG / PNG / WebP / GIF) */
  async uploadProductImage(id, file) {
    const data = await adminApi.upload(`/admin/purchases/${encodeURIComponent(id)}/image`, file);
    return toUiPurchase(data.purchase);
  },

  async removeProductImage(id) {
    const data = await adminApi.delete(`/admin/purchases/${encodeURIComponent(id)}/image`);
    return toUiPurchase(data.purchase);
  },

  /**
   * Permanently deletes the whole bill this purchase is on (every product).
   * @returns {Promise<{ invoiceNumber, itemsDeleted, loyalty, couponRestored }>}
   */
  deletePurchase(id) {
    return adminApi.delete(`/admin/purchases/${encodeURIComponent(id)}`);
  },

  /** Cancels (never deletes) the purchase; the server reverses its loyalty points. */
  async cancelPurchase(id, reason) {
    const data = await adminApi.post(`/admin/purchases/${encodeURIComponent(id)}/cancel`, reason ? { reason } : {});
    return { ...toUiPurchase(data.purchase), reversal: data.loyalty };
  },
};
