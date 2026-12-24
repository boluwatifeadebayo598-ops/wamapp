// Run: node --experimental-strip-types scripts/test-geo.mjs
import { distanceMeters, isInsideGeofence, isDecisiveFix, fixVerdict, GEOFENCE_TOLERANCE_M } from '../src/utils/geo.ts';
import { parseCoordinate, splitCoordinatePair, checkCoordinateInputs } from '../src/utils/coords.ts';
import { validateHomeInput } from '../src/lib/homeLocationRules.ts';

let n = 0, failed = 0;
const check = (name, cond, extra = '') => { n++; if (!cond) { failed++; console.error('FAIL', name, extra); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// distance (metres)
check('same point', distanceMeters(6.5244, 3.3792, 6.5244, 3.3792) === 0);
check('1 deg lng at equator', near(distanceMeters(0, 0, 0, 1), 111195, 100));
check('1 deg lat anywhere', near(distanceMeters(6, 3, 7, 3), 111195, 100));
check('lat/lng order matters', distanceMeters(6.5244, 3.3792, 3.3792, 6.5244) > 300000);
check('symmetric', near(distanceMeters(6.5, 3.3, 6.6, 3.4), distanceMeters(6.6, 3.4, 6.5, 3.3), 1e-6));
check('negative latitude', near(distanceMeters(-33.8688, 151.2093, -33.8688, 151.2103), 92.5, 1.5), String(distanceMeters(-33.8688, 151.2093, -33.8688, 151.2103)));
check('across the equator', near(distanceMeters(-0.0005, 3, 0.0005, 3), 111.2, 0.5));
check('across the antimeridian', near(distanceMeters(0, 179.9995, 0, -179.9995), 111.2, 0.5));
check('Lagos to Abuja ~ 535 km', near(distanceMeters(6.5244, 3.3792, 9.0765, 7.3986) / 1000, 535, 10));
// fence
const fence = { lat: 6.5244, lng: 3.3792, radius_m: 200 };
check('inside', isInsideGeofence({ lat: 6.5250, lng: 3.3792 }, fence));
check('edge + tolerance (206 m)', isInsideGeofence({ lat: 6.5244 + 0.00185, lng: 3.3792 }, fence) && GEOFENCE_TOLERANCE_M === 10);
check('outside', !isInsideGeofence({ lat: 6.5244 + 0.0021, lng: 3.3792 }, fence));

// parsing
check('plain', parseCoordinate('6.5244') === 6.5244);
check('negative', parseCoordinate('-33.8688') === -33.8688);
check('spaces', parseCoordinate('  6.5244 ') === 6.5244);
check('decimal comma', parseCoordinate('6,5244') === 6.5244);
check('unicode minus', parseCoordinate('\u221233.8688') === -33.8688);
check('degree sign', parseCoordinate('6.5244°') === 6.5244);
check('S flips sign', parseCoordinate('33.8688° S') === -33.8688);
check('W flips sign', parseCoordinate('3.3792W') === -3.3792);
check('N/E keep sign', parseCoordinate('6.5 N') === 6.5 && parseCoordinate('3.3 E') === 3.3);
check('leading dot', parseCoordinate('.5') === 0.5);
check('empty', parseCoordinate('') === null && parseCoordinate('   ') === null);
check('letters', parseCoordinate('abc') === null);
check('exponent rejected', parseCoordinate('1e3') === null);
check('hex rejected', parseCoordinate('0x10') === null);
check('two dots rejected', parseCoordinate('6.5.2') === null);
check('thousands comma rejected', parseCoordinate('1,234,567') === null);
// pairs
check('pair comma space', JSON.stringify(splitCoordinatePair('6.5244, 3.3792')) === '{"lat":"6.5244","lng":"3.3792"}');
check('pair comma no space', splitCoordinatePair('6.5244,3.3792')?.lng === '3.3792');
check('pair space', splitCoordinatePair('6.5244 3.3792')?.lat === '6.5244');
check('pair negative', splitCoordinatePair('-33.8688, 151.2093')?.lat === '-33.8688');
check('pair semicolon with decimal commas', splitCoordinatePair('6,5244; 3,3792')?.lng === '3,3792');
check('single number is not a pair', splitCoordinatePair('6.5244') === null);
check('decimal comma single is not a pair', splitCoordinatePair('6,5244') === null);
// validation
let c = checkCoordinateInputs('6.5244', '3.3792', '200');
check('ok', c.ok && c.lat === 6.5244 && c.lng === 3.3792 && c.radius === 200);
c = checkCoordinateInputs('6,5244', '3,3792', '');
check('commas + default radius', c.ok && c.lat === 6.5244 && c.radius === 200);
check('lat 91', !checkCoordinateInputs('91', '3', '200').ok);
check('lng 181', !checkCoordinateInputs('6', '181', '200').ok);
check('lat -90 / lng -180 ok', checkCoordinateInputs('-90', '-180', '200').ok);
check('0,0', !checkCoordinateInputs('0', '0', '200').ok);
check('lat 0 alone ok', checkCoordinateInputs('0', '3.3', '200').ok);
check('radius 5', !checkCoordinateInputs('6', '3', '5').ok);
check('radius 6000', !checkCoordinateInputs('6', '3', '6000').ok);
check('radius 20 / 5000', checkCoordinateInputs('6', '3', '20').ok && checkCoordinateInputs('6', '3', '5000').ok);
check('garbage', !checkCoordinateInputs('six', '3', '200').ok);
check('empty message', !checkCoordinateInputs('', '', '200').ok);
// home location
check('home ok', validateHomeInput(6.4, 3.4, 150) === null);
check('home radius 29', validateHomeInput(6.4, 3.4, 29) !== null);
check('home radius 1001', validateHomeInput(6.4, 3.4, 1001) !== null);
check('home NaN', validateHomeInput(NaN, 3.4, 150) !== null);

if (failed) { console.error(`${failed} of ${n} FAILED`); process.exit(1); }
{
  const F = { lat: 6.5244, lng: 3.3792, radius_m: 200 };
  const at = (m, acc) => ({ lat: F.lat + m / 111320, lng: F.lng, accuracy: acc });
  check('decisive: well inside, rough signal (50 m away, +-100 m)', isDecisiveFix(at(50, 100), F));
  check('not decisive: near the edge with a rough signal', !isDecisiveFix(at(150, 100), F));
  check('decisive: clearly outside (600 m away, +-100 m)', isDecisiveFix(at(600, 100), F));
  check('not decisive: just outside with a rough signal (260 m, +-100 m)', !isDecisiveFix(at(260, 100), F));
  check('never decisive when worse than 200 m', !isDecisiveFix(at(10, 250), F) && !isDecisiveFix(at(5000, 250), F));
  check('never decisive without an accuracy value', !isDecisiveFix({ lat: F.lat, lng: F.lng, accuracy: null }, F));
  check('never decisive with a zero / negative accuracy', !isDecisiveFix(at(10, 0), F) && !isDecisiveFix(at(10, -5), F));
  check('inside means the server would accept it too (distance + accuracy <= radius)', isDecisiveFix(at(100, 100), F) && distanceMeters(at(100, 100).lat, at(100, 100).lng, F.lat, F.lng) <= F.radius_m + GEOFENCE_TOLERANCE_M);
}
console.log(`${n} geo checks passed`);

// ---- weak GPS: allowed when the person could be at the branch (same rule as the database)
{
  const F = { lat: 6.5244, lng: 3.3792, radius_m: 200 };
  const at = (m, acc) => ({ lat: 6.5244 + m / 111195, lng: 3.3792, accuracy: acc });
  check('weak GPS: at the branch with a 586 m signal is inside and flagged weak', (() => { const v = fixVerdict(at(0, 586), F); return v.inside && v.weak && v.usable; })());
  check('weak GPS: 3 km away with a 586 m signal is outside', !fixVerdict(at(3000, 586), F).inside);
  check('good signal 450 m away is outside', !fixVerdict(at(450, 20), F).inside);
  check('450 m away with a 300 m signal could be inside, so it is allowed (weak)', (() => { const v = fixVerdict(at(450, 300), F); return v.inside && v.weak; })());
  check('signal worse than 1000 m is not usable and never inside', (() => { const v = fixVerdict(at(0, 1500), F); return !v.usable && !v.inside; })());
  check('good signal inside is not flagged weak', (() => { const v = fixVerdict(at(50, 30), F); return v.inside && !v.weak; })());
  check('no accuracy value is judged by distance alone', fixVerdict({ lat: 6.5244, lng: 3.3792, accuracy: null }, F).inside);
}
