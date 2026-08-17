/**
 * Volume source layer — the "get me a volume as an ArrayBuffer" seam.
 *
 * The viewer only consumes `VolumeData`. Today the single producer is
 * `loadVolumeFromFile` (local file, read fully in the browser). When a backend
 * is added later, implement e.g. `loadVolumeFromUrl(url): Promise<VolumeData>`
 * here and nothing in the viewer/UI needs to change.
 */

export interface VolumeData {
  /** Filename (Niivue uses the extension to detect .nii vs .nii.gz). */
  name: string;
  /** Raw NIfTI bytes. */
  buffer: ArrayBuffer;
}

export class VolumeLoadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VolumeLoadError";
  }
}

function isNiftiName(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith(".nii") || lower.endsWith(".nii.gz");
}

export function isSupportedVolumeFile(fileName: string): boolean {
  return isNiftiName(fileName) || fileName.toLowerCase().endsWith(".zip");
}

/** Keep only volume files (ignore README, DS_Store, etc.). */
export function filterVolumeFiles(files: Iterable<File>): File[] {
  return Array.from(files).filter((f) => isSupportedVolumeFile(f.name));
}

type FsEntry = FileSystemFileEntry | FileSystemDirectoryEntry;

async function readAllDirectoryEntries(
  dir: FileSystemDirectoryEntry
): Promise<FileSystemEntry[]> {
  const reader = dir.createReader();
  const out: FileSystemEntry[] = [];
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) break;
    out.push(...batch);
  }
  return out;
}

async function collectFilesFromEntry(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => {
      (entry as FileSystemFileEntry).file(resolve, reject);
    });
    return isSupportedVolumeFile(file.name) ? [file] : [];
  }
  if (entry.isDirectory) {
    const children = await readAllDirectoryEntries(entry as FileSystemDirectoryEntry);
    const nested = await Promise.all(children.map(collectFilesFromEntry));
    return nested.flat();
  }
  return [];
}

/**
 * Collect `.nii` / `.nii.gz` / `.zip` from a drop — works for a folder drop
 * (Chrome/Edge/Firefox) or a flat multi-file drop.
 */
export async function collectVolumeFilesFromDataTransfer(
  dataTransfer: DataTransfer
): Promise<File[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const entries = items
    .map((item) => item.webkitGetAsEntry?.())
    .filter((e): e is FsEntry => Boolean(e));

  if (entries.length > 0) {
    const nested = await Promise.all(entries.map(collectFilesFromEntry));
    const files = nested.flat();
    if (files.length > 0) return files;
  }

  return filterVolumeFiles(dataTransfer.files);
}

interface ZipEntry {
  name: string;
  compression: number;
  compressedSize: number;
  headerOffset: number;
}

/**
 * Minimal ZIP central-directory reader. Exists because BraTS `.nii.zip` files
 * are Zip64 archives whose 32-bit size fields are the 0xFFFFFFFF sentinel with
 * the real sizes in the 0x0001 extra field — fflate's unzipSync takes the
 * sentinel literally and tries to allocate a 4 GB buffer.
 */
