// How to reach PITWELL support (Profile → Help & Support), in one place.
// TODO: the phone is a placeholder (555-01xx numbers are reserved as fictional
// in the US): set EXPO_PUBLIC_SUPPORT_PHONE (and EXPO_PUBLIC_SUPPORT_EMAIL once
// there's a mailbox) in .env and in the EAS build environment.
export const SUPPORT_PHONE = process.env.EXPO_PUBLIC_SUPPORT_PHONE || '+13125550100';
export const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL || null;

// "+13125550100" → "+1 (312) 555-0100"; anything else as it is.
export function supportPhoneText(phone = SUPPORT_PHONE) {
  const d = String(phone).replace(/\D/g, '');
  const ten = d.length === 11 && d.startsWith('1') ? d.slice(1) : d;
  return ten.length === 10 ? `+1 (${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}` : String(phone);
}

// Answers checked against how the server works (weekly Monday payouts and
// instant cash out, commission on labor not parts, documents and the insurance
// pause, the cancellation fee and 15-minute estimate window, warranty).
export const PROVIDER_FAQ = [
  { q: 'When do I get paid?', a: 'Your earnings are paid out to your bank account every Monday, free. Need it sooner? Cash out to a debit card anytime from Earnings for a small fee, shown before you confirm.' },
  { q: 'How much does Pitwell take?', a: "A commission on your labor. Parts you list on an estimate aren't included. You see your share of every job in Earnings." },
  { q: 'What documents do I need?', a: 'Business registration, a photo ID and proof of insurance. We check them before you can get requests. If your insurance expires, your account is paused until you upload the new policy.' },
  { q: 'What if the customer cancels?', a: "If they cancel after you've set off, your service call fee is charged. It's charged too if they decline your estimate or don't answer it within 15 minutes." },
  { q: 'How do I change my business name?', a: "It's checked against your documents. Contact us with your Provider ID. A new business needs new documents." },
  { q: 'How does warranty work?', a: 'You choose the warranty for your services, for example 90 days / 4,000 miles on parts and labor. Customers see it before they book.' },
];
