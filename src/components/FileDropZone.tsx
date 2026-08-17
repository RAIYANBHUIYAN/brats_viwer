"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type ChangeEvent,
} from "react";
import {
  collectVolumeFilesFromDataTransfer,
  filterVolumeFiles,
  loadVolumeFromFile,
  VolumeLoadError,
  type VolumeData,
} from "@/lib/volume-source";

interface FileDropZoneProps {
  onVolumesLoaded: (volumes: VolumeData[]) => void;
  onError: (message: string) => void;
  /** Render as a slim bar (used once volumes are already loaded). */
  compact?: boolean;
}

export default function FileDropZone({
  onVolumesLoaded,
  onError,
  compact = false,
}: FileDropZoneProps) {
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isReading, setIsReading] = useState(false);

  // Directory picker is a non-standard attribute; set it on the DOM node.
  useEffect(() => {
    const el = folderInputRef.current;
    if (!el) return;
    el.setAttribute("webkitdirectory", "");
    el.setAttribute("directory", "");
  }, []);

  const handleFiles = useCallback(
    async (files: File[]) => {
      const volumesOnly = filterVolumeFiles(files);
      if (volumesOnly.length === 0) {
        onError(
          "No .nii / .nii.gz / .nii.zip files found in that folder. Pick a BraTS case folder."
        );
        return;
      }

      setIsReading(true);
      const loaded: VolumeData[] = [];
      const failures: string[] = [];
      for (const file of volumesOnly) {
        try {
          loaded.push(await loadVolumeFromFile(file));
        } catch (err) {
          failures.push(
            err instanceof VolumeLoadError
              ? err.message
              : `Failed to read "${file.name}".`
          );
        }
      }
      if (loaded.length > 0) onVolumesLoaded(loaded);
      if (failures.length > 0) onError(failures.join(" "));
      setIsReading(false);
      if (folderInputRef.current) folderInputRef.current.value = "";
    },
    [onVolumesLoaded, onError]
  );

  const onDrop = useCallback(
    async (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(false);
      try {
        const files = await collectVolumeFilesFromDataTransfer(e.dataTransfer);
        await handleFiles(files);
      } catch {
        onError("Could not read the dropped folder.");
      }
    },
    [handleFiles, onError]
  );

  const onDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const onDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const onFolderChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      void handleFiles(Array.from(e.target.files ?? []));
    },
    [handleFiles]
  );

  const openFolderPicker = useCallback(() => folderInputRef.current?.click(), []);

  return (
    <div
      onDrop={onDrop}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      className={[
        "rounded-xl border-2 border-dashed transition-colors",
        isDragging
          ? "border-sky-400 bg-sky-400/10"
          : "border-slate-700 bg-slate-900/60",
        compact
          ? "flex flex-wrap items-center justify-between gap-4 px-4 py-3"
          : "flex flex-col items-center justify-center gap-4 px-6 py-16",
      ].join(" ")}
    >
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={onFolderChange}
      />

      {compact ? (
        <p className="text-sm text-slate-400">
          Drop another case folder here (or choose a folder) to load all{" "}
          <span className="font-mono text-slate-300">.nii</span> volumes
        </p>
      ) : (
        <>
          <div className="text-5xl" aria-hidden>
            🧠
          </div>
          <div className="text-center">
            <p className="text-lg font-medium text-slate-200">
              Upload a BraTS case folder
            </p>
            <p className="mt-1 text-sm text-slate-400">
              Drop the folder (or click below) — every{" "}
              <span className="font-mono text-slate-300">.nii</span> /{" "}
              <span className="font-mono text-slate-300">.nii.gz</span> /{" "}
              <span className="font-mono text-slate-300">.nii.zip</span> inside
              is loaded into one compiled view. Files stay in your browser.
            </p>
          </div>
        </>
      )}

      <button
        type="button"
        onClick={openFolderPicker}
        disabled={isReading}
        className="shrink-0 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isReading ? "Reading folder…" : "Choose folder"}
      </button>
    </div>
  );
}
