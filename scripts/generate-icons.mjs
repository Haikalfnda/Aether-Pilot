import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ASSETS_DIR = path.resolve(process.cwd(), 'assets');
fs.mkdirSync(ASSETS_DIR, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const v0x = cx - ax;
  const v0y = cy - ay;
  const v1x = bx - ax;
  const v1y = by - ay;
  const v2x = px - ax;
  const v2y = py - ay;

  const dot00 = v0x * v0x + v0y * v0y;
  const dot01 = v0x * v1x + v0y * v1y;
  const dot02 = v0x * v2x + v0y * v2y;
  const dot11 = v1x * v1x + v1y * v1y;
  const dot12 = v1x * v2x + v1y * v2y;

  const invDenom = 1 / (dot00 * dot11 - dot01 * dot01);
  const u = (dot11 * dot02 - dot01 * dot12) * invDenom;
  const v = (dot00 * dot12 - dot01 * dot02) * invDenom;
  return u >= 0 && v >= 0 && u + v <= 1;
}

function roundedRectSDF(x, y, cx, cy, hw, hh, r) {
  const qx = Math.abs(x - cx) - hw + r;
  const qy = Math.abs(y - cy) - hh + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

function blendPixel(buf, idx, r, g, b, a) {
  const srcA = Math.max(0, Math.min(1, a));
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * srcA + buf[idx] * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + buf[idx + 1] * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + buf[idx + 2] * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const s = size / 512;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (px + 0.5) / s;
      const y = (py + 0.5) / s;
      const idx = (py * size + px) * 4;

      const d = roundedRectSDF(x, y, 256, 256, 248, 248, 108);
      if (d > 1.5) continue;
      const bgAlpha = d < -1.5 ? 1 : Math.max(0, Math.min(1, (1.5 - d) / 3));

      // Background deep indigo gradient
      const t = (x + y) / 1024;
      const bgR = 11 + 10 * t;
      const bgG = 16 + 12 * t;
      const bgB = 32 + 22 * t;
      blendPixel(rgba, idx, bgR, bgG, bgB, bgAlpha);

      // Ambient radial glow
      const glowDist = Math.hypot(x - 256, y - 240);
      if (glowDist < 220) {
        const gA = Math.pow(1 - glowDist / 220, 2) * 0.36 * bgAlpha;
        blendPixel(rgba, idx, 56, 189, 248, gA);
      }

      // Subtle rim border
      if (Math.abs(d + 6) < 4) {
        const rimA = (1 - Math.abs(d + 6) / 4) * 0.45 * bgAlpha;
        const rimT = x / 512;
        blendPixel(rgba, idx, 56 + 136 * rimT, 189 - 57 * rimT, 248 + 4 * rimT, rimA);
      }

      // Outer delta wings (two symmetric triangles + center tail)
      const inLeftWing = pointInTriangle(x, y, 256, 84, 110, 384, 256, 316);
      const inRightWing = pointInTriangle(x, y, 256, 84, 402, 384, 256, 316);
      const inTail = pointInTriangle(x, y, 220, 326, 292, 326, 256, 416);

      if (inLeftWing || inRightWing || inTail) {
        const wt = Math.max(0, Math.min(1, (x + y - 160) / 560));
        const wr = Math.round(56 + (192 - 56) * wt);
        const wg = Math.round(189 + (132 - 189) * wt);
        const wb = Math.round(248 + (252 - 248) * wt);
        blendPixel(rgba, idx, wr, wg, wb, 1);

        // Dark cutout inner delta
        const inCutL = pointInTriangle(x, y, 256, 126, 168, 330, 256, 286);
        const inCutR = pointInTriangle(x, y, 256, 126, 344, 330, 256, 286);
        if (inCutL || inCutR) {
          blendPixel(rgba, idx, 11, 16, 32, 0.52);
        }

        // Bright cyan-violet inner core chevron
        const inCoreL = pointInTriangle(x, y, 256, 142, 200, 276, 256, 248);
        const inCoreR = pointInTriangle(x, y, 256, 142, 312, 276, 256, 248);
        if (inCoreL || inCoreR) {
          const ct = Math.max(0, Math.min(1, (y - 140) / 140));
          blendPixel(rgba, idx, 34 + 134 * ct, 211 - 126 * ct, 238 + 9 * ct, 0.95);
        }
      }

      // Spark dot top-right
      const sparkD = Math.hypot(x - 384, y - 142);
      if (sparkD < 28) {
        if (sparkD < 13) {
          blendPixel(rgba, idx, 56, 210, 255, 1);
        } else {
          blendPixel(rgba, idx, 56, 189, 248, (1 - sparkD / 28) * 0.45);
        }
      }
    }
  }
  return encodePNG(size, size, rgba);
}

function createICO(pngBuffers) {
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // icon type
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, buf } of pngBuffers) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(buf.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += buf.length;
    dirEntries.push(entry);
  }

  return Buffer.concat([header, ...dirEntries, ...pngBuffers.map((p) => p.buf)]);
}

const png512 = renderIcon(512);
const png256 = renderIcon(256);
const png64 = renderIcon(64);
const png32 = renderIcon(32);

fs.writeFileSync(path.join(ASSETS_DIR, 'icon.png'), png512);
fs.writeFileSync(
  path.join(ASSETS_DIR, 'icon.ico'),
  createICO([
    { size: 32, buf: png32 },
    { size: 64, buf: png64 },
    { size: 256, buf: png256 }
  ])
);

console.log('Generated assets/icon.png (512x512) and assets/icon.ico (32/64/256).');
