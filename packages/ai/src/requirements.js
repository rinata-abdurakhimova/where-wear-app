import { colors, fibers } from './catalog-terms.js';

export function normalizeRequirements(result) {
  const requirements = { ...result.requirements };
  const warnings = [...result.warnings];

  if (requirements.color !== undefined) {
    const color = colors.get(requirements.color.normalize('NFC'));
    if (color) requirements.color = color;
    else {
      delete requirements.color;
      warnings.push('Color: The requested color could not be matched to a catalog color. Choose a color manually.');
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

  return { ...result, requirements, warnings };
}
