import { useState } from 'react';
import { customerService } from '../../../services/customerService';
import { PLACEHOLDER_NAME } from '../../../utils/customerProfile';
import { GENDER_LABELS } from '../../../utils/formatters';
import { toDateInputValue } from '../../../utils/purchaseDates';
import { useToast } from '../context/ToastContext';

const INTERESTS = ['Mobile', 'Accessories', 'Service'];

const toForm = (c) => ({
  name: c.name === PLACEHOLDER_NAME ? '' : c.name ?? '',
  email: c.email ?? '',
  dob: c.dob ?? '',
  gender: c.gender ?? '',
  // A saved anniversary means married (older profiles have no answer)
  isMarried: c.isMarried === true || (c.isMarried === null && c.anniversaryDate) ? 'yes' : c.isMarried === false ? 'no' : '',
  anniversaryDate: c.anniversaryDate ?? '',
  interest: c.interest ?? '',
  address: c.address ?? '',
  city: c.city ?? '',
  pincode: c.pincode ?? '',
});

const MARRIED = { yes: true, no: false, '': null };

const validate = (form, changed) => {
  const errors = {};
  const today = toDateInputValue();
  if ('name' in changed && changed.name.length < 2) errors.name = 'Name must be at least 2 characters';
  if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'Enter a valid email address';
  if (form.pincode && !/^[1-9]\d{5}$/.test(form.pincode)) errors.pincode = 'Enter a valid 6-digit pincode';
  if (form.dob > today) errors.dob = 'Date of birth cannot be in the future';
  if (form.isMarried === 'yes' && form.anniversaryDate > today) errors.anniversaryDate = 'Anniversary cannot be in the future';
  return errors;
};

/** Only what the admin changed, so details the customer edits in the app meanwhile are kept */
const changesIn = (form, initial) => {
  const changed = {};
  for (const key of Object.keys(form)) {
    const value = form[key].trim();
    if (value === initial[key].trim()) continue;
    changed[key] = key === 'isMarried' ? MARRIED[value] : value;
  }
  // Only married customers have an anniversary
  if (form.isMarried !== 'yes') {
    delete changed.anniversaryDate;
    if (initial.anniversaryDate) changed.anniversaryDate = '';
  }
  return changed;
};

const inputClass = (error) =>
  `w-full px-3 py-2 bg-white border rounded-lg text-stone-900 font-normal focus:outline-hidden focus:border-brand-600 ${
    error ? 'border-rose-300' : 'border-stone-300'
  }`;

const Field = ({ label, error, className = '', children }) => (
  <label className={`block ${className}`}>
    <span className="block font-medium text-stone-700 mb-1">{label}</span>
    {children}
    {error && <span className="block mt-1 text-[11px] text-rose-600">{error}</span>}
  </label>
);

/** Fill in / edit a customer's profile from the admin panel. */
export const CustomerProfileForm = ({ customer, onSaved, onCancel }) => {
  const { showSuccess, showError } = useToast();
  const [initial] = useState(() => toForm(customer));
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const setValue = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: '' }));
  };
  const bind = (field) => ({
    value: form[field],
    onChange: (e) => setValue(field, e.target.value),
    className: inputClass(errors[field]),
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    const changed = changesIn(form, initial);
    const found = validate(form, changed);
    if (Object.keys(found).length) {
      setErrors(found);
      return;
    }
    if (!Object.keys(changed).length) {
      onCancel();
      return;
    }
    setSaving(true);
    try {
      const updated = await customerService.updateCustomer(customer.id, changed);
      showSuccess('Profile saved', `${updated.name}'s details were updated.`);
      onSaved(updated);
    } catch (err) {
      const fieldErrors = {};
      (err.errors || []).forEach(({ field, message }) => {
        const key = String(field || '').split('.').pop();
        if (key in form && !fieldErrors[key]) fieldErrors[key] = message;
      });
      setErrors(fieldErrors);
      showError('Could not save', err.message || 'Unable to save the profile.');
    } finally {
      setSaving(false);
    }
  };

  const today = toDateInputValue();

  return (
    <form onSubmit={handleSubmit} noValidate className="p-5 space-y-4 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Field label="Full Name" error={errors.name}>
          <input type="text" name="name" maxLength={80} autoComplete="off" placeholder="Customer's name" {...bind('name')} />
        </Field>
        <Field label="Mobile Number (used to sign in)">
          <input
            type="text"
            value={customer.phone || customer.mobile}
            disabled
            className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg text-stone-500"
          />
        </Field>
        <Field label="Email" error={errors.email}>
          <input type="email" name="email" maxLength={254} autoComplete="off" placeholder="name@example.com" {...bind('email')} />
        </Field>
        <Field label="Date of Birth" error={errors.dob}>
          <input type="date" name="dob" min="1900-01-01" max={today} {...bind('dob')} />
        </Field>
        <Field label="Gender" error={errors.gender}>
          <select name="gender" {...bind('gender')}>
            <option value="">Not filled</option>
            {Object.entries(GENDER_LABELS).map(([id, label]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
        </Field>
        <Field label="Interest" error={errors.interest}>
          <select name="interest" {...bind('interest')}>
            {!initial.interest && <option value="">Not filled</option>}
            {INTERESTS.map((i) => (
              <option key={i} value={i}>{i}</option>
            ))}
          </select>
        </Field>
        <Field label="Married (optional)" error={errors.isMarried}>
          <select name="isMarried" {...bind('isMarried')}>
            <option value="">Not filled</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </Field>
        {form.isMarried === 'yes' && (
          <Field label="Anniversary (optional)" error={errors.anniversaryDate}>
            <input type="date" name="anniversaryDate" min="1900-01-01" max={today} {...bind('anniversaryDate')} />
          </Field>
        )}
        <Field label="Address" error={errors.address} className="sm:col-span-2 lg:col-span-3">
          <textarea name="address" rows={2} maxLength={250} placeholder="House / flat, street, area" {...bind('address')} />
        </Field>
        <Field label="City" error={errors.city}>
          <input type="text" name="city" maxLength={80} autoComplete="off" {...bind('city')} />
        </Field>
        <Field label="Pincode" error={errors.pincode}>
          <input
            type="text"
            name="pincode"
            inputMode="numeric"
            autoComplete="off"
            placeholder="6 digits"
            {...bind('pincode')}
            onChange={(e) => setValue('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
        </Field>
      </div>

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="py-2 px-3.5 rounded-lg border border-stone-300 text-stone-700 font-medium hover:bg-stone-50 cursor-pointer disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="py-2 px-4 rounded-lg bg-brand-600 text-white font-medium hover:bg-brand-700 cursor-pointer disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </div>
    </form>
  );
};
