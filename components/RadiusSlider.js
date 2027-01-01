import { useEffect, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';

const THUMB = 26;

// A slider for the service radius (miles). Drag the thumb or touch anywhere on
// the track; whole miles from min to max. It keeps the touch while dragging, so
// the screen doesn't scroll under the finger.
// onSlide(miles): every move of the finger, not rounded (for a map that follows
// it smoothly); onRelease(value): the finger is up (or a screen-reader step).
export default function RadiusSlider({ value, onChange, onSlide, onRelease, min = 5, max = 100, accent = '#0053AD' }) {
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  const valueRef = useRef(value);
  const startX = useRef(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onReleaseRef = useRef(onRelease);
  onReleaseRef.current = onRelease;
  const onSlideRef = useRef(onSlide);
  onSlideRef.current = onSlide;
  useEffect(() => { valueRef.current = value; }, [value]);

  const setFromX = (x) => {
    const w = widthRef.current;
    if (!w) return;
    const exact = min + (Math.max(0, Math.min(w, x)) / w) * (max - min);
    onSlideRef.current?.(exact);
    const next = Math.round(exact);
    if (next !== valueRef.current) {
      valueRef.current = next;
      onChangeRef.current(next);
    }
  };

  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => {
      // A touch on the track jumps there; dragging goes on from that spot.
      startX.current = event.nativeEvent.locationX - THUMB / 2;
      setFromX(startX.current);
    },
    onPanResponderMove: (_, gesture) => setFromX(startX.current + gesture.dx),
    onPanResponderRelease: () => onReleaseRef.current?.(valueRef.current),
    onPanResponderTerminate: () => onReleaseRef.current?.(valueRef.current),
  })).current;

  const x = width ? ((value - min) / (max - min)) * width : 0;

  return (
    <View>
      <View
        style={styles.touchArea}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width - THUMB;
          widthRef.current = w;
          setWidth(w);
        }}
        {...pan.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Service radius"
        accessibilityValue={{ min, max, now: value, text: `${value} miles` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => {
          const step = event.nativeEvent.actionName === 'increment' ? 5 : -5;
          const next = Math.max(min, Math.min(max, value + step));
          onChange(next);
          onRelease?.(next);
        }}
      >
        <View style={styles.track} pointerEvents="none" />
        <View style={[styles.fill, { width: x, backgroundColor: accent }]} pointerEvents="none" />
        <View style={[styles.thumb, { left: x, borderColor: accent }]} pointerEvents="none" />
      </View>
      <View style={styles.ends} pointerEvents="none">
        <Text style={styles.endText}>{min} mi</Text>
        <Text style={styles.endText}>{max} mi</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  touchArea: { height: 40, justifyContent: 'center' },
  track: { position: 'absolute', left: THUMB / 2, right: THUMB / 2, height: 6, borderRadius: 3, backgroundColor: '#E1E4E8' },
  fill: { position: 'absolute', left: THUMB / 2, height: 6, borderRadius: 3 },
  thumb: { position: 'absolute', top: (40 - THUMB) / 2, width: THUMB, height: THUMB, borderRadius: THUMB / 2, backgroundColor: '#FFFFFF', borderWidth: 3, shadowColor: '#001941', shadowOpacity: 0.18, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  ends: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  endText: { color: '#5E646D', fontSize: 12 },
});
