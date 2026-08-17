"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Niivue } from "@niivue/niivue";
import type { VolumeData } from "@/lib/volume-source";
import {
  DEFAULT_AZIMUTH,
  DEFAULT_COLORMAP,
  DEFAULT_ELEVATION,
  DEFAULT_OPACITY,
  DEFAULT_THRESHOLD,
  PLANE_AXIS,
  SEG_COLORMAP,
  SEG_OPACITY,
  isPlaneMode,
  isSegName,
  modalityLabel,
  type Colormap,
  type ViewMode,
} from "@/lib/viewer-config";
import ViewerControls from "./ViewerControls";

type NiivueModule = typeof import("@niivue/niivue");

type ViewerStatus = "initializing" | "loading" | "ready" | "error";

interface NiivueViewerProps {
  volumes: VolumeData[];
}

interface LoadedLayer {
  name: string;
  label: string;
  isSeg: boolean;
}

interface IntensityRange {
  calMin: number;
  calMax: number;
}

type Triple = [number, number, number];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function middleIndex(dim: number): number {
  return Math.floor(dim / 2);
}

/** Defensively pull the fractional crosshair position out of Niivue's location-change payload. */
function extractFrac(location: unknown): Triple | null {
  if (typeof location !== "object" || location === null) return null;
  const frac = (location as { frac?: unknown }).frac;
  if (!frac) return null;
  const arr = Array.from(frac as ArrayLike<number>);
  if (arr.length < 3 || arr.some((v) => typeof v !== "number" || Number.isNaN(v))) {
    return null;
  }
  return [arr[0], arr[1], arr[2]];
}

