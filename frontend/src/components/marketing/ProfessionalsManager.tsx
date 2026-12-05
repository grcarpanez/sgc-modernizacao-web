"use client";

import React, { useState } from "react";
import { Check, Pencil, Plus, Search, Users, X } from "lucide-react";
import { marketingApi } from "@/lib/api";
import type { MarketingProfessional, MarketingUnit } from "@/lib/types";

interface ProfessionalsManagerProps {
  professionals: MarketingProfessional[];
  units: MarketingUnit[];
  onChanged: () => Promise<void>;
}

export function ProfessionalsManager({
  professionals,
  units,
  onChanged,
}: ProfessionalsManagerProps) {
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [defaultSpecialty, setDefaultSpecialty] = useState("");
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>([]);
  const [active, setActive] = useState(true);

  const unitMap = new Map(units.map((u) => [u.id, u.shortName]));

  const openCreate = () => {
    setEditingId(null);
    setIsCreating(true);
    setError(null);
    setDisplayName("");
    setDefaultSpecialty("");
    setSelectedUnitIds([]);
    setActive(true);
  };

  const openEdit = (p: MarketingProfessional) => {
    setIsCreating(false);
    setEditingId(p.id);
    setError(null);
    setDisplayName(p.displayName);
    setDefaultSpecialty(p.defaultSpecialty);
    setSelectedUnitIds([...p.unitIds]);
    setActive(p.active);
  };

  const closeForm = () => {
    setIsCreating(false);
    setEditingId(null);
    setError(null);
  };

  const toggleUnit = (unitId: string) => {
    setSelectedUnitIds((prev) =>
      prev.includes(unitId) ? prev.filter((id) => id !== unitId) : [...prev, unitId]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!displayName.trim() || !defaultSpecialty.trim()) {
      setError("Informe o nome de exibição na arte e a especialidade padrão.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        displayName: displayName.trim(),
        defaultSpecialty: defaultSpecialty.trim(),
        unitIds: selectedUnitIds,
        active,
      };
      if (editingId) {
        await marketingApi.updateProfessional(editingId, payload);
      } else {
        await marketingApi.createProfessional(payload);
      }
      await onChanged();
      closeForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar profissional.");
    } finally {
      setSaving(false);
    }
  };

  const filtered = professionals.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.displayName.toLowerCase().includes(q) || p.defaultSpecialty.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-[#3B438D]" />
            Cadastro de Profissionais e Especialidades (Temporário)
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Cadastre exatamente como deve aparecer na arte (com acentos, &ldquo;Dr.&rdquo;, &ldquo;Dra.&rdquo; e especialidade correta) para acabar com erros de digitação.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3B438D] text-white text-sm font-semibold hover:bg-[#2f3674] transition"
        >
          <Plus className="w-4 h-4" />
          Novo Profissional
        </button>
      </div>

      {(isCreating || editingId) && (
        <form
          onSubmit={handleSave}
          className="bg-white p-6 rounded-2xl border-2 border-[#3B438D]/25 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900">
              {editingId ? "Editar Profissional" : "Novo Profissional"}
            </h2>
            <button
              type="button"
              onClick={closeForm}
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nome de Exibição na Arte *
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ex.: Dr. Valmir, Nádia, Dra. Juliana"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Especialidade Padrão (com acentos) *
              </label>
              <input
                type="text"
                value={defaultSpecialty}
                onChange={(e) => setDefaultSpecialty(e.target.value)}
                placeholder="Ex.: Psicologia, Pós-graduado em Gastroenterologia"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                required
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
                onClick={closeForm}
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
        <div className="p-4 border-b border-slate-100 flex items-center gap-2">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar profissional ou especialidade..."
            className="w-full text-sm focus:outline-none"
          />
        </div>
        <div className="divide-y divide-slate-100">
          {filtered.map((p) => (
            <div
              key={p.id}
              className={`px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 ${
                !p.active ? "opacity-55" : ""
              }`}
            >
              <div>
                <div className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  {p.displayName}
                  <span className="text-slate-300">•</span>
                  <span className="font-semibold text-[#3B438D]">{p.defaultSpecialty}</span>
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
              <button
                type="button"
                onClick={() => openEdit(p)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-white"
              >
                <Pencil className="w-3.5 h-3.5" />
                Editar
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
