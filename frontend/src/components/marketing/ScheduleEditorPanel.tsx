"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Camera,
  Check,
  Copy,
  History,
  Loader2,
  Plus,
  Save,
  Trash2,
  Upload,
  UserPlus,
} from "lucide-react";
import { marketingApi } from "@/lib/api";
import type {
  DaySchedule,
  FeedAspect,
  MarketingProfessional,
  MarketingTemplate,
  MarketingUnit,
  ServiceItemType,
  SplitMode,
  StoryLayoutMode,
} from "@/lib/types";

interface ScheduleEditorPanelProps {
  units: MarketingUnit[];
  selectedUnitId: string;
  onSelectUnit: (unitId: string) => void;
  weekStartDate: string;
  onChangeWeekStartDate: (date: string) => void;
  savedWeeks: string[];
  templates: MarketingTemplate[];
  selectedTemplateId: string;
  onSelectTemplate: (templateId: string) => void;
  hideEmptyDays: boolean;
  onToggleHideEmptyDays: (v: boolean) => void;
  feedAspect: FeedAspect;
  onChangeFeedAspect: (v: FeedAspect) => void;
  splitMode: SplitMode;
  onChangeSplitMode: (v: SplitMode) => void;
  storyLayoutMode: StoryLayoutMode;
  onChangeStoryLayoutMode: (v: StoryLayoutMode) => void;
  days: DaySchedule[];
  professionals: MarketingProfessional[];
  onAddEntry: (dayOfWeek: number, prof: { professionalId: string | null; professionalName: string; specialty: string }) => void;
  onUpdateEntry: (dayOfWeek: number, index: number, patch: { professionalName?: string; specialty?: string }) => void;
  onMoveEntry: (dayOfWeek: number, index: number, dir: -1 | 1) => void;
  onRemoveEntry: (dayOfWeek: number, index: number) => void;
  onQuickCreateProfessional: (
    itemType: ServiceItemType,
    displayName: string,
    defaultSpecialty: string,
    crm: string | null,
    linkCurrentUnit: boolean,
    photoUrl: string | null
  ) => Promise<MarketingProfessional>;
  onCopyPreviousWeek: () => Promise<void>;
  onSave: () => Promise<void>;
  onOpenBasesTab?: () => void;
  saving: boolean;
  copying: boolean;
  dirty: boolean;
}

