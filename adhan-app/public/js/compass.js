// The compass of a phone or tablet, read only after the person asks for it.
const WAIT_MS = 3000;

/** Computers have these events too, but no compass behind them. */
export const mayHaveCompass = () => (
  'DeviceOrientationEvent' in globalThis && matchMedia('(any-pointer: coarse)').matches);

/** Degrees clockwise from magnetic north to the top of the screen. `null`: this event says nothing
 *  of north. `weak`: the device itself doubts the reading, and `heading` may be missing.
 *  `lean` is how far it tips to the right and towards the person. */
export function headingFrom(event, screenAngle = 0) {
  const lean = [event.gamma ?? 0, event.beta ?? 0];
  let heading;
  let weak = false;
  if (Number.isFinite(event.webkitCompassHeading)) { // iPhone and iPad
    const accuracy = event.webkitCompassAccuracy;
    if (accuracy < 0 || event.webkitCompassHeading < 0) return { heading: null, weak: true, lean };
    heading = event.webkitCompassHeading;
    weak = accuracy > 25;
  } else if (event.absolute && Number.isFinite(event.alpha)) {
    heading = 360 - event.alpha;
  } else return null;
  return { heading: (((heading + screenAngle) % 360) + 360) % 360, weak, lean };
}

/** Call from a tap: browsers that ask for permission do so only then. Resolves, once the compass has
 *  answered, to a function that stops it. Rejects with an Error whose message is a text's key. */
export async function watchHeading(onHeading) {
  // Anything but a clear no is worth a try: without permission the compass just stays silent.
  const answer = await DeviceOrientationEvent.requestPermission?.().catch(() => null);
  if (answer === 'denied') throw new Error('compass.denied');
  // Chrome has an event of its own for readings that know where north is.
  const name = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  return new Promise((resolve, reject) => {
    const stop = () => window.removeEventListener(name, read);
    const timer = setTimeout(() => {
      stop();
      reject(new Error('compass.none'));
    }, WAIT_MS);
    function read(event) {
      const reading = headingFrom(event, screen.orientation?.angle ?? window.orientation ?? 0);
      if (!reading) return;
      clearTimeout(timer);
      resolve(stop);
      onHeading(reading);
    }
    window.addEventListener(name, read);
  });
}
