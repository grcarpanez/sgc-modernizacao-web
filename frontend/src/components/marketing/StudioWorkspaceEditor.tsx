"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlignCenter,
  AlignHorizontalJustifyCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  CopyPlus,
  ImagePlus,
  Layers,
  LayoutGrid,
  Loader2,
  Maximize2,
  Phone,
  Plus,
  Save,
  Sparkles,
  SquareDashed,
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
  type DistanceBadge,
  type SnapGuideLine,
} from "@/lib/snapEngine";
import {
  appendElementOnTop,
  appendZoneOnTop,
  getOrderedStudioLayers,
  parseElementTextSlots,
  parseStudioLayout,
  reorderStudioLayer,
  type DateDisplayFormat,
  type ElementCategory,
  type LayerMoveDirection,
  type MarketingElement,
  type PlacedElement,
  type SemanticZoneType,
  type StudioLayoutData,
  type StudioZone,
  type TextFieldBinding,
  type ZoneBadgeIcon,
} from "@/lib/studioTypes";
import type { ArtChannel, MarketingTemplate } from "@/lib/types";
import { ElementVisual } from "./ElementVisual";
import { SmartPhotoFrameBox, SmartTextZoneBox } from "./ZoneBadgeSvg";

interface StudioWorkspaceEditorProps {
  template: MarketingTemplate;
  elements: MarketingElement[];
  onSaved: (updated: MarketingTemplate) => Promise<void>;
  onDuplicated: (created: MarketingTemplate) => Promise<void>;
  onClose: () => void;
}

const ZONE_META: Record<
  SemanticZoneType,
  { label: string; description: string; badgeBg: string; border: string; icon: React.ReactNode }
> = {
  CONTEUDO_AGENDA: {
    label: "Agenda Médica",
    description: "Onde entram automaticamente os dias e médicos da semana",
    badgeBg: "#3B438D",
    border: "#3B438D",
    icon: <CalendarDays className="w-3.5 h-3.5" />,
  },
  CONTATOS_UNIDADE: {
    label: "Contatos da Unidade",
    description: "Recebe telefones/WhatsApp, endereço (e futuros campos de contato)",
    badgeBg: "#238B1E",
    border: "#238B1E",
    icon: <Phone className="w-3.5 h-3.5" />,
  },
  AREA_LIVRE: {
    label: "Área Livre",
    description: "Espaço útil seguro para encaixar cards, avisos e campanhas",
    badgeBg: "#7C3AED",
    border: "#7C3AED",
    icon: <SquareDashed className="w-3.5 h-3.5" />,
  },
  CAMPO_TEXTO: {
    label: "Caixa de Texto",
    description: "Texto fixo, variável ou ligado ao profissional, data ou unidade",
    badgeBg: "#0F766E",
    border: "#0F766E",
    icon: <Type className="w-3.5 h-3.5" />,
  },
  FOTO_PROFISSIONAL: {
    label: "Foto do Profissional",
    description: "Moldura que puxa a foto do médico (e permite trocar com 1 clique na arte)",
    badgeBg: "#0369A1",
    border: "#0369A1",
    icon: <Camera className="w-3.5 h-3.5" />,
  },
};

const BINDING_LABELS: Record<TextFieldBinding, string> = {
  FIXED: "Texto fixo (ninguém altera na criação)",
  CUSTOM: "Texto livre (vira campo na criação)",
  PROFESSIONAL_SPECIALTY: "Especialidade do profissional",
  PROFESSIONAL_NAME: "Nome do profissional",
  PROFESSIONAL_CRM: "Registro profissional (CRM/CRO/CRP)",
  EVENT_DATE: "Data do atendimento (calendário)",
  UNIT_PHONE: "Telefone / WhatsApp principal da unidade",
  UNIT_ALL_PHONES: "Todos os telefones da unidade",
  UNIT_ADDRESS: "Endereço da unidade",
  UNIT_NAME: "Nome da unidade",
};

const QUICK_COLORS = [
  { label: "Branco", hex: "#FFFFFF" },
  { label: "Azul ABBAC", hex: "#3B438D" },
  { label: "Verde ABBAC", hex: "#238B1E" },
  { label: "WhatsApp", hex: "#65CF72" },
  { label: "Rosa Campanha", hex: "#D63384" },
  { label: "Preto", hex: "#000000" },
];

const CATEGORY_LABELS: Record<"ALL" | ElementCategory, string> = {
  ALL: "Todos",
  CARDS: "Cards",
  LOGO: "Logos",
  SAUDE: "Saúde",
  AVISO: "Avisos",
  AGENDA: "Agenda",
  DECORATIVO: "Decor.",
};

type SelectedItem = { kind: "zone"; id: string } | { kind: "element"; id: string } | null;

