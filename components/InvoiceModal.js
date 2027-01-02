import { Image, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import { Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold } from '@expo-google-fonts/poppins';
import { invoiceFromOrder } from '../utils/invoiceData';
import { formatCurrency } from '../utils/estimateUtils';
import { shareInvoicePdf } from './invoicePdf';
import { PaymentLogo, hasPaymentLogo } from './PaymentLogo';

// The invoice as a document: the PITWELL mark on top, who it's issued to and
// its number and date, the provider who issues it (the seller) and the vehicle,
// a table of every line by section (Labor, Parts & Materials, Recommended Labor,
// Recommended Parts, Additional Work & Parts, Fees), the totals, how it was paid,
// the warranty and a handwritten thank you. The numbers are invoiceFromOrder's,
// the same everywhere in the app. One component for every place that shows it.
// The same as the customer app's components/tracking/InvoiceModal (kept in step
// with it), so both sides see one invoice; its fonts load with it here.

const INK = '#001941';
const MUTED = '#5E646D';
const LINE = '#D9DEE5';

// The section names as the invoice reads them.
const SECTION_TITLES = { 'Additional Work': 'Additional Work & Parts' };

// Pure: a line's quantity and unit price. Labor priced by hours shows them
// ("0.5 hr", the rate); a part bought several times its count; else 1.
function unitsOf(item) {
  const hours = parseFloat(String(item.hours || '').replace(/[^\d.]/g, ''));
  const qty = Number(item.qty || item.quantity);
  const amount = Number(item.amount) || 0;
  if (Number.isFinite(hours) && hours > 0) return { qty: `${hours} hr`, unit: amount / hours };
  if (Number.isFinite(qty) && qty > 1) return { qty: String(qty), unit: amount / qty };
  return { qty: '1', unit: amount };
}

// "Auterio Demo Service" → "AD".
const initialsOf = (name) => String(name || 'P').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || 'P';

export default function InvoiceModal({ visible, order, onClose }) {
  useFonts({ Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold, GreatVibes: require('../assets/fonts/GreatVibes-Regular.ttf') });
  const invoice = invoiceFromOrder(order);
  if (!invoice) return null;
  const paid = invoice.status.tone === 'paid';
  const unpaid = invoice.status.tone === 'unpaid';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.overlay}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
        <View style={s.paper}>
          <View style={s.topBar}>
            {/* The same invoice as a PDF: save to Files, mail, print (invoicePdf.js). */}
            <TouchableOpacity style={s.pdfBtn} onPress={() => shareInvoicePdf(order)} accessibilityRole="button" accessibilityLabel="Download PDF">
              <Ionicons name="download-outline" size={17} color="#0053AD" />
              <Text style={s.pdfText}>Download PDF</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.closeBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={20} color={INK} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
            {/* The provider issues it: their monogram in a ring and their business name
                (no provider logos yet). PITWELL is only the platform, at the bottom. */}
            <View style={s.brand}>
              <View style={s.monogram}>
                <Text style={s.monogramText}>{initialsOf(invoice.from.name)}</Text>
              </View>
              <Text style={s.brandName}>{invoice.from.name || ''}</Text>
            </View>

            {/* Issued to / invoice number and date. */}
            <View style={s.headRow}>
              <View style={s.headCol}>
                <Text style={s.caption}>ISSUED TO:</Text>
                <Text style={s.text}>{invoice.to.name}</Text>
                {!!invoice.to.phone && <Text style={s.text}>{invoice.to.phone}</Text>}
                {!!invoice.to.email && <Text style={s.text}>{invoice.to.email}</Text>}
              </View>
              <View style={[s.headCol, s.right]}>
                <Text style={s.caption}>INVOICE NO:</Text>
                <Text style={s.textStrong}>#{invoice.number}</Text>
                {!!invoice.date && <Text style={s.text}>{invoice.date}</Text>}
              </View>
            </View>

            {/* The provider issues it (the seller); the vehicle and where the work was done. */}
            <View style={s.headRow}>
              <View style={s.headCol}>
                <Text style={s.caption}>FROM:</Text>
                <Text style={s.text}>{invoice.from.name}</Text>
                {!!invoice.from.phone && <Text style={s.text}>{invoice.from.phone}</Text>}
                {!!invoice.from.address && <Text style={s.text}>{invoice.from.address}</Text>}
              </View>
              {!!invoice.vehicle && (
                <View style={[s.headCol, s.right]}>
                  <Text style={s.caption}>VEHICLE:</Text>
                  {!!invoice.vehicle && <Text style={[s.text, s.rightText]}>{invoice.vehicle}</Text>}
                  {!!invoice.vin && <Text style={[s.text, s.rightText]}>VIN {invoice.vin}</Text>}
                </View>
              )}
            </View>

            {/* The table. */}
            <View style={s.tableHead}>
              <Text style={[s.th, s.colDesc]}>Description</Text>
              <Text style={[s.th, s.colUnit]}>Unit price</Text>
              <Text style={[s.th, s.colQty]}>Qty</Text>
              <Text style={[s.th, s.colTotal]}>Total</Text>
            </View>
            {invoice.sections.map(section => (
              <View key={section.title}>
                <Text style={s.sectionTitle}>{SECTION_TITLES[section.title] || section.title}</Text>
                {section.items.map((item, i) => {
                  if (item.included) {
                    return (
                      <View key={i} style={s.tr}>
                        <Leader label={String(item.label || '').replace(/\s*\(included\)$/i, '')} />
                        <Text style={[s.td, s.tdMuted, s.colRest]}>Included</Text>
                      </View>
                    );
                  }
                  const { qty, unit } = unitsOf(item);
                  return (
                    <View key={i} style={s.tr}>
                      <Leader label={item.label} />
                      <Text style={[s.td, s.colUnit]}>{formatCurrency(unit)}</Text>
                      <Text style={[s.td, s.colQty]}>{qty}</Text>
                      <Text style={[s.td, s.colTotal]}>{formatCurrency(Number(item.amount) || 0)}</Text>
                    </View>
                  );
                })}
              </View>
            ))}

            <View style={s.totalBar}>
              <Text style={s.totalBarLabel}>Total</Text>
              <Text style={s.totalBarValue}>{formatCurrency(invoice.subtotal)}</Text>
            </View>

            {/* Subtotal, tax, what was paid. */}
            <View style={s.sums}>
              <SumRow label="Subtotal" value={formatCurrency(invoice.subtotal)} />
              {invoice.minimumCharge != null && <SumRow label="Minimum charge" value={formatCurrency(invoice.minimumCharge)} />}
              <SumRow label={`Tax (${invoice.taxLabel})`} value={formatCurrency(invoice.tax)} />
              <SumRow label={paid ? 'Amount paid' : unpaid ? 'Amount due' : 'Total'} value={formatCurrency(invoice.total || 0)} strong />
            </View>

            {/* How it was paid, the warranty, and the thank you. */}
            <View style={s.footRow}>
              <View style={s.footCol}>
                <Text style={s.caption}>Payment</Text>
                {invoice.paymentLast4 && invoice.paymentLogos?.length && invoice.paymentLogos.every(hasPaymentLogo) ? (
                  <View style={s.payRow} accessibilityLabel={invoice.paymentMethod}>
                    {invoice.paymentLogos.map(id => <PaymentLogo key={id} id={id} height={id === 'amex' ? 18 : 12} maxWidth={56} />)}
                    <Text style={s.text}>••••{invoice.paymentLast4}{invoice.date && paid ? ` · ${invoice.date}` : ''}</Text>
                  </View>
                ) : (
                  <Text style={s.text}>{invoice.paymentMethod}{invoice.date && paid ? ` · ${invoice.date}` : ''}</Text>
                )}
                <Text style={[s.status, paid ? s.statusPaid : unpaid ? s.statusUnpaid : s.statusNone]}>{invoice.status.label}</Text>
                {!!invoice.warranty && (
                  <>
                    <Text style={[s.caption, s.captionGap]}>Warranty</Text>
                    <Text style={s.text}>{invoice.warranty}</Text>
                  </>
                )}
              </View>
              <Text style={s.thanks}>thank{'\n'}you</Text>
            </View>

            <View style={s.platform}>
              <Text style={s.fine}>Issued by {invoice.from.name}. Payment processed by</Text>
              <Image source={require('../assets/brand/pitwell_light.png')} style={s.platformLogo} resizeMode="contain" accessibilityLabel="PITWELL" />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// The line's name in the description column.
function Leader({ label }) {
  return <Text style={[s.td, s.colDesc]} numberOfLines={2}>{label}</Text>;
}

function SumRow({ label, value, strong }) {
  return (
    <View style={s.sumRow}>
      <Text style={[s.sumLabel, strong && s.sumStrong]}>{label}</Text>
      <Text style={[s.sumValue, strong && s.sumStrong]}>{value}</Text>
    </View>
  );
}

const body = 'Poppins_400Regular';
const medium = 'Poppins_500Medium';
const bold = 'Poppins_600SemiBold';

const s = StyleSheet.create({
  payRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  overlay: { flex: 1, justifyContent: 'flex-end', padding: 12, paddingBottom: Platform.OS === 'ios' ? 36 : 14, backgroundColor: 'rgba(0,0,0,0.55)' },
  paper: { height: '94%', borderRadius: 18, backgroundColor: '#FFFFFF', overflow: 'hidden' },
  topBar: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 },
  pdfBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 36, borderRadius: 18, backgroundColor: '#E8F1FB' },
  pdfText: { color: '#0053AD', fontFamily: 'Poppins_600SemiBold', fontSize: 13 },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2F5F9' },
  content: { paddingHorizontal: 24, paddingBottom: 30 },
  brand: { alignItems: 'center', marginTop: 2, marginBottom: 28 },
  monogram: { width: 76, height: 76, borderRadius: 38, borderWidth: 1, borderColor: INK, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  monogramText: { color: INK, fontFamily: 'GreatVibes', fontSize: 34, lineHeight: 40 },
  brandName: { color: INK, fontFamily: bold, fontSize: 13, textAlign: 'center' },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, marginBottom: 18 },
  headCol: { flex: 1, minWidth: 0 },
  right: { alignItems: 'flex-end' },
  rightText: { textAlign: 'right' },
  caption: { color: INK, fontFamily: bold, fontSize: 10, marginBottom: 4 },
  captionGap: { marginTop: 12 },
  text: { color: MUTED, fontFamily: body, fontSize: 11, lineHeight: 16 },
  textStrong: { color: INK, fontFamily: bold, fontSize: 11, lineHeight: 16 },
  tableHead: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderBottomWidth: 1, borderColor: LINE, paddingVertical: 10, marginTop: 6 },
  th: { color: INK, fontFamily: bold, fontSize: 9 },
  sectionTitle: { color: '#0053AD', fontFamily: bold, fontSize: 10, backgroundColor: '#F2F6FB', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, marginTop: 12, marginBottom: 3, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3 },
  td: { color: INK, fontFamily: body, fontSize: 11 },
  tdMuted: { color: MUTED, textAlign: 'right' },
  colDesc: { flex: 1.7, paddingRight: 6 },
  colUnit: { flex: 1, textAlign: 'center' },
  colQty: { flex: 0.6, textAlign: 'center' },
  colTotal: { flex: 1, textAlign: 'right' },
  colRest: { flex: 2.6 },
  totalBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderBottomWidth: 1, borderColor: LINE, paddingVertical: 11, marginTop: 14 },
  totalBarLabel: { color: INK, fontFamily: bold, fontSize: 10 },
  totalBarValue: { color: INK, fontFamily: bold, fontSize: 12 },
  sums: { alignSelf: 'flex-end', width: '62%', marginTop: 14 },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  sumLabel: { color: MUTED, fontFamily: body, fontSize: 11 },
  sumValue: { color: MUTED, fontFamily: body, fontSize: 11 },
  sumStrong: { color: INK, fontFamily: bold },
  footRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 30 },
  footCol: { flex: 1, minWidth: 0, paddingRight: 12 },
  status: { alignSelf: 'flex-start', fontFamily: bold, fontSize: 10, borderWidth: 1.5, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2, marginTop: 8, overflow: 'hidden' },
  statusPaid: { color: '#15803D', borderColor: '#15803D' },
  statusUnpaid: { color: '#DC2626', borderColor: '#DC2626' },
  statusNone: { color: MUTED, borderColor: MUTED },
  thanks: { color: INK, fontFamily: 'GreatVibes', fontSize: 40, lineHeight: 42, textAlign: 'right', transform: [{ rotate: '-8deg' }] },
  platform: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 5, marginTop: 26 },
  platformLogo: { width: 64, height: 11 },
  fine: { color: '#9AA3AE', fontFamily: body, fontSize: 9, textAlign: 'center' },
});
