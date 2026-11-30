import { createWriteStream } from 'node:fs';
import { mkdir, rename, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as wait } from 'node:timers/promises';

const {
  AWIN_FEED_DIRECTORY: directory, AWIN_PUBLISHER_ID: publisher, AWIN_API_TOKEN: token,
  AWIN_ENHANCED_FEEDS: feedList = ''
} = process.env;
const feeds = [...new Set(feedList.split(',').map((item) => item.trim()).filter(Boolean))];

if (!directory || !/^\d+$/.test(publisher ?? '') || !token || !feeds.length ||
    feeds.some((feed) => !/^\d+-retail-[a-z]{2}_[A-Z]{2}$/.test(feed))) {
  throw new Error('Set AWIN_FEED_DIRECTORY, AWIN_PUBLISHER_ID, AWIN_API_TOKEN and AWIN_ENHANCED_FEEDS.');
}

await mkdir(directory, { recursive: true });
let failed = false;
for (const [index, feed] of feeds.entries()) {
  // Stay within Awin’s five requests per minute limit.
  if (index) await wait(13_000);
  const path = join(directory, feed + '.jsonl');
  const temporary = path + '.' + randomUUID() + '.part';
  try {
    const url = `https://api.awin.com/publishers/${publisher}/awinfeeds/download/${feed}.jsonl`;
    const response = await fetch(url, {
      headers: { Authorization: 'Bearer ' + token },
      redirect: 'error',
      signal: AbortSignal.timeout(120_000)
    });
    if (!response.ok || !response.body) throw new Error('HTTP ' + response.status);
    let tail = Buffer.alloc(0);
    const trackLastLine = new Transform({
      transform(chunk, _encoding, callback) {
        tail = Buffer.concat([tail, chunk]).subarray(-65_536);
        callback(null, chunk);
      }
    });
    await pipeline(Readable.fromWeb(response.body), trackLastLine, createWriteStream(temporary, { flags: 'wx' }));
    const last = tail.toString('utf8').trimEnd().split('\n').at(-1);
    if (JSON.parse(last)?.error) throw new Error('Incomplete feed');
    await rename(temporary, path);
    console.log('Updated Awin feed:', feed);
  } catch (error) {
    failed = true;
    await unlink(temporary).catch(() => {});
    const status = /^HTTP \d{3}$/.test(error.message) ? ' (' + error.message + ')' : '';
    console.error('Awin feed unavailable:', feed + status);
  }
}
if (failed) process.exitCode = 1;
