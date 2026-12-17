"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import {
  AlertTriangle,
  Archive,
  Check,
  Copy,
  Download,
  Eye,
  FileText,
  Instagram,
  Loader2,
  Smartphone,
  Sparkles,
  SplitSquareVertical,
} from "lucide-react";
import { SgcShell, type SgcTab } from "@/components/layout/SgcShell";
import { ScheduleArtCanvas } from "@/components/marketing/ScheduleArtCanvas";
import { ScheduleEditorPanel } from "@/components/marketing/ScheduleEditorPanel";
import { UnitsManager } from "@/components/marketing/UnitsManager";
import { ProfessionalsManager } from "@/components/marketing/ProfessionalsManager";
import { TemplatesManager } from "@/components/marketing/TemplatesManager";
import { ElementsLibraryManager } from "@/components/marketing/ElementsLibraryManager";
import { UniversalPostCreator } from "@/components/marketing/UniversalPostCreator";
import { marketingApi } from "@/lib/api";
import {
  computeScheduleLayoutPlan,
  extractAgendaBoxForChannel,
  slugifyFilename,
  type ComputedSlideLayout,
  type CanvasMetrics,
} from "@/lib/layoutEngine";
import type { MarketingElement } from "@/lib/studioTypes";
import {
  dataUrlToBlob,
  exportSlidesToClickablePdf,
  renderElementToPngDataUrl,
  triggerDataUrlDownload,
} from "@/lib/exportArt";
import type {
  ArtChannel,
  DaySchedule,
  FeedAspect,
  MarketingPostType,
  MarketingProfessional,
  MarketingTemplate,
  MarketingUnit,
  ServiceItemType,
  SplitMode,
  StoryLayoutMode,
  WeeklyScheduleArtData,
} from "@/lib/types";

const DEFAULT_SEED_WEEK = "2026-12-07";

