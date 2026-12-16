"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  Briefcase,
  Building2,
  Camera,
  Check,
  Loader2,
  Pencil,
  Plus,
  Search,
  Stethoscope,
  Trash2,
  Upload,
  User,
  Users,
  X,
} from "lucide-react";
import { marketingApi } from "@/lib/api";
import type { MarketingProfessional, MarketingUnit, ServiceItemType } from "@/lib/types";

const ITEM_TYPE_META: Record<
  ServiceItemType,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  CONSULTA: {
    label: "Consulta (Profissional)",
    shortLabel: "Consulta",
    badgeClass: "bg-indigo-50 text-[#3B438D] border-indigo-200",
  },
  EXAME: {
    label: "Exame (ex.: Ultrassom)",
    shortLabel: "Exame",
    badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
  },
  SERVICO: {
    label: "Serviço / Setor",
    shortLabel: "Serviço",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
};

interface ProfessionalsManagerProps {
  professionals: MarketingProfessional[];
  units: MarketingUnit[];
  onChanged: () => Promise<void>;
}

function normalizeKey(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function ProfessionalsManager({
  professionals,
  units,
  onChanged,
}: ProfessionalsManagerProps) {
  const [search, setSearch] = useState("");
  const [unitFilter, setUnitFilter] = useState<string>("ALL");
  const [typeFilter, setTypeFilter] = useState<"ALL" | ServiceItemType>("ALL");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [lastEditedId, setLastEditedId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [itemType, setItemType] = useState<ServiceItemType>("CONSULTA");
  const [displayName, setDisplayName] = useState("");
  const [defaultSpecialty, setDefaultSpecialty] = useState("");
  const [crm, setCrm] = useState("");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>([]);
  const [active, setActive] = useState(true);
  const formRef = useRef<HTMLFormElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const scrollBackToRow = (id: string | null) => {
    if (!id) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        rowRefs.current[id]?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });
  };

  useEffect(() => {
    if (isCreating || editingId) {
      requestAnimationFrame(() => {
        formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        nameInputRef.current?.focus({ preventScroll: true });
      });
    }
  }, [isCreating, editingId]);

  const unitMap = new Map(units.map((u) => [u.id, u.shortName]));

  const openCreate = () => {
    setEditingId(null);
    setIsCreating(true);
    setError(null);
    setItemType("CONSULTA");
    setDisplayName("");
    setDefaultSpecialty("");
    setCrm("");
    setPhotoUrl(null);
    setSelectedUnitIds([]);
    setActive(true);
  };

  const openEdit = (p: MarketingProfessional) => {
    setIsCreating(false);
    setEditingId(p.id);
    setError(null);
    setItemType(p.itemType || "CONSULTA");
    setDisplayName(p.displayName || "");
    setDefaultSpecialty(p.defaultSpecialty);
    setCrm(p.crm ?? "");
    setPhotoUrl(p.photoUrl ?? null);
    setSelectedUnitIds([...p.unitIds]);
    setActive(p.active);
  };

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setError(null);
    try {
      const uploaded = await marketingApi.uploadImage(file);
      setPhotoUrl(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao enviar a foto do profissional.");
    } finally {
      setUploadingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = "";
    }
  };

  const closeForm = (returnToId?: string | null) => {
    const targetId = returnToId !== undefined ? returnToId : editingId;
    setIsCreating(false);
    setEditingId(null);
    setError(null);
    scrollBackToRow(targetId);
  };

  const toggleUnit = (unitId: string) => {
    setSelectedUnitIds((prev) =>
      prev.includes(unitId) ? prev.filter((id) => id !== unitId) : [...prev, unitId]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!defaultSpecialty.trim()) {
      setError(
        itemType === "EXAME"
          ? "Informe o nome do exame (ex.: Ultrassom)."
          : itemType === "SERVICO"
          ? "Informe o nome do serviço ou setor (ex.: Medicina do Trabalho)."
          : "Informe a especialidade padrão."
      );
      return;
    }
    if (itemType === "CONSULTA" && !displayName.trim()) {
      setError(
        "Para Consultas, informe o nome do profissional. Se não houver médico definido, escolha Exame ou Serviço."
      );
      return;
    }

    const duplicate = professionals.find(
      (p) =>
        p.id !== editingId &&
        normalizeKey(p.displayName || "") === normalizeKey(displayName) &&
        normalizeKey(p.defaultSpecialty) === normalizeKey(defaultSpecialty)
    );
    if (duplicate) {
      const dupLabel = duplicate.displayName?.trim()
        ? `${duplicate.displayName} — ${duplicate.defaultSpecialty}`
        : duplicate.defaultSpecialty;
      setError(
        duplicate.active
          ? `Já existe um cadastro igual: "${dupLabel}".`
          : `Já existe um cadastro inativo igual ("${dupLabel}"). Edite o registro dele na lista para reativá-lo.`
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        itemType,
        displayName: displayName.trim(),
        defaultSpecialty: defaultSpecialty.trim(),
        crm: crm.trim() || null,
        photoUrl,
        unitIds: selectedUnitIds,
        active,
      };
      let savedId = editingId;
      if (editingId) {
        const updated = await marketingApi.updateProfessional(editingId, payload);
        savedId = updated.id;
      } else {
        const created = await marketingApi.createProfessional(payload);
        savedId = created.id;
      }
      await onChanged();
      setLastEditedId(savedId);
      closeForm(savedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar profissional.");
    } finally {
      setSaving(false);
    }
  };

  const activeUnits = units.filter((u) => u.active);
  const hasActiveFilters =
    search.trim().length > 0 || unitFilter !== "ALL" || typeFilter !== "ALL";

  const clearFilters = () => {
    setSearch("");
    setUnitFilter("ALL");
    setTypeFilter("ALL");
  };

  const filtered = professionals.filter((p) => {
    const pType = p.itemType || "CONSULTA";
    if (typeFilter !== "ALL" && pType !== typeFilter) return false;

    if (unitFilter === "GLOBAL_ONLY") {
      if (p.unitIds.length > 0) return false;
    } else if (unitFilter !== "ALL") {
      // Quem atende em "Todas as unidades" (unitIds vazio) também atende na unidade selecionada!
      if (p.unitIds.length > 0 && !p.unitIds.includes(unitFilter)) return false;
    }

    const q = normalizeKey(search);
    if (!q) return true;
    return (
      normalizeKey(p.displayName || "").includes(q) ||
      normalizeKey(p.defaultSpecialty).includes(q) ||
      normalizeKey(p.crm || "").includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-[#3B438D]" />
            Profissionais, Exames e Serviços (Temporário)
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Cadastre profissionais de consultas, <strong>exames</strong> (ex.: Ultrassom) e{" "}
            <strong>serviços sem médico fixo</strong> (ex.: Medicina do Trabalho) exatamente como
            devem aparecer na arte.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3B438D] text-white text-sm font-semibold hover:bg-[#2f3674] transition"
        >
          <Plus className="w-4 h-4" />
          Novo Cadastro
        </button>
      </div>

      {(isCreating || editingId) && (
        <form
          ref={formRef}
          onSubmit={handleSave}
          className="scroll-mt-6 bg-white p-6 rounded-2xl border-2 border-[#3B438D]/35 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900">
              {editingId ? "Editar Cadastro" : "Novo Cadastro (Profissional, Exame ou Serviço)"}
            </h2>
            <button
              type="button"
              onClick={() => closeForm()}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}

          {/* Seletor de Tipo: Consulta | Exame | Serviço */}
          <div>
            <div className="text-xs font-semibold text-slate-700 mb-2">Tipo de Atendimento</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(["CONSULTA", "EXAME", "SERVICO"] as ServiceItemType[]).map((t) => {
                const selected = itemType === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setItemType(t)}
                    className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition ${
                      selected
                        ? "bg-[#3B438D] text-white border-[#3B438D] shadow-xs"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {t === "CONSULTA" ? (
                      <Stethoscope className="w-4 h-4" />
                    ) : t === "EXAME" ? (
                      <Activity className="w-4 h-4" />
                    ) : (
                      <Briefcase className="w-4 h-4" />
                    )}
                    {ITEM_TYPE_META[t].label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Foto do Profissional (para posts de destaque e carrosséis com foto do médico) */}
          <div className="flex flex-wrap items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="w-20 h-20 rounded-2xl border-2 border-dashed border-slate-300 bg-white overflow-hidden flex items-center justify-center shrink-0 shadow-2xs">
              {photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photoUrl}
                  alt={displayName || "Foto do profissional"}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <Camera className="w-7 h-7 text-slate-300" />
              )}
            </div>
            <div className="flex-1 min-w-[220px] space-y-1.5">
              <div className="text-xs font-bold text-slate-800">
                Foto do Profissional (opcional)
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Usada para puxar automaticamente o retrato do médico em postagens de destaque e
                carrosséis. Fotos em PNG com fundo transparente ou boa iluminação ficam ótimas!
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handlePhotoSelected}
                  className="hidden"
                />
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
                    ? "Enviando foto..."
                    : photoUrl
                    ? "Trocar foto"
                    : "Enviar foto (PNG / JPG)"}
                </button>
                {photoUrl && (
                  <button
                    type="button"
                    onClick={() => setPhotoUrl(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remover foto
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {itemType === "EXAME"
                  ? "Nome do Exame na Arte *"
                  : itemType === "SERVICO"
                  ? "Nome do Serviço / Setor na Arte *"
                  : "Especialidade Padrão (com acentos) *"}
              </label>
              <input
                ref={itemType !== "CONSULTA" ? nameInputRef : undefined}
                type="text"
                value={defaultSpecialty}
                onChange={(e) => setDefaultSpecialty(e.target.value)}
                placeholder={
                  itemType === "EXAME"
                    ? "Ex.: Ultrassom, Eletrocardiograma"
                    : itemType === "SERVICO"
                    ? "Ex.: Medicina do Trabalho, Coleta Laboratorial"
                    : "Ex.: Psicologia, Pós-graduado em Gastroenterologia"
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {itemType === "CONSULTA"
                  ? "Nome do Profissional na Arte *"
                  : "Profissional ou Subtítulo (opcional)"}
              </label>
              <input
                ref={itemType === "CONSULTA" ? nameInputRef : undefined}
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={
                  itemType === "CONSULTA"
                    ? "Ex.: Dr. Valmir, Nádia, Dra. Juliana"
                    : "Opcional (deixe vazio p/ 1 linha)"
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                required={itemType === "CONSULTA"}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Registro Profissional (opcional)
              </label>
              <input
                type="text"
                value={crm}
                onChange={(e) => setCrm(e.target.value)}
                placeholder="Ex.: CRM-MG 12345, CRO, CRP"
                maxLength={60}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-700 mb-2">
              Unidades onde costuma atender (deixe tudo desmarcado para aparecer em todas as unidades)
            </div>
            <div className="flex flex-wrap gap-2">
              {units
                .filter((u) => u.active)
                .map((u) => {
                  const checked = selectedUnitIds.includes(u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => toggleUnit(u.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                        checked
                          ? "bg-[#3B438D] text-white border-[#3B438D]"
                          : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {u.shortName}
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="w-4 h-4 accent-[#3B438D]"
              />
              Profissional ativo
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => closeForm()}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#238B1E] text-white text-sm font-semibold hover:bg-[#1c7018] disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                {saving ? "Salvando..." : "Salvar Profissional"}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar profissional, especialidade, exame ou serviço..."
                className="w-full text-sm focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Combobox de Unidade combinada com busca e tipo */}
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition ${
                  unitFilter !== "ALL"
                    ? "bg-indigo-50/70 border-[#3B438D]/50 text-[#3B438D]"
                    : "bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300"
                }`}
                title="Filtrar profissionais e serviços que atendem na unidade selecionada (inclui quem atende em todas)"
              >
                <Building2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                <select
                  value={unitFilter}
                  onChange={(e) => setUnitFilter(e.target.value)}
                  aria-label="Filtrar por unidade"
                  className="bg-transparent text-xs font-semibold focus:outline-none cursor-pointer pr-1"
                >
                  <option value="ALL">Todas as unidades</option>
                  {activeUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.shortName}
                    </option>
                  ))}
                  <option value="GLOBAL_ONLY">Sem unidade fixa (Todas)</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["ALL", "Todos"],
                    ["CONSULTA", "Consultas"],
                    ["EXAME", "Exames"],
                    ["SERVICO", "Serviços"],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setTypeFilter(k)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold transition border ${
                      typeFilter === k
                        ? "bg-[#3B438D] text-white border-[#3B438D]"
                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {hasActiveFilters && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-500">
              <span>
                Mostrando <strong className="text-slate-700">{filtered.length}</strong> de{" "}
                <strong className="text-slate-700">{professionals.length}</strong>{" "}
                {professionals.length === 1 ? "cadastro" : "cadastros"}
                {unitFilter !== "ALL" && unitFilter !== "GLOBAL_ONLY" && (
                  <>
                    {" "}
                    que atendem em{" "}
                    <strong className="text-[#3B438D]">
                      {unitMap.get(unitFilter) ?? "Unidade"}
                    </strong>{" "}
                    (incluindo Todas as unidades)
                  </>
                )}
              </span>
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs font-semibold text-[#3B438D] hover:underline"
              >
                Limpar filtros
              </button>
            </div>
          )}
        </div>
        <div className="divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="px-6 py-10 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-600">
                Nenhum profissional, exame ou serviço encontrado com esses filtros.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-[#3B438D] hover:bg-indigo-50/60"
                >
                  Limpar filtros
                </button>
              )}
            </div>
          ) : (
          filtered.map((p) => {
            const pType = p.itemType || "CONSULTA";
            const isEditing = editingId === p.id;
            const isLastEdited = !isEditing && lastEditedId === p.id;
            const hasProfName = Boolean(p.displayName && p.displayName.trim());
            return (
            <div
              key={p.id}
              ref={(el) => {
                rowRefs.current[p.id] = el;
              }}
              className={`scroll-mt-20 px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition ${
                isEditing
                  ? "bg-indigo-50/90 border-l-4 border-l-[#3B438D]"
                  : isLastEdited
                  ? "bg-emerald-50/80 border-l-4 border-l-[#238B1E]"
                  : "hover:bg-slate-50/70"
              } ${!p.active ? "opacity-55" : ""}`}
            >
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <div className="w-11 h-11 rounded-full border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0">
                  {p.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={p.photoUrl}
                      alt={p.displayName || p.defaultSpecialty}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : pType === "EXAME" ? (
                    <Activity className="w-5 h-5 text-teal-600" />
                  ) : pType === "SERVICO" ? (
                    <Briefcase className="w-5 h-5 text-amber-600" />
                  ) : (
                    <User className="w-5 h-5 text-slate-400" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 text-sm flex flex-wrap items-center gap-2">
                    {hasProfName ? (
                      <>
                        {p.displayName}
                        <span className="text-slate-300">•</span>
                        <span className="font-semibold text-[#3B438D]">{p.defaultSpecialty}</span>
                      </>
                    ) : (
                      <span className="font-bold text-[#3B438D]">{p.defaultSpecialty}</span>
                    )}
                    {pType !== "CONSULTA" && (
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full border font-bold ${ITEM_TYPE_META[pType].badgeClass}`}
                      >
                        {ITEM_TYPE_META[pType].shortLabel}
                      </span>
                    )}
                    {isEditing && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#3B438D] text-white font-bold">
                        Editando
                      </span>
                    )}
                    {isLastEdited && (
                      <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-[#238B1E] text-white font-bold">
                        <Check className="w-3 h-3" />
                        Último editado
                      </span>
                    )}
                    {p.crm && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-semibold">
                        {p.crm}
                      </span>
                    )}
                    {p.photoUrl && (
                      <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-[#3B438D] font-semibold">
                        <Camera className="w-3 h-3" />
                        Com foto
                      </span>
                    )}
                    {!p.active && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">
                        Inativo
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {p.unitIds.length === 0 ? (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Todas as unidades
                      </span>
                    ) : (
                      p.unitIds.map((uid) => (
                        <span
                          key={uid}
                          className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600"
                        >
                          {unitMap.get(uid) ?? "Unidade"}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openEdit(p)}
                className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border border-slate-200 bg-slate-50/80 sm:bg-white text-xs font-semibold text-slate-700 hover:bg-white hover:border-slate-300 transition"
              >
                <Pencil className="w-3.5 h-3.5" />
                Editar
              </button>
            </div>
            );
          })
          )}
        </div>
      </div>
    </div>
  );
}
