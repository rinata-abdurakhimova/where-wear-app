import locales from './available.json' with { type: 'json' };

export async function readPreparedInterface(locale) {
  if (!locales.includes(locale)) return null;
  return (await import(`./${locale}.json`, { with: { type: 'json' } })).default;
}
