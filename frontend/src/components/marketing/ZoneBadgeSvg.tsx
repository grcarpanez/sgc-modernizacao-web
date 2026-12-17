"use client";

import React from "react";
import type { ZoneBadgeIcon, ZonePhotoStyle, ZoneTextStyle } from "@/lib/studioTypes";

export function ZoneBadgeIconSvg({
  icon,
  size = 44,
  bgColor = "#3B438D",
}: {
  icon: ZoneBadgeIcon;
  size?: number;
  bgColor?: string;
}) {
  if (icon === "doctor") {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={{ flexShrink: 0 }}>
        <circle cx="32" cy="18" r="9.5" fill="#FFFFFF" />
        <path d="M13 54 C13 40 21 33 32 33 C43 33 51 40 51 54 Z" fill="#FFFFFF" />
        <path
          d="M24 35 V43 C24 47.5 27.5 50.5 32 50.5 C36.5 50.5 40 47.5 40 43 V35"
          stroke={bgColor}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <circle cx="40" cy="44" r="3" fill={bgColor} />
      </svg>
    );
  }
  if (icon === "phone") {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={{ flexShrink: 0 }}>
        <circle cx="32" cy="32" r="21" fill="#FFFFFF" />
        <path
          d="M41.5 37.8c-1.3-.7-2.8-1.4-3.9-1.6-.7-.1-1.3.2-1.9.7l-1.7 1.7c-3.3-1.6-6-4.3-7.6-7.6l1.7-1.7c.5-.5.8-1.2.7-1.9-.2-1.1-.9-2.6-1.6-3.9-.6-1.1-1.5-1.6-2.7-1.6h-2.5c-1.4 0-2.5 1.2-2.4 2.6.8 9 8 16.2 17 17 1.4.1 2.6-1 2.6-2.4v-2.5c0-1.2-.5-2.1-1.6-2.7z"
          fill={bgColor}
        />
      </svg>
    );
  }
  if (icon === "whatsapp") {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={{ flexShrink: 0 }}>
        <path
          d="M32 10C20 10 10.5 19.4 10.5 31.2c0 3.8 1 7.6 3 10.8L10.5 53l11.2-2.9c3.1 1.7 6.7 2.6 10.3 2.6 11.9 0 21.5-9.5 21.5-21.5S43.9 10 32 10z"
          fill="#FFFFFF"
        />
        <path
          d="M40.8 36.2c-.5-.2-2.8-1.4-3.2-1.6-.4-.1-.8-.2-1.1.2-.3.4-1.2 1.6-1.5 1.9-.3.3-.6.3-1 .1-.5-.2-2-.8-3.8-2.3-1.4-1.2-2.3-2.8-2.6-3.2-.3-.4 0-.7.2-.9.2-.2.5-.5.7-.8.2-.2.3-.4.4-.8.1-.3.1-.6 0-.8-.1-.2-1.1-2.6-1.5-3.5-.4-.9-.8-.8-1.1-.8h-.9c-.3 0-.9.1-1.3.7-.5.5-1.7 1.7-1.7 4s1.7 4.6 2 5c.2.3 3.4 5.3 8.3 7.4 1.2.5 2.1.8 2.8 1 1.2.3 2.2.3 3.1.2 1-.1 2.8-1.1 3.2-2.2.4-1.1.4-2 .3-2.2-.1-.2-.4-.3-.9-.6z"
          fill={bgColor}
        />
      </svg>
    );
  }
  if (icon === "pin") {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={{ flexShrink: 0 }}>
        <path
          d="M32 10 C22.5 10 15.5 17 15.5 26 C15.5 37.5 32 51 32 51 C32 51 48.5 37.5 48.5 26 C48.5 17 41.5 10 32 10 Z"
          stroke="#FFFFFF"
          strokeWidth="4.2"
          strokeLinejoin="round"
        />
        <circle cx="32" cy="26" r="6" stroke="#FFFFFF" strokeWidth="3.8" />
        <ellipse cx="32" cy="53" rx="15" ry="3.5" stroke="#FFFFFF" strokeWidth="3" />
      </svg>
    );
  }
  if (icon === "calendar") {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={{ flexShrink: 0 }}>
        <rect x="12" y="16" width="40" height="36" rx="6" stroke="#FFFFFF" strokeWidth="4" />
        <line x1="12" y1="27" x2="52" y2="27" stroke="#FFFFFF" strokeWidth="4" />
        <line x1="22" y1="10" x2="22" y2="20" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
        <line x1="42" y1="10" x2="42" y2="20" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
      </svg>
    );
  }
  return null;
}

