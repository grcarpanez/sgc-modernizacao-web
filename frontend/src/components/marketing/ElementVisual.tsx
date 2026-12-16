"use client";

import React, { useMemo } from "react";
import { parseElementTextSlots, type MarketingElement } from "@/lib/studioTypes";

interface ElementVisualProps {
  element: MarketingElement;
  width: number;
  height: number;
  colorOverride?: string | null;
  monochromeTint?: boolean;
  textValues?: Record<string, string>;
  showSlotOutlines?: boolean;
}

/**
 * Renderiza qualquer item da Biblioteca de Elementos (decorativo SVG recolorível,
 * PNG enviado pelo usuário com opção de pintura monocromática, ou Card Inteligente
 * com múltiplas áreas de texto internas!).
 */
export function ElementVisual({
  element,
  width,
  height,
  colorOverride,
  monochromeTint = false,
  textValues,
  showSlotOutlines = false,
}: ElementVisualProps) {
  const effectiveColor = colorOverride || element.defaultColor || "#3B438D";
  const textSlots = useMemo(() => parseElementTextSlots(element.textSlotsJson), [element.textSlotsJson]);
  const fontScale = element.defaultWidth > 0 ? width / element.defaultWidth : 1;

  return (
    <div
      style={{
        width: `${width}px`,
        height: `${height}px`,
        position: "relative",
        color: effectiveColor,
        userSelect: "none",
      }}
    >
      {/* Camada visual base: SVG recolorível ou Imagem PNG enviada */}
      {element.sourceType === "SVG_RECOLORABLE" && element.svgContent ? (
        <div
          style={{
            width: "100%",
            height: "100%",
            color: effectiveColor,
          }}
          className="[&>svg]:w-full [&>svg]:h-full [&>svg]:block"
          dangerouslySetInnerHTML={{ __html: element.svgContent }}
        />
      ) : element.imageUrl ? (
        monochromeTint && colorOverride ? (
          <div
            style={{
              width: "100%",
              height: "100%",
              backgroundColor: effectiveColor,
              WebkitMaskImage: `url(${element.imageUrl})`,
              maskImage: `url(${element.imageUrl})`,
              WebkitMaskSize: "contain",
              maskSize: "contain",
              WebkitMaskRepeat: "no-repeat",
              maskRepeat: "no-repeat",
              WebkitMaskPosition: "center",
              maskPosition: "center",
            }}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={element.imageUrl}
            alt={element.name}
            crossOrigin="anonymous"
            draggable={false}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "contain",
              display: "block",
            }}
          />
        )
      ) : null}

      {/* Camada de caixas de texto internas (quando elemento é CARD_COM_TEXTO) */}
      {element.elementKind === "CARD_COM_TEXTO" &&
        textSlots.map((slot) => {
          const text =
            textValues && textValues[slot.id] !== undefined
              ? textValues[slot.id]
              : slot.defaultText;
          const computedFontSize = Math.max(8, Math.round(slot.fontSize * fontScale));
          return (
            <div
              key={slot.id}
              className="font-art-body"
              style={{
                position: "absolute",
                left: `${slot.xPct}%`,
                top: `${slot.yPct}%`,
                width: `${slot.wPct}%`,
                height: `${slot.hPct}%`,
                display: "flex",
                alignItems: "center",
                justifyContent:
                  slot.align === "left"
                    ? "flex-start"
                    : slot.align === "right"
                    ? "flex-end"
                    : "center",
                textAlign: slot.align,
                color: slot.color,
                backgroundColor: slot.backgroundColor || "transparent",
                borderRadius: slot.borderRadius
                  ? `${Math.round(slot.borderRadius * fontScale)}px`
                  : undefined,
                padding: slot.backgroundColor ? `${Math.round(8 * fontScale)}px ${Math.round(16 * fontScale)}px` : "0 4px",
                fontSize: `${computedFontSize}px`,
                fontWeight: slot.fontWeight === "bold" ? 700 : 400,
                fontStyle: slot.italic ? "italic" : "normal",
                lineHeight: 1.2,
                overflow: "hidden",
                wordBreak: "break-word",
                border: showSlotOutlines ? "1.5px dashed rgba(217, 70, 239, 0.7)" : undefined,
                boxSizing: "border-box",
              }}
            >
              <span style={{ width: "100%" }}>{text}</span>
            </div>
          );
        })}
    </div>
  );
}
