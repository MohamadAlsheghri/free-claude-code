// The interface languages. The texts of each are in i18n/, under the same keys.
export const LANGUAGES = {
  ar: { name: 'العربية', dir: 'rtl' },
  en: { name: 'English', dir: 'ltr' },
  tr: { name: 'Türkçe', dir: 'ltr' },
  fr: { name: 'Français', dir: 'ltr' },
  de: { name: 'Deutsch', dir: 'ltr' },
  ur: { name: 'اردو', dir: 'rtl' },
  id: { name: 'Bahasa Indonesia', dir: 'ltr' },
};

let strings = {};
let current = 'ar';
export const language = () => current;

function parse(tag) {
  try {
    return new Intl.Locale(tag);
  } catch {
    return null;
  }
}

/** The chosen language, else the first of the device's that the app speaks, else English. */
export function pickLanguage(chosen, wanted) {
  if (Object.hasOwn(LANGUAGES, chosen)) return chosen;
  return wanted.map((tag) => parse(tag)?.language).find((l) => Object.hasOwn(LANGUAGES, l)) ?? 'en';
}

/** The device's own variant of a language (en-GB, en-US): it decides date order and the clock. */
export const localeFor = (id, wanted) => (
  wanted.map(parse).find((l) => l?.language === id)?.baseName ?? id);

export const t = (key, values = {}) => (
  (strings[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? ''));

/** Load a language, then switch the page to it. On failure nothing has changed. */
export async function setLanguage(id) {
  const response = await fetch(`i18n/${id}.json`);
  if (!response.ok) throw new Error(`language ${response.status}`);
  strings = await response.json();
  current = id;
  const root = document.documentElement;
  root.lang = id;
  root.dir = LANGUAGES[id].dir;
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = t(node.dataset.t);
  for (const node of document.querySelectorAll('[data-t-label]')) node.setAttribute('aria-label', t(node.dataset.tLabel));
  for (const node of document.querySelectorAll('[data-t-placeholder]')) node.placeholder = t(node.dataset.tPlaceholder);
}
