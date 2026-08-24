"use client";

import {
  COLORMAPS,
  SEG_LEGEND,
  VIEW_MODE_LABELS,
  isPlaneMode,
  type Colormap,
  type ViewMode,
} from "@/lib/viewer-config";

interface BaseOption {
  volIdx: number;
  label: string;
  name: string;
}

interface ViewerControlsProps {
  disabled: boolean;
  baseOptions: BaseOption[];
  baseVol: number;
  onBaseChange: (volIdx: number) => void;
  segPresent: boolean;
  showSeg: boolean;
  onToggleSeg: (show: boolean) => void;
  cutInside: boolean;
  onCutInsideChange: (enabled: boolean) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  opacity: number;
  onOpacityChange: (value: number) => void;
  threshold: number;
  onThresholdChange: (value: number) => void;
  colormap: Colormap;
  onColormapChange: (value: Colormap) => void;
  sliceIndex: number;
  maxSliceIndex: number;
  onSliceIndexChange: (index: number) => void;
  onResetView: () => void;
}

const MODES: ViewMode[] = ["3d", "multiplanar", "axial", "coronal", "sagittal"];

export default function ViewerControls(props: ViewerControlsProps) {
  const {
    disabled,
    baseOptions,
    baseVol,
    onBaseChange,
    segPresent,
    showSeg,
    onToggleSeg,
    cutInside,
    onCutInsideChange,
    viewMode,
    onViewModeChange,
    opacity,
    onOpacityChange,
    threshold,
    onThresholdChange,
    colormap,
    onColormapChange,
    sliceIndex,
    maxSliceIndex,
    onSliceIndexChange,
    onResetView,
  } = props;

  const showSliceSlider = isPlaneMode(viewMode) && viewMode !== "axial";

  return (
    <aside
      className={`flex flex-col gap-5 rounded-xl border border-slate-800 bg-slate-900/60 p-4 ${
        disabled ? "pointer-events-none opacity-50" : ""
      }`}
      aria-disabled={disabled}
    >
      {baseOptions.length > 0 && (
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Base image
          </h2>
          <div className="grid grid-cols-2 gap-1.5">
            {baseOptions.map((opt) => (
              <button
                key={opt.volIdx}
                type="button"
                title={opt.name}
                onClick={() => onBaseChange(opt.volIdx)}
                className={`rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
                  baseVol === opt.volIdx
                    ? "bg-emerald-500 text-slate-950"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {segPresent && (
        <section>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-200">
            <input
              type="checkbox"
              checked={showSeg}
              onChange={(e) => onToggleSeg(e.target.checked)}
              className="h-4 w-4 accent-sky-400"
            />
            Tumor overlay (seg)
          </label>
          {showSeg && (
            <ul className="mt-2 space-y-1">
              {SEG_LEGEND.map((item) => (
                <li
                  key={item.value}
                  className="flex items-center gap-2 text-xs text-slate-400"
                >
                  <span
                    className="h-3 w-3 shrink-0 rounded-sm"
                    style={{ backgroundColor: item.hex }}
                    aria-hidden
                  />
                  {item.label} (label {item.value})
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {viewMode === "3d" && (
        <section>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-200">
            <input
              type="checkbox"
              checked={cutInside}
              onChange={(e) => onCutInsideChange(e.target.checked)}
              className="h-4 w-4 accent-sky-400"
            />
            Cut inside (clip)
          </label>
          <p className="mt-1 text-xs text-slate-500">
            Opens the 3D volume at the current Depth (Z). Scrub the strip below
            to peel through internal structure.
          </p>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          View
        </h2>
        <div className="grid grid-cols-2 gap-1.5">
          {MODES.map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => onViewModeChange(mode)}
              className={`rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
                viewMode === mode
                  ? "bg-sky-500 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              } ${mode === "3d" ? "col-span-2" : ""}`}
            >
              {VIEW_MODE_LABELS[mode]}
            </button>
          ))}
        </div>
      </section>

      {showSliceSlider && (
        <section>
          <label
            htmlFor="slice-slider"
            className="mb-2 flex justify-between text-xs font-semibold uppercase tracking-wider text-slate-400"
          >
            <span>{viewMode === "coronal" ? "Coronal" : "Sagittal"}</span>
            <span className="font-mono normal-case text-slate-300">
              {sliceIndex} / {maxSliceIndex}
            </span>
          </label>
          <input
            id="slice-slider"
            type="range"
            min={0}
            max={maxSliceIndex}
            step={1}
            value={sliceIndex}
            onChange={(e) => onSliceIndexChange(Number(e.target.value))}
            className="w-full"
          />
        </section>
      )}

      <section>
        <label
          htmlFor="opacity-slider"
          className="mb-2 flex justify-between text-xs font-semibold uppercase tracking-wider text-slate-400"
        >
          <span>Base opacity</span>
          <span className="font-mono normal-case text-slate-300">
            {Math.round(opacity * 100)}%
          </span>
        </label>
        <input
          id="opacity-slider"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={opacity}
          onChange={(e) => onOpacityChange(Number(e.target.value))}
          className="w-full"
        />
      </section>

      <section>
        <label
          htmlFor="threshold-slider"
          className="mb-2 flex justify-between text-xs font-semibold uppercase tracking-wider text-slate-400"
        >
          <span>Threshold</span>
          <span className="font-mono normal-case text-slate-300">
            {Math.round(threshold * 100)}%
          </span>
        </label>
        <input
          id="threshold-slider"
          type="range"
          min={0}
          max={0.95}
          step={0.01}
          value={threshold}
          onChange={(e) => onThresholdChange(Number(e.target.value))}
          className="w-full"
        />
        <p className="mt-1 text-xs text-slate-500">
          Hides voxels below this intensity — useful for isolating bright
          structures in the 3D render.
        </p>
      </section>

      <section>
        <label
          htmlFor="colormap-select"
          className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-400"
        >
          Colormap
        </label>
        <select
          id="colormap-select"
          value={colormap}
          onChange={(e) => onColormapChange(e.target.value as Colormap)}
          className="w-full rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-sm text-slate-200 focus:border-sky-500 focus:outline-none"
        >
          {COLORMAPS.map((cmap) => (
            <option key={cmap} value={cmap}>
              {cmap}
            </option>
          ))}
        </select>
      </section>

      <button
        type="button"
        onClick={onResetView}
        className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-semibold text-slate-200 transition-colors hover:bg-slate-800"
      >
        Reset view
      </button>
    </aside>
  );
}
