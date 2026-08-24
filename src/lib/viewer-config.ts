/** Shared viewer types/constants used by the Niivue canvas and the controls UI. */

export type ViewMode = "3d" | "multiplanar" | "axial" | "coronal" | "sagittal";

export const VIEW_MODE_LABELS: Record<ViewMode, string> = {
  "3d": "3D Render",
  multiplanar: "MPR (all)",
  axial: "Depth (Z)",
  coronal: "Coronal",
  sagittal: "Sagittal",
};

/** Single-plane 2D modes that get a slice-index slider. */
export const PLANE_MODES = ["axial", "coronal", "sagittal"] as const;
export type PlaneMode = (typeof PLANE_MODES)[number];

export function isPlaneMode(mode: ViewMode): mode is PlaneMode {
  return (PLANE_MODES as readonly string[]).includes(mode);
}

/** RAS axis index (into crosshair frac / dims) for each single-plane mode. */
export const PLANE_AXIS: Record<PlaneMode, 0 | 1 | 2> = {
  sagittal: 0, // left-right (x)
  coronal: 1, // anterior-posterior (y)
  axial: 2, // superior-inferior (z)
};

/** A small curated set of Niivue built-in colormaps. */
export const COLORMAPS = ["gray", "viridis", "plasma", "inferno", "hot"] as const;
export type Colormap = (typeof COLORMAPS)[number];

export const DEFAULT_COLORMAP: Colormap = "gray";
export const DEFAULT_OPACITY = 1;
export const DEFAULT_THRESHOLD = 0;

/** Niivue's default 3D camera. */
export const DEFAULT_AZIMUTH = 110;
export const DEFAULT_ELEVATION = 10;

/** BraTS modality tag parsed from a filename like `BraTS20_..._t1ce.nii`. */
export function modalityFromName(fileName: string): string {
  const base = (fileName.split("/").pop() ?? fileName).replace(/\.nii(\.gz)?$/i, "");
  const match = base.match(/_(flair|t1ce|t1|t2|seg)$/i);
  return match ? match[1].toLowerCase() : base;
}

export function isSegName(fileName: string): boolean {
  return modalityFromName(fileName) === "seg";
}

const MODALITY_LABELS: Record<string, string> = {
  flair: "FLAIR",
  t1: "T1",
  t1ce: "T1ce",
  t2: "T2",
  seg: "Seg",
};

export function modalityLabel(fileName: string): string {
  const key = modalityFromName(fileName);
  return MODALITY_LABELS[key] ?? key;
}

/** BraTS tumor sub-regions (seg voxel values) and their overlay colors. */
export const SEG_LEGEND = [
  { value: 1, label: "Necrotic core", hex: "#ffeb3b" },
  { value: 2, label: "Edema", hex: "#4caf50" },
  { value: 4, label: "Enhancing tumor", hex: "#f44336" },
];

/** Label colormap for Niivue matching SEG_LEGEND (index 0 = transparent background). */
export const SEG_COLORMAP = {
  I: [0, 1, 2, 4],
  R: [0, 255, 76, 244],
  G: [0, 235, 175, 67],
  B: [0, 59, 80, 54],
  A: [0, 255, 255, 255],
  labels: ["", "Necrotic core", "Edema", "Enhancing tumor"],
};

export const SEG_OPACITY = 0.65;

/** Map axial depth index → Niivue clip plane [depth, azimuth°, elevation°]. */
export function clipFromDepthZ(z: number, nz: number): [number, number, number] {
  if (nz < 2) return [2, 0, 0];
  const t = clamp01(z / (nz - 1));
  // Signed distance from volume center; elevation 0 ≈ axial cut through Z.
  return [(t - 0.5) * 1.5, 0, 0];
}

/** Disable clipping (depth ≥ 2 per Niivue docs). */
export const CLIP_OFF: [number, number, number] = [2, 0, 0];

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}
