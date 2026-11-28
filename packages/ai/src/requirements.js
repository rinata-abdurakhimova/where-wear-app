import { colors, fibers } from './catalog-terms.js';
import { textEvidence } from './text-requirements.js';

const fieldLabels = { size: 'size', color: 'color', maxPriceMinor: 'budget', fabric: 'fiber requirement' };

export function normalizeRequirements(result, { query, reference }) {
  const requirements = { ...result.requirements };
  const warnings = [...result.warnings];

  if (requirements.color !== undefined) {
    const color = colors.get(requirements.color.normalize('NFC'));
    if (color) requirements.color = color;
    else {
      delete requirements.color;
      warnings.push('The requested color could not be matched to a catalog color. Choose a color manually.');
    }
  }
  if (requirements.fabric !== undefined) {
    const fiber = fibers.get(requirements.fabric.fiber.normalize('NFC'));
    if (fiber) requirements.fabric = { ...requirements.fabric, fiber };
    else {
      delete requirements.fabric;
      warnings.push('The requested fiber could not be matched to a catalog fiber. Choose a fiber manually.');
    }
  }

  if (query && reference) {
    const evidence = textEvidence(query);
    for (const [field, value] of Object.entries(requirements)) {
      if (evidence[field](value)) continue;
      delete requirements[field];
      warnings.push(`The ${fieldLabels[field]} could not be confirmed from the typed text and was omitted.`);
    }
  }

  return { ...result, requirements, warnings };
}
