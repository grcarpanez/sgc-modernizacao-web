"use client";

import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  ArtChannel,
  DaySchedule,
  MarketingTemplate,
  MarketingUnit,
  ScheduleItem,
} from "@/lib/types";
import {
  parseStudioLayout,
  type MarketingElement,
  type PlacedElement,
  type StudioZone,
} from "@/lib/studioTypes";
import {
  formatAddressToMapsLink,
  formatPhoneToTelLink,
  formatPhoneToWaLink,
  type CanvasMetrics,
  type ComputedSlideLayout,
  type LayoutBand,
} from "@/lib/layoutEngine";
import { ElementVisual } from "./ElementVisual";

interface ScheduleArtCanvasProps {
  unit: MarketingUnit;
  template: MarketingTemplate;
  elements?: MarketingElement[];
  channel: ArtChannel;
  metrics: CanvasMetrics;
  slide: ComputedSlideLayout;
  showStorySafeGuides?: boolean;
  canvasRef?: React.Ref<HTMLDivElement>;
}

/**
 * Renderizador oficial do Estúdio de Marketing (1080×1350 Feed, 1080×1440 opcional e 1080×1920 Story).
 *
 * Opera em 2 modos automáticos:
 * 1) Modo Base PNG / Área de Trabalho Personalizada (quando o usuário envia PNG de Feed + Story ou cria Aviso/Campanha):
 *    - Desenha o PNG de ponta a ponta (sem faixas brancas!), os elementos da Biblioteca (Logo ABBAC, Boneco, Cards com Texto)
 *      e encaixa a Agenda Médica, Contatos da Unidade e Caixas de Texto estritamente dentro das áreas demarcadas.
 * 2) Modo Vetorial Clássico ABBAC (base padrão sem PNG):
 *    - Desenha as cruzes e pontilhados encostados no topo (y=0) e a barra azul encostada na base (bottom=0) sem faixas brancas,
 *      além de sobrepor quaisquer elementos da Biblioteca que o usuário tenha adicionado nessa base!
 */
