# BraTS NIfTI 360° Viewer

A frontend-only Next.js app for viewing `.nii` / `.nii.gz` brain MRI volumes (BraTS-style) in the browser: GPU ray-cast **3D volume render with full 360° orbit**, plus **2D multi-planar (axial / coronal / sagittal) slice views**. Files stay in the browser. No database or env vars.

Built with Next.js (App Router), React, TypeScript, Tailwind CSS, and [Niivue](https://github.com/niivue/niivue).

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000 (or the port Next prints). No environment variables. You need a browser with WebGL2.

## Deploy (GitHub Actions → Vercel)

Every push to `main` builds on GitHub and deploys to Vercel production. Pull requests get a preview URL. Workflow: `.github/workflows/vercel.yml`.

**One-time setup**

1. Create a Vercel project for this repo (vercel.com → Add New → import `brats_viwer`, or `npx vercel` once locally).
2. If Vercel Git auto-deploy is on, turn it **off** (Project → Settings → Git) so only GitHub Actions deploys — otherwise you get two deploys per push.
3. GitHub repo → **Settings → Secrets and variables → Actions** → add:

| Secret | Where to copy it |
| --- | --- |
| `VERCEL_TOKEN` | [vercel.com/account/tokens](https://vercel.com/account/tokens) |
| `VERCEL_ORG_ID` | `.vercel/project.json` → `orgId` after `npx vercel link`, or Vercel team/account Settings |
| `VERCEL_PROJECT_ID` | `.vercel/project.json` → `projectId`, or Project → Settings → General |

No app env vars. After secrets are set, `git push` to `main` ships the site.

## Features

- Drag-and-drop / **folder picker**: upload a whole BraTS case folder; every `.nii` / `.nii.gz` / `.nii.zip` inside is loaded (other files ignored)
- Compiled multi-volume view: switch the base image (FLAIR/T1/T1ce/T2), toggle the segmentation as a colored tumor overlay (necrotic core / edema / enhancing tumor legend)
- Accepts `.nii`, `.nii.gz`, and zipped volumes (`.nii.zip`, as distributed with BraTS 2020) — ZIPs are extracted in the browser (small built-in Zip64-aware reader; deflate via [fflate](https://github.com/101arrowz/fflate), already a Niivue dependency)
- 3D volume render: drag to orbit 360°, scroll to zoom, right-drag to pan
- 2D views: MPR (all three planes at once) or a single axial/coronal/sagittal plane with a slice-index slider (the slider stays in sync when you click or scroll in the canvas)
- Opacity slider and intensity-threshold slider
- Colormap selector (gray, viridis, plasma, inferno, hot)
- Reset-view button (camera, zoom, pan, and crosshair)
- Loading spinners and error states for bad/corrupt/unsupported files and renderer failures

## Architecture

Everything runs in the **browser**. Vercel (or `npm run dev`) only serves the Next.js app. MRI files never upload.

```
BraTS case folder  →  FileDropZone (choose/drop folder)
                   →  volume-source (keep .nii / .nii.gz / .nii.zip, Zip64 unzip)
                   →  VolumeData { name, buffer }
                   →  Niivue (WebGL2 GPU 3D + MPR slices + seg overlay)
```

No database, no API routes, no env vars.

## Project structure

```
src/
  app/
    layout.tsx
    page.tsx
    globals.css
  components/
    FileDropZone.tsx    # folder picker + drop
    NiivueViewer.tsx    # GPU volume + MPR + overlay
    ViewerControls.tsx
  lib/
    volume-source.ts    # File → ArrayBuffer seam
    viewer-config.ts    # colormaps, BraTS label colors
scripts/
  e2e-check.mjs         # local headless load check
.github/workflows/
  vercel.yml            # GitHub Actions → Vercel
```

## Where the backend seam is

The viewer never touches `File` objects or the filesystem. Everything downstream of loading consumes one type, defined in `src/lib/volume-source.ts`:

```ts
interface VolumeData {
  name: string;        // used by Niivue to detect .nii vs .nii.gz
  buffer: ArrayBuffer; // raw NIfTI bytes
}
```

Today the only producer is `loadVolumeFromFile(file: File): Promise<VolumeData>`, used by `FileDropZone`. To add a backend later, add another producer in the same file, e.g.:

```ts
async function loadVolumeFromUrl(url: string): Promise<VolumeData> {
  const res = await fetch(url);
  return { name: "volume.nii.gz", buffer: await res.arrayBuffer() };
}
```

…and hand its result to `<NiivueViewer volume={...} />`. Nothing in the viewer or controls needs to change.

## Coding time log

| Session (Aug 17, 2026) | Work | Time |
| --- | --- | --- |
| 12:16 – 12:25 AM | Initial app: scaffold, file loader, Niivue 3D/MPR viewer, controls, README | ~9 min |
| 12:27 – 12:31 AM | `.nii.zip` support for the `Data/` files | ~4 min |
| 12:31 – 12:45 AM | Diagnosed + fixed Zip64 "not readable" bug, headless browser test | ~14 min |
| 12:44 – 12:57 AM | Multi-file loading, compiled view with modality switcher + seg overlay/legend | ~13 min |
| 12:56 – 12:58 AM | Locked in always-on ponytail + coding-time log via Cursor rule | ~2 min |
| 12:57 – 12:58 AM | Pointed ponytail rule at moved `.cursor/rules/SKILL.md` | ~1 min |
| 1:01 – 1:05 AM | Init git, commit as raiyan, push to GitHub for Vercel | ~4 min |
| 1:02 – 1:03 AM | Rule: never credit AI tooling in commits or replies | ~1 min |
| 1:03 – 1:05 AM | Rewrote GitHub root commit to remove co-author trailer | ~2 min |
| 1:05 – 1:07 AM | Stop tracking .cursor / SKILL.md / task.md; purge from GitHub | ~2 min |
| 1:07 – 1:12 AM | Neon Postgres: client, schema, health + cases API | ~5 min |
| 1:12 – 1:15 AM | Folder upload: choose/drop case folder → all NIfTI volumes | ~3 min |
| 7:15 – 7:17 PM | Commit and push Neon + folder-upload work to GitHub | ~2 min |
| 7:17 – 7:19 PM | Removed Neon/database (unused by the viewer) | ~2 min |
| 7:19 – 7:22 PM | Drop Data / AGENTS.md / CLAUDE.md from GitHub; docs match frontend-only | ~3 min |
| 7:24 – 7:27 PM | GitHub Actions CI/CD deploy to Vercel | ~3 min |

Total: ~70 minutes.

## Test data

Use any BraTS-style folder of `.nii` / `.nii.gz` / `.nii.zip` files (flair, t1, t1ce, t2, seg). Sample volumes are not in this repo — keep them local and **Choose folder** in the app.
