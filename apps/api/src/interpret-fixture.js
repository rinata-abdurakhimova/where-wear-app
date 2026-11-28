export const demoQuery = 'Find a red, relaxed-fit sweater in M, 100% cotton, up to 2,500 UAH.';

export async function interpretFixture({ query, reference }) {
  if (query?.toLowerCase() === demoQuery.toLowerCase()) {
    return {
      requirements: {
        size: 'M',
        color: 'red',
        maxPriceMinor: 250000,
        fabric: { fiber: 'cotton', minPercent: 100 }
      },
      preferences: reference ? ['relaxed fit', 'ribbed'] : ['relaxed fit'],
      warnings: reference ? ['Demo mode: the photo preference is a sample.'] : []
    };
  }

  if (!query && reference) {
    return {
      requirements: {},
      preferences: ['red', 'ribbed'],
      warnings: ['Demo mode: these photo preferences are sample values.']
    };
  }

  return {
    requirements: {},
    preferences: [],
    warnings: ['This request could not be interpreted in demo mode. Set your filters manually.']
  };
}
