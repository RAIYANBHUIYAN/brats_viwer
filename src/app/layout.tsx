import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "BraTS NIfTI 360\u00B0 Viewer",
  description:
    "Local, frontend-only viewer for .nii/.nii.gz brain MRI volumes: 3D volume render with 360\u00B0 orbit plus 2D MPR slice views.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
