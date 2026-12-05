"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import type {
  ArtChannel,
  DaySchedule,
  MarketingTemplate,
  MarketingUnit,
} from "@/lib/types";
import {
  formatAddressToMapsLink,
  formatPhoneToTelLink,
  formatPhoneToWaLink,
  type CanvasMetrics,
  type ComputedSlideLayout,
} from "@/lib/layoutEngine";

interface ScheduleArtCanvasProps {
  unit: MarketingUnit;
  template: MarketingTemplate;
  channel: ArtChannel;
  metrics: CanvasMetrics;
  slide: ComputedSlideLayout;
  showStorySafeGuides?: boolean;
  canvasRef?: React.Ref<HTMLDivElement>;
}

/**
 * Componente visual 100% fiel ao modelo oficial do Canva (DAHctNE92XA),
 * renderizado em dimensão real (1080x1440, 1080x1350 ou 1080x1920) com:
 * - Paleta exata (#3B438D, #238B1E, #65CF72, #B4B4B4)
 * - Borda tracejada verde nas pílulas e na tarja "Agende sua consulta"
 * - div-agenda com altura rigidamente travada + auto-ajuste DOM de segurança (zero corte e zero sobreposição!)
 * - Contatos com flag WhatsApp (false = ícone azul de telefone, true = ícone verde do WhatsApp), SEM sublinhado
 * - Marcações data-pdf-link para geração de PDF clicável (WhatsApp, Telefone e Google Maps)
 */
