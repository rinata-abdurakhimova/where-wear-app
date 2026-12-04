const pants = /(?:^|[^\p{L}])(?:jeans?|jeansy|d[żz]insy|spodnie|trousers|pants|hosen|джинси|штани)(?!\p{L})/iu;
let imageTools;

// Only classify dark, nearly neutral trousers with a distinct, lighter background.
export function darkPantsColor({ data, width, height }) {
  if (width < 12 || height < 15 || data.length !== width * height * 3) return undefined;
  const fromY = Math.floor(height * 0.4);
  const toY = Math.floor(height * 0.82);
  const edge = Math.max(2, Math.floor(width * 0.12));
  const neutrals = [];
  let contrastingRows = 0;
  let dark = 0;

  for (let y = fromY; y < toY; y++) {
    let sideLight = 0;
    let centralNeutral = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      const [red, green, blue] = [data[i], data[i + 1], data[i + 2]];
      const low = Math.min(red, green, blue);
      const high = Math.max(red, green, blue);
      if (x < edge || x >= width - edge) {
        if (low >= 118) sideLight++;
      } else if (high <= 108) {
        dark++;
        if (high - low <= 13 && blue - red <= 8) {
          neutrals.push((red + green + blue) / 3);
          centralNeutral++;
        }
      }
    }
    if (sideLight >= edge && centralNeutral >= width * 0.12) contrastingRows++;
  }
  if (contrastingRows < (toY - fromY) * 0.65 || neutrals.length < dark * 0.86 ||
      neutrals.length < (toY - fromY) * width * 0.14) return undefined;
  neutrals.sort((a, b) => a - b);
  const median = neutrals[Math.floor(neutrals.length / 2)];
  const bright = neutrals[Math.floor(neutrals.length * 0.8)];
  return median <= 62 && bright <= 82 ? 'black' : undefined;
}

export async function visiblePantsColor(title, image) {
  if (!pants.test(title ?? '') || !image?.data) return undefined;
  imageTools ??= import('@huggingface/transformers');
  const { RawImage } = await imageTools;
  const original = await RawImage.fromBlob(new Blob([Buffer.from(image.data, 'base64')], { type: image.mimeType }));
  const sample = await original.rgb().resize(32, 48);
  return darkPantsColor(sample);
}