export function ScheduleArtCanvas({
  unit,
  template,
  elements = [],
  channel,
  metrics,
  slide,
  showStorySafeGuides = false,
  canvasRef,
}: ScheduleArtCanvasProps) {
  const agendaBoxRef = useRef<HTMLDivElement | null>(null);
  const innerContentRef = useRef<HTMLDivElement | null>(null);
  const [domShrink, setDomShrink] = useState(1);

  const primary = template.primaryColor || "#3B438D";
  const secondary = template.secondaryColor || "#238B1E";
  const whatsappColor = template.whatsappColor || "#65CF72";
  const titleShadow = template.titleShadowColor || "#B4B4B4";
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

  const isStudioCustomMode =
    Boolean(bgImage && bgImage.trim()) || template.postType !== "AGENDA_SEMANAL";

  const customAgendaZone = useMemo(
    () => studioLayout.zones.find((z) => z.type === "CONTEUDO_AGENDA") ?? null,
    [studioLayout.zones]
  );

  const effectiveAgendaBoxHeight =
    isStudioCustomMode && customAgendaZone
      ? Math.max(120, customAgendaZone.height - 12)
      : metrics.agendaHeight;

  // Rede de segurança em tempo real: se alguma palavra muito incomum quebrar uma linha extra
  // e ultrapassar a altura travada da div-agenda (ou da área demarcada), ajusta milimetricamente para nunca cortar!
  useLayoutEffect(() => {
    const inner = innerContentRef.current;
    if (!inner) return;
    const naturalHeight = inner.scrollHeight;
    if (naturalHeight > effectiveAgendaBoxHeight && naturalHeight > 0) {
      const ratio = (effectiveAgendaBoxHeight - 4) / naturalHeight;
      setDomShrink(Math.max(0.72, Math.min(1, ratio)));
    } else {
      setDomShrink(1);
    }
  }, [slide, effectiveAgendaBoxHeight, unit.contacts.length]);

  const s = slide.scale;
  const pillFontSize = Math.round(31 * s);
  const pillHeight = Math.round(58 * s);
  const specialtySize = Math.round(33 * s);
  const doctorSize = Math.round(27 * s);
  const diamondSize = Math.round(20 * s);
  const itemGap = Math.round(13 * s);
  const dayGap = Math.round(24 * s);

  const renderDayPill = (day: DaySchedule) => (
    <div
      className="font-art-pill flex items-center justify-center text-white text-center select-none"
      style={{
        backgroundColor: primary,
        border: `3.5px dashed ${secondary}`,
        borderRadius: "9999px",
        height: `${pillHeight}px`,
        fontSize: `${pillFontSize}px`,
        lineHeight: 1.05,
        letterSpacing: "0.01em",
        padding: "0 20px",
        marginBottom: `${Math.round(14 * s)}px`,
      }}
    >
      {day.weekday} | {day.dateLabel}
    </div>
  );

  const renderItemsList = (items: ScheduleItem[], keyPrefix: string) => (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: `${itemGap}px`,
        paddingLeft: "6px",
      }}
    >
      {items.map((item, idx) => (
        <div
          key={item.id ?? `${keyPrefix}-${idx}-${item.professionalName}`}
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: `${Math.round(12 * s)}px`,
          }}
        >
          {/* Losango azul-índigo alinhado à primeira linha da especialidade */}
          <svg
            width={diamondSize}
            height={diamondSize}
            viewBox="0 0 20 20"
            style={{
              flexShrink: 0,
              marginTop: `${Math.round(specialtySize * 0.25)}px`,
            }}
          >
            <polygon points="10,1 19,10 10,19 1,10" fill={primary} />
          </svg>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              className="font-art-body font-bold"
              style={{
                color: textColor,
                fontSize: `${specialtySize}px`,
                lineHeight: 1.18,
                wordBreak: "break-word",
              }}
            >
              {item.specialty}
            </div>
            {item.professionalName.trim().length > 0 && (
              <div
                className="font-art-body font-normal"
                style={{
                  color: textColor,
                  fontSize: `${doctorSize}px`,
                  lineHeight: 1.24,
                  marginTop: `${Math.round(2 * s)}px`,
                  wordBreak: "break-word",
                }}
              >
                {item.professionalName}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );

  const renderDayBlock = (day: DaySchedule, blockIdx: number) => (
    <div key={`${day.dayOfWeek}-${day.weekday}-${blockIdx}`}>
      {/* Pílula do dia (azul-índigo com borda tracejada verde — fiel ao Canva) */}
      {renderDayPill(day)}

      {/* Lista de especialidades e profissionais */}
      {day.items.length === 0 ? (
        <div
          className="font-art-body italic text-slate-400 text-center"
          style={{ fontSize: `${Math.round(23 * s)}px`, padding: `${Math.round(8 * s)}px 0` }}
        >
          Sem atendimentos cadastrados
        </div>
      ) : (
        renderItemsList(day.items, `${day.dayOfWeek}-${blockIdx}`)
      )}
    </div>
  );

  const renderBand = (band: LayoutBand, bandIdx: number) => {
    if (band.kind === "PAIR") {
      return (
        <div
          key={`band-pair-${bandIdx}-${band.left.dayOfWeek}-${band.right.dayOfWeek}`}
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            columnGap: `${metrics.columnGap}px`,
            alignItems: "start",
            width: "100%",
          }}
        >
          <div>{renderDayBlock(band.left, bandIdx * 2)}</div>
          <div>{renderDayBlock(band.right, bandIdx * 2 + 1)}</div>
        </div>
      );
    }

    if (band.kind === "CENTERED_SINGLE") {
      return (
        <div
          key={`band-center-${bandIdx}-${band.day.dayOfWeek}`}
          style={{
            display: "flex",
            justifyContent: "center",
            width: "100%",
          }}
        >
          <div
            style={{
              width: `calc((100% - ${metrics.columnGap}px) / 2)`,
              maxWidth: "100%",
            }}
          >
            {renderDayBlock(band.day, bandIdx * 2)}
          </div>
        </div>
      );
    }

    if (band.kind === "WIDE_TWO_COL") {
      return (
        <div key={`band-wide-${bandIdx}-${band.day.dayOfWeek}`} style={{ width: "100%" }}>
          {renderDayPill(band.day)}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              columnGap: `${metrics.columnGap}px`,
              alignItems: "start",
              width: "100%",
            }}
          >
            <div>{renderItemsList(band.leftItems, `${band.day.dayOfWeek}-wL-${bandIdx}`)}</div>
            <div>{renderItemsList(band.rightItems, `${band.day.dayOfWeek}-wR-${bandIdx}`)}</div>
          </div>
        </div>
      );
    }

    return (
      <div
        key={`band-asym-${bandIdx}`}
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          columnGap: `${metrics.columnGap}px`,
          alignItems: "start",
          width: "100%",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: `${dayGap}px` }}>
          {band.leftDays.map((day, i) => renderDayBlock(day, i))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: `${dayGap}px` }}>
          {band.rightDays.map((day, i) => renderDayBlock(day, i))}
        </div>
      </div>
    );
  };

  const renderAgendaGridInner = () => (
    <div
      ref={innerContentRef}
      style={{
        transform: domShrink < 1 ? `scale(${domShrink})` : undefined,
        transformOrigin: "top center",
        width: "100%",
      }}
    >
      {slide.bands.length === 0 ? (
        <div
          className="font-art-body text-slate-400 text-center flex flex-col items-center justify-center"
          style={{ height: `${Math.max(180, effectiveAgendaBoxHeight - 80)}px`, fontSize: "30px" }}
        >
          Adicione profissionais na semana ao lado para montar a arte.
        </div>
      ) : slide.columns === 1 ? (
        <div
          style={{
            maxWidth: "820px",
            margin: "0 auto",
            width: "100%",
            display: "flex",
            flexDirection: "column",
            gap: `${dayGap}px`,
          }}
        >
          {slide.leftDays.map((day, i) => renderDayBlock(day, i))}
        </div>
      ) : (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: `${dayGap}px`,
            width: "100%",
          }}
        >
          {slide.bands.map((band, idx) => renderBand(band, idx))}
        </div>
      )}
    </div>
  );

  const renderPlacedElements = (placedList: PlacedElement[], zIndexBase: number) =>
    placedList.map((pel, idx) => {
      const def = elementMap.get(pel.elementId);
      if (!def) return null;
      return (
        <div
          key={pel.id}
          style={{
            position: "absolute",
            left: `${pel.x}px`,
            top: `${pel.y}px`,
            width: `${pel.width}px`,
            height: `${pel.height}px`,
            transform: pel.rotation ? `rotate(${pel.rotation}deg)` : undefined,
            zIndex: zIndexBase + idx,
            pointerEvents: "none",
          }}
        >
          <ElementVisual
            element={def}
            width={pel.width}
            height={pel.height}
            colorOverride={pel.colorOverride}
            monochromeTint={pel.monochromeTint}
            textValues={pel.textValues}
            showSlotOutlines={false}
          />
        </div>
      );
    });

  const renderTextZone = (zone: StudioZone, zIndex: number) => {
    const ts = zone.textStyle;
    if (!ts) return null;
    const fontClass =
      ts.fontFamily === "serif"
        ? "font-art-serif"
        : ts.fontFamily === "pill"
        ? "font-art-pill"
        : "font-art-body";
    return (
      <div
        key={zone.id}
        className={fontClass}
        style={{
          position: "absolute",
          left: `${zone.x}px`,
          top: `${zone.y}px`,
          width: `${zone.width}px`,
          height: `${zone.height}px`,
          zIndex,
          display: "flex",
          alignItems: "center",
          justifyContent:
            ts.align === "left"
              ? "flex-start"
              : ts.align === "right"
              ? "flex-end"
              : "center",
          textAlign: ts.align,
          color: ts.color,
          backgroundColor: ts.backgroundColor || "transparent",
          borderRadius: ts.borderRadius ? `${ts.borderRadius}px` : undefined,
          padding: ts.backgroundColor ? "10px 24px" : "0 8px",
          fontSize: `${ts.fontSize}px`,
          fontWeight: ts.fontWeight === "bold" ? 700 : 400,
          fontStyle: ts.italic ? "italic" : "normal",
          lineHeight: 1.18,
          overflow: "hidden",
          wordBreak: "break-word",
          boxSizing: "border-box",
        }}
      >
        <span style={{ width: "100%" }}>{ts.defaultText}</span>
      </div>
    );
  };

  const renderContactsZone = (zone: StudioZone, zIndex: number) => {
    const includePhones = zone.contactFields?.includePhones ?? true;
    const includeAddress = zone.contactFields?.includeAddress ?? true;
    // Adapta levemente o tamanho se a caixa demarcada for mais estreita ou baixa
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
                  <WhatsappSvgIcon color={whatsappColor} size={iconSize} />
                ) : (
                  <PhoneCircleSvgIcon color={primary} size={iconSize} />
                )}
                <span
                  className="font-art-body font-bold"
                  style={{
                    color: textColor,
                    fontSize: `${cFontSize}px`,
                    lineHeight: 1.1,
                    textDecoration: "none",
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
              <MapPinSvgIcon size={iconSize} />
              <span
                className="font-art-body font-bold"
                style={{
                  color: textColor,
                  fontSize: `${aFontSize}px`,
                  lineHeight: 1.15,
                  textDecoration: "none",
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

  const contactsFontSize = unit.contacts.length >= 3 ? 28 : 31;
  const addressFontSize = unit.displayAddress.length > 48 ? 27 : 31;
  const mapsUrl = formatAddressToMapsLink(unit.displayAddress, unit.googleMapsUrl);

  const renderStorySafeOverlay = () =>
    channel === "STORY" && showStorySafeGuides ? (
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
            zIndex: 60,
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
            zIndex: 60,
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
    ) : null;

  // =========================================================================
  // MODO 1: BASE COM PNG PRÓPRIO (FEED + STORY) OU LAYOUT PERSONALIZADO STUDIO
  // =========================================================================
  if (isStudioCustomMode) {
    return (
      <div
        ref={canvasRef}
        style={{
          width: `${metrics.width}px`,
          height: `${metrics.height}px`,
          backgroundColor: bgColor,
          position: "relative",
          overflow: "hidden",
          boxSizing: "border-box",
        }}
      >
        {/* Papel timbrado PNG em 100% da arte (sem faixas brancas!) */}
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

        {/* Elementos da Biblioteca posicionados na Área de Trabalho */}
        {renderPlacedElements(studioLayout.placedElements, 5)}

        {/* Zonas Semânticas Demarcadas */}
        {studioLayout.zones.map((zone, idx) => {
          const z = 25 + idx;
          if (zone.type === "CONTEUDO_AGENDA") {
            return (
              <section
                key={zone.id}
                ref={agendaBoxRef}
                data-role="div-agenda"
                style={{
                  position: "absolute",
                  left: `${zone.x}px`,
                  top: `${zone.y}px`,
                  width: `${zone.width}px`,
                  height: `${zone.height}px`,
                  overflow: "hidden",
                  zIndex: z,
                  padding: `6px ${metrics.horizontalPadding}px`,
                  boxSizing: "border-box",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent:
                    channel === "STORY" && slide.columns === 1 ? "center" : "flex-start",
                }}
              >
                {renderAgendaGridInner()}
              </section>
            );
          }

          if (zone.type === "CONTATOS_UNIDADE") {
            return renderContactsZone(zone, z);
          }

          if (zone.type === "CAMPO_TEXTO") {
            return renderTextZone(zone, z);
          }

          return null;
        })}

        {renderStorySafeOverlay()}
      </div>
    );
  }

  // =========================================================================
  // MODO 2: MODELO VETORIAL CLÁSSICO ABBAC (+ ELEMENTOS EXTRAS DA BIBLIOTECA!)
  // =========================================================================
  return (
    <div
      ref={canvasRef}
      style={{
        width: `${metrics.width}px`,
        height: `${metrics.height}px`,
        backgroundColor: bgColor,
        position: "relative",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        boxSizing: "border-box",
      }}
    >
      {/* Decoração vetorial padrão do modelo Canva — SEMPRE ancorada no topo (y=0), sem barra branca! */}
      <svg
        width={metrics.width}
        height={metrics.height}
        viewBox={`0 0 ${metrics.width} ${metrics.height}`}
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          zIndex: 0,
        }}
      >
        {/* Canto Superior Esquerdo: cruz grande azul-índigo cortada + 2 cruzinhas verdes */}
        <g transform="translate(0, 0)">
          <g fill={primary}>
            <rect x="-18" y="-34" width="54" height="148" rx="14" />
            <rect x="-66" y="14" width="150" height="54" rx="14" />
          </g>
          <g fill={secondary} transform="translate(88, 22)">
            <rect x="20" y="0" width="18" height="58" rx="5" />
            <rect x="0" y="20" width="58" height="18" rx="5" />
          </g>
          <g fill={secondary} transform="translate(10, 108)">
            <rect x="25" y="0" width="22" height="72" rx="6" />
            <rect x="0" y="25" width="72" height="22" rx="6" />
          </g>
        </g>

        {/* Canto Superior Direito: pontilhado suave verde/cinza + cruz azul-ardósia na borda */}
        <g transform={`translate(${metrics.width - 210}, 0)`}>
          {Array.from({ length: 13 }).map((_, row) =>
            Array.from({ length: 11 }).map((__, col) => {
              const cx = 20 + col * 18;
              const cy = 12 + row * 18;
              const distFromCorner = Math.hypot(210 - cx, cy - 30);
              if (distFromCorner > 195) return null;
              const opacity = Math.max(0.08, 0.42 - distFromCorner / 520);
              const radius = Math.max(1.8, 4.2 - distFromCorner / 75);
              return (
                <circle
                  key={`dot-${row}-${col}`}
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill={secondary}
                  fillOpacity={opacity}
                />
              );
            })
          )}
          <g fill={primary} fillOpacity="0.92" transform="translate(135, 16)">
            <rect x="44" y="0" width="44" height="122" rx="12" />
            <rect x="0" y="39" width="122" height="44" rx="12" />
          </g>
        </g>
      </svg>

      {renderStorySafeOverlay()}

      {/* CABEÇALHO — Título AGENDA MÉDICA / DA SEMANA (fiel ao Canva) */}
      <header
        style={{
          height: `${metrics.headerHeight}px`,
          flexShrink: 0,
          position: "relative",
          zIndex: 2,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: channel === "STORY" ? "46px 40px 0 40px" : "8px 40px 0 40px",
          boxSizing: "border-box",
        }}
      >
        <div
          className="font-art-serif font-bold uppercase tracking-wide"
          style={{
            color: primary,
            fontSize: "88px",
            lineHeight: 0.96,
            textShadow: `2px 5px 5px ${titleShadow}`,
            textAlign: "center",
          }}
        >
          {template.titleLine1}
        </div>
        <div
          className="font-art-serif font-bold uppercase tracking-wide"
          style={{
            color: secondary,
            fontSize: "88px",
            lineHeight: 0.96,
            textShadow: `2px 5px 5px ${titleShadow}`,
            marginLeft: "175px",
          }}
        >
          {template.titleLine2}
        </div>
      </header>

      {/* DIV-AGENDA: ÁREA ÚTIL RIGIDAMENTE TRAVADA (NENHUM DIA PODE EXTRAPOLAR!) */}
      <section
        ref={agendaBoxRef}
        data-role="div-agenda"
        style={{
          height: `${metrics.agendaHeight}px`,
          maxHeight: `${metrics.agendaHeight}px`,
          flexShrink: 0,
          overflow: "hidden",
          position: "relative",
          zIndex: 2,
          padding: `8px ${metrics.horizontalPadding}px 0 ${metrics.horizontalPadding}px`,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          justifyContent: channel === "STORY" && slide.columns === 1 ? "center" : "flex-start",
        }}
      >
        {renderAgendaGridInner()}
      </section>

      {/* Espaçador flexível para empurrar o rodapé sempre encostado na base */}
      <div style={{ flex: 1, minHeight: "8px" }} />

      {/* RODAPÉ FIXO ENCOSTADO NA BASE — Zero faixa branca abaixo! */}
      <footer
        style={{
          height: `${metrics.footerHeight}px`,
          flexShrink: 0,
          position: "relative",
          zIndex: 2,
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
        }}
      >
        {/* Tarja esquerda colada na borda com borda tracejada verde */}
        <div style={{ marginBottom: "22px" }}>
          <div
            className="font-art-pill inline-flex items-center text-white select-none"
            style={{
              backgroundColor: primary,
              borderTop: `3.5px dashed ${secondary}`,
              borderRight: `3.5px dashed ${secondary}`,
              borderBottom: `3.5px dashed ${secondary}`,
              borderLeft: "none",
              borderRadius: "0 9999px 9999px 0",
              height: "66px",
              padding: "0 46px 0 42px",
              fontSize: "34px",
              letterSpacing: "0.01em",
            }}
          >
            {template.footerCtaText}
          </div>
        </div>

        {/* Linha de Contatos — Ícone Azul (sem WhatsApp) vs Ícone Verde (com WhatsApp), SEM sublinhado */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            columnGap: "26px",
            rowGap: "12px",
            padding: "0 36px",
            marginBottom: "18px",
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
                gap: "10px",
              }}
            >
              {contact.isWhatsapp ? (
                <WhatsappSvgIcon color={whatsappColor} size={46} />
              ) : (
                <PhoneCircleSvgIcon color={primary} size={46} />
              )}
              <span
                className="font-art-body font-bold"
                style={{
                  color: textColor,
                  fontSize: `${contactsFontSize}px`,
                  lineHeight: 1.1,
                  textDecoration: "none",
                  whiteSpace: "nowrap",
                }}
              >
                {contact.number}
              </span>
            </div>
          ))}
        </div>

        {/* Linha de Endereço — Pin colorido + endereço formatado SEM sublinhado */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            padding: "0 36px",
            marginBottom: "22px",
          }}
        >
          <div
            data-pdf-link={mapsUrl}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <MapPinSvgIcon size={48} />
            <span
              className="font-art-body font-bold"
              style={{
                color: textColor,
                fontSize: `${addressFontSize}px`,
                lineHeight: 1.15,
                textDecoration: "none",
              }}
            >
              {unit.displayAddress}
            </span>
          </div>
        </div>

        {/* Barra fina azul-índigo encostada na base (arredondada à direita, igual ao Canva) */}
        <div
          style={{
            width: "92%",
            height: "22px",
            backgroundColor: primary,
            borderRadius: "0 9999px 9999px 0",
          }}
        />
      </footer>

      {/* Elementos extras da Biblioteca (ex.: Logo ABBAC, Boneco, Cruzes extras) + Caixas de Texto colocados sobre a base padrão */}
      {renderPlacedElements(studioLayout.placedElements, 15)}
      {studioLayout.zones
        .filter((z) => z.type === "CAMPO_TEXTO")
        .map((z, idx) => renderTextZone(z, 35 + idx))}
    </div>
  );
}

function PhoneCircleSvgIcon({ color, size }: { color: string; size: number }) {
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

function WhatsappSvgIcon({ color, size }: { color: string; size: number }) {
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

function MapPinSvgIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" style={{ flexShrink: 0 }}>
      {/* Estilo clássico de pin colorido do Google Maps */}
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
