"use client";

import React, { useMemo } from "react";
import type {
  ArtChannel,
  FeedAspect,
  MarketingProfessional,
  MarketingTemplate,
  MarketingUnit,
} from "@/lib/types";
import {
  formatEventDatePt,
  getOrderedStudioLayers,
  parseStudioLayout,
  type MarketingElement,
  type StudioZone,
} from "@/lib/studioTypes";
import {
  formatAddressToMapsLink,
  formatPhoneToTelLink,
  formatPhoneToWaLink,
} from "@/lib/layoutEngine";
import { ElementVisual } from "./ElementVisual";
import { SmartPhotoFrameBox, SmartTextZoneBox } from "./ZoneBadgeSvg";

export interface UniversalPostCardData {
  id: string;
  professionalId: string | null;
  professionalName: string;
  specialty: string;
  crm: string;
  /** Foto efetiva exibida (pode vir do cadastro do profissional ou de um upload pontual só para esta arte!) */
  photoOverrideUrl: string | null;
  /** Data específica do card (se vazia, herda a data principal da postagem!) */
  dateOverride: string;
  /** Textos livres editados (chaves "text:<labelNorm>" ou "slot:<slotId>") */
  textOverrides: Record<string, string>;
}

interface UniversalPostCanvasProps {
  unit: MarketingUnit;
  template: MarketingTemplate;
  elements: MarketingElement[];
  professionals: MarketingProfessional[];
  channel: ArtChannel;
  feedAspect: FeedAspect;
  eventDate: string;
  card: UniversalPostCardData;
  showStorySafeGuides?: boolean;
  /** Na prévia ao vivo, clicar sobre a moldura de foto abre o seletor de foto só para esta arte */
  interactivePhotoClick?: boolean;
  onClickPhotoFrame?: () => void;
  canvasRef?: React.Ref<HTMLDivElement>;
}

/**
 * Renderizador Universal de Artes (Agenda Unitária / Especialista, Avisos, Campanhas, Carrosséis
 * e qualquer novo Tipo de Post criado pelo usuário no Estúdio!).
 */
