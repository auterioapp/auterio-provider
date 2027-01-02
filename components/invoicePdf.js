import { Alert } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { Asset } from 'expo-asset';
import { invoiceFromOrder } from '../utils/invoiceData';
import { formatCurrency } from '../utils/estimateUtils';

// The invoice as a PDF on a US Letter page, made on the phone (expo-print) from the
// same numbers as the invoice screen (invoiceFromOrder), then the share sheet:
// save to Files, mail it, print it. The layout follows InvoiceModal: the provider's
// monogram and name on top (they issue it), Issued to / Invoice no, From / Vehicle,
// a table by section with unit price and quantity, the totals, payment, warranty,
// a handwritten thank you, and PITWELL as the platform at the bottom.
// The same as the customer app's components/tracking/invoicePdf (kept in step with it).

const SECTION_TITLES = { 'Additional Work': 'Additional Work & Parts' };

const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const initialsOf = (name) => String(name || 'P').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || 'P';

// Pure: a line's quantity and unit price (as on the invoice screen).
function unitsOf(item) {
  const hours = parseFloat(String(item.hours || '').replace(/[^\d.]/g, ''));
  const qty = Number(item.qty || item.quantity);
  const amount = Number(item.amount) || 0;
  if (Number.isFinite(hours) && hours > 0) return { qty: `${hours} hr`, unit: amount / hours };
  if (Number.isFinite(qty) && qty > 1) return { qty: String(qty), unit: amount / qty };
  return { qty: '1', unit: amount };
}

// Payment brands' logos (the user's files, assets/payments) for the Payment block.
const PAY_LOGOS = {
  visa: require('../assets/payments/visa.png'),
  mastercard: require('../assets/payments/mastercard.png'),
  amex: require('../assets/payments/amex.png'),
  discover: require('../assets/payments/discover.png'),
  diners: require('../assets/payments/diners.png'),
  jcb: require('../assets/payments/jcb.png'),
  unionpay: require('../assets/payments/unionpay.png'),
  apple_pay: require('../assets/payments/apple-pay.png'),
  google_pay: require('../assets/payments/google-pay.png'),
};

// A bundled file (font, logo) as a data URI, so the page needs no network.
async function dataUri(moduleId, mime) {
  const asset = Asset.fromModule(moduleId);
  await asset.downloadAsync();
  const base64 = await FileSystem.readAsStringAsync(asset.localUri || asset.uri, { encoding: FileSystem.EncodingType.Base64 });
  return `data:${mime};base64,${base64}`;
}

