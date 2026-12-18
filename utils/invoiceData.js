// The invoice's numbers from an order, the same as the customer app's
// components/tracking/invoiceData.js (kept in step with it): the provider's
// Payment Summary and the customer's add up the same way.

// Paid / Unpaid / Not Charged Yet, and what the total is called.
const paymentBadge = (order) => {
  const status = order?.payment?.status;
  if (status === 'payment_failed') return { label: 'Unpaid', tone: 'unpaid', totalLabel: 'Total Due', icon: 'alert-circle', color: '#DC2626' };
  if (status === 'voided') return { label: 'No Charge', tone: 'none', totalLabel: 'Total', icon: 'remove-circle-outline', color: '#5E646D' };
  // Held or saved, not charged yet (the job isn't done).
  if (['authorized', 'card_saved', 'awaiting_payment'].includes(status)) return { label: 'Not Charged Yet', tone: 'none', totalLabel: 'Total', icon: 'time-outline', color: '#5E646D' };
  return { label: 'Paid', tone: 'paid', totalLabel: 'Total Paid', icon: 'checkmark-circle', color: '#16A34A' };
};

// The rate the order's estimate was priced with (backend routes/orderMoney.js
// orderTaxRate); estimates from before it was stored were priced at 6.75%.
const PRE_RATE_ESTIMATE_TAX = 0.0675;
const taxRateOf = (estimate) => (Number.isFinite(estimate?.taxRate) ? estimate.taxRate : PRE_RATE_ESTIMATE_TAX);
// "10.25%" from 0.1025.
const taxRateLabel = (rate) => `${Number((rate * 100).toFixed(3))}%`;
const round2 = (n) => Math.round(n * 100) / 100;
const list = (value) => (Array.isArray(value) ? value : []);
const amountOf = (items) => items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

const BRAND_LABELS = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', discover: 'Discover', jcb: 'JCB', diners: 'Diners Club', unionpay: 'UnionPay' };
const WALLET_LABELS = { apple_pay: 'Apple Pay', google_pay: 'Google Pay' };
const PAYMENT_METHOD_LABELS = { apple: 'Apple Pay', google: 'Google Pay', paypal: 'PayPal', efs: 'EFS', comcheck: 'Comcheck', fleet: 'Fleet One', tchek: 'T-Chek' };

// "90-day / 4,000-mile warranty on parts and labor", or null when the provider gave none.
function warrantyLine(warranty) {
  if (!warranty || (!warranty.days && !warranty.miles)) return null;
  const parts = [
    warranty.days ? (warranty.days === 365 ? '1-year' : `${warranty.days}-day`) : null,
    warranty.miles ? `${Number(warranty.miles).toLocaleString('en-US')}-mile` : null,
  ].filter(Boolean);
  return `${parts.join(' / ')} warranty on parts and labor`;
}

function formatPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  const d = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (d.length !== 10) return raw || '';
  return `+1 (${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

// The order's short number (server order.number); older orders without one
// use the end of their id. Null when there's neither.
function orderNumber(order) {
  const id = order?.id || order?._id;
  return order?.number || (id ? String(id).slice(-5).toUpperCase() : null);
}

// Pure: everything the invoice shows, from the order alone — the approved estimate,
// the extra work the customer approved and the server's final total. Nothing is
// made up: a section without lines isn't shown, and the total is what the server
// charged (payment.finalTotal) or would charge (approved estimate + taxed extras).
function invoiceFromOrder(order) {
  if (!order) return null;
  const context = order.orderContext || {};
  const estimate = order.invoice || context.estimate || {};
  const approveOptional = context.approveOptional === true;
  // The provider app keeps them on the job too (App normalizeOrderToJob).
  const additions = list(context.additionalApprovals?.length ? context.additionalApprovals : order.additionalApprovals)
    .filter(item => item.status === 'approved')
    .map(item => ({ ...item, label: item.label || item.title || item.name || 'Additional work' }));
  const additionsSubtotal = round2(amountOf(additions));
  const additionsTax = round2(additionsSubtotal * taxRateOf(estimate));

  const sections = [
    { title: 'Labor', items: list(estimate.laborItems || estimate.labor) },
    { title: 'Parts & Materials', items: list(estimate.partsItems || estimate.parts) },
    { title: 'Fees', items: list(estimate.fees) },
    { title: 'Recommended Labor', items: approveOptional ? list(estimate.optionalLabor) : [] },
    { title: 'Recommended Parts', items: approveOptional ? list(estimate.optionalParts) : [] },
    { title: 'Additional Work', items: additions },
  ].filter(section => section.items.length > 0);

  // A cancelled order that was charged (the service call fee: backend
  // payments.cancellationFee) bills only that fee, not an estimate nobody approved.
  const feeOnly = order.status === 'cancelled' && Number(order.payment?.finalTotal) > 0;
  const feeTotal = feeOnly ? round2(Number(order.payment.finalTotal)) : null;

  const subtotal = round2((Number(estimate.subtotal) || 0) + (approveOptional ? Number(estimate.optionalSubtotal) || 0 : 0) + additionsSubtotal);
  const tax = round2((Number(estimate.tax) || 0) + (approveOptional ? Number(estimate.optionalTax) || 0 : 0) + additionsTax);
  const approvedTotal = Number.isFinite(context.approvedTotal) ? context.approvedTotal : null;
  const total = order.payment?.finalTotal
    ?? (approvedTotal != null ? round2(approvedTotal + additionsSubtotal + additionsTax) : (Number(estimate.total) || null));

  const accepted = list(estimate.laborItems).find(item => item.id === 'base-accepted-price');
  const vehicle = order.vehicle || {};
  const vin = vehicle.vin && vehicle.vin !== 'Not added' ? vehicle.vin : null;
  const payment = order.payment || {};
  const completedAt = order.completedAt ? new Date(order.completedAt) : null;

  return {
    number: `INV-${orderNumber(order) || '00000'}`,
    date: completedAt && !isNaN(completedAt.getTime())
      ? completedAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : null,
    // The work done (the estimate's accepted line, "Tire Change"), else the problem.
    service: accepted?.label || order.service?.issueName || order.issue?.name || order.service?.type || 'Service',
    vehicle: [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') || null,
    vin,
    address: order.pickup?.address || null,
    // The provider issues it: their business name, phone and address (order.provider.address).
    from: { name: order.provider?.name || order.providerInfo?.name || 'Provider', phone: formatPhone(order.provider?.phone), address: order.provider?.address || null },
    to: { name: order.customer?.name || 'Customer', phone: formatPhone(order.customer?.phone), email: order.customer?.email || null },
    sections: feeOnly ? [{ title: 'Fees', items: [{ label: 'Service call fee', amount: feeTotal }] }] : sections,
    subtotal: feeOnly ? feeTotal : subtotal,
    tax: feeOnly ? 0 : tax,
    taxLabel: feeOnly ? '0%' : taxRateLabel(taxRateOf(estimate)),
    minimumCharge: !feeOnly && estimate.minimumApplied ? estimate.minimumCharge : null,
    total: feeOnly ? feeTotal : total,
    status: paymentBadge(order),
    // The card that paid (the server writes it at payment): "Visa ••••4242", or
    // "Apple Pay · Visa ••••4242"; older orders without it read "Card on file".
    paymentMethod: payment.brand && payment.last4
      ? [WALLET_LABELS[payment.wallet], `${BRAND_LABELS[payment.brand] || `${payment.brand.charAt(0).toUpperCase()}${payment.brand.slice(1)}`} ••••${payment.last4}`].filter(Boolean).join(' · ')
      : PAYMENT_METHOD_LABELS[payment.method] || 'Card on file',
    warranty: warrantyLine(context.serviceDetails?.warranty),
  };
}

export { invoiceFromOrder, orderNumber, paymentBadge, warrantyLine };
