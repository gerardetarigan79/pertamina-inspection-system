import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Workspace Inspeksi & Integritas Aset",
  description: "Workspace inspeksi, korosi, dan data produksi untuk perusahaan migas BUMN di Kalimantan Timur.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
