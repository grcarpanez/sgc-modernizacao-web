"use client";

import React, { useState } from "react";
import { Check, Layers, Palette, Pencil, Plus, Sparkles, X } from "lucide-react";
import { marketingApi } from "@/lib/api";
import type { MarketingTemplate, PostType } from "@/lib/types";

interface TemplatesManagerProps {
  templates: MarketingTemplate[];
  onChanged: () => Promise<void>;
}

const POST_TYPE_LABELS: Record<PostType, string> = {
  AGENDA_SEMANAL: "Agenda Semanal (Ativo)",
  CARROSSEL_DIA: "Carrossel 1 Dia/Post (Preparado)",
  AVISO: "Post de Aviso (Preparado)",
  CAMPANHA: "Campanha do Mês (Preparado)",
};

export function TemplatesManager({ templates, onChanged }: TemplatesManagerProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [postType, setPostType] = useState<PostType>("AGENDA_SEMANAL");
  const [primaryColor, setPrimaryColor] = useState("#3B438D");
  const [secondaryColor, setSecondaryColor] = useState("#238B1E");
  const [whatsappColor, setWhatsappColor] = useState("#65CF72");
  const [titleShadowColor, setTitleShadowColor] = useState("#B4B4B4");
  const [textColor, setTextColor] = useState("#000000");
  const [backgroundColor, setBackgroundColor] = useState("#FFFFFF");
  const [titleLine1, setTitleLine1] = useState("AGENDA MÉDICA");
  const [titleLine2, setTitleLine2] = useState("DA SEMANA");
  const [footerCtaText, setFooterCtaText] = useState("Agende sua consulta");
  const [backgroundImageFeedUrl, setBackgroundImageFeedUrl] = useState("");
  const [backgroundImageStoryUrl, setBackgroundImageStoryUrl] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [active, setActive] = useState(true);

  const openCreate = () => {
    setEditingId(null);
    setIsCreating(true);
    setError(null);
    setCode("");
    setName("");
    setPostType("AGENDA_SEMANAL");
    setPrimaryColor("#3B438D");
    setSecondaryColor("#238B1E");
    setWhatsappColor("#65CF72");
    setTitleShadowColor("#B4B4B4");
    setTextColor("#000000");
    setBackgroundColor("#FFFFFF");
    setTitleLine1("AGENDA MÉDICA");
    setTitleLine2("DA SEMANA");
    setFooterCtaText("Agende sua consulta");
    setBackgroundImageFeedUrl("");
    setBackgroundImageStoryUrl("");
    setIsDefault(false);
    setActive(true);
  };

  const openEdit = (t: MarketingTemplate) => {
    setIsCreating(false);
    setEditingId(t.id);
    setError(null);
    setCode(t.code);
    setName(t.name);
    setPostType(t.postType);
    setPrimaryColor(t.primaryColor);
    setSecondaryColor(t.secondaryColor);
    setWhatsappColor(t.whatsappColor);
    setTitleShadowColor(t.titleShadowColor);
    setTextColor(t.textColor);
    setBackgroundColor(t.backgroundColor);
    setTitleLine1(t.titleLine1);
    setTitleLine2(t.titleLine2);
    setFooterCtaText(t.footerCtaText);
    setBackgroundImageFeedUrl(t.backgroundImageFeedUrl ?? "");
    setBackgroundImageStoryUrl(t.backgroundImageStoryUrl ?? "");
    setIsDefault(t.isDefault);
    setActive(t.active);
  };

  const closeForm = () => {
    setIsCreating(false);
    setEditingId(null);
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const payload = {
        code: code.trim().toUpperCase().replace(/\s+/g, "_"),
        name: name.trim(),
        postType,
        primaryColor,
        secondaryColor,
        whatsappColor,
        titleShadowColor,
        textColor,
        backgroundColor,
        titleLine1: titleLine1.trim(),
        titleLine2: titleLine2.trim(),
        footerCtaText: footerCtaText.trim(),
        backgroundImageFeedUrl: backgroundImageFeedUrl.trim() || null,
        backgroundImageStoryUrl: backgroundImageStoryUrl.trim() || null,
        isDefault,
        active,
      };
      if (editingId) {
        await marketingApi.updateTemplate(editingId, payload);
      } else {
        await marketingApi.createTemplate(payload);
      }
      await onChanged();
      closeForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar base.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Layers className="w-5 h-5 text-[#3B438D]" />
            Bases e Modelos de Posts
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Personalize cores, títulos ou suba novas bases para campanhas (Outubro Rosa, Novembro Azul,
            Carrossel Diário, Avisos). A base padrão reproduz fielmente o seu modelo do Canva.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3B438D] text-white text-sm font-semibold hover:bg-[#2f3674]"
        >
          <Plus className="w-4 h-4" />
          Nova Base
        </button>
      </div>

      {(isCreating || editingId) && (
        <form
          onSubmit={handleSave}
          className="bg-white p-6 rounded-2xl border-2 border-[#3B438D]/25 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900">
              {editingId ? "Editar Base de Post" : "Criar Nova Base de Post"}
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nome da Base *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Agenda Outubro Rosa"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Código Interno *</label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Ex.: AGENDA_OUTUBRO_ROSA"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo de Post</label>
              <select
                value={postType}
                onChange={(e) => setPostType(e.target.value as PostType)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {(Object.keys(POST_TYPE_LABELS) as PostType[]).map((k) => (
                  <option key={k} value={k}>
                    {POST_TYPE_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Título Linha 1</label>
              <input
                type="text"
                value={titleLine1}
                onChange={(e) => setTitleLine1(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Título Linha 2</label>
              <input
                type="text"
                value={titleLine2}
                onChange={(e) => setTitleLine2(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Texto Rodapé</label>
              <input
                type="text"
                value={footerCtaText}
                onChange={(e) => setFooterCtaText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-6 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
            {[
              ["Principal", primaryColor, setPrimaryColor],
              ["Secundária", secondaryColor, setSecondaryColor],
              ["WhatsApp", whatsappColor, setWhatsappColor],
              ["Sombra Título", titleShadowColor, setTitleShadowColor],
              ["Texto", textColor, setTextColor],
              ["Fundo", backgroundColor, setBackgroundColor],
            ].map(([label, val, setter]) => (
              <label key={label as string} className="block text-xs font-semibold text-slate-700">
                <span className="block mb-1">{label as string}</span>
                <div className="flex items-center gap-2 bg-white px-2 py-1.5 rounded-lg border border-slate-200">
                  <input
                    type="color"
                    value={val as string}
                    onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                    className="w-6 h-6 rounded cursor-pointer border-0"
                  />
                  <span className="font-mono text-[11px] uppercase">{val as string}</span>
                </div>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                URL da Imagem de Fundo — Feed (opcional)
              </label>
              <input
                type="url"
                value={backgroundImageFeedUrl}
                onChange={(e) => setBackgroundImageFeedUrl(e.target.value)}
                placeholder="Deixe vazio para usar os vetores limpos da base padrão"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                URL da Imagem de Fundo — Story (opcional)
              </label>
              <input
                type="url"
                value={backgroundImageStoryUrl}
                onChange={(e) => setBackgroundImageStoryUrl(e.target.value)}
                placeholder="Deixe vazio para usar os vetores limpos da base padrão"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-4 text-sm">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                  className="w-4 h-4 accent-[#3B438D]"
                />
                Base padrão
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="w-4 h-4 accent-[#3B438D]"
                />
                Ativa
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeForm}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#238B1E] text-white text-sm font-semibold hover:bg-[#1c7018] disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                {saving ? "Salvando..." : "Salvar Base"}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {templates.map((t) => (
          <div
            key={t.id}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Palette className="w-4 h-4 text-[#3B438D]" />
                  {t.name}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">{POST_TYPE_LABELS[t.postType]}</div>
              </div>
              <button
                type="button"
                onClick={() => openEdit(t)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="w-3.5 h-3.5" />
                Editar
              </button>
            </div>

            <div className="flex items-center gap-2">
              {[t.primaryColor, t.secondaryColor, t.whatsappColor, t.titleShadowColor].map(
                (hex, i) => (
                  <div
                    key={i}
                    className="w-7 h-7 rounded-lg border border-slate-200 shadow-2xs"
                    style={{ backgroundColor: hex }}
                    title={hex}
                  />
                )
              )}
              {t.isDefault && (
                <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-[#3B438D]">
                  <Sparkles className="w-3 h-3" />
                  Padrão
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
