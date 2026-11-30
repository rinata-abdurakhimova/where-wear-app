const maxPriceMinor = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER };
const minPercent = { type: 'number', minimum: 0, maximum: 100 };
const stringArray = { type: 'array', items: { type: 'string' } };

export const interpretationSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['requirements', 'preferences', 'warnings'],
  properties: {
    requirements: {
      type: 'object',
      additionalProperties: false,
      properties: {
        size: { type: 'string' },
        color: { type: 'string' },
        maxPriceMinor,
        features: { type: 'array', maxItems: 5, items: { type: 'string' } },
        fabric: {
          type: 'object',
          additionalProperties: false,
          required: ['fiber', 'minPercent'],
          properties: { fiber: { type: 'string' }, minPercent }
        }
      }
    },
    preferences: stringArray,
    warnings: stringArray
  }
};

const nonblank = (value) => typeof value === 'string' && value.trim().length > 0;
const canonical = (value) => nonblank(value) && value === value.trim().toLowerCase();
const stringList = (value) => Array.isArray(value) && [...value].every(nonblank);

function hasSchemaKeys(value, { properties, required = [] }) {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return (prototype === Object.prototype || prototype === null) &&
    Reflect.ownKeys(value).every((key) => Object.hasOwn(properties, key)) &&
    required.every((key) => Object.hasOwn(value, key));
}

export function isValidInterpretation(result, { query }) {
  if (!hasSchemaKeys(result, interpretationSchema)) return false;
  const { requirements, preferences, warnings } = result;
  const schema = interpretationSchema.properties.requirements;
  if (!hasSchemaKeys(requirements, schema) || !stringList(preferences) || !stringList(warnings)) return false;
  if (!query && Object.keys(requirements).length > 0) return false;

  const { size, color, maxPriceMinor: price, fabric, features } = requirements;
  if (Object.hasOwn(requirements, 'size') && !nonblank(size)) return false;
  if (Object.hasOwn(requirements, 'color') && !canonical(color)) return false;
  if (Object.hasOwn(requirements, 'maxPriceMinor') &&
      (!Number.isSafeInteger(price) || price < maxPriceMinor.minimum)) return false;
  if (Object.hasOwn(requirements, 'features') &&
      (!Array.isArray(features) || features.length > 5 ||
       !features.every((feature) => canonical(feature) && feature.length <= 50))) return false;
  if (!Object.hasOwn(requirements, 'fabric')) return true;

  return hasSchemaKeys(fabric, schema.properties.fabric) && canonical(fabric.fiber) &&
    Number.isFinite(fabric.minPercent) &&
    fabric.minPercent >= minPercent.minimum && fabric.minPercent <= minPercent.maximum;
}
