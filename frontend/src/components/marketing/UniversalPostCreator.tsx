"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import {
  Archive,
  CalendarDays,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FileText,
  Instagram,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Wand2,
} from "lucide-react";
import { marketingApi } from "@/lib/api";
import {
  formatEventDatePt,
  inspectTemplateDynamicSchema,
  type MarketingElement,
} from "@/lib/studioTypes";
import { slugifyFilename } from "@/lib/layoutEngine";
import {
  dataUrlToBlob,
  exportSlidesToClickablePdf,
  renderElementToPngDataUrl,
  triggerDataUrlDownload,
} from "@/lib/exportArt";
import type {
  ArtChannel,
  FeedAspect,
  MarketingPostType,
  MarketingProfessional,
  MarketingTemplate,
  MarketingUnit,
} from "@/lib/types";
import {
  UniversalPostCanvas,
  type UniversalPostCardData,
} from "./UniversalPostCanvas";

interface UniversalPostCreatorProps {
  postType: MarketingPostType;
  units: MarketingUnit[];
  selectedUnitId: string;
  onSelectUnit: (unitId: string) => void;
  templates: MarketingTemplate[];
  professionals: MarketingProfessional[];
  elements: MarketingElement[];
  onOpenBasesTab: () => void;
  showToast: (type: "success" | "error", text: string) => void;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function createEmptyCard(defaultTexts: Record<string, string>): UniversalPostCardData {
  return {
    id: `card-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    professionalId: null,
    professionalName: "",
    specialty: "",
    crm: "",
    photoOverrideUrl: null,
    dateOverride: "",
    textOverrides: { ...defaultTexts },
  };
}

export function UniversalPostCreator({
  postType,
  units,
  selectedUnitId,
  onSelectUnit,
  templates,
  professionals,
  elements,
  onOpenBasesTab,
  showToast,
}: UniversalPostCreatorProps) {
  const typeTemplates = useMemo(
    () =>
      templates
        .filter((t) => t.active && t.postType === postType.code)
        .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)),
    [templates, postType.code]
  );

  const defaultTemplateId = useMemo(
    () => typeTemplates.find((t) => t.isDefault)?.id ?? typeTemplates[0]?.id ?? "",
    [typeTemplates]
  );

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(defaultTemplateId);
  const [feedAspect, setFeedAspect] = useState<FeedAspect>("PORTRAIT_4_5");
  const [previewChannel, setPreviewChannel] = useState<ArtChannel>("FEED");
  const [showStorySafeGuides, setShowStorySafeGuides] = useState<boolean>(false);
  const [pngScale, setPngScale] = useState<1 | 2>(2);

  const [eventDate, setEventDate] = useState<string>(getTodayIso);
  const [cards, setCards] = useState<UniversalPostCardData[]>(() => [createEmptyCard({})]);
  const [activeCardIdx, setActiveCardIdx] = useState<number>(0);
  const [customCaption, setCustomCaption] = useState<string>("");

  const [uploadingPhoto, setUploadingPhoto] = useState<boolean>(false);
  const [pullingFromSchedule, setPullingFromSchedule] = useState<boolean>(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [copiedCaption, setCopiedCaption] = useState<boolean>(false);

  const [previewMaxWidth, setPreviewMaxWidth] = useState<number>(440);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const exportCardRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Ao trocar de Tipo de Post, seleciona automaticamente a Base Padrão daquele tipo
  useEffect(() => {
    setSelectedTemplateId(defaultTemplateId);
  }, [postType.code, defaultTemplateId]);

  const currentUnit = useMemo(
    () => units.find((u) => u.id === selectedUnitId) ?? units.find((u) => u.active) ?? units[0] ?? null,
    [units, selectedUnitId]
  );

  const currentTemplate = useMemo(
    () =>
      typeTemplates.find((t) => t.id === selectedTemplateId) ??
      typeTemplates.find((t) => t.isDefault) ??
      typeTemplates[0] ??
      null,
    [typeTemplates, selectedTemplateId]
  );

  const schema = useMemo(
    () =>
      currentTemplate
        ? inspectTemplateDynamicSchema(
            currentTemplate.feedLayoutJson,
            currentTemplate.storyLayoutJson,
            elements
          )
        : {
            hasAgendaGrid: false,
            needsProfessional: false,
            hasPhotoZone: false,
            needsDate: false,
            customFields: [],
          },
    [currentTemplate, elements]
  );

  // Sempre que a base escolhida mudar, preenche os textos padrão nos cards que ainda não têm aquelas chaves
  useEffect(() => {
    if (!currentTemplate) return;
    const defaults: Record<string, string> = {};
    for (const f of schema.customFields) {
      defaults[f.key] = f.defaultText;
    }
    setCards((prev) => {
      if (prev.length === 0) return [createEmptyCard(defaults)];
      return prev.map((c) => {
        const nextOverrides = { ...defaults };
        for (const [k, v] of Object.entries(c.textOverrides)) {
          if (k in defaults) nextOverrides[k] = v;
        }
        return { ...c, textOverrides: nextOverrides };
      });
    });
  }, [currentTemplate, schema.customFields]);

  useEffect(() => {
    if (activeCardIdx >= cards.length) {
      setActiveCardIdx(Math.max(0, cards.length - 1));
    }
  }, [cards.length, activeCardIdx]);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const updateWidth = () => {
      if (el.clientWidth > 0) setPreviewMaxWidth(Math.floor(el.clientWidth));
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const activeCard = cards[activeCardIdx] ?? cards[0];

  const unitProfessionals = useMemo(
    () =>
      professionals.filter(
        (p) => p.active && (p.unitIds.length === 0 || p.unitIds.includes(selectedUnitId))
      ),
    [professionals, selectedUnitId]
  );
  const otherProfessionals = useMemo(
    () =>
      professionals.filter(
        (p) => p.active && p.unitIds.length > 0 && !p.unitIds.includes(selectedUnitId)
      ),
    [professionals, selectedUnitId]
  );

  const updateActiveCard = (patch: Partial<UniversalPostCardData>) => {
    setCards((prev) =>
      prev.map((c, idx) => (idx === activeCardIdx ? { ...c, ...patch } : c))
    );
  };

  const handleSelectProfessional = (profId: string) => {
    if (!profId) {
      updateActiveCard({
        professionalId: null,
        professionalName: "",
        specialty: "",
        crm: "",
        photoOverrideUrl: null,
      });
      return;
    }
    const found = professionals.find((p) => p.id === profId);
    if (!found) return;
    updateActiveCard({
      professionalId: found.id,
      professionalName: found.displayName || "",
      specialty: found.defaultSpecialty || "",
      crm: found.crm || "",
      // Ao trocar de profissional, limpa override anterior para puxar automaticamente a foto cadastrada dele!
      photoOverrideUrl: null,
    });
  };

  const handlePhotoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const uploaded = await marketingApi.uploadImage(file);
      updateActiveCard({ photoOverrideUrl: uploaded.url });
      showToast("success", "Foto aplicada somente nesta arte (seu cadastro original não foi alterado)!");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Erro ao enviar foto.");
    } finally {
      setUploadingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = "";
    }
  };

  const handleAddCard = () => {
    const defaults: Record<string, string> = {};
    for (const f of schema.customFields) defaults[f.key] = f.defaultText;
    const next = createEmptyCard(defaults);
    setCards((prev) => [...prev, next]);
    setActiveCardIdx(cards.length);
  };

  const handleRemoveCard = (idxToRemove: number) => {
    if (cards.length <= 1) return;
    setCards((prev) => prev.filter((_, i) => i !== idxToRemove));
    setActiveCardIdx((curr) => Math.max(0, curr >= idxToRemove ? curr - 1 : curr));
  };

  /**
   * Atalho inteligente: puxa todos os profissionais já agendados nessa unidade e data na Agenda Semanal,
   * criando 1 card pronto para cada um deles!
   */
  const handlePullFromDaySchedule = async () => {
    if (!selectedUnitId || !eventDate) return;
    setPullingFromSchedule(true);
    try {
      const sched = await marketingApi.getWeeklySchedule(selectedUnitId, eventDate);
      const matchingDay = sched.days.find((d) => d.date === eventDate);
      if (!matchingDay || matchingDay.items.length === 0) {
        showToast(
          "error",
          `Nenhum atendimento encontrado na Agenda Semanal de ${formatEventDatePt(eventDate, "WEEKDAY_DM")}.`
        );
        return;
      }

      const defaults: Record<string, string> = {};
      for (const f of schema.customFields) defaults[f.key] = f.defaultText;

      const generated: UniversalPostCardData[] = matchingDay.items.map((item, idx) => {
        const foundProf = item.professionalId
          ? professionals.find((p) => p.id === item.professionalId) ?? null
          : null;
        return {
          id: `day-${Date.now()}-${idx}`,
          professionalId: item.professionalId,
          professionalName: item.professionalName || foundProf?.displayName || "",
          specialty: item.specialty || foundProf?.defaultSpecialty || "",
          crm: item.crm || foundProf?.crm || "",
          photoOverrideUrl: null,
          dateOverride: "",
          textOverrides: { ...defaults },
        };
      });

      setCards(generated);
      setActiveCardIdx(0);
      showToast(
        "success",
        `${generated.length} ${generated.length === 1 ? "profissional puxado" : "profissionais puxados"} da Agenda Semanal de ${matchingDay.weekday}!`
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Não foi possível consultar a Agenda Semanal deste dia."
      );
    } finally {
      setPullingFromSchedule(false);
    }
  };

  // Legenda automática pronta para Instagram / WhatsApp
  const generatedCaption = useMemo(() => {
    if (!currentUnit) return "";
    const lines: string[] = [];
    if (schema.needsProfessional) {
      const dateStr = eventDate ? formatEventDatePt(eventDate, "FULL_PT") : "";
      if (cards.length === 1) {
        const c = cards[0];
        lines.push(
          `🩺 ${c.specialty || "ATENDIMENTO ESPECIALIZADO"} — ${currentUnit.name}`
        );
        if (c.professionalName.trim()) {
          lines.push(`👩‍⚕️ ${c.professionalName.trim()}${c.crm.trim() ? ` (${c.crm.trim()})` : ""}`);
        }
        if (dateStr) lines.push(`📅 ${dateStr}`);
      } else {
        lines.push(`🩺 ATENDIMENTOS DO DIA — ${currentUnit.name}`);
        if (dateStr) lines.push(`📅 ${dateStr}`);
        lines.push("");
        cards.forEach((c) => {
          const spec = c.specialty.trim() || "Especialidade";
          const name = c.professionalName.trim();
          lines.push(name ? `🔹 ${spec} — ${name}` : `🔹 ${spec}`);
        });
      }
      lines.push("");
      lines.push("📲 Faça seu agendamento:");
    } else {
      lines.push(`📢 ${postType.name.toUpperCase()} — ${currentUnit.name}`);
      lines.push("");
      for (const f of schema.customFields) {
        const v = (activeCard?.textOverrides[f.key] ?? f.defaultText).trim();
        if (v) lines.push(v);
      }
      lines.push("");
      lines.push("📲 Fale conosco:");
    }

    for (const contact of currentUnit.contacts) {
      lines.push(`${contact.isWhatsapp ? "💬 WhatsApp: " : "☎️ Telefone: "}${contact.number}`);
    }
    if (currentUnit.displayAddress) {
      lines.push(`📍 ${currentUnit.displayAddress}`);
    }
    return lines.join("\n").trim();
  }, [currentUnit, schema, eventDate, cards, postType.name, activeCard]);

  const liveCaption = customCaption.trim().length > 0 ? customCaption : generatedCaption;

  const canvasHeight =
    previewChannel === "STORY" ? 1920 : feedAspect === "PORTRAIT_3_4" ? 1440 : 1350;
  const desiredPreviewWidth = previewChannel === "STORY" ? 360 : 440;
  const previewDisplayWidth = Math.max(220, Math.min(desiredPreviewWidth, previewMaxWidth));
  const previewScale = previewDisplayWidth / 1080;
  const previewDisplayHeight = Math.round(canvasHeight * previewScale);

  const handleDownloadPngs = async () => {
    if (!currentUnit || !currentTemplate) return;
    setExporting("png");
    try {
      const unitSlug = slugifyFilename(currentUnit.shortName);
      const typeSlug = slugifyFilename(postType.name);
      const chSlug = previewChannel === "STORY" ? "story" : "feed";
      const total = cards.length;

      for (let i = 0; i < total; i++) {
        const node = exportCardRefs.current[i];
        if (!node) continue;
        const dataUrl = await renderElementToPngDataUrl(node, pngScale);
        const cardSlug = cards[i].professionalName.trim()
          ? `-${slugifyFilename(cards[i].professionalName)}`
          : total > 1
          ? `-card-${i + 1}`
          : "";
        triggerDataUrlDownload(
          dataUrl,
          `${typeSlug}-${unitSlug}-${eventDate || "arte"}-${chSlug}${cardSlug}.png`
        );
      }
      showToast(
        "success",
        total > 1
          ? `${total} imagens PNG (${chSlug.toUpperCase()}) baixadas com sucesso!`
          : `Imagem PNG (${chSlug.toUpperCase()}) baixada com sucesso!`
      );
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Erro ao gerar PNG.");
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadZip = async () => {
    if (!currentUnit || !currentTemplate) return;
    setExporting("zip");
    try {
      const zip = new JSZip();
      const unitSlug = slugifyFilename(currentUnit.shortName);
      const typeSlug = slugifyFilename(postType.name);
      const chSlug = previewChannel === "STORY" ? "story" : "feed";

      zip.file("legenda.txt", liveCaption);
      for (let i = 0; i < cards.length; i++) {
        const node = exportCardRefs.current[i];
        if (!node) continue;
        const dataUrl = await renderElementToPngDataUrl(node, pngScale);
        const blob = dataUrlToBlob(dataUrl);
        const cardLabel = cards[i].professionalName.trim()
          ? `-${slugifyFilename(cards[i].professionalName)}`
          : "";
        zip.file(
          `${String(i + 1).padStart(2, "0")}-${typeSlug}-${unitSlug}-${chSlug}${cardLabel}.png`,
          blob
        );
      }

      const zipBlob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(zipBlob);
      triggerDataUrlDownload(url, `${typeSlug}-${unitSlug}-${eventDate || "lote"}-${chSlug}.zip`);
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast("success", `ZIP com ${cards.length} imagens + legenda gerado com sucesso!`);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Erro ao gerar ZIP.");
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (!currentUnit || !currentTemplate) return;
    setExporting("pdf");
    try {
      const nodes = cards
        .map((_, i) => exportCardRefs.current[i])
        .filter((el): el is HTMLDivElement => el !== null);
      if (nodes.length === 0) return;

      const unitSlug = slugifyFilename(currentUnit.shortName);
      const typeSlug = slugifyFilename(postType.name);
      const chSlug = previewChannel === "STORY" ? "story" : "feed";
      await exportSlidesToClickablePdf(
        nodes,
        `${typeSlug}-${unitSlug}-${eventDate || "arte"}-${chSlug}-clicavel.pdf`
      );
      showToast("success", "PDF clicável (com links de WhatsApp e Mapa) gerado com sucesso!");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Erro ao gerar PDF clicável.");
    } finally {
      setExporting(null);
    }
  };

  const handleCopyCaption = async () => {
    if (!liveCaption) return;
    await navigator.clipboard.writeText(liveCaption);
    setCopiedCaption(true);
    showToast("success", "Legenda copiada! Agora é só colar no Instagram ou WhatsApp.");
    setTimeout(() => setCopiedCaption(false), 2500);
  };

  const linkedProfForActive = activeCard?.professionalId
    ? professionals.find((p) => p.id === activeCard.professionalId) ?? null
    : null;
  const activeEffectivePhoto =
    activeCard?.photoOverrideUrl || linkedProfForActive?.photoUrl || null;

  if (!currentUnit) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
        Cadastre ao menos uma unidade ativa para gerar artes.
      </div>
    );
  }

  if (!currentTemplate) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
        <div className="text-base font-bold text-slate-900">
          Ainda não existe nenhuma Base cadastrada para &ldquo;{postType.name}&rdquo;
        </div>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          Crie uma Base na Área de Trabalho do Estúdio para este tipo de post. Depois que você
          desenhar o molde lá, esta tela monta o formulário automaticamente!
        </p>
        <button
          type="button"
          onClick={onOpenBasesTab}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3B438D] text-white text-xs font-bold hover:bg-[#2d3573]"
        >
          <Layers className="w-4 h-4" />
          Ir para Bases de Posts (Estúdio)
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Input oculto compartilhado para troca rápida de foto só nesta arte (inclusive clicando direto na prévia!) */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={handlePhotoFileSelected}
        className="hidden"
      />

      {/* COLUNA ESQUERDA: FORMULÁRIO GERADO AUTOMATICAMENTE PELA BASE */}
      <div className="xl:col-span-7 space-y-4">
        {/* Bloco 1: Unidade, Base escolhida e Formato */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 md:p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#3B438D]" />
                {postType.name}
              </h2>
              {postType.description && (
                <p className="text-xs text-slate-500 mt-0.5">{postType.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onOpenBasesTab}
              className="text-xs font-bold text-[#3B438D] hover:underline"
            >
              Editar moldes no Estúdio
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unidade</label>
              <select
                value={selectedUnitId}
                onChange={(e) => onSelectUnit(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-medium bg-white"
              >
                {units
                  .filter((u) => u.active)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Base do Post (Arte)
              </label>
              <select
                value={currentTemplate.id}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {typeTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {t.isDefault ? " (Padrão)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tamanho Feed
              </label>
              <select
                value={feedAspect}
                onChange={(e) => setFeedAspect(e.target.value as FeedAspect)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="PORTRAIT_4_5">1080 × 1350 (4:5 Padrão)</option>
                <option value="PORTRAIT_3_4">1080 × 1440 (3:4 Alternativo)</option>
              </select>
            </div>
          </div>

          {/* Data do Dia (quando a base possui campo de Data) */}
          {schema.needsDate && (
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-end justify-between gap-3">
              <div className="flex-1 min-w-[220px]">
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 text-[#3B438D]" />
                  Data do Atendimento (vale para todos os cards deste dia)
                </label>
                <div className="flex items-center gap-2.5">
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  />
                  {eventDate && (
                    <span className="text-xs font-bold text-[#3B438D] bg-indigo-50 px-3 py-1.5 rounded-full">
                      Na arte: {formatEventDatePt(eventDate, "LONG_PT")}
                    </span>
                  )}
                </div>
              </div>

              {schema.needsProfessional && (
                <button
                  type="button"
                  onClick={handlePullFromDaySchedule}
                  disabled={pullingFromSchedule || !eventDate}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100 transition disabled:opacity-50"
                  title="Busca automaticamente todos os profissionais agendados nesta unidade e data na Agenda Semanal"
                >
                  {pullingFromSchedule ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5" />
                  )}
                  Puxar profissionais agendados neste dia
                </button>
              )}
            </div>
          )}
        </div>

        {/* Barra de Cards (1 imagem ou várias imagens do mesmo dia ao mesmo tempo!) */}
        {postType.supportsCarousel && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {cards.map((c, idx) => {
                const isCurr = idx === activeCardIdx;
                const label = c.professionalName.trim()
                  ? `${idx + 1}. ${c.professionalName.trim()}`
                  : `Arte ${idx + 1}`;
                return (
                  <div key={c.id} className="inline-flex items-center">
                    <button
                      type="button"
                      onClick={() => setActiveCardIdx(idx)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition border ${
                        isCurr
                          ? "bg-[#3B438D] text-white border-[#3B438D]"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {label}
                    </button>
                    {cards.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveCard(idx)}
                        className="-ml-1.5 p-1 rounded-full bg-white border border-slate-200 text-slate-400 hover:text-red-600 hover:border-red-200 shadow-2xs"
                        title="Remover este card"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleAddCard}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#3B438D]/30 bg-indigo-50/70 text-[#3B438D] text-xs font-bold hover:bg-indigo-100/70 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              {schema.needsProfessional ? "Adicionar outro profissional (Carrossel)" : "Adicionar outro slide"}
            </button>
          </div>
        )}

        {/* Bloco 2: Campos do Card Ativo */}
        {activeCard && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 md:p-5 shadow-xs space-y-4">
            {/* Seção Profissional + Foto (quando a base espera profissional ou moldura de foto) */}
            {schema.needsProfessional && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4 text-[#3B438D]" />
                    Dados do Profissional {cards.length > 1 ? `(Card ${activeCardIdx + 1})` : ""}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Escolher Profissional, Exame ou Serviço
                  </label>
                  <select
                    value={activeCard.professionalId ?? ""}
                    onChange={(e) => handleSelectProfessional(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white font-medium"
                  >
                    <option value="">Selecione na lista...</option>
                    {unitProfessionals.length > 0 && (
                      <optgroup label={`Atendem em ${currentUnit.shortName} (ou Todas)`}>
                        {unitProfessionals.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.displayName
                              ? `${p.displayName} — ${p.defaultSpecialty}`
                              : p.defaultSpecialty}
                            {p.photoUrl ? " 📷" : ""}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {otherProfessionals.length > 0 && (
                      <optgroup label="Outras unidades">
                        {otherProfessionals.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.displayName
                              ? `${p.displayName} — ${p.defaultSpecialty}`
                              : p.defaultSpecialty}
                            {p.photoUrl ? " 📷" : ""}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>

                {/* Foto do Card: puxa do cadastro, mas deixa trocar só nesta arte com 1 clique! */}
                {schema.hasPhotoZone && (
                  <div className="flex flex-wrap items-center gap-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="w-16 h-16 rounded-2xl border-2 border-dashed border-[#639F57] bg-white overflow-hidden flex items-center justify-center shrink-0 hover:opacity-90 transition"
                      title="Clique para trocar a foto só nesta arte"
                    >
                      {activeEffectivePhoto ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={activeEffectivePhoto}
                          alt="Foto selecionada"
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <Camera className="w-6 h-6 text-slate-300" />
                      )}
                    </button>
                    <div className="flex-1 min-w-[200px] space-y-1.5">
                      <div className="text-xs font-bold text-slate-800">
                        Foto nesta Arte{" "}
                        {activeCard.photoOverrideUrl ? (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 ml-1">
                            Foto avulsa (só nesta arte)
                          </span>
                        ) : linkedProfForActive?.photoUrl ? (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 ml-1">
                            Puxada do cadastro
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Você pode clicar <strong>neste botão</strong> ou <strong>direto em cima da foto na prévia</strong> para escolher outra foto só para esta postagem.
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => photoInputRef.current?.click()}
                          disabled={uploadingPhoto}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#3B438D] text-white text-xs font-semibold hover:bg-[#2f3674] disabled:opacity-50"
                        >
                          {uploadingPhoto ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          {uploadingPhoto
                            ? "Enviando..."
                            : activeEffectivePhoto
                            ? "Trocar foto só nesta arte"
                            : "Escolher foto para esta arte"}
                        </button>
                        {activeCard.photoOverrideUrl && linkedProfForActive?.photoUrl && (
                          <button
                            type="button"
                            onClick={() => updateActiveCard({ photoOverrideUrl: null })}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Voltar foto do cadastro
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Ajustes finos pontuais só para esta arte */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Especialidade / Título na Arte
                    </label>
                    <input
                      type="text"
                      value={activeCard.specialty}
                      onChange={(e) => updateActiveCard({ specialty: e.target.value })}
                      placeholder="Ex.: Endocrinologista"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nome do Profissional na Arte
                    </label>
                    <input
                      type="text"
                      value={activeCard.professionalName}
                      onChange={(e) => updateActiveCard({ professionalName: e.target.value })}
                      placeholder="Ex.: Dra. Juliana Costa"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Seção Textos Variáveis / Campos do Card (Avisos, Campanhas ou textos livres extras!) */}
            {schema.customFields.length > 0 && (
              <div
                className={`space-y-3 ${
                  schema.needsProfessional ? "pt-4 border-t border-slate-100" : ""
                }`}
              >
                <div className="text-sm font-bold text-slate-900">
                  Textos da Postagem {cards.length > 1 ? `(Slide ${activeCardIdx + 1})` : ""}
                </div>
                <div className="space-y-3">
                  {schema.customFields.map((field) => {
                    const val =
                      activeCard.textOverrides[field.key] !== undefined
                        ? activeCard.textOverrides[field.key]
                        : field.defaultText;
                    return (
                      <div key={field.key}>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {field.label}
                        </label>
                        {field.multiline ? (
                          <textarea
                            rows={2}
                            value={val}
                            onChange={(e) =>
                              updateActiveCard({
                                textOverrides: {
                                  ...activeCard.textOverrides,
                                  [field.key]: e.target.value,
                                },
                              })
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                          />
                        ) : (
                          <input
                            type="text"
                            value={val}
                            onChange={(e) =>
                              updateActiveCard({
                                textOverrides: {
                                  ...activeCard.textOverrides,
                                  [field.key]: e.target.value,
                                },
                              })
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {!schema.needsProfessional && schema.customFields.length === 0 && !schema.needsDate && (
              <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-4">
                Esta base ainda não possui caixas variáveis ou de profissional demarcadas. Clique em{" "}
                <strong>&ldquo;Editar moldes no Estúdio&rdquo;</strong> acima para posicionar os campos desejados.
              </div>
            )}
          </div>
        )}
      </div>

      {/* COLUNA DIREITA: PRÉVIA VIVA + EXPORTAÇÃO + LEGENDA */}
      <div className="xl:col-span-5 xl:sticky xl:top-5 space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 md:p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200">
              <button
                type="button"
                onClick={() => setPreviewChannel("FEED")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  previewChannel === "FEED"
                    ? "bg-[#3B438D] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Instagram className="w-3.5 h-3.5" />
                Feed ({feedAspect === "PORTRAIT_4_5" ? "1080×1350" : "1080×1440"})
              </button>
              <button
                type="button"
                onClick={() => setPreviewChannel("STORY")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  previewChannel === "STORY"
                    ? "bg-[#3B438D] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                Story (1080×1920)
              </button>
            </div>

            {previewChannel === "STORY" && (
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showStorySafeGuides}
                  onChange={(e) => setShowStorySafeGuides(e.target.checked)}
                  className="accent-[#3B438D]"
                />
                <Eye className="w-3.5 h-3.5" />
                Guias de área segura
              </label>
            )}
          </div>

          {cards.length > 1 && (
            <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700">
              <button
                type="button"
                onClick={() => setActiveCardIdx((i) => Math.max(0, i - 1))}
                disabled={activeCardIdx === 0}
                className="p-1 rounded-lg hover:bg-slate-200 disabled:opacity-35"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span>
                Slide {activeCardIdx + 1} de {cards.length}
                {activeCard?.professionalName ? ` • ${activeCard.professionalName}` : ""}
              </span>
              <button
                type="button"
                onClick={() => setActiveCardIdx((i) => Math.min(cards.length - 1, i + 1))}
                disabled={activeCardIdx === cards.length - 1}
                className="p-1 rounded-lg hover:bg-slate-200 disabled:opacity-35"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Prévia Viva Interativa (clique direto na moldura de foto para trocar só nesta arte!) */}
          <div ref={previewContainerRef} className="w-full flex justify-center">
            <div
              className="rounded-xl overflow-hidden border border-slate-200 shadow-md bg-white"
              style={{
                width: `${previewDisplayWidth}px`,
                height: `${previewDisplayHeight}px`,
              }}
            >
              {activeCard && (
                <div
                  style={{
                    transform: `scale(${previewScale})`,
                    transformOrigin: "top left",
                    width: "1080px",
                    height: `${canvasHeight}px`,
                  }}
                >
                  <UniversalPostCanvas
                    unit={currentUnit}
                    template={currentTemplate}
                    elements={elements}
                    professionals={professionals}
                    channel={previewChannel}
                    feedAspect={feedAspect}
                    eventDate={eventDate}
                    card={activeCard}
                    showStorySafeGuides={showStorySafeGuides}
                    interactivePhotoClick={schema.hasPhotoZone}
                    onClickPhotoFrame={() => photoInputRef.current?.click()}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Controles de Exportação */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Qualidade do PNG:</span>
              <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
                {([1, 2] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setPngScale(sc)}
                    className={`px-2.5 py-1 text-xs font-bold ${
                      pngScale === sc
                        ? "bg-[#3B438D] text-white"
                        : "bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {sc === 1 ? "1x Padrão" : "2x Alta Nitidez"}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDownloadPngs}
                disabled={exporting !== null}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#238B1E] text-white text-xs font-bold hover:bg-[#1b7017] disabled:opacity-50"
              >
                {exporting === "png" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                {cards.length > 1
                  ? `Baixar ${cards.length} PNGs (${previewChannel})`
                  : `Baixar PNG (${previewChannel})`}
              </button>

              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={exporting !== null}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#3B438D] text-white text-xs font-bold hover:bg-[#2d3573] disabled:opacity-50"
              >
                {exporting === "pdf" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileText className="w-4 h-4" />
                )}
                PDF Clicável (WhatsApp/Mapa)
              </button>
            </div>

            {cards.length > 1 && (
              <button
                type="button"
                onClick={handleDownloadZip}
                disabled={exporting !== null}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50"
              >
                {exporting === "zip" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Archive className="w-4 h-4" />
                )}
                Baixar tudo num pacote ZIP ({cards.length} imagens + legenda)
              </button>
            )}
          </div>
        </div>

        {/* Cartão de Legenda Pronta */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-slate-900">Legenda Pronta (Instagram / WhatsApp)</div>
            <button
              type="button"
              onClick={handleCopyCaption}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-[#3B438D] text-xs font-bold hover:bg-indigo-100"
            >
              {copiedCaption ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCaption ? "Copiada!" : "Copiar legenda"}
            </button>
          </div>
          <textarea
            rows={6}
            value={liveCaption}
            onChange={(e) => setCustomCaption(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-700 leading-relaxed focus:outline-none focus:border-[#3B438D]"
          />
          {customCaption.trim().length > 0 && (
            <button
              type="button"
              onClick={() => setCustomCaption("")}
              className="text-[11px] font-semibold text-slate-500 hover:underline"
            >
              Restaurar legenda automática
            </button>
          )}
        </div>
      </div>

      {/* Renderizadores ocultos em tamanho real 1080px para exportação nítida (sem overlays de hover!) */}
      <div
        aria-hidden="true"
        style={{
          position: "fixed",
          left: "-99999px",
          top: 0,
          pointerEvents: "none",
          opacity: 1,
        }}
      >
        {cards.map((card, idx) => (
          <div key={`export-${card.id}`}>
            <UniversalPostCanvas
              canvasRef={(el) => {
                exportCardRefs.current[idx] = el;
              }}
              unit={currentUnit}
              template={currentTemplate}
              elements={elements}
              professionals={professionals}
              channel={previewChannel}
              feedAspect={feedAspect}
              eventDate={eventDate}
              card={card}
              showStorySafeGuides={false}
              interactivePhotoClick={false}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
