import { load } from 'cheerio/slim';
import { setTimeout as delay } from 'node:timers/promises';
import { listedMaterial, normalizeCatalogSize, readCatalogSize } from './catalog-criteria.js';
import { catalogColor } from './interpret-catalog.js';
import { listingAudience } from './listing-audience.js';
import { documentText, offerDelivery, policyDelivery, readRetailerHtml, retailerPolicyDelivery, retailerPolicyUrl } from './delivery-evidence.js';
import { stockStatus } from './listing-availability.js';
import { htmlProductMetadata, productSizeOptions } from './html-product-metadata.js';
import { publishedPrice } from './retailer-product.js';
import { readProductPanels } from './product-panels.js';

const array = (value) => (Array.isArray(value) ? value : value == null ? [] : [value]);
const clean = (value) => typeof value === 'string'
  ? value.replace(/<[^>]*>/g, ' ').replace(/&(?:nbsp|#160);/gi, ' ').replace(/\s+/g, ' ').trim() : '';
const unique = (values) => [...new Set(values.filter(Boolean))];
const type = (node, name) => array(node?.['@type']).some((entry) =>
  typeof entry === 'string' && entry.split('/').pop() === name);
const sizeValue = /^(?:one[ -]size|one size fits all|osfa|[2-5]XL|X{0,3}S|[MМ]|X{0,4}L|(?:(?:EU|UK|US)\s*)?\d{1,3}(?:[/-]\d{1,3})?|W\s*\d{2,3}\s*[/ ]\s*L\s*\d{2,3})$/iu;
const sizeList = /^(?:x{0,3}s|[mм]|x{0,4}l|[2-5]xl)(?:\s+(?:x{0,3}s|[mм]|x{0,4}l|[2-5]xl))+$/iu;
const shippingCarriers = [
  ['Nova Poshta', /нов(?:а|ою|ої)\s+пошт(?:а|ою|и)|\bnova\s+poshta\b/iu],
  ['Ukrposhta', /укрпошт\p{L}*|\bukrposhta\b/iu],
  ['DHL', /\bdhl\b/iu], ['UPS', /\bups\b/iu], ['FedEx', /\bfedex\b/iu]
];
const validSizes = (values) => unique(values.flatMap((value) => {
  const text = clean(value);
  return sizeList.test(text) ? text.split(/\s+/) : text.split(/\s*[,;·|]\s*|(?<=[A-Z])\s*\/\s*(?=[A-Z])/iu);
})
  .filter((value) => sizeValue.test(value)).map((value) => /^(?:one[ -]size|osfa)/i.test(value) ? 'One size' : normalizeCatalogSize(value).toUpperCase()));

function labeledField(text, label) {
  return new RegExp(`(?:^|[^\\p{L}])(?:${label})\\s*:\\s*(.{1,160}?)(?=\\s+(?:[\\p{L} ]{2,30})\\s*:|[\\n;·|]|\\.(?:\\s|$)|$)`, 'iu')
    .exec(text)?.[1]?.trim() ?? '';
}

export function listingTextFacts(text, attributes = []) {
  const terms = (label) => (Array.isArray(attributes) ? attributes : []).filter((attribute) => label.test(attribute?.name))
    .flatMap(({ terms }) => Array.isArray(terms) ? terms.map((term) => clean(term?.name)) : []);
  const sizes = validSizes([labeledField(text, 'sizes?|available sizes|розміри?|доступні розміри|größen?|rozmiary?'),
    ...terms(/^(?:size|розмір|größe|rozmiar)$/iu)]);
  const color = catalogColor(labeledField(text, 'colou?rs?|колір|кольори|farbe|kolor'));
  // A labeled color in the selected product's description can be narrower than a family-wide attribute.
  const colors = color ? [color] : unique(terms(/^(?:colou?r|колір|farbe|kolor)$/iu).map((value) => catalogColor(value) ?? value.toLowerCase()));
  const materialLabel = labeledField(text, 'composition|material|fabric|склад(?: тканини)?|матеріал|materialzusammensetzung|skład');
  const material = materialLabel || terms(/^(?:material|composition|fabric|склад|матеріал|materialzusammensetzung|skład)$/iu).join(', ');
  const composition = material && (listedMaterial('', material) || material);
  return { sizes, colors, material: composition || '' };
}

export function catalogProductFacts(source) {
  const description = documentText(load(source.description ?? '').root());
  return { description, ...listingTextFacts(description, source.attributes) };
}

export function indexedProductDetails(product) {
  const snippet = clean(product.description);
  const page = product.pageDetails ?? {};
  const titleSize = readCatalogSize(product.title);
  const facts = listingTextFacts(snippet);
  const url = new URL(product.retailerUrl ?? product.url);
  const titleColor = catalogColor(page.title ?? '') ?? catalogColor(product.title);
  const pathColor = (!product.googleShopping || product.retailerUrl) &&
    catalogColor(url.pathname.replace(/[-_/]+/gu, ' '));
  return {
    sizes: page.sizes?.length ? page.sizes : facts.sizes.length ? facts.sizes : validSizes([titleSize]),
    unavailableSizes: page.unavailableSizes ?? [],
    colors: page.colors?.length ? page.colors : facts.colors.length ? facts.colors : [titleColor ?? pathColor].filter(Boolean),
    material: page.material || facts.material || listedMaterial(product.title, snippet),
    audience: listingAudience(page.title, product.title, url.pathname.replace(/[-/_]/g, ' ')) ?? page.audience ?? listingAudience(snippet),
    description: [snippet, page.description].filter(Boolean).join('\n'),
    price: product.price && page.price?.currency !== product.price.currency ? product.price : page.price ?? product.price,
    imageUrls: unique([page.imageUrl, product.imageUrl, ...(page.imageUrls ?? [])]),
    inStock: product.verifiedStock ?? page.inStock ?? product.indexedStock,
    delivery: page.delivery
  };
}

function offerDetails(offers) {
  const priced = offers.flatMap((offer) => {
    const aggregate = type(offer, 'AggregateOffer');
    const specification = array(offer.priceSpecification).find((entry) =>
      entry?.price != null && !entry.priceType && !entry.eligibleQuantity && !entry.validForMemberTier);
    const amount = Number(aggregate ? offer.lowPrice : offer.price ?? specification?.price);
    const max = Number(aggregate ? offer.highPrice : offer?.price);
    const currency = offer.priceCurrency ?? specification?.priceCurrency;
    if (!Number.isFinite(amount) || !(amount > 0) || !/^[A-Z]{3}$/.test(currency)) return [];
    return [{ amount, max: aggregate ? max : amount, aggregate, currency }];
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
  const availability = offers.map((offer) => stockStatus(offer.availability));
  const inStock = availability.includes(true) ? true
    : availability.includes(false) && !availability.includes(undefined)
      ? false : undefined;
  return { price, inStock };
}

export function readProductMarkup(html, url, country, $ = load(html)) {
  const nodes = [];
  for (const script of $('script[type="application/ld+json"]').toArray()) {
    try {
      for (const node of array(JSON.parse($(script).text()))) nodes.push(node, ...array(node?.['@graph']));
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
      (target.search === url.search || (includeVariants && (!url.search || !target.search)));
  };
  const soleSubject = groups.length === 1 ? groups[0] : !groups.length && products.length === 1 ? products[0] : null;
  const subject = groups.find(({ url: link }) => matchesUrl(link)) ?? products.find(({ url: link }) => matchesUrl(link)) ??
    (soleSubject && (!soleSubject.url || matchesUrl(soleSubject.url, true)) ? soleSubject : null);
  const summary = $('.summary.entry-summary, .woocommerce-product-details__short-description, [itemtype$="/Product"] .product-description').first();
  const metadata = htmlProductMetadata($, Boolean(subject));
  const subjectSku = clean(subject?.sku);
  const hasSku = Boolean(subjectSku && !/\s/u.test(subjectSku) && subjectSku !== subject.name);
  const aggregateOnly = Boolean(subject && !metadata.declaredProduct && array(subject.offers).length &&
    array(subject.offers).every((offer) => type(resolve(offer), 'AggregateOffer')) &&
    !subject.hasVariant && !hasSku && !subject.productID && !subject.mpn && !Object.keys(subject).some((key) => key.startsWith('gtin')));
  const panels = readProductPanels($);
  const panelSizes = validSizes(panels.sizes.flatMap((text) => text.split('\n')));
  const panelMaterials = panels.material.map((text) => listedMaterial('', text)).filter(Boolean);
  const productText = [documentText(summary), clean(subject?.description), metadata.description, ...panels.details,
    panelSizes.length && `Sizes: ${panelSizes.join(', ')}`,
    panelMaterials[0] && `Composition: ${panelMaterials[0]}`].filter(Boolean).join('\n');
  const facts = listingTextFacts(productText);
  const deliveryText = [...panels.delivery, productText].join('\n');
  const productDelivery = country && policyDelivery(deliveryText, country, url.href, 'product');
  const sizeOptions = productSizeOptions($);
  const availableSizes = validSizes(sizeOptions.filter(({ disabled }) => !disabled).map(({ size }) => size));
  const unavailableSizes = validSizes(sizeOptions.filter(({ disabled }) => disabled).map(({ size }) => size))
    .filter((size) => !availableSizes.includes(size));
  const carrier = shippingCarriers.filter(([, pattern]) => panels.delivery.some((text) => pattern.test(text)))
    .map(([name]) => name).join(', ');

  const variants = array(subject?.hasVariant).map(resolve).filter((node) => type(node, 'Product'));
  const onPage = variants.filter(({ url: link }) => !link || matchesUrl(link, true));
  const listed = [subject, ...onPage].filter(Boolean);
  const offers = listed.flatMap((node) => array(node.offers).map(resolve)).filter((offer) => offer && typeof offer === 'object');
  const properties = (node, key, label) => [
    ...array(node[key]),
    ...array(node.additionalProperty).filter((property) => label.test(clean(property?.name))).flatMap(({ value }) => array(value))
  ].map((value) => clean(value?.name ?? value));
  const materials = unique(listed.flatMap((node) => properties(node, 'material', /^(?:material|composition|fabric|склад)$/iu)));
  const imageUrls = unique([
    ...listed.flatMap((node) => array(node.image).map(resolve)), ...metadata.images
  ].map((image) => clean(image?.contentUrl ?? image?.url ?? image)).filter(Boolean)
    .map((image) => URL.parse(image, url)).filter((image) => image?.protocol === 'https:' && !image.username && !image.password && !image.port)
    .map(({ href }) => href));
  const structuredSizes = validSizes([...listed.flatMap((node) => properties(node, 'size', /^(?:size|розмір|größe|rozmiar)$/iu)), ...metadata.sizes]);
  const structuredColors = unique([...listed.flatMap((node) => properties(node, 'color', /^(?:colou?r|колір|farbe|kolor)$/iu)), ...metadata.colors]
    .map((value) => catalogColor(value) ?? value.toLowerCase()));
  const structuredOffer = offerDetails(offers);
  const htmlOffer = offerDetails(metadata.offers);
  const visibleStock = summary.find('.stock').first();
  const stock = [structuredOffer.inStock, htmlOffer.inStock, stockStatus(metadata.availability), stockStatus(visibleStock.text()),
    visibleStock.hasClass('out-of-stock') || (unavailableSizes.length > 0 && !availableSizes.length) ? false : undefined];
  const structuredDelivery = country && offerDelivery(offers, country, url.href, resolve);
  const priceBlock = $('.summary.entry-summary .price').first();
  const currentPrice = priceBlock.find('ins').first();
  const displayPrice = (currentPrice.length ? currentPrice : priceBlock).clone();
  displayPrice.find('del, s').remove();
  const visiblePrice = publishedPrice(displayPrice.text().trim(), country);
  return {
    isProduct: (metadata.isProduct || visibleStock.length > 0) && !aggregateOnly,
    isCategory: metadata.isCategory || aggregateOnly,
    title: clean(subject?.name) || (metadata.isProduct ? clean($('h1').first().text() || $('meta[property="og:title"]').attr('content')) : ''),
    sizes: availableSizes.length || unavailableSizes.length ? availableSizes : structuredSizes.length ? structuredSizes : facts.sizes,
    unavailableSizes,
    colors: facts.colors.length ? facts.colors : structuredColors,
    material: facts.material || (materials.length === 1 ? materials[0] : metadata.material || listedMaterial('', productText)),
    audience: listingAudience(...listed.flatMap((node) => [
      clean(node.audience?.suggestedGender ?? node.audience), clean(node.category), clean(node.name)
    ])),
    description: productText,
    deliveryText, deliveryPanels: panels.delivery, structuredDelivery, carrier,
    imageUrl: imageUrls[0], imageUrls,
    delivery: structuredDelivery || productDelivery,
    price: structuredOffer.price ?? htmlOffer.price ?? visiblePrice ?? undefined,
    inStock: stock.includes(false) ? false : stock.includes(true) ? true : undefined
  };
}

export async function readIndexedProductPage(product, signal, country, policyCache = new Map()) {
  const url = new URL(product.url);
  if (product.googleShopping) return {};
  const document = await readRetailerHtml(url, signal).catch((error) => ({ status: error?.status ?? null }));
  const html = typeof document === 'string' ? document : '';
  const pageStatus = typeof document === 'string' ? 200 : document.status;
  const $ = load(html);
  const page = readProductMarkup(html, url, country, $);
  const policy = country && !page.delivery ? await retailerPolicyDelivery(retailerPolicyUrl($, url), country,
    AbortSignal.any([signal, AbortSignal.timeout(1_200)]), policyCache) : null;
  let delivery = page.delivery ?? policy;
  if (country && page.carrier) {
    delivery = { ...(delivery ?? { status: 'unknown', sourceUrl: url.href, scope: 'product' }), carrier: page.carrier };
  }
  if (country === 'UA' && delivery?.status === 'confirmed') {
    const estimate = /нова\s+пошта\s*(\d{1,2})(?:\s*[–-]\s*(\d{1,2}))?\s*робоч\p{L}*\s+д\p{L}*/iu.exec(page.deliveryText);
    if (estimate) {
      const [, min, max] = estimate;
      delivery = { ...delivery, carrier: 'Nova Poshta', businessDays: max ? `${min}–${max}` : min };
    }
  }
  const source = product.catalogProduct;
  if (!source) return { ...page, delivery, pageStatus };
  const facts = catalogProductFacts(source);
  return {
    ...page,
    sizes: facts.sizes.length ? facts.sizes : page.sizes,
    colors: facts.colors.length ? facts.colors : page.colors,
    material: facts.material || page.material,
    price: source.price ?? page.price,
    imageUrl: source.imageUrl ?? page.imageUrl,
    inStock: source.inStock === false || page.inStock === false ? false : page.inStock ?? source.inStock,
    description: [facts.description, page.description].filter(Boolean).join('\n'),
    delivery, pageStatus
  };
}

export async function enrichProductPages(products, readProductPage, country, timeout = 3_000) {
  if (!readProductPage || !products.length) return;
  const requests = new AbortController();
  const timer = new AbortController();
  const policyCache = new Map();
  try {
    await Promise.race([
      delay(timeout, undefined, { signal: timer.signal }),
      Promise.allSettled(products.map(async (product) => {
        const details = await readProductPage(product, requests.signal, country, policyCache);
        if (!requests.signal.aborted) product.pageDetails = details;
      }))
    ]);
  } finally {
    requests.abort();
    timer.abort();
  }
}
