export interface DepthThumb {
  z: number;
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
}

interface SliceSource {
  img?: ArrayLike<number>;
  dimsRAS?: number[];
  img2RASstep?: number[];
  img2RASstart?: number[];
  cal_min?: number;
  cal_max?: number;
}

const THUMB_MAX = 72;
const THUMB_COUNT = 16;

const SEG_RGB: Record<number, [number, number, number]> = {
  1: [255, 235, 59],
  2: [76, 175, 80],
  4: [244, 67, 54],
};

function rasIndex(
  start: number[],
  step: number[],
  x: number,
  y: number,
  z: number
): number {
  return start[0] + x * step[0] + start[1] + y * step[1] + start[2] + z * step[2];
}

function windowGray(value: number, min: number, max: number): number {
  if (max <= min) return 0;
  return Math.round(255 * Math.min(1, Math.max(0, (value - min) / (max - min))));
}

/** Downsampled axial (Z) slice previews for the depth filmstrip. */
export function buildDepthThumbs(
  anat: SliceSource | undefined,
  seg: SliceSource | undefined,
  overlay: boolean
): DepthThumb[] {
  const dims = anat?.dimsRAS;
  const img = anat?.img;
  const step = anat?.img2RASstep;
  const start = anat?.img2RASstart;
  if (!dims || !img || !step || !start || dims.length < 4) return [];

  const nx = dims[1];
  const ny = dims[2];
  const nz = dims[3];
  if (nx < 2 || ny < 2 || nz < 1) return [];

  const scale = Math.max(1, Math.ceil(Math.max(nx, ny) / THUMB_MAX));
  const width = Math.max(1, Math.floor(nx / scale));
  const height = Math.max(1, Math.floor(ny / scale));
  const min = typeof anat.cal_min === "number" ? anat.cal_min : 0;
  const max = typeof anat.cal_max === "number" ? anat.cal_max : min + 1;

  const count = Math.min(THUMB_COUNT, nz);
  const thumbs: DepthThumb[] = [];
  for (let t = 0; t < count; t++) {
    const z = Math.round((t * (nz - 1)) / Math.max(1, count - 1));
    const pixels = new Uint8ClampedArray(width * height * 4);
    let p = 0;
    for (let sy = 0; sy < height; sy++) {
      const y = Math.min(ny - 1, sy * scale);
      for (let sx = 0; sx < width; sx++) {
        const x = Math.min(nx - 1, sx * scale);
        const i = rasIndex(start, step, x, y, z);
        const g = i >= 0 && i < img.length ? windowGray(img[i], min, max) : 0;
        let r = g;
        let gc = g;
        let b = g;
        if (overlay && seg?.img && seg.img2RASstep && seg.img2RASstart) {
          const si = rasIndex(seg.img2RASstart, seg.img2RASstep, x, y, z);
          const label = si >= 0 && si < seg.img.length ? Math.round(seg.img[si]) : 0;
          const rgb = SEG_RGB[label];
          if (rgb) {
            r = Math.round(g * 0.35 + rgb[0] * 0.65);
            gc = Math.round(g * 0.35 + rgb[1] * 0.65);
            b = Math.round(g * 0.35 + rgb[2] * 0.65);
          }
        }
        pixels[p++] = r;
        pixels[p++] = gc;
        pixels[p++] = b;
        pixels[p++] = 255;
      }
    }
    thumbs.push({ z, pixels, width, height });
  }
  return thumbs;
}
