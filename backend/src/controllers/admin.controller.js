import * as customerPhotoService from '../services/customerPhoto.service.js';
import * as productService from '../services/product.service.js';
import * as couponService from '../services/coupon.service.js';
import * as offerService from '../services/offer.service.js';
import * as analyticsService from '../services/analytics.service.js';
import * as billService from '../services/bill.service.js';
import * as productImageService from '../services/productImage.service.js';
import * as customerService from '../services/customer.service.js';
import * as inquiryService from '../services/inquiry.service.js';
import * as loyaltyService from '../services/loyalty.service.js';
import * as purchaseService from '../services/purchase.service.js';
import * as settingsService from '../services/settings.service.js';
import * as startupAdService from '../services/startupAd.service.js';
import * as legalService from '../services/legal.service.js';
import * as bannerService from '../services/banner.service.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { serializeSettings } from '../utils/serializers.js';

// ---- Customers ----------------------------------------------------------

export const listCustomers = async (req, res) => {
  sendSuccess(res, { data: await customerService.listCustomers(req.valid.query) });
};

export const getCustomer = async (req, res) => {
  const customer = await customerService.getCustomerWithStats(req.valid.params.id);
  sendSuccess(res, { data: { customer } });
};

export const createCustomer = async (req, res) => {
  const created = await customerService.createCustomer(req.valid.body, { source: 'admin', createdBy: req.admin });
  const customer = await customerService.getCustomerWithStats(created._id);
  sendCreated(res, { data: { customer }, message: 'Customer created' });
};

export const updateCustomer = async (req, res) => {
  const customer = await customerService.updateCustomer(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { customer }, message: 'Customer updated' });
};

export const listCustomerPurchases = async (req, res) => {
  await customerService.getCustomerOrThrow(req.valid.params.id);
  const data = await purchaseService.listPurchasesForAdmin({ ...req.valid.query, customerId: req.valid.params.id });
  sendSuccess(res, { data });
};

export const getCustomerLoyalty = async (req, res) => {
  const customer = await customerService.getCustomerOrThrow(req.valid.params.id);
  const [summary, transactions] = await Promise.all([
    loyaltyService.getCustomerLoyaltySummary(customer),
    loyaltyService.listTransactions({ ...req.valid.query, customerId: customer._id }, { audience: 'admin' }),
  ]);
  sendSuccess(res, { data: { summary, transactions } });
};

// ---- Purchases ----------------------------------------------------------

export const listPurchases = async (req, res) => {
  sendSuccess(res, { data: await purchaseService.listPurchasesForAdmin(req.valid.query) });
};

export const getPurchase = async (req, res) => {
  const purchase = await purchaseService.getPurchaseForAdmin(req.valid.params.id);
  sendSuccess(res, { data: { purchase } });
};

export const createPurchase = async (req, res) => {
  const data = await purchaseService.createPurchase(req.valid.body, req.admin);
  sendCreated(res, {
    data,
    message: `Purchase recorded. ${data.purchase.loyalty.pointsEarned} loyalty points credited.`,
  });
};

export const updatePurchase = async (req, res) => {
  const purchase = await purchaseService.updatePurchase(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { purchase }, message: 'Purchase updated' });
};

export const cancelPurchase = async (req, res) => {
  const data = await purchaseService.cancelPurchase(req.valid.params.id, req.valid.body.reason, req.admin);
  const { pointsReversed, reversalShortfall, pointsRefunded } = data.loyalty;
  const parts = [`${pointsReversed} points reversed`];
  if (reversalShortfall > 0) parts.push(`${reversalShortfall} points had already been used`);
  if (pointsRefunded > 0) parts.push(`${pointsRefunded} redeemed points returned to the customer`);
  const message = `Purchase cancelled. ${parts.join('; ')}.`;
  sendSuccess(res, { data, message });
};

export const deletePurchase = async (req, res) => {
  const data = await purchaseService.deletePurchase(req.valid.params.id, req.admin);
  sendSuccess(res, { data, message: `Bill ${data.invoiceNumber} deleted` });
};

export const uploadPurchaseBill = async (req, res) => {
  const { id } = req.valid.params;
  await billService.attachBill(id, req.body, req.valid.query.filename, req.admin);
  const purchase = await purchaseService.getPurchaseForAdmin(id);
  sendSuccess(res, { data: { purchase }, message: 'Bill uploaded' });
};

