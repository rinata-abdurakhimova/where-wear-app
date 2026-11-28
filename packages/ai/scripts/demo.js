import scenarios from '../fixtures/interpretation.json' with { type: 'json' };
import { sampleReference } from '../fixtures/reference-1px.js';
import { interpretQuery } from '../src/index.js';

const provider = process.argv[2] ?? 'fixture';
const examples = provider === 'fixture'
  ? [['photoAssisted', { query: scenarios.demo.query, reference: true }], ...Object.entries(scenarios)]
  : [['demo', scenarios.demo]];

try {
  for (const [name, { query, reference }] of examples) {
    const result = await interpretQuery({ query, reference: reference ? sampleReference() : undefined }, { provider });
    console.log(`${name} (${provider})`);
    console.log(JSON.stringify(result, null, 2));
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
