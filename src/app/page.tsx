"use client";

import { useCallback, useState } from "react";
import FileDropZone from "@/components/FileDropZone";
import NiivueViewer from "@/components/NiivueViewer";
import { isSegName, modalityLabel } from "@/lib/viewer-config";
import type { VolumeData } from "@/lib/volume-source";

export default function Home() {
  const [volumes, setVolumes] = useState<VolumeData[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const handleVolumesLoaded = useCallback((loaded: VolumeData[]) => {
    setLoadError(null);
    // Same filename replaces the old copy; new files are appended.
    setVolumes((prev) => [
      ...prev.filter((p) => !loaded.some((l) => l.name === p.name)),
      ...loaded,
    ]);
  }, []);

  const handleError = useCallback((message: string) => {
    setLoadError(message);
  }, []);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-xl font-bold tracking-tight">
          BraTS NIfTI 360{"\u00B0"} Viewer
        </h1>
        {volumes.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {volumes.map((v) => (
              <span
                key={v.name}
                title={v.name}
                className={`rounded-full px-2.5 py-0.5 font-mono text-xs ${
                  isSegName(v.name)
                    ? "bg-rose-500/15 text-rose-300"
                    : "bg-sky-500/15 text-sky-300"
                }`}
              >
                {modalityLabel(v.name)}
              </span>
            ))}
          </div>
        )}
      </header>

      <FileDropZone
        onVolumesLoaded={handleVolumesLoaded}
        onError={handleError}
        compact={volumes.length > 0}
      />

      {loadError && (
        <div
          role="alert"
          className="rounded-lg border border-red-800 bg-red-950/60 px-4 py-3 text-sm text-red-300"
        >
          {loadError}
        </div>
      )}

      {volumes.length > 0 ? (
        <NiivueViewer volumes={volumes} />
      ) : (
        <p className="py-8 text-center text-sm text-slate-500">
          Load a BraTS case folder (all modalities + seg) for a compiled view: pick
          the base image, with tumor regions overlaid in color — everything stays
          on your machine.
        </p>
      )}
    </main>
  );
}
