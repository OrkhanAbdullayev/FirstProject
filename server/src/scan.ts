import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';

// The library would otherwise download its WebAssembly file from a CDN.
const wasm = readFileSync(createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm'));
prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(wasm).buffer } });

/** The text of every barcode kind used on boarding passes found in an image. */
export async function readBoardingPasses(image: Uint8Array): Promise<string[]> {
  const found = await readBarcodes(image, {
    formats: ['PDF417', 'Aztec', 'QRCode', 'DataMatrix'],
    tryHarder: true,
  });
  return found.filter((b) => b.isValid).map((b) => b.text);
}

export type FileType = 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp' | 'image/heic';

/** Goes by the content, because names and declared types can be wrong or hostile. */
export function fileType(data: Buffer): FileType | null {
  const ascii = (from: number, to: number) => data.subarray(from, to).toString('latin1');
  if (ascii(0, 5) === '%PDF-') return 'application/pdf';
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg';
  if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(4, 8) === 'ftyp' && /^(heic|heix|mif1|msf1)$/.test(ascii(8, 12))) return 'image/heic';
  return null;
}
