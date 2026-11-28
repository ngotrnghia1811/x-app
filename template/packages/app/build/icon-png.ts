import { deflateSync } from 'node:zlib'

// The app icon as a PNG. Adapted from x-habit packages/app/build/icon-png.ts.
// WHY made here: a plain icon needs no image tool and no binary file in git.
//
// The icon: three white list lines on the accent blue of the Light theme.
// - "any": a rounded square with a clear corner.
// - "maskable": a full square. The lines stay inside the safe circle (80% of the side).

const BLUE = [0x1f, 0x4f, 0xbf, 0xff]
const WHITE = [0xff, 0xff, 0xff, 0xff]
const CLEAR = [0, 0, 0, 0]

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(bytes: Buffer): number {
  let c = 0xffffffff
  for (const b of bytes) c = (CRC_TABLE[(c ^ b) & 0xff] as number) ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

// The color of one pixel, with x and y from 0 to 1.
function pixel(x: number, y: number, maskable: boolean): number[] {
  if (!maskable) {
    const r = 0.2
    const cx = Math.min(Math.max(x, r), 1 - r)
    const cy = Math.min(Math.max(y, r), 1 - r)
    if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) return CLEAR
  }
  const start = maskable ? 0.3 : 0.25
  const side = 1 - 2 * start
  const height = side * 0.16
  for (let i = 0; i < 3; i++) {
    const top = start + i * side * 0.42
    if (x >= start && x < 1 - start && y >= top && y < top + height) return WHITE
  }
  return BLUE
}

export function iconPng(size: number, maskable = false): Buffer {
  const rows: Buffer[] = []
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4)
    for (let x = 0; x < size; x++) {
      const rgba = pixel((x + 0.5) / size, (y + 0.5) / size, maskable)
      for (let k = 0; k < 4; k++) row[1 + x * 4 + k] = rgba[k] as number
    }
    rows.push(row)
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8 // bit depth
  header[9] = 6 // RGBA
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))])
}
