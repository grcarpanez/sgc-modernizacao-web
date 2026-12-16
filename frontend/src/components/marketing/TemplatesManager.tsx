"use client";

import React, { useState } from "react";
import {
  CopyPlus,
  Image as ImageIcon,
  Layers,
  Palette,
  PenTool,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import { marketingApi } from "@/lib/api";
import { parseStudioLayout, type MarketingElement } from "@/lib/studioTypes";
import type { MarketingTemplate, PostType } from "@/lib/types";
import { StudioWorkspaceEditor } from "./StudioWorkspaceEditor";

interface TemplatesManagerProps {
  templates: MarketingTemplate[];
  elements: MarketingElement[];
  onChanged: () => Promise<void>;
}

const POST_TYPE_LABELS: Record<PostType, string> = {
  AGENDA_SEMANAL: "Agenda Semanal",
  CARROSSEL_DIA: "Carrossel Diário",
  AVISO: "Aviso / Comunicado",
  CAMPANHA: "Campanha do Mês",
};

export function TemplatesManager({ templates, elements, onChanged }: TemplatesManagerProps) {
  const [workspaceTemplate, setWorkspaceTemplate] = useState<MarketingTemplate | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPostType, setNewPostType] = useState<PostType>("AGENDA_SEMANAL");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreateAndOpenWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const code = `${newName
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .slice(0, 40)}_${Date.now().toString().slice(-4)}`;

      const defaultFeedLayout =
        newPostType === "AGENDA_SEMANAL"
          ? JSON.stringify({
              zones: [
                {
                  id: "zone-agenda-feed",
                  type: "CONTEUDO_AGENDA",
                  label: "Agenda Médica",
                  x: 54,
                  y: 210,
                  width: 972,
                  height: 830,
                },
                {
                  id: "zone-contatos-feed",
                  type: "CONTATOS_UNIDADE",
                  label: "Contatos da Unidade",
                  x: 48,
                  y: 1135,
                  width: 984,
                  height: 165,
                  contactFields: { includePhones: true, includeAddress: true, includeEmail: false },
                },
              ],
              placedElements: [],
            })
          : JSON.stringify({
              zones: [
                {
                  id: "zone-livre-feed",
                  type: "AREA_LIVRE",
                  label: "Área Livre",
                  x: 90,
                  y: 180,
                  width: 900,
                  height: 980,
                },
              ],
              placedElements: [],
            });

      const defaultStoryLayout =
        newPostType === "AGENDA_SEMANAL"
          ? JSON.stringify({
              zones: [
                {
                  id: "zone-agenda-story",
                  type: "CONTEUDO_AGENDA",
                  label: "Agenda Médica",
                  x: 54,
                  y: 340,
                  width: 972,
                  height: 1160,
                },
                {
                  id: "zone-contatos-story",
                  type: "CONTATOS_UNIDADE",
                  label: "Contatos da Unidade",
                  x: 48,
                  y: 1590,
                  width: 984,
                  height: 170,
                  contactFields: { includePhones: true, includeAddress: true, includeEmail: false },
                },
              ],
              placedElements: [],
            })
          : JSON.stringify({
              zones: [
                {
                  id: "zone-livre-story",
                  type: "AREA_LIVRE",
                  label: "Área Livre",
                  x: 90,
                  y: 340,
                  width: 900,
                  height: 1180,
                },
              ],
              placedElements: [],
            });

      const created = await marketingApi.createTemplate({
        code,
        name: newName.trim(),
        postType: newPostType,
        primaryColor: "#3B438D",
        secondaryColor: "#238B1E",
        whatsappColor: "#65CF72",
        titleShadowColor: "#B4B4B4",
        textColor: "#000000",
        backgroundColor: "#FFFFFF",
        titleLine1: newPostType === "AGENDA_SEMANAL" ? "AGENDA MÉDICA" : "AVISO",
        titleLine2: newPostType === "AGENDA_SEMANAL" ? "DA SEMANA" : "",
        footerCtaText: "Agende sua consulta",
        feedLayoutJson: defaultFeedLayout,
        storyLayoutJson: defaultStoryLayout,
        isDefault: false,
        active: true,
      });

      await onChanged();
      setShowNewModal(false);
      setNewName("");
      setWorkspaceTemplate(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar base.");
    } finally {
      setCreating(false);
    }
  };

  const handleQuickDuplicate = async (t: MarketingTemplate) => {
    const copyName = window.prompt(
      "Digite um nome para a cópia desta arte-base:",
      `${t.name} — Cópia`
    );
    if (!copyName || !copyName.trim()) return;
    const created = await marketingApi.duplicateTemplate(t.id, copyName.trim());
    await onChanged();
    setWorkspaceTemplate(created);
  };

  if (workspaceTemplate) {
    return (
      <StudioWorkspaceEditor
        template={workspaceTemplate}
        elements={elements}
        onSaved={async (updated) => {
          setWorkspaceTemplate(updated);
          await onChanged();
        }}
        onDuplicated={async (created) => {
          setWorkspaceTemplate(created);
          await onChanged();
        }}
        onClose={() => setWorkspaceTemplate(null)}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Layers className="w-5 h-5 text-[#3B438D]" />
            Bases de Posts & Área de Trabalho Visual
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Suba seus papéis timbrados em PNG do Canva (<strong>Feed 1080×1350</strong> +{" "}
            <strong>Story 1080×1920</strong>), demarque onde entram Agenda, Contatos e Textos com
            linhas-guia estilo Canva, e salve cópias nomeadas para reutilizar quando quiser.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNewModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3B438D] text-white text-sm font-semibold hover:bg-[#2f3674]"
        >
          <Plus className="w-4 h-4" />
          Nova Base (Abrir Área de Trabalho)
        </button>
      </div>

      {showNewModal && (
        <form
          onSubmit={handleCreateAndOpenWorkspace}
          className="bg-white rounded-2xl border-2 border-[#3B438D]/30 p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Criar Nova Arte-Base</h2>
            <button
              type="button"
              onClick={() => setShowNewModal(false)}
              className="p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          {error && (
            <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs border border-red-200">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nome descritivo da Base *
              </label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ex.: Agenda Outubro Rosa, Aviso Feriado..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tipo de Post
              </label>
              <select
                value={newPostType}
                onChange={(e) => setNewPostType(e.target.value as PostType)}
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
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewModal(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-600"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#238B1E] text-white text-xs font-bold hover:bg-[#1a6e16]"
            >
              <PenTool className="w-3.5 h-3.5" />
              {creating ? "Criando..." : "Criar e Abrir Área de Trabalho"}
            </button>
          </div>
        </form>
      )}

      {/* Lista de Bases com botão direto para Área de Trabalho Visual */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {templates.map((t) => {
          const feedLayout = parseStudioLayout(t.feedLayoutJson);
          const hasBothPngs = Boolean(t.backgroundImageFeedUrl && t.backgroundImageStoryUrl);
          return (
            <div
              key={t.id}
              className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Palette className="w-4 h-4 text-[#3B438D]" />
                      {t.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                        {POST_TYPE_LABELS[t.postType]}
                      </span>
                      {t.isDefault && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-[#3B438D]">
                          <Sparkles className="w-3 h-3" />
                          Padrão
                        </span>
                      )}
                      {hasBothPngs && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                          <ImageIcon className="w-3 h-3" />
                          PNG Feed + Story
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="text-xs text-slate-500 flex flex-wrap gap-3">
                  <span>{feedLayout.zones.length} área(s) demarcada(s)</span>
                  <span>•</span>
                  <span>{feedLayout.placedElements.length} elemento(s)</span>
                </div>

                <div className="flex items-center gap-2">
                  {[t.backgroundColor, t.primaryColor, t.secondaryColor, t.whatsappColor].map(
                    (hex, i) => (
                      <div
                        key={i}
                        className="w-6 h-6 rounded-lg border border-slate-200 shadow-2xs"
                        style={{ backgroundColor: hex }}
                        title={hex}
                      />
                    )
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setWorkspaceTemplate(t)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#3B438D] text-white text-xs font-bold hover:bg-[#2d3573]"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  Abrir Área de Trabalho
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickDuplicate(t)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  title="Duplicar esta base com um novo nome"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  Copiar
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
