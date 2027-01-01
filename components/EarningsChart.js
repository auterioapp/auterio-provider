import { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

// The Earnings bar chart, as in the design: a dollar axis with round steps, a
// blue bar per day (or hour block, or part of the month), and the amount over
// the chosen bar; tapping a bar chooses it. values: what was earned in each,
// labels: their names, activeIndex: the one chosen at first (now).
const CHART_HEIGHT = 150;

// Pure: a round top for the axis and its step ($500 in $100s), at least $100.
export function axisFor(maxValue) {
  const max = Math.max(0, Number(maxValue) || 0);
  if (max <= 0) return { top: 100, step: 20 };
  const rough = max / 5;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map(m => m * power).find(s => s >= rough);
  const top = Math.max(100, Math.ceil(max / step) * step);
  return { top, step: top === 100 && max <= 100 ? 20 : step };
}

const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const axisMoney = (n) => `$${Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

export default function EarningsChart({ values = [], labels = [], activeIndex = -1 }) {
  const [chosen, setChosen] = useState(activeIndex);
  // The bars' width, to place the amount over its bar at full width (a bar's
  // slot is too narrow for "$1,240.00").
  const [barsWidth, setBarsWidth] = useState(0);
  // A new period starts on its "now".
  useEffect(() => { setChosen(activeIndex); }, [activeIndex, labels.join('|')]);

  const { top, step } = axisFor(Math.max(...values, 0));
  const ticks = [];
  for (let v = top; v >= 0; v -= step) ticks.push(Math.round(v * 100) / 100);
  const shown = chosen >= 0 && chosen < values.length ? chosen : values.indexOf(Math.max(...values));

  return (
    <View style={styles.wrap}>
      <View style={styles.plot}>
        {/* The axis and its lines. */}
        <View style={styles.grid}>
          {ticks.map((tick, i) => (
            <View key={tick} style={[styles.gridRow, i === ticks.length - 1 && styles.gridRowLast]}>
              <Text style={styles.axis}>{axisMoney(tick)}</Text>
              <View style={styles.gridLine} />
            </View>
          ))}
        </View>
        {/* The bars, over the lines. */}
        <View style={styles.bars} onLayout={(e) => setBarsWidth(e.nativeEvent.layout.width)}>
          {values.map((value, i) => {
            const height = value > 0 ? Math.max(6, Math.round((value / top) * CHART_HEIGHT)) : 3;
            const isShown = i === shown && value > 0;
            // The amount over its bar, wider than the slot: centred on it, or held
            // at the edge for the first and last bar, the arrow still on the bar.
            const slot = values.length ? barsWidth / values.length : 0;
            const edge = i === 0 ? 'start' : i === values.length - 1 ? 'end' : null;
            const tipPlace = edge === 'start' ? { left: 0, alignItems: 'flex-start' }
              : edge === 'end' ? { right: 0, alignItems: 'flex-end' }
                : { left: slot / 2 - TIP_WIDTH / 2, alignItems: 'center' };
            const arrowPlace = edge === 'start' ? { marginLeft: Math.max(0, slot / 2 - 5) }
              : edge === 'end' ? { marginRight: Math.max(0, slot / 2 - 5) } : null;
            return (
              <TouchableOpacity key={`${labels[i]}-${i}`} style={[styles.barSlot, isShown && styles.barSlotShown]} activeOpacity={0.8} onPress={() => setChosen(i)}>
                {isShown && slot > 0 && (
                  <View pointerEvents="none" style={[styles.tip, tipPlace, { bottom: height + 3 }]}>
                    <Text style={styles.tipText} numberOfLines={1}>{money(value)}</Text>
                    <View style={[styles.tipArrow, arrowPlace]} />
                  </View>
                )}
                {/* The chosen bar in the strong blue, the others light. */}
                {value > 0 && i !== shown ? (
                  <View style={[styles.bar, styles.barIdle, { height }]} />
                ) : value > 0 ? (
                  <View style={[styles.bar, { height }]}>
                    <Svg style={StyleSheet.absoluteFill} viewBox="0 0 10 10" preserveAspectRatio="none">
                      <Defs>
                        <LinearGradient id={`bar${i}`} x1="0" y1="0" x2="0" y2="1">
                          <Stop offset="0" stopColor="#2E8BFF" />
                          <Stop offset="1" stopColor="#1A5FE0" />
                        </LinearGradient>
                      </Defs>
                      <Rect x="0" y="0" width="10" height="10" fill={`url(#bar${i})`} />
                    </Svg>
                  </View>
                ) : (
                  <View style={styles.emptyBar} />
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
      <View style={styles.labels}>
        {labels.map((label, i) => (
          <Text key={`${label}-${i}`} style={[styles.label, i === shown && styles.labelActive]} numberOfLines={1}>{label}</Text>
        ))}
      </View>
    </View>
  );
}

const AXIS_WIDTH = 40;
const TIP_WIDTH = 120;
const styles = StyleSheet.create({
  // Room above for the top label and the amount over a tall bar.
  wrap: { marginTop: 32 },
  // The top line is the axis' top and the bottom line $0; the bars stand on it.
  plot: { height: CHART_HEIGHT, position: 'relative' },
  grid: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'space-between' },
  gridRow: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 16, marginTop: -8 },
  gridRowLast: { marginBottom: -8 },
  axis: { width: AXIS_WIDTH, color: '#5E646D', fontSize: 11, textAlign: 'right' },
  gridLine: { flex: 1, height: 1, backgroundColor: '#ECEEF0' },
  bars: { position: 'absolute', left: AXIS_WIDTH + 8, right: 0, bottom: 0, height: CHART_HEIGHT, flexDirection: 'row', alignItems: 'flex-end' },
  barSlot: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end', overflow: 'visible' },
  // The chosen bar's slot over its neighbours, so its amount isn't covered.
  barSlotShown: { zIndex: 2, elevation: 2 },
  bar: { width: '62%', maxWidth: 34, borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, overflow: 'hidden' },
  barIdle: { backgroundColor: '#C9DDF7' },
  emptyBar: { width: '62%', maxWidth: 34, height: 3, borderRadius: 2, backgroundColor: '#E3ECF8' },
  // Right above its bar (the slot stacks the tip and the bar from the bottom).
  tip: { position: 'absolute', width: TIP_WIDTH },
  tipText: { backgroundColor: '#001941', color: '#FFFFFF', fontSize: 11, fontWeight: '700', paddingHorizontal: 7, paddingVertical: 4, borderRadius: 7, overflow: 'hidden' },
  tipArrow: { width: 0, height: 0, borderLeftWidth: 5, borderRightWidth: 5, borderTopWidth: 5, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: '#001941' },
  labels: { flexDirection: 'row', marginLeft: AXIS_WIDTH + 8, marginTop: 10 },
  label: { flex: 1, textAlign: 'center', color: '#5E646D', fontSize: 12 },
  labelActive: { color: '#001941', fontWeight: '700' },
});
