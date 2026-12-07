import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import OrderPhotos from './OrderPhotos';
import EvidencePhoto from './EvidencePhoto';
import { invoiceFromOrder } from '../utils/invoiceData';
import { summaryLine } from '../utils/intakeSummary';

// A finished job, step by step, as the customer sees it in their Service Details
// (customer app screens/OrdersScreen.js), worded for the provider: what the
// customer reported, then Arrived (photos), Inspection (notes, the reading,
// the checks), Work (work and parts, what was added on the spot marked Added with
// its photo) and Completed (your notes, the photos after the work, the note left
// for the customer), each with its time. A step without data isn't shown.
const timeOf = (value) => {
  const d = value ? new Date(value) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : null;
};

function Block({ icon, title, children }) {
  return (
    <View style={styles.block}>
      <View style={styles.blockHead}>
        <Ionicons name={icon} size={18} color="#001941" />
        <Text style={styles.blockTitle}>{title}</Text>
      </View>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

function Row({ row, orderId }) {
  return (
    <View style={styles.line}>
      <View style={styles.check}>
        <Text style={styles.checkText}>{row.label}{Number(row.qty) > 1 ? ` × ${row.qty}` : ''}</Text>
      </View>
      {!!row.evidencePhotoId && (
        <View style={styles.evidence}><EvidencePhoto orderId={orderId} photoId={row.evidencePhotoId} size={56} /></View>
      )}
    </View>
  );
}

export default function ServiceTimeline({ job }) {
  // The photos the customer added to the request (shown with what they reported).
  const [customerPhotos, setCustomerPhotos] = useState(0);
  const o = job || {};
  const orderId = o.id || o._id;
  const sd = o.orderContext?.serviceDetails || {};
  const diag = sd.diagnosisResults || {};
  const intake = o.service?.diagnosticInfo || {};
  // The customer's note goes last in Reported Issue ("No note provided" without one;
  // the app fills that in on the job, App normalizeOrderToJob).
  const rawNote = o.orderContext?.customerNote || o.customerNote || '';
  const customerNote = rawNote && rawNote !== 'No note provided' ? rawNote : null;
  const reported = [
    intake.intakeAnswers?.tire_positions && [intake.intakeAnswers.tire_positions, intake.intakeAnswers.tire_size].filter(Boolean).join(' · '),
    ...(intake.intakeQuestions || [])
      .filter(q => q?.answer && (!Array.isArray(q.answer) || q.answer.length))
      .map(q => summaryLine(q.question || q.label, Array.isArray(q.answer) ? q.answer.join(', ') : String(q.answer))),
  ].filter(Boolean);
  // The problem asked for ("Flat Tire"), first in Reported Issue.
  const reportedProblem = o.service?.issueName || o.issue?.name || null;
  const checks = Array.isArray(diag.checks) ? diag.checks : [];
  // The reading with its name; a bare number (older orders) could be volts, PSI or gallons.
  const metric = diag.metric?.label && diag.metric?.value ? diag.metric : null;
  const hasDiagnosis = !!(diag.diagnosisNotes || metric || checks.length);
  const invoice = invoiceFromOrder(o);
  const section = (title) => invoice?.sections.find(s => s.title === title)?.items || [];
  // Everything from the estimate, the recommended lines the customer approved included.
  const laborLabels = [...section('Labor'), ...section('Recommended Labor')].map(item => item.label).filter(Boolean);
  const work = laborLabels.length ? laborLabels : (sd.servicesPerformed || []);
  const parts = [...section('Parts & Materials'), ...section('Recommended Parts')];
  const extras = section('Additional Work');
  // Same parts once, with how many ("Tire Plug Kit × 2").
  const mergeParts = (items) => {
    const byName = new Map();
    for (const item of items) {
      const label = item.label;
      if (!label) continue;
      const key = String(label).trim().toLowerCase();
      const qty = Number(item.qty || item.quantity) || 1;
      const row = byName.get(key);
      if (row) row.qty += qty; else byName.set(key, { label, qty });
    }
    return [...byName.values()];
  };
  // WORK and PARTS: what the estimate covered; then ADDED DURING THE JOB: what was
  // added on the spot, each with its photo.
  const workRows = work.map(label => ({ label }));
  const partRows = mergeParts(parts);
  const addedRows = extras.map(item => ({ ...item, qty: item.type === 'part' ? item.qty : null }));

  const steps = [
    o.arrivedAt && { key: 'arrived', title: 'Arrived', time: timeOf(o.arrivedAt), body: (
      <>
        {/* The note written on arrival, with the photos taken then. */}
        {!!o.arrival?.notes && <Text style={styles.text}>{o.arrival.notes}</Text>}
        <OrderPhotos orderId={orderId} kind="arrival" bare />
      </>
    ) },
    hasDiagnosis && { key: 'inspection', title: 'Inspection', time: timeOf(o.estimateSentAt || o.orderContext?.estimateSentAt), body: (
      <>
        {!!diag.diagnosisNotes && <Text style={styles.text}>{diag.diagnosisNotes}</Text>}
        {(metric || checks.length > 0) && (
          <View style={styles.table}>
            {[...(metric ? [{ key: 'metric', label: metric.label, value: [metric.value, metric.unit].filter(Boolean).join(' ') }] : []), ...checks].map((row, k) => (
              <View key={row.key || k} style={[styles.tableRow, k > 0 && styles.rowBorder]}>
                <Text style={styles.tableLabel}>{row.label}</Text>
                <Text style={styles.tableValue}>{row.value}</Text>
              </View>
            ))}
          </View>
        )}
      </>
    ) },
    (workRows.length > 0 || partRows.length > 0 || addedRows.length > 0) && { key: 'work', title: 'Work', time: timeOf(o.startedAt || o.estimateApprovedAt), body: (
      <>
        {workRows.length > 0 && <Text style={styles.caption}>WORK</Text>}
        {workRows.map((row, n) => <Row key={`w${n}`} row={row} orderId={orderId} />)}
        {partRows.length > 0 && <Text style={[styles.caption, workRows.length > 0 && styles.partsStart]}>PARTS</Text>}
        {partRows.map((row, n) => <Row key={`p${n}`} row={row} orderId={orderId} />)}
        {addedRows.length > 0 && (
          <>
            <Text style={[styles.caption, (workRows.length > 0 || partRows.length > 0) && styles.partsStart]}>ADDED DURING THE JOB</Text>
            {addedRows.map((row, n) => <Row key={`a${n}`} row={row} orderId={orderId} />)}
            <View style={[styles.approved, styles.approvedTop]}>
              <Ionicons name="checkmark-circle" size={16} color="#16A34A" />
              <Text style={styles.approvedText}>Approved by the customer</Text>
            </View>
          </>
        )}
      </>
    ) },
    o.completedAt && { key: 'completed', title: 'Completed', time: timeOf(o.completedAt), body: (
      <>
        <Text style={styles.caption}>YOUR NOTES</Text>
        {sd.providerNotes
          ? <Text style={styles.text}>{sd.providerNotes}</Text>
          : <Text style={styles.muted}>No notes</Text>}
        <OrderPhotos orderId={orderId} kind="work" bare />
        {!!sd.noteForCustomer && (
          <View style={styles.noteBox}>
            <Text style={styles.caption}>NOTE TO THE CUSTOMER</Text>
            <Text style={styles.text}>{sd.noteForCustomer}</Text>
          </View>
        )}
      </>
    ) },
  ].filter(Boolean);

  return (
    <>
      {/* What the customer reported: their words and answers, and their photos. The
          photos load inside it, so it stays hidden until there's something to show. */}
      <View style={reportedProblem || reported.length > 0 || customerPhotos > 0 ? null : styles.hidden}>
        <Block icon="document-text-outline" title="Reported Issue">
          {!!reportedProblem && <Text style={styles.problem}>{reportedProblem}</Text>}
          {reported.map((line, k) => <Text key={k} style={styles.text}>{line}</Text>)}
          <OrderPhotos orderId={orderId} bare onCount={setCustomerPhotos} />
          <View style={styles.noteLine}>
            {customerNote
              ? <Text style={styles.text}>{customerNote}</Text>
              : <Text style={styles.muted}>No note provided</Text>}
          </View>
        </Block>
      </View>
      {steps.length > 0 ? (
        <View style={styles.timeline}>
          {steps.map((step, n) => (
            <View key={step.key} style={styles.step}>
              {/* The dot, and the line down to the next step. */}
              <View style={styles.rail}>
                <View style={[styles.dot, step.key === 'completed' && styles.dotDone]} />
                {n < steps.length - 1 && <View style={styles.railLine} />}
              </View>
              <View style={styles.stepBody}>
                <Text style={styles.stepTitle}>
                  {step.title}{!!step.time && <Text style={styles.stepTime}>{`  ·  ${step.time}`}</Text>}
                </Text>
                {step.body}
              </View>
            </View>
          ))}
        </View>
      ) : !reportedProblem && !reported.length && !customerPhotos && (
        <Text style={styles.empty}>No service details for this job</Text>
      )}
    </>
  );
}

// As the customer app's sd2 styles (screens/orders/ordersStyles.js).
const styles = StyleSheet.create({
  block: { marginTop: 8, marginBottom: 10 },
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8, marginLeft: 2 },
  blockTitle: { color: '#001941', fontSize: 17, fontWeight: '800' },
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#ECEEF0', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  text: { color: '#3F4752', fontSize: 14, lineHeight: 20, marginBottom: 4 },
  muted: { color: '#9AA3AE', fontSize: 14, fontStyle: 'italic' },
  table: { marginTop: 4 },
  tableRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 9, gap: 10 },
  tableLabel: { color: '#3F4752', fontSize: 14, flex: 1 },
  tableValue: { color: '#001941', fontSize: 14, fontWeight: '700' },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#ECEEF0' },
  line: { paddingVertical: 1 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  checkText: { color: '#001941', fontSize: 14, flexShrink: 1 },
  evidence: { marginTop: 6 },
  caption: { color: '#5E646D', fontSize: 11, fontWeight: '700', letterSpacing: 1, marginTop: 4, marginBottom: 2 },
  partsStart: { borderTopWidth: 1, borderTopColor: '#ECEEF0', marginTop: 6, paddingTop: 10 },
  approved: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  approvedText: { color: '#16A34A', fontSize: 13, fontWeight: '600' },
  noteBox: { marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: '#F7F9FC', borderWidth: 1, borderColor: '#ECEEF0' },
  timeline: { marginTop: 14 },
  step: { flexDirection: 'row', gap: 12 },
  rail: { width: 14, alignItems: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#0053AD', marginTop: 5 },
  dotDone: { backgroundColor: '#16A34A' },
  railLine: { flex: 1, width: 2, backgroundColor: '#DCE6F2', marginTop: 4 },
  stepBody: { flex: 1, paddingBottom: 22 },
  stepTitle: { color: '#001941', fontSize: 16, fontWeight: '800', marginBottom: 6 },
  stepTime: { color: '#5E646D', fontSize: 13, fontWeight: '600' },
  hidden: { display: 'none' },
  approvedTop: { marginTop: 8 },
  noteLine: { marginTop: 8 },
  problem: { color: '#001941', fontSize: 15, fontWeight: '800', marginBottom: 4 },
  empty: { color: '#5E646D', fontSize: 13, textAlign: 'center', marginTop: 40 },
});
