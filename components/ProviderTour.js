import { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

// The app tour for a new provider: tips over the real screens, the rest dimmed,
// the place the tip is about cut out. Nothing is sent to the server: the example
// request on Home is drawn in the app only (HomeScreen tourExample).
//
// A screen marks a place with ref={tourRef('online')}; the tour measures it when
// its step comes up. A step without a place (or one not on screen) is a card in
// the middle.

const targets = new Map();
const refFns = new Map();
export function tourRef(id) {
  if (!refFns.has(id)) refFns.set(id, (node) => { if (node) targets.set(id, node); else targets.delete(id); });
  return refFns.get(id);
}

const EASE = Easing.bezier(0.22, 1, 0.36, 1);
const BLUE = '#0053AD';
const INK = '#001941';
const DIM = 'rgba(0, 12, 30, 0.72)';
const PAD = 8;
const RADIUS = 14;

// The whole screen with a rounded hole: drawn with the even-odd rule, so the hole stays clear.
function holePath(W, H, h) {
  const r = Math.min(RADIUS, h.width / 2, h.height / 2);
  const { x, y, width: w, height: ht } = h;
  return `M0 0H${W}V${H}H0Z`
    + `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + ht - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + ht}`
    + `H${x + r}A${r} ${r} 0 0 1 ${x} ${y + ht - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
}

// tab: the bottom tab the step is on; target: tourRef id; chain: the job statuses.
export const TOUR_STEPS = [
  { id: 'online', tab: 'home', target: 'online', title: 'Go online',
    body: 'Turn this on to get requests. It unlocks once your profile is approved.' },
  { id: 'example', tab: 'home', target: 'example', title: 'New requests',
    body: 'Requests show up here: the problem, the car, how far it is and the price. Tap one for details, then Accept or Decline.' },
  { id: 'requests', tab: 'requests', target: 'requests-examples', title: 'Requests',
    body: 'All your requests in one place: the ones for now, and bookings for a set time. Accept or decline each one.' },
  { id: 'jobs', tab: 'jobs', target: 'jobs-examples', title: 'Jobs',
    body: 'A job you accepted moves step by step, one button at a time.',
    chain: ['On the way', 'Arrived', 'Estimate', 'Work', 'Done'] },
  { id: 'earnings', tab: 'earnings', target: 'earnings-examples', title: 'Earnings',
    body: 'What you earned, day by day: jobs done, average ticket, hours online. Payouts go to your bank every week.' },
  { id: 'profile', tab: 'profile', target: 'finish-card', title: 'Finish registration',
    body: 'Complete these steps and send your profile for review. Once it’s approved, you can take orders.' },
  { id: 'done', tab: 'home', target: null, title: 'You’re all set',
    body: 'Look around as much as you like. Finish your registration to start taking orders.' },
];

function measure(id) {
  const node = targets.get(id);
  return new Promise(resolve => {
    if (!id || !node?.measureInWindow) return resolve(null);
    node.measureInWindow((x, y, width, height) => {
      const { width: W, height: H } = Dimensions.get('window');
      // Not laid out, or off the screen: the card goes in the middle.
      if (!width || !height || y + height < 0 || y > H || x > W) return resolve(null);
      resolve({ x: x - PAD, y: y - PAD, width: width + PAD * 2, height: height + PAD * 2 });
    });
  });
}

// mode 'ask': "Take a 1-minute tour?" first; 'run': straight to the first step.
// onTab(key) moves the app to the step's tab (and Home shows the example request
// while showExample(true)). onEnd('done' | 'skip' | 'later' | 'finish').
export default function ProviderTour({ visible, mode = 'ask', onTab, showExample, onEnd }) {
  const [asking, setAsking] = useState(mode === 'ask');
  const [index, setIndex] = useState(0);
  const [hole, setHole] = useState(null);
  const [ready, setReady] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;
  const step = TOUR_STEPS[index];

  useEffect(() => {
    if (!visible) return;
    setAsking(mode === 'ask');
    setIndex(0);
  }, [visible, mode]);

  useEffect(() => {
    if (!visible || asking) { setReady(true); fade.setValue(1); return; }
    let live = true;
    setReady(false);
    fade.setValue(0);
    showExample?.(['example', 'requests', 'jobs', 'earnings'].includes(step.id));
    onTab?.(step.tab);
    // The tab slides over (320 ms) and Home draws the example: then the place is measured.
    const t = setTimeout(async () => {
      const rect = await measure(step.target);
      if (!live) return;
      setHole(rect);
      setReady(true);
      Animated.timing(fade, { toValue: 1, duration: 220, easing: EASE, useNativeDriver: true }).start();
    }, 380);
    return () => { live = false; clearTimeout(t); };
  }, [visible, asking, index]);

  const end = (how) => { showExample?.(false); onEnd?.(how); };
  const next = () => (index < TOUR_STEPS.length - 1 ? setIndex(index + 1) : end('done'));

  if (!visible) return null;
  const { width: W, height: H } = Dimensions.get('window');
  const h = !asking && ready ? hole : null;
  // The card under the place when it's in the top half, over it otherwise.
  const below = h && h.y + h.height / 2 < H / 2;
  const cardPos = !h ? { top: H * 0.3 } : below ? { top: Math.min(h.y + h.height + 14, H - 260) } : { bottom: Math.max(H - h.y + 14, 24) };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => end(asking ? 'later' : 'skip')}>
      <View style={StyleSheet.absoluteFill}>
        {/* The dim, around the place the step is about. */}
        {h ? (
          <>
            <Svg style={StyleSheet.absoluteFill} width={W} height={H}>
              <Path d={holePath(W, H, h)} fill={DIM} fillRule="evenodd" />
            </Svg>
            <View pointerEvents="none" style={[styles.ring, { top: h.y, left: h.x, width: h.width, height: h.height, borderRadius: Math.min(RADIUS, h.width / 2, h.height / 2) }]} />
          </>
        ) : <View style={[styles.dim, StyleSheet.absoluteFill]} />}

        {asking ? (
          <View style={[styles.card, { top: H * 0.3 }]} accessibilityViewIsModal>
            <Text style={styles.kicker}>Welcome to Pitwell</Text>
            <Text style={styles.title}>Take a 1-minute tour?</Text>
            <Text style={styles.body}>See where requests come in, how a job goes and where your earnings are. You can replay it any time from Profile.</Text>
            <View style={styles.row}>
              <TouchableOpacity onPress={() => end('later')} style={styles.ghost} accessibilityRole="button">
                <Text style={styles.ghostText}>Later</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setAsking(false)} style={styles.primary} accessibilityRole="button">
                <Text style={styles.primaryText}>Start tour</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : ready && (
          <Animated.View
            style={[styles.card, cardPos, { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [below ? -8 : 8, 0] }) }] }]}
            accessibilityViewIsModal
            accessibilityLiveRegion="polite"
          >
            <Text style={styles.kicker}>{index + 1} of {TOUR_STEPS.length}</Text>
            <Text style={styles.title}>{step.title}</Text>
            <Text style={styles.body}>{step.body}</Text>
            {!!step.chain && (
              <View style={styles.chain}>
                {step.chain.map((label, i) => (
                  <View key={label} style={styles.chainItem}>
                    <View style={[styles.chainDot, i === 0 && styles.chainDotOn]} />
                    <Text style={[styles.chainText, i === 0 && styles.chainTextOn]}>{label}</Text>
                  </View>
                ))}
              </View>
            )}
            <View style={styles.row}>
              {step.id === 'done' ? (
                <>
                  <TouchableOpacity onPress={() => end('done')} style={styles.ghost} accessibilityRole="button">
                    <Text style={styles.ghostText}>Done</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => end('finish')} style={styles.primary} accessibilityRole="button">
                    <Text style={styles.primaryText}>Finish registration</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <TouchableOpacity onPress={() => end('skip')} style={styles.ghost} accessibilityRole="button">
                    <Text style={styles.ghostText}>Skip tour</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={next} style={styles.primary} accessibilityRole="button">
                    <Text style={styles.primaryText}>Next</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </Animated.View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: { position: 'absolute', backgroundColor: DIM },
  ring: { position: 'absolute', borderRadius: 16, borderWidth: 2, borderColor: '#FFFFFF' },
  card: {
    position: 'absolute', left: 16, right: 16, backgroundColor: '#FFFFFF', borderRadius: 20, padding: 18,
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8,
  },
  kicker: { fontSize: 12, fontWeight: '700', color: BLUE, marginBottom: 4 },
  title: { fontSize: 18, fontWeight: '800', color: INK, marginBottom: 6 },
  body: { fontSize: 14, lineHeight: 20, color: '#5E646D' },
  chain: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  chainItem: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: '#F3F6FA' },
  chainDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#B8C2D0' },
  chainDotOn: { backgroundColor: BLUE },
  chainText: { fontSize: 12, fontWeight: '600', color: '#5E646D' },
  chainTextOn: { color: BLUE },
  row: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 8, marginTop: 16 },
  ghost: { paddingHorizontal: 14, paddingVertical: 11 },
  ghostText: { fontSize: 15, fontWeight: '700', color: '#5E646D' },
  primary: { backgroundColor: BLUE, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 11 },
  primaryText: { fontSize: 15, fontWeight: '800', color: '#FFFFFF' },
});
