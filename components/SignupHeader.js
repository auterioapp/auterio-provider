import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

// Sign-up comes in two parts, each counted on its own:
//   Create account      — 1 email & password, 2 business, 3 phone & code
//   Set up your profile — 1 type, 2 services, 3 hours, 4 area, 5 review
// The text and the dots always show the same count.
export const CREATE_ACCOUNT_STEPS = 3;
export const PROFILE_STEPS = 5;

// The part's name, "2 of 3", and a dot per step (the current one long).
export function StepProgress({ title, step, total }) {
  return (
    <View style={styles.center} accessible accessibilityLabel={`${title}, step ${step} of ${total}`}>
      <Text style={styles.text}>{title} · {step} of {total}</Text>
      <View style={styles.dots}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={[styles.dot, i + 1 === step && styles.dotActive, i + 1 < step && styles.dotDone]} />
        ))}
      </View>
    </View>
  );
}

// Back arrow on the left, the progress in the middle, an optional right side.
export default function SignupHeader({ title, step, total, onBack, right = null }) {
  return (
    <View style={styles.row}>
      <View style={styles.side}>
        {!!onBack && (
          <TouchableOpacity onPress={onBack} style={styles.back} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={22} color="#001941" />
          </TouchableOpacity>
        )}
      </View>
      <StepProgress title={title} step={step} total={total} />
      <View style={[styles.side, styles.sideRight]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  side: { width: 44 },
  sideRight: { alignItems: 'flex-end' },
  back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center' },
  text: { fontSize: 12, fontWeight: '600', color: '#5E646D', marginBottom: 6 },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#E5E7EB' },
  dotActive: { width: 24, backgroundColor: '#0053AD' },
  dotDone: { backgroundColor: '#0053AD', opacity: 0.35 },
});
