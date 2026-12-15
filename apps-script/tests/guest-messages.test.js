const assert = require('assert');
const g = require('../tasks-sync/GuestMessages.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };

const expressBody = `%opentrack%
https://www.airbnb.com/?c=x

RESERVATION FOR COVERED DECK, FIRE PIT, HOT TUB, OUTDOOR SHOWER, FEB 10 – 12

For your protection and safety, always communicate through Airbnb
[https://www.airbnb.com/help/article/209?c=x].

   LEAH

   Booker

   Hi
   I hope this message finds you well. My hubby, pup and I are
   hoping to book your home in February
   Please let us know if that’s a possibility.
   Gratefully,
   Leah

Reply
[https://www.airbnb.com/hosting/thread/2761688469?thread_type=home_booking]

You can also respond by replying directly to this email.

GUESTS

2 adults, 1 pet`;
t('airbnb express message', () => {
  const p = g.parseAirbnbExpress_('RE: Reservation for Covered Deck, Fire Pit, Hot Tub, Outdoor Shower, Feb 10 – 12', expressBody);
  assert.equal(p.status, 'ok'); assert.equal(p.name, 'Leah'); assert.equal(p.dates, 'Feb 10 – 12');
  assert.ok(p.message.startsWith('Hi\nI hope this message')); assert.ok(p.message.endsWith('Leah'));
  assert.equal(p.ref, 'airbnb-thread 2761688469'); assert.equal(p.type, 'Message');
});
t('airbnb express reaction + inquiry', () => {
  const b = expressBody.replace(/   Hi[\s\S]*?   Leah\n/, '   Reacted 👍 to "Hi Chiara, We"\n');
  const p = g.parseAirbnbExpress_('RE: Inquiry for Covered Deck, Fire Pit, Hot Tub, Outdoor Shower, Dec 19 – 20', b);
  assert.equal(p.type, 'Reaction'); assert.equal(p.dates, 'Dec 19 – 20');
});
t('airbnb express unreadable -> needs_review, no money, no links', () => {
  const p = g.parseAirbnbExpress_('RE: x', 'some new layout\nYOU EARN $566.99\nhttps://a.b\nhello there');
  assert.equal(p.status, 'needs_review'); assert.ok(!/\$|https/.test(p.message)); assert.ok(/hello there/.test(p.message));
});

const confirmed = `%opentrack%
https://www.airbnb.com/?src_section=BOOKING_EMAIL_HEADER

NEW BOOKING CONFIRMED! CHIARA ARRIVES JAN 22.

Send a message to confirm check-in details or welcome Chiara.

https://www.airbnb.com/hosting/reservations/details/HMHPFCSYBE?isPending=true Chiara Legaluppi

                                                                                       [https://www.airbnb.com/hosting/reservations/details/HMHPFCSYBE]

                                                                                          Identity verified · 2 reviews

                                                                                          Baltimore, MD

Hi Brett! Nice to virtually meet you, I am Chiara. I have read the house rules and will complete the
verification as well as purchase a damage waiver through Superhog asap.

We (my boyfriend and I) are excited to come visit your beautiful cabin getaway. My birthday is on
January 25th and we wanted to spend some time away from work and our busy lives to celebrate, relax
and enjoy the beautiful wilderness.

Send Chiara a MessageSend Chiara a Message
[https://www.airbnb.com/hosting/thread/2758123354?thread_type=home_booking]

COVERED DECK, FIRE PIT, HOT TUB, OUTDOOR SHOWER

Check-in Checkout

Fri, Jan 22, 2027 Mon, Jan 25, 2027

4:00 PM 11:00 AM

CONFIRMATION CODE
HMHPFCSYBE

GUEST PAID

$173.67 x 3 nights $521.00
YOU EARN $566.99`;
t('airbnb confirmed booking note', () => {
  const p = g.parseAirbnbAutomated_('Reservation confirmed - Chiara Legaluppi arrives Jan 22', confirmed);
  assert.equal(p.status, 'ok'); assert.equal(p.name, 'Chiara Legaluppi'); assert.equal(p.type, 'Booking note');
  assert.equal(p.dates, 'Fri, Jan 22, 2027 Mon, Jan 25, 2027');
  assert.ok(p.message.startsWith('Hi Brett! Nice')); assert.ok(p.message.endsWith('wilderness.'));
  assert.ok(!/\$/.test(p.message)); assert.equal(p.ref, 'conf HMHPFCSYBE / airbnb-thread 2758123354');
});
t('airbnb confirmed with no note -> no_message', () => {
  const b = confirmed.replace(/Hi Brett![\s\S]*?wilderness\.\n\n/, '');
  assert.equal(g.parseAirbnbAutomated_('Reservation confirmed - Chiara Legaluppi arrives Jan 22', b).status, 'no_message');
});
t('airbnb one-line note on same line as Send', () => {
  const b = confirmed.replace(/Hi Brett![\s\S]*?wilderness\.\n\nSend Chiara a MessageSend Chiara a Message/, 'Anniversary trip Send Julie a MessageSend Julie a Message');
  assert.equal(g.parseAirbnbAutomated_('Reservation confirmed - Julie Miller arrives Nov 5', b).message, 'Anniversary trip');
});

const request = `%opentrack%

RESPOND TO LEAH’S REQUEST

Accept/Decline
[https://www.airbnb.com/hosting/reservations/details/HMJS5B98C2?isPending=true]

Leah

[https://www.airbnb.com/hosting/reservations/details/HMJS5B98C2]

   Identity verified

   On Airbnb since 2026

“Hi
I hope this message finds you well. My hubby, pup and I are hoping to book your home in February
Please let us know if that’s a possibility.
Gratefully,
Leah ”

https://www.airbnb.com/rooms/1196655912691677499

Check-in Checkout

Wed, Feb 10, 2027 Fri, Feb 12, 2027

POTENTIAL EARNINGS
Based on your rate of $159 per night`;
t('airbnb booking request', () => {
  const p = g.parseAirbnbAutomated_('Pending: Reservation Request at Covered Deck, Fire Pit, Hot Tub, Outdoor Shower for Feb 10 – 12, 2027', request);
  assert.equal(p.type, 'Booking request'); assert.equal(p.name, 'Leah'); assert.equal(p.status, 'ok');
  assert.ok(p.message.startsWith('Hi\nI hope')); assert.ok(p.message.endsWith('Leah'));
  assert.equal(p.dates, 'Wed, Feb 10, 2027 Fri, Feb 12, 2027');
});

const inquiry = `%opentrack%

RESPOND TO CIERRA’S INQUIRY

Cierra

[https://www.airbnb.com/hosting/thread/2691673978?thread_type=home_booking]

Identity verified · 7 reviews

Columbus, OH

Hello! We were looking at renting this property for this
upcoming Sunday to Monday. Is there any chance that there
would be an option for earlier check-in? Just trying to
figure out timing for when we would be in the area.

Pre-approve / DeclinePre-approve / Decline
[https://www.airbnb.com/hosting/thread/2691673978]

Check-in Checkout

Sun, Oct 11 Mon, Oct 12`;
t('airbnb inquiry (unindented location skipped)', () => {
  const p = g.parseAirbnbAutomated_('Inquiry for Covered Deck, Fire Pit, Hot Tub, Outdoor Shower for Oct 11 – 12, 2026', inquiry);
  assert.equal(p.type, 'Inquiry'); assert.equal(p.name, 'Cierra'); assert.equal(p.ref, 'airbnb-thread 2691673978');
  assert.ok(p.message.startsWith('Hello! We were')); assert.ok(p.message.endsWith('in the area.'));
  assert.equal(p.dates, 'Sun, Oct 11 Mon, Oct 12');
});

const vrbo = `Vrbo: Karl Hein has replied to your message

Hi Brett,

Thanks for all of the info. Looking back through my emails from Vrbo (and Truvi) and I am not seeing any message with a door code. Should I already have it, or will I get that the day of check-in (Dec 17th)? Thanks!

-------We're here to help. Visit our Help Centre for useful info and FAQs.

© 2026 Vrbo`;
t('vrbo message', () => {
  const p = g.parseGuestEmail_('Karl Hein <sender@messages.homeaway.com>', 'Reservation from Karl Hein: Dec 17 - Dec 19, 2026 - Vrbo #4105169', vrbo,
    '<td>Reservation ID</td><td>12363846</td>');
  assert.equal(p.platform, 'Vrbo'); assert.equal(p.name, 'Karl Hein'); assert.equal(p.dates, 'Dec 17 - Dec 19, 2026');
  assert.ok(p.message.startsWith('Hi Brett,')); assert.ok(p.message.endsWith('Thanks!')); assert.equal(p.ref, 'vrbo-res 12363846');
});
t('vrbo one-liner + inquiry subject', () => {
  const b = 'Vrbo: Chris Kalvi has replied to your message\n\nI did get confirmation all of my Truvi steps were completed.\n\n-------We\'re here';
  const p = g.parseVrbo_('Inquiry from Chris Kalvi: Nov 21 - Nov 23, 2026 - Vrbo #4105169', b, '');
  assert.equal(p.type, 'Inquiry message'); assert.equal(p.message, 'I did get confirmation all of my Truvi steps were completed.');
});
t('vrbo unknown layout -> needs_review', () => {
  assert.equal(g.parseVrbo_('Reservation from X: a - Vrbo', 'Your booking was cancelled', '').status, 'needs_review');
});
const NB = String.fromCharCode(0xa0), THIN = String.fromCharCode(0x2009);
t('non-breaking spaces around dates', () => {
  const p = g.parseGuestEmail_('express@airbnb.com', 'RE: Reservation for Covered Deck, Fire Pit, Hot Tub, Outdoor Shower, Feb' + NB + '10' + THIN + '–' + THIN + '12', expressBody);
  assert.equal(p.dates, 'Feb 10 – 12');
  const c = g.parseGuestEmail_('automated@airbnb.com', 'Reservation confirmed - Chiara Legaluppi arrives Jan' + NB + '22', confirmed.replace('Check-in Checkout', 'Check-in' + NB + 'Checkout'));
  assert.equal(c.dates, 'Fri, Jan 22, 2027 Mon, Jan 25, 2027');
});
t('check-in line with tabs / wide gaps / CRLF', () => {
  const b = confirmed.replace('Check-in Checkout\n\nFri', 'Check-in\t\tCheckout\r\n\r\n   Fri');
  assert.equal(g.parseAirbnbAutomated_('Reservation confirmed - Chiara Legaluppi arrives Jan 22', b).dates, 'Fri, Jan 22, 2027 Mon, Jan 25, 2027');
});
t('real Gmail layout: padded Check-in line, CRLF, double space between dates', () => {
  const b = confirmed.replace('Check-in Checkout\n\nFri, Jan 22, 2027 Mon, Jan 25, 2027\n', 'Check-in            Checkout\r\n                 \r\nFri, Jan 22, 2027  Mon, Jan 25, 2027\r\n');
  assert.equal(g.parseGuestEmail_('automated@airbnb.com', 'Reservation confirmed - Chiara Legaluppi arrives Jan 22', b).dates, 'Fri, Jan 22, 2027 Mon, Jan 25, 2027');
});
console.log(n + ' passed');
