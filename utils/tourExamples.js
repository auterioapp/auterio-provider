// Example requests for the app tour (components/ProviderTour): drawn in the app
// only, never sent to the server, never tappable.
export function tourExampleRequests(now = Date.now()) {
  return [
    {
      id: 'tour-example-now',
      status: 'pending',
      createdAt: new Date(now - 60_000).toISOString(),
      service: { issueName: 'Jump Start', serviceType: 'jump_start' },
      vehicle: { year: '2020', make: 'Honda', model: 'Civic', plate: 'ABC1234' },
      pickup: { address: '456 Oak Ave, Chicago, IL 60607' },
      distance: '3.2 mi',
      eta: 'Est. 15 min',
      payment: { totalHeld: 89, dispatchFee: 0 },
      tracking: { mode: 'mobile' },
      customer: { name: 'Alex M.' },
    },
    {
      id: 'tour-example-booking',
      status: 'scheduled_pending',
      isScheduledRequest: true,
      createdAt: new Date(now - 10 * 60_000).toISOString(),
      scheduledAt: new Date(now + 24 * 3600_000).toISOString(),
      service: { issueName: 'Battery Replacement', serviceType: 'battery_replacement' },
      vehicle: { year: '2019', make: 'Toyota', model: 'Camry', plate: 'XYZ5678' },
      pickup: { address: '789 Pine St, Chicago, IL 60610' },
      payment: { totalHeld: 145, dispatchFee: 0 },
      tracking: { mode: 'shop' },
      customer: { name: 'Sarah K.' },
    },
  ];
}
