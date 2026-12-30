// Vehicle classes a provider works on, as the server prices and matches jobs
// (auterio-backend services/pricing.js VEHICLE_CLASSES, services/serviceMatch.js).
// Saved on the profile as vehicleClasses; none saved = every class.
export const VEHICLE_CLASSES = [
  { id: 'car',         title: 'Cars & SUVs',     subtitle: 'Passenger vehicles',                 icon: 'car-sport-outline' },
  { id: 'motorcycle',  title: 'Motorcycles',     subtitle: 'Street, cruiser, touring, scooter',  icon: 'bicycle-outline' },
  { id: 'light_truck', title: 'Pickups & vans',  subtitle: 'Light trucks and cargo vans',        icon: 'bus-outline' },
  { id: 'semi',        title: 'Semi trucks',     subtitle: 'Tractors, with or without a trailer', icon: 'cube-outline' },
  { id: 'box_truck',   title: 'Box trucks',      subtitle: 'Box and straight trucks',            icon: 'archive-outline' },
  { id: 'trailer',     title: 'Trailers',        subtitle: 'The trailer on its own',             icon: 'link-outline' },
];

export const ALL_VEHICLE_CLASS_IDS = VEHICLE_CLASSES.map(item => item.id);

// The three classes before six (light, heavy), as older profiles and orders
// may still have them; the server reads them the same way.
const LEGACY_CLASSES = { light: ['car', 'motorcycle'], heavy: ['semi', 'box_truck', 'trailer'] };
export const HEAVY_CLASSES = ['semi', 'box_truck', 'trailer', 'heavy'];
export const isHeavyClass = (id) => HEAVY_CLASSES.includes(id);

// Saved classes as today's ids: old ones opened up, unknown ones dropped.
export function expandVehicleClasses(ids) {
  const out = new Set();
  for (const id of ids || []) for (const one of LEGACY_CLASSES[id] || [id]) if (ALL_VEHICLE_CLASS_IDS.includes(one)) out.add(one);
  return ALL_VEHICLE_CLASS_IDS.filter(id => out.has(id));
}
