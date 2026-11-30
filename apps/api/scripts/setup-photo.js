import { warmPhotoClassifier } from '../src/photo-review.js';

try {
  console.log('Preparing the local photo model. The first download can take a few minutes.');
  await warmPhotoClassifier();
  console.log('Photo search model is ready.');
} catch (error) {
  console.error('Could not prepare the local photo model:', error.message);
  process.exitCode = 1;
}