export function UniversalPostCanvas({
  unit,
  template,
  elements,
  professionals,
  channel,
  feedAspect,
  eventDate,
  card,
  showStorySafeGuides = false,
  interactivePhotoClick = false,
  onClickPhotoFrame,
  canvasRef,
}: UniversalPostCanvasProps) {
  const width = 1080;
  const height = channel === "STORY" ? 1920 : feedAspect === "PORTRAIT_3_4" ? 1440 : 1350;

  const primary = template.primaryColor || "#3B438D";
  const whatsappColor = template.whatsappColor || "#65CF72";
  const textColor = template.textColor || "#000000";
  const bgColor = template.backgroundColor || "#FFFFFF";
  const bgImage =
    channel === "STORY" ? template.backgroundImageStoryUrl : template.backgroundImageFeedUrl;

  const studioLayout = useMemo(
    () =>
      parseStudioLayout(
        channel === "STORY" ? template.storyLayoutJson : template.feedLayoutJson
      ),
    [channel, template.storyLayoutJson, template.feedLayoutJson]
  );

  const elementMap = useMemo(() => new Map(elements.map((e) => [e.id, e])), [elements]);
  const orderedLayers = useMemo(() => getOrderedStudioLayers(studioLayout), [studioLayout]);
  const zoneMap = useMemo(
    () => new Map(studioLayout.zones.map((z) => [z.id, z])),
    [studioLayout.zones]
  );
  const placedElementMap = useMemo(
    () => new Map(studioLayout.placedElements.map((e) => [e.id, e])),
    [studioLayout.placedElements]
  );

  const linkedProf = useMemo(
    () => (card.professionalId ? professionals.find((p) => p.id === card.professionalId) ?? null : null),
    [professionals, card.professionalId]
  );

  const effectivePhotoUrl = card.photoOverrideUrl || linkedProf?.photoUrl || null;
  const effectiveDate = card.dateOverride?.trim() || eventDate;
  const primaryContact =
    unit.contacts.find((c) => c.isWhatsapp) ?? unit.contacts[0] ?? null;
  const mapsUrl = formatAddressToMapsLink(unit.displayAddress, unit.googleMapsUrl);

  const resolveTextBinding = (zone: StudioZone): { text: string; pdfLink: string | null } => {
    const ts = zone.textStyle;
    if (!ts) return { text: "", pdfLink: null };
    const binding = ts.binding ?? "CUSTOM";

    switch (binding) {
      case "FIXED":
        return { text: ts.defaultText, pdfLink: null };
      case "PROFESSIONAL_NAME":
        return {
          text: card.professionalName.trim() || linkedProf?.displayName?.trim() || ts.defaultText,
          pdfLink: null,
        };
      case "PROFESSIONAL_SPECIALTY":
        return {
          text: card.specialty.trim() || linkedProf?.defaultSpecialty?.trim() || ts.defaultText,
          pdfLink: null,
        };
      case "PROFESSIONAL_CRM":
        return {
          text: card.crm.trim() || linkedProf?.crm?.trim() || ts.defaultText,
          pdfLink: null,
        };
      case "EVENT_DATE": {
        const formatted = formatEventDatePt(effectiveDate, ts.dateFormat ?? "LONG_PT");
        return { text: formatted || ts.defaultText, pdfLink: null };
      }
      case "UNIT_PHONE": {
        const num = primaryContact?.number || ts.defaultText;
        const link = primaryContact
          ? primaryContact.isWhatsapp
            ? formatPhoneToWaLink(primaryContact.number)
            : formatPhoneToTelLink(primaryContact.number)
          : null;
        return { text: num, pdfLink: link };
      }
      case "UNIT_ALL_PHONES": {
        const all = unit.contacts.map((c) => c.number).join("  •  ");
        const link = primaryContact
          ? primaryContact.isWhatsapp
            ? formatPhoneToWaLink(primaryContact.number)
            : formatPhoneToTelLink(primaryContact.number)
          : null;
        return { text: all || ts.defaultText, pdfLink: link };
      }
      case "UNIT_ADDRESS":
        return {
          text: unit.displayAddress || ts.defaultText,
          pdfLink: unit.displayAddress ? mapsUrl : null,
        };
      case "UNIT_NAME":
        return { text: unit.name || unit.shortName || ts.defaultText, pdfLink: null };
      case "CUSTOM":
      default: {
        const label = (ts.fieldLabel || zone.label || "Texto").trim().toLowerCase();
        const key = `text:${label}`;
        const val = card.textOverrides[key];
        return { text: val !== undefined ? val : ts.defaultText, pdfLink: null };
      }
    }
  };

  const renderContactsZone = (zone: StudioZone, zIndex: number) => {
    const includePhones = zone.contactFields?.includePhones ?? true;
    const includeAddress = zone.contactFields?.includeAddress ?? true;
    const boxScale = Math.min(1, zone.height / 145, zone.width / 920);
    const cFontSize = Math.max(18, Math.round((unit.contacts.length >= 3 ? 28 : 31) * boxScale));
    const aFontSize = Math.max(
      18,
      Math.round((unit.displayAddress.length > 48 ? 27 : 31) * boxScale)
    );
    const iconSize = Math.max(28, Math.round(44 * boxScale));

    return (
      <div
        key={zone.id}
        data-role="zone-contatos"
        style={{
          position: "absolute",
          left: `${zone.x}px`,
          top: `${zone.y}px`,
          width: `${zone.width}px`,
          height: `${zone.height}px`,
          transform: zone.rotation ? `rotate(${zone.rotation}deg)` : undefined,
          zIndex,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: `${Math.round(14 * boxScale)}px`,
          padding: "4px 10px",
          boxSizing: "border-box",
        }}
      >
        {includePhones && unit.contacts.length > 0 && (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              columnGap: `${Math.round(24 * boxScale)}px`,
              rowGap: `${Math.round(10 * boxScale)}px`,
            }}
          >
            {unit.contacts.map((contact, idx) => (
              <div
                key={`${contact.number}-${idx}`}
                data-pdf-link={
                  contact.isWhatsapp
                    ? formatPhoneToWaLink(contact.number)
                    : formatPhoneToTelLink(contact.number)
                }
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: `${Math.round(10 * boxScale)}px`,
                }}
              >
                {contact.isWhatsapp ? (
                  <WhatsappMiniIcon color={whatsappColor} size={iconSize} />
                ) : (
                  <PhoneMiniIcon color={primary} size={iconSize} />
                )}
                <span
                  className="font-art-body font-bold"
                  style={{
                    color: textColor,
                    fontSize: `${cFontSize}px`,
                    lineHeight: 1.1,
                    whiteSpace: "nowrap",
                  }}
                >
                  {contact.number}
                </span>
              </div>
            ))}
          </div>
        )}
        {includeAddress && unit.displayAddress && (
          <div style={{ display: "flex", alignItems: "center" }}>
            <div
              data-pdf-link={mapsUrl}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: `${Math.round(10 * boxScale)}px`,
              }}
            >
              <PinMiniIcon size={iconSize} />
              <span
                className="font-art-body font-bold"
                style={{
                  color: textColor,
                  fontSize: `${aFontSize}px`,
                  lineHeight: 1.15,
                }}
              >
                {unit.displayAddress}
              </span>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      ref={canvasRef}
      style={{
        width: `${width}px`,
        height: `${height}px`,
        backgroundColor: bgColor,
        position: "relative",
        overflow: "hidden",
        boxSizing: "border-box",
      }}
    >
      {bgImage && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={bgImage}
          alt={template.name}
          crossOrigin="anonymous"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "center",
            pointerEvents: "none",
            zIndex: 0,
          }}
        />
      )}

      {/* Camadas unificadas da Base (Peças + Áreas na ordem exata definida no Estúdio!) */}
      {orderedLayers.map((layer, idx) => {
        const z = 5 + idx;

        if (layer.kind === "element") {
          const pel = placedElementMap.get(layer.id);
          if (!pel) return null;
          const def = elementMap.get(pel.elementId);
          if (!def) return null;
          const mergedTextValues: Record<string, string> = { ...(pel.textValues || {}) };
          for (const [k, v] of Object.entries(card.textOverrides)) {
            if (k.startsWith("slot:")) {
              mergedTextValues[k.slice(5)] = v;
            }
          }
          return (
            <div
              key={`el-${pel.id}`}
              style={{
                position: "absolute",
                left: `${pel.x}px`,
                top: `${pel.y}px`,
                width: `${pel.width}px`,
                height: `${pel.height}px`,
                transform: pel.rotation ? `rotate(${pel.rotation}deg)` : undefined,
                zIndex: z,
                pointerEvents: "none",
              }}
            >
              <ElementVisual
                element={def}
                width={pel.width}
                height={pel.height}
                colorOverride={pel.colorOverride}
                monochromeTint={pel.monochromeTint}
                textValues={mergedTextValues}
                showSlotOutlines={false}
              />
            </div>
          );
        }

        const zone = zoneMap.get(layer.id);
        if (!zone) return null;

        if (zone.type === "FOTO_PROFISSIONAL") {
          return (
            <div
              key={`zone-${zone.id}`}
              style={{
                position: "absolute",
                left: `${zone.x}px`,
                top: `${zone.y}px`,
                width: `${zone.width}px`,
                height: `${zone.height}px`,
                transform: zone.rotation ? `rotate(${zone.rotation}deg)` : undefined,
                zIndex: z,
                boxSizing: "border-box",
              }}
            >
              <SmartPhotoFrameBox
                photoUrl={effectivePhotoUrl}
                alt={card.professionalName || "Foto do profissional"}
                photoStyle={zone.photoStyle}
                interactive={interactivePhotoClick}
                onClickPhoto={onClickPhotoFrame}
              />
            </div>
          );
        }

        if (zone.type === "CAMPO_TEXTO" && zone.textStyle) {
          const { text, pdfLink } = resolveTextBinding(zone);
          return (
            <div
              key={`zone-${zone.id}`}
              style={{
                position: "absolute",
                left: `${zone.x}px`,
                top: `${zone.y}px`,
                width: `${zone.width}px`,
                height: `${zone.height}px`,
                transform: zone.rotation ? `rotate(${zone.rotation}deg)` : undefined,
                zIndex: z,
                boxSizing: "border-box",
              }}
            >
              <SmartTextZoneBox
                text={text}
                ts={zone.textStyle}
                width={zone.width}
                height={zone.height}
                pdfLink={pdfLink}
              />
            </div>
          );
        }

        if (zone.type === "CONTATOS_UNIDADE") {
          return renderContactsZone(zone, z);
        }

        return null;
      })}

      {channel === "STORY" && showStorySafeGuides && (
        <>
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: "150px",
              background: "rgba(59, 67, 141, 0.09)",
              borderBottom: "2px dashed rgba(59, 67, 141, 0.55)",
              zIndex: 1000,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "20px",
              fontWeight: 700,
              color: "#3B438D",
              pointerEvents: "none",
            }}
          >
            REFERÊNCIA SUPERIOR DO STORY (PERFIL DO INSTAGRAM)
          </div>
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              height: "140px",
              background: "rgba(59, 67, 141, 0.09)",
              borderTop: "2px dashed rgba(59, 67, 141, 0.55)",
              zIndex: 1000,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "20px",
              fontWeight: 700,
              color: "#3B438D",
              pointerEvents: "none",
            }}
          >
            REFERÊNCIA INFERIOR DO STORY (CAMPO ENVIAR MENSAGEM)
          </div>
        </>
      )}
    </div>
  );
}

