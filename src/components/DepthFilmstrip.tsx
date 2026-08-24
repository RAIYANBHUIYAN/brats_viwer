"use client";

import { useEffect, useRef } from "react";
import type { DepthThumb } from "@/lib/depth-slice";

interface DepthFilmstripProps {
  thumbs: DepthThumb[];
  depth: number;
  maxDepth: number;
  onDepthChange: (z: number) => void;
  playing: boolean;
  onTogglePlay: () => void;
}

export default function DepthFilmstrip({
  thumbs,
  depth,
  maxDepth,
  onDepthChange,
  playing,
  onTogglePlay,
}: DepthFilmstripProps) {
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);

  useEffect(() => {
    thumbs.forEach((thumb, i) => {
      const canvas = canvasRefs.current[i];
      if (!canvas) return;
      canvas.width = thumb.width;
      canvas.height = thumb.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.putImageData(
        new ImageData(
          new Uint8ClampedArray(thumb.pixels),
          thumb.width,
          thumb.height
        ),
        0,
        0
      );
    });
  }, [thumbs]);

  if (thumbs.length === 0) return null;

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Depth (Z)
        </h2>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-slate-300">
            {depth} / {maxDepth}
          </span>
          <button
            type="button"
            onClick={onTogglePlay}
            className="rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            {playing ? "Pause" : "Play"}
          </button>
        </div>
      </div>
      <input
        aria-label="Depth slice"
        type="range"
        min={0}
        max={maxDepth}
        step={1}
        value={depth}
        onChange={(e) => onDepthChange(Number(e.target.value))}
        className="mb-3 w-full"
      />
      <div className="flex gap-1 overflow-x-auto pb-1">
        {(() => {
          const nearest = thumbs.reduce((best, t) =>
            Math.abs(t.z - depth) < Math.abs(best.z - depth) ? t : best
          );
          return thumbs.map((thumb, i) => {
            const active = thumb.z === nearest.z;
            return (
              <button
                key={thumb.z}
                type="button"
                title={`Depth ${thumb.z}`}
                onClick={() => onDepthChange(thumb.z)}
                className={`shrink-0 overflow-hidden rounded border ${
                  active ? "border-sky-400" : "border-slate-700"
                }`}
              >
                <canvas
                  ref={(el) => {
                    canvasRefs.current[i] = el;
                  }}
                  className="block h-14 w-auto"
                />
              </button>
            );
          });
        })()}
      </div>
    </section>
  );
}