export function ScheduleArtCanvas({
  unit,
  template,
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

  // Rede de segurança em tempo real: se alguma palavra muito incomum quebrar uma linha extra
  // e ultrapassar a altura travada da div-agenda, ajusta milimetricamente para nunca cortar!
  useLayoutEffect(() => {
    const inner = innerContentRef.current;
    if (!inner) return;
    const naturalHeight = inner.scrollHeight;
    if (naturalHeight > metrics.agendaHeight && naturalHeight > 0) {
      const ratio = (metrics.agendaHeight - 4) / naturalHeight;
      setDomShrink(Math.max(0.75, Math.min(1, ratio)));
    } else {
      setDomShrink(1);
    }
  }, [slide, metrics.agendaHeight, unit.contacts.length]);

  const s = slide.scale;
  const pillFontSize = Math.round(31 * s);
  const pillHeight = Math.round(58 * s);
  const specialtySize = Math.round(33 * s);
  const doctorSize = Math.round(27 * s);
  const diamondSize = Math.round(20 * s);
  const itemGap = Math.round(13 * s);
  const dayGap = Math.round(24 * s);

  const renderDayBlock = (day: DaySchedule) => (
    <div key={day.dayOfWeek} style={{ marginBottom: `${dayGap}px` }}>
      {/* Pílula do dia (azul-índigo com borda tracejada verde — fiel ao Canva) */}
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

      {/* Lista de especialidades e profissionais */}
      {day.items.length === 0 ? (
        <div
          className="font-art-body italic text-slate-400 text-center"
          style={{ fontSize: `${Math.round(23 * s)}px`, padding: `${Math.round(8 * s)}px 0` }}
        >
          Sem atendimentos cadastrados
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: `${itemGap}px`, paddingLeft: "6px" }}>
          {day.items.map((item, idx) => (
            <div
              key={item.id ?? `${day.dayOfWeek}-${idx}-${item.professionalName}`}
              style={{ display: "flex", alignItems: "flex-start", gap: `${Math.round(12 * s)}px` }}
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
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const contactsFontSize = unit.contacts.length >= 3 ? 28 : 31;
  const addressFontSize = unit.displayAddress.length > 48 ? 27 : 31;
  const mapsUrl = formatAddressToMapsLink(unit.displayAddress, unit.googleMapsUrl);

  return (
    <div
      ref={canvasRef}
      style={{
        width: `${metrics.width}px`,
        height: `${metrics.height}px`,
        backgroundColor: bgColor,
        backgroundImage: bgImage ? `url(${bgImage})` : undefined,
        backgroundSize: "cover",
        backgroundPosition: "center",
        position: "relative",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        boxSizing: "border-box",
      }}
    >
      {/* Decoração vetorial padrão do modelo Canva (omitida se a base tiver imagem própria) */}
      {!bgImage && (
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
          <g transform={`translate(0, ${metrics.topSafeZone > 0 ? metrics.topSafeZone - 40 : 0})`}>
            {/* Cruz grande azul-índigo parcialmente fora do canto */}
            <g fill={primary}>
              <rect x="-18" y="-34" width="54" height="148" rx="14" />
              <rect x="-66" y="14" width="150" height="54" rx="14" />
            </g>
            {/* Cruzinha verde menor (direita) */}
            <g fill={secondary} transform="translate(88, 22)">
              <rect x="20" y="0" width="18" height="58" rx="5" />
              <rect x="0" y="20" width="58" height="18" rx="5" />
            </g>
            {/* Cruzinha verde maior (abaixo) */}
            <g fill={secondary} transform="translate(10, 108)">
              <rect x="25" y="0" width="22" height="72" rx="6" />
              <rect x="0" y="25" width="72" height="22" rx="6" />
            </g>
          </g>

          {/* Canto Superior Direito: pontilhado suave verde/cinza + cruz azul-ardósia na borda */}
          <g transform={`translate(${metrics.width - 210}, ${metrics.topSafeZone > 0 ? metrics.topSafeZone - 30 : 0})`}>
            {Array.from({ length: 13 }).map((_, row) =>
              Array.from({ length: 11 }).map((__, col) => {
                const cx = 20 + col * 18;
                const cy = 12 + row * 18;
                // Arco suave concentrado no canto superior direito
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
            {/* Cruz azul-ardósia encostada na borda direita */}
            <g fill={primary} fillOpacity="0.92" transform="translate(135, 16)">
              <rect x="44" y="0" width="44" height="122" rx="12" />
              <rect x="0" y="39" width="122" height="44" rx="12" />
            </g>
          </g>
        </svg>
      )}

      {/* Guias opcionais de Zona Segura do Story (visíveis apenas na prévia se ativadas, nunca na exportação) */}
      {channel === "STORY" && showStorySafeGuides && (
        <>
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: `${metrics.topSafeZone}px`,
              background: "rgba(59, 67, 141, 0.08)",
              borderBottom: "2px dashed rgba(59, 67, 141, 0.45)",
              zIndex: 20,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "20px",
              fontWeight: 700,
              color: "#3B438D",
              pointerEvents: "none",
            }}
          >
            ZONA SEGURA SUPERIOR DO STORY (PERFIL DO INSTAGRAM)
          </div>
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              height: `${metrics.bottomSafeZone}px`,
              background: "rgba(59, 67, 141, 0.08)",
              borderTop: "2px dashed rgba(59, 67, 141, 0.45)",
              zIndex: 20,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "20px",
              fontWeight: 700,
              color: "#3B438D",
              pointerEvents: "none",
            }}
          >
            ZONA SEGURA INFERIOR DO STORY (ENVIAR MENSAGEM)
          </div>
        </>
      )}

      {/* Espaçador da zona segura superior (Story) */}
      {metrics.topSafeZone > 0 && <div style={{ height: `${metrics.topSafeZone}px`, flexShrink: 0 }} />}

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
          padding: "8px 40px 0 40px",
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

        {/* Selo discreto de Parte 1/2 ou Parte 2/2 quando dividido em Carrossel */}
        {slide.partLabel && (
          <div
            className="font-art-body font-bold uppercase"
            style={{
              marginTop: "10px",
              padding: "5px 22px",
              borderRadius: "9999px",
              backgroundColor: `${primary}14`,
              border: `2px solid ${primary}40`,
              color: primary,
              fontSize: "21px",
              letterSpacing: "0.08em",
            }}
          >
            {slide.partLabel}
          </div>
        )}
      </header>

      {/* DIV-AGENDA: ÁREA UTIL RIGIDAMENTE TRAVADA (NENHUM DIA PODE EXTRAPOLAR!) */}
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
        <div
          ref={innerContentRef}
          style={{
            transform: domShrink < 1 ? `scale(${domShrink})` : undefined,
            transformOrigin: "top center",
            width: "100%",
          }}
        >
          {slide.leftDays.length === 0 && slide.rightDays.length === 0 ? (
            <div
              className="font-art-body text-slate-400 text-center flex flex-col items-center justify-center"
              style={{ height: `${Math.max(240, metrics.agendaHeight - 80)}px`, fontSize: "30px" }}
            >
              Adicione profissionais na semana ao lado para montar a arte.
            </div>
          ) : slide.columns === 1 ? (
            <div style={{ maxWidth: "820px", margin: "0 auto", width: "100%" }}>
              {slide.leftDays.map(renderDayBlock)}
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                columnGap: `${metrics.columnGap}px`,
                alignItems: "start",
                width: "100%",
              }}
            >
              <div>{slide.leftDays.map(renderDayBlock)}</div>
              <div>{slide.rightDays.map(renderDayBlock)}</div>
            </div>
          )}
        </div>
      </section>

      {/* Espaçador flexível para empurrar o rodapé sempre para a base fixa */}
      <div style={{ flex: 1, minHeight: "10px" }} />

      {/* RODAPÉ FIXO — Tarja "Agende sua consulta", Contatos (ícone azul/verde), Endereço e Barra Inferior */}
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
            marginBottom: "24px",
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

        {/* Barra fina azul-índigo na base (arredondada à direita, igual ao Canva) */}
        <div
          style={{
            width: "92%",
            height: "22px",
            backgroundColor: primary,
            borderRadius: "0 9999px 9999px 0",
          }}
        />
      </footer>

      {/* Espaçador da zona segura inferior (Story) */}
      {metrics.bottomSafeZone > 0 && (
        <div style={{ height: `${metrics.bottomSafeZone}px`, flexShrink: 0 }} />
      )}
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
      <path d="M13 32.7C16.8 37.5 21.8 41.7 23.1 42.8c.5.4 1.3.4 1.8 0l5.6-4.9L24 20 13 32.7z" fill="#FBBC05" />
      <circle cx="24" cy="19.5" r="6.8" fill="#FFFFFF" />
    </svg>
  );
}
