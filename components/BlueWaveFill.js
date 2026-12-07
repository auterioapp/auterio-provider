import { StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

// The brand blue card's background (Today's Revenue on Home, the balance in
// Earnings), as in the designs: bright at the top left, deeper
// toward the bottom, lighter at the top right, and a light wave rising from the
// bottom middle to the right with the dark blue under it.
// variant 'balance' (Earnings, as its design): deep navy on the left, a light glow
// and a wave at the top right, darker at the bottom right.
export default function BlueWaveFill({ variant }) {
  if (variant === 'balance') return <BalanceFill />;
  return (
    <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 60">
      <Defs>
        <LinearGradient id="revBase" x1="0" y1="0" x2="0.35" y2="1">
          <Stop offset="0" stopColor="#0068D9" />
          <Stop offset="0.5" stopColor="#014BBA" />
          <Stop offset="1" stopColor="#013C9C" />
        </LinearGradient>
        <LinearGradient id="revGlow" x1="0.5" y1="0.1" x2="1" y2="0.25">
          <Stop offset="0" stopColor="#0570EE" stopOpacity="0" />
          <Stop offset="1" stopColor="#0570EE" stopOpacity="0.9" />
        </LinearGradient>
        <LinearGradient id="revBand" x1="0.35" y1="1" x2="1" y2="0.3">
          <Stop offset="0" stopColor="#1D73E0" stopOpacity="0" />
          <Stop offset="0.6" stopColor="#1D73E0" stopOpacity="0.55" />
          <Stop offset="1" stopColor="#2A86F0" stopOpacity="0.7" />
        </LinearGradient>
        <LinearGradient id="revDeep" x1="0.5" y1="0.6" x2="1" y2="1">
          <Stop offset="0" stopColor="#0140A1" />
          <Stop offset="1" stopColor="#022E87" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100" height="60" fill="url(#revBase)" />
      <Rect x="0" y="0" width="100" height="60" fill="url(#revGlow)" />
      {/* The light band of the wave, then the dark blue under it, and its bright edge. */}
      <Path d="M30 60 C 52 56, 70 44, 100 20 L 100 34 C 78 50, 62 57, 46 60 Z" fill="url(#revBand)" />
      <Path d="M46 60 C 62 57, 78 50, 100 34 L 100 60 Z" fill="url(#revDeep)" />
      <Path d="M40 60 C 58 55, 74 45, 100 26" stroke="#51A4FF" strokeOpacity="0.75" strokeWidth="0.45" fill="none" />
    </Svg>
  );
}

function BalanceFill() {
  return (
    <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 60">
      <Defs>
        <LinearGradient id="balBase" x1="0" y1="0.3" x2="1" y2="0.7">
          <Stop offset="0" stopColor="#0C2A72" />
          <Stop offset="0.4" stopColor="#0A3EA6" />
          <Stop offset="0.75" stopColor="#0D4CC2" />
          <Stop offset="1" stopColor="#0C3FA8" />
        </LinearGradient>
        <RadialGradient id="balGlow" cx="0.74" cy="0.05" r="0.42" fx="0.74" fy="0.05">
          <Stop offset="0" stopColor="#2E92FF" stopOpacity="1" />
          <Stop offset="0.55" stopColor="#1F6FEA" stopOpacity="0.55" />
          <Stop offset="1" stopColor="#1F6FEA" stopOpacity="0" />
        </RadialGradient>
        <LinearGradient id="balWave" x1="0.5" y1="0" x2="1" y2="0.6">
          <Stop offset="0" stopColor="#3F9BFF" stopOpacity="0.35" />
          <Stop offset="1" stopColor="#1B66DB" stopOpacity="0.15" />
        </LinearGradient>
        <LinearGradient id="balDeep" x1="0.5" y1="0.55" x2="0.85" y2="1">
          <Stop offset="0" stopColor="#03298A" stopOpacity="0" />
          <Stop offset="1" stopColor="#03298A" stopOpacity="0.9" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100" height="60" fill="url(#balBase)" />
      <Rect x="0" y="0" width="100" height="60" fill="url(#balGlow)" />
      <Path d="M52 0 C 64 14, 80 22, 100 24 L 100 46 C 82 44, 66 34, 56 22 C 50 14, 50 6, 52 0 Z" fill="url(#balWave)" />
      <Path d="M56 0 C 68 13, 82 21, 100 23" stroke="#6AB0FF" strokeOpacity="0.35" strokeWidth="0.35" fill="none" />
      <Rect x="0" y="0" width="100" height="60" fill="url(#balDeep)" />
    </Svg>
  );
}
