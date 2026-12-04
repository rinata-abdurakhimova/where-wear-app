export function applyCardEvidence(listing, country, check) {
  const key = listing.id ?? listing.url;
  const evidence = check?.evidence?.get(key);
  const facts = check?.facts?.get(key);
  const productStatus = listing.delivery?.scope === 'product' && listing.delivery.status;
  const delivery = productStatus && productStatus !== 'unknown' && evidence?.scope === 'retailer'
    ? listing.delivery : evidence ?? listing.delivery;
  const pending = (!delivery?.status || delivery.status === 'unknown') &&
    !listing.deliveryCountry && !check?.done && !check?.evidence?.has(key);
  const deliveryCountry = delivery?.status === 'confirmed' ? country
    : delivery?.status === 'unavailable' || delivery?.status === 'address_required' ? null : listing.deliveryCountry;
  const stock = facts?.inStock ?? listing.inStock;
  const sizes = facts?.sizes?.length ? facts.sizes : listing.sizes;
  const colors = facts?.colors?.length ? facts.colors : listing.colors;
  const unavailableSizes = facts?.unavailableSizes?.length ? facts.unavailableSizes : listing.unavailableSizes;
  const audience = facts?.audience || listing.audience;
  const material = facts?.material || listing.material;
  const photoColor = colors?.length ? undefined : facts?.photoColor ?? listing.photoColor;
  const resolved = {
    delivery: Boolean(deliveryCountry || (delivery?.status && delivery.status !== 'unknown')),
    stock: typeof stock === 'boolean',
    color: Boolean(colors?.length || photoColor),
    audience: Boolean(audience),
    size: Boolean(sizes?.length || unavailableSizes?.length)
  };
  return {
    ...listing, delivery, deliveryCountry, deliveryPending: pending, inStock: stock, sizes, colors, photoColor,
    price: listing.price ?? facts?.price,
    unavailableSizes, audience, material, sizeEvidence: facts?.sizes?.length ? 'retailer' : listing.sizeEvidence,
    stockSource: facts?.stockSource ?? listing.stockSource,
    productEvidenceUrl: facts?.productEvidenceUrl ?? listing.productEvidenceUrl,
    productEvidenceVia: facts?.productEvidenceVia ?? listing.productEvidenceVia,
    unconfirmedFields: listing.unconfirmedFields?.filter((field) => !resolved[field])
  };
}
