import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

const ROYAL = '#0053AD';
const NAVY = '#001941';
const MUTED = '#5E646D';

// What a provider gets, in three columns.
const PERKS = [
  { icon: 'people-outline', title: 'More Jobs', text: 'Find customers nearby' },
  { icon: 'calendar-outline', title: 'Easy Booking', text: 'Manage your schedule' },
  { icon: 'wallet-outline', title: 'Fast Payouts', text: 'Get paid with ease' },
];

// A soft brush stroke under "business." in the title.
function Underline() {
  return (
    <Svg width={150} height={10} viewBox="0 0 150 10" style={styles.underline}>
      <Path d="M3 7 C 40 3, 95 2, 147 4" stroke={ROYAL} strokeWidth={4} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

// The main button's Royal Blue → Bright Blue fill.
function ButtonFill() {
  return (
    <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 10">
      <Defs>
        <LinearGradient id="cta" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#003F8F" />
          <Stop offset="1" stopColor="#008DDC" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100" height="10" fill="url(#cta)" />
    </Svg>
  );
}

// Brand waves along the bottom edge.
function Waves({ width }) {
  const h = 130;
  return (
    <Svg width={width} height={h} viewBox={`0 0 ${width} ${h}`} style={styles.waves} pointerEvents="none">
      <Defs>
        <LinearGradient id="waveBack" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#CFE6FA" stopOpacity="0.5" />
          <Stop offset="1" stopColor="#7CC8F5" stopOpacity="0.9" />
        </LinearGradient>
        <LinearGradient id="waveFront" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#003F8F" />
          <Stop offset="0.6" stopColor="#0053AD" />
          <Stop offset="1" stopColor="#00A7EE" />
        </LinearGradient>
      </Defs>
      <Path d={`M0 ${h * 0.75} C ${width * 0.45} ${h * 0.55}, ${width * 0.7} ${h * 0.5}, ${width} 0 L ${width} ${h} L 0 ${h} Z`} fill="url(#waveBack)" />
      <Path d={`M0 ${h * 0.45} C ${width * 0.3} ${h * 0.6}, ${width * 0.6} ${h * 0.95}, ${width} ${h * 0.55} L ${width} ${h} L 0 ${h} Z`} fill="url(#waveFront)" />
    </Svg>
  );
}

export default function WelcomeScreen({ onSignIn, onSignUp }) {
  // Spacing follows the phone's notch / Dynamic Island and home indicator.
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 16 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.logoBlock} accessible accessibilityLabel="PITWELL Provider">
          <Image source={require('../assets/brand/pitwell_light.png')} style={styles.logo} resizeMode="contain" />
          {/* Under the word PITWELL only (it runs from 28% to 98% of the logo's width). */}
          <View style={styles.logoSub}>
            {'PROVIDER'.split('').map((letter, i) => <Text key={i} style={styles.logoSubLetter}>{letter}</Text>)}
          </View>
        </View>

        <Text style={styles.title}>More jobs.</Text>
        <View style={styles.titleLine}>
          <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Grow your business.</Text>
          <Underline />
        </View>
        <Text style={styles.subtitle}>Connect with local customers, manage service requests, and get paid — all in one app.</Text>

        <View style={styles.perks}>
          {PERKS.map((perk, index) => (
            <View key={perk.title} style={[styles.perk, index > 0 && styles.perkDivider]}>
              <Ionicons name={perk.icon} size={34} color={ROYAL} />
              <Text style={styles.perkTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{perk.title}</Text>
              <Text style={styles.perkText}>{perk.text}</Text>
            </View>
          ))}
        </View>

        <View style={styles.spacer} />

        <TouchableOpacity style={styles.primaryBtn} onPress={onSignUp} activeOpacity={0.88} accessibilityRole="button">
          <ButtonFill />
          <Ionicons name="person-add-outline" size={22} color="#FFFFFF" />
          <Text style={styles.primaryText}>Get Started</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.secondaryBtn} onPress={onSignIn} activeOpacity={0.85} accessibilityRole="button">
          <Ionicons name="log-in-outline" size={22} color={NAVY} />
          <Text style={styles.secondaryText}>Sign In</Text>
        </TouchableOpacity>

        <View style={styles.footer}>
          <Ionicons name="shield-checkmark-outline" size={24} color={ROYAL} />
          <View style={styles.footerDivider} />
          <Text style={styles.footerText}>Built for automotive professionals</Text>
        </View>

        {/* Room for the waves under the content. */}
        <View style={{ height: 96 + insets.bottom }} />
      </ScrollView>
      <Waves width={width} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  scroll: { flexGrow: 1, paddingHorizontal: 24 },
  // The PITWELL logo file is 3000 × 512 (the light-background version).
  logoBlock: { width: 200, marginBottom: 30, alignSelf: 'center' },
  logo: { width: 200, height: 34 },
  // The letters spread evenly across the word, on one line whatever the phone's font.
  logoSub: { marginLeft: 60, width: 132, marginTop: 2, flexDirection: 'row', justifyContent: 'space-between' },
  logoSubLetter: { color: '#008DDC', fontSize: 12, fontWeight: '800' },
  title: { color: NAVY, fontSize: 34, fontWeight: '800', lineHeight: 41, letterSpacing: -0.5 },
  // Hugs its text, so the stroke ends under "business.".
  titleLine: { alignSelf: 'flex-start', maxWidth: '100%' },
  underline: { position: 'absolute', right: 6, bottom: -4 },
  subtitle: { color: MUTED, fontSize: 16, lineHeight: 24, marginTop: 18 },
  perks: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#F1F6FC', borderRadius: 18, borderWidth: 1, borderColor: '#E3ECF7', paddingVertical: 18, marginTop: 28 },
  perk: { flex: 1, alignItems: 'center', paddingHorizontal: 6, gap: 6 },
  perkDivider: { borderLeftWidth: 1, borderLeftColor: '#DCE6F2' },
  perkTitle: { color: NAVY, fontSize: 15, fontWeight: '800', textAlign: 'center', marginTop: 4 },
  perkText: { color: MUTED, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  spacer: { flex: 1, minHeight: 24 },
  primaryBtn: { height: 58, borderRadius: 16, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginBottom: 12, backgroundColor: ROYAL },
  primaryText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  secondaryBtn: { height: 54, borderRadius: 16, borderWidth: 1.5, borderColor: '#D5DCE6', backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  secondaryText: { color: NAVY, fontSize: 18, fontWeight: '800' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 22 },
  footerDivider: { width: 1, height: 26, backgroundColor: '#D5DCE6' },
  footerText: { color: NAVY, fontSize: 15, fontWeight: '500' },
  waves: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