function normalizeKey(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function buildClientCaption(unit: MarketingUnit, days: DaySchedule[]): string {
  const first = days[0];
  const last = days[5];
  const lines: string[] = [];
  lines.push(`📅 AGENDA MÉDICA DA SEMANA — ${unit.name}`);
  if (first && last) {
    lines.push(`🗓️ De ${first.dateLabel} a ${last.dateLabel}`);
  }
  lines.push("");

  let hasAny = false;
  for (const day of days) {
    if (day.items.length === 0) continue;
    hasAny = true;
    lines.push(`🔹 ${day.weekday} (${day.dateLabel})`);
    for (const item of day.items) {
      const prof = item.professionalName.trim();
      lines.push(prof ? `• ${item.specialty} — ${prof}` : `• ${item.specialty}`);
    }
    lines.push("");
  }

  if (!hasAny) {
    lines.push("Confira nossos atendimentos da semana e agende sua consulta!");
    lines.push("");
  }

  lines.push("📲 Agende sua consulta:");
  for (const c of unit.contacts) {
    lines.push(`${c.isWhatsapp ? "💬 WhatsApp: " : "☎️ Telefone: "}${c.number}`);
  }
  lines.push(`📍 ${unit.displayAddress}`);
  return lines.join("\n").trim();
}

export default function AgendaSemanalPage() {
  const [activeTab, setActiveTab] = useState<SgcTab>("agenda");

  const [units, setUnits] = useState<MarketingUnit[]>([]);
  const [professionals, setProfessionals] = useState<MarketingProfessional[]>([]);
  const [postTypes, setPostTypes] = useState<MarketingPostType[]>([]);
  const [templates, setTemplates] = useState<MarketingTemplate[]>([]);
  const [elements, setElements] = useState<MarketingElement[]>([]);
  const [selectedPostTypeCode, setSelectedPostTypeCode] = useState<string>("AGENDA_SEMANAL");

  const [selectedUnitId, setSelectedUnitId] = useState<string>("");
  const [weekStartDate, setWeekStartDate] = useState<string>(DEFAULT_SEED_WEEK);
  const [savedWeeks, setSavedWeeks] = useState<string[]>([]);

  // Estado editável da semana atual (Feed oficial Instagram 1080×1350 padrão!)
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [hideEmptyDays, setHideEmptyDays] = useState<boolean>(true);
  const [feedAspect, setFeedAspect] = useState<FeedAspect>("PORTRAIT_4_5");
  const [splitMode, setSplitMode] = useState<SplitMode>("AUTO");
  const [storyLayoutMode, setStoryLayoutMode] = useState<StoryLayoutMode>("AUTO");
  const [days, setDays] = useState<DaySchedule[]>([]);
  const [customCaption, setCustomCaption] = useState<string>("");
  const [dirty, setDirty] = useState(false);
  const [autoSaveDelayMs, setAutoSaveDelayMs] = useState<number>(150);
  const [changeVersion, setChangeVersion] = useState<number>(0);

  // Controle seguro do salvamento automático (evita corrida entre cliques rápidos e nunca perde texto digitado!)
  const loadedKeyRef = useRef<string>("");
  const changeVersionRef = useRef<number>(0);
  const savingInFlightRef = useRef<boolean>(false);
  const pendingResaveRef = useRef<boolean>(false);

  const markDirty = useCallback((mode: "immediate" | "debounced" = "immediate") => {
    changeVersionRef.current += 1;
    setChangeVersion(changeVersionRef.current);
    setAutoSaveDelayMs(mode === "immediate" ? 150 : 800);
    setDirty(true);
  }, []);

  // Estado de visualização / exportação
  const [previewChannel, setPreviewChannel] = useState<ArtChannel>("FEED");
  const [activeSlideIdx, setActiveSlideIdx] = useState<number>(0);
  const [showStorySafeGuides, setShowStorySafeGuides] = useState<boolean>(false);
  const [pngScale, setPngScale] = useState<1 | 2>(2);
  const [previewMaxWidth, setPreviewMaxWidth] = useState<number>(440);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const updateWidth = () => {
      if (el.clientWidth > 0) {
        setPreviewMaxWidth(Math.floor(el.clientWidth));
      }
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeTab]);

  // Estados de carregamento e feedback
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [copying, setCopying] = useState<boolean>(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [copiedCaption, setCopiedCaption] = useState<boolean>(false);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [backendError, setBackendError] = useState<string | null>(null);

  // Refs para o renderizador oculto em tamanho real (1080x1440 / 1080x1920)
  const exportSlideRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [batchRenderQueue, setBatchRenderQueue] = useState<{
    unit: MarketingUnit;
    template: MarketingTemplate;
    channel: ArtChannel;
    metrics: CanvasMetrics;
    slide: ComputedSlideLayout;
  } | null>(null);
  const batchCanvasRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }, []);

  const loadMasterData = useCallback(async () => {
    try {
      setBackendError(null);
      const [uList, pList, ptList, tList, eList] = await Promise.all([
        marketingApi.listUnits(false),
        marketingApi.listProfessionals(),
        marketingApi.listPostTypes(false),
        marketingApi.listTemplates(),
        marketingApi.listElements(),
      ]);
      setUnits(uList);
      setProfessionals(pList);
      setPostTypes(ptList);
      setTemplates(tList);
      setElements(eList);
      setSelectedUnitId((prev) => {
        if (prev && uList.some((u) => u.id === prev)) return prev;
        const limaDuarte = uList.find((u) => u.shortName.toLowerCase().includes("lima duarte"));
        return limaDuarte?.id ?? uList.find((u) => u.active)?.id ?? uList[0]?.id ?? "";
      });
    } catch (err) {
      setBackendError(
        err instanceof Error
          ? err.message
          : "Não foi possível conectar ao servidor Java (http://localhost:8080)."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSchedule = useCallback(async (unitId: string, dateStr: string) => {
    if (!unitId) return;
    loadedKeyRef.current = "";
    try {
      const [data, history] = await Promise.all([
        marketingApi.getWeeklySchedule(unitId, dateStr),
        marketingApi.listSavedWeeks(unitId),
      ]);
      setWeekStartDate(data.weekStartDate);
      setSelectedTemplateId(data.template.id);
      setHideEmptyDays(data.hideEmptyDays);
      setFeedAspect(data.feedAspect);
      setSplitMode(data.splitMode);
      setStoryLayoutMode(data.storyLayoutMode);
      setDays(data.days);
      setCustomCaption(data.caption ?? "");
      setSavedWeeks(history);
      loadedKeyRef.current = `${unitId}|${data.weekStartDate}`;
      setDirty(false);
      setActiveSlideIdx(0);
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Erro ao carregar a agenda da semana."
      );
    }
  }, [showToast]);

  useEffect(() => {
    loadMasterData();
  }, [loadMasterData]);

  useEffect(() => {
    if (selectedUnitId) {
      loadSchedule(selectedUnitId, weekStartDate);
    }
  }, [selectedUnitId, weekStartDate, loadSchedule]);

  const currentUnit = useMemo(
    () => units.find((u) => u.id === selectedUnitId) ?? null,
    [units, selectedUnitId]
  );

  const currentTemplate = useMemo(
    () =>
      templates.find((t) => t.id === selectedTemplateId) ??
      templates.find((t) => t.postType === "AGENDA_SEMANAL" && t.isDefault && t.active) ??
      templates.find((t) => t.postType === "AGENDA_SEMANAL" && t.active) ??
      templates.find((t) => t.isDefault) ??
      templates[0] ??
      null,
    [templates, selectedTemplateId]
  );

  // Calcula o plano de layout (Feed 1080x1350 e Story 1080x1920) respeitando a área demarcada na Base + divisão em 2 posts!
  const layoutPlan = useMemo(() => {
    const customAgendaBox = extractAgendaBoxForChannel(currentTemplate, previewChannel);
    return computeScheduleLayoutPlan({
      days,
      hideEmptyDays,
      channel: previewChannel,
      feedAspect,
      splitMode,
      storyLayoutMode,
      contactsCount: currentUnit?.contacts.length ?? 0,
      customAgendaBox,
    });
  }, [
    days,
    hideEmptyDays,
    previewChannel,
    feedAspect,
    splitMode,
    storyLayoutMode,
    currentUnit,
    currentTemplate,
  ]);

  // Mantém o índice de slide válido se alternar entre 1 e 2 posts
  useEffect(() => {
    if (activeSlideIdx >= layoutPlan.slides.length) {
      setActiveSlideIdx(0);
    }
  }, [layoutPlan.slides.length, activeSlideIdx]);

  const activeSlide = layoutPlan.slides[activeSlideIdx] ?? layoutPlan.slides[0];

  const liveCaption = useMemo(() => {
    if (customCaption.trim().length > 0) return customCaption;
    if (!currentUnit) return "";
    return buildClientCaption(currentUnit, days);
  }, [customCaption, currentUnit, days]);

  // Ações de edição na semana (com trava anti-duplicidade no mesmo dia!)
  const handleAddEntry = (
    dayOfWeek: number,
    entry: { professionalId: string | null; professionalName: string; specialty: string }
  ) => {
    const targetDay = days.find((d) => d.dayOfWeek === dayOfWeek);
    if (targetDay) {
      const targetName = normalizeKey(entry.professionalName);
      const targetSpec = normalizeKey(entry.specialty);
      const alreadyExists = targetDay.items.some(
        (it) =>
          (entry.professionalId && it.professionalId === entry.professionalId) ||
          (normalizeKey(it.professionalName) === targetName &&
            normalizeKey(it.specialty) === targetSpec)
      );
      if (alreadyExists) {
        const label = entry.professionalName.trim() || entry.specialty;
        showToast("error", `"${label}" já está na agenda de ${targetDay.weekday}.`);
        return;
      }
    }

    setDays((prev) =>
      prev.map((d) =>
        d.dayOfWeek === dayOfWeek
          ? {
              ...d,
              items: [
                ...d.items,
                {
                  id: `tmp-${Date.now()}-${Math.random()}`,
                  professionalId: entry.professionalId,
                  professionalName: entry.professionalName,
                  specialty: entry.specialty,
                  sortOrder: d.items.length,
                },
              ],
            }
          : d
      )
    );
    markDirty("immediate");
  };

  const handleUpdateEntry = (
    dayOfWeek: number,
    index: number,
    patch: { professionalName?: string; specialty?: string }
  ) => {
    setDays((prev) =>
      prev.map((d) =>
        d.dayOfWeek === dayOfWeek
          ? {
              ...d,
              items: d.items.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
            }
          : d
      )
    );
    markDirty("debounced");
  };

  const handleMoveEntry = (dayOfWeek: number, index: number, dir: -1 | 1) => {
    setDays((prev) =>
      prev.map((d) => {
        if (d.dayOfWeek !== dayOfWeek) return d;
        const target = index + dir;
        if (target < 0 || target >= d.items.length) return d;
        const nextItems = [...d.items];
        [nextItems[index], nextItems[target]] = [nextItems[target], nextItems[index]];
        return { ...d, items: nextItems.map((it, i) => ({ ...it, sortOrder: i })) };
      })
    );
    markDirty("immediate");
  };

  const handleRemoveEntry = (dayOfWeek: number, index: number) => {
    setDays((prev) =>
      prev.map((d) =>
        d.dayOfWeek === dayOfWeek
          ? { ...d, items: d.items.filter((_, idx) => idx !== index) }
          : d
      )
    );
    markDirty("immediate");
  };

  const handleQuickCreateProfessional = async (
    itemType: ServiceItemType,
    displayName: string,
    defaultSpecialty: string,
    crm: string | null,
    linkCurrentUnit: boolean,
    photoUrl: string | null
  ) => {
    const created = await marketingApi.createProfessional({
      itemType,
      displayName,
      defaultSpecialty,
      crm,
      photoUrl,
      unitIds: linkCurrentUnit && selectedUnitId ? [selectedUnitId] : [],
      active: true,
    });
    const updatedList = await marketingApi.listProfessionals();
    setProfessionals(updatedList);
    const createdLabel = created.displayName?.trim() || created.defaultSpecialty;
    showToast("success", `"${createdLabel}" cadastrado com sucesso!`);
    return created;
  };

  const persistSchedule = useCallback(
    async (silent: boolean) => {
      if (!selectedUnitId) return;
      const currentKey = `${selectedUnitId}|${weekStartDate}`;
      if (loadedKeyRef.current !== currentKey) return;

      // Valida especialidade/serviço obrigatório e duplicidades no mesmo dia (profissional é opcional para exames/serviços!)
      for (const d of days) {
        const seenIds = new Set<string>();
        const seenKeys = new Set<string>();
        for (const it of d.items) {
          if (!it.specialty.trim()) {
            if (!silent) {
              showToast(
                "error",
                `Preencha a especialidade, exame ou serviço de todos os atendimentos de ${d.weekday} antes de salvar.`
              );
            }
            return;
          }
          const friendly = it.professionalName.trim()
            ? `${it.professionalName.trim()} (${it.specialty.trim()})`
            : it.specialty.trim();
          if (it.professionalId) {
            if (seenIds.has(it.professionalId)) {
              showToast(
                "error",
                `"${friendly}" está duplicado na agenda de ${d.weekday}. Remova a duplicidade antes de salvar.`
              );
              return;
            }
            seenIds.add(it.professionalId);
          }
          const key = `${normalizeKey(it.professionalName)}|${normalizeKey(it.specialty)}`;
          if (seenKeys.has(key)) {
            showToast(
              "error",
              `"${friendly}" está duplicado na agenda de ${d.weekday}. Remova a duplicidade antes de salvar.`
            );
            return;
          }
          seenKeys.add(key);
        }
      }

      if (savingInFlightRef.current) {
        pendingResaveRef.current = true;
        return;
      }

      const versionAtStart = changeVersionRef.current;
      savingInFlightRef.current = true;
      setSaving(true);
      try {
        const flatEntries = days.flatMap((d) =>
          d.items.map((it, idx) => ({
            dayOfWeek: d.dayOfWeek,
            professionalId: it.professionalId,
            professionalDisplayName: it.professionalName.trim(),
            specialtyDisplayName: it.specialty.trim(),
            sortOrder: idx,
          }))
        );

        const saved = await marketingApi.saveWeeklySchedule({
          unitId: selectedUnitId,
          weekStartDate,
          templateId: currentTemplate?.id ?? null,
          hideEmptyDays,
          feedAspect,
          splitMode,
          storyLayoutMode,
          caption: customCaption.trim() || null,
          entries: flatEntries,
        });

        // Só atualiza o estado de "salvo" se nada mais mudou enquanto o salvamento estava em andamento
        if (changeVersionRef.current === versionAtStart) {
          if (!silent) {
            setDays(saved.days);
          }
          setDirty(false);
        }

        if (!savedWeeks.includes(saved.weekStartDate)) {
          const history = await marketingApi.listSavedWeeks(selectedUnitId);
          setSavedWeeks(history);
        }

        if (!silent) {
          showToast("success", "Agenda da semana salva no banco de dados!");
        }
      } catch (err) {
        showToast("error", err instanceof Error ? err.message : "Erro ao salvar agenda.");
      } finally {
        savingInFlightRef.current = false;
        setSaving(false);
        if (pendingResaveRef.current) {
          pendingResaveRef.current = false;
          setChangeVersion((v) => v + 1);
        }
      }
    },
    [
      selectedUnitId,
      weekStartDate,
      currentTemplate,
      hideEmptyDays,
      feedAspect,
      splitMode,
      storyLayoutMode,
      customCaption,
      days,
      savedWeeks,
      showToast,
    ]
  );

  const handleSaveSchedule = useCallback(async () => {
    await persistSchedule(false);
  }, [persistSchedule]);

  // Salvamento automático: grava no banco assim que adiciona/remove/move médico (150ms) ou termina de digitar (800ms)
  useEffect(() => {
    if (!dirty || !selectedUnitId) return;
    const currentKey = `${selectedUnitId}|${weekStartDate}`;
    if (loadedKeyRef.current !== currentKey) return;

    const timer = setTimeout(() => {
      void persistSchedule(true);
    }, autoSaveDelayMs);

    return () => clearTimeout(timer);
  }, [dirty, changeVersion, autoSaveDelayMs, selectedUnitId, weekStartDate, persistSchedule]);

  // Aviso de segurança caso o navegador tente fechar nos poucos milissegundos antes de concluir o salvamento
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const handleCopyPreviousWeek = async () => {
    if (!selectedUnitId) return;
    setCopying(true);
    try {
      const copied = await marketingApi.copyPreviousWeek(selectedUnitId, weekStartDate);
      setDays(copied.days);
      setHideEmptyDays(copied.hideEmptyDays);
      setFeedAspect(copied.feedAspect);
      setSplitMode(copied.splitMode);
      setStoryLayoutMode(copied.storyLayoutMode);
      setDirty(false);
      const history = await marketingApi.listSavedWeeks(selectedUnitId);
      setSavedWeeks(history);
      showToast("success", "Atendimentos copiados da semana anterior!");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Nenhuma semana anterior encontrada para esta unidade."
      );
    } finally {
      setCopying(false);
    }
  };

  // Exportar PNG (1 ou 2 partes, 1x ou 2x)
  const handleDownloadPng = async () => {
    if (!currentUnit) return;
    setExporting("png");
    try {
      const unitSlug = slugifyFilename(currentUnit.shortName);
      const channelSlug = previewChannel === "STORY" ? "story" : "feed";
      const total = layoutPlan.slides.length;

      for (let i = 0; i < total; i++) {
        const node = exportSlideRefs.current[i];
        if (!node) continue;
        const dataUrl = await renderElementToPngDataUrl(node, pngScale);
        const suffix = total > 1 ? `-parte-${i + 1}-de-${total}` : "";
        triggerDataUrlDownload(
          dataUrl,
          `agenda-${unitSlug}-${weekStartDate}-${channelSlug}${suffix}.png`
        );
      }
      showToast(
        "success",
        total > 1
          ? `Baixadas as ${total} partes (${channelSlug.toUpperCase()}) em PNG!`
          : `Imagem PNG (${channelSlug.toUpperCase()}) baixada com sucesso!`
      );
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Erro ao gerar imagem PNG.");
    } finally {
      setExporting(null);
    }
  };

  // Exportar PDF Clicável (WhatsApp + Telefone + Google Maps)
  const handleDownloadClickablePdf = async () => {
    if (!currentUnit) return;
    setExporting("pdf");
    try {
      const nodes = layoutPlan.slides
        .map((_, i) => exportSlideRefs.current[i])
        .filter((el): el is HTMLDivElement => el !== null);
      if (nodes.length === 0) return;

      const unitSlug = slugifyFilename(currentUnit.shortName);
      const channelSlug = previewChannel === "STORY" ? "story" : "feed";
      await exportSlidesToClickablePdf(
        nodes,
        `agenda-${unitSlug}-${weekStartDate}-${channelSlug}-clicavel.pdf`
      );
      showToast("success", "PDF clicável (com links de WhatsApp e Mapa) gerado com sucesso!");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Erro ao gerar PDF clicável.");
    } finally {
      setExporting(null);
    }
  };

  // Exportar ZIP em lote com Feed + Story de TODAS as unidades ativas que têm agenda na semana!
  const handleDownloadBatchZip = async () => {
    setExporting("zip");
    try {
      const allSchedules: WeeklyScheduleArtData[] = await marketingApi.getBatchForWeek(
        weekStartDate
      );
      const withItems = allSchedules.filter((s) => s.days.some((d) => d.items.length > 0));

      if (withItems.length === 0) {
        showToast("error", "Nenhuma unidade possui atendimentos salvos nesta semana ainda.");
        setExporting(null);
        return;
      }

      const zip = new JSZip();

      for (const sched of withItems) {
        const unitSlug = slugifyFilename(sched.unit.shortName);
        const folder = zip.folder(unitSlug);
        if (!folder) continue;

        folder.file("legenda.txt", sched.caption || sched.generatedCaption);

        for (const ch of ["FEED", "STORY"] as ArtChannel[]) {
          const customBox = extractAgendaBoxForChannel(sched.template, ch);
          const plan = computeScheduleLayoutPlan({
            days: sched.days,
            hideEmptyDays: sched.hideEmptyDays,
            channel: ch,
            feedAspect: sched.feedAspect,
            splitMode: sched.splitMode,
            storyLayoutMode: sched.storyLayoutMode,
            contactsCount: sched.unit.contacts.length,
            customAgendaBox: customBox,
          });

          for (const sl of plan.slides) {
            setBatchRenderQueue({
              unit: sched.unit,
              template: sched.template,
              channel: ch,
              metrics: plan.metrics,
              slide: sl,
            });

            // Aguarda 2 frames de pintura para garantir layout/DOM estável
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

            if (batchCanvasRef.current) {
              const dataUrl = await renderElementToPngDataUrl(batchCanvasRef.current, pngScale);
              const blob = dataUrlToBlob(dataUrl);
              const partSuffix =
                plan.slides.length > 1 ? `-parte-${sl.partIndex}-de-${plan.slides.length}` : "";
              folder.file(
                `agenda-${unitSlug}-${sched.weekStartDate}-${ch.toLowerCase()}${partSuffix}.png`,
                blob
              );
            }
          }
        }
      }

      setBatchRenderQueue(null);
      const zipBlob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(zipBlob);
      triggerDataUrlDownload(url, `agendas-abbac-${weekStartDate}-feed-e-stories.zip`);
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast(
        "success",
        `ZIP gerado com Feed + Story + legendas de ${withItems.length} unidade(s)!`
      );
    } catch (err) {
      setBatchRenderQueue(null);
      showToast("error", err instanceof Error ? err.message : "Erro ao gerar pacote ZIP.");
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

  // Fator de redução visual responsivo: encaixa 100% sem cortar laterais no celular nem no desktop
  const desiredPreviewWidth = previewChannel === "STORY" ? 360 : 440;
  const previewDisplayWidth = Math.max(220, Math.min(desiredPreviewWidth, previewMaxWidth));
  const previewScale = previewDisplayWidth / layoutPlan.metrics.width;
  const previewDisplayHeight = Math.round(layoutPlan.metrics.height * previewScale);

  return (
    <SgcShell activeTab={activeTab} onSelectTab={setActiveTab}>
      {/* Notificação flutuante */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-semibold flex items-center gap-2 border ${
            toast.type === "success"
              ? "bg-emerald-950 text-emerald-50 border-emerald-700"
              : "bg-red-950 text-red-50 border-red-700"
          }`}
        >
          {toast.type === "success" ? (
            <Check className="w-4 h-4 text-emerald-400" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-400" />
          )}
          {toast.text}
        </div>
      )}

      {backendError && (
        <div className="mb-5 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm flex flex-wrap items-center justify-between gap-3">
          <div>
            <strong>Servidor Java desconectado:</strong> {backendError}
          </div>
          <button
            type="button"
            onClick={loadMasterData}
            className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-24 text-slate-500 gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-[#3B438D]" />
          Carregando estúdio de artes...
        </div>
      ) : activeTab === "unidades" ? (
        <UnitsManager units={units} templates={templates} onChanged={loadMasterData} />
      ) : activeTab === "profissionais" ? (
        <ProfessionalsManager
          professionals={professionals}
          units={units}
          onChanged={loadMasterData}
        />
      ) : activeTab === "bases" ? (
        <TemplatesManager
          postTypes={postTypes}
          templates={templates}
          elements={elements}
          onChanged={loadMasterData}
        />
      ) : activeTab === "elementos" ? (
        <ElementsLibraryManager elements={elements} onChanged={loadMasterData} />
      ) : (
        <div className="space-y-5">
          {/* Cabeçalho Unificado da Tela "Criar Postagem" + Seletor de Tipo de Post */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 md:p-5 shadow-xs space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3B438D] bg-indigo-50 px-2.5 py-1 rounded-full mb-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  Estúdio de Marketing • Feed & Stories
                </div>
                <h1 className="text-xl md:text-2xl font-bold text-slate-900">
                  Criar Postagem
                </h1>
              </div>

              {selectedPostTypeCode === "AGENDA_SEMANAL" && (
                <button
                  type="button"
                  onClick={handleDownloadBatchZip}
                  disabled={exporting !== null}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition disabled:opacity-50 shadow-xs"
                  title="Gera um arquivo ZIP contendo Feed + Story + Legenda de todas as unidades salvas nesta semana"
                >
                  {exporting === "zip" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Archive className="w-4 h-4" />
                  )}
                  {exporting === "zip" ? "Montando ZIP..." : "Baixar Lote da Semana (ZIP)"}
                </button>
              )}
            </div>

            {/* Seletor de Tipo de Post (carregado dinamicamente do banco!) */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
              <span className="text-xs font-bold text-slate-500 mr-1">O que vamos criar agora?</span>
              {postTypes
                .filter((pt) => pt.active)
                .map((pt) => {
                  const isActive = selectedPostTypeCode === pt.code;
                  return (
                    <button
                      key={pt.code}
                      type="button"
                      onClick={() => setSelectedPostTypeCode(pt.code)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                        isActive
                          ? "bg-[#3B438D] text-white border-[#3B438D] shadow-xs"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {pt.name}
                    </button>
                  );
                })}
              <button
                type="button"
                onClick={() => setActiveTab("bases")}
                className="ml-auto text-xs font-semibold text-[#3B438D] hover:underline"
              >
                + Gerenciar Tipos & Bases
              </button>
            </div>
          </div>

          {selectedPostTypeCode !== "AGENDA_SEMANAL" ? (
            (() => {
              const chosenPt =
                postTypes.find((pt) => pt.code === selectedPostTypeCode) ??
                postTypes.find((pt) => pt.active) ?? {
                  code: selectedPostTypeCode,
                  name: selectedPostTypeCode,
                  description: null,
                  icon: "sparkles",
                  supportsCarousel: true,
                  isSystem: false,
                  sortOrder: 100,
                  active: true,
                };
              return (
                <UniversalPostCreator
                  postType={chosenPt}
                  units={units}
                  selectedUnitId={selectedUnitId}
                  onSelectUnit={setSelectedUnitId}
                  templates={templates}
                  professionals={professionals}
                  elements={elements}
                  onOpenBasesTab={() => setActiveTab("bases")}
                  showToast={showToast}
                />
              );
            })()
          ) : (
            /* Grade Principal: Editor de Agenda Semanal à esquerda + Prévia Viva à direita */
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-7">
              <ScheduleEditorPanel
                units={units}
                selectedUnitId={selectedUnitId}
                onSelectUnit={setSelectedUnitId}
                weekStartDate={weekStartDate}
                onChangeWeekStartDate={setWeekStartDate}
                savedWeeks={savedWeeks}
                templates={templates}
                selectedTemplateId={currentTemplate?.id ?? selectedTemplateId}
                onSelectTemplate={(id) => {
                  setSelectedTemplateId(id);
                  markDirty("immediate");
                }}
                hideEmptyDays={hideEmptyDays}
                onToggleHideEmptyDays={(v) => {
                  setHideEmptyDays(v);
                  markDirty("immediate");
                }}
                feedAspect={feedAspect}
                onChangeFeedAspect={(v) => {
                  setFeedAspect(v);
                  markDirty("immediate");
                }}
                splitMode={splitMode}
                onChangeSplitMode={(v) => {
                  setSplitMode(v);
                  markDirty("immediate");
                }}
                storyLayoutMode={storyLayoutMode}
                onChangeStoryLayoutMode={(v) => {
                  setStoryLayoutMode(v);
                  markDirty("immediate");
                }}
                days={days}
                professionals={professionals}
                onAddEntry={handleAddEntry}
                onUpdateEntry={handleUpdateEntry}
                onMoveEntry={handleMoveEntry}
                onRemoveEntry={handleRemoveEntry}
                onQuickCreateProfessional={handleQuickCreateProfessional}
                onCopyPreviousWeek={handleCopyPreviousWeek}
                onSave={handleSaveSchedule}
                onOpenBasesTab={() => setActiveTab("bases")}
                saving={saving}
                copying={copying}
                dirty={dirty}
              />
            </div>

            {/* Coluna da Prévia em Tempo Real + Exportação + Legenda */}
            <div className="xl:col-span-5 xl:sticky xl:top-5 space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 md:p-5 shadow-xs space-y-4">
                {/* Seletor Feed vs Story */}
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

                {/* Alerta Inteligente de Proteção de Espaço (Overflow -> Divisão automática em 2, 3, 4... quantos posts precisar!) */}
                {layoutPlan.overflowInSinglePost && (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300/80 text-amber-950 text-xs space-y-2">
                    <div className="flex items-start gap-2">
                      <SplitSquareVertical className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold">
                          {layoutPlan.slides.length > 1
                            ? `Agenda dividida automaticamente em ${layoutPlan.slides.length} posts para manter a leitura perfeita!`
                            : "Atenção: muitos atendimentos para caber em 1 único post com boa leitura."}
                        </div>
                        <p className="text-amber-900/80 mt-0.5 leading-relaxed">
                          {layoutPlan.slides.length > 1
                            ? `Os atendimentos ultrapassaram o limite confortável da área da agenda. O sistema dividiu automaticamente em ${layoutPlan.slides.length} partes equilibradas para nada ficar espremido ou cortado.`
                            : "Você forçou 1 post único; o texto foi reduzido ao máximo para não invadir o rodapé. Recomendamos ativar a divisão automática em carrossel."}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pl-6">
                      {splitMode !== "AUTO" && (
                        <button
                          type="button"
                          onClick={() => {
                            setSplitMode("AUTO");
                            markDirty("immediate");
                          }}
                          className="px-2.5 py-1 rounded-lg bg-amber-700 text-white font-semibold hover:bg-amber-800"
                        >
                          Usar Divisão Automática (Carrossel)
                        </button>
                      )}
                      {splitMode !== "SINGLE" && (
                        <button
                          type="button"
                          onClick={() => {
                            setSplitMode("SINGLE");
                            markDirty("immediate");
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100"
                        >
                          Forçar em 1 Post só
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Alternador Parte 1 / Parte 2 / Parte 3... quando dividido em múltiplos posts */}
                {layoutPlan.slides.length > 1 && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {layoutPlan.slides.map((sl, i) => (
                      <button
                        key={sl.partIndex}
                        type="button"
                        onClick={() => setActiveSlideIdx(i)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition border ${
                          activeSlideIdx === i
                            ? "bg-[#238B1E] text-white border-[#238B1E]"
                            : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {sl.partLabel ?? `Parte ${sl.partIndex}/${sl.totalParts}`}
                      </button>
                    ))}
                  </div>
                )}

                {/* Moldura da Prévia Ao Vivo (escala visual limpa mantendo 1080x1350 / 1080x1920 real) */}
                <div ref={previewContainerRef} className="w-full flex flex-col items-center">
                  <div
                    className="rounded-xl overflow-hidden shadow-md border border-slate-200 bg-white"
                    style={{
                      width: `${previewDisplayWidth}px`,
                      height: `${previewDisplayHeight}px`,
                      position: "relative",
                    }}
                  >
                    {currentUnit && currentTemplate && activeSlide && (
                      <div
                        style={{
                          transform: `scale(${previewScale})`,
                          transformOrigin: "top left",
                          width: `${layoutPlan.metrics.width}px`,
                          height: `${layoutPlan.metrics.height}px`,
                        }}
                      >
                        <ScheduleArtCanvas
                          unit={currentUnit}
                          template={currentTemplate}
                          elements={elements}
                          channel={previewChannel}
                          metrics={layoutPlan.metrics}
                          slide={activeSlide}
                          showStorySafeGuides={showStorySafeGuides}
                        />
                      </div>
                    )}
                  </div>

                  {/* Barra de diagnóstico discreta da div-agenda */}
                  {activeSlide && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-500">
                      <span>
                        {layoutPlan.metrics.width} × {layoutPlan.metrics.height} px
                      </span>
                      <span>•</span>
                      <span>
                        {activeSlide.columns === 1 ? "1 coluna" : "2 colunas balanceadas"}
                      </span>
                      <span>•</span>
                      <span>Densidade {Math.round(activeSlide.scale * 100)}%</span>
                      <span>•</span>
                      <span>
                        {layoutPlan.totalItemsCount}{" "}
                        {layoutPlan.totalItemsCount === 1 ? "atendimento" : "atendimentos"}
                      </span>
                    </div>
                  )}
                </div>

                {/* Botões de Download: PNG (1x/2x) + PDF Clicável */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span className="font-semibold">Qualidade do PNG:</span>
                    <div className="inline-flex gap-1">
                      <button
                        type="button"
                        onClick={() => setPngScale(1)}
                        className={`px-2 py-0.5 rounded-md font-semibold ${
                          pngScale === 1
                            ? "bg-slate-800 text-white"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        1x ({layoutPlan.metrics.width}px)
                      </button>
                      <button
                        type="button"
                        onClick={() => setPngScale(2)}
                        className={`px-2 py-0.5 rounded-md font-semibold ${
                          pngScale === 2
                            ? "bg-slate-800 text-white"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        2x HD ({layoutPlan.metrics.width * 2}px)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadPng}
                      disabled={exporting !== null || !currentUnit}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#3B438D] text-white text-xs font-bold hover:bg-[#2d3573] transition disabled:opacity-50"
                    >
                      {exporting === "png" ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      {layoutPlan.slides.length > 1
                        ? `Baixar ${layoutPlan.slides.length} PNGs`
                        : "Baixar PNG"}
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadClickablePdf}
                      disabled={exporting !== null || !currentUnit}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#238B1E] text-white text-xs font-bold hover:bg-[#1a6e16] transition disabled:opacity-50"
                      title="Gera PDF com botões invisíveis clicáveis sobre os WhatsApps e endereço"
                    >
                      {exporting === "pdf" ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <FileText className="w-4 h-4" />
                      )}
                      Baixar PDF Clicável
                    </button>
                  </div>
                </div>
              </div>

              {/* Cartão de Legenda Pronta para Instagram e WhatsApp */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-800">
                    Legenda Pronta (Instagram / WhatsApp)
                  </div>
                  <div className="flex items-center gap-2">
                    {customCaption.trim().length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomCaption("");
                          markDirty("immediate");
                        }}
                        className="text-[11px] text-slate-500 hover:text-slate-800 underline"
                      >
                        Restaurar automática
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleCopyCaption}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 text-[#3B438D] text-xs font-bold hover:bg-indigo-100"
                    >
                      {copiedCaption ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedCaption ? "Copiada!" : "Copiar legenda"}
                    </button>
                  </div>
                </div>
                <textarea
                  value={liveCaption}
                  onChange={(e) => {
                    setCustomCaption(e.target.value);
                    markDirty("debounced");
                  }}
                  rows={6}
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-700 font-mono leading-relaxed focus:outline-none focus:border-[#3B438D]"
                />
              </div>
            </div>
          </div>
          )}
        </div>
      )}

      {/* Dock fora da tela em resolução real (sem CSS scale!) para exportação PNG e PDF pixel-perfect */}
      <div
        aria-hidden="true"
        style={{
          position: "fixed",
          left: "-12000px",
          top: 0,
          pointerEvents: "none",
          zIndex: -1,
        }}
      >
        {currentUnit &&
          currentTemplate &&
          layoutPlan.slides.map((sl, i) => (
            <ScheduleArtCanvas
              key={`export-${previewChannel}-${sl.partIndex}-${layoutPlan.slides.length}`}
              unit={currentUnit}
              template={currentTemplate}
              elements={elements}
              channel={previewChannel}
              metrics={layoutPlan.metrics}
              slide={sl}
              showStorySafeGuides={false}
              canvasRef={(el) => {
                exportSlideRefs.current[i] = el;
              }}
            />
          ))}

        {batchRenderQueue && (
          <ScheduleArtCanvas
            unit={batchRenderQueue.unit}
            template={batchRenderQueue.template}
            elements={elements}
            channel={batchRenderQueue.channel}
            metrics={batchRenderQueue.metrics}
            slide={batchRenderQueue.slide}
            showStorySafeGuides={false}
            canvasRef={batchCanvasRef}
          />
        )}
      </div>
    </SgcShell>
  );
}
