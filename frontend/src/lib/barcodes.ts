import { prepareZXingModule, readBarcodes as read } from 'zxing-wasm/reader'
import reader from 'zxing-wasm/reader/zxing_reader.wasm?url'

// Safari cannot read barcodes by itself. The library would fetch this file from a foreign server otherwise.
prepareZXingModule({ overrides: { locateFile: () => reader } })

/** Finds the barcodes of products in a picture. The picture stays on this device. */
export async function readBarcodes(picture: ImageData): Promise<string[]> {
  const found = await read(picture, { formats: ['EAN13'], maxNumberOfSymbols: 4 })
  return found.map(({ text }) => text)
}
