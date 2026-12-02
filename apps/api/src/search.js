const normalize = (value) => value.trim().toLowerCase();

function hasEvidence(evidence) {
  return Boolean(
    evidence?.sourceUrl?.trim() &&
    evidence?.checkedAt?.trim() &&
    evidence?.note?.trim()
  );
}

function resolveDelivery(country, variant, product, store) {
  // The catalog records unresolved conflicts and restrictions as unknown.
  const rule = [variant, product, store]
    .map((record) => record.deliveryByCountry?.[country])
    .find((entry) => entry !== undefined);

  if (rule?.scope !== 'country') return { status: 'unknown' };
  if (rule.status === 'unavailable') return rule;
  if (rule.status === 'confirmed' && hasEvidence(rule.evidence)) return rule;
  return { status: 'unknown' };
}

function documentedComposition(product) {
  const composition = product.composition;
  if (!Array.isArray(composition) || !hasEvidence(product.compositionEvidence)) return null;
  const valid = composition.every(({ fiber, percent }) =>
    typeof fiber === 'string' && fiber.trim() &&
    Number.isFinite(percent) && percent > 0 && percent <= 100
  );
  const total = composition.reduce((sum, { percent }) => sum + percent, 0);
  return valid && Math.abs(total - 100) < 1e-9 ? composition : null;
}

function meetsFabric(composition, { fiber, minPercent }) {
  if (!composition) return false;
  const matchingFibers = composition.filter((entry) => entry.fiber === fiber);
  if (minPercent === 100 && matchingFibers.length !== composition.length) return false;
  return matchingFibers.length > 0 &&
    matchingFibers.reduce((sum, entry) => sum + entry.percent, 0) >= minPercent;
}

function firstFailure(variant, requirements, currency, composition) {
  if (variant.inStock !== true || !hasEvidence(variant.sizeEvidence)) return 'stock';
  if (requirements.size !== undefined && normalize(variant.size ?? '') !== normalize(requirements.size)) {
    return 'size';
  }
  if (requirements.color !== undefined && variant.color !== requirements.color) return 'color';
  if (variant.currency !== currency || !Number.isSafeInteger(variant.priceMinor) ||
      variant.priceMinor < 0 || variant.priceMinor > (requirements.maxPriceMinor ?? Infinity)) {
    return 'budget';
  }
  if (requirements.fabric && !meetsFabric(composition, requirements.fabric)) return 'fabric';
}

function toResult(product, variant, store, composition, deliveryEvidence) {
  return {
    productId: product.id,
    variantId: variant.id,
    title: product.title,
    ...(product.styleTags && { styleTags: product.styleTags }),
    storeId: store.id,
    storeName: store.name,
    productUrl: product.productUrl,
    imageUrl: product.imageUrl ?? null,
    priceMinor: variant.priceMinor,
    currency: variant.currency,
    size: variant.size,
    color: variant.color,
    composition,
    compositionEvidence: composition ? product.compositionEvidence : null,
    sizeEvidence: variant.sizeEvidence,
    sizeChartUrl: product.sizeChartUrl ?? null,
    deliveryEvidence
  };
}

export function searchCatalog(catalog, { country, currency, storeIds, requirements = {}, preferences = [] }) {
  const selectedStores = new Map(catalog.stores
    .filter((store) => storeIds.includes(store.id))
    .map((store) => [store.id, store]));
  const wantedDescriptors = new Set(preferences.map(normalize));
  const excludedCounts = {
    stock: 0, size: 0, color: 0, budget: 0, fabric: 0,
    delivery_unavailable: 0, delivery_unknown: 0
  };
  const matches = [];

  for (const product of catalog.products) {
    const store = selectedStores.get(product.storeId);
    if (!store) continue;

    const composition = documentedComposition(product);
    for (const variant of product.variants) {
      const failure = firstFailure(variant, requirements, currency, composition);
      if (failure) {
        excludedCounts[failure]++;
        continue;
      }

      const delivery = resolveDelivery(country, variant, product, store);
      if (delivery.status !== 'confirmed') {
        excludedCounts[`delivery_${delivery.status}`]++;
        continue;
      }

      // The catalog supplies source-backed style tags and the variant's color.
      const descriptors = new Set([...(product.styleTags ?? []), variant.color]
        .filter(Boolean)
        .map(normalize));
      const score = [...wantedDescriptors].filter((value) => descriptors.has(value)).length;
      matches.push({ score, result: toResult(product, variant, store, composition, delivery.evidence) });
    }
  }

  matches.sort((a, b) =>
    b.score - a.score ||
    a.result.priceMinor - b.result.priceMinor ||
    (a.result.variantId < b.result.variantId ? -1 : Number(a.result.variantId > b.result.variantId))
  );
  return { results: matches.map(({ result }) => result), excludedCounts, snapshotAt: catalog.snapshotAt };
}
