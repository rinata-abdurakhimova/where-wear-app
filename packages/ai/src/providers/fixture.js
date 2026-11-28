import scenarios from '../../fixtures/interpretation.json' with { type: 'json' };

const normalizeQuery = (query) => query?.toLowerCase().replace(/\s+/g, ' ').replace(/[.?!]+$/, '');

export const fixtureProvider = {
  interpret({ query, reference }) {
    const normalized = normalizeQuery(query);
    const scenario = Object.values(scenarios).find((example) =>
      (!example.reference || reference) &&
      [example.query, ...(example.aliases ?? [])].some((text) => normalizeQuery(text) === normalized)
    );
    if (scenario) return structuredClone(scenario.result);

    return {
      requirements: {},
      preferences: [],
      warnings: ['This request could not be interpreted in demo mode. Set your filters manually.']
    };
  }
};
