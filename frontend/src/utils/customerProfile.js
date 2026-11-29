// Sundhamata Mobile - which profile details a customer still has to fill

// Given to customers billed with just a mobile number (see backend coupon.service.js)
export const PLACEHOLDER_NAME = 'Customer';

// Same details as a "100% complete" profile in the customer app
const REQUIRED_FIELDS = [
  ['name', 'Name'],
  ['email', 'Email'],
  ['dob', 'Date of Birth'],
  ['gender', 'Gender'],
  ['address', 'Address'],
  ['city', 'City'],
  ['pincode', 'Pincode'],
];

/** Labels of the profile details this customer has not filled yet */
export const missingProfileFields = (customer) =>
  REQUIRED_FIELDS.filter(([key]) => !customer[key] || (key === 'name' && customer.name === PLACEHOLDER_NAME)).map(
    ([, label]) => label
  );
