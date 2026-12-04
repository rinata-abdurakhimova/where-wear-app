import { load } from 'cheerio/slim';
import { isCountryCode } from '../../../packages/geo/countries.js';
import { retailerAddress, retailerDomain, retailerWebsite, readRetailerDocument } from './retailer-source.js';

const countryNames = {
  UA: 'ukraine|україн[ауі]|ukrainę|ukraina',
  DE: 'germany|deutschland|німеччин[ауі]|niemcy',
  PL: 'poland|polsk[iaę]|польщ[ауі]',
  GB: 'united kingdom|uk|great britain|велик[ауі] британі[яюї]',
  US: 'united states(?: of america)?|usa|сша'
};
const regionNames = new Intl.DisplayNames('en', { type: 'region' });
const shippingWords = 'ship(?:s|ping)?|deliver(?:s|y)?|достав(?:ка|к[уиє]|ляємо|ляє|ляється)|відправляємо|versand|lieferung|liefern|dostaw[ayę]|wysyłk[aię]';
const conditional = /\b(?:may|might|contact|quote|exceptions?|excluding|if)\b|(?:^|\s)(?:уточнюйте|можливо|крім|якщо)(?:\s|$)/iu;
export const isShippingLabel = (label) => /\b(?:shipping|delivery|versand|lieferung|dostaw[ayę]|wysyłk[aię])\b|доставк[ауиі]/iu.test(label);

export function documentText(selection) {
  if (!selection.length) return '';
  const content = selection.clone();
  content.find('script,style,noscript,template,[hidden],[aria-hidden="true"]').remove();
  content.find('br,p,li,dd,dt,h1,h2,h3,h4,td,div').after('\n');
  return content.text().replace(/[^\S\n]+/g, ' ').replace(/\n[\s\n]*/g, '\n').trim();
}

function matchesCountry(value, country) {
  if (typeof value !== 'string') return false;
  const name = value.trim();
  return name.toUpperCase() === country ||
    (isCountryCode(country) && name.toLowerCase() === regionNames.of(country).toLowerCase()) ||
    (Object.hasOwn(countryNames, country) && new RegExp(`^(?:${countryNames[country]})$`, 'iu').test(name));
}

const asArray = (value) => Array.isArray(value) ? value : value == null ? [] : [value];

export function offerDelivery(offers, country, sourceUrl, resolve) {
  const statuses = new Set();
  for (const offer of offers) {
    for (const details of asArray(offer.shippingDetails).map(resolve)) {
      if (!details || !asArray(details.shippingDestination).map(resolve).some((destination) =>
        destination && !destination.addressRegion && !destination.postalCode && !destination.postalCodeRange &&
        !destination.addressLocality && asArray(destination.addressCountry).some((value) =>
          matchesCountry(value?.name ?? value, country)))) continue;
      statuses.add(details.doesNotShip === true || details.doesNotShip === 'true' ? 'unavailable' : 'confirmed');
    }
  }
  if (!statuses.size) return null;
  return { status: statuses.size === 1 ? [...statuses][0] : 'unknown', sourceUrl, scope: 'product' };
}

export function policyDelivery(text, country, sourceUrl, scope = 'retailer') {
  if (!Object.hasOwn(countryNames, country)) return null;
  const destination = `(?:to|within|across|throughout|in|до|по|в|у|nach|innerhalb|auf|na)\\s+(?:the\\s+|всій території\\s+|всій\\s+)?(?:${countryNames[country]})(?!\\p{L})`;
  const statement = new RegExp(`(?:^|[^\\p{L}])(?<negative>no|not|never|kein\\p{L}*|nicht|brak|nie|не)?\\s*(?:${shippingWords})(?!\\p{L})(?<qualifiers>[^,]{0,55}?)\\s+${destination}(?<suffix>.*)`, 'iu');
  const unavailable = /\b(?:not (?:available|offered|supported)|unavailable|nicht möglich|nicht verfügbar|niedostępna)\b|не\s+(?:доступн\p{L}*|здійсню\p{L}*|відправля\p{L}*)/iu;
  const statuses = new Set();
  const sentences = text.match(/[^\n.!?;]+[.!?;]?/gu) ?? [];
  for (const [index, sentence] of sentences.entries()) {
    const match = statement.exec(sentence);
    if (!match || conditional.test(sentence) || /\bonly\b|лише|тільки/iu.test(match.groups.suffix) ||
        /\b(?:return|returns)\b|повернення|zwrot|rücksendung/iu.test(sentence)) continue;
    if (sentence.endsWith('?')) {
      const answer = sentences[index + 1]?.trim();
      if (/^(?:yes|так|ja)(?:[,.!]|\s)/iu.test(answer ?? '') && !conditional.test(answer)) statuses.add('confirmed');
      continue;
    }
    statuses.add(match.groups.negative || unavailable.test(match.groups.qualifiers + ' ' + match.groups.suffix)
      ? 'unavailable' : 'confirmed');
  }
  if (!statuses.size) return null;
  return { status: statuses.size === 1 ? [...statuses][0] : 'unknown', sourceUrl, scope };
}

export function retailerPolicyUrl($, productUrl) {
  const explicit = $('a[href]').toArray().find((link) => {
    const href = $(link).attr('href');
    const url = URL.parse(href, productUrl);
    return url?.protocol === 'https:' && retailerWebsite(url.href) &&
      retailerDomain(url.hostname) === retailerDomain(productUrl.hostname) && url.pathname !== productUrl.pathname &&
      /(?:shipping|delivery|dostavk|versand|lieferung|dostaw|wysylk)/i.test(url.pathname) &&
      isShippingLabel($(link).text());
  });
  return explicit ? new URL($(explicit).attr('href'), productUrl).href : undefined;
}

export async function readRetailerHtml(url, signal) {
  if (url.protocol !== 'https:' || !retailerWebsite(url.href)) throw new Error('Invalid retailer URL.');
  const address = await retailerAddress(url.hostname);
  return readRetailerDocument(url, address, signal, { accept: 'text/html', types: ['text/html', 'application/xhtml+xml'] });
}

export function retailerPolicyDelivery(policyUrl, country, signal, cache) {
  if (!policyUrl) return null;
  const key = `${country} ${policyUrl}`;
  if (!cache.has(key)) {
    cache.set(key, (async () => {
      const $ = load(await readRetailerHtml(new URL(policyUrl), signal));
      const main = $('main, [role="main"], #main').first();
      const body = main.length ? main : $('body');
      body.find('footer,nav,header').remove();
      return policyDelivery(documentText(body), country, policyUrl);
    })().catch(() => null));
  }
  return cache.get(key);
}
