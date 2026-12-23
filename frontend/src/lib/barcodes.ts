import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import reader from 'zxing-wasm/reader/zxing_reader.wasm?url'

// Safari cannot read barcodes by itself. The library would fetch this file from a foreign server otherwise.
prepareZXingModule({ overrides: { locateFile: () => reader } })

/** Finds the barcode of a product in a picture. The picture stays on this device. */
export async function readBarcode(picture: ImageData): Promise<string | null> {
  const found = await readBarcodes(picture, { formats: ['EAN13'], maxNumberOfSymbols: 1 })
  return found.at(0)?.text ?? null
}
