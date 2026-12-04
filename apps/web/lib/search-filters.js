export function alternativeValues(requirements, key) {
  return [...new Set((requirements.alternatives ?? []).map((option) => option[key]).filter(Boolean))];
}

export function describeAlternatives(alternatives, formatBudget, t) {
  return alternatives?.map(({ color, size, sleeve, garment, audience, maxPriceMinor, fabric, appearance, features }) =>
    [t(garment), t(audience), t(color), size && t('Size {size}', { size }), t(sleeve),
      maxPriceMinor !== undefined && t('Up to {price}', { price: formatBudget(maxPriceMinor) }),
      fabric && t('At least {percent}% {fiber}', { percent: fabric.minPercent, fiber: t(fabric.fiber) }),
      t(appearance), ...(features ?? []).map((feature) => t(feature))].filter(Boolean).join(' + ')
  ).join(` ${t('or')} `);
}

export function editableFilters(requirements = {}) {
  return {
    audience: requirements.audience ?? '',
    appearance: requirements.appearance ?? '',
    size: alternativeValues(requirements, 'size').join(' or ') || requirements.size || '',
    color: alternativeValues(requirements, 'color').join(' or ') || requirements.color || '',
    budget: requirements.maxPriceMinor === undefined ? '' : String(requirements.maxPriceMinor / 100),
    fiber: requirements.fabric?.fiber ?? '',
    percent: requirements.fabric === undefined ? '' : String(requirements.fabric.minPercent),
    features: requirements.features?.join(', ') ?? '',
  };
}

export function mergeSearchFilters(defaults, manual, overrides, interpreted, photoFilters) {
  const recognized = editableFilters({ ...photoFilters, ...interpreted });
  return Object.fromEntries(Object.entries(defaults).map(([field, fallback]) => {
    const saved = manual[field] ?? fallback;
    return [field, overrides.has(field) ? saved : recognized[field] || saved];
  }));
}
