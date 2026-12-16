export type ElementCategory = "SAUDE" | "AVISO" | "AGENDA" | "LOGO" | "DECORATIVO" | "CARDS";
export type ElementKind = "DECORATIVO" | "CARD_COM_TEXTO";
export type ElementSourceType = "SVG_RECOLORABLE" | "UPLOADED_IMAGE";

export interface ElementTextSlot {
  id: string;
  label: string;
  defaultText: string;
  xPct: number; // 0..100 (% dentro do elemento)
  yPct: number;
  wPct: number;
  hPct: number;
  fontSize: number; // tamanho de referência na largura padrão do elemento
  fontWeight: "normal" | "bold";
  italic?: boolean;
  color: string;
  backgroundColor?: string;
  borderRadius?: number;
  align: "left" | "center" | "right";
}

export interface MarketingElement {
  id: string;
  name: string;
  category: ElementCategory;
  elementKind: ElementKind;
  sourceType: ElementSourceType;
  svgContent: string | null;
  imageUrl: string | null;
  defaultColor: string;
  secondaryColor: string | null;
  defaultWidth: number;
  defaultHeight: number;
  textSlotsJson: string;
  active: boolean;
}

export interface MarketingElementRequest {
  name: string;
  category: ElementCategory;
  elementKind: ElementKind;
  sourceType: ElementSourceType;
  svgContent?: string | null;
  imageUrl?: string | null;
  defaultColor?: string;
  secondaryColor?: string | null;
  defaultWidth?: number;
  defaultHeight?: number;
  textSlotsJson?: string;
  active?: boolean;
}

export type SemanticZoneType =
  | "CONTEUDO_AGENDA"
  | "CONTATOS_UNIDADE"
  | "AREA_LIVRE"
  | "CAMPO_TEXTO";

export interface ContactFieldsConfig {
  includePhones: boolean;
  includeAddress: boolean;
  includeEmail?: boolean;
}

export interface ZoneTextStyle {
  defaultText: string;
  fontSize: number;
  fontWeight: "normal" | "bold";
  italic?: boolean;
  fontFamily: "body" | "pill" | "serif";
  color: string;
  backgroundColor?: string;
  borderRadius?: number;
  align: "left" | "center" | "right";
}

export interface StudioZone {
  id: string;
  type: SemanticZoneType;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  contactFields?: ContactFieldsConfig;
  textStyle?: ZoneTextStyle;
}

export interface PlacedElement {
  id: string;
  elementId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  colorOverride?: string | null;
  monochromeTint?: boolean;
  textValues?: Record<string, string>;
}

export interface StudioLayoutData {
  zones: StudioZone[];
  placedElements: PlacedElement[];
}

export interface UploadedImageInfo {
  filename: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  width: number | null;
  height: number | null;
}

export function parseStudioLayout(json: string | null | undefined): StudioLayoutData {
  if (!json || !json.trim()) {
    return { zones: [], placedElements: [] };
  }
  try {
    const parsed = JSON.parse(json) as Partial<StudioLayoutData>;
    return {
      zones: Array.isArray(parsed.zones) ? parsed.zones : [],
      placedElements: Array.isArray(parsed.placedElements) ? parsed.placedElements : [],
    };
  } catch {
    return { zones: [], placedElements: [] };
  }
}

export function parseElementTextSlots(json: string | null | undefined): ElementTextSlot[] {
  if (!json || !json.trim()) return [];
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as ElementTextSlot[]) : [];
  } catch {
    return [];
  }
}
