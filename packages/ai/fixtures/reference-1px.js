// A synthetic 1×1 red PNG for exercising the image input shape.
export function sampleReference() {
  return {
    bytes: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
      'base64'
    ),
    mimeType: 'image/png'
  };
}