export function StudioWorkspaceEditor({
  template,
  elements,
  onSaved,
  onDuplicated,
  onClose,
}: StudioWorkspaceEditorProps) {
  const [channel, setChannel] = useState<ArtChannel>("FEED");
  const [name, setName] = useState(template.name);
  const [bgColor, setBgColor] = useState(template.backgroundColor || "#FFFFFF");
  const [primaryColor, setPrimaryColor] = useState(template.primaryColor || "#3B438D");
  const [secondaryColor, setSecondaryColor] = useState(template.secondaryColor || "#238B1E");
  const [feedBgUrl, setFeedBgUrl] = useState<string | null>(template.backgroundImageFeedUrl);
  const [storyBgUrl, setStoryBgUrl] = useState<string | null>(template.backgroundImageStoryUrl);

  const [feedLayout, setFeedLayout] = useState<StudioLayoutData>(() =>
    parseStudioLayout(template.feedLayoutJson)
  );
  const [storyLayout, setStoryLayout] = useState<StudioLayoutData>(() =>
    parseStudioLayout(template.storyLayoutJson)
  );

  const [selected, setSelected] = useState<SelectedItem>(null);
  const [elementCategoryFilter, setElementCategoryFilter] = useState<"ALL" | ElementCategory>("ALL");
  const [showAddZoneMenu, setShowAddZoneMenu] = useState(false);

  // Guias-ímã e distâncias ao vivo (estilo Canva!)
  const [activeGuides, setActiveGuides] = useState<SnapGuideLine[]>([]);
  const [activeDistances, setActiveDistances] = useState<DistanceBadge[]>([]);

  // Estados de upload / salvamento / salvar cópia
  const [uploadingBg, setUploadingBg] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showCopyModal, setShowCopyModal] = useState(false);
  const [copyName, setCopyName] = useState(`${template.name} — Cópia`);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Dimensões reais do canvas: Feed 1080x1350 (padrão oficial Instagram!) e Story 1080x1920
  const canvasWidth = 1080;
  const canvasHeight = channel === "STORY" ? 1920 : 1350;
  const displayWidth = channel === "STORY" ? 390 : 480;
  const displayScale = displayWidth / canvasWidth;
  const displayHeight = Math.round(canvasHeight * displayScale);

  const currentLayout = channel === "STORY" ? storyLayout : feedLayout;
  const setCurrentLayout = channel === "STORY" ? setStoryLayout : setFeedLayout;
  const currentBgUrl = channel === "STORY" ? storyBgUrl : feedBgUrl;
  const setCurrentBgUrl = channel === "STORY" ? setStoryBgUrl : setFeedBgUrl;

  const elementMap = useMemo(() => new Map(elements.map((e) => [e.id, e])), [elements]);

  const orderedLayers = useMemo(() => getOrderedStudioLayers(currentLayout), [currentLayout]);

  const zoneMap = useMemo(
    () => new Map(currentLayout.zones.map((z) => [z.id, z])),
    [currentLayout.zones]
  );

  const placedElementMap = useMemo(
    () => new Map(currentLayout.placedElements.map((e) => [e.id, e])),
    [currentLayout.placedElements]
  );

  const selectedLayerIndex = useMemo(() => {
    if (!selected) return -1;
    return orderedLayers.findIndex(
      (item) => item.kind === selected.kind && item.id === selected.id
    );
  }, [selected, orderedLayers]);

  const canMoveSelectedUp =
    selectedLayerIndex !== -1 && selectedLayerIndex < orderedLayers.length - 1;
  const canMoveSelectedDown = selectedLayerIndex > 0;

  const allBoxes: BoxRect[] = useMemo(() => {
    const list: BoxRect[] = [];
    for (const z of currentLayout.zones) {
      list.push({ id: `zone:${z.id}`, x: z.x, y: z.y, width: z.width, height: z.height });
    }
    for (const el of currentLayout.placedElements) {
      list.push({ id: `el:${el.id}`, x: el.x, y: el.y, width: el.width, height: el.height });
    }
    return list;
  }, [currentLayout]);

  const selectedZone = useMemo(
    () =>
      selected?.kind === "zone"
        ? currentLayout.zones.find((z) => z.id === selected.id) ?? null
        : null,
    [selected, currentLayout.zones]
  );

  const selectedPlacedElement = useMemo(
    () =>
      selected?.kind === "element"
        ? currentLayout.placedElements.find((e) => e.id === selected.id) ?? null
        : null,
    [selected, currentLayout.placedElements]
  );

  const selectedElementDef = useMemo(
    () => (selectedPlacedElement ? elementMap.get(selectedPlacedElement.elementId) ?? null : null),
    [selectedPlacedElement, elementMap]
  );

  const notify = (type: "ok" | "err", text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback((prev) => (prev?.text === text ? null : prev)), 3500);
  };

  // Atualizar zona ou elemento
  const updateZone = useCallback(
    (id: string, patch: Partial<StudioZone>) => {
      setCurrentLayout((prev) => ({
        ...prev,
        zones: prev.zones.map((z) => (z.id === id ? { ...z, ...patch } : z)),
      }));
    },
    [setCurrentLayout]
  );

  const updatePlacedElement = useCallback(
    (id: string, patch: Partial<PlacedElement>) => {
      setCurrentLayout((prev) => ({
        ...prev,
        placedElements: prev.placedElements.map((e) => (e.id === id ? { ...e, ...patch } : e)),
      }));
    },
    [setCurrentLayout]
  );

  // Adicionar nova zona semântica (obrigando escolher o papel dela!)
  const handleAddZone = (type: SemanticZoneType) => {
    const id = `zone-${Date.now()}`;
    let newZone: StudioZone;

    if (type === "CONTEUDO_AGENDA") {
      newZone = {
        id,
        type,
        label: "Agenda Médica",
        x: 54,
        y: channel === "STORY" ? 360 : 210,
        width: 972,
        height: channel === "STORY" ? 1120 : 840,
      };
    } else if (type === "CONTATOS_UNIDADE") {
      newZone = {
        id,
        type,
        label: "Contatos da Unidade",
        x: 48,
        y: channel === "STORY" ? 1580 : 1140,
        width: 984,
        height: 165,
        contactFields: { includePhones: true, includeAddress: true, includeEmail: false },
      };
    } else if (type === "AREA_LIVRE") {
      newZone = {
        id,
        type,
        label: "Área Livre",
        x: 90,
        y: channel === "STORY" ? 360 : 220,
        width: 900,
        height: 820,
      };
    } else if (type === "FOTO_PROFISSIONAL") {
      newZone = {
        id,
        type,
        label: "Foto do Profissional",
        x: 548,
        y: channel === "STORY" ? 530 : 384,
        width: 456,
        height: 580,
        rotation: 0,
        photoStyle: {
          shape: "rounded",
          borderRadius: 34,
          borderColor: "#639F57",
          borderWidth: 8,
          backgroundColor: "#E2E8F0",
          fitMode: "cover",
        },
      };
    } else {
      newZone = {
        id,
        type,
        label: "Novo Texto",
        x: 140,
        y: Math.round(canvasHeight * 0.42),
        width: 800,
        height: 110,
        rotation: 0,
        textStyle: {
          defaultText: "Digite o texto aqui",
          fontSize: 40,
          fontWeight: "bold",
          italic: false,
          fontFamily: "body",
          color: "#1E2554",
          backgroundColor: "",
          borderRadius: 14,
          align: "center",
          binding: "CUSTOM",
          fieldLabel: "Texto",
          badgeIcon: "none",
          badgeBgColor: "#3B438D",
          autoFit: true,
        },
      };
    }

    setCurrentLayout((prev) => appendZoneOnTop(prev, newZone));
    setSelected({ kind: "zone", id });
    setShowAddZoneMenu(false);
  };

  // Adicionar elemento da Biblioteca na área de trabalho
  const handleDropElement = (el: MarketingElement) => {
    const id = `pel-${Date.now()}`;
    const w = Math.min(el.defaultWidth || 160, canvasWidth - 80);
    const ratio = (el.defaultHeight || 160) / Math.max(1, el.defaultWidth || 160);
    const h = Math.round(w * ratio);
    const slots = parseElementTextSlots(el.textSlotsJson);
    const defaultTextValues: Record<string, string> = {};
    for (const s of slots) {
      defaultTextValues[s.id] = s.defaultText;
    }

    const placed: PlacedElement = {
      id,
      elementId: el.id,
      x: Math.round((canvasWidth - w) / 2),
      y: Math.round((canvasHeight - h) / 2),
      width: w,
      height: h,
      rotation: 0,
      colorOverride: el.defaultColor,
      monochromeTint: false,
      textValues: defaultTextValues,
    };

    setCurrentLayout((prev) => appendElementOnTop(prev, placed));
    setSelected({ kind: "element", id });
  };

  // Arrastar (mover) com guias-ímã estilo Canva
  const startDrag = (
    e: React.PointerEvent,
    kind: "zone" | "element",
    id: string,
    initRect: { x: number; y: number; width: number; height: number }
  ) => {
    e.stopPropagation();
    setSelected({ kind, id });

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const boxKey = `${kind === "zone" ? "zone" : "el"}:${id}`;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startClientX) / displayScale;
      const dy = (ev.clientY - startClientY) / displayScale;
      const raw: BoxRect = {
        id: boxKey,
        x: initRect.x + dx,
        y: initRect.y + dy,
        width: initRect.width,
        height: initRect.height,
      };
      const snap = computeSnapForMove(raw, allBoxes, canvasWidth, canvasHeight, 9);
      setActiveGuides(snap.guides);
      setActiveDistances(snap.distances);

      if (kind === "zone") {
        updateZone(id, { x: snap.x, y: snap.y });
      } else {
        updatePlacedElement(id, { x: snap.x, y: snap.y });
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setActiveGuides([]);
      setActiveDistances([]);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Redimensionar com 8 alças + guias-ímã
  const startResize = (
    e: React.PointerEvent,
    kind: "zone" | "element",
    id: string,
    handle: string,
    initRect: { x: number; y: number; width: number; height: number },
    lockAspect: boolean
  ) => {
    e.stopPropagation();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const boxKey = `${kind === "zone" ? "zone" : "el"}:${id}`;
    const aspect = initRect.width / Math.max(1, initRect.height);

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startClientX) / displayScale;
      const dy = (ev.clientY - startClientY) / displayScale;
      let { x, y, width, height } = initRect;

      if (handle.includes("e")) width = Math.max(40, initRect.width + dx);
      if (handle.includes("s")) height = Math.max(32, initRect.height + dy);
      if (handle.includes("w")) {
        const nextW = Math.max(40, initRect.width - dx);
        x = initRect.x + (initRect.width - nextW);
        width = nextW;
      }
      if (handle.includes("n")) {
        const nextH = Math.max(32, initRect.height - dy);
        y = initRect.y + (initRect.height - nextH);
        height = nextH;
      }

      if (lockAspect && handle.length === 2) {
        height = Math.max(32, Math.round(width / aspect));
      }

      const snap = computeSnapForResize(
        { id: boxKey, x, y, width, height },
        handle,
        allBoxes,
        canvasWidth,
        canvasHeight,
        9
      );
      setActiveGuides(snap.guides);
      setActiveDistances(snap.distances);

      if (kind === "zone") {
        updateZone(id, { x: snap.x, y: snap.y, width: snap.width, height: snap.height });
      } else {
        updatePlacedElement(id, { x: snap.x, y: snap.y, width: snap.width, height: snap.height });
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setActiveGuides([]);
      setActiveDistances([]);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Ações rápidas da barra superior (centralizar, largura cheia, duplicar, camadas, apagar)
  const alignSelected = (mode: "centerH" | "centerV" | "fullWidth") => {
    if (!selected) return;
    if (selected.kind === "zone" && selectedZone) {
      if (mode === "centerH") {
        updateZone(selectedZone.id, { x: Math.round((canvasWidth - selectedZone.width) / 2) });
      } else if (mode === "centerV") {
        updateZone(selectedZone.id, { y: Math.round((canvasHeight - selectedZone.height) / 2) });
      } else {
        updateZone(selectedZone.id, { x: 48, width: canvasWidth - 96 });
      }
    } else if (selected.kind === "element" && selectedPlacedElement) {
      if (mode === "centerH") {
        updatePlacedElement(selectedPlacedElement.id, {
          x: Math.round((canvasWidth - selectedPlacedElement.width) / 2),
        });
      } else if (mode === "centerV") {
        updatePlacedElement(selectedPlacedElement.id, {
          y: Math.round((canvasHeight - selectedPlacedElement.height) / 2),
        });
      } else {
        updatePlacedElement(selectedPlacedElement.id, { x: 60, width: canvasWidth - 120 });
      }
    }
  };

  const duplicateSelected = () => {
    if (!selected) return;
    if (selected.kind === "zone" && selectedZone) {
      const clone: StudioZone = {
        ...selectedZone,
        id: `zone-${Date.now()}`,
        x: Math.min(canvasWidth - selectedZone.width, selectedZone.x + 24),
        y: Math.min(canvasHeight - selectedZone.height, selectedZone.y + 24),
      };
      setCurrentLayout((prev) => appendZoneOnTop(prev, clone));
      setSelected({ kind: "zone", id: clone.id });
    } else if (selected.kind === "element" && selectedPlacedElement) {
      const clone: PlacedElement = {
        ...selectedPlacedElement,
        id: `pel-${Date.now()}`,
        x: Math.min(canvasWidth - selectedPlacedElement.width, selectedPlacedElement.x + 24),
        y: Math.min(canvasHeight - selectedPlacedElement.height, selectedPlacedElement.y + 24),
        textValues: { ...(selectedPlacedElement.textValues || {}) },
      };
      setCurrentLayout((prev) => appendElementOnTop(prev, clone));
      setSelected({ kind: "element", id: clone.id });
    }
  };

  const moveLayer = useCallback(
    (target: { kind: "zone" | "element"; id: string }, dir: LayerMoveDirection) => {
      setCurrentLayout((prev) => reorderStudioLayer(prev, target, dir));
    },
    [setCurrentLayout]
  );

  const reorderSelected = useCallback(
    (dir: LayerMoveDirection) => {
      if (!selected) return;
      moveLayer(selected, dir);
    },
    [selected, moveLayer]
  );

  const deleteSelected = useCallback(() => {
    if (!selected) return;
    if (selected.kind === "zone") {
      setCurrentLayout((prev) => ({
        ...prev,
        zones: prev.zones.filter((z) => z.id !== selected.id),
      }));
    } else {
      setCurrentLayout((prev) => ({
        ...prev,
        placedElements: prev.placedElements.filter((e) => e.id !== selected.id),
      }));
    }
    setSelected(null);
  }, [selected, setCurrentLayout]);

  // Atalhos de teclado para ajuste fino em pixels (Setas e Delete)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (!selected) return;

      const step = e.shiftKey ? 10 : 1;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        deleteSelected();
        return;
      }
      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
      e.preventDefault();

      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;

      if (selected.kind === "zone" && selectedZone) {
        updateZone(selectedZone.id, {
          x: Math.max(0, Math.min(canvasWidth - selectedZone.width, selectedZone.x + dx)),
          y: Math.max(0, Math.min(canvasHeight - selectedZone.height, selectedZone.y + dy)),
        });
      } else if (selected.kind === "element" && selectedPlacedElement) {
        updatePlacedElement(selectedPlacedElement.id, {
          x: Math.max(0, Math.min(canvasWidth - selectedPlacedElement.width, selectedPlacedElement.x + dx)),
          y: Math.max(0, Math.min(canvasHeight - selectedPlacedElement.height, selectedPlacedElement.y + dy)),
        });
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    selected,
    selectedZone,
    selectedPlacedElement,
    canvasWidth,
    canvasHeight,
    deleteSelected,
    updateZone,
    updatePlacedElement,
  ]);

  // Upload direto de PNG do computador para a base atual (Feed ou Story)
  const handleBgFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBg(true);
    try {
      const uploaded = await marketingApi.uploadImage(file);
      setCurrentBgUrl(uploaded.url);
      notify(
        "ok",
        `Imagem de fundo (${channel === "STORY" ? "Story" : "Feed"}) enviada com sucesso!`
      );
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Erro ao enviar imagem.");
    } finally {
      setUploadingBg(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Regra obrigatória de par Feed + Story: se o usuário subiu PNG em um formato, exige o PNG do outro
  // para nunca expandir com faixas brancas!
  const validateDualPngRule = (): boolean => {
    const hasFeed = Boolean(feedBgUrl && feedBgUrl.trim());
    const hasStory = Boolean(storyBgUrl && storyBgUrl.trim());
    if (hasFeed && !hasStory) {
      setChannel("STORY");
      notify(
        "err",
        "Você anexou o PNG do Feed (1080×1350), mas faltou anexar o PNG do Story (1080×1920)! Troquei para a aba Story para você enviar e evitar faixas brancas."
      );
      return false;
    }
    if (!hasFeed && hasStory) {
      setChannel("FEED");
      notify(
        "err",
        "Você anexou o PNG do Story (1080×1920), mas faltou anexar o PNG do Feed (1080×1350)! Troquei para a aba Feed para você enviar."
      );
      return false;
    }
    return true;
  };

  // Salvar alterações na Base atual
  const handleSave = async () => {
    if (!validateDualPngRule()) return;
    setSaving(true);
    try {
      const updated = await marketingApi.updateTemplate(template.id, {
        code: template.code,
        name: name.trim() || template.name,
        postType: template.postType,
        primaryColor,
        secondaryColor,
        whatsappColor: template.whatsappColor,
        titleShadowColor: template.titleShadowColor,
        textColor: template.textColor,
        backgroundColor: bgColor,
        titleLine1: template.titleLine1,
        titleLine2: template.titleLine2,
        footerCtaText: template.footerCtaText,
        backgroundImageFeedUrl: feedBgUrl,
        backgroundImageStoryUrl: storyBgUrl,
        feedLayoutJson: JSON.stringify(feedLayout),
        storyLayoutJson: JSON.stringify(storyLayout),
        isDefault: template.isDefault,
        active: template.active,
      });
      await onSaved(updated);
      notify("ok", "Arte-base salva com sucesso!");
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Erro ao salvar base.");
    } finally {
      setSaving(false);
    }
  };

  // Salvar como Cópia (cria nova Base com novo nome preservando a original intacta!)
  const handleSaveAsCopy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!copyName.trim()) return;
    if (!validateDualPngRule()) return;
    setSaving(true);
    try {
      const baseCode = copyName
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 42);

      const created = await marketingApi.createTemplate({
        code: `${baseCode || "BASE"}_${Date.now().toString().slice(-4)}`,
        name: copyName.trim(),
        postType: template.postType,
        primaryColor,
        secondaryColor,
        whatsappColor: template.whatsappColor,
        titleShadowColor: template.titleShadowColor,
        textColor: template.textColor,
        backgroundColor: bgColor,
        titleLine1: template.titleLine1,
        titleLine2: template.titleLine2,
        footerCtaText: template.footerCtaText,
        backgroundImageFeedUrl: feedBgUrl,
        backgroundImageStoryUrl: storyBgUrl,
        feedLayoutJson: JSON.stringify(feedLayout),
        storyLayoutJson: JSON.stringify(storyLayout),
        isDefault: false,
        active: true,
      });
      setShowCopyModal(false);
      await onDuplicated(created);
      notify("ok", `Nova base "${created.name}" salva com sucesso!`);
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Erro ao salvar cópia da base.");
    } finally {
      setSaving(false);
    }
  };

  const filteredElements = elements.filter(
    (el) => el.active && (elementCategoryFilter === "ALL" || el.category === elementCategoryFilter)
  );

  const renderResizeHandles = (
    kind: "zone" | "element",
    id: string,
    rect: { x: number; y: number; width: number; height: number },
    lockAspect: boolean
  ) => {
    const handles: { key: string; style: React.CSSProperties; cursor: string }[] = [
      { key: "nw", style: { top: -6, left: -6 }, cursor: "nwse-resize" },
      { key: "n", style: { top: -5, left: "50%", transform: "translateX(-50%)" }, cursor: "ns-resize" },
      { key: "ne", style: { top: -6, right: -6 }, cursor: "nesw-resize" },
      { key: "e", style: { top: "50%", right: -5, transform: "translateY(-50%)" }, cursor: "ew-resize" },
      { key: "se", style: { bottom: -6, right: -6 }, cursor: "nwse-resize" },
      { key: "s", style: { bottom: -5, left: "50%", transform: "translateX(-50%)" }, cursor: "ns-resize" },
      { key: "sw", style: { bottom: -6, left: -6 }, cursor: "nesw-resize" },
      { key: "w", style: { top: "50%", left: -5, transform: "translateY(-50%)" }, cursor: "ew-resize" },
    ];
    return handles.map((h) => (
      <div
        key={h.key}
        onPointerDown={(ev) => startResize(ev, kind, id, h.key, rect, lockAspect)}
        style={{
          position: "absolute",
          width: h.key.length === 2 ? 12 : 10,
          height: h.key.length === 2 ? 12 : 10,
          borderRadius: h.key.length === 2 ? "9999px" : "3px",
          backgroundColor: "#FFFFFF",
          border: "2px solid #9333EA",
          cursor: h.cursor,
          pointerEvents: "auto",
          zIndex: 40,
          ...h.style,
        }}
      />
    ));
  };

  const renderLayerOrderControls = () => {
    if (!selected || selectedLayerIndex === -1) return null;
    const total = orderedLayers.length;
    const levelNumber = selectedLayerIndex + 1;
    const positionLabel =
      total <= 1
        ? "Única camada"
        : levelNumber === total
        ? `Nível ${levelNumber} de ${total} (Frente)`
        : levelNumber === 1
        ? `Nível 1 de ${total} (Fundo)`
        : `Nível ${levelNumber} de ${total}`;

    return (
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#3B438D]" />
            Camada na Arte
          </span>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
            {positionLabel}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => reorderSelected("up")}
            disabled={!canMoveSelectedUp}
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-slate-700 hover:bg-indigo-50 hover:border-[#3B438D] hover:text-[#3B438D] disabled:opacity-40 disabled:hover:bg-white disabled:hover:border-slate-300 disabled:hover:text-slate-700 transition"
            title="Subir 1 camada (mais à frente)"
          >
            <ArrowUp className="w-3.5 h-3.5" />
            Subir nível
          </button>
          <button
            type="button"
            onClick={() => reorderSelected("down")}
            disabled={!canMoveSelectedDown}
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-slate-700 hover:bg-indigo-50 hover:border-[#3B438D] hover:text-[#3B438D] disabled:opacity-40 disabled:hover:bg-white disabled:hover:border-slate-300 disabled:hover:text-slate-700 transition"
            title="Descer 1 camada (mais atrás)"
          >
            <ArrowDown className="w-3.5 h-3.5" />
            Descer nível
          </button>
          <button
            type="button"
            onClick={() => reorderSelected("front")}
            disabled={!canMoveSelectedUp}
            className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white text-[10px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 transition"
            title="Trazer para a frente de todos os outros itens"
          >
            <ArrowUpToLine className="w-3 h-3" />
            Frente de tudo
          </button>
          <button
            type="button"
            onClick={() => reorderSelected("back")}
            disabled={!canMoveSelectedDown}
            className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white text-[10px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 transition"
            title="Enviar para trás de todos os outros itens"
          >
            <ArrowDownToLine className="w-3 h-3" />
            Fundo de tudo
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Barra Superior do Estúdio */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            ← Voltar às Bases
          </button>
          <div>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="font-bold text-slate-900 text-base border-b border-transparent hover:border-slate-300 focus:border-[#3B438D] focus:outline-none px-1"
              title="Clique para editar o nome desta base"
            />
            <div className="text-[11px] text-slate-500 px-1">
              Área de Trabalho Visual • Arraste, redimensione e alinhe com as linhas-guia magenta
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Alternador Feed (1080x1350) vs Story (1080x1920) com indicador de PNG obrigatório nos dois */}
          <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setChannel("FEED");
                setSelected(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                channel === "FEED" ? "bg-[#3B438D] text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Feed (1080×1350)
              {feedBgUrl ? (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200">
                  PNG ✓
                </span>
              ) : storyBgUrl ? (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-400 text-amber-950">
                  Falta PNG
                </span>
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => {
                setChannel("STORY");
                setSelected(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                channel === "STORY" ? "bg-[#3B438D] text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Story (1080×1920)
              {storyBgUrl ? (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200">
                  PNG ✓
                </span>
              ) : feedBgUrl ? (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-400 text-amber-950">
                  Falta PNG
                </span>
              ) : null}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setCopyName(`${name} — Cópia`);
              setShowCopyModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#3B438D]/30 bg-indigo-50 text-[#3B438D] text-xs font-bold hover:bg-indigo-100"
          >
            <CopyPlus className="w-4 h-4" />
            Salvar como Cópia
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#238B1E] text-white text-xs font-bold hover:bg-[#1a6e16] disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? "Salvando..." : "Salvar Base"}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
            feedback.type === "ok"
              ? "bg-emerald-50 text-emerald-900 border-emerald-200"
              : "bg-red-50 text-red-800 border-red-200"
          }`}
        >
          <Check className="w-4 h-4" />
          {feedback.text}
        </div>
      )}

      {/* Modal Salvar como Cópia */}
      {showCopyModal && (
        <form
          onSubmit={handleSaveAsCopy}
          className="bg-indigo-50 border-2 border-[#3B438D]/30 rounded-2xl p-4 flex flex-wrap items-end justify-between gap-3"
        >
          <div className="flex-1 min-w-[260px]">
            <label className="block text-xs font-bold text-[#3B438D] mb-1">
              Nome da nova cópia (a base original continua intacta!):
            </label>
            <input
              type="text"
              value={copyName}
              onChange={(e) => setCopyName(e.target.value)}
              placeholder="Ex.: Agenda Dezembro com Aviso de Feriado"
              className="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-white text-sm"
              required
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCopyModal(false)}
              className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-600"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#3B438D] text-white text-xs font-bold hover:bg-[#2d3573]"
            >
              Criar Nova Base
            </button>
          </div>
        </form>
      )}

      {/* Corpo Principal em 3 Colunas: Ferramentas (Esq) | Canvas Interativo (Centro) | Propriedades (Dir) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* COLUNA ESQUERDA: Fundo PNG + Marcar Áreas + Biblioteca de Elementos */}
        <div className="xl:col-span-3 space-y-4">
          {/* 1. Fundo ("Papel Timbrado") */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <ImagePlus className="w-4 h-4 text-[#3B438D]" />
              Papel Timbrado ({channel === "STORY" ? "Story 1080×1920" : "Feed 1080×1350"})
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleBgFileSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingBg}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#3B438D] text-white text-xs font-bold hover:bg-[#2d3573] disabled:opacity-50"
            >
              {uploadingBg ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              {uploadingBg
                ? "Enviando PNG..."
                : currentBgUrl
                ? "Trocar imagem PNG de fundo"
                : "Enviar PNG do Canva"}
            </button>

            {currentBgUrl && (
              <button
                type="button"
                onClick={() => setCurrentBgUrl(null)}
                className="w-full px-3 py-1.5 rounded-lg border border-red-200 text-red-600 text-[11px] font-semibold hover:bg-red-50"
              >
                Remover PNG (usar fundo liso)
              </button>
            )}

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] font-semibold text-slate-600">Cor de fundo:</span>
              <div className="flex items-center gap-1.5">
                {["#FFFFFF", "#3B438D", "#238B1E", "#F8FAFC"].map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setBgColor(hex)}
                    className={`w-5 h-5 rounded-md border ${
                      bgColor.toUpperCase() === hex ? "ring-2 ring-purple-500" : "border-slate-300"
                    }`}
                    style={{ backgroundColor: hex }}
                    title={hex}
                  />
                ))}
                <input
                  type="color"
                  value={bgColor}
                  onChange={(e) => setBgColor(e.target.value)}
                  className="w-6 h-6 rounded cursor-pointer border-0"
                />
              </div>
            </div>
          </div>

          {/* 2. Marcar Área Semântica (obriga selecionar o tipo!) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
            <button
              type="button"
              onClick={() => setShowAddZoneMenu((v) => !v)}
              className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-purple-600 text-white text-xs font-bold hover:bg-purple-700"
            >
              <span className="inline-flex items-center gap-1.5">
                <Plus className="w-4 h-4" />
                Marcar Nova Área na Arte
              </span>
              <span className="text-[10px] opacity-85">{showAddZoneMenu ? "▲" : "▼"}</span>
            </button>

            {showAddZoneMenu && (
              <div className="space-y-1.5 pt-1">
                {(Object.keys(ZONE_META) as SemanticZoneType[]).map((zType) => {
                  const meta = ZONE_META[zType];
                  return (
                    <button
                      key={zType}
                      type="button"
                      onClick={() => handleAddZone(zType)}
                      className="w-full text-left p-2.5 rounded-xl border border-slate-200 hover:border-purple-400 hover:bg-purple-50/40 transition"
                    >
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                        <span
                          className="w-6 h-6 rounded-lg text-white flex items-center justify-center shrink-0"
                          style={{ backgroundColor: meta.badgeBg }}
                        >
                          {meta.icon}
                        </span>
                        {meta.label}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                        {meta.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Biblioteca de Elementos (clique para inserir na arte!) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <LayoutGrid className="w-4 h-4 text-[#3B438D]" />
              Biblioteca de Elementos
            </div>

            <div className="flex flex-wrap gap-1">
              {(Object.keys(CATEGORY_LABELS) as ("ALL" | ElementCategory)[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setElementCategoryFilter(cat)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition ${
                    elementCategoryFilter === cat
                      ? "bg-[#3B438D] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 max-h-[360px] overflow-y-auto pr-1">
              {filteredElements.map((el) => (
                <button
                  key={el.id}
                  type="button"
                  onClick={() => handleDropElement(el)}
                  className="p-2.5 rounded-xl border border-slate-200 hover:border-[#3B438D] hover:bg-indigo-50/40 transition flex flex-col items-center gap-1.5 text-center group"
                  title={`Clique para adicionar "${el.name}" na arte`}
                >
                  <div className="w-16 h-16 flex items-center justify-center overflow-hidden">
                    <ElementVisual
                      element={el}
                      width={60}
                      height={Math.min(60, Math.round((60 * el.defaultHeight) / Math.max(1, el.defaultWidth)))}
                    />
                  </div>
                  <div className="text-[11px] font-semibold text-slate-700 leading-tight line-clamp-2">
                    {el.name}
                  </div>
                  {el.elementKind === "CARD_COM_TEXTO" && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-700 font-bold">
                      Card com Texto
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* COLUNA CENTRAL: CANVAS INTERATIVO COM GUIAS-ÍMÃ MAGENTA (ESTILO CANVA!) */}
        <div className="xl:col-span-6 flex flex-col items-center space-y-3">
          {/* Barra rápida de alinhamento (aparece ativa quando algo está selecionado) */}
          <div className="w-full bg-white rounded-xl border border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => alignSelected("centerH")}
                disabled={!selected}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                title="Centralizar na horizontal"
              >
                <AlignHorizontalJustifyCenter className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => alignSelected("centerV")}
                disabled={!selected}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                title="Centralizar na vertical"
              >
                <AlignVerticalJustifyCenter className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => alignSelected("fullWidth")}
                disabled={!selected}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                title="Expandir na largura útil da arte"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <span className="w-px h-5 bg-slate-200 mx-1" />
              <button
                type="button"
                onClick={() => reorderSelected("up")}
                disabled={!canMoveSelectedUp}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                title="Subir 1 nível (trazer para frente)"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => reorderSelected("down")}
                disabled={!canMoveSelectedDown}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                title="Descer 1 nível (enviar para trás)"
              >
                <ArrowDown className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => reorderSelected("front")}
                disabled={!canMoveSelectedUp}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                title="Trazer para a frente de tudo (topo)"
              >
                <ArrowUpToLine className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => reorderSelected("back")}
                disabled={!canMoveSelectedDown}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                title="Enviar para trás de tudo (fundo)"
              >
                <ArrowDownToLine className="w-4 h-4" />
              </button>
              <span className="w-px h-5 bg-slate-200 mx-1" />
              <button
                type="button"
                onClick={duplicateSelected}
                disabled={!selected}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                title="Duplicar item selecionado"
              >
                <Copy className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={deleteSelected}
                disabled={!selected}
                className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 disabled:opacity-35"
                title="Remover item selecionado (Delete)"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            <div className="text-[11px] text-slate-500">
              {canvasWidth} × {canvasHeight} px • Dica: use as setas do teclado p/ ajuste fino
            </div>
          </div>

          {/* Moldura interativa da arte */}
          <div
            className="rounded-xl shadow-lg border border-slate-300 overflow-hidden bg-white select-none"
            style={{ width: `${displayWidth}px`, height: `${displayHeight}px`, position: "relative" }}
            onPointerDown={() => setSelected(null)}
          >
            {/* Camada em escala real 1080x1350 ou 1080x1920 */}
            <div
              style={{
                width: `${canvasWidth}px`,
                height: `${canvasHeight}px`,
                transform: `scale(${displayScale})`,
                transformOrigin: "top left",
                position: "relative",
                backgroundColor: bgColor,
                backgroundImage: currentBgUrl ? `url(${currentBgUrl})` : undefined,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }}
            >
              {/* Referência visual do modelo vetorial padrão quando a base de Agenda ainda não tem PNG enviado */}
              {!currentBgUrl && template.postType === "AGENDA_SEMANAL" && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    pointerEvents: "none",
                    zIndex: 0,
                    opacity: 0.72,
                  }}
                >
                  <svg
                    width={canvasWidth}
                    height={canvasHeight}
                    viewBox={`0 0 ${canvasWidth} ${canvasHeight}`}
                    style={{ position: "absolute", inset: 0 }}
                  >
                    <g fill={primaryColor}>
                      <rect x="-18" y="-34" width="54" height="148" rx="14" />
                      <rect x="-66" y="14" width="150" height="54" rx="14" />
                    </g>
                    <g fill={secondaryColor} transform="translate(88, 22)">
                      <rect x="20" y="0" width="18" height="58" rx="5" />
                      <rect x="0" y="20" width="58" height="18" rx="5" />
                    </g>
                    <g fill={secondaryColor} transform="translate(10, 108)">
                      <rect x="25" y="0" width="22" height="72" rx="6" />
                      <rect x="0" y="25" width="72" height="22" rx="6" />
                    </g>
                    <g fill={primaryColor} fillOpacity="0.92" transform={`translate(${canvasWidth - 75}, 16)`}>
                      <rect x="44" y="0" width="44" height="122" rx="12" />
                      <rect x="0" y="39" width="122" height="44" rx="12" />
                    </g>
                  </svg>
                  <div
                    style={{
                      position: "absolute",
                      top: channel === "STORY" ? "54px" : "18px",
                      left: 0,
                      right: 0,
                      textAlign: "center",
                    }}
                  >
                    <div
                      className="font-art-serif font-bold uppercase"
                      style={{ color: primaryColor, fontSize: "84px", lineHeight: 0.96 }}
                    >
                      {template.titleLine1}
                    </div>
                    <div
                      className="font-art-serif font-bold uppercase"
                      style={{ color: secondaryColor, fontSize: "84px", lineHeight: 0.96, marginLeft: "170px" }}
                    >
                      {template.titleLine2}
                    </div>
                  </div>
                  <div
                    style={{
                      position: "absolute",
                      bottom: "175px",
                      left: 0,
                      backgroundColor: primaryColor,
                      borderTop: `3.5px dashed ${secondaryColor}`,
                      borderRight: `3.5px dashed ${secondaryColor}`,
                      borderBottom: `3.5px dashed ${secondaryColor}`,
                      borderRadius: "0 9999px 9999px 0",
                      height: "62px",
                      padding: "0 44px 0 38px",
                      display: "inline-flex",
                      alignItems: "center",
                      color: "#FFFFFF",
                      fontSize: "32px",
                    }}
                    className="font-art-pill"
                  >
                    {template.footerCtaText}
                  </div>
                  <div
                    style={{
                      position: "absolute",
                      bottom: 0,
                      left: 0,
                      width: "92%",
                      height: "22px",
                      backgroundColor: primaryColor,
                      borderRadius: "0 9999px 9999px 0",
                    }}
                  />
                </div>
              )}

              {/* Camadas unificadas da arte (Peças + Áreas na ordem real de empilhamento!) */}
              {orderedLayers.map((layer, stackIdx) => {
                const layerZIndex = 5 + stackIdx;

                if (layer.kind === "element") {
                  const pel = placedElementMap.get(layer.id);
                  if (!pel) return null;
                  const def = elementMap.get(pel.elementId);
                  if (!def) return null;
                  const isSel = selected?.kind === "element" && selected.id === pel.id;
                  return (
                    <div
                      key={`el-${pel.id}`}
                      onPointerDown={(ev) =>
                        startDrag(ev, "element", pel.id, {
                          x: pel.x,
                          y: pel.y,
                          width: pel.width,
                          height: pel.height,
                        })
                      }
                      style={{
                        position: "absolute",
                        left: `${pel.x}px`,
                        top: `${pel.y}px`,
                        width: `${pel.width}px`,
                        height: `${pel.height}px`,
                        transform: pel.rotation ? `rotate(${pel.rotation}deg)` : undefined,
                        cursor: "move",
                        zIndex: layerZIndex,
                      }}
                    >
                      <ElementVisual
                        element={def}
                        width={pel.width}
                        height={pel.height}
                        colorOverride={pel.colorOverride}
                        monochromeTint={pel.monochromeTint}
                        textValues={pel.textValues}
                        showSlotOutlines={isSel}
                      />
                    </div>
                  );
                }

                const zone = zoneMap.get(layer.id);
                if (!zone) return null;
                const meta = ZONE_META[zone.type];
                const isSel = selected?.kind === "zone" && selected.id === zone.id;
                const isTextZone = zone.type === "CAMPO_TEXTO";
                const isPhotoZone = zone.type === "FOTO_PROFISSIONAL";
                const hasSmartVisual = (isTextZone && zone.textStyle) || isPhotoZone;

                return (
                  <div
                    key={`zone-${zone.id}`}
                    onPointerDown={(ev) =>
                      startDrag(ev, "zone", zone.id, {
                        x: zone.x,
                        y: zone.y,
                        width: zone.width,
                        height: zone.height,
                      })
                    }
                    style={{
                      position: "absolute",
                      left: `${zone.x}px`,
                      top: `${zone.y}px`,
                      width: `${zone.width}px`,
                      height: `${zone.height}px`,
                      transform: zone.rotation ? `rotate(${zone.rotation}deg)` : undefined,
                      cursor: "move",
                      border: isSel
                        ? "2px dashed transparent"
                        : hasSmartVisual
                        ? `2px dashed ${meta.border}99`
                        : `3px dashed ${meta.border}`,
                      backgroundColor: hasSmartVisual ? "transparent" : `${meta.border}12`,
                      borderRadius: isPhotoZone
                        ? zone.photoStyle?.shape === "circle"
                          ? "9999px"
                          : `${zone.photoStyle?.borderRadius ?? 34}px`
                        : isTextZone && zone.textStyle?.borderRadius
                        ? `${zone.textStyle.borderRadius}px`
                        : "10px",
                      zIndex: layerZIndex,
                      boxSizing: "border-box",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: 0,
                    }}
                  >
                    {/* Etiqueta semântica flutuante no topo esquerdo da zona (quando não selecionada; quando selecionada sobe no overlay) */}
                    {!isSel && (
                      <div
                        style={{
                          position: "absolute",
                          top: "-34px",
                          left: "0",
                          backgroundColor: meta.badgeBg,
                          color: "#FFFFFF",
                          padding: "4px 14px",
                          borderRadius: "9999px",
                          fontSize: "19px",
                          fontWeight: 700,
                          whiteSpace: "nowrap",
                          boxShadow: "0 2px 6px rgba(0,0,0,0.18)",
                          pointerEvents: "none",
                        }}
                      >
                        {zone.label}
                        {zone.type === "CONTATOS_UNIDADE" && zone.contactFields && (
                          <span style={{ fontWeight: 400, opacity: 0.9 }}>
                            {" "}
                            • {[
                              zone.contactFields.includePhones ? "Fones" : null,
                              zone.contactFields.includeAddress ? "Endereço" : null,
                              zone.contactFields.includeEmail ? "E-mail" : null,
                            ]
                              .filter(Boolean)
                              .join(" + ")}
                          </span>
                        )}
                      </div>
                    )}

                    {isTextZone && zone.textStyle ? (
                      <div style={{ width: "100%", height: "100%", pointerEvents: "none" }}>
                        <SmartTextZoneBox
                          text={zone.textStyle.defaultText}
                          ts={zone.textStyle}
                          width={zone.width}
                          height={zone.height}
                        />
                      </div>
                    ) : isPhotoZone ? (
                      <div style={{ width: "100%", height: "100%", pointerEvents: "none" }}>
                        <SmartPhotoFrameBox
                          photoUrl={null}
                          alt={zone.label}
                          photoStyle={zone.photoStyle}
                          interactive={false}
                        />
                      </div>
                    ) : (
                      <div
                        style={{
                          textAlign: "center",
                          color: meta.border,
                          fontSize: "24px",
                          fontWeight: 700,
                          opacity: 0.65,
                          padding: "16px",
                          pointerEvents: "none",
                        }}
                      >
                        {zone.width} × {zone.height} px
                      </div>
                    )}
                  </div>
                );
              })}

              {/* OVERLAY DE SELEÇÃO ACIMA DE TUDO: mostra o contorno roxo e as 8 alças sem alterar a camada visual real do item! */}
              {selectedZone && (
                <div
                  style={{
                    position: "absolute",
                    left: `${selectedZone.x}px`,
                    top: `${selectedZone.y}px`,
                    width: `${selectedZone.width}px`,
                    height: `${selectedZone.height}px`,
                    transform: selectedZone.rotation
                      ? `rotate(${selectedZone.rotation}deg)`
                      : undefined,
                    border: "3.5px solid #9333EA",
                    borderRadius:
                      selectedZone.type === "FOTO_PROFISSIONAL"
                        ? selectedZone.photoStyle?.shape === "circle"
                          ? "9999px"
                          : `${selectedZone.photoStyle?.borderRadius ?? 34}px`
                        : selectedZone.type === "CAMPO_TEXTO" && selectedZone.textStyle?.borderRadius
                        ? `${selectedZone.textStyle.borderRadius}px`
                        : "10px",
                    boxSizing: "border-box",
                    pointerEvents: "none",
                    zIndex: Math.max(500, 10 + orderedLayers.length),
                  }}
                >
                  <div
                    style={{
                      position: "absolute",
                      top: "-34px",
                      left: "0",
                      backgroundColor: "#9333EA",
                      color: "#FFFFFF",
                      padding: "4px 14px",
                      borderRadius: "9999px",
                      fontSize: "19px",
                      fontWeight: 700,
                      whiteSpace: "nowrap",
                      boxShadow: "0 2px 6px rgba(0,0,0,0.22)",
                      pointerEvents: "none",
                    }}
                  >
                    {selectedZone.label}
                    {selectedZone.type === "CONTATOS_UNIDADE" && selectedZone.contactFields && (
                      <span style={{ fontWeight: 400, opacity: 0.9 }}>
                        {" "}
                        • {[
                          selectedZone.contactFields.includePhones ? "Fones" : null,
                          selectedZone.contactFields.includeAddress ? "Endereço" : null,
                          selectedZone.contactFields.includeEmail ? "E-mail" : null,
                        ]
                          .filter(Boolean)
                          .join(" + ")}
                      </span>
                    )}
                  </div>
                  {renderResizeHandles(
                    "zone",
                    selectedZone.id,
                    {
                      x: selectedZone.x,
                      y: selectedZone.y,
                      width: selectedZone.width,
                      height: selectedZone.height,
                    },
                    false
                  )}
                </div>
              )}

              {selectedPlacedElement && selectedElementDef && (
                <div
                  style={{
                    position: "absolute",
                    left: `${selectedPlacedElement.x}px`,
                    top: `${selectedPlacedElement.y}px`,
                    width: `${selectedPlacedElement.width}px`,
                    height: `${selectedPlacedElement.height}px`,
                    transform: selectedPlacedElement.rotation
                      ? `rotate(${selectedPlacedElement.rotation}deg)`
                      : undefined,
                    outline: "3px solid #9333EA",
                    boxSizing: "border-box",
                    pointerEvents: "none",
                    zIndex: Math.max(500, 10 + orderedLayers.length),
                  }}
                >
                  {renderResizeHandles(
                    "element",
                    selectedPlacedElement.id,
                    {
                      x: selectedPlacedElement.x,
                      y: selectedPlacedElement.y,
                      width: selectedPlacedElement.width,
                      height: selectedPlacedElement.height,
                    },
                    selectedElementDef.elementKind !== "CARD_COM_TEXTO"
                  )}
                </div>
              )}

              {/* LINHAS-GUIA MAGENTA DE ALINHAMENTO E ETIQUETAS DE DISTÂNCIA (ESTILO CANVA!) */}
              <svg
                width={canvasWidth}
                height={canvasHeight}
                style={{
                  position: "absolute",
                  inset: 0,
                  pointerEvents: "none",
                  zIndex: Math.max(600, 20 + orderedLayers.length),
                }}
              >
                {activeGuides.map((g, idx) =>
                  g.axis === "x" ? (
                    <line
                      key={`gx-${idx}`}
                      x1={g.pos}
                      y1={g.start}
                      x2={g.pos}
                      y2={g.end}
                      stroke="#D900D9"
                      strokeWidth="2.5"
                      strokeDasharray={g.kind === "canvas-center" ? "10 6" : "7 5"}
                    />
                  ) : (
                    <line
                      key={`gy-${idx}`}
                      x1={g.start}
                      y1={g.pos}
                      x2={g.end}
                      y2={g.pos}
                      stroke="#D900D9"
                      strokeWidth="2.5"
                      strokeDasharray={g.kind === "canvas-center" ? "10 6" : "7 5"}
                    />
                  )
                )}

                {activeDistances.map((d, idx) => {
                  const mid = (d.from + d.to) / 2;
                  if (d.axis === "y") {
                    return (
                      <g key={`dy-${idx}`}>
                        <line
                          x1={d.crossPos}
                          y1={d.from}
                          x2={d.crossPos}
                          y2={d.to}
                          stroke="#D900D9"
                          strokeWidth="2"
                        />
                        <rect
                          x={d.crossPos - 26}
                          y={mid - 16}
                          width="52"
                          height="32"
                          rx="16"
                          fill="#D900D9"
                        />
                        <text
                          x={d.crossPos}
                          y={mid + 7}
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize="20"
                          fontWeight="700"
                          fontFamily="sans-serif"
                        >
                          {d.distancePx}
                        </text>
                      </g>
                    );
                  }
                  return (
                    <g key={`dx-${idx}`}>
                      <line
                        x1={d.from}
                        y1={d.crossPos}
                        x2={d.to}
                        y2={d.crossPos}
                        stroke="#D900D9"
                        strokeWidth="2"
                      />
                      <rect
                        x={mid - 26}
                        y={d.crossPos - 16}
                        width="52"
                        height="32"
                        rx="16"
                        fill="#D900D9"
                      />
                      <text
                        x={mid}
                        y={d.crossPos + 7}
                        textAnchor="middle"
                        fill="#FFFFFF"
                        fontSize="20"
                        fontWeight="700"
                        fontFamily="sans-serif"
                      >
                        {d.distancePx}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        </div>

        {/* COLUNA DIREITA: INSPETOR DE PROPRIEDADES DO ITEM SELECIONADO */}
        <div className="xl:col-span-3 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-2.5">
              <Sparkles className="w-4 h-4 text-purple-600" />
              Propriedades do Item Selecionado
            </div>

            {!selected ? (
              <div className="text-xs text-slate-500 space-y-2 leading-relaxed">
                <p>
                  Clique em qualquer <strong>retângulo de área</strong> ou{" "}
                  <strong>elemento</strong> na arte ao lado para ajustar posição, tamanho, cor ou
                  textos.
                </p>
                <p>
                  Ou use o painel da esquerda para <strong>enviar seu PNG do Canva</strong>, marcar
                  áreas ou soltar elementos da biblioteca!
                </p>
              </div>
            ) : selectedZone ? (
              <div className="space-y-3.5 text-xs">
                {renderLayerOrderControls()}

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nome desta Área</label>
                  <input
                    type="text"
                    value={selectedZone.label}
                    onChange={(e) => updateZone(selectedZone.id, { label: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                  />
                </div>

                {/* Coordenadas exatas */}
                <div className="grid grid-cols-2 gap-2">
                  {[
                    ["X (px)", selectedZone.x, (v: number) => updateZone(selectedZone.id, { x: v })],
                    ["Y (px)", selectedZone.y, (v: number) => updateZone(selectedZone.id, { y: v })],
                    [
                      "Largura",
                      selectedZone.width,
                      (v: number) => updateZone(selectedZone.id, { width: Math.max(40, v) }),
                    ],
                    [
                      "Altura",
                      selectedZone.height,
                      (v: number) => updateZone(selectedZone.id, { height: Math.max(32, v) }),
                    ],
                  ].map(([lbl, val, fn]) => (
                    <label key={lbl as string} className="block">
                      <span className="text-[11px] text-slate-500">{lbl as string}</span>
                      <input
                        type="number"
                        value={Math.round(val as number)}
                        onChange={(e) => (fn as (v: number) => void)(Number(e.target.value) || 0)}
                        className="w-full mt-0.5 px-2 py-1 rounded-lg border border-slate-200 font-mono"
                      />
                    </label>
                  ))}
                </div>

                {/* Inclinação / Rotação da Área */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Inclinação / Rotação ({selectedZone.rotation ?? 0}°)
                    </span>
                    <div className="flex items-center gap-1">
                      {[-2, 0, 2].map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() => updateZone(selectedZone.id, { rotation: deg })}
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                            (selectedZone.rotation ?? 0) === deg
                              ? "bg-[#3B438D] text-white border-[#3B438D]"
                              : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          {deg > 0 ? `+${deg}°` : `${deg}°`}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="range"
                    min={-25}
                    max={25}
                    step={0.5}
                    value={selectedZone.rotation ?? 0}
                    onChange={(e) =>
                      updateZone(selectedZone.id, { rotation: Number(e.target.value) || 0 })
                    }
                    className="w-full accent-[#3B438D]"
                  />
                </div>

                {/* Configuração da Moldura de Foto do Profissional */}
                {selectedZone.type === "FOTO_PROFISSIONAL" && (
                  <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-3 space-y-2.5">
                    <div className="font-bold text-sky-900">Estilo da Moldura de Foto</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          ["rounded", "Arredondado"],
                          ["circle", "Círculo"],
                        ] as const
                      ).map(([shape, lbl]) => {
                        const activeShape = (selectedZone.photoStyle?.shape ?? "rounded") === shape;
                        return (
                          <button
                            key={shape}
                            type="button"
                            onClick={() =>
                              updateZone(selectedZone.id, {
                                photoStyle: {
                                  borderRadius: selectedZone.photoStyle?.borderRadius ?? 34,
                                  borderColor: selectedZone.photoStyle?.borderColor ?? "#639F57",
                                  borderWidth: selectedZone.photoStyle?.borderWidth ?? 8,
                                  backgroundColor:
                                    selectedZone.photoStyle?.backgroundColor ?? "#E2E8F0",
                                  fitMode: selectedZone.photoStyle?.fitMode ?? "cover",
                                  shape,
                                },
                              })
                            }
                            className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold ${
                              activeShape
                                ? "bg-[#3B438D] text-white border-[#3B438D]"
                                : "bg-white text-slate-700 border-slate-200"
                            }`}
                          >
                            {lbl}
                          </button>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(selectedZone.photoStyle?.shape ?? "rounded") !== "circle" && (
                        <label className="block">
                          <span className="text-[11px] text-slate-600">Cantos (px)</span>
                          <input
                            type="number"
                            min={0}
                            max={160}
                            value={selectedZone.photoStyle?.borderRadius ?? 34}
                            onChange={(e) =>
                              updateZone(selectedZone.id, {
                                photoStyle: {
                                  shape: "rounded",
                                  borderColor: selectedZone.photoStyle?.borderColor ?? "#639F57",
                                  borderWidth: selectedZone.photoStyle?.borderWidth ?? 8,
                                  backgroundColor:
                                    selectedZone.photoStyle?.backgroundColor ?? "#E2E8F0",
                                  fitMode: selectedZone.photoStyle?.fitMode ?? "cover",
                                  borderRadius: Math.max(0, Number(e.target.value) || 0),
                                },
                              })
                            }
                            className="w-full mt-0.5 px-2 py-1 rounded-lg border border-slate-200 bg-white"
                          />
                        </label>
                      )}
                      <label className="block">
                        <span className="text-[11px] text-slate-600">Borda (px)</span>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={selectedZone.photoStyle?.borderWidth ?? 8}
                          onChange={(e) =>
                            updateZone(selectedZone.id, {
                              photoStyle: {
                                shape: selectedZone.photoStyle?.shape ?? "rounded",
                                borderRadius: selectedZone.photoStyle?.borderRadius ?? 34,
                                borderColor: selectedZone.photoStyle?.borderColor ?? "#639F57",
                                backgroundColor:
                                  selectedZone.photoStyle?.backgroundColor ?? "#E2E8F0",
                                fitMode: selectedZone.photoStyle?.fitMode ?? "cover",
                                borderWidth: Math.max(0, Number(e.target.value) || 0),
                              },
                            })
                          }
                          className="w-full mt-0.5 px-2 py-1 rounded-lg border border-slate-200 bg-white"
                        />
                      </label>
                    </div>
                    <label className="block">
                      <span className="text-[11px] text-slate-600">Cor da Borda</span>
                      <input
                        type="color"
                        value={selectedZone.photoStyle?.borderColor || "#639F57"}
                        onChange={(e) =>
                          updateZone(selectedZone.id, {
                            photoStyle: {
                              shape: selectedZone.photoStyle?.shape ?? "rounded",
                              borderRadius: selectedZone.photoStyle?.borderRadius ?? 34,
                              borderWidth: selectedZone.photoStyle?.borderWidth ?? 8,
                              backgroundColor:
                                selectedZone.photoStyle?.backgroundColor ?? "#E2E8F0",
                              fitMode: selectedZone.photoStyle?.fitMode ?? "cover",
                              borderColor: e.target.value,
                            },
                          })
                        }
                        className="w-full h-8 rounded cursor-pointer border border-slate-200 mt-0.5"
                      />
                    </label>
                    <p className="text-[11px] text-sky-800 leading-snug">
                      Na tela <strong>Criar Postagem</strong>, esta moldura puxa a foto do médico e
                      permite clicar em cima dela para escolher outra foto só naquela arte.
                    </p>
                  </div>
                )}

                {/* Configuração da Zona de Contatos da Unidade (extensível!) */}
                {selectedZone.type === "CONTATOS_UNIDADE" && (
                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 space-y-2">
                    <div className="font-bold text-emerald-900">
                      Quais dados da unidade entram nesta área?
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedZone.contactFields?.includePhones ?? true}
                        onChange={(e) =>
                          updateZone(selectedZone.id, {
                            contactFields: {
                              includePhones: e.target.checked,
                              includeAddress: selectedZone.contactFields?.includeAddress ?? true,
                              includeEmail: selectedZone.contactFields?.includeEmail ?? false,
                            },
                          })
                        }
                        className="accent-[#238B1E]"
                      />
                      Telefones e WhatsApps (ícone azul / verde)
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedZone.contactFields?.includeAddress ?? true}
                        onChange={(e) =>
                          updateZone(selectedZone.id, {
                            contactFields: {
                              includePhones: selectedZone.contactFields?.includePhones ?? true,
                              includeAddress: e.target.checked,
                              includeEmail: selectedZone.contactFields?.includeEmail ?? false,
                            },
                          })
                        }
                        className="accent-[#238B1E]"
                      />
                      Endereço da unidade (pin do mapa)
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer opacity-75">
                      <input
                        type="checkbox"
                        checked={selectedZone.contactFields?.includeEmail ?? false}
                        onChange={(e) =>
                          updateZone(selectedZone.id, {
                            contactFields: {
                              includePhones: selectedZone.contactFields?.includePhones ?? true,
                              includeAddress: selectedZone.contactFields?.includeAddress ?? true,
                              includeEmail: e.target.checked,
                            },
                          })
                        }
                        className="accent-[#238B1E]"
                      />
                      E-mail da unidade (pronto p/ futuro cadastro)
                    </label>
                  </div>
                )}

                {/* Configuração de Caixa de Texto */}
                {selectedZone.type === "CAMPO_TEXTO" && selectedZone.textStyle && (
                  <div className="space-y-2.5 pt-2 border-t border-slate-100">
                    <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-2.5 space-y-2">
                      <label className="block">
                        <span className="text-[11px] font-bold text-teal-900">
                          De onde vem o texto na tela de criação?
                        </span>
                        <select
                          value={selectedZone.textStyle.binding ?? "CUSTOM"}
                          onChange={(e) =>
                            updateZone(selectedZone.id, {
                              textStyle: {
                                ...selectedZone.textStyle!,
                                binding: e.target.value as TextFieldBinding,
                              },
                            })
                          }
                          className="w-full mt-1 px-2 py-1.5 rounded-lg border border-teal-300 bg-white text-[11px] font-semibold text-slate-800"
                        >
                          {(Object.keys(BINDING_LABELS) as TextFieldBinding[]).map((bKey) => (
                            <option key={bKey} value={bKey}>
                              {BINDING_LABELS[bKey]}
                            </option>
                          ))}
                        </select>
                      </label>

                      {(selectedZone.textStyle.binding ?? "CUSTOM") === "CUSTOM" && (
                        <label className="block">
                          <span className="text-[11px] text-teal-900">
                            Nome deste campo no formulário
                          </span>
                          <input
                            type="text"
                            value={selectedZone.textStyle.fieldLabel ?? selectedZone.label}
                            onChange={(e) =>
                              updateZone(selectedZone.id, {
                                textStyle: {
                                  ...selectedZone.textStyle!,
                                  fieldLabel: e.target.value,
                                },
                              })
                            }
                            placeholder="Ex.: Motivo do aviso"
                            className="w-full mt-0.5 px-2 py-1 rounded-lg border border-teal-200 bg-white"
                          />
                        </label>
                      )}

                      {selectedZone.textStyle.binding === "EVENT_DATE" && (
                        <label className="block">
                          <span className="text-[11px] text-teal-900">Formato da Data</span>
                          <select
                            value={selectedZone.textStyle.dateFormat ?? "LONG_PT"}
                            onChange={(e) =>
                              updateZone(selectedZone.id, {
                                textStyle: {
                                  ...selectedZone.textStyle!,
                                  dateFormat: e.target.value as DateDisplayFormat,
                                },
                              })
                            }
                            className="w-full mt-0.5 px-2 py-1 rounded-lg border border-teal-200 bg-white text-[11px]"
                          >
                            <option value="LONG_PT">27 de Outubro</option>
                            <option value="SHORT_DM">27/10</option>
                            <option value="WEEKDAY_DM">Terça-feira | 27/10</option>
                            <option value="FULL_PT">Terça-feira, 27 de Outubro</option>
                          </select>
                        </label>
                      )}
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Texto padrão / Exemplo na prévia
                      </label>
                      <textarea
                        rows={2}
                        value={selectedZone.textStyle.defaultText}
                        onChange={(e) =>
                          updateZone(selectedZone.id, {
                            textStyle: { ...selectedZone.textStyle!, defaultText: e.target.value },
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Tamanho (px)</span>
                        <input
                          type="number"
                          min={14}
                          max={120}
                          value={selectedZone.textStyle.fontSize}
                          onChange={(e) =>
                            updateZone(selectedZone.id, {
                              textStyle: {
                                ...selectedZone.textStyle!,
                                fontSize: Number(e.target.value) || 32,
                              },
                            })
                          }
                          className="w-full mt-0.5 px-2 py-1 rounded-lg border border-slate-200"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Fonte</span>
                        <select
                          value={selectedZone.textStyle.fontFamily}
                          onChange={(e) =>
                            updateZone(selectedZone.id, {
                              textStyle: {
                                ...selectedZone.textStyle!,
                                fontFamily: e.target.value as "body" | "pill" | "serif",
                              },
                            })
                          }
                          className="w-full mt-0.5 px-2 py-1 rounded-lg border border-slate-200 bg-white"
                        >
                          <option value="body">Open Sans</option>
                          <option value="pill">Archivo Black</option>
                          <option value="serif">Serifada (Título)</option>
                        </select>
                      </label>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateZone(selectedZone.id, {
                              textStyle: {
                                ...selectedZone.textStyle!,
                                fontWeight:
                                  selectedZone.textStyle!.fontWeight === "bold" ? "normal" : "bold",
                              },
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg border font-bold ${
                            selectedZone.textStyle.fontWeight === "bold"
                              ? "bg-[#3B438D] text-white border-[#3B438D]"
                              : "bg-white text-slate-700 border-slate-200"
                          }`}
                        >
                          B
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateZone(selectedZone.id, {
                              textStyle: {
                                ...selectedZone.textStyle!,
                                italic: !selectedZone.textStyle!.italic,
                              },
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg border italic ${
                            selectedZone.textStyle.italic
                              ? "bg-[#3B438D] text-white border-[#3B438D]"
                              : "bg-white text-slate-700 border-slate-200"
                          }`}
                        >
                          I
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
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
                            onClick={() =>
                              updateZone(selectedZone.id, {
                                textStyle: { ...selectedZone.textStyle!, align: al },
                              })
                            }
                            className={`p-1.5 rounded-lg border ${
                              selectedZone.textStyle!.align === al
                                ? "bg-[#3B438D] text-white border-[#3B438D]"
                                : "bg-white text-slate-600 border-slate-200"
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Cor do texto</span>
                        <input
                          type="color"
                          value={selectedZone.textStyle.color}
                          onChange={(e) =>
                            updateZone(selectedZone.id, {
                              textStyle: { ...selectedZone.textStyle!, color: e.target.value },
                            })
                          }
                          className="w-full h-8 rounded cursor-pointer border border-slate-200 mt-0.5"
                        />
                      </label>
                      <div>
                        <span className="text-[11px] text-slate-500 block">Faixa/Fundo</span>
                        <div className="flex items-center gap-1 mt-0.5">
                          <input
                            type="color"
                            value={selectedZone.textStyle.backgroundColor || "#3B438D"}
                            onChange={(e) =>
                              updateZone(selectedZone.id, {
                                textStyle: {
                                  ...selectedZone.textStyle!,
                                  backgroundColor: e.target.value,
                                },
                              })
                            }
                            className="w-8 h-8 rounded cursor-pointer border border-slate-200"
                          />
                          {selectedZone.textStyle.backgroundColor && (
                            <button
                              type="button"
                              onClick={() =>
                                updateZone(selectedZone.id, {
                                  textStyle: { ...selectedZone.textStyle!, backgroundColor: "" },
                                })
                              }
                              className="p-1.5 rounded border border-slate-200 text-slate-500 hover:bg-slate-50"
                              title="Sem fundo"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Pílula bipartida com ícone lateral + Ajuste automático de fonte */}
                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100">
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Ícone lateral (pílula)</span>
                        <select
                          value={selectedZone.textStyle.badgeIcon ?? "none"}
                          onChange={(e) =>
                            updateZone(selectedZone.id, {
                              textStyle: {
                                ...selectedZone.textStyle!,
                                badgeIcon: e.target.value as ZoneBadgeIcon,
                                badgeBgColor: selectedZone.textStyle!.badgeBgColor || "#3B438D",
                                backgroundColor:
                                  e.target.value !== "none" && !selectedZone.textStyle!.backgroundColor
                                    ? "#639F57"
                                    : selectedZone.textStyle!.backgroundColor,
                              },
                            })
                          }
                          className="w-full mt-0.5 px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px]"
                        >
                          <option value="none">Sem ícone</option>
                          <option value="doctor">Médico</option>
                          <option value="phone">Telefone</option>
                          <option value="whatsapp">WhatsApp</option>
                          <option value="pin">Localização</option>
                          <option value="calendar">Calendário</option>
                        </select>
                      </label>
                      {(selectedZone.textStyle.badgeIcon ?? "none") !== "none" ? (
                        <label className="block">
                          <span className="text-[11px] text-slate-500">Cor bloco ícone</span>
                          <input
                            type="color"
                            value={selectedZone.textStyle.badgeBgColor || "#3B438D"}
                            onChange={(e) =>
                              updateZone(selectedZone.id, {
                                textStyle: {
                                  ...selectedZone.textStyle!,
                                  badgeBgColor: e.target.value,
                                },
                              })
                            }
                            className="w-full h-8 rounded cursor-pointer border border-slate-200 mt-0.5"
                          />
                        </label>
                      ) : (
                        <label className="block">
                          <span className="text-[11px] text-slate-500">Cantos (px)</span>
                          <input
                            type="number"
                            min={0}
                            max={80}
                            value={selectedZone.textStyle.borderRadius ?? 0}
                            onChange={(e) =>
                              updateZone(selectedZone.id, {
                                textStyle: {
                                  ...selectedZone.textStyle!,
                                  borderRadius: Math.max(0, Number(e.target.value) || 0),
                                },
                              })
                            }
                            className="w-full mt-0.5 px-2 py-1 rounded-lg border border-slate-200"
                          />
                        </label>
                      )}
                    </div>

                    <label className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedZone.textStyle.autoFit ?? true}
                        onChange={(e) =>
                          updateZone(selectedZone.id, {
                            textStyle: { ...selectedZone.textStyle!, autoFit: e.target.checked },
                          })
                        }
                        className="accent-[#3B438D]"
                      />
                      Reduzir letra automaticamente se o texto ficar longo
                    </label>
                  </div>
                )}
              </div>
            ) : selectedPlacedElement && selectedElementDef ? (
              <div className="space-y-3.5 text-xs">
                <div className="font-bold text-slate-900">{selectedElementDef.name}</div>

                {renderLayerOrderControls()}

                {/* Coordenadas e Rotação */}
                <div className="grid grid-cols-2 gap-2">
                  {[
                    [
                      "X (px)",
                      selectedPlacedElement.x,
                      (v: number) => updatePlacedElement(selectedPlacedElement.id, { x: v }),
                    ],
                    [
                      "Y (px)",
                      selectedPlacedElement.y,
                      (v: number) => updatePlacedElement(selectedPlacedElement.id, { y: v }),
                    ],
                    [
                      "Largura",
                      selectedPlacedElement.width,
                      (v: number) =>
                        updatePlacedElement(selectedPlacedElement.id, { width: Math.max(24, v) }),
                    ],
                    [
                      "Altura",
                      selectedPlacedElement.height,
                      (v: number) =>
                        updatePlacedElement(selectedPlacedElement.id, { height: Math.max(24, v) }),
                    ],
                  ].map(([lbl, val, fn]) => (
                    <label key={lbl as string} className="block">
                      <span className="text-[11px] text-slate-500">{lbl as string}</span>
                      <input
                        type="number"
                        value={Math.round(val as number)}
                        onChange={(e) => (fn as (v: number) => void)(Number(e.target.value) || 0)}
                        className="w-full mt-0.5 px-2 py-1 rounded-lg border border-slate-200 font-mono"
                      />
                    </label>
                  ))}
                </div>

                {/* Cor do Elemento (inclusive deixar Logo ABBAC toda branca!) */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="font-semibold text-slate-700">
                    Cor do Elemento (ex.: deixar branco p/ fundo escuro)
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {QUICK_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() =>
                          updatePlacedElement(selectedPlacedElement.id, {
                            colorOverride: c.hex,
                            monochromeTint: selectedElementDef.sourceType === "UPLOADED_IMAGE",
                          })
                        }
                        className={`w-6 h-6 rounded-lg border shadow-2xs ${
                          (selectedPlacedElement.colorOverride || "").toUpperCase() === c.hex
                            ? "ring-2 ring-purple-600"
                            : "border-slate-300"
                        }`}
                        style={{ backgroundColor: c.hex }}
                        title={c.label}
                      />
                    ))}
                    <input
                      type="color"
                      value={selectedPlacedElement.colorOverride || selectedElementDef.defaultColor}
                      onChange={(e) =>
                        updatePlacedElement(selectedPlacedElement.id, {
                          colorOverride: e.target.value,
                          monochromeTint: selectedElementDef.sourceType === "UPLOADED_IMAGE",
                        })
                      }
                      className="w-7 h-7 rounded cursor-pointer border-0"
                    />
                  </div>

                  {selectedElementDef.sourceType === "UPLOADED_IMAGE" && (
                    <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedPlacedElement.monochromeTint)}
                        onChange={(e) =>
                          updatePlacedElement(selectedPlacedElement.id, {
                            monochromeTint: e.target.checked,
                          })
                        }
                        className="accent-purple-600"
                      />
                      Aplicar cor única (silhueta) sobre este PNG
                    </label>
                  )}
                </div>

                {/* Se for um CARD COM TEXTO, mostra os campinhos para digitar em cada caixa interna! */}
                {selectedElementDef.elementKind === "CARD_COM_TEXTO" && (
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <div className="font-bold text-purple-800">
                      Textos dentro deste Card:
                    </div>
                    {parseElementTextSlots(selectedElementDef.textSlotsJson).map((slot) => (
                      <div key={slot.id}>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                          {slot.label}
                        </label>
                        <textarea
                          rows={2}
                          value={
                            selectedPlacedElement.textValues?.[slot.id] ?? slot.defaultText
                          }
                          onChange={(e) =>
                            updatePlacedElement(selectedPlacedElement.id, {
                              textValues: {
                                ...(selectedPlacedElement.textValues || {}),
                                [slot.id]: e.target.value,
                              },
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>

          {/* Lista de Camadas (do topo/frente para o fundo, com botões para subir e descer 1 nível!) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#3B438D]" />
                Camadas desta Arte ({orderedLayers.length})
              </div>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug">
              Quem está mais acima na lista aparece <strong>na frente</strong> na arte. Use as
              setas para subir ou descer nível.
            </p>
            <div className="space-y-1 max-h-64 overflow-y-auto pr-0.5">
              {[...orderedLayers].reverse().map((layer, revIdx) => {
                const stackIdx = orderedLayers.length - 1 - revIdx;
                const levelNum = stackIdx + 1;
                const isTop = stackIdx === orderedLayers.length - 1;
                const isBottom = stackIdx === 0;
                const isSel = selected?.kind === layer.kind && selected.id === layer.id;

                let label = "Item";
                let kindLabel = layer.kind === "zone" ? "Área" : "Peça";
                if (layer.kind === "zone") {
                  const z = zoneMap.get(layer.id);
                  if (!z) return null;
                  label = z.label;
                } else {
                  const pel = placedElementMap.get(layer.id);
                  if (!pel) return null;
                  const def = elementMap.get(pel.elementId);
                  label = def?.name ?? "Elemento";
                }

                return (
                  <div
                    key={`${layer.kind}:${layer.id}`}
                    className={`w-full px-2 py-1.5 rounded-lg text-xs flex items-center justify-between gap-1.5 border transition ${
                      isSel
                        ? "bg-purple-50 text-purple-950 border-purple-300 font-bold"
                        : "bg-white border-transparent hover:bg-slate-50 hover:border-slate-200 text-slate-700"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelected({ kind: layer.kind, id: layer.id })}
                      className="flex-1 min-w-0 flex items-center gap-1.5 text-left"
                    >
                      <span
                        className={`w-5 h-5 rounded-md text-[10px] font-bold flex items-center justify-center shrink-0 ${
                          isSel
                            ? "bg-purple-600 text-white"
                            : "bg-slate-100 text-slate-500"
                        }`}
                        title={`Camada ${levelNum} de ${orderedLayers.length}`}
                      >
                        {levelNum}
                      </span>
                      <span className="truncate">{label}</span>
                      <span className="text-[10px] text-slate-400 font-normal shrink-0">
                        {kindLabel}
                      </span>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={isTop}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setSelected({ kind: layer.kind, id: layer.id });
                          moveLayer({ kind: layer.kind, id: layer.id }, "up");
                        }}
                        className="p-1 rounded-md text-slate-600 hover:bg-indigo-100 hover:text-[#3B438D] disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-slate-600 transition"
                        title="Subir 1 nível (mais à frente)"
                        aria-label={`Subir 1 nível de ${label}`}
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isBottom}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setSelected({ kind: layer.kind, id: layer.id });
                          moveLayer({ kind: layer.kind, id: layer.id }, "down");
                        }}
                        className="p-1 rounded-md text-slate-600 hover:bg-indigo-100 hover:text-[#3B438D] disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-slate-600 transition"
                        title="Descer 1 nível (mais atrás)"
                        aria-label={`Descer 1 nível de ${label}`}
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {orderedLayers.length === 0 && (
                <div className="text-[11px] text-slate-400 text-center py-3">
                  Nenhum elemento ou área adicionada ainda.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
