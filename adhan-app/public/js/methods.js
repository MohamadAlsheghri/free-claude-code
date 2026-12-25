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
  mwl: { label: 'رابطة العالم الإسلامي', build: CalculationMethod.MuslimWorldLeague },
  egypt: { label: 'الهيئة المصرية العامة للمساحة', build: angles(19.5, 17.5) },
  makkah: { label: 'جامعة أم القرى، مكة المكرمة', build: CalculationMethod.UmmAlQura },
  karachi: { label: 'جامعة العلوم الإسلامية، كراتشي', build: CalculationMethod.Karachi },
  isna: { label: 'الجمعية الإسلامية لأمريكا الشمالية', build: CalculationMethod.NorthAmerica },
  moonsighting: { label: 'لجنة رؤية الهلال', build: CalculationMethod.MoonsightingCommittee },
  uae: { label: 'الإمارات', build: angles(18, 18, { sunrise: -3, dhuhr: 2, maghrib: 3 }) },
  oman: { label: 'عُمان', build: angles(18, 18, { dhuhr: 5, asr: 5, maghrib: 5 }) },
  kuwait: { label: 'الكويت', build: CalculationMethod.Kuwait },
  qatar: { label: 'قطر', build: CalculationMethod.Qatar },
  jordan: { label: 'وزارة الأوقاف الأردنية', build: angles(18, 18, { maghrib: 5 }) },
  turkey: { label: 'رئاسة الشؤون الدينية التركية', build: CalculationMethod.Turkey },
  tehran: { label: 'معهد الجيوفيزياء، طهران', build: CalculationMethod.Tehran },
  singapore: { label: 'سنغافورة', build: CalculationMethod.Singapore },
  indonesia: {
    label: 'إندونيسيا',
    build: angles(20, 18, { fajr: 2, sunrise: -3, dhuhr: 3, asr: 2, maghrib: 2, isha: 2 }, Rounding.Up),
  },
  malaysia: { label: 'ماليزيا', build: angles(18, 18) },
  morocco: { label: 'المغرب', build: angles(19, 17, { dhuhr: 5, maghrib: 3 }) },
  algeria: { label: 'الجزائر', build: angles(18, 17, { maghrib: 3 }, Rounding.Up) },
  tunisia: { label: 'تونس', build: angles(18, 18, { dhuhr: 7, maghrib: 2 }) },
  france: { label: 'مسلمو فرنسا (12 درجة)', build: angles(12, 12) },
  russia: { label: 'الإدارة الدينية لمسلمي روسيا', build: angles(16, 15) },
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

export const methodFor = (country) => METHOD_OF.get(country) ?? 'mwl';
export const madhabFor = (country) => (HANAFI.has(country) ? 'hanafi' : 'shafi');
