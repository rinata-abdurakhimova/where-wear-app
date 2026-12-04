export const productScope = '[itemscope][itemtype$="/Product"],[itemscope][itemtype$="/ProductGroup"]';

export function productSizeOptions($) {
  const sizeLabel = /^(?:sizes?|розмір(?:и)?|größen?|rozmiary?)\s*:?$/iu;
  for (const element of $('label,legend,[role="group"][aria-label]').toArray()) {
    const label = $(element);
    if (!sizeLabel.test((label.attr('aria-label') ?? label.text()).trim())) continue;
    const controlId = label.attr('for');
    const select = controlId && $('select[id]').filter((_, control) => $(control).attr('id') === controlId);
    const group = label.closest('fieldset,[role="group"],.ty-product-options__item');
    const options = select?.length ? select.find('option') : group.find('option,label[for],[role="radio"]');
    if (!options.length) continue;
    const inputs = new Map(group.find('input[id]').toArray().map((input) => [$(input).attr('id'), input]));
    const results = options.toArray().map((option) => {
      const node = $(option);
      const input = $(inputs.get(node.attr('for')));
      const disabled = node.is('[disabled],[aria-disabled="true"]') || input.is('[disabled],[aria-disabled="true"]') ||
        /(?:^|[-_ ])(?:disabled|unavailable)(?:\s|$)/i.test(node.attr('class') ?? '');
      return { size: (node.find('bdi').first().text() || node.text()).trim(), disabled };
    });
    if (results.length) return results;
  }
  return [];
}

function value($, element) {
  if (!element) return undefined;
  const node = $(element);
  return node.attr('content') ?? node.attr('href') ?? node.attr('data-src') ?? node.attr('data-original') ?? node.attr('src') ?? node.attr('value') ?? node.text().trim();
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
  const availability = meta('product:availability')[0];
  if (amount && currency) offers.push({ price: amount, priceCurrency: currency, availability });
  const pairs = product.find('tr').add($('table.woocommerce-product-attributes tr')).toArray().flatMap((row) => {
    const cells = $(row).children('th, td');
    return cells.length === 2 ? [`${cells.first().text().trim().replace(/:\s*$/, '')}: ${cells.last().text().trim()}`] : [];
  });
  return {
    isProduct, declaredProduct, offers, availability, sizes: fields(product, 'size'), colors: fields(product, 'color'),
    material: field(product, 'material'),
    description: [field(product, 'description'), meta('description')[0], ...pairs].filter(Boolean).join('\n'),
    images: [...fields(product, 'image'), ...meta('og:image:secure_url'), ...meta('og:image'), ...meta('og:image:url'), ...meta('twitter:image'), ...meta('twitter:image:src'),
      ...$('head link[rel="image_src"]').toArray().map((element) => value($, element))]
  };
}