function readZipEntries(data: Uint8Array, view: DataView): ZipEntry[] {
  const MAX32 = 0xffffffff;
  // End-of-central-directory record: scan backwards for its signature.
  let eocd = data.length - 22;
  while (eocd >= 0 && view.getUint32(eocd, true) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("no ZIP end-of-central-directory record found");

  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  if (p === MAX32) {
    // ponytail: full Zip64 EOCD (needed only for >4 GB archives) unsupported;
    // add the Zip64 EOCD-locator lookup if such files ever appear.
    throw new Error("Zip64 archives over 4 GB are not supported");
  }

  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (view.getUint32(p, true) !== 0x02014b50) {
      throw new Error("corrupt ZIP central directory");
    }
    const compression = view.getUint16(p + 10, true);
    let compressedSize = view.getUint32(p + 20, true);
    const uncompressedMaxed = view.getUint32(p + 24, true) === MAX32;
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    let headerOffset = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(data.subarray(p + 46, p + 46 + nameLen));

    // Zip64 extra field: 64-bit values, in order, for each maxed-out field.
    if (compressedSize === MAX32 || headerOffset === MAX32 || uncompressedMaxed) {
      let q = p + 46 + nameLen;
      const qEnd = q + extraLen;
      while (q + 4 <= qEnd) {
        const id = view.getUint16(q, true);
        const len = view.getUint16(q + 2, true);
        if (id === 0x0001) {
          let r = q + 4;
          if (uncompressedMaxed) r += 8;
          if (compressedSize === MAX32) {
            compressedSize = Number(view.getBigUint64(r, true));
            r += 8;
          }
          if (headerOffset === MAX32) headerOffset = Number(view.getBigUint64(r, true));
        }
        q += 4 + len;
      }
    }

    entries.push({ name, compression, compressedSize, headerOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/**
 * Extract the NIfTI entry from a ZIP archive (e.g. BraTS `*.nii.zip` files)
 * entirely in the browser. Returns the inner filename + bytes so Niivue can
 * detect the format from the real extension.
 */
async function extractNiftiFromZip(
  zipName: string,
  zipBuffer: ArrayBuffer
): Promise<VolumeData> {
  const data = new Uint8Array(zipBuffer);
  const view = new DataView(zipBuffer);

  try {
    const entry = readZipEntries(data, view).find((e) => {
      const base = e.name.split("/").pop() ?? "";
      return !base.startsWith(".") && !e.name.startsWith("__MACOSX") && isNiftiName(base);
    });
    if (!entry) {
      throw new VolumeLoadError(`No .nii or .nii.gz file found inside "${zipName}".`);
    }

    // The entry's data sits right after its local header (variable-length tail).
    const lo = entry.headerOffset;
    if (view.getUint32(lo, true) !== 0x04034b50) throw new Error("corrupt ZIP local header");
    const dataStart =
      lo + 30 + view.getUint16(lo + 26, true) + view.getUint16(lo + 28, true);
    const raw = data.subarray(dataStart, dataStart + entry.compressedSize);

    let bytes: Uint8Array;
    if (entry.compression === 0) {
      bytes = raw.slice();
    } else if (entry.compression === 8) {
      const { inflateSync } = await import("fflate");
      bytes = inflateSync(raw);
    } else {
      throw new Error(`unsupported ZIP compression method ${entry.compression}`);
    }

    const standalone =
      bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
        ? (bytes.buffer as ArrayBuffer)
        : bytes.slice().buffer;
    return { name: entry.name.split("/").pop() ?? entry.name, buffer: standalone };
  } catch (err) {
    if (err instanceof VolumeLoadError) throw err;
    console.error(`Failed to unzip "${zipName}":`, err);
    const detail = err instanceof Error ? err.message : String(err);
    throw new VolumeLoadError(`"${zipName}" is not a readable ZIP archive (${detail}).`);
  }
}

export async function loadVolumeFromFile(file: File): Promise<VolumeData> {
  if (!isSupportedVolumeFile(file.name)) {
    throw new VolumeLoadError(
      `Unsupported file type: "${file.name}". Please choose a .nii, .nii.gz, or .nii.zip file.`
    );
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    throw new VolumeLoadError(`Could not read "${file.name}" from disk.`);
  }

  if (buffer.byteLength === 0) {
    throw new VolumeLoadError(`"${file.name}" is empty.`);
  }

  if (file.name.toLowerCase().endsWith(".zip")) {
    return extractNiftiFromZip(file.name, buffer);
  }

  return { name: file.name, buffer };
}

// Future backend seam (example):
// export async function loadVolumeFromUrl(url: string): Promise<VolumeData> {
//   const res = await fetch(url);
//   if (!res.ok) throw new VolumeLoadError(`Fetch failed: ${res.status}`);
//   return { name: url.split("/").pop() ?? "volume.nii.gz", buffer: await res.arrayBuffer() };
// }
