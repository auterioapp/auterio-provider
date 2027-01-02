import { Image, Platform, StyleSheet, View } from 'react-native';


// Payment brands' own logos (assets/payments, from the user; sources in
// pitwell-fleet/assets/payment-logos). Width/height is each file's shape, so a
// logo is drawn at a given height without stretching.
const LOGOS = {
  visa: [require('../assets/payments/visa.png'), 492 / 160],
  mastercard: [require('../assets/payments/mastercard.png'), 206 / 160],
  amex: [require('../assets/payments/amex.png'), 1],
  discover: [require('../assets/payments/discover.png'), 659 / 114],
  diners: [require('../assets/payments/diners.png'), 592 / 160],
  jcb: [require('../assets/payments/jcb.png'), 210 / 160],
  unionpay: [require('../assets/payments/unionpay.png'), 256 / 160],
  apple_pay: [require('../assets/payments/apple-pay.png'), 390 / 160],
  google_pay: [require('../assets/payments/google-pay.png'), 428 / 160],
};
const ALIASES = { apple: 'apple_pay', google: 'google_pay' };
const NAMES = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', discover: 'Discover', diners: 'Diners Club', jcb: 'JCB', unionpay: 'UnionPay', apple_pay: 'Apple Pay', google_pay: 'Google Pay' };
const AMEX_BLUE = '#016FD0';

export const DEVICE_WALLET = Platform.OS === 'ios' ? 'apple_pay' : 'google_pay';
const key = (id) => ALIASES[id] || id;
export const hasPaymentLogo = (id) => !!LOGOS[key(id)];

// One logo at a height, fitted into maxWidth when it is long (Discover, Diners).
export function PaymentLogo({ id, height = 16, maxWidth }) {
  const entry = LOGOS[key(id)];
  if (!entry) return null;
  const [source, ratio] = entry;
  let h = height;
  let w = h * ratio;
  if (maxWidth && w > maxWidth) { w = maxWidth; h = w / ratio; }
  return <Image source={source} style={{ width: w, height: h }} resizeMode="contain" accessibilityLabel={NAMES[key(id)]} accessibilityIgnoresInvertColors />;
}

// A small card-shaped plate with the brand's logo; Amex is its own blue box,
// so its plate is that blue. Returns null for a brand without a logo.
export function CardPlate({ id, width = 46, height = 32, style }) {
  const k = key(id);
  if (!LOGOS[k]) return null;
  const amex = k === 'amex';
  return (
    <View style={[styles.plate, { width, height, borderRadius: Math.round(height * 0.2) }, amex && styles.amex, style]}>
      <PaymentLogo id={k} height={amex ? height - 2 : Math.round(height * 0.5)} maxWidth={width - 10} />
    </View>
  );
}

const styles = StyleSheet.create({
  plate: { borderWidth: 1, borderColor: '#E1E4E8', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  amex: { backgroundColor: AMEX_BLUE, borderColor: AMEX_BLUE },
});