/**
 * Calcula ajuste suave do tamanho da fonte quando autoFit está ligado, evitando que
 * especialidades muito longas (ex.: "Otorrinolaringologista") ou endereços compridos estourem a caixa.
 */
export function computeAutoFitFontSize(
  text: string,
  baseFontSize: number,
  boxWidth: number,
  boxHeight: number,
  hasBadge: boolean
): number {
  const cleaned = text.trim();
  if (!cleaned) return baseFontSize;
  const usableW = Math.max(80, boxWidth - (hasBadge ? Math.min(boxHeight * 1.02, 100) + 32 : 36));
  const usableH = Math.max(24, boxHeight - 14);

  let size = baseFontSize;
  const minSize = Math.max(14, Math.round(baseFontSize * 0.48));
  while (size > minSize) {
    const avgCharW = size * 0.57;
    const charsPerLine = Math.max(6, Math.floor(usableW / avgCharW));
    // Quebra por palavras para ver se a maior palavra ou o total de linhas cabe
    const words = cleaned.split(/\s+/);
    const longestWord = words.reduce((m, w) => Math.max(m, w.length), 0);
    const fitsLongestWord = longestWord * avgCharW <= usableW * 1.03;

    let lines = 1;
    let cur = 0;
    for (const w of words) {
      const next = cur === 0 ? w.length : cur + 1 + w.length;
      if (next > charsPerLine) {
        lines++;
        cur = w.length;
      } else {
        cur = next;
      }
    }
    const estHeight = lines * (size * 1.18);
    if (fitsLongestWord && estHeight <= usableH) {
      break;
    }
    size -= 2;
  }
  return size;
}

export function SmartTextZoneBox({
  text,
  ts,
  width,
  height,
  pdfLink,
}: {
  text: string;
  ts: ZoneTextStyle;
  width: number;
  height: number;
  pdfLink?: string | null;
}) {
  const fontClass =
    ts.fontFamily === "serif"
      ? "font-art-serif"
      : ts.fontFamily === "pill"
      ? "font-art-pill"
      : "font-art-body";

  const hasBadge = Boolean(ts.badgeIcon && ts.badgeIcon !== "none");
  const effectiveFontSize = ts.autoFit
    ? computeAutoFitFontSize(text, ts.fontSize, width, height, hasBadge)
    : ts.fontSize;
  const radius = ts.borderRadius ?? (hasBadge ? 14 : 0);

  if (hasBadge && ts.badgeIcon) {
    const badgeWidth = Math.max(58, Math.min(Math.round(height * 0.96), 96));
    const badgeBg = ts.badgeBgColor || "#3B438D";
    const mainBg = ts.backgroundColor || "#639F57";
    const iconSize = Math.round(badgeWidth * 0.64);
    return (
      <div
        data-pdf-link={pdfLink || undefined}
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "stretch",
          borderRadius: `${radius}px`,
          overflow: "hidden",
          backgroundColor: mainBg,
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            width: `${badgeWidth}px`,
            flexShrink: 0,
            backgroundColor: badgeBg,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ZoneBadgeIconSvg icon={ts.badgeIcon} size={iconSize} bgColor={badgeBg} />
        </div>
        <div
          className={fontClass}
          style={{
            flex: 1,
            minWidth: 0,
            display: "flex",
            alignItems: "center",
            justifyContent:
              ts.align === "right" ? "flex-end" : ts.align === "center" ? "center" : "flex-start",
            textAlign: ts.align,
            padding: "6px 18px",
            color: ts.color || "#FFFFFF",
            fontSize: `${effectiveFontSize}px`,
            fontWeight: ts.fontWeight === "bold" ? 700 : 400,
            fontStyle: ts.italic ? "italic" : "normal",
            lineHeight: 1.16,
            wordBreak: "break-word",
          }}
        >
          <span style={{ width: "100%" }}>{text}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      data-pdf-link={pdfLink || undefined}
      className={fontClass}
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent:
          ts.align === "left" ? "flex-start" : ts.align === "right" ? "flex-end" : "center",
        textAlign: ts.align,
        color: ts.color,
        backgroundColor: ts.backgroundColor || "transparent",
        borderRadius: radius ? `${radius}px` : undefined,
        padding: ts.backgroundColor ? "10px 24px" : "0 8px",
        fontSize: `${effectiveFontSize}px`,
        fontWeight: ts.fontWeight === "bold" ? 700 : 400,
        fontStyle: ts.italic ? "italic" : "normal",
        lineHeight: 1.16,
        overflow: "hidden",
        wordBreak: "break-word",
        boxSizing: "border-box",
      }}
    >
      <span style={{ width: "100%" }}>{text}</span>
    </div>
  );
}

