import { listedMaterial, normalizeCatalogSize, readCatalogSize } from './catalog-criteria.js';
import { catalogColor } from './interpret-catalog.js';
import { listingAudience } from './listing-audience.js';
import { readRetailerDocument, retailerAddress, retailerWebsite } from './retailer-source.js';

const array = (value) => (Array.isArray(value) ? value : value == null ? [] : [value]);
const clean = (value) => typeof value === 'string'
  ? value.replace(/<[^>]*>/g, ' ').replace(/&(?:nbsp|#160);/gi, ' ').replace(/\s+/g, ' ').trim() : '';
const unique = (values) => [...new Set(values.filter(Boolean))];
const type = (node, name) => array(node?.['@type']).some((entry) =>
  typeof entry === 'string' && entry.split('/').pop() === name);
const sizeValue = /^(?:[2-5]XL|X{0,3}S|[MМ]|X{0,4}L|(?:(?:EU|UK|US)\s*)?\d{1,3}(?:[/-]\d{1,3})?|W\s*\d{2,3}\s*[/ ]\s*L\s*\d{2,3})$/iu;
const validSizes = (values) => unique(values.flatMap((value) => clean(value).split(/\s*[,;·|]\s*|(?<=[A-Z])\s*\/\s*(?=[A-Z])/iu))
  .filter((value) => sizeValue.test(value)).map((value) => normalizeCatalogSize(value).toUpperCase()));

function labeledField(text, label) {
  return new RegExp(`(?:^|[^\\p{L}])(?:${label})\\s*:\\s*(.{1,160}?)(?=\\s+(?:[\\p{L} ]{2,30})\\s*:|[;·|]|\\.(?:\\s|$)|$)`, 'iu')
    .exec(text)?.[1]?.trim() ?? '';
}

export function indexedProductDetails(product) {
  const snippet = clean(product.description);
  const page = product.pageDetails ?? {};
  const labeledSizes = labeledField(snippet, 'sizes?|available sizes|розміри?|доступні розміри|größen?|rozmiary?');
  const titleSize = readCatalogSize(product.title);
  const sizeEvidence = validSizes([labeledSizes]);
  const snippetColor = catalogColor(labeledField(snippet, 'colou?rs?|колір|кольори|farbe|kolor'));
  const titleColor = catalogColor(product.title);
  return {
    sizes: page.sizes?.length ? page.sizes : sizeEvidence.length ? sizeEvidence : validSizes([titleSize]),
    colors: page.colors?.length ? page.colors : [snippetColor ?? titleColor].filter(Boolean),
    material: page.material || labeledField(snippet, 'composition|material|fabric|склад(?: тканини)?|матеріал|materialzusammensetzung|skład') ||
      listedMaterial(product.title, snippet),
    audience: page.audience ?? listingAudience(product.title, new URL(product.url).pathname.replace(/[-/_]/g, ' '), snippet),
    description: [snippet, page.description].filter(Boolean).join('\n'),
    price: product.price && page.price?.currency !== product.price.currency ? product.price : page.price ?? product.price,
    imageUrl: page.imageUrl ?? product.imageUrl,
    inStock: page.inStock
  };
}

function offerDetails(offers) {
  const priced = offers.flatMap((offer) => {
    const aggregate = type(offer, 'AggregateOffer');
    const amount = Number(aggregate ? offer.lowPrice : offer?.price);
    const max = Number(aggregate ? offer.highPrice : offer?.price);
    if (!Number.isFinite(amount) || !(amount > 0) || !/^[A-Z]{3}$/.test(offer.priceCurrency)) return [];
    return [{ amount, max, aggregate, currency: offer.priceCurrency }];
  });
  const amounts = priced.map(({ amount }) => amount);
  const maxima = priced.map(({ max }) => max);
  const amount = Math.min(...amounts);
  const maxAmount = Math.max(...maxima);
  const startingAt = priced.some(({ aggregate }) => aggregate) || maxAmount > amount || !Number.isFinite(maxAmount);
  const price = priced.length && priced.every(({ currency }) => currency === priced[0].currency)
    ? { amount, currency: priced[0].currency, startingAt,
      ...(startingAt && Number.isFinite(maxAmount) && maxAmount >= amount && { maxAmount }) }
    : undefined;
  const availability = offers.map((offer) => typeof offer?.availability === 'string' && offer.availability.split('/').pop());
  const inStock = availability.includes('InStock') ? true
    : availability.length && availability.every((value) => ['OutOfStock', 'SoldOut', 'Discontinued'].includes(value))
      ? false : undefined;
  return { price, inStock };
}

export function readProductMarkup(html, url) {
  const nodes = [];
  for (const match of html.matchAll(/<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    try {
      for (const node of array(JSON.parse(match[1]))) nodes.push(node, ...array(node?.['@graph']));
    } catch {
      // Other scripts can still describe the product.
    }
  }
  const byId = new Map(nodes.filter((node) => typeof node?.['@id'] === 'string').map((node) => [node['@id'], node]));
  const resolve = (node) => {
    const reference = typeof node === 'string' ? node : Object.keys(node ?? {}).length === 1 ? node?.['@id'] : null;
    return byId.get(reference) ?? node;
  };
  const groups = nodes.filter((node) => type(node, 'ProductGroup'));
  const products = nodes.filter((node) => type(node, 'Product'));
  const matchesUrl = (value, includeVariants = false) => {
    const target = typeof value === 'string' && URL.parse(value, url);
    return target && target.origin === url.origin && target.pathname === url.pathname &&
      (target.search === url.search || (includeVariants && !url.search));
  };
  const subject = groups.find(({ url: link }) => matchesUrl(link)) ?? products.find(({ url: link }) => matchesUrl(link)) ??
    (groups.length === 1 ? groups[0] : !groups.length && products.length === 1 ? products[0] : null);
  if (!subject) return {};

  const variants = array(subject.hasVariant).map(resolve).filter((node) => type(node, 'Product'));
  const onPage = variants.filter(({ url: link }) => !link || matchesUrl(link, true));
  const listed = [subject, ...onPage];
  const offers = listed.flatMap((node) => array(node.offers).map(resolve)).filter((offer) => offer && typeof offer === 'object');
  const properties = (node, key, label) => [
    ...array(node[key]),
    ...array(node.additionalProperty).filter((property) => label.test(clean(property?.name))).flatMap(({ value }) => array(value))
  ].map((value) => clean(value?.name ?? value));
  const materials = unique(listed.flatMap((node) => properties(node, 'material', /^(?:material|composition|fabric|склад)$/iu)));
  const image = array(subject.image ?? onPage[0]?.image)[0];
  const imagePath = clean(image?.contentUrl ?? image?.url ?? image);
  return {
    sizes: validSizes(listed.flatMap((node) => properties(node, 'size', /^(?:size|розмір|größe|rozmiar)$/iu))),
    colors: unique(listed.flatMap((node) => properties(node, 'color', /^(?:colou?r|колір|farbe|kolor)$/iu))
      .map((value) => catalogColor(value) ?? value.toLowerCase())),
    material: materials.length === 1 ? materials[0] : '',
    audience: listingAudience(...listed.flatMap((node) => [
      clean(node.audience?.suggestedGender ?? node.audience), clean(node.category), clean(node.name)
    ])),
    description: clean(subject.description),
    imageUrl: imagePath ? URL.parse(imagePath, url)?.href : undefined,
    ...offerDetails(offers)
  };
}

export async function readIndexedProductPage(product, signal) {
  const url = new URL(product.url);
  if (product.googleShopping || url.protocol !== 'https:' || !retailerWebsite(url.href)) return {};
  const address = await retailerAddress(url.hostname);
  const html = await readRetailerDocument(url, address, signal, { accept: 'text/html', types: ['text/html', 'application/xhtml+xml'] });
  return readProductMarkup(html, url);
}
