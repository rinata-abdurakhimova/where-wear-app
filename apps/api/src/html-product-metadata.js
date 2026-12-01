export const productScope = '[itemscope][itemtype$="/Product"],[itemscope][itemtype$="/ProductGroup"]';

function value($, element) {
  if (!element) return undefined;
  const node = $(element);
  return node.attr('content') ?? node.attr('href') ?? node.attr('src') ?? node.attr('value') ?? node.text().trim();
}

export function htmlProductMetadata($, hasStructuredProduct) {
  const meta = (key) => $('head meta').toArray().filter(({ attribs }) => (attribs.property ?? attribs.name) === key)
    .map((element) => value($, element)).filter(Boolean);
  const scopes = $(productScope).filter((_index, element) => !$(element).parents(productScope).length);
  const product = scopes.length === 1 ? scopes.first() : $([]);
  const fields = (scope, key) => scope.find(`[itemprop~="${key}"]`).toArray()
    .filter((element) => $(element).closest(productScope).is(product)).map((element) => value($, element)).filter(Boolean);
  const field = (scope, key) => fields(scope, key)[0];
  const currency = meta('product:price:currency')[0] ?? meta('og:price:currency')[0];
  const amount = meta('product:price:amount')[0] ?? meta('og:price:amount')[0];
  const declaredProduct = meta('og:type').some((type) => type.toLowerCase() === 'product');
  const isCategory = scopes.length > 1 && !declaredProduct;
  if (isCategory) return { isProduct: false, isCategory, images: [], offers: [], sizes: [], colors: [] };
  const isProduct = hasStructuredProduct || Boolean(product.length || declaredProduct || (amount && currency));
  if (!isProduct) return { isProduct, images: [], offers: [], sizes: [], colors: [] };

  const offers = product.find('[itemprop~="offers"]').toArray()
    .filter((element) => $(element).closest(productScope).is(product))
    .map((element) => {
      const offer = $(element);
      return {
        '@type': offer.attr('itemtype')?.split('/').pop(),
        price: field(offer, 'price'), lowPrice: field(offer, 'lowPrice'), highPrice: field(offer, 'highPrice'),
        priceCurrency: field(offer, 'priceCurrency'), availability: field(offer, 'availability')
      };
    });
  if (!offers.length && product.length) {
    offers.push({ price: field(product, 'price'), priceCurrency: field(product, 'priceCurrency'),
      availability: field(product, 'availability') });
  }
  if (amount && currency) offers.push({ price: amount, priceCurrency: currency });
  const pairs = product.find('tr').add($('table.woocommerce-product-attributes tr')).toArray().flatMap((row) => {
    const cells = $(row).children('th, td');
    return cells.length === 2 ? [`${cells.first().text().trim().replace(/:\s*$/, '')}: ${cells.last().text().trim()}`] : [];
  });
  return {
    isProduct, declaredProduct, offers, sizes: fields(product, 'size'), colors: fields(product, 'color'),
    material: field(product, 'material'),
    description: [field(product, 'description'), meta('description')[0], ...pairs].filter(Boolean).join('\n'),
    images: [...fields(product, 'image'), ...meta('og:image:secure_url'), ...meta('og:image'), ...meta('twitter:image')]
  };
}
