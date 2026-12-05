import type { Metadata } from "next";
import { Archivo_Black, EB_Garamond, Open_Sans } from "next/font/google";
import "./globals.css";

const artSerif = EB_Garamond({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-art-serif",
  display: "swap",
});

const archivoBlack = Archivo_Black({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-archivo-black",
  display: "swap",
});

const openSans = Open_Sans({
  subsets: ["latin"],
  weight: ["400", "600", "700", "800"],
  variable: "--font-open-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SGC Web — Estúdio de Marketing e Agenda Médica",
  description:
    "Sistema SGC — Módulo Gerador de Agenda Médica Semanal (Feed e Stories) para as unidades ABBAC.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${artSerif.variable} ${archivoBlack.variable} ${openSans.variable}`}
    >
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
