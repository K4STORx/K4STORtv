const TRANSPARENT = 255;

const colorKey = (r, g, b) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

function countColors(counts, pixels) {
  for (let i = 0; i < pixels.length; i += 4) counts[colorKey(pixels[i], pixels[i + 1], pixels[i + 2])]++;
}

// median cut: keep splitting the busiest group of colors along its widest channel
function buildPalette(counts) {
  const colors = [];
  counts.forEach((count, key) => {
    if (count) colors.push({ rgb: [key >> 10, (key >> 5) & 31, key & 31], count });
  });

  const measure = list => {
    const ranges = [0, 1, 2].map(c => {
      const values = list.map(color => color.rgb[c]);
      return values.reduce((a, b) => Math.max(a, b)) - values.reduce((a, b) => Math.min(a, b));
    });
    const range = Math.max(...ranges);
    const total = list.reduce((sum, color) => sum + color.count, 0);
    return { list, total, channel: ranges.indexOf(range), score: range * Math.sqrt(total) };
  };

  const boxes = [measure(colors)];
  while (boxes.length < TRANSPARENT) {
    const box = boxes.reduce((a, b) => (b.score > a.score ? b : a));
    if (!box.score) break;

    box.list.sort((a, b) => a.rgb[box.channel] - b.rgb[box.channel]);
    let seen = 0;
    let cut = box.list.findIndex(color => (seen += color.count) >= box.total / 2) + 1;
    cut = clamp(cut, 1, box.list.length - 1);
    boxes.splice(boxes.indexOf(box), 1, measure(box.list.slice(0, cut)), measure(box.list.slice(cut)));
  }

  return boxes.map(({ list, total }) =>
    [0, 1, 2].map(c => Math.round((list.reduce((sum, color) => sum + color.rgb[c] * color.count, 0) / total) * (255 / 31)))
  );
}

class GifWriter {
  constructor(width, height, palette, delay) {
    Object.assign(this, { width, height, palette, delay });
    this.bytes = [];
    this.parts = [];
    this.nearest = new Int16Array(32768).fill(-1);
    this.last = null;

    this.text('GIF89a');
    this.short(width);
    this.short(height);
    this.bytes.push(0xf7, 0, 0);
    for (let i = 0; i < 256; i++) this.bytes.push(...(palette[i] ?? [0, 0, 0]));
    this.bytes.push(0x21, 0xff, 11);
    this.text('NETSCAPE2.0');
    this.bytes.push(3, 1, 0, 0, 0);
  }

  text(value) {
    for (const char of value) this.bytes.push(char.charCodeAt(0));
  }

  short(value) {
    this.bytes.push(value & 255, value >> 8);
  }

  colorIndex(key) {
    const r = ((key >> 10) * 255) / 31;
    const g = (((key >> 5) & 31) * 255) / 31;
    const b = ((key & 31) * 255) / 31;
    let best = 0;
    let bestDistance = Infinity;
    this.palette.forEach((color, i) => {
      const distance = 3 * (color[0] - r) ** 2 + 4 * (color[1] - g) ** 2 + 2 * (color[2] - b) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    });
    return best;
  }

  addFrame(pixels) {
    const { width, height, nearest, last } = this;
    const frame = new Uint8Array(width * height);
    const output = new Uint8Array(width * height);

    for (let i = 0, p = 0; i < frame.length; i++, p += 4) {
      const key = colorKey(pixels[p], pixels[p + 1], pixels[p + 2]);
      if (nearest[key] < 0) nearest[key] = this.colorIndex(key);
      frame[i] = nearest[key];
      output[i] = last && last[i] === frame[i] ? TRANSPARENT : frame[i];
    }
    this.last = frame;

    this.bytes.push(0x21, 0xf9, 4, 5);
    this.short(this.delay);
    this.bytes.push(TRANSPARENT, 0, 0x2c, 0, 0, 0, 0);
    this.short(width);
    this.short(height);
    this.bytes.push(0);
    this.compress(output);
    this.flush();
  }

  compress(data) {
    const { bytes } = this;
    const CLEAR = 256;
    const table = new Map();
    let block = [];
    let buffer = 0;
    let bits = 0;
    let size = 9;
    let next = 258;

    const write = code => {
      buffer |= code << bits;
      bits += size;
      while (bits >= 8) {
        block.push(buffer & 255);
        buffer >>>= 8;
        bits -= 8;
        if (block.length === 255) {
          bytes.push(255, ...block);
          block = [];
        }
      }
    };

    bytes.push(8);
    write(CLEAR);
    let prefix = data[0];
    for (let i = 1; i < data.length; i++) {
      const key = (prefix << 8) | data[i];
      const code = table.get(key);
      if (code !== undefined) {
        prefix = code;
        continue;
      }

      write(prefix);
      if (next === 4096) {
        write(CLEAR);
        table.clear();
        size = 9;
        next = 258;
      } else {
        if (next === 1 << size) size++;
        table.set(key, next++);
      }
      prefix = data[i];
    }
    write(prefix);
    write(257);
    if (bits) block.push(buffer & 255);
    if (block.length) bytes.push(block.length, ...block);
    bytes.push(0);
  }

  flush() {
    this.parts.push(new Uint8Array(this.bytes));
    this.bytes = [];
  }

  finish() {
    this.bytes.push(0x3b);
    this.flush();
    return new Blob(this.parts, { type: 'image/gif' });
  }
}