export const deletePurchaseBill = async (req, res) => {
  const { id } = req.valid.params;
  await billService.removeBill(id, req.admin);
  const purchase = await purchaseService.getPurchaseForAdmin(id);
  sendSuccess(res, { data: { purchase }, message: 'Bill removed' });
};

export const downloadPurchaseBill = async (req, res) => {
  await billService.sendBill(res, { purchaseId: req.valid.params.id });
};

export const uploadProductImage = async (req, res) => {
  const { id } = req.valid.params;
  await productImageService.attachProductImage(id, req.body, req.admin);
  sendSuccess(res, { data: { purchase: await purchaseService.getPurchaseForAdmin(id) }, message: 'Product image uploaded' });
};

export const deleteProductImage = async (req, res) => {
  const { id } = req.valid.params;
  await productImageService.removeProductImage(id, req.admin);
  sendSuccess(res, { data: { purchase: await purchaseService.getPurchaseForAdmin(id) }, message: 'Product image removed' });
};

// ---- Loyalty ------------------------------------------------------------

export const listLoyaltyTransactions = async (req, res) => {
  sendSuccess(res, { data: await loyaltyService.listTransactions(req.valid.query, { audience: 'admin' }) });
};

export const getLoyaltySummary = async (_req, res) => {
  sendSuccess(res, { data: await loyaltyService.getAdminLoyaltySummary() });
};

export const adjustLoyalty = async (req, res) => {
  const data = await loyaltyService.adjustPoints(req.valid.body, req.admin);
  sendCreated(res, { data, message: 'Loyalty points adjusted' });
};

// ---- Settings -----------------------------------------------------------

export const getSettings = async (_req, res) => {
  const settings = await settingsService.getSettings();
  sendSuccess(res, { data: { settings: serializeSettings(settings) } });
};

export const updateSettings = async (req, res) => {
  const settings = await settingsService.updateSettings(req.valid.body, req.admin);
  sendSuccess(res, { data: { settings: serializeSettings(settings) }, message: 'Settings updated' });
};

// ---- Dashboard & reports ------------------------------------------------

export const getDashboard = async (_req, res) => {
  sendSuccess(res, { data: await analyticsService.getDashboard() });
};

export const getActivity = async (req, res) => {
  const items = await analyticsService.getRecentActivity(req.valid.query.limit);
  sendSuccess(res, { data: { items } });
};

export const getReportSummary = async (_req, res) => {
  sendSuccess(res, { data: await analyticsService.getReportSummary() });
};

// ---- Coupons (redeemed while recording a purchase via `couponCode`)

export const lookupCoupon = async (req, res) => {
  const data = await couponService.lookupCouponForAdmin(req.valid.params.code, { customerId: req.valid.query.customerId });
  sendSuccess(res, { data });
};

// Scan Coupon: used at the counter without a bill
export const redeemCoupon = async (req, res) => {
  const data = await couponService.redeemCouponDirectly(req.valid.params.code, req.valid.body.amount, req.admin);
  sendSuccess(res, { data, message: 'Coupon redeemed' });
};

export const undoCouponRedemption = async (req, res) => {
  const data = await couponService.undoDirectRedemption(req.valid.params.id);
  sendSuccess(res, { data, message: 'Coupon given back to the customer' });
};

export const listCustomerCoupons = async (req, res) => {
  const coupons = await couponService.listCustomerCoupons(req.valid.params.id);
  sendSuccess(res, { data: { items: coupons } });
};

// ---- Product catalog (learned from purchases; suggestions on Record Purchase)

export const listProducts = async (req, res) => {
  const data = await productService.listProducts(req.valid.query);
  sendSuccess(res, { data });
};

export const createProduct = async (req, res) => {
  const product = await productService.createProduct(req.valid.body);
  sendCreated(res, { data: { product }, message: 'Product added' });
};

export const updateProduct = async (req, res) => {
  const product = await productService.updateProduct(req.valid.params.id, req.valid.body);
  sendSuccess(res, { data: { product }, message: 'Product updated' });
};

export const deleteProduct = async (req, res) => {
  await productService.deleteProduct(req.valid.params.id);
  sendSuccess(res, { message: 'Product removed' });
};

// ---- Customer photo taken / changed at the counter