export default function NiivueViewer({ volumes }: NiivueViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nvRef = useRef<Niivue | null>(null);
  const moduleRef = useRef<NiivueModule | null>(null);
  const rangesRef = useRef<IntensityRange[]>([]);
  const dimsRef = useRef<Triple>([1, 1, 1]);
  const viewModeRef = useRef<ViewMode>("3d");

  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<ViewerStatus>("initializing");
  const [error, setError] = useState<string | null>(null);

  const [layers, setLayers] = useState<LoadedLayer[]>([]);
  const [baseVol, setBaseVol] = useState(0);
  const [showSeg, setShowSeg] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>("3d");
  const [opacity, setOpacity] = useState(DEFAULT_OPACITY);
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD);
  const [colormap, setColormap] = useState<Colormap>(DEFAULT_COLORMAP);
  const [sliceIndex, setSliceIndex] = useState(0);
  const [dims, setDims] = useState<Triple>([1, 1, 1]);

  // --- Initialize Niivue once (dynamic import keeps it out of SSR) ---
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;

    (async () => {
      const mod = await import("@niivue/niivue");
      if (cancelled) return;
      moduleRef.current = mod;

      const nv = new mod.Niivue({
        dragAndDropEnabled: false, // the page handles drag & drop itself
        show3Dcrosshair: true,
        backColor: [0.02, 0.04, 0.08, 1],
      });
      await nv.attachToCanvas(canvas);
      if (cancelled) return;

      // Keep the slice slider in sync when the user clicks/scrolls in 2D views.
      nv.onLocationChange = (location: unknown) => {
        const frac = extractFrac(location);
        if (!frac) return;
        const mode = viewModeRef.current;
        if (!isPlaneMode(mode)) return;
        const axis = PLANE_AXIS[mode];
        const dim = dimsRef.current[axis];
        setSliceIndex(clamp(Math.round(frac[axis] * dim - 0.5), 0, dim - 1));
      };

      nvRef.current = nv;
      setReady(true);
    })().catch(() => {
      if (cancelled) return;
      setStatus("error");
      setError(
        "Could not initialize the 3D renderer. Your browser may not support WebGL2."
      );
    });

    return () => {
      cancelled = true;
      nvRef.current = null;
    };
  }, []);

  // --- (Re)load all volumes whenever the set changes ---
  useEffect(() => {
    const nv = nvRef.current;
    const mod = moduleRef.current;
    if (!nv || !mod || !ready || volumes.length === 0) return;
    let cancelled = false;

    setStatus("loading");
    setError(null);

    (async () => {
      while (nv.volumes.length > 0) {
        nv.removeVolumeByIndex(0);
      }
      // Anatomical modalities first, segmentation last so it draws on top.
      const ordered = [
        ...volumes.filter((v) => !isSegName(v.name)),
        ...volumes.filter((v) => isSegName(v.name)),
      ];
      for (const v of ordered) {
        await nv.loadFromArrayBuffer(v.buffer, v.name);
        if (cancelled) return;
      }
      if (nv.volumes.length !== ordered.length) {
        throw new Error("some volumes could not be parsed");
      }

      rangesRef.current = nv.volumes.map((img) => ({
        calMin: typeof img.cal_min === "number" ? img.cal_min : 0,
        calMax: typeof img.cal_max === "number" ? img.cal_max : 1,
      }));

      const newLayers: LoadedLayer[] = ordered.map((v) => ({
        name: v.name,
        label: modalityLabel(v.name),
        isSeg: isSegName(v.name),
      }));
      setLayers(newLayers);

      const anatIdxs = newLayers.flatMap((l, i) => (l.isSeg ? [] : [i]));
      const base =
        anatIdxs.find((i) => newLayers[i].label === "T1ce") ?? anatIdxs[0] ?? 0;

      newLayers.forEach((l, i) => {
        const img = nv.volumes[i];
        if (l.isSeg) {
          img.setColormapLabel(SEG_COLORMAP);
          nv.setOpacity(i, SEG_OPACITY);
        } else {
          nv.setColormap(img.id, DEFAULT_COLORMAP);
          nv.setOpacity(i, i === base ? DEFAULT_OPACITY : 0);
        }
      });

      const d = nv.volumes[0].dimsRAS ?? [3, 1, 1, 1];
      const newDims: Triple = [d[1] || 1, d[2] || 1, d[3] || 1];
      dimsRef.current = newDims;
      setDims(newDims);

      // Fresh volume set -> fresh controls.
      viewModeRef.current = "3d";
      setViewMode("3d");
      setBaseVol(base);
      setShowSeg(true);
      setOpacity(DEFAULT_OPACITY);
      setThreshold(DEFAULT_THRESHOLD);
      setColormap(DEFAULT_COLORMAP);
      setSliceIndex(middleIndex(newDims[2]));

      nv.setSliceType(mod.SLICE_TYPE.RENDER);
      nv.setRenderAzimuthElevation(DEFAULT_AZIMUTH, DEFAULT_ELEVATION);
      nv.updateGLVolume();

      setStatus("ready");
    })().catch((err: unknown) => {
      if (cancelled) return;
      setStatus("error");
      setError(
        err instanceof Error && err.message
          ? `Failed to load volumes: ${err.message}`
          : "Failed to load volumes. A file may be corrupt or not a valid NIfTI."
      );
    });

    return () => {
      cancelled = true;
    };
  }, [volumes, ready]);

  // --- Control handlers ---
  const handleBaseChange = (volIdx: number) => {
    setBaseVol(volIdx);
    const nv = nvRef.current;
    if (!nv) return;
    layers.forEach((l, i) => {
      if (!l.isSeg) nv.setOpacity(i, i === volIdx ? opacity : 0);
    });
  };

  const handleToggleSeg = (show: boolean) => {
    setShowSeg(show);
    const nv = nvRef.current;
    if (!nv) return;
    layers.forEach((l, i) => {
      if (l.isSeg) nv.setOpacity(i, show ? SEG_OPACITY : 0);
    });
  };

  const handleOpacityChange = (value: number) => {
    setOpacity(value);
    nvRef.current?.setOpacity(baseVol, value);
  };

  const handleThresholdChange = (value: number) => {
    setThreshold(value);
    const nv = nvRef.current;
    if (!nv) return;
    layers.forEach((l, i) => {
      if (l.isSeg) return;
      const range = rangesRef.current[i];
      const img = nv.volumes[i];
      if (range && img) {
        img.cal_min = range.calMin + value * (range.calMax - range.calMin);
      }
    });
    nv.updateGLVolume();
  };

  const handleColormapChange = (value: Colormap) => {
    setColormap(value);
    const nv = nvRef.current;
    if (!nv) return;
    layers.forEach((l, i) => {
      if (!l.isSeg) nv.setColormap(nv.volumes[i].id, value);
    });
  };

  const handleViewModeChange = useCallback((mode: ViewMode) => {
    const nv = nvRef.current;
    const mod = moduleRef.current;
    viewModeRef.current = mode;
    setViewMode(mode);
    if (!nv || !mod) return;

    const st = mod.SLICE_TYPE;
    const sliceTypeByMode = {
      "3d": st.RENDER,
      multiplanar: st.MULTIPLANAR,
      axial: st.AXIAL,
      coronal: st.CORONAL,
      sagittal: st.SAGITTAL,
    } as const;
    nv.setSliceType(sliceTypeByMode[mode]);

    if (isPlaneMode(mode)) {
      const axis = PLANE_AXIS[mode];
      const dim = dimsRef.current[axis];
      const frac = nv.scene.crosshairPos[axis];
      setSliceIndex(clamp(Math.round(frac * dim - 0.5), 0, dim - 1));
    }
  }, []);

  const handleSliceIndexChange = useCallback((index: number) => {
    setSliceIndex(index);
    const nv = nvRef.current;
    const mode = viewModeRef.current;
    if (!nv || !isPlaneMode(mode)) return;

    const axis = PLANE_AXIS[mode];
    const dim = dimsRef.current[axis];
    const currentVox = Math.round(nv.scene.crosshairPos[axis] * dim - 0.5);
    const delta = clamp(index, 0, dim - 1) - currentVox;
    if (delta === 0) return;
    const move: Triple = [0, 0, 0];
    move[axis] = delta;
    nv.moveCrosshairInVox(move[0], move[1], move[2]);
  }, []);

  const handleResetView = useCallback(() => {
    const nv = nvRef.current;
    if (!nv) return;

    nv.setRenderAzimuthElevation(DEFAULT_AZIMUTH, DEFAULT_ELEVATION);
    nv.scene.volScaleMultiplier = 1;
    const pan = nv.scene.pan2Dxyzmm;
    pan[0] = 0;
    pan[1] = 0;
    pan[2] = 0;
    pan[3] = 1;

    // Re-center the crosshair on the middle voxel of each axis.
    const crosshair = nv.scene.crosshairPos;
    for (const axis of [0, 1, 2] as const) {
      const dim = dimsRef.current[axis];
      crosshair[axis] = (middleIndex(dim) + 0.5) / dim;
    }
    const mode = viewModeRef.current;
    if (isPlaneMode(mode)) {
      setSliceIndex(middleIndex(dimsRef.current[PLANE_AXIS[mode]]));
    }
    void nv.drawScene();
  }, []);

  const baseOptions = layers.flatMap((l, i) =>
    l.isSeg ? [] : [{ volIdx: i, label: l.label, name: l.name }]
  );
  const segPresent = layers.some((l) => l.isSeg);

  const maxSliceIndex = isPlaneMode(viewMode)
    ? Math.max(0, dims[PLANE_AXIS[viewMode]] - 1)
    : 0;

  const busy = status === "initializing" || status === "loading";

  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      <div className="relative min-h-[420px] flex-1 overflow-hidden rounded-xl border border-slate-800 bg-black lg:min-h-[560px]">
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

        {busy && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/80">
            <div
              className="h-10 w-10 animate-spin rounded-full border-4 border-slate-700 border-t-sky-400"
              aria-hidden
            />
            <p className="text-sm text-slate-300" role="status">
              {status === "initializing"
                ? "Starting renderer…"
                : `Parsing ${volumes.length} volume${volumes.length > 1 ? "s" : ""}…`}
            </p>
          </div>
        )}

        {status === "error" && error && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/85 p-6">
            <div
              role="alert"
              className="max-w-md rounded-lg border border-red-800 bg-red-950/70 px-4 py-3 text-sm text-red-300"
            >
              {error}
            </div>
          </div>
        )}

        {status === "ready" && (
          <div className="pointer-events-none absolute bottom-2 left-1/2 w-max max-w-[90%] -translate-x-1/2 rounded-full bg-slate-950/70 px-3 py-1 text-center text-xs text-slate-400">
            {viewMode === "3d"
              ? "Drag to orbit 360\u00B0 \u2022 scroll to zoom \u2022 right-drag to pan"
              : "Click a slice to move the crosshair \u2022 scroll to step through slices"}
          </div>
        )}
      </div>

      <div className="w-full shrink-0 lg:w-72">
        <ViewerControls
          disabled={status !== "ready"}
          baseOptions={baseOptions}
          baseVol={baseVol}
          onBaseChange={handleBaseChange}
          segPresent={segPresent}
          showSeg={showSeg}
          onToggleSeg={handleToggleSeg}
          viewMode={viewMode}
          onViewModeChange={handleViewModeChange}
          opacity={opacity}
          onOpacityChange={handleOpacityChange}
          threshold={threshold}
          onThresholdChange={handleThresholdChange}
          colormap={colormap}
          onColormapChange={handleColormapChange}
          sliceIndex={sliceIndex}
          maxSliceIndex={maxSliceIndex}
          onSliceIndexChange={handleSliceIndexChange}
          onResetView={handleResetView}
        />
      </div>
    </div>
  );
}
