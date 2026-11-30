import { fileURLToPath } from 'node:url';

const garmentLabels = ['cardigan', 'sweater', 'hoodie', 'sweatshirt', 't-shirt', 'shirt', 'blouse',
  'dress', 'skirt', 'jeans', 'trousers', 'shorts', 'jacket', 'coat', 'an object other than clothing'];
const colors = ['pink', 'red', 'burgundy', 'orange', 'yellow', 'green', 'blue', 'navy', 'purple',
  'black', 'white', 'cream', 'grey', 'beige', 'brown'];
const fabricLabels = new Map([
  ['knitted fabric with looped stitches', 'Knit fabric'],
  ['denim fabric with a visible twill texture', 'Denim'],
  ['brushed fabric with a fuzzy fleece surface', 'Fleece-like fabric'],
  ['lace fabric with open patterns', 'Lace-like fabric'],
  ['smooth shiny satin-like fabric', 'Satin-like fabric'],
  ['matte velvet-like fabric with a short pile', 'Velvet-like fabric'],
  ['a smooth leather-like surface', 'Leather-like material']
]);
const unclearFabric = 'fabric without a clearly visible texture';
const fabricCandidates = [...fabricLabels.keys(), unclearFabric];
const cacheDir = fileURLToPath(new URL('../.photo-model-cache/', import.meta.url));
let classifierRequest;

export function warmPhotoClassifier() {
  classifierRequest ??= import('@huggingface/transformers').then(async ({ pipeline, env, RawImage }) => {
    env.cacheDir = cacheDir;
    const classify = await pipeline('zero-shot-image-classification', 'Xenova/clip-vit-base-patch32', { dtype: 'q8' });
    return { classify, RawImage };
  }).catch((error) => {
    classifierRequest = undefined;
    throw error;
  });
  return classifierRequest;
}

export async function reviewGarmentPhoto({ bytes, mimeType }) {
  const { classify, RawImage } = await warmPhotoClassifier();
  const image = await RawImage.fromBlob(new Blob([bytes], { type: mimeType }));
  const [fabric, nextFabric] = await classify(image, fabricCandidates, { hypothesis_template: 'A close-up of {} on a garment.' });
  const photoFabric = fabric && fabric.score >= 0.30 && fabric.score - (nextFabric?.score ?? 0) >= 0.10
    ? fabricLabels.get(fabric.label) : undefined;
  const result = { preferences: [], ...(photoFabric && { photoFabric }) };
  const garment = (await classify(image, garmentLabels, { hypothesis_template: 'A product photo of a {}.' }))[0];
  if (!garment || garment.label === garmentLabels.at(-1) || garment.score < 0.18) return result;

  const labels = colors.map((color) => `${color} ${garment.label}`);
  const [best, next] = await classify(image, labels, { hypothesis_template: 'A product photo of a {}.' });
  const color = best && best.score >= 0.18 && best.score - (next?.score ?? 0) >= 0.04
    ? colors[labels.indexOf(best.label)] : null;
  result.preferences = [garment.label, ...(color ? [color] : [])];
  return result;
}
