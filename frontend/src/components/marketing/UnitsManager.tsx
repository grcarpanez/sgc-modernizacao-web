"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Check,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { marketingApi } from "@/lib/api";
import type { MarketingTemplate, MarketingUnit, UnitContact } from "@/lib/types";

interface UnitsManagerProps {
  units: MarketingUnit[];
  templates: MarketingTemplate[];
  onChanged: () => Promise<void>;
}

const EMPTY_CONTACT: UnitContact = { number: "", isWhatsapp: false };

export function UnitsManager({ units, templates, onChanged }: UnitsManagerProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [displayAddress, setDisplayAddress] = useState("");
  const [googleMapsUrl, setGoogleMapsUrl] = useState("");
  const [contacts, setContacts] = useState<UnitContact[]>([{ ...EMPTY_CONTACT }]);
  const [defaultTemplateId, setDefaultTemplateId] = useState<string>("");
  const [instagramBusinessAccountId, setInstagramBusinessAccountId] = useState("");
  const [active, setActive] = useState(true);
  const formRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (isCreating || editingId) {
      requestAnimationFrame(() => {
        formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }, [isCreating, editingId]);

  const agendaTemplates = templates
    .filter((t) => t.active && t.postType === "AGENDA_SEMANAL")
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name));
  const defaultAgendaTemplateId =
    agendaTemplates.find((t) => t.isDefault)?.id ??
    agendaTemplates[0]?.id ??
    templates.find((t) => t.isDefault)?.id ??
    templates[0]?.id ??
    "";

  const openCreate = () => {
    setEditingId(null);
    setIsCreating(true);
    setError(null);
    setName("");
    setShortName("");
    setCnpj("");
    setDisplayAddress("");
    setGoogleMapsUrl("");
    setContacts([
      { number: "", isWhatsapp: false },
      { number: "", isWhatsapp: true },
    ]);
    setDefaultTemplateId(defaultAgendaTemplateId);
    setInstagramBusinessAccountId("");
    setActive(true);
  };

  const openEdit = (unit: MarketingUnit) => {
    setIsCreating(false);
    setEditingId(unit.id);
    setError(null);
    setName(unit.name);
    setShortName(unit.shortName);
    setCnpj(unit.cnpj ?? "");
    setDisplayAddress(unit.displayAddress);
    setGoogleMapsUrl(unit.googleMapsUrl ?? "");
    setContacts(
      unit.contacts.length > 0 ? unit.contacts.map((c) => ({ ...c })) : [{ ...EMPTY_CONTACT }]
    );
    const hasUnitTemplate =
      Boolean(unit.defaultTemplateId) && templates.some((t) => t.id === unit.defaultTemplateId);
    setDefaultTemplateId(hasUnitTemplate ? (unit.defaultTemplateId as string) : defaultAgendaTemplateId);
    setInstagramBusinessAccountId(unit.instagramBusinessAccountId ?? "");
    setActive(unit.active);
  };

  const closeForm = () => {
    setIsCreating(false);
    setEditingId(null);
    setError(null);
  };

  const updateContact = (index: number, patch: Partial<UnitContact>) => {
    setContacts((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  };

  const moveContact = (index: number, dir: -1 | 1) => {
    setContacts((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const removeContact = (index: number) => {
    setContacts((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanedContacts = contacts
      .map((c) => ({ number: c.number.trim(), isWhatsapp: c.isWhatsapp }))
      .filter((c) => c.number.length > 0);

    if (!name.trim() || !shortName.trim() || !displayAddress.trim()) {
      setError("Preencha o nome completo, nome curto e endereço de exibição da unidade.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        shortName: shortName.trim(),
        cnpj: cnpj.trim() || null,
        displayAddress: displayAddress.trim(),
        googleMapsUrl: googleMapsUrl.trim() || null,
        contacts: cleanedContacts,
        defaultTemplateId: defaultTemplateId || null,
        instagramBusinessAccountId: instagramBusinessAccountId.trim() || null,
        active,
      };
      if (editingId) {
        await marketingApi.updateUnit(editingId, payload);
      } else {
        await marketingApi.createUnit(payload);
      }
      await onChanged();
      closeForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar unidade.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[#3B438D]" />
            Cadastro de Unidades (Temporário)
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure os contatos de cada unidade marcando a opção <strong>WhatsApp</strong>:
            números sem WhatsApp aparecem com o <strong>ícone azul</strong> e com WhatsApp com o{" "}
            <strong>ícone verde</strong> na arte e no PDF clicável.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3B438D] text-white text-sm font-semibold hover:bg-[#2f3674] transition shadow-xs"
        >
          <Plus className="w-4 h-4" />
          Nova Unidade
        </button>
      </div>

      {(isCreating || editingId) && (
        <form
          ref={formRef}
          onSubmit={handleSave}
          className="scroll-mt-6 bg-white p-6 rounded-2xl border-2 border-[#3B438D]/25 shadow-sm space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900">
              {editingId ? "Editar Unidade" : "Cadastrar Nova Unidade"}
            </h2>
            <button
              type="button"
              onClick={closeForm}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nome da Unidade *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: ABBAC Lima Duarte"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#3B438D]/30 focus:border-[#3B438D]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nome Curto (Cidade) *
              </label>
              <input
                type="text"
                value={shortName}
                onChange={(e) => setShortName(e.target.value)}
                placeholder="Ex.: Lima Duarte"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#3B438D]/30 focus:border-[#3B438D]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">CNPJ</label>
              <input
                type="text"
                value={cnpj}
                onChange={(e) => setCnpj(e.target.value)}
                placeholder="00.000.000/0000-00"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#3B438D]/30 focus:border-[#3B438D]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Endereço de Exibição na Arte (com acentos) *
              </label>
              <input
                type="text"
                value={displayAddress}
                onChange={(e) => setDisplayAddress(e.target.value)}
                placeholder="Ex.: Rua Alfredo Catão, 223, Centro - Lima Duarte"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#3B438D]/30 focus:border-[#3B438D]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Link do Google Maps (opcional — usado no PDF clicável)
              </label>
              <input
                type="url"
                value={googleMapsUrl}
                onChange={(e) => setGoogleMapsUrl(e.target.value)}
                placeholder="https://maps.google.com/..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#3B438D]/30 focus:border-[#3B438D]"
              />
            </div>
          </div>

          {/* Lista dinâmica de contatos com flag WhatsApp */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-bold text-slate-800">
                  Contatos da Unidade (Ordem de exibição no rodapé)
                </div>
                <div className="text-xs text-slate-500">
                  Marque a chavinha WhatsApp para exibir o ícone verde; desmarcado exibe o ícone azul de telefone.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setContacts((prev) => [...prev, { number: "", isWhatsapp: true }])}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar contato
              </button>
            </div>

            <div className="space-y-2">
              {contacts.map((contact, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center gap-2 bg-white p-2.5 rounded-xl border border-slate-200"
                >
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                      contact.isWhatsapp
                        ? "bg-emerald-50 text-[#238B1E] ring-1 ring-emerald-300"
                        : "bg-[#3B438D] text-white"
                    }`}
                    title={contact.isWhatsapp ? "Ícone verde de WhatsApp" : "Ícone azul de telefone"}
                  >
                    {contact.isWhatsapp ? (
                      <MessageCircle className="w-4 h-4" />
                    ) : (
                      <Phone className="w-4 h-4" />
                    )}
                  </div>

                  <input
                    type="text"
                    value={contact.number}
                    onChange={(e) => updateContact(idx, { number: e.target.value })}
                    placeholder="(32) 99999-9999"
                    className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#3B438D]"
                  />

                  <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer select-none text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={contact.isWhatsapp}
                      onChange={(e) => updateContact(idx, { isWhatsapp: e.target.checked })}
                      className="rounded accent-[#238B1E] w-4 h-4"
                    />
                    <span className={contact.isWhatsapp ? "text-[#238B1E]" : "text-slate-600"}>
                      {contact.isWhatsapp ? "WhatsApp (Verde)" : "Telefone (Azul)"}
                    </span>
                  </label>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveContact(idx, -1)}
                      disabled={idx === 0}
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                      title="Subir"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveContact(idx, 1)}
                      disabled={idx === contacts.length - 1}
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                      title="Descer"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeContact(idx)}
                      disabled={contacts.length <= 1}
                      className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 disabled:opacity-30"
                      title="Remover contato"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Base/Modelo Padrão da Unidade
              </label>
              <select
                value={defaultTemplateId}
                onChange={(e) => setDefaultTemplateId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {(agendaTemplates.length > 0 ? agendaTemplates : templates).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {t.isDefault ? " (Padrão)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ID Conta Instagram (opcional — Fase 2)
              </label>
              <input
                type="text"
                value={instagramBusinessAccountId}
                onChange={(e) => setInstagramBusinessAccountId(e.target.value)}
                placeholder="Futuro agendamento Meta API"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="w-4 h-4 accent-[#3B438D]"
                />
                Unidade ativa
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closeForm}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#238B1E] text-white text-sm font-semibold hover:bg-[#1c7018] disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  {saving ? "Salvando..." : "Salvar Unidade"}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Grade de Unidades Cadastradas */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {units.map((unit) => (
          <div
            key={unit.id}
            className={`bg-white rounded-2xl border p-5 shadow-xs flex flex-col justify-between gap-4 ${
              unit.active ? "border-slate-200/90" : "border-slate-200 opacity-60"
            }`}
          >
            <div className="space-y-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-slate-900 text-base">{unit.name}</h3>
                  {!unit.active && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 font-semibold">
                      Inativa
                    </span>
                  )}
                </div>
                {unit.cnpj && <div className="text-xs text-slate-500 mt-0.5">CNPJ: {unit.cnpj}</div>}
              </div>

              <div className="flex items-start gap-2 text-xs text-slate-600">
                <MapPin className="w-4 h-4 text-[#3B438D] shrink-0 mt-0.5" />
                <span>{unit.displayAddress}</span>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {unit.contacts.map((c, idx) => (
                  <span
                    key={`${c.number}-${idx}`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                      c.isWhatsapp
                        ? "bg-emerald-50 text-[#1d7518] border border-emerald-200"
                        : "bg-indigo-50 text-[#3B438D] border border-indigo-200"
                    }`}
                  >
                    {c.isWhatsapp ? (
                      <MessageCircle className="w-3.5 h-3.5 text-[#238B1E]" />
                    ) : (
                      <Phone className="w-3.5 h-3.5 text-[#3B438D]" />
                    )}
                    {c.number}
                  </span>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => openEdit(unit)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-700 hover:bg-white hover:border-slate-300 transition"
              >
                <Pencil className="w-3.5 h-3.5" />
                Editar Unidade
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
