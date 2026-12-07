import { randomBytes, randomUUID } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function wardrobeReviewSecret(workspaceRoot, allowLocalFallback) {
  const configured = process.env.WARDROBE_REVIEW_SECRET;
  if (configured || !allowLocalFallback) return configured;

  const directory = join(workspaceRoot, '.wherewear-dev');
  const path = join(directory, 'wardrobe-review-secret');
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const pending = join(directory, randomUUID());
  const secret = randomBytes(32).toString('hex');
  writeFileSync(pending, secret, { flag: 'wx', mode: 0o600 });
  try {
    // Publish a complete secret without replacing one created by another process.
    linkSync(pending, path);
    return secret;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    return readFileSync(path, 'utf8');
  } finally {
    unlinkSync(pending);
  }
}
