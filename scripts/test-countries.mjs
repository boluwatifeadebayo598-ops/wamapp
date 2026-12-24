// Run: node --experimental-strip-types scripts/test-countries.mjs
import { COUNTRIES, filterCountries, isCountry, DEFAULT_COUNTRY } from '../src/lib/countries.ts';
let n = 0, failed = 0;
const check = (name, cond, extra = '') => { n += 1; if (!cond) { failed += 1; console.error(`FAIL ${name} ${extra}`); } };
check('a full list (about 195)', COUNTRIES.length >= 190 && COUNTRIES.length <= 205, String(COUNTRIES.length));
check('no duplicates', new Set(COUNTRIES).size === COUNTRIES.length);
check('Nigeria and the other African giants are there', ['Nigeria', 'Ghana', 'Kenya', 'South Africa', 'Egypt', 'Ethiopia', 'Tanzania', 'Uganda', 'Cameroon', 'Senegal', "Côte d'Ivoire", 'Rwanda', 'Zambia', 'Zimbabwe'].every(isCountry));
check('alphabetical (accent-insensitive)', COUNTRIES.every((c, i) => i === 0 || COUNTRIES[i - 1].localeCompare(c, 'en', { sensitivity: 'base' }) <= 0));
check('default country is in the list', isCountry(DEFAULT_COUNTRY));
check('filter: starts-with first', filterCountries('ni')[0] === 'Nicaragua' || filterCountries('ni')[0] === 'Niger', filterCountries('ni').slice(0, 3).join());
check('filter: finds the middle of a name', filterCountries('africa').includes('South Africa') && filterCountries('africa').includes('Central African Republic'));
check('filter: accent-insensitive', filterCountries('cote').includes("Côte d'Ivoire") && filterCountries('turkiye').includes('Türkiye') && filterCountries('sao').includes('São Tomé and Príncipe'));
check('filter: empty = everything, nonsense = nothing', filterCountries('  ').length === COUNTRIES.length && filterCountries('zzzz').length === 0);
console.log(`${n - failed}/${n} country checks passed`);
if (failed) process.exit(1);