function PhoneMiniIcon({ color, size }: { color: string; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" style={{ flexShrink: 0 }}>
      <circle cx="24" cy="24" r="22" fill={color} />
      <path
        d="M32.4 28.8c-1.1-.6-2.4-1.2-3.3-1.4-.6-.1-1.1.1-1.6.6l-1.5 1.5c-2.8-1.4-5.1-3.7-6.5-6.5l1.5-1.5c.5-.5.7-1 .6-1.6-.2-.9-.8-2.2-1.4-3.3-.5-.9-1.3-1.3-2.3-1.3h-2.1c-1.2 0-2.1 1-2 2.2.7 7.6 6.8 13.7 14.4 14.4 1.2.1 2.2-.8 2.2-2v-2.1c0-1-.4-1.8-1.3-2.3z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

function WhatsappMiniIcon({ color, size }: { color: string; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" style={{ flexShrink: 0 }}>
      <path
        d="M24 4.5C13.2 4.5 4.5 13.1 4.5 23.8c0 3.5.9 6.9 2.7 9.9L4.5 43.5l10.1-2.6c2.9 1.6 6.1 2.4 9.4 2.4 10.8 0 19.5-8.6 19.5-19.5S34.8 4.5 24 4.5z"
        stroke={color}
        strokeWidth="3.6"
        strokeLinejoin="round"
        fill="#FFFFFF"
      />
      <path
        d="M31.8 27.9c-.4-.2-2.5-1.2-2.9-1.4-.4-.1-.7-.2-1 .2-.3.4-1.1 1.4-1.4 1.7-.3.3-.5.3-.9.1-.4-.2-1.8-.7-3.4-2.1-1.3-1.1-2.1-2.5-2.4-2.9-.2-.4 0-.6.2-.8.2-.2.4-.5.6-.7.2-.2.3-.4.4-.7.1-.3.1-.5 0-.7-.1-.2-1-2.3-1.3-3.2-.3-.8-.7-.7-1-.7h-.8c-.3 0-.8.1-1.2.6-.4.4-1.5 1.5-1.5 3.6s1.6 4.2 1.8 4.5c.2.3 3.1 4.8 7.5 6.7 1.1.5 1.9.7 2.5.9 1.1.3 2 .3 2.8.2.9-.1 2.5-1 2.9-2 .4-1 .4-1.8.3-2-.1-.2-.4-.3-.8-.5z"
        fill={color}
      />
    </svg>
  );
}

function PinMiniIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" style={{ flexShrink: 0 }}>
      <path
        d="M24 4C15.2 4 8 11.2 8 20c0 11.5 13.8 22.8 15.1 23.8.5.4 1.3.4 1.8 0C26.2 42.8 40 31.5 40 20c0-8.8-7.2-16-16-16z"
        fill="#34A853"
      />
      <path d="M24 4C15.2 4 8 11.2 8 20c0 4.5 2 8.9 5 12.7L24 20V4z" fill="#EA4335" />
      <path d="M24 4v16l11-12.7C32.1 5.2 28.2 4 24 4z" fill="#4285F4" />
      <path
        d="M13 32.7C16.8 37.5 21.8 41.7 23.1 42.8c.5.4 1.3.4 1.8 0l5.6-4.9L24 20 13 32.7z"
        fill="#FBBC05"
      />
      <circle cx="24" cy="19.5" r="6.8" fill="#FFFFFF" />
    </svg>
  );
}
