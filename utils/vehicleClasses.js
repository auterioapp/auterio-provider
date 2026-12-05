// Vehicle classes a provider works on, as the server prices and matches jobs
// (auterio-backend services/pricing.js VEHICLE_CLASSES, services/serviceMatch.js).
// Saved on the profile as vehicleClasses; none saved = every class.
export const VEHICLE_CLASSES = [
  { id: 'light',       title: 'Cars, SUVs & motorcycles',     subtitle: 'Passenger vehicles',              icon: 'car-sport-outline' },
  { id: 'light_truck', title: 'Pickups & vans',               subtitle: 'Light trucks and cargo vans',     icon: 'bus-outline' },
  { id: 'heavy',       title: 'Semis, box trucks & trailers', subtitle: 'Heavy-duty and commercial',       icon: 'cube-outline' },
];

export const ALL_VEHICLE_CLASS_IDS = VEHICLE_CLASSES.map(item => item.id);
