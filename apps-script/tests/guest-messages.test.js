const assert = require('assert');
const g = require('../tasks-sync/GuestMessages.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };

const expressBody = `%opentrack%
https://www.airbnb.com/?c=x

RESERVATION FOR COVERED DECK, FIRE PIT, HOT TUB, OUTDOOR SHOWER, FEB 10 – 12

For your protection and safety, always communicate through Airbnb
[https://www.airbnb.com/help/article/209?c=x].

   ROBIN

   Booker

   Hi
   Hoping to book your place for a quiet weekend
   with our dog. Is that possible?
   Thanks,
   Robin

Reply
[https://www.airbnb.com/hosting/thread/1000000001?thread_type=home_booking]

You can also respond by replying directly to this email.

GUESTS

2 adults, 1 pet`;
t('airbnb express message', () => {
  const p = g.parseAirbnbExpress_('RE: Reservation for Covered Deck, Fire Pit, Hot Tub, Outdoor Shower, Feb 10 – 12', expressBody);
  assert.equal(p.status, 'ok'); assert.equal(p.name, 'Robin'); assert.equal(p.dates, 'Feb 10 – 12');
  assert.ok(p.message.startsWith('Hi\nHoping to book')); assert.ok(p.message.endsWith('Robin'));
  assert.equal(p.ref, 'airbnb-thread 1000000001'); assert.equal(p.type, 'Message');
});
t('airbnb express reaction + inquiry', () => {
  const b = expressBody.replace(/   Hi[\s\S]*?   Robin\n/, '   Reacted 👍 to "Hi Pat, We"\n');
  const p = g.parseAirbnbExpress_('RE: Inquiry for Covered Deck, Fire Pit, Hot Tub, Outdoor Shower, Dec 19 – 20', b);
  assert.equal(p.type, 'Reaction'); assert.equal(p.dates, 'Dec 19 – 20');
});
t('airbnb express unreadable -> needs_review, no money, no links', () => {
  const p = g.parseAirbnbExpress_('RE: x', 'some new layout\nYOU EARN $566.99\nhttps://a.b\nhello there');
  assert.equal(p.status, 'needs_review'); assert.ok(!/\$|https/.test(p.message)); assert.ok(/hello there/.test(p.message));
});

const confirmed = `%opentrack%
https://www.airbnb.com/?src_section=BOOKING_EMAIL_HEADER

NEW BOOKING CONFIRMED! PAT ARRIVES JAN 22.

Send a message to confirm check-in details or welcome Pat.

https://www.airbnb.com/hosting/reservations/details/HMTEST0001?isPending=true Pat Example

                                                                                       [https://www.airbnb.com/hosting/reservations/details/HMTEST0001]

                                                                                          Identity verified · 2 reviews

                                                                                          Springfield, ST

Hi there! I am Pat. I have read the house rules and will finish the
verification steps soon.

We are looking forward to a quiet weekend away and plan to cook, hike, relax
and enjoy the wilderness.

Send Pat a MessageSend Pat a Message
[https://www.airbnb.com/hosting/thread/1000000002?thread_type=home_booking]

COVERED DECK, FIRE PIT, HOT TUB, OUTDOOR SHOWER

Check-in Checkout

Fri, Jan 22, 2027 Mon, Jan 25, 2027

4:00 PM 11:00 AM

CONFIRMATION CODE
HMTEST0001

GUEST PAID

$173.67 x 3 nights $521.00
YOU EARN $566.99`;
t('airbnb confirmed booking note', () => {
  const p = g.parseAirbnbAutomated_('Reservation confirmed - Pat Example arrives Jan 22', confirmed);
  assert.equal(p.status, 'ok'); assert.equal(p.name, 'Pat Example'); assert.equal(p.type, 'Booking note');
  assert.equal(p.dates, 'Fri, Jan 22, 2027 Mon, Jan 25, 2027');
  assert.ok(p.message.startsWith('Hi there! I am Pat')); assert.ok(p.message.endsWith('wilderness.'));
  assert.ok(!/\$/.test(p.message)); assert.equal(p.ref, 'conf HMTEST0001 / airbnb-thread 1000000002');
});
t('airbnb confirmed with no note -> no_message', () => {
  const b = confirmed.replace(/Hi there![\s\S]*?wilderness\.\n\n/, '');
  assert.equal(g.parseAirbnbAutomated_('Reservation confirmed - Pat Example arrives Jan 22', b).status, 'no_message');
});
t('airbnb one-line note on same line as Send', () => {
  const b = confirmed.replace(/Hi there![\s\S]*?wilderness\.\n\nSend Pat a MessageSend Pat a Message/, 'Weekend trip Send Sam a MessageSend Sam a Message');
  assert.equal(g.parseAirbnbAutomated_('Reservation confirmed - Sam Sample arrives Nov 5', b).message, 'Weekend trip');
});

const request = `%opentrack%

RESPOND TO ROBIN’S REQUEST

Accept/Decline
[https://www.airbnb.com/hosting/reservations/details/HMTEST0002?isPending=true]

Robin

[https://www.airbnb.com/hosting/reservations/details/HMTEST0002]

   Identity verified

   On Airbnb since 2026

“Hi
Hoping to book your place for a quiet weekend with our dog. Is that possible?
Thanks,
Robin ”

https://www.airbnb.com/rooms/1000000000000000001

Check-in Checkout

Wed, Feb 10, 2027 Fri, Feb 12, 2027

POTENTIAL EARNINGS
Based on your rate of $159 per night`;
t('airbnb booking request', () => {
  const p = g.parseAirbnbAutomated_('Pending: Reservation Request at Covered Deck, Fire Pit, Hot Tub, Outdoor Shower for Feb 10 – 12, 2027', request);
  assert.equal(p.type, 'Booking request'); assert.equal(p.name, 'Robin'); assert.equal(p.status, 'ok');
  assert.ok(p.message.startsWith('Hi\nHoping')); assert.ok(p.message.endsWith('Robin'));
  assert.equal(p.dates, 'Wed, Feb 10, 2027 Fri, Feb 12, 2027');
});

const inquiry = `%opentrack%

RESPOND TO JORDAN’S INQUIRY

Jordan

[https://www.airbnb.com/hosting/thread/1000000003?thread_type=home_booking]

Identity verified · 7 reviews

Anytown, ST

Hello! We are looking at this place for a
Sunday to Monday stay. Is there any chance of an
earlier check-in? Trying to plan when we
would be in the area.

Pre-approve / DeclinePre-approve / Decline
[https://www.airbnb.com/hosting/thread/1000000003]

Check-in Checkout

Sun, Oct 11 Mon, Oct 12`;
t('airbnb inquiry (unindented location skipped)', () => {
  const p = g.parseAirbnbAutomated_('Inquiry for Covered Deck, Fire Pit, Hot Tub, Outdoor Shower for Oct 11 – 12, 2026', inquiry);
  assert.equal(p.type, 'Inquiry'); assert.equal(p.name, 'Jordan'); assert.equal(p.ref, 'airbnb-thread 1000000003');
  assert.ok(p.message.startsWith('Hello! We are')); assert.ok(p.message.endsWith('in the area.'));
  assert.equal(p.dates, 'Sun, Oct 11 Mon, Oct 12');
});

const vrbo = `Vrbo: Alex Tester has replied to your message

Hi there,

Thanks for the info. When should I expect the arrival instructions? Thanks!

-------We're here to help. Visit our Help Centre for useful info and FAQs.

© 2026 Vrbo`;
t('vrbo message', () => {
  const p = g.parseGuestEmail_('Alex Tester <sender@messages.homeaway.com>', 'Reservation from Alex Tester: Dec 17 - Dec 19, 2026 - Vrbo #4105169', vrbo,
    '<td>Reservation ID</td><td>10000001</td>');
  assert.equal(p.platform, 'Vrbo'); assert.equal(p.name, 'Alex Tester'); assert.equal(p.dates, 'Dec 17 - Dec 19, 2026');
  assert.ok(p.message.startsWith('Hi there,')); assert.ok(p.message.endsWith('Thanks!')); assert.equal(p.ref, 'vrbo-res 10000001');
});
t('vrbo one-liner + inquiry subject', () => {
  const b = 'Vrbo: Casey Placeholder has replied to your message\n\nAll of my pre-arrival steps are done.\n\n-------We\'re here';
  const p = g.parseVrbo_('Inquiry from Casey Placeholder: Nov 21 - Nov 23, 2026 - Vrbo #4105169', b, '');
  assert.equal(p.type, 'Inquiry message'); assert.equal(p.message, 'All of my pre-arrival steps are done.');
});
t('vrbo unknown layout -> needs_review', () => {
  assert.equal(g.parseVrbo_('Reservation from X: a - Vrbo', 'Your booking was cancelled', '').status, 'needs_review');
});
const NB = String.fromCharCode(0xa0), THIN = String.fromCharCode(0x2009);
t('non-breaking spaces around dates', () => {
  const p = g.parseGuestEmail_('express@airbnb.com', 'RE: Reservation for Covered Deck, Fire Pit, Hot Tub, Outdoor Shower, Feb' + NB + '10' + THIN + '–' + THIN + '12', expressBody);
  assert.equal(p.dates, 'Feb 10 – 12');
  const c = g.parseGuestEmail_('automated@airbnb.com', 'Reservation confirmed - Pat Example arrives Jan' + NB + '22', confirmed.replace('Check-in Checkout', 'Check-in' + NB + 'Checkout'));
  assert.equal(c.dates, 'Fri, Jan 22, 2027 Mon, Jan 25, 2027');
});
t('check-in line with tabs / wide gaps / CRLF', () => {
  const b = confirmed.replace('Check-in Checkout\n\nFri', 'Check-in\t\tCheckout\r\n\r\n   Fri');
  assert.equal(g.parseAirbnbAutomated_('Reservation confirmed - Pat Example arrives Jan 22', b).dates, 'Fri, Jan 22, 2027 Mon, Jan 25, 2027');
});
t('real Gmail layout: padded Check-in line, CRLF, double space between dates', () => {
  const b = confirmed.replace('Check-in Checkout\n\nFri, Jan 22, 2027 Mon, Jan 25, 2027\n', 'Check-in            Checkout\r\n                 \r\nFri, Jan 22, 2027  Mon, Jan 25, 2027\r\n');
  assert.equal(g.parseGuestEmail_('automated@airbnb.com', 'Reservation confirmed - Pat Example arrives Jan 22', b).dates, 'Fri, Jan 22, 2027 Mon, Jan 25, 2027');
});
console.log(n + ' passed');
