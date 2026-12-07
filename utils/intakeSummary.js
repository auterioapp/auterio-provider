// The customer's answers to the intake questions, in short ("Spare tire: Available"),
// the same as the customer app's issueFlows.summaryLine (kept in step with it).

export const SUMMARY_LABELS = {
  'Trailer type': { label: 'Trailer' },
  'Trailer #': { label: 'Trailer #' },
  'Do you have a spare tire?': { label: 'Spare tire', answers: { Yes: 'Available', No: 'None' } },
  'How many spare tires do you have?': { label: 'Spares' },
  'Is the tire blown out or slowly leaking?': { label: 'Condition' },
  'Can you safely pull over?': { label: 'Safely pulled over' },
  'Does the engine click when starting?': { label: 'Clicks when starting' },
  'Is the battery older than 3 years?': { label: 'Battery over 3 years old' },
  'Is it a push-to-start vehicle?': { label: 'Push-to-start' },
  'Any unusual smell or smoke?': { label: 'Smell or smoke' },
  'Is the fuel level ok?': { label: 'Fuel level OK' },
  'Are you on a highway or shoulder?': { label: 'On a highway or shoulder' },
  'Is anyone injured?': { label: 'Anyone injured' },
  'What type of lock does your vehicle have?': { label: 'Key type' },
  'Is a child or pet inside?': { label: 'Child or pet inside' },
  'Is steam coming from the hood?': { label: 'Steam from the hood' },
  'Is there a coolant leak under the car?': { label: 'Coolant leak' },
  'Is the brake pedal going to the floor?': { label: 'Pedal to the floor' },
  'What sound are the brakes making?': { label: 'Brake sound' },
  'Is the brake warning light on?': { label: 'Brake warning light' },
  'What does the AC do?': { label: 'AC' },
  'Strange smell when the AC runs?': { label: 'Smell from the AC' },
  'Is the transmission slipping between gears?': { label: 'Slipping between gears' },
  'Is there a burning smell?': { label: 'Burning smell' },
  'Is the transmission warning light on?': { label: 'Transmission warning light' },
  'Is the fuel gauge on empty?': { label: 'Fuel gauge on empty' },
  'What fuel does your vehicle take?': { label: 'Fuel' },
  'How much range is left?': { label: 'Range left' },
  'Is a charging station nearby?': { label: 'Charging station' },
  'Where are you trying to charge?': { label: 'Charging at' },
  'What happens when you plug in?': { label: 'When plugged in' },
  'Is there enough charge to drive?': { label: 'Enough charge to drive' },
  'What does the warning say?': { label: 'Warning' },
  'Can the car still drive?': { label: 'Can still drive' },
  'How does the car drive?': { label: 'Driving' },
  'Is the check engine light on too?': { label: 'Check engine light' },
  'Any unusual sounds or smells?': { label: 'Sounds or smells' },
  'Is the vehicle drivable?': { label: 'Drivable' },
};

export function summaryLine(question, answer) {
  const entry = SUMMARY_LABELS[question];
  if (!entry) return `${question} ${answer}`;
  return `${entry.label}: ${entry.answers?.[answer] || answer}`;
}
