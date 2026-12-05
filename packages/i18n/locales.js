// Google Search display languages, Chrome, Android system locales and Apple's System Language list.
export const interfaceLocales = Object.freeze([
  'ach', 'af', 'ak', 'am', 'ar', 'as', 'az', 'ban', 'be', 'bem', 'bg', 'bn', 'br', 'bs',
  'ca', 'ceb', 'chr', 'ckb', 'co', 'crs', 'cs', 'cy', 'da', 'de', 'ee', 'el', 'en', 'eo',
  'es', 'es-419', 'et', 'eu', 'fa', 'fi', 'fil', 'fo', 'fr', 'fr-CA', 'fy', 'ga', 'gaa',
  'gd', 'gl', 'gn', 'gu', 'ha', 'haw', 'he', 'hi', 'hr', 'ht', 'hu', 'hy', 'ia', 'id',
  'ig', 'is', 'it', 'ja', 'jv', 'ka', 'kg', 'kk', 'km', 'kn', 'ko', 'kri', 'ky', 'la',
  'lg', 'ln', 'lo', 'loz', 'lt', 'lua', 'lv', 'mfe', 'mg', 'mi', 'mk', 'ml', 'mn', 'mr',
  'ms', 'mt', 'my', 'nb', 'ne', 'nl', 'nn', 'nso', 'ny', 'nyn', 'oc', 'om', 'or', 'pa',
  'pcm', 'pl', 'ps', 'pt-BR', 'pt-PT', 'qu', 'rm', 'rn', 'ro', 'ru', 'rw', 'sd', 'si',
  'sk', 'sl', 'sn', 'so', 'sq', 'sr', 'sr-Latn', 'sr-ME', 'st', 'su', 'sv', 'sw', 'ta',
  'te', 'tg', 'th', 'ti', 'tk', 'tn', 'to', 'tr', 'tt', 'tum', 'tw', 'ug', 'uk', 'ur',
  'uz', 'vi', 'wo', 'xh', 'yi', 'yo', 'yue', 'zh-Hans', 'zh-Hant', 'zh-HK', 'zu',
]);

export const interfaceLanguageCookie = 'wherewear-browser-language';
export const interfacePreferenceCookie = 'wherewear-site-language';

const supported = new Set(interfaceLocales);
const rtlScripts = new Set(['Arab', 'Hebr', 'Thaa', 'Nkoo', 'Adlm', 'Rohg', 'Syrc']);

export function siteLanguage(value) {
  return supported.has(value) ? value : '';
}

function parseLocale(tag) {
  if (typeof tag !== 'string' || tag.length > 100) return undefined;
  try {
    return new Intl.Locale(tag);
  } catch {
    return undefined;
  }
}

export function firstBrowserLocale(languages) {
  for (const tag of languages) {
    const locale = parseLocale(tag);
    if (locale) return /^tw(?:-|$)/i.test(tag) ? locale.baseName.replace(/^ak/, 'tw') : locale.baseName;
  }
  return '';
}

export function languagePreferences(header = '') {
  return header.split(',').slice(0, 20).map((part) => {
    const [tag, weight] = part.trim().split(';');
    const quality = weight === undefined ? 1 : Number(weight.trim().match(/^q=(.*)$/i)?.[1]);
    return { tag, quality };
  }).filter(({ quality }) => quality > 0 && quality <= 1)
    .sort((a, b) => b.quality - a.quality).map(({ tag }) => tag);
}

export function resolveInterface(languages = []) {
  for (const tag of languages) {
    const locale = parseLocale(tag);
    if (!locale) continue;
    const { language, region, script } = locale;
    const twi = /^tw(?:-|$)/i.test(tag);
    const base = { cnr: 'sr-ME', jw: 'jv', no: 'nb', tl: 'fil' }[language] ?? language;
    const inferredScript = locale.maximize().script;
    const chinese = base === 'zh' ? (inferredScript === 'Hans' ? 'zh-Hans' : region === 'HK' ? 'zh-HK' : 'zh-Hant') : undefined;
    const spanish = base === 'es' && region && region !== 'ES' ? 'es-419' : undefined;
    const portuguese = base === 'pt' ? (region && region !== 'BR' ? 'pt-PT' : 'pt-BR') : undefined;
    const key = [twi && 'tw', locale.baseName, chinese, spanish, portuguese, script && `${base}-${script}`, base]
      .find((candidate) => supported.has(candidate));
    if (key) return { key, locale: twi ? locale.baseName.replace(/^ak/, 'tw') : locale.baseName, dir: rtlScripts.has(inferredScript) ? 'rtl' : 'ltr' };
  }
  return { key: 'en', locale: 'en', dir: 'ltr' };
}

export function resolveBrowserInterface({ language, languages = [] }) {
  return resolveInterface([language, ...languages]);
}

export function createTranslator(messages = {}) {
  return (message, values) => {
    if (typeof message !== 'string') return message;
    const translated = Object.hasOwn(messages, message)
      ? message.match(/^\s*/u)[0] + messages[message].trim() + message.match(/\s*$/u)[0] : message;
    return values ? translated.replace(/\{(\w+)\}/g, (token, key) =>
      Object.hasOwn(values, key) ? values[key] : token) : translated;
  };
}
