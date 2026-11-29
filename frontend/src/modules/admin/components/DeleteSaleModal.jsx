import { useState } from 'react';
import { adminPurchaseService } from '../../../services/adminPurchaseService';
import { useToast } from '../context/ToastContext';
import { ConfirmationModal } from './ConfirmationModal';

const points = (n) => `${n.toLocaleString('en-IN')} points`;

/** What deleting the bill changed for the customer, e.g. "200 points taken back · coupon given back" */
const describeResult = ({ loyalty, couponRestored }) =>
  [
    loyalty.pointsReversed > 0 && `${points(loyalty.pointsReversed)} taken back`,
    loyalty.reversalShortfall > 0 && `${points(loyalty.reversalShortfall)} could not be taken back (already used)`,
    loyalty.pointsRefunded > 0 && `${points(loyalty.pointsRefunded)} returned to the customer`,
    couponRestored && 'coupon given back',
  ]
    .filter(Boolean)
    .join(' · ');

/**
 * Confirms and permanently deletes the whole bill `purchase` is on.
 * @param {{ purchase: object|null, onClose: () => void, onDeleted: () => void }} props open while `purchase` is set
 */
export const DeleteSaleModal = ({ purchase, onClose, onDeleted }) => {
  const { showSuccess, showError } = useToast();
  const [deleting, setDeleting] = useState(false);

  if (!purchase) return null;

  const itemCount = purchase.order?.lineCount ?? 1;

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const result = await adminPurchaseService.deletePurchase(purchase.id);
      showSuccess(`Bill ${result.invoiceNumber} deleted`, describeResult(result) || 'The bill was removed.');
      onDeleted();
    } catch (err) {
      showError('Could not delete', err.message || 'Unable to delete this bill.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <ConfirmationModal
      isOpen
      onClose={onClose}
      onConfirm={handleDelete}
      title={`Delete bill ${purchase.invoiceNumber}?`}
      message={`${
        itemCount > 1 ? `All ${itemCount} products on this bill` : 'This bill'
      } will be permanently deleted from the admin panel, the reports and the customer's app, with any bill file and photos. If it isn't cancelled yet, points it earned are taken back (as far as the customer's balance allows), and points or a coupon used on it are returned. This cannot be undone. To keep a record, use Cancel instead.`}
      confirmText="Delete Bill"
      cancelText="Keep Bill"
      type="danger"
      isLoading={deleting}
    />
  );
};
