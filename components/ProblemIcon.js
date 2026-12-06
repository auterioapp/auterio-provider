import { Image } from 'react-native';
import AppIcon from './AppIcon';

// The customer's problem drawn as in the customer app (its problemIcons.js, the
// same PNGs in assets/icons/problems): one color, painted with tintColor. An order
// whose problem has no picture keeps the service's own icon (fallback).

const ICONS = {
  'Flat Tire': require('../assets/icons/problems/flat-tire.png'),
  'Battery Dead': require('../assets/icons/problems/battery-dead.png'),
  'Brake Issue': require('../assets/icons/problems/brake-issue.png'),
  'Check Engine': require('../assets/icons/problems/check-engine.png'),
  'Fuel Problem': require('../assets/icons/problems/fuel-problem.png'),
  'Fuel System': require('../assets/icons/problems/fuel-problem.png'),
  'Overheating': require('../assets/icons/problems/overheating.png'),
  'Transmission': require('../assets/icons/problems/transmission.png'),
  'AC Not Working': require('../assets/icons/problems/ac-not-working.png'),
  'Locked Out': require('../assets/icons/problems/locked-out.png'),
  'Need a Tow': require('../assets/icons/problems/need-tow.png'),
  'Accident': require('../assets/icons/problems/accident.png'),
  'Chain Issue': require('../assets/icons/problems/chain-issue.png'),
  'Air Brake Issue': require('../assets/icons/problems/air-brake.png'),
  'DEF Warning': require('../assets/icons/problems/def-warning.png'),
  'Derate Mode': require('../assets/icons/problems/derate-mode.png'),
  'Cargo Door': require('../assets/icons/problems/cargo-door.png'),
  'Reefer Problem': require('../assets/icons/problems/reefer.png'),
  'Trailer Issue': require('../assets/icons/problems/trailer-issue.png'),
  'Trailer Lights': require('../assets/icons/problems/trailer-lights.png'),
  'Landing Gear': require('../assets/icons/problems/landing-gear.png'),
  'Suspension': require('../assets/icons/problems/suspension.png'),
  'Out of Charge': require('../assets/icons/problems/out-of-charge.png'),
  'Charging Problem': require('../assets/icons/problems/charging-problem.png'),
  'Warning Message': require('../assets/icons/problems/warning-message.png'),
  'Hybrid System Warning': require('../assets/icons/problems/hybrid-system.png'),
};

// The problem the customer picked ("Flat Tire"), from the order or the job.
export const problemNameOf = (order) => order?.service?.issueName || order?.issue?.name || order?.issueName || null;

export const hasProblemIcon = (order) => !!ICONS[problemNameOf(order)];

// The order's problem picture, or the service icon (AppIcon name) when there's none.
export default function ProblemIcon({ order, size = 22, color = '#0053AD', fallback = 'construct-outline' }) {
  const source = ICONS[problemNameOf(order)];
  if (!source) return <AppIcon name={fallback} size={size} color={color} />;
  return (
    <Image
      source={source}
      style={{ width: size + 4, height: size + 4, tintColor: color }}
      resizeMode="contain"
      accessibilityIgnoresInvertColors
    />
  );
}
