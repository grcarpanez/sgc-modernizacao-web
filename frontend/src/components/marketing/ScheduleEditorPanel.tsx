"use client";

import React, { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Check,
  Copy,
  History,
  Plus,
  Save,
  Trash2,
  UserPlus,
} from "lucide-react";
import type {
  DaySchedule,
  FeedAspect,
  MarketingProfessional,
  MarketingTemplate,
  MarketingUnit,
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
  onQuickCreateProfessional: (displayName: string, defaultSpecialty: string, linkCurrentUnit: boolean) => Promise<MarketingProfessional>;
  onCopyPreviousWeek: () => Promise<void>;
  onSave: () => Promise<void>;
  saving: boolean;
  copying: boolean;
  dirty: boolean;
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
  saving,
  copying,
  dirty,
}: ScheduleEditorPanelProps) {
  const [selectedProfByDay, setSelectedProfByDay] = useState<Record<number, string>>({});
  const [showQuickProfModal, setShowQuickProfModal] = useState(false);
  const [quickProfTargetDay, setQuickProfTargetDay] = useState<number | null>(null);
  const [quickName, setQuickName] = useState("");
  const [quickSpec, setQuickSpec] = useState("");
  const [quickLinkUnit, setQuickLinkUnit] = useState(true);
  const [quickSaving, setQuickSaving] = useState(false);

  // Profissionais que costumam atender na unidade selecionada aparecem primeiro!
  const unitProfessionals = professionals.filter(
    (p) => p.active && (p.unitIds.length === 0 || p.unitIds.includes(selectedUnitId))
  );
  const otherProfessionals = professionals.filter(
    (p) => p.active && p.unitIds.length > 0 && !p.unitIds.includes(selectedUnitId)
  );

  const handleAddSelectedProf = (dayOfWeek: number) => {
    const profId = selectedProfByDay[dayOfWeek];
    if (!profId) return;
    const found = professionals.find((p) => p.id === profId);
    if (!found) return;
    onAddEntry(dayOfWeek, {
      professionalId: found.id,
      professionalName: found.displayName,
      specialty: found.defaultSpecialty,
    });
    setSelectedProfByDay((prev) => ({ ...prev, [dayOfWeek]: "" }));
  };

  const handleQuickCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickName.trim() || !quickSpec.trim()) return;
    setQuickSaving(true);
    try {
      const created = await onQuickCreateProfessional(
        quickName.trim(),
        quickSpec.trim(),
        quickLinkUnit
      );
      if (quickProfTargetDay !== null) {
        onAddEntry(quickProfTargetDay, {
          professionalId: created.id,
          professionalName: created.displayName,
          specialty: created.defaultSpecialty,
        });
      }
      setQuickName("");
      setQuickSpec("");
      setShowQuickProfModal(false);
      setQuickProfTargetDay(null);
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
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white transition shadow-xs disabled:opacity-50 ${
                dirty ? "bg-[#238B1E] hover:bg-[#1b7017]" : "bg-[#3B438D] hover:bg-[#2d3573]"
              }`}
            >
              {saving ? (
                "Salvando..."
              ) : dirty ? (
                <>
                  <Save className="w-3.5 h-3.5" />
                  Salvar Alterações
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Salvo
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
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Base do Post</label>
            <select
              value={selectedTemplateId}
              onChange={(e) => onSelectTemplate(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-slate-50"
            >
              {templates
                .filter((t) => t.active && t.postType === "AGENDA_SEMANAL")
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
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
              <option value="PORTRAIT_3_4">1080 × 1440 (3:4 Canva)</option>
              <option value="PORTRAIT_4_5">1080 × 1350 (4:5 Clássico)</option>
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
              <option value="AUTO">Automático (divide se lotar)</option>
              <option value="SPLIT_2">Sempre 2 Posts (Carrossel)</option>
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
            onClick={() => {
              setQuickProfTargetDay(null);
              setShowQuickProfModal(true);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3B438D] hover:underline"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Cadastrar médico rápido
          </button>
        </div>
      </div>

      {/* Modal Rápido de Cadastro de Profissional (sem perder a edição atual!) */}
      {showQuickProfModal && (
        <form
          onSubmit={handleQuickCreateSubmit}
          className="bg-indigo-50/80 border-2 border-[#3B438D]/30 rounded-2xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="text-sm font-bold text-[#3B438D] flex items-center gap-1.5">
              <UserPlus className="w-4 h-4" />
              Cadastro Rápido de Profissional
              {quickProfTargetDay && (
                <span className="text-xs font-normal text-slate-600">
                  (já adiciona em {days.find((d) => d.dayOfWeek === quickProfTargetDay)?.weekday})
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowQuickProfModal(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Fechar
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={quickName}
              onChange={(e) => setQuickName(e.target.value)}
              placeholder="Nome na arte (ex.: Dra. Beatriz)"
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
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={quickLinkUnit}
                onChange={(e) => setQuickLinkUnit(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#3B438D]"
              />
              Vincular à unidade selecionada
            </label>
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
            className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden"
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
                    : `${day.items.length} ${day.items.length === 1 ? "profissional" : "profissionais"}`}
                </span>
              </div>

              {/* Barra de inclusão rápida no dia */}
              <div className="flex items-center gap-1.5 flex-1 sm:flex-initial justify-end">
                <select
                  value={selectedProfByDay[day.dayOfWeek] || ""}
                  onChange={(e) =>
                    setSelectedProfByDay((prev) => ({ ...prev, [day.dayOfWeek]: e.target.value }))
                  }
                  className="max-w-[230px] w-full sm:w-56 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="">+ Escolher profissional...</option>
                  {unitProfessionals.length > 0 && (
                    <optgroup label="Atendem nesta unidade">
                      {unitProfessionals.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.displayName} — {p.defaultSpecialty}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {otherProfessionals.length > 0 && (
                    <optgroup label="Outros profissionais cadastrados">
                      {otherProfessionals.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.displayName} — {p.defaultSpecialty}
                        </option>
                      ))}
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
                  onClick={() => {
                    setQuickProfTargetDay(day.dayOfWeek);
                    setShowQuickProfModal(true);
                  }}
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
                      aria-label="Especialidade"
                    />
                    <input
                      type="text"
                      value={item.professionalName}
                      onChange={(e) =>
                        onUpdateEntry(day.dayOfWeek, idx, { professionalName: e.target.value })
                      }
                      className="w-40 px-2.5 py-1 rounded-lg border border-slate-200 text-xs text-slate-700 focus:border-[#3B438D] focus:outline-none"
                      aria-label="Nome do profissional"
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
