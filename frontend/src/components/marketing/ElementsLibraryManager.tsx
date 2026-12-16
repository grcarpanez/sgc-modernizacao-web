"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Check,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Type,
  Upload,
  X,
} from "lucide-react";
import { marketingApi } from "@/lib/api";
import {
  computeSnapForMove,
  computeSnapForResize,
  type BoxRect,
  type SnapGuideLine,
} from "@/lib/snapEngine";
import {
  parseElementTextSlots,
  type ElementCategory,
  type ElementKind,
  type ElementSourceType,
  type ElementTextSlot,
  type MarketingElement,
} from "@/lib/studioTypes";
import { ElementVisual } from "./ElementVisual";

interface ElementsLibraryManagerProps {
  elements: MarketingElement[];
  onChanged: () => Promise<void>;
}

const CATEGORIES: { value: ElementCategory; label: string }[] = [
  { value: "CARDS", label: "Cards com Texto" },
  { value: "LOGO", label: "Logos / Símbolos" },
  { value: "SAUDE", label: "Saúde" },
  { value: "AVISO", label: "Avisos" },
  { value: "AGENDA", label: "Agenda" },
  { value: "DECORATIVO", label: "Decorativos" },
];

export function ElementsLibraryManager({ elements, onChanged }: ElementsLibraryManagerProps) {
  const [filterCat, setFilterCat] = useState<"ALL" | ElementCategory>("ALL");
  const [editing, setEditing] = useState<MarketingElement | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // Campos do formulário do elemento
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ElementCategory>("DECORATIVO");
  const [elementKind, setElementKind] = useState<ElementKind>("DECORATIVO");
  const [sourceType, setSourceType] = useState<ElementSourceType>("UPLOADED_IMAGE");
  const [svgContent, setSvgContent] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [defaultColor, setDefaultColor] = useState("#3B438D");
  const [defaultWidth, setDefaultWidth] = useState(320);
  const [defaultHeight, setDefaultHeight] = useState(320);
  const [slots, setSlots] = useState<ElementTextSlot[]>([]);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [activeGuides, setActiveGuides] = useState<SnapGuideLine[]>([]);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const editorFormRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (isCreating || editing) {
      requestAnimationFrame(() => {
        editorFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }, [isCreating, editing]);

  const openCreate = () => {
    setEditing(null);
    setIsCreating(true);
    setError(null);
    setName("");
    setCategory("CARDS");
    setElementKind("DECORATIVO");
    setSourceType("UPLOADED_IMAGE");
    setSvgContent(null);
    setImageUrl(null);
    setDefaultColor("#3B438D");
    setDefaultWidth(400);
    setDefaultHeight(400);
    setSlots([]);
    setSelectedSlotId(null);
  };

  const openEdit = (el: MarketingElement) => {
    setIsCreating(false);
    setEditing(el);
    setError(null);
    setName(el.name);
    setCategory(el.category);
    setElementKind(el.elementKind);
    setSourceType(el.sourceType);
    setSvgContent(el.svgContent);
    setImageUrl(el.imageUrl);
    setDefaultColor(el.defaultColor || "#3B438D");
    setDefaultWidth(el.defaultWidth);
    setDefaultHeight(el.defaultHeight);
    const parsed = parseElementTextSlots(el.textSlotsJson);
    setSlots(parsed);
    setSelectedSlotId(parsed[0]?.id ?? null);
  };

  const closeEditor = () => {
    setIsCreating(false);
    setEditing(null);
    setError(null);
  };

  const handleUploadPng = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const uploaded = await marketingApi.uploadImage(file);
      setSourceType("UPLOADED_IMAGE");
      setImageUrl(uploaded.url);
      setSvgContent(null);
      if (uploaded.width && uploaded.height) {
        const cappedW = Math.min(860, uploaded.width);
        const scaledH = Math.round((cappedW * uploaded.height) / uploaded.width);
        setDefaultWidth(cappedW);
        setDefaultHeight(Math.max(40, scaledH));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao enviar PNG.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleAddSlot = () => {
    const id = `slot-${Date.now()}`;
    const newSlot: ElementTextSlot = {
      id,
      label: `Caixa de Texto ${slots.length + 1}`,
      defaultText: "Texto de exemplo",
      xPct: 12,
      yPct: Math.min(72, 20 + slots.length * 16),
      wPct: 76,
      hPct: 14,
      fontSize: 32,
      fontWeight: slots.length === 0 ? "bold" : "normal",
      italic: false,
      color: "#1E2554",
      backgroundColor: "",
      borderRadius: 16,
      align: "center",
    };
    setSlots((prev) => [...prev, newSlot]);
    setSelectedSlotId(id);
  };

  const updateSlot = (id: string, patch: Partial<ElementTextSlot>) => {
    setSlots((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const removeSlot = (id: string) => {
    setSlots((prev) => prev.filter((s) => s.id !== id));
    if (selectedSlotId === id) setSelectedSlotId(null);
  };

  // Editor visual de caixas de texto DENTRO do elemento (mesma lógica de guias-ímã da Área de Trabalho!)
  const editorWidth = 420;
  const editorHeight = Math.max(
    180,
    Math.min(540, Math.round((editorWidth * defaultHeight) / Math.max(1, defaultWidth)))
  );

  const slotBoxes: BoxRect[] = useMemo(
    () =>
      slots.map((s) => ({
        id: s.id,
        x: (s.xPct / 100) * editorWidth,
        y: (s.yPct / 100) * editorHeight,
        width: (s.wPct / 100) * editorWidth,
        height: (s.hPct / 100) * editorHeight,
      })),
    [slots, editorWidth, editorHeight]
  );

  const startSlotDrag = (e: React.PointerEvent, slot: ElementTextSlot) => {
    e.stopPropagation();
    setSelectedSlotId(slot.id);
    const startX = e.clientX;
    const startY = e.clientY;
    const initX = (slot.xPct / 100) * editorWidth;
    const initY = (slot.yPct / 100) * editorHeight;
    const initW = (slot.wPct / 100) * editorWidth;
    const initH = (slot.hPct / 100) * editorHeight;

    const onMove = (ev: PointerEvent) => {
      const snap = computeSnapForMove(
        { id: slot.id, x: initX + (ev.clientX - startX), y: initY + (ev.clientY - startY), width: initW, height: initH },
        slotBoxes,
        editorWidth,
        editorHeight,
        6
      );
      setActiveGuides(snap.guides);
      updateSlot(slot.id, {
        xPct: Number(((snap.x / editorWidth) * 100).toFixed(2)),
        yPct: Number(((snap.y / editorHeight) * 100).toFixed(2)),
      });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setActiveGuides([]);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startSlotResize = (e: React.PointerEvent, slot: ElementTextSlot, handle: string) => {
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const initX = (slot.xPct / 100) * editorWidth;
    const initY = (slot.yPct / 100) * editorHeight;
    const initW = (slot.wPct / 100) * editorWidth;
    const initH = (slot.hPct / 100) * editorHeight;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      let x = initX;
      let y = initY;
      let w = initW;
      let h = initH;
      if (handle.includes("e")) w = Math.max(30, initW + dx);
      if (handle.includes("s")) h = Math.max(20, initH + dy);
      if (handle.includes("w")) {
        w = Math.max(30, initW - dx);
        x = initX + (initW - w);
      }
      if (handle.includes("n")) {
        h = Math.max(20, initH - dy);
        y = initY + (initH - h);
      }
      const snap = computeSnapForResize(
        { id: slot.id, x, y, width: w, height: h },
        handle,
        slotBoxes,
        editorWidth,
        editorHeight,
        6
      );
      setActiveGuides(snap.guides);
      updateSlot(slot.id, {
        xPct: Number(((snap.x / editorWidth) * 100).toFixed(2)),
        yPct: Number(((snap.y / editorHeight) * 100).toFixed(2)),
        wPct: Number(((snap.width / editorWidth) * 100).toFixed(2)),
        hPct: Number(((snap.height / editorHeight) * 100).toFixed(2)),
      });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setActiveGuides([]);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Informe um nome para este elemento.");
      return;
    }
    if (sourceType === "UPLOADED_IMAGE" && !imageUrl) {
      setError("Envie uma imagem PNG/JPG do seu computador antes de salvar.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        category,
        elementKind,
        sourceType,
        svgContent,
        imageUrl,
        defaultColor,
        defaultWidth,
        defaultHeight,
        textSlotsJson: elementKind === "CARD_COM_TEXTO" ? JSON.stringify(slots) : "[]",
        active: true,
      };

      if (editing) {
        await marketingApi.updateElement(editing.id, payload);
      } else {
        await marketingApi.createElement(payload);
      }
      await onChanged();
      closeEditor();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar elemento.");
    } finally {
      setSaving(false);
    }
  };

  const previewElementObj: MarketingElement = {
    id: editing?.id ?? "preview",
    name: name || "Elemento",
    category,
    elementKind,
    sourceType,
    svgContent,
    imageUrl,
    defaultColor,
    secondaryColor: null,
    defaultWidth,
    defaultHeight,
    textSlotsJson: "[]",
    active: true,
  };

  const selectedSlot = slots.find((s) => s.id === selectedSlotId) ?? null;

  const filtered = elements.filter(
    (el) => el.active && (filterCat === "ALL" || el.category === filterCat)
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <LayoutGrid className="w-5 h-5 text-[#3B438D]" />
            Biblioteca de Elementos (Decorativos & Cards com Texto)
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Aqui ficam todos os ícones, logos e cards prontos para arrastar nas suas artes. Suba
            qualquer PNG transparente criado no Canva e escolha se ele é <strong>Decorativo</strong>{" "}
            ou um <strong>Card com Caixas de Texto</strong> demarcadas dentro dele!
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3B438D] text-white text-sm font-semibold hover:bg-[#2f3674]"
        >
          <Plus className="w-4 h-4" />
          Novo Elemento (Subir PNG)
        </button>
      </div>

      {/* Editor Visual de Elemento (Decorativo ou Card com Caixas de Texto!) */}
      {(isCreating || editing) && (
        <form
          ref={editorFormRef}
          onSubmit={handleSave}
          className="scroll-mt-6 bg-white rounded-2xl border-2 border-purple-400/40 p-6 shadow-sm space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-purple-600" />
              {editing ? `Editar Elemento: ${editing.name}` : "Cadastrar Novo Elemento na Biblioteca"}
            </h2>
            <button
              type="button"
              onClick={closeEditor}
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nome do Elemento *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Card Aviso Feriado, Selo Saúde..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Categoria</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ElementCategory)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Este elemento recebe texto dentro dele?
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setElementKind("DECORATIVO")}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                    elementKind === "DECORATIVO"
                      ? "bg-[#3B438D] text-white border-[#3B438D]"
                      : "bg-slate-50 text-slate-600 border-slate-200"
                  }`}
                >
                  Apenas Decorativo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setElementKind("CARD_COM_TEXTO");
                    if (slots.length === 0) handleAddSlot();
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                    elementKind === "CARD_COM_TEXTO"
                      ? "bg-purple-600 text-white border-purple-600"
                      : "bg-slate-50 text-slate-600 border-slate-200"
                  }`}
                >
                  Card com Texto
                </button>
              </div>
            </div>
          </div>

          {/* Upload de PNG transparente + Editor visual de áreas de texto dentro do elemento */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 flex flex-col items-center space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
              <div className="w-full flex flex-wrap items-center justify-between gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadPng}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  {uploading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  {imageUrl ? "Trocar PNG" : "Enviar PNG Transparente"}
                </button>

                {elementKind === "CARD_COM_TEXTO" && (
                  <button
                    type="button"
                    onClick={handleAddSlot}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-600 text-white text-xs font-bold hover:bg-purple-700"
                  >
                    <Type className="w-3.5 h-3.5" />+ Adicionar Caixa de Texto no Card
                  </button>
                )}
              </div>

              {/* Área visual quadriculada transparente mostrando o elemento e as caixas demarcadas */}
              <div
                style={{
                  width: `${editorWidth}px`,
                  height: `${editorHeight}px`,
                  position: "relative",
                  backgroundImage:
                    "linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)",
                  backgroundSize: "18px 18px",
                  backgroundPosition: "0 0, 0 9px, 9px -9px, -9px 0px",
                }}
                className="rounded-xl border border-slate-300 overflow-hidden select-none"
                onPointerDown={() => setSelectedSlotId(null)}
              >
                {imageUrl || svgContent ? (
                  <ElementVisual
                    element={previewElementObj}
                    width={editorWidth}
                    height={editorHeight}
                    colorOverride={defaultColor}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-slate-500 p-6 text-center">
                    Clique em &ldquo;Enviar PNG Transparente&rdquo; para carregar seu elemento ou card do Canva.
                  </div>
                )}

                {/* Caixas de texto demarcáveis com drag & resize dentro do Card */}
                {elementKind === "CARD_COM_TEXTO" &&
                  slots.map((slot) => {
                    const isSel = selectedSlotId === slot.id;
                    const scaleFactor = editorWidth / Math.max(1, defaultWidth);
                    return (
                      <div
                        key={slot.id}
                        onPointerDown={(ev) => startSlotDrag(ev, slot)}
                        style={{
                          position: "absolute",
                          left: `${slot.xPct}%`,
                          top: `${slot.yPct}%`,
                          width: `${slot.wPct}%`,
                          height: `${slot.hPct}%`,
                          border: isSel ? "2.5px solid #9333EA" : "2px dashed #D946EF",
                          backgroundColor: slot.backgroundColor || "rgba(217, 70, 239, 0.08)",
                          borderRadius: slot.borderRadius
                            ? `${Math.round(slot.borderRadius * scaleFactor)}px`
                            : "6px",
                          cursor: "move",
                          display: "flex",
                          alignItems: "center",
                          justifyContent:
                            slot.align === "left"
                              ? "flex-start"
                              : slot.align === "right"
                              ? "flex-end"
                              : "center",
                          textAlign: slot.align,
                          color: slot.color,
                          fontSize: `${Math.max(10, Math.round(slot.fontSize * scaleFactor))}px`,
                          fontWeight: slot.fontWeight === "bold" ? 700 : 400,
                          fontStyle: slot.italic ? "italic" : "normal",
                          padding: "0 6px",
                          boxSizing: "border-box",
                        }}
                      >
                        <span
                          style={{
                            position: "absolute",
                            top: -18,
                            left: 0,
                            backgroundColor: isSel ? "#9333EA" : "#C026D3",
                            color: "#fff",
                            fontSize: 10,
                            fontWeight: 700,
                            padding: "1px 6px",
                            borderRadius: 999,
                            whiteSpace: "nowrap",
                            pointerEvents: "none",
                          }}
                        >
                          {slot.label}
                        </span>
                        <span className="truncate w-full">{slot.defaultText}</span>
                        {isSel &&
                          (["nw", "ne", "se", "sw", "e", "s"] as const).map((h) => (
                            <div
                              key={h}
                              onPointerDown={(ev) => startSlotResize(ev, slot, h)}
                              style={{
                                position: "absolute",
                                width: 10,
                                height: 10,
                                borderRadius: 99,
                                backgroundColor: "#fff",
                                border: "2px solid #9333EA",
                                top: h.includes("n") ? -5 : h === "e" ? "50%" : undefined,
                                bottom: h.includes("s") ? -5 : undefined,
                                left: h.includes("w") ? -5 : h === "s" ? "50%" : undefined,
                                right: h.includes("e") ? -5 : undefined,
                                transform:
                                  h === "e"
                                    ? "translateY(-50%)"
                                    : h === "s"
                                    ? "translateX(-50%)"
                                    : undefined,
                                cursor: "pointer",
                              }}
                            />
                          ))}
                      </div>
                    );
                  })}

                {/* Linhas-guia magenta no mini-editor do Card */}
                <svg
                  width={editorWidth}
                  height={editorHeight}
                  style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
                >
                  {activeGuides.map((g, i) =>
                    g.axis === "x" ? (
                      <line
                        key={i}
                        x1={g.pos}
                        y1={g.start}
                        x2={g.pos}
                        y2={g.end}
                        stroke="#D900D9"
                        strokeWidth="1.5"
                        strokeDasharray="5 4"
                      />
                    ) : (
                      <line
                        key={i}
                        x1={g.start}
                        y1={g.pos}
                        x2={g.end}
                        y2={g.pos}
                        stroke="#D900D9"
                        strokeWidth="1.5"
                        strokeDasharray="5 4"
                      />
                    )
                  )}
                </svg>
              </div>
            </div>

            {/* Painel de propriedades da caixa selecionada dentro do elemento */}
            <div className="lg:col-span-5 space-y-4">
              {sourceType === "SVG_RECOLORABLE" && (
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">Cor padrão do vetor:</span>
                  <input
                    type="color"
                    value={defaultColor}
                    onChange={(e) => setDefaultColor(e.target.value)}
                    className="w-8 h-8 rounded cursor-pointer border border-slate-300"
                  />
                </div>
              )}

              {elementKind === "CARD_COM_TEXTO" ? (
                selectedSlot ? (
                  <div className="bg-purple-50/60 border border-purple-200 rounded-xl p-4 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-purple-900">
                        Configurar Caixa de Texto Selecionada
                      </span>
                      <button
                        type="button"
                        onClick={() => removeSlot(selectedSlot.id)}
                        className="text-red-600 hover:underline inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remover
                      </button>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-0.5">
                        Nome do campo (aparece para você preencher na hora de montar a arte)
                      </label>
                      <input
                        type="text"
                        value={selectedSlot.label}
                        onChange={(e) => updateSlot(selectedSlot.id, { label: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-0.5">
                        Texto padrão / exemplo
                      </label>
                      <input
                        type="text"
                        value={selectedSlot.defaultText}
                        onChange={(e) =>
                          updateSlot(selectedSlot.id, { defaultText: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <label className="block">
                        <span className="text-[11px] text-slate-600">Tam. letra</span>
                        <input
                          type="number"
                          min={12}
                          max={120}
                          value={selectedSlot.fontSize}
                          onChange={(e) =>
                            updateSlot(selectedSlot.id, {
                              fontSize: Number(e.target.value) || 28,
                            })
                          }
                          className="w-full mt-0.5 px-2 py-1 rounded-lg border border-slate-300 bg-white"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-slate-600">Cor texto</span>
                        <input
                          type="color"
                          value={selectedSlot.color}
                          onChange={(e) => updateSlot(selectedSlot.id, { color: e.target.value })}
                          className="w-full h-7 mt-0.5 rounded cursor-pointer border border-slate-300"
                        />
                      </label>
                      <div>
                        <span className="text-[11px] text-slate-600 block">Fundo pílula</span>
                        <div className="flex items-center gap-1 mt-0.5">
                          <input
                            type="color"
                            value={selectedSlot.backgroundColor || "#3B438D"}
                            onChange={(e) =>
                              updateSlot(selectedSlot.id, { backgroundColor: e.target.value })
                            }
                            className="w-7 h-7 rounded cursor-pointer border border-slate-300"
                          />
                          {selectedSlot.backgroundColor && (
                            <button
                              type="button"
                              onClick={() => updateSlot(selectedSlot.id, { backgroundColor: "" })}
                              className="p-1 rounded bg-white border border-slate-200"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateSlot(selectedSlot.id, {
                              fontWeight: selectedSlot.fontWeight === "bold" ? "normal" : "bold",
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg border font-bold ${
                            selectedSlot.fontWeight === "bold"
                              ? "bg-[#3B438D] text-white border-[#3B438D]"
                              : "bg-white text-slate-700 border-slate-300"
                          }`}
                        >
                          Negrito
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSlot(selectedSlot.id, { italic: !selectedSlot.italic })
                          }
                          className={`px-2.5 py-1 rounded-lg border italic ${
                            selectedSlot.italic
                              ? "bg-[#3B438D] text-white border-[#3B438D]"
                              : "bg-white text-slate-700 border-slate-300"
                          }`}
                        >
                          Itálico
                        </button>
                      </div>
                      <div className="flex gap-1">
                        {(
                          [
                            ["left", AlignLeft],
                            ["center", AlignCenter],
                            ["right", AlignRight],
                          ] as const
                        ).map(([al, Icon]) => (
                          <button
                            key={al}
                            type="button"
                            onClick={() => updateSlot(selectedSlot.id, { align: al })}
                            className={`p-1.5 rounded-lg border ${
                              selectedSlot.align === al
                                ? "bg-[#3B438D] text-white border-[#3B438D]"
                                : "bg-white text-slate-600 border-slate-300"
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                    Clique em uma caixa de texto sobre o card (ou em &ldquo;+ Adicionar Caixa de Texto&rdquo;) para ajustar nome, cor, fonte e negrito.
                  </div>
                )
              ) : (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
                  Elementos marcados como <strong>Apenas Decorativo</strong> funcionam como
                  figurinhas/ícones/logos: você poderá soltá-los em qualquer arte-base, redimensionar
                  e até mudar a cor (como deixar a Logo ABBAC toda branca em fundos escuros).
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeEditor}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-600"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#238B1E] text-white text-xs font-bold hover:bg-[#1a6e16] disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  {saving ? "Salvando..." : "Salvar Elemento"}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Filtros por Categoria */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setFilterCat("ALL")}
          className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
            filterCat === "ALL"
              ? "bg-[#3B438D] text-white border-[#3B438D]"
              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
          }`}
        >
          Todos ({elements.filter((e) => e.active).length})
        </button>
        {CATEGORIES.map((c) => (
          <button
            key={c.value}
            type="button"
            onClick={() => setFilterCat(c.value)}
            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
              filterCat === c.value
                ? "bg-[#3B438D] text-white border-[#3B438D]"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Grade dos Elementos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filtered.map((el) => {
          const slotCount = parseElementTextSlots(el.textSlotsJson).length;
          return (
            <div
              key={el.id}
              className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex flex-col justify-between gap-3"
            >
              <div className="h-36 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center p-3 overflow-hidden">
                <ElementVisual
                  element={el}
                  width={Math.min(180, Math.round((120 * el.defaultWidth) / Math.max(1, el.defaultHeight)))}
                  height={Math.min(120, Math.round((180 * el.defaultHeight) / Math.max(1, el.defaultWidth)))}
                />
              </div>

              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900 text-sm leading-tight">{el.name}</div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    {el.elementKind === "CARD_COM_TEXTO" ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 font-bold">
                        Card • {slotCount} {slotCount === 1 ? "texto" : "textos"}
                      </span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                        Decorativo
                      </span>
                    )}
                    {el.sourceType === "SVG_RECOLORABLE" && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                        Muda cor
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openEdit(el)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Editar
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