export const uploadCustomerPhoto = async (req, res) => {
  await customerPhotoService.setCustomerPhoto(req.valid.params.id, req.body, { by: 'admin', actorId: req.admin.id });
  const customer = await customerService.getCustomerWithStats(req.valid.params.id);
  sendSuccess(res, { data: { customer }, message: 'Photo updated' });
};

export const deleteCustomerPhoto = async (req, res) => {
  await customerPhotoService.removeCustomerPhoto(req.valid.params.id, { by: 'admin', actorId: req.admin.id });
  const customer = await customerService.getCustomerWithStats(req.valid.params.id);
  sendSuccess(res, { data: { customer }, message: 'Photo removed' });
};

// ---- Offers (Admin → Coupons): coupon campaigns created by the staff

export const listOffers = async (_req, res) => {
  sendSuccess(res, { data: { items: await offerService.listOffers() } });
};

export const createOffer = async (req, res) => {
  const offer = await offerService.createOffer(req.valid.body, req.admin);
  sendCreated(res, { data: { offer }, message: 'Offer created' });
};

export const updateOffer = async (req, res) => {
  const offer = await offerService.updateOffer(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { offer }, message: 'Offer updated' });
};

export const deleteOffer = async (req, res) => {
  await offerService.deleteOffer(req.valid.params.id, req.admin);
  sendSuccess(res, { message: 'Offer deleted' });
};

// ---- Inquiries sent by customers from the app

export const listInquiries = async (req, res) => {
  sendSuccess(res, { data: await inquiryService.listInquiries(req.valid.query) });
};

export const updateInquiry = async (req, res) => {
  const inquiry = await inquiryService.updateInquiry(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { inquiry }, message: 'Inquiry updated' });
};

export const deleteInquiry = async (req, res) => {
  await inquiryService.deleteInquiry(req.valid.params.id);
  sendSuccess(res, { message: 'Inquiry deleted' });
};

// ---- Advertisement poster shown when the customer app opens

export const getStartupAd = async (_req, res) => {
  sendSuccess(res, { data: { ad: await startupAdService.getAdminAd() } });
};

export const updateStartupAd = async (req, res) => {
  sendSuccess(res, { data: { ad: await startupAdService.updateAd(req.valid.body, req.admin) }, message: 'Advertisement updated' });
};

export const uploadStartupAdPoster = async (req, res) => {
  sendSuccess(res, { data: { ad: await startupAdService.setPoster(req.body, req.admin) }, message: 'Poster uploaded' });
};

export const removeStartupAdPoster = async (req, res) => {
  sendSuccess(res, { data: { ad: await startupAdService.removePoster(req.admin) }, message: 'Poster removed' });
};

// ---- Terms & Privacy pages ---------------------------------------------

export const listLegalDocuments = async (_req, res) => {
  sendSuccess(res, { data: { documents: await legalService.listLegalDocuments() } });
};

export const updateLegalDocument = async (req, res) => {
  const document = await legalService.saveLegalDocument(req.valid.params.key, req.valid.body.content, req.admin);
  sendSuccess(res, { data: { document }, message: document.content === null ? 'Reset to the default text' : 'Page saved' });
};

// ---- Home banners --------------------------------------------------------

export const listBanners = async (_req, res) => {
  sendSuccess(res, { data: { banners: await bannerService.listAdminBanners() } });
};

export const createBanner = async (req, res) => {
  const banner = await bannerService.createBanner(req.body, req.valid.query, req.admin);
  sendCreated(res, { data: { banner }, message: 'Banner added' });
};

export const updateBanner = async (req, res) => {
  const banner = await bannerService.updateBanner(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { banner }, message: 'Banner saved' });
};

export const replaceBannerImage = async (req, res) => {
  const banner = await bannerService.replaceBannerImage(req.valid.params.id, req.body, req.valid.query, req.admin);
  sendSuccess(res, { data: { banner }, message: 'Banner image replaced' });
};

export const deleteBanner = async (req, res) => {
  await bannerService.deleteBanner(req.valid.params.id, req.admin);
  sendSuccess(res, { message: 'Banner deleted' });
};

export const reorderBanners = async (req, res) => {
  const { placement, ids } = req.valid.body;
  sendSuccess(res, { data: { banners: await bannerService.reorderBanners(placement, ids, req.admin) }, message: 'Order saved' });
};
