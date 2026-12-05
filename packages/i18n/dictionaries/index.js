import locales from './available.json' with { type: 'json' };
import messages from '../messages.json' with { type: 'json' };

const sourceMessages = Object.fromEntries(messages.map((message) => [message, message]));

export async function readPreparedInterface(locale) {
  if (!locales.includes(locale)) return null;
  const prepared = (await import(`./${locale}.json`, { with: { type: 'json' } })).default;
  return { ...sourceMessages, ...prepared };
}