// Pure: the page's HTML for an invoice (invoiceFromOrder) and the embedded files.
export function invoiceHtml(invoice, files = {}) {
  const paid = invoice.status.tone === 'paid';
  const unpaid = invoice.status.tone === 'unpaid';
  const rows = invoice.sections.map(section => {
    const lines = section.items.map(item => {
      if (item.included) {
        return `<tr><td class="desc">${esc(String(item.label || '').replace(/\s*\(included\)$/i, ''))}</td><td colspan="3" class="r muted">Included</td></tr>`;
      }
      const { qty, unit } = unitsOf(item);
      return `<tr><td class="desc">${esc(item.label)}</td><td class="c">${esc(formatCurrency(unit))}</td><td class="c">${esc(qty)}</td><td class="r">${esc(formatCurrency(Number(item.amount) || 0))}</td></tr>`;
    }).join('');
    return `<tr class="section"><td colspan="4"><span>${esc(SECTION_TITLES[section.title] || section.title)}</span></td></tr>${lines}`;
  }).join('');
  const font = (name, uri) => (uri ? `@font-face { font-family: '${name}'; src: url('${uri}') format('truetype'); }` : '');

  return `<!doctype html><html><head><meta charset="utf-8" />
<style>
${font('Poppins', files.poppins)}
${font('PoppinsSemi', files.poppinsSemi)}
${font('GreatVibes', files.greatVibes)}
/* Every page keeps a margin top and bottom, also where a long invoice breaks. */
@page { size: letter; margin: 40px 0 36px; }
* { box-sizing: border-box; }
body { margin: 0; padding: 0 56px; font-family: 'Poppins', -apple-system, Helvetica, Arial, sans-serif; color: #5E646D; font-size: 11px; line-height: 1.55; }
.cap { font-family: 'PoppinsSemi', 'Poppins', sans-serif; color: #001941; font-size: 10px; margin-bottom: 4px; }
.strong { font-family: 'PoppinsSemi', 'Poppins', sans-serif; color: #001941; }
.brand { text-align: center; margin-bottom: 22px; }
.ring { width: 70px; height: 70px; border: 1px solid #001941; border-radius: 50%; margin: 0 auto 8px; display: flex; align-items: center; justify-content: center; font-family: 'GreatVibes', cursive; font-size: 32px; color: #001941; }
.brand-name { font-family: 'PoppinsSemi', 'Poppins', sans-serif; color: #001941; font-size: 15px; }
.row { display: flex; justify-content: space-between; gap: 24px; margin-bottom: 14px; }
.row .right { text-align: right; }
table { width: 100%; border-collapse: collapse; margin-top: 8px; }
th { font-family: 'PoppinsSemi', 'Poppins', sans-serif; color: #001941; font-size: 10px; font-weight: normal; padding: 8px 0; border-top: 1px solid #C9D0D9; border-bottom: 1px solid #C9D0D9; }
td { padding: 3px 0; color: #001941; vertical-align: bottom; }
tr.section td { font-family: 'PoppinsSemi', 'Poppins', sans-serif; font-size: 10px; padding: 0; color: #0053AD; }
tr.section td span { display: block; background: #F2F6FB; border-radius: 4px; padding: 3px 8px; margin: 9px 0 2px; }
.desc { width: 46%; padding-left: 10px; }
.c { text-align: center; }
.r { text-align: right; padding-right: 2px; }
.muted { color: #5E646D; }
th.desc { text-align: left; padding-left: 0; }
.total { display: flex; justify-content: space-between; border-top: 1px solid #C9D0D9; border-bottom: 1px solid #C9D0D9; padding: 9px 0; margin-top: 12px; }
.sums { width: 44%; margin: 10px 0 0 auto; }
.sums div { display: flex; justify-content: space-between; padding: 2px 0; }
.foot { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 24px; }
.status { display: inline-block; font-family: 'PoppinsSemi', 'Poppins', sans-serif; font-size: 10px; border: 1.5px solid; border-radius: 6px; padding: 1px 8px; margin-top: 8px; }
.paid { color: #15803D; } .unpaid { color: #DC2626; } .none { color: #5E646D; }
.thanks { font-family: 'GreatVibes', cursive; color: #001941; font-size: 42px; line-height: 0.95; text-align: right; transform: rotate(-8deg); padding-right: 12px; }
.platform { text-align: center; color: #9AA3AE; font-size: 9px; margin-top: 22px; }
/* A line, the totals and the payment block never split across pages; a section's
   name stays with its first line. */
tr, .total, .sums, .foot, .platform { break-inside: avoid; page-break-inside: avoid; }
tr.section { break-after: avoid; page-break-after: avoid; }
.paylogo { height: 12px; vertical-align: middle; margin-right: 5px; }
.paylogo.amex { height: 18px; }
.platform img { height: 10px; vertical-align: middle; margin-left: 4px; }
</style></head><body>
<div class="brand">
  <div class="ring">${esc(initialsOf(invoice.from.name))}</div>
  <div class="brand-name">${esc(invoice.from.name || '')}</div>
</div>
<div class="row">
  <div><div class="cap">ISSUED TO:</div>${esc(invoice.to.name)}<br/>${invoice.to.phone ? `${esc(invoice.to.phone)}<br/>` : ''}${invoice.to.email ? esc(invoice.to.email) : ''}</div>
  <div class="right"><div class="cap">INVOICE NO:</div><span class="strong">#${esc(invoice.number)}</span><br/>${esc(invoice.date || '')}</div>
</div>
<div class="row">
  <div><div class="cap">FROM:</div>${esc(invoice.from.name)}${invoice.from.phone ? `<br/>${esc(invoice.from.phone)}` : ''}${invoice.from.address ? `<br/>${esc(invoice.from.address)}` : ''}</div>
  ${invoice.vehicle ? `<div class="right"><div class="cap">VEHICLE:</div>${esc(invoice.vehicle)}${invoice.vin ? `<br/>VIN ${esc(invoice.vin)}` : ''}</div>` : ''}
</div>
<table>
  <thead><tr><th class="desc">Description</th><th class="c">Unit price</th><th class="c">Qty</th><th class="r">Total</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
<div class="total"><span class="cap" style="margin:0">Total</span><span class="strong">${esc(formatCurrency(invoice.subtotal))}</span></div>
<div class="sums">
  <div><span>Subtotal</span><span>${esc(formatCurrency(invoice.subtotal))}</span></div>
  ${invoice.minimumCharge != null ? `<div><span>Minimum charge</span><span>${esc(formatCurrency(invoice.minimumCharge))}</span></div>` : ''}
  <div><span>Tax (${esc(invoice.taxLabel)})</span><span>${esc(formatCurrency(invoice.tax))}</span></div>
  <div class="strong"><span>${paid ? 'Amount paid' : unpaid ? 'Amount due' : 'Total'}</span><span>${esc(formatCurrency(invoice.total || 0))}</span></div>
</div>
<div class="foot">
  <div>
    <div class="cap">Payment</div>${payLogos(invoice, files) || esc(invoice.paymentMethod)}${invoice.date && paid ? ` · ${esc(invoice.date)}` : ''}<br/>
    <span class="status ${paid ? 'paid' : unpaid ? 'unpaid' : 'none'}">${esc(invoice.status.label)}</span>
    ${invoice.warranty ? `<div class="cap" style="margin-top:14px">Warranty</div>${esc(invoice.warranty)}` : ''}
  </div>
  <div class="thanks">thank<br/>you</div>
</div>
<div class="platform">Issued by ${esc(invoice.from.name)}. Payment processed by ${files.logo ? `<img src="${files.logo}" />` : 'PITWELL'}</div>
</body></html>`;
}

