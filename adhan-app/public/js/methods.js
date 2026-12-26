// Calculation methods, and the one each country normally uses.
import { CalculationMethod, CalculationParameters, Rounding } from '../vendor/adhan/adhan.js';

// The angles and minute margins below follow what each authority publishes (sources in README).
const angles = (fajr, isha, adjust = {}, rounding = Rounding.Nearest) => () => {
  const params = new CalculationParameters('Other', fajr, isha);
  Object.assign(params.methodAdjustments, adjust);
  params.rounding = rounding;
  return params;
};

export const METHODS = {
  mwl: CalculationMethod.MuslimWorldLeague,
  egypt: angles(19.5, 17.5),
  makkah: CalculationMethod.UmmAlQura,
  karachi: CalculationMethod.Karachi,
  isna: CalculationMethod.NorthAmerica,
  moonsighting: CalculationMethod.MoonsightingCommittee,
  uae: angles(18, 18, { sunrise: -3, dhuhr: 2, maghrib: 3 }),
  oman: angles(18, 18, { dhuhr: 5, asr: 5, maghrib: 5 }),
  kuwait: CalculationMethod.Kuwait,
  qatar: CalculationMethod.Qatar,
  jordan: angles(18, 18, { maghrib: 5 }),
  turkey: CalculationMethod.Turkey,
  tehran: CalculationMethod.Tehran,
  singapore: CalculationMethod.Singapore,
  indonesia: angles(20, 18, { fajr: 2, sunrise: -3, dhuhr: 3, asr: 2, maghrib: 2, isha: 2 }, Rounding.Up),
  malaysia: angles(18, 18),
  morocco: angles(19, 17, { dhuhr: 5, maghrib: 3 }),
  algeria: angles(18, 17, { maghrib: 3 }, Rounding.Up),
  tunisia: angles(18, 18, { dhuhr: 7, maghrib: 2 }),
  france: angles(12, 12),
  russia: angles(16, 15),
};

const BY_COUNTRY = {
  egypt: 'EG SY LB PS IL IQ SD LY SS',
  makkah: 'SA YE BH',
  karachi: 'PK IN BD AF LK NP',
  isna: 'US CA',
  moonsighting: 'GB IE',
  uae: 'AE',
  oman: 'OM',
  kuwait: 'KW',
  qatar: 'QA',
  jordan: 'JO',
  turkey: 'TR',
  tehran: 'IR',
  singapore: 'SG BN',
  indonesia: 'ID',
  malaysia: 'MY',
  morocco: 'MA EH',
  algeria: 'DZ',
  tunisia: 'TN',
  france: 'FR',
  russia: 'RU',
};

const METHOD_OF = new Map(
  Object.entries(BY_COUNTRY).flatMap(([method, list]) => list.split(' ').map((cc) => [cc, method])),
);
const HANAFI = new Set('PK IN BD AF UZ KZ KG TJ TM'.split(' '));

// Towns where the app follows a mosque: the minutes its own table adds to the country's method.
const MOSQUES = [
  {
    name: 'Middlesbrough Central Masjid',
    town: 'Middlesbrough',
    country: 'GB',
    // From its table for one day, 26 December 2026. The rest of the year is still to be compared.
    minutes: { fajr: 3, sunrise: 4, dhuhr: 5, asr: 11, maghrib: 3, isha: 7 },
  },
];

/** The mosque whose minutes apply, unless the person has chosen a method or an Asr themselves. */
export const mosqueFor = ({ latin, country }, { method, madhab }) => (
  method === 'auto' && madhab === 'auto'
    ? MOSQUES.find((m) => m.town === latin && m.country === country) : undefined);

export const methodFor = (country) => METHOD_OF.get(country) ?? 'mwl';
export const madhabFor = (country) => (HANAFI.has(country) ? 'hanafi' : 'shafi');
