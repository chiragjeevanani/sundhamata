import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Edit2,
  PlusCircle,
} from 'lucide-react';
import { customerService } from '../../../services/customerService';
import { adminPurchaseService } from '../../../services/adminPurchaseService';
import { adminLoyaltyService } from '../../../services/adminLoyaltyService';
import { adminCouponService } from '../../../services/adminCouponService';
import { describeDiscount } from '../../../utils/coupons';
import { PhotoEditor } from '../../../components/PhotoEditor';
import { VerifiedTick } from '../../../components/CustomerAvatar';
import { CustomerProfileForm } from '../components/CustomerProfileForm';
import { missingProfileFields } from '../../../utils/customerProfile';
import { DetailsSkeleton } from '../components/SkeletonLoaders';
import { GENDER_LABELS, formatCalendarDate, formatDate, formatINR } from '../../../utils/formatters';
import { useToast } from '../context/ToastContext';
import { AreaLineChart } from '../components/charts/AreaLineChart';

export const CustomerDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();

  const [customer, setCustomer] = useState(null);
  const [purchases, setPurchases] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);

  const [editingProfile, setEditingProfile] = useState(false);

  // Manual Adjust Modal
  const [adjustModalOpen, setAdjustModalOpen] = useState(false);
  const [adjustPoints, setAdjustPoints] = useState('200');
  const [adjustType, setAdjustType] = useState('add');
  const [adjustReason, setAdjustReason] = useState('Store promotion bonus');
  const [adjusting, setAdjusting] = useState(false);

  const fetchCustomerData = async () => {
    setLoading(true);
    try {
      const [c, pList, couponList] = await Promise.all([
        customerService.getCustomerById(id),
        adminPurchaseService.getPurchases({ customerId: id }),
        adminCouponService.listForCustomer(id).catch(() => []),
      ]);
      setCustomer(c);
      setPurchases(pList);
      setCoupons(couponList);
    } catch (err) {
      showError('Error', err.message || 'Could not load customer.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomerData();
  }, [id]);

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    if (!adjustPoints || Number(adjustPoints) <= 0) {
      showError('Validation', 'Enter a valid points amount.');
      return;
    }

    setAdjusting(true);
    try {
      const res = await adminLoyaltyService.adjustPoints(customer.id, {
        points: Number(adjustPoints),
        type: adjustType,
        reason: adjustReason.trim() || 'Manual adjustment',
      });
      showSuccess(
        'Points Adjusted',
        `${adjustType === 'add' ? 'Added' : 'Deducted'} ${adjustPoints} pts.`
      );
      setAdjustModalOpen(false);
      setCustomer((prev) => ({ ...prev, loyaltyPoints: res.newBalance }));
      fetchCustomerData();
    } catch (err) {
      showError('Failed', err.message || 'Unable to adjust points.');
    } finally {
      setAdjusting(false);
    }
  };

  if (loading) {
    return <DetailsSkeleton />;
  }

  if (!customer) {
    return (
      <div className="py-12 text-center text-xs text-stone-400">
        Customer not found.
      </div>
    );
  }

  // Server-computed stats exclude cancelled purchases
  const totalSpent = customer.totalSpent ?? 0;
  const currentPoints = customer.loyaltyPoints ?? 0;
  const missingFields = missingProfileFields(customer);

  const customerSpendTimeline = purchases
    .filter((p) => p.status !== 'Cancelled')
    .slice()
    .reverse()
    .map((p) => ({ label: p.formattedDate, value: p.amount }));

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div>
          <button
            onClick={() => navigate('/admin/customers')}
            className="text-xs font-medium text-stone-500 hover:text-stone-800 flex items-center gap-1 mb-1.5 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Customers</span>
          </button>
          <div className="flex items-center gap-3">
            <PhotoEditor
              customer={customer}
              className="w-14 h-14 rounded-xl"
              textClassName="text-base"
              labels={{ take: 'Take photo', choose: 'Upload photo', remove: 'Remove photo' }}
              onUpload={async (blob) => {
                const updated = await customerService.uploadPhoto(customer.id, blob);
                setCustomer((prev) => ({ ...prev, photoUrl: updated.photoUrl }));
                showSuccess('Photo saved', 'The customer will be easier to recognise.');
              }}
              onRemove={async () => {
                await customerService.removePhoto(customer.id);
                setCustomer((prev) => ({ ...prev, photoUrl: null }));
              }}
              onError={(message) => showError('Photo', message)}
            />
            <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-semibold text-stone-900 tracking-tight flex items-center gap-1.5">
              {customer.name}
              {customer.isVerified && <VerifiedTick className="w-5 h-5" />}
            </h1>
            <span className="text-xs font-normal text-stone-500">({customer.phone || customer.mobile})</span>
            {customer.mobileVerified === false && (
              <span
                className="text-[11px] font-medium text-stone-500 bg-stone-100 border border-stone-200 rounded-md px-1.5 py-0.5"
                title="Purchases appear in the customer app once they sign in with this number."
              >
                Not on app yet
              </span>
            )}
            </div>
            <p className="text-[11px] mt-0.5 text-stone-500">
              {customer.isVerified
                ? <span className="text-[#1A8CD8] font-medium">Verified customer · uses the app and has bought at the store</span>
                : customer.mobileVerified
                  ? 'Not verified yet · becomes verified with their first purchase'
                  : 'Not verified yet · needs to sign in to the app and buy at the store'}
            </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={() => setAdjustModalOpen(true)}
            className="py-2 px-3 rounded-lg border border-stone-300 text-stone-700 text-xs font-medium hover:bg-stone-50 cursor-pointer transition-colors shadow-2xs"
          >
            Adjust Points
          </button>
          <button
            onClick={() => navigate(`/admin/purchases/new?customerId=${customer.id}`)}
            className="py-2 px-3.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Add Sale</span>
          </button>
        </div>
      </div>

      {/* Unified Open Metrics Strip */}
      <div className="bg-white rounded-xl border border-stone-200/80 divide-y sm:divide-y-0 sm:divide-x divide-stone-100 grid grid-cols-1 sm:grid-cols-3 shadow-2xs">
        <div className="p-4 sm:p-5">
          <span className="text-xs font-medium text-stone-500">Lifetime Spend</span>
          <div className="text-2xl font-semibold text-stone-900 tabular-nums mt-1">
            {formatINR(totalSpent)}
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <span className="text-xs font-medium text-stone-500">Invoices Billed</span>
          <div className="text-2xl font-semibold text-stone-900 tabular-nums mt-1">
            {customer.totalPurchases ?? 0}
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <span className="text-xs font-medium text-stone-500">Loyalty Balance</span>
          <div className="text-2xl font-semibold text-amber-700 tabular-nums mt-1">
            {currentPoints.toLocaleString('en-IN')} pts
          </div>
        </div>
      </div>

      {/* Customer Profile Details (filled by the customer in the app, or by the store here) */}
      <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-100 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-stone-900">Profile Details</h3>
            {missingFields.length > 0 && (
              <p className="text-xs text-amber-700 mt-0.5">Not filled yet: {missingFields.join(', ')}</p>
            )}
          </div>
          {!editingProfile && (
            <button
              onClick={() => setEditingProfile(true)}
              className="shrink-0 py-2 px-3 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
            >
              <Edit2 className="w-3.5 h-3.5 text-brand-700" />
              <span>{missingFields.length > 0 ? 'Fill Profile' : 'Edit Profile'}</span>
            </button>
          )}
        </div>
        {editingProfile ? (
          <CustomerProfileForm
            customer={customer}
            onCancel={() => setEditingProfile(false)}
            onSaved={(updated) => {
              setCustomer(updated);
              setEditingProfile(false);
            }}
          />
        ) : (
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4 p-5 text-xs">
          {[
            ['Email', customer.email],
            ['Date of Birth', formatCalendarDate(customer.dob)],
            ['Gender', GENDER_LABELS[customer.gender]],
            ['Marital Status', customer.isMarried === true ? 'Married' : customer.isMarried === false ? 'Not married' : customer.anniversaryDate ? 'Married' : null],
            ...(customer.isMarried === false ? [] : [['Anniversary', formatCalendarDate(customer.anniversaryDate)]]),
            ['Interest', customer.interest],
            ['Address', [customer.address, customer.city, customer.pincode].filter(Boolean).join(', ')],
          ].map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="font-medium text-stone-500">{label}</dt>
              <dd className={`mt-0.5 break-words ${value ? 'text-stone-900 font-medium' : 'text-stone-400'}`}>
                {value || '—'}
              </dd>
            </div>
          ))}
        </dl>
        )}
      </div>

      {/* Coupons (e.g. the new-customer offer) */}
      {coupons.length > 0 && (
        <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-100">
            <h3 className="text-sm font-semibold text-stone-900">Coupons</h3>
            <p className="text-xs text-stone-500 mt-0.5">Redeem on Add Sale by scanning the QR or typing the code</p>
          </div>
          <div className="divide-y divide-stone-100 text-xs">
            {coupons.map((c) => (
              <div key={c.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-semibold text-stone-900 tracking-wider">{c.campaignCode || c.code}</span>
                  <span className="ml-2 text-stone-600">{describeDiscount(c.discount)}</span>
                  {c.minBillAmount > 0 && <span className="ml-1 text-stone-400">· min bill {formatINR(c.minBillAmount)}</span>}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-stone-400">
                    {c.status === 'redeemed' ? `Used ${formatDate(c.redeemedAt)}` : `${c.status === 'expired' ? 'Expired' : 'Valid till'} ${formatDate(c.expiresAt)}`}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md border font-medium ${
                      c.status === 'active'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : c.status === 'redeemed'
                          ? 'bg-stone-100 text-stone-600 border-stone-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}
                  >
                    {c.status === 'active' ? 'Active' : c.status === 'redeemed' ? 'Used' : 'Expired'}
                  </span>
                  {c.purchaseId && (
                    <button
                      onClick={() => navigate(`/admin/purchases/${c.purchaseId}`)}
                      className="text-brand-700 hover:underline cursor-pointer"
                    >
                      View bill
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Spend Trajectory Chart */}
      <div className="bg-white rounded-xl p-5 border border-stone-200/80 shadow-2xs">
        <AreaLineChart
          data={customerSpendTimeline}
          title="Customer Sales Progression"
          subtitle="Spend trajectory over recent retail visits"
          height={200}
          accentColor="var(--color-brand-500)"
          timeframes={[]}
        />
      </div>

      {/* Linked Invoices (Clean Enterprise Data Sheet) */}
      <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-stone-900">Sales & Invoices</h3>
            <p className="text-xs text-stone-500 mt-0.5">Historical store transactions for this customer</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-stone-50/60 border-b border-stone-100 text-xs font-medium text-stone-500">
                <th className="py-2.5 px-5">Invoice #</th>
                <th className="py-2.5 px-4">Product</th>
                <th className="py-2.5 px-4">Amount</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 text-stone-700">
              {purchases.map((p) => (
                <tr key={p.id} className="hover:bg-stone-50/70 transition-colors">
                  <td className="py-3 px-5 font-mono text-xs font-medium text-brand-700">{p.invoiceNumber}</td>
                  <td className="py-3 px-4 font-normal text-stone-800">{p.product?.name}</td>
                  <td className="py-3 px-4 font-medium text-stone-900 tabular-nums">{formatINR(p.amount)}</td>
                  <td className="py-3 px-4 text-stone-500 font-normal">{p.formattedDate}</td>
                  <td className="py-3 px-5 text-right">
                    <button
                      onClick={() => navigate(`/admin/purchases/${p.id}`)}
                      className="py-1 px-2.5 rounded-md text-xs font-medium text-stone-700 hover:text-stone-900 hover:bg-stone-100 transition-colors cursor-pointer"
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Adjust Modal */}
      {adjustModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-xl max-w-sm w-full p-5 shadow-xl space-y-3">
            <h3 className="text-sm font-semibold text-stone-900">Adjust Points for {customer.name}</h3>

            <form onSubmit={handleAdjustSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustType('add')}
                  className={`py-1.5 px-3 rounded-lg font-medium border ${
                    adjustType === 'add' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white border-stone-200 text-stone-700'
                  }`}
                >
                  + Add
                </button>
                <button
                  type="button"
                  onClick={() => setAdjustType('deduct')}
                  className={`py-1.5 px-3 rounded-lg font-medium border ${
                    adjustType === 'deduct' ? 'bg-rose-600 text-white border-rose-600' : 'bg-white border-stone-200 text-stone-700'
                  }`}
                >
                  - Deduct
                </button>
              </div>

              <input
                type="number"
                value={adjustPoints}
                onChange={(e) => setAdjustPoints(e.target.value)}
                placeholder="Points"
                className="w-full px-3 py-2 bg-white border border-stone-300 rounded-lg font-medium text-stone-900 tabular-nums shadow-2xs"
              />

              <input
                type="text"
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="Reason"
                className="w-full px-3 py-2 bg-white border border-stone-300 rounded-lg text-stone-900 font-normal shadow-2xs"
              />

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustModalOpen(false)}
                  className="py-1.5 px-3 rounded-lg border border-stone-300 text-stone-700 font-medium hover:bg-stone-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjusting}
                  className="py-1.5 px-4 rounded-lg bg-brand-600 text-white font-medium hover:bg-brand-700 cursor-pointer"
                >
                  {adjusting ? 'Saving...' : 'Confirm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

