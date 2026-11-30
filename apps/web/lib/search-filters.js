export function editableFilters(requirements = {}) {
  return {
    size: requirements.size ?? '',
    color: requirements.color ?? '',
    budget: requirements.maxPriceMinor === undefined ? '' : String(requirements.maxPriceMinor / 100),
    fiber: requirements.fabric?.fiber ?? '',
    percent: requirements.fabric === undefined ? '' : String(requirements.fabric.minPercent),
    features: requirements.features?.join(', ') ?? '',
  };
}

export function mergeSearchFilters(defaults, manual, overrides, interpreted) {
  const recognized = editableFilters(interpreted);
  return Object.fromEntries(Object.entries(defaults).map(([field, fallback]) => {
    const saved = manual[field] ?? fallback;
    return [field, overrides.has(field) ? saved : recognized[field] || saved];
  }));
}