// "[Apple Pay] [Visa] ••••4242" when every logo loaded; otherwise the text line.
function payLogos(invoice, files) {
  const ids = invoice.paymentLogos || [];
  if (!ids.length || !invoice.paymentLast4 || ids.some(id => !files.pay?.[id])) return '';
  return ids.map(id => `<img class="paylogo${id === 'amex' ? ' amex' : ''}" src="${files.pay[id]}" />`).join('') + `••••${esc(invoice.paymentLast4)}`;
}

// Makes the PDF and opens the share sheet. False when there's no invoice or it failed.
export async function shareInvoicePdf(order) {
  const invoice = invoiceFromOrder(order);
  if (!invoice) return false;
  try {
    const files = { pay: {} };
    await Promise.all([
      ...(invoice.paymentLogos || []).filter(id => PAY_LOGOS[id]).map(id => dataUri(PAY_LOGOS[id], 'image/png').then(v => { files.pay[id] = v; }).catch(() => {})),
      dataUri(require('@expo-google-fonts/poppins/400Regular/Poppins_400Regular.ttf'), 'font/ttf').then(v => { files.poppins = v; }).catch(() => {}),
      dataUri(require('@expo-google-fonts/poppins/600SemiBold/Poppins_600SemiBold.ttf'), 'font/ttf').then(v => { files.poppinsSemi = v; }).catch(() => {}),
      dataUri(require('../assets/fonts/GreatVibes-Regular.ttf'), 'font/ttf').then(v => { files.greatVibes = v; }).catch(() => {}),
      dataUri(require('../assets/brand/pitwell_light.png'), 'image/png').then(v => { files.logo = v; }).catch(() => {}),
    ]);
    const { uri } = await Print.printToFileAsync({ html: invoiceHtml(invoice, files), width: 612, height: 792 });
    // A readable file name: "Invoice INV-613640.pdf".
    const named = `${FileSystem.cacheDirectory}Invoice ${invoice.number}.pdf`;
    await FileSystem.deleteAsync(named, { idempotent: true }).catch(() => {});
    await FileSystem.moveAsync({ from: uri, to: named });
    if (!(await Sharing.isAvailableAsync())) {
      Alert.alert('Invoice saved', 'Sharing isn\'t available on this device.');
      return false;
    }
    await Sharing.shareAsync(named, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: `Invoice ${invoice.number}` });
    return true;
  } catch (error) {
    console.log('Invoice PDF error:', error?.message || error);
    Alert.alert('Couldn\'t make the PDF', 'Please try again.');
    return false;
  }
}