export function SmartPhotoFrameBox({
  photoUrl,
  alt,
  photoStyle,
  interactive,
  onClickPhoto,
}: {
  photoUrl: string | null | undefined;
  alt: string;
  photoStyle?: ZonePhotoStyle;
  interactive?: boolean;
  onClickPhoto?: () => void;
}) {
  const shape = photoStyle?.shape ?? "rounded";
  const borderRadius = shape === "circle" ? "9999px" : `${photoStyle?.borderRadius ?? 34}px`;
  const borderColor = photoStyle?.borderColor || "#639F57";
  const borderWidth = photoStyle?.borderWidth ?? 8;
  const bgColor = photoStyle?.backgroundColor || "#E2E8F0";
  const fitMode = photoStyle?.fitMode || "cover";

  return (
    <div
      onClick={interactive ? onClickPhoto : undefined}
      role={interactive ? "button" : undefined}
      title={interactive ? "Clique para escolher ou trocar a foto só nesta arte" : undefined}
      className={interactive ? "group cursor-pointer" : undefined}
      style={{
        width: "100%",
        height: "100%",
        borderRadius,
        border: borderWidth > 0 ? `${borderWidth}px solid ${borderColor}` : undefined,
        backgroundColor: bgColor,
        overflow: "hidden",
        position: "relative",
        boxSizing: "border-box",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photoUrl}
          alt={alt}
          crossOrigin="anonymous"
          draggable={false}
          style={{
            width: "100%",
            height: "100%",
            objectFit: fitMode,
            objectPosition: "center top",
            display: "block",
          }}
        />
      ) : (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "14px",
            color: "#64748B",
            textAlign: "center",
            padding: "24px",
          }}
        >
          <svg width="110" height="110" viewBox="0 0 64 64" fill="none">
            <circle cx="32" cy="22" r="11" fill="#94A3B8" />
            <path d="M12 56 C12 42 20 35 32 35 C44 35 52 42 52 56 Z" fill="#94A3B8" />
          </svg>
          <span
            className="font-art-body font-bold"
            style={{ fontSize: "24px", lineHeight: 1.25 }}
          >
            {interactive ? "Clique para escolher a foto" : "Foto do Profissional"}
          </span>
        </div>
      )}

      {interactive && (
        <div
          className="opacity-0 group-hover:opacity-100 transition-opacity"
          style={{
            position: "absolute",
            inset: 0,
            background: "rgba(30, 37, 84, 0.58)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "10px",
            color: "#FFFFFF",
            textAlign: "center",
            padding: "20px",
          }}
        >
          <span
            className="font-art-body font-bold"
            style={{
              fontSize: "26px",
              background: "rgba(255,255,255,0.18)",
              border: "2px solid rgba(255,255,255,0.7)",
              borderRadius: "9999px",
              padding: "10px 26px",
            }}
          >
            {photoUrl ? "Clique para trocar a foto" : "Clique para enviar foto"}
          </span>
          <span className="font-art-body" style={{ fontSize: "20px", opacity: 0.9 }}>
            Altera somente nesta postagem
          </span>
        </div>
      )}
    </div>
  );
}