function normalizeKey(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function ScheduleEditorPanel({
  units,
  selectedUnitId,
  onSelectUnit,
  weekStartDate,
  onChangeWeekStartDate,
  savedWeeks,
  templates,
  selectedTemplateId,
  onSelectTemplate,
  hideEmptyDays,
  onToggleHideEmptyDays,
  feedAspect,
  onChangeFeedAspect,
  splitMode,
  onChangeSplitMode,
  storyLayoutMode,
  onChangeStoryLayoutMode,
  days,
  professionals,
  onAddEntry,
  onUpdateEntry,
  onMoveEntry,
  onRemoveEntry,
  onQuickCreateProfessional,
  onCopyPreviousWeek,
  onSave,
  onOpenBasesTab,
  saving,
  copying,
  dirty,
}: ScheduleEditorPanelProps) {
  const [selectedProfByDay, setSelectedProfByDay] = useState<Record<number, string>>({});
  const [showQuickProfModal, setShowQuickProfModal] = useState(false);
  const [quickProfTargetDay, setQuickProfTargetDay] = useState<number | null>(null);
  const [quickItemType, setQuickItemType] = useState<ServiceItemType>("CONSULTA");
  const [quickName, setQuickName] = useState("");
  const [quickSpec, setQuickSpec] = useState("");
  const [quickCrm, setQuickCrm] = useState("");
  const [quickPhotoUrl, setQuickPhotoUrl] = useState<string | null>(null);
  const [quickUploadingPhoto, setQuickUploadingPhoto] = useState(false);
  const [quickLinkUnit, setQuickLinkUnit] = useState(true);
  const [quickSaving, setQuickSaving] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickOpenSeq, setQuickOpenSeq] = useState(0);
  const [highlightedDay, setHighlightedDay] = useState<number | null>(null);
  const quickFormRef = useRef<HTMLFormElement | null>(null);
  const quickNameInputRef = useRef<HTMLInputElement | null>(null);
  const quickPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const dayCardRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    if (showQuickProfModal) {
      requestAnimationFrame(() => {
        quickFormRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        quickNameInputRef.current?.focus({ preventScroll: true });
      });
    }
  }, [showQuickProfModal, quickProfTargetDay, quickOpenSeq]);

  const openQuickModalForDay = (dayOfWeek: number | null) => {
    setQuickError(null);
    setQuickItemType("CONSULTA");
    setQuickProfTargetDay(dayOfWeek);
    setShowQuickProfModal(true);
    setQuickOpenSeq((n) => n + 1);
  };

  const scrollBackToDay = (targetDay: number | null) => {
    if (targetDay === null) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        dayCardRefs.current[targetDay]?.scrollIntoView({ behavior: "smooth", block: "center" });
        setHighlightedDay(targetDay);
        setTimeout(() => {
          setHighlightedDay((curr) => (curr === targetDay ? null : curr));
        }, 1600);
      });
    });
  };

  // Profissionais, exames e serviços que atendem na unidade selecionada aparecem separados em grupos claros!
  const activeForUnit = professionals.filter(
    (p) => p.active && (p.unitIds.length === 0 || p.unitIds.includes(selectedUnitId))
  );
  const unitConsultas = activeForUnit.filter((p) => (p.itemType || "CONSULTA") === "CONSULTA");
  const unitExamsAndServices = activeForUnit.filter(
    (p) => (p.itemType || "CONSULTA") !== "CONSULTA"
  );
  const otherProfessionals = professionals.filter(
    (p) => p.active && p.unitIds.length > 0 && !p.unitIds.includes(selectedUnitId)
  );

  const formatOptionLabel = (p: MarketingProfessional): string => {
    const pType = p.itemType || "CONSULTA";
    const prefix = pType === "EXAME" ? "[Exame] " : pType === "SERVICO" ? "[Serviço] " : "";
    const hasName = Boolean(p.displayName && p.displayName.trim());
    if (pType === "CONSULTA") {
      return `${p.displayName} — ${p.defaultSpecialty}`;
    }
    return hasName
      ? `${prefix}${p.defaultSpecialty} — ${p.displayName}`
      : `${prefix}${p.defaultSpecialty}`;
  };

  const isProfessionalInDay = (day: DaySchedule, prof: MarketingProfessional): boolean => {
    const pName = normalizeKey(prof.displayName || "");
    const pSpec = normalizeKey(prof.defaultSpecialty);
    return day.items.some(
      (item) =>
        (item.professionalId && item.professionalId === prof.id) ||
        (normalizeKey(item.professionalName || "") === pName &&
          normalizeKey(item.specialty) === pSpec)
    );
  };

  const handleAddSelectedProf = (dayOfWeek: number) => {
    const profId = selectedProfByDay[dayOfWeek];
    if (!profId) return;
    const found = professionals.find((p) => p.id === profId);
    if (!found) return;
    onAddEntry(dayOfWeek, {
      professionalId: found.id,
      professionalName: found.displayName || "",
      specialty: found.defaultSpecialty,
    });
    setSelectedProfByDay((prev) => ({ ...prev, [dayOfWeek]: "" }));
  };

  const handleQuickPhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQuickUploadingPhoto(true);
    setQuickError(null);
    try {
      const uploaded = await marketingApi.uploadImage(file);
      setQuickPhotoUrl(uploaded.url);
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : "Erro ao enviar foto.");
    } finally {
      setQuickUploadingPhoto(false);
      if (quickPhotoInputRef.current) quickPhotoInputRef.current.value = "";
    }
  };

  const handleQuickCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickError(null);
    if (!quickSpec.trim()) {
      setQuickError(
        quickItemType === "EXAME"
          ? "Informe o nome do exame."
          : quickItemType === "SERVICO"
          ? "Informe o nome do serviço / setor."
          : "Informe a especialidade."
      );
      return;
    }
    if (quickItemType === "CONSULTA" && !quickName.trim()) {
      setQuickError(
        "Para Consulta, informe o nome do profissional. Se não tiver médico fixo, selecione Exame ou Serviço."
      );
      return;
    }

    const duplicate = professionals.find(
      (p) =>
        normalizeKey(p.displayName || "") === normalizeKey(quickName) &&
        normalizeKey(p.defaultSpecialty) === normalizeKey(quickSpec)
    );
    if (duplicate) {
      const dupLabel = duplicate.displayName?.trim()
        ? `${duplicate.displayName} — ${duplicate.defaultSpecialty}`
        : duplicate.defaultSpecialty;
      setQuickError(
        duplicate.active
          ? `Já existe "${dupLabel}" cadastrado! Selecione direto na lista do dia.`
          : `Já existe "${dupLabel}" inativo na aba Profissionais & Serviços. Reative-o por lá.`
      );
      return;
    }

    setQuickSaving(true);
    try {
      const created = await onQuickCreateProfessional(
        quickItemType,
        quickName.trim(),
        quickSpec.trim(),
        quickCrm.trim() || null,
        quickLinkUnit,
        quickPhotoUrl
      );
      const returnDay = quickProfTargetDay;
      if (returnDay !== null) {
        onAddEntry(returnDay, {
          professionalId: created.id,
          professionalName: created.displayName || "",
          specialty: created.defaultSpecialty,
        });
      }
      setQuickName("");
      setQuickSpec("");
      setQuickCrm("");
      setQuickPhotoUrl(null);
      setQuickError(null);
      setShowQuickProfModal(false);
      setQuickProfTargetDay(null);
      scrollBackToDay(returnDay);
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : "Erro ao cadastrar.");
    } finally {
      setQuickSaving(false);
    }
  };

  const firstDay = days[0];
  const lastDay = days[5];

  return (
    <div className="space-y-4">
      {/* Cartão de Seleção da Semana, Unidade e Controles Rápidos */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 md:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#3B438D]" />
              Montagem da Agenda Semanal
            </h2>
            {firstDay && lastDay && (
              <p className="text-xs text-slate-500 mt-0.5">
                Datas calculadas automaticamente: <strong>{firstDay.dateLabel}</strong> (Segunda) até{" "}
                <strong>{lastDay.dateLabel}</strong> (Sábado)
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCopyPreviousWeek}
              disabled={copying}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              title="Puxa os médicos da semana anterior desta unidade para você só ajustar o que mudou"
            >
              <Copy className="w-3.5 h-3.5" />
              {copying ? "Copiando..." : "Copiar semana anterior"}
            </button>

            <button
              type="button"
              onClick={onSave}
              disabled={saving}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white transition shadow-xs disabled:opacity-70 ${
                dirty ? "bg-[#238B1E] hover:bg-[#1b7017]" : "bg-[#3B438D] hover:bg-[#2d3573]"
              }`}
              title="A agenda já salva sozinha automaticamente a cada alteração; clique se quiser forçar o salvamento agora"
            >
              {saving ? (
                "Salvando..."
              ) : dirty ? (
                <>
                  <Save className="w-3.5 h-3.5" />
                  Salvando em instantes...
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Salvo automaticamente
                </>
              )}
            </button>
          </div>
        </div>

        {/* Unidade + Data da Segunda-feira + Histórico */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Unidade</label>
            <select
              value={selectedUnitId}
              onChange={(e) => onSelectUnit(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-medium bg-white focus:outline-none focus:ring-2 focus:ring-[#3B438D]/30"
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
              Semana (qualquer data — ajusta para Segunda)
            </label>
            <div className="flex gap-2">
              <input
                type="date"
                value={weekStartDate}
                onChange={(e) => e.target.value && onChangeWeekStartDate(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#3B438D]/30"
              />
              {savedWeeks.length > 0 && (
                <select
                  value=""
                  onChange={(e) => e.target.value && onChangeWeekStartDate(e.target.value)}
                  className="px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-slate-50 text-slate-700"
                  title="Abrir uma semana já salva"
                >
                  <option value="">Histórico ({savedWeeks.length})</option>
                  {savedWeeks.map((d) => (
                    <option key={d} value={d}>
                      {d.split("-").reverse().join("/")}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        </div>

        {/* Opções da Arte (Base, Feed 3:4 vs 4:5, Divisão de Posts, Story 1 vs 2 colunas) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-semibold text-slate-500">Base do Post</label>
              {onOpenBasesTab && (
                <button
                  type="button"
                  onClick={onOpenBasesTab}
                  className="text-[10px] font-bold text-[#3B438D] hover:underline"
                >
                  Abrir Estúdio
                </button>
              )}
            </div>
            <select
              value={selectedTemplateId}
              onChange={(e) => onSelectTemplate(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-slate-50"
            >
              {templates
                .filter((t) => t.active && t.postType === "AGENDA_SEMANAL")
                .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name))
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {t.isDefault ? " (Padrão)" : ""}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Tamanho Feed</label>
            <select
              value={feedAspect}
              onChange={(e) => onChangeFeedAspect(e.target.value as FeedAspect)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-slate-50"
            >
              <option value="PORTRAIT_4_5">1080 × 1350 (4:5 Instagram — Padrão)</option>
              <option value="PORTRAIT_3_4">1080 × 1440 (3:4 Alternativo)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Proteção de Espaço
            </label>
            <select
              value={splitMode}
              onChange={(e) => onChangeSplitMode(e.target.value as SplitMode)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-slate-50"
            >
              <option value="AUTO">Automático (divide em quantos precisar)</option>
              <option value="SPLIT_2">Sempre Carrossel (2 ou mais posts)</option>
              <option value="SINGLE">Forçar 1 Post único</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Colunas no Story
            </label>
            <select
              value={storyLayoutMode}
              onChange={(e) => onChangeStoryLayoutMode(e.target.value as StoryLayoutMode)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-slate-50"
            >
              <option value="AUTO">Automático (1 ou 2 cols)</option>
              <option value="ONE_COLUMN">Sempre 1 coluna</option>
              <option value="TWO_COLUMNS">Sempre 2 colunas</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={hideEmptyDays}
              onChange={(e) => onToggleHideEmptyDays(e.target.checked)}
              className="w-4 h-4 accent-[#3B438D]"
            />
            Ocultar automaticamente dias sem atendimentos na arte
          </label>

          <button
            type="button"
            onClick={() => openQuickModalForDay(null)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3B438D] hover:underline"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Cadastro rápido (médico / exame / serviço)
          </button>
        </div>
      </div>

      {/* Modal Rápido de Cadastro (Consulta, Exame ou Serviço — sem perder a edição atual!) */}
      {showQuickProfModal && (
        <form
          ref={quickFormRef}
          onSubmit={handleQuickCreateSubmit}
          className="scroll-mt-6 bg-indigo-50/80 border-2 border-[#3B438D]/30 rounded-2xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="text-sm font-bold text-[#3B438D] flex items-center gap-1.5">
              <UserPlus className="w-4 h-4" />
              Cadastro Rápido
              {quickProfTargetDay && (
                <span className="text-xs font-normal text-slate-600">
                  (já adiciona em {days.find((d) => d.dayOfWeek === quickProfTargetDay)?.weekday})
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                const returnDay = quickProfTargetDay;
                setQuickError(null);
                setShowQuickProfModal(false);
                setQuickProfTargetDay(null);
                scrollBackToDay(returnDay);
              }}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Fechar
            </button>
          </div>

          {/* 3 botõezinhos de Tipo: Consulta | Exame | Serviço */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-600 mr-1">Tipo:</span>
            {(
              [
                ["CONSULTA", "Consulta"],
                ["EXAME", "Exame"],
                ["SERVICO", "Serviço"],
              ] as const
            ).map(([t, label]) => (
              <button
                key={t}
                type="button"
                onClick={() => setQuickItemType(t)}
                className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                  quickItemType === t
                    ? "bg-[#3B438D] text-white border-[#3B438D]"
                    : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {quickError && (
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              {quickError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {quickItemType === "CONSULTA" ? (
              <>
                <input
                  ref={quickNameInputRef}
                  type="text"
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder="Nome do profissional (ex.: Dr. Fulano)"
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                  required
                />
                <input
                  type="text"
                  value={quickSpec}
                  onChange={(e) => setQuickSpec(e.target.value)}
                  placeholder="Especialidade (ex.: Pediatria)"
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                  required
                />
              </>
            ) : (
              <>
                <input
                  ref={quickNameInputRef}
                  type="text"
                  value={quickSpec}
                  onChange={(e) => setQuickSpec(e.target.value)}
                  placeholder={
                    quickItemType === "EXAME"
                      ? "Nome do exame (ex.: Ultrassom)"
                      : "Nome do serviço (ex.: Medicina do Trabalho)"
                  }
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                  required
                />
                <input
                  type="text"
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder="Profissional (opcional)"
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                />
              </>
            )}
            <input
              type="text"
              value={quickCrm}
              onChange={(e) => setQuickCrm(e.target.value)}
              placeholder="Registro Profissional (opcional)"
              maxLength={60}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={quickLinkUnit}
                  onChange={(e) => setQuickLinkUnit(e.target.checked)}
                  className="w-3.5 h-3.5 accent-[#3B438D]"
                />
                Vincular à unidade selecionada
              </label>
              <input
                ref={quickPhotoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleQuickPhotoSelected}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => quickPhotoInputRef.current?.click()}
                disabled={quickUploadingPhoto}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-xs font-semibold text-[#3B438D] hover:bg-indigo-100/60"
              >
                {quickUploadingPhoto ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : quickPhotoUrl ? (
                  <Camera className="w-3.5 h-3.5 text-[#238B1E]" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                {quickUploadingPhoto
                  ? "Enviando..."
                  : quickPhotoUrl
                  ? "Foto anexada ✓ (trocar)"
                  : "Anexar foto (opcional)"}
              </button>
              {quickPhotoUrl && (
                <button
                  type="button"
                  onClick={() => setQuickPhotoUrl(null)}
                  className="text-[11px] text-red-600 hover:underline"
                >
                  Remover foto
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={quickSaving}
              className="px-3.5 py-1.5 rounded-xl bg-[#238B1E] text-white text-xs font-bold hover:bg-[#1b7017] disabled:opacity-50"
            >
              {quickSaving ? "Salvando..." : "Salvar e Usar"}
            </button>
          </div>
        </form>
      )}

      {/* Cards dos 6 Dias da Semana (Segunda a Sábado) */}
      <div className="space-y-3">
        {days.map((day) => (
          <div
            key={day.dayOfWeek}
            ref={(el) => {
              dayCardRefs.current[day.dayOfWeek] = el;
            }}
            className={`scroll-mt-6 bg-white rounded-2xl border shadow-xs overflow-hidden transition-all duration-300 ${
              highlightedDay === day.dayOfWeek
                ? "border-[#238B1E] ring-2 ring-[#238B1E]/35"
                : "border-slate-200/80"
            }`}
          >
            {/* Cabeçalho do Dia */}
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#3B438D] text-white text-xs font-bold border border-dashed border-[#238B1E]">
                  {day.weekday} | {day.dateLabel}
                </span>
                <span className="text-xs text-slate-500">
                  {day.items.length === 0
                    ? "Sem atendimentos"
                    : `${day.items.length} ${day.items.length === 1 ? "item" : "itens"}`}
                </span>
              </div>

              {/* Barra de inclusão rápida no dia */}
              <div className="flex items-center gap-1.5 flex-1 sm:flex-initial justify-end">
                <select
                  value={selectedProfByDay[day.dayOfWeek] || ""}
                  onChange={(e) =>
                    setSelectedProfByDay((prev) => ({ ...prev, [day.dayOfWeek]: e.target.value }))
                  }
                  className="max-w-[240px] w-full sm:w-60 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="">+ Escolher médico, exame ou serviço...</option>
                  {unitConsultas.length > 0 && (
                    <optgroup label="Profissionais (desta unidade)">
                      {unitConsultas.map((p) => {
                        const alreadyInDay = isProfessionalInDay(day, p);
                        return (
                          <option key={p.id} value={p.id} disabled={alreadyInDay}>
                            {formatOptionLabel(p)}
                            {alreadyInDay ? " (já neste dia ✓)" : ""}
                          </option>
                        );
                      })}
                    </optgroup>
                  )}
                  {unitExamsAndServices.length > 0 && (
                    <optgroup label="Exames e Serviços (desta unidade)">
                      {unitExamsAndServices.map((p) => {
                        const alreadyInDay = isProfessionalInDay(day, p);
                        return (
                          <option key={p.id} value={p.id} disabled={alreadyInDay}>
                            {formatOptionLabel(p)}
                            {alreadyInDay ? " (já neste dia ✓)" : ""}
                          </option>
                        );
                      })}
                    </optgroup>
                  )}
                  {otherProfessionals.length > 0 && (
                    <optgroup label="Outros cadastrados (outras unidades)">
                      {otherProfessionals.map((p) => {
                        const alreadyInDay = isProfessionalInDay(day, p);
                        return (
                          <option key={p.id} value={p.id} disabled={alreadyInDay}>
                            {formatOptionLabel(p)}
                            {alreadyInDay ? " (já neste dia ✓)" : ""}
                          </option>
                        );
                      })}
                    </optgroup>
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => handleAddSelectedProf(day.dayOfWeek)}
                  disabled={!selectedProfByDay[day.dayOfWeek]}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#3B438D] text-white text-xs font-semibold hover:bg-[#2f3674] disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar
                </button>
                <button
                  type="button"
                  onClick={() => openQuickModalForDay(day.dayOfWeek)}
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                  title="Cadastrar novo profissional e já incluir neste dia"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Itens do Dia */}
            {day.items.length > 0 && (
              <div className="divide-y divide-slate-100">
                {day.items.map((item, idx) => (
                  <div
                    key={item.id ?? `${day.dayOfWeek}-${idx}`}
                    className="px-4 py-2.5 flex flex-wrap items-center gap-2 hover:bg-slate-50/50"
                  >
                    <span className="text-[#3B438D] text-xs font-bold select-none">◆</span>
                    <input
                      type="text"
                      value={item.specialty}
                      onChange={(e) =>
                        onUpdateEntry(day.dayOfWeek, idx, { specialty: e.target.value })
                      }
                      className="flex-1 min-w-[150px] px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold text-slate-900 focus:border-[#3B438D] focus:outline-none"
                      aria-label="Especialidade, exame ou serviço"
                    />
                    <input
                      type="text"
                      value={item.professionalName}
                      onChange={(e) =>
                        onUpdateEntry(day.dayOfWeek, idx, { professionalName: e.target.value })
                      }
                      placeholder="Sem profissional (opcional)"
                      className="w-40 px-2.5 py-1 rounded-lg border border-slate-200 text-xs text-slate-700 placeholder:text-slate-400 focus:border-[#3B438D] focus:outline-none"
                      aria-label="Nome do profissional (opcional)"
                    />
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onMoveEntry(day.dayOfWeek, idx, -1)}
                        disabled={idx === 0}
                        className="p-1 rounded-md text-slate-400 hover:bg-slate-100 disabled:opacity-25"
                        title="Mover para cima"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMoveEntry(day.dayOfWeek, idx, 1)}
                        disabled={idx === day.items.length - 1}
                        className="p-1 rounded-md text-slate-400 hover:bg-slate-100 disabled:opacity-25"
                        title="Mover para baixo"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveEntry(day.dayOfWeek, idx)}
                        className="p-1 rounded-md text-red-500 hover:bg-red-50"
                        title="Remover deste dia"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Nota rápida sobre histórico */}
      <div className="text-[11px] text-slate-500 flex items-center gap-1.5 px-1">
        <History className="w-3.5 h-3.5" />
        Todas as semanas salvas ficam registradas no banco para consulta ou cópia na semana seguinte.
      </div>
    </div>
  );
}
