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
  | "CAMPO_TEXTO"
  | "FOTO_PROFISSIONAL";

export type TextFieldBinding =
  | "FIXED"
  | "CUSTOM"
  | "PROFESSIONAL_NAME"
  | "PROFESSIONAL_SPECIALTY"
  | "PROFESSIONAL_CRM"
  | "EVENT_DATE"
  | "UNIT_PHONE"
  | "UNIT_ALL_PHONES"
  | "UNIT_ADDRESS"
  | "UNIT_NAME";

export type DateDisplayFormat = "LONG_PT" | "SHORT_DM" | "WEEKDAY_DM" | "FULL_PT";

export type ZoneBadgeIcon = "none" | "doctor" | "phone" | "whatsapp" | "pin" | "calendar";

export interface ContactFieldsConfig {
  includePhones: boolean;
  includeAddress: boolean;
  includeEmail?: boolean;
}

export interface ZonePhotoStyle {
  shape?: "rounded" | "circle";
  borderRadius: number;
  borderColor: string;
  borderWidth: number;
  backgroundColor?: string;
  fitMode?: "cover" | "contain";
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
  binding?: TextFieldBinding;
  fieldLabel?: string;
  dateFormat?: DateDisplayFormat;
  badgeIcon?: ZoneBadgeIcon;
  badgeBgColor?: string;
  autoFit?: boolean;
}

export interface StudioZone {
  id: string;
  type: SemanticZoneType;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  contactFields?: ContactFieldsConfig;
  textStyle?: ZoneTextStyle;
  photoStyle?: ZonePhotoStyle;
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

export interface DynamicCustomTextField {
  key: string; // "zone:<zoneId>" ou "slot:<placedId>:<slotId>"
  label: string;
  defaultText: string;
  multiline: boolean;
}

export interface TemplateDynamicSchema {
  hasAgendaGrid: boolean;
  needsProfessional: boolean;
  hasPhotoZone: boolean;
  needsDate: boolean;
  customFields: DynamicCustomTextField[];
}

const MONTHS_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const WEEKDAYS_PT = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];

export function formatEventDatePt(
  isoDate: string | null | undefined,
  format: DateDisplayFormat = "LONG_PT"
): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate.trim())) {
    return "";
  }
  const [yStr, mStr, dStr] = isoDate.trim().split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const day = Number(dStr);
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return isoDate;
  const dateObj = new Date(year, monthIdx, day);
  const dd = String(day).padStart(2, "0");
  const mm = String(monthIdx + 1).padStart(2, "0");
  const monthName = MONTHS_PT[monthIdx];
  const weekday = WEEKDAYS_PT[dateObj.getDay()];

  switch (format) {
    case "SHORT_DM":
      return `${dd}/${mm}`;
    case "WEEKDAY_DM":
      return `${weekday} | ${dd}/${mm}`;
    case "FULL_PT":
      return `${weekday}, ${day} de ${monthName}`;
    case "LONG_PT":
    default:
      return `${day} de ${monthName}`;
  }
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

/**
 * Inspeciona uma Base (Feed + Story) e descobre automaticamente quais campos a tela
 * "Criar Postagem" deve exibir para o operador preencher!
 */
export function inspectTemplateDynamicSchema(
  feedLayoutJson: string | null | undefined,
  storyLayoutJson: string | null | undefined,
  elements: MarketingElement[]
): TemplateDynamicSchema {
  const feed = parseStudioLayout(feedLayoutJson);
  const story = parseStudioLayout(storyLayoutJson);
  const allZones = [...feed.zones, ...story.zones];
  const elementMap = new Map(elements.map((e) => [e.id, e]));

  let hasAgendaGrid = false;
  let needsProfessional = false;
  let hasPhotoZone = false;
  let needsDate = false;
  const customFields: DynamicCustomTextField[] = [];
  const seenFieldLabels = new Set<string>();

  for (const z of allZones) {
    if (z.type === "CONTEUDO_AGENDA") hasAgendaGrid = true;
    if (z.type === "FOTO_PROFISSIONAL") {
      hasPhotoZone = true;
      needsProfessional = true;
    }
    if (z.type === "CAMPO_TEXTO" && z.textStyle) {
      const binding = z.textStyle.binding ?? "CUSTOM";
      if (
        binding === "PROFESSIONAL_NAME" ||
        binding === "PROFESSIONAL_SPECIALTY" ||
        binding === "PROFESSIONAL_CRM"
      ) {
        needsProfessional = true;
      } else if (binding === "EVENT_DATE") {
        needsDate = true;
      } else if (binding === "CUSTOM") {
        const label = (z.textStyle.fieldLabel || z.label || "Texto").trim();
        const norm = label.toLowerCase();
        if (!seenFieldLabels.has(norm)) {
          seenFieldLabels.add(norm);
          customFields.push({
            key: `text:${norm}`,
            label,
            defaultText: z.textStyle.defaultText || "",
            multiline: z.height >= 100 || (z.textStyle.defaultText || "").length > 48,
          });
        }
      }
    }
  }

  // Slots de textos editáveis dentro de CARD_COM_TEXTO (ex.: Card Comunicado Importante!)
  for (const pel of [...feed.placedElements, ...story.placedElements]) {
    const def = elementMap.get(pel.elementId);
    if (!def || def.elementKind !== "CARD_COM_TEXTO") continue;
    const slots = parseElementTextSlots(def.textSlotsJson);
    for (const slot of slots) {
      const key = `slot:${slot.id}`;
      if (seenFieldLabels.has(key)) continue;
      seenFieldLabels.add(key);
      const val =
        pel.textValues && pel.textValues[slot.id] !== undefined
          ? pel.textValues[slot.id]
          : slot.defaultText;
      customFields.push({
        key,
        label: slot.label,
        defaultText: val || "",
        multiline: slot.hPct >= 10 || (val || "").length > 45,
      });
    }
  }

  return {
    hasAgendaGrid,
    needsProfessional,
    hasPhotoZone,
    needsDate,
    customFields,
  };
}
