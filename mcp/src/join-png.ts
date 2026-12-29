import { crc32, deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function read(png: Buffer): { header: Buffer; rows: Buffer } {
  let header: Buffer | undefined;
  const data: Buffer[] = [];
  for (let at = SIGNATURE.length; at < png.length;) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') header = body;
    if (type === 'IDAT') data.push(body);
    at += length + 12;
  }
  if (!header) throw new Error('screenshot is not a PNG');
  return { header, rows: inflateSync(Buffer.concat(data)) };
}

/** Join Chrome's 8-bit RGB or RGBA screenshots top to bottom. All must share one width. */
export function joinPngRows(pngs: Buffer[]): Buffer {
  const parts = pngs.map(read);
  const header = Buffer.from(parts[0].header);
  const bpp = { 2: 3, 6: 4 }[header[9]];
  if (header[8] !== 8 || header[12] !== 0 || !bpp) throw new Error('unexpected screenshot format');
  const stride = header.readUInt32BE(0) * bpp;
  let height = 0;
  for (const { header: h, rows } of parts) {
    if (h.readUInt32BE(0) !== header.readUInt32BE(0) || h[8] !== 8 || h[9] !== header[9])
      throw new Error('screenshot parts do not match');
    height += h.readUInt32BE(4);
    // Filters 2 to 4 read the row above. The first row has none, so store it unfiltered
    // before another image goes above it. Above is zero: Up adds nothing, Average adds
    // half of the pixel to the left, and Paeth equals Sub.
    const filter = rows[0];
    if (filter === 1 || filter === 3 || filter === 4)
      for (let i = 1 + bpp; i <= stride; i++)
        rows[i] = (rows[i] + (filter === 3 ? rows[i - bpp] >> 1 : rows[i - bpp])) & 255;
    rows[0] = 0;
  }
  header.writeUInt32BE(height, 4);
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(parts.map((p) => p.rows)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
