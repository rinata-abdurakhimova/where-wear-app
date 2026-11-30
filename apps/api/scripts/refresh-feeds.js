import { refreshFeed } from '../src/feed-import.js';
import { readFeedSettings } from '../src/feed-store.js';
import { loadOptionalEnv } from '../src/local-env.js';

try {
  loadOptionalEnv();
  const { directory, sources } = await readFeedSettings();
  const ids = process.argv.slice(2);
  const selected = ids.length ? sources.filter(({ id }) => ids.includes(id)) : sources;
  if (ids.some((id) => !sources.some((source) => source.id === id))) throw new Error('Unknown retailer feed source ID.');
  if (!selected.length) throw new Error('Configure at least one approved retailer feed before refreshing.');
  for (const source of selected) {
    try {
      const { id, count, issue } = await refreshFeed(directory, source);
      if (issue) {
        console.error(`${id}: ${issue}`);
        process.exitCode = 1;
      } else {
        console.log(`${id}: imported ${count} offers.`);
      }
    } catch {
      console.error(`${source.id}: could not save the feed import status.`);
      process.exitCode = 1;
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
