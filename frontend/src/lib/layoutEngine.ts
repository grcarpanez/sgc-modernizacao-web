import type {
  ArtChannel,
  DaySchedule,
  FeedAspect,
  SplitMode,
  StoryLayoutMode,
} from "./types";

export interface CanvasMetrics {
  width: number;
  height: number;
  topSafeZone: number;
  headerHeight: number;
  agendaHeight: number; // Altura útil exata travada da div-agenda
  footerHeight: number;
  bottomSafeZone: number;
  horizontalPadding: number;
  columnGap: number;
}

export interface ComputedSlideLayout {
  partIndex: number; // 1 ou 2
  totalParts: number; // 1 ou 2
  partLabel: string | null; // Ex.: "PARTE 1 DE 2 • SEG A QUA"
  columns: 1 | 2;
  leftDays: DaySchedule[];
  rightDays: DaySchedule[];
  scale: number; // 0.62 .. 1.00
  estimatedMaxHeight: number;
  availableHeight: number;
  isCramped: boolean;
}

export interface LayoutPlan {
  metrics: CanvasMetrics;
  channel: ArtChannel;
  overflowInSinglePost: boolean;
  recommendsSplit: boolean;
  activeDaysCount: number;
  totalItemsCount: number;
  slides: ComputedSlideLayout[];
}

const MIN_READABLE_SCALE = 0.8;
const ABSOLUTE_MIN_SCALE = 0.62;
const SHORT_DAY_LABEL: Record<number, string> = {
  1: "SEG",
  2: "TER",
  3: "QUA",
  4: "QUI",
  5: "SEX",
  6: "SÁB",
};

export function getCanvasMetrics(
  channel: ArtChannel,
  feedAspect: FeedAspect,
  contactsCount: number,
  hasSplitBadge: boolean
): CanvasMetrics {
  // Se houver mais de 3 contatos, o rodapé pode quebrar em 2 linhas
  const extraFooter = contactsCount > 3 ? 52 : 0;
  const splitBadgeExtra = hasSplitBadge ? 44 : 0;

  if (channel === "STORY") {
    const height = 1920;
    const topSafeZone = 148;
    const headerHeight = 205 + splitBadgeExtra;
    const footerHeight = 262 + extraFooter;
    const bottomSafeZone = 132;
    const verticalBuffers = 32;
    return {
      width: 1080,
      height,
      topSafeZone,
      headerHeight,
      agendaHeight: height - topSafeZone - headerHeight - footerHeight - bottomSafeZone - verticalBuffers,
      footerHeight,
      bottomSafeZone,
      horizontalPadding: 58,
      columnGap: 40,
    };
  }

  const height = feedAspect === "PORTRAIT_4_5" ? 1350 : 1440;
  const headerHeight = 212 + splitBadgeExtra;
  const footerHeight = 252 + extraFooter;
  const verticalBuffers = 24;
  return {
    width: 1080,
    height,
    topSafeZone: 0,
    headerHeight,
    agendaHeight: height - headerHeight - footerHeight - verticalBuffers,
    footerHeight,
    bottomSafeZone: 0,
    horizontalPadding: 54,
    columnGap: 40,
  };
}

/**
 * Estima de forma conservadora (nunca subestima) a altura em pixels de um bloco de dia
 * dentro de uma coluna com largura conhecida e fator de escala.
 */
function estimateDayHeight(day: DaySchedule, columnWidth: number, scale: number): number {
  const pillHeight = 58 * scale;
  const pillBottomGap = 14 * scale;
  const specialtyFontSize = 33 * scale;
  const specialtyLineHeight = specialtyFontSize * 1.18;
  const doctorFontSize = 27 * scale;
  const doctorLineHeight = doctorFontSize * 1.24;
  const itemGap = 13 * scale;
  const dayBottomGap = 24 * scale;

  // Largura útil do texto (descontando o losango + espaçamento à esquerda)
  const textWidth = Math.max(180, columnWidth - 34 * scale);
  const avgSpecialtyCharWidth = specialtyFontSize * 0.56;
  const charsPerSpecialtyLine = Math.max(12, Math.floor(textWidth / avgSpecialtyCharWidth));
  const avgDoctorCharWidth = doctorFontSize * 0.53;
  const charsPerDoctorLine = Math.max(14, Math.floor(textWidth / avgDoctorCharWidth));

  let total = pillHeight + pillBottomGap;

  if (day.items.length === 0) {
    total += 44 * scale;
  } else {
    day.items.forEach((item, idx) => {
      const specLines = estimateWrappedLines(item.specialty, charsPerSpecialtyLine);
      const docLines = estimateWrappedLines(item.professionalName, charsPerDoctorLine);
      total += specLines * specialtyLineHeight + docLines * doctorLineHeight + 2 * scale;
      if (idx < day.items.length - 1) {
        total += itemGap;
      }
    });
  }

  return total + dayBottomGap;
}

function estimateWrappedLines(text: string, maxCharsPerLine: number): number {
  const cleaned = text.trim();
  if (!cleaned) return 1;
  const words = cleaned.split(/\s+/);
  let lines = 1;
  let currentLen = 0;

  for (const word of words) {
    if (word.length > maxCharsPerLine) {
      if (currentLen > 0) {
        lines++;
        currentLen = 0;
      }
      lines += Math.ceil(word.length / maxCharsPerLine) - 1;
      currentLen = word.length % maxCharsPerLine;
      continue;
    }
    const nextLen = currentLen === 0 ? word.length : currentLen + 1 + word.length;
    if (nextLen > maxCharsPerLine) {
      lines++;
      currentLen = word.length;
    } else {
      currentLen = nextLen;
    }
  }
  return lines;
}

function estimateColumnHeight(days: DaySchedule[], columnWidth: number, scale: number): number {
  if (days.length === 0) return 0;
  let sum = 0;
  for (const d of days) {
    sum += estimateDayHeight(d, columnWidth, scale);
  }
  // Remove o espaçamento extra depois do último dia da coluna
  return Math.max(0, sum - 24 * scale);
}

/**
 * Escolhe o ponto de corte cronológico entre Coluna Esquerda e Coluna Direita
 * que minimiza a diferença de altura e garante equilíbrio visual.
 */
function balanceTwoColumns(
  days: DaySchedule[],
  columnWidth: number,
  scale: number
): { leftDays: DaySchedule[]; rightDays: DaySchedule[]; maxHeight: number } {
  if (days.length === 0) {
    return { leftDays: [], rightDays: [], maxHeight: 0 };
  }
  if (days.length === 1) {
    const h = estimateColumnHeight(days, columnWidth, scale);
    return { leftDays: days, rightDays: [], maxHeight: h };
  }

  let bestCut = 1;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestMaxH = Number.POSITIVE_INFINITY;

  for (let cut = 1; cut < days.length; cut++) {
    const left = days.slice(0, cut);
    const right = days.slice(cut);
    const leftH = estimateColumnHeight(left, columnWidth, scale);
    const rightH = estimateColumnHeight(right, columnWidth, scale);
    const maxH = Math.max(leftH, rightH);
    const diff = Math.abs(leftH - rightH);
    // Prioriza caber na altura e, no desempate, equilibrar as duas colunas
    const score = maxH * 10 + diff;
    if (score < bestScore) {
      bestScore = score;
      bestCut = cut;
      bestMaxH = maxH;
    }
  }

  return {
    leftDays: days.slice(0, bestCut),
    rightDays: days.slice(bestCut),
    maxHeight: bestMaxH,
  };
}

function fitDaysIntoSlide(
  days: DaySchedule[],
  metrics: CanvasMetrics,
  channel: ArtChannel,
  storyLayoutMode: StoryLayoutMode,
  partIndex: number,
  totalParts: number
): ComputedSlideLayout {
  const usableWidth = metrics.width - metrics.horizontalPadding * 2;
  const twoColWidth = (usableWidth - metrics.columnGap) / 2;
  const oneColWidth = Math.min(820, usableWidth - 60);

  // Decide se usa 1 coluna (Story com poucos itens ou modo forçado) ou 2 colunas
  let useOneColumn = false;
  if (channel === "STORY") {
    if (storyLayoutMode === "ONE_COLUMN") {
      useOneColumn = true;
    } else if (storyLayoutMode === "AUTO") {
      const hOneCol = estimateColumnHeight(days, oneColWidth, 0.96);
      if (hOneCol <= metrics.agendaHeight * 0.94 && days.length <= 5) {
        useOneColumn = true;
      }
    }
  } else if (days.length <= 1) {
    useOneColumn = true;
  }

  const colWidth = useOneColumn ? oneColWidth : twoColWidth;

  let chosenScale = ABSOLUTE_MIN_SCALE;
  let chosenLeft: DaySchedule[] = days;
  let chosenRight: DaySchedule[] = [];
  let chosenMaxH = Number.POSITIVE_INFINITY;

  // Testa escalas de 1.00 descendo de 0.02 em 0.02 até encaixar perfeitamente dentro da div-agenda
  for (let s = 100; s >= Math.round(ABSOLUTE_MIN_SCALE * 100); s -= 2) {
    const scale = s / 100;
    if (useOneColumn) {
      const h = estimateColumnHeight(days, colWidth, scale);
      chosenScale = scale;
      chosenLeft = days;
      chosenRight = [];
      chosenMaxH = h;
      if (h <= metrics.agendaHeight) break;
    } else {
      const balanced = balanceTwoColumns(days, colWidth, scale);
      chosenScale = scale;
      chosenLeft = balanced.leftDays;
      chosenRight = balanced.rightDays;
      chosenMaxH = balanced.maxHeight;
      if (balanced.maxHeight <= metrics.agendaHeight) break;
    }
  }

  const partLabel = buildPartLabel(days, partIndex, totalParts);
  const isCramped = chosenScale < MIN_READABLE_SCALE || chosenMaxH > metrics.agendaHeight;

  return {
    partIndex,
    totalParts,
    partLabel,
    columns: useOneColumn ? 1 : 2,
    leftDays: chosenLeft,
    rightDays: chosenRight,
    scale: chosenScale,
    estimatedMaxHeight: Math.round(chosenMaxH),
    availableHeight: metrics.agendaHeight,
    isCramped,
  };
}

function buildPartLabel(days: DaySchedule[], partIndex: number, totalParts: number): string | null {
  if (totalParts <= 1) return null;
  if (days.length === 0) return `PARTE ${partIndex} DE ${totalParts}`;
  const first = SHORT_DAY_LABEL[days[0].dayOfWeek] || days[0].weekday;
  const last = SHORT_DAY_LABEL[days[days.length - 1].dayOfWeek] || days[days.length - 1].weekday;
  const range = first === last ? first : `${first} A ${last}`;
  return `PARTE ${partIndex} DE ${totalParts}  •  ${range}`;
}

/**
 * Divide os dias ativos em 2 posts equilibrados (Parte 1/2 e Parte 2/2) mantendo
 * a ordem cronológica Segunda -> Sábado.
 */
function splitDaysIntoTwoPosts(
  days: DaySchedule[],
  metrics: CanvasMetrics,
  channel: ArtChannel,
  storyLayoutMode: StoryLayoutMode
): [ComputedSlideLayout, ComputedSlideLayout] {
  if (days.length <= 1) {
    const single = fitDaysIntoSlide(days, metrics, channel, storyLayoutMode, 1, 1);
    return [single, { ...single, partIndex: 2, totalParts: 2, leftDays: [], rightDays: [], partLabel: "PARTE 2 DE 2" }];
  }

  let bestSplit = Math.ceil(days.length / 2);
  let bestScore = Number.NEGATIVE_INFINITY;
  let bestPair: [ComputedSlideLayout, ComputedSlideLayout] | null = null;

  for (let cut = 1; cut < days.length; cut++) {
    const part1Days = days.slice(0, cut);
    const part2Days = days.slice(cut);
    const slide1 = fitDaysIntoSlide(part1Days, metrics, channel, storyLayoutMode, 1, 2);
    const slide2 = fitDaysIntoSlide(part2Days, metrics, channel, storyLayoutMode, 2, 2);

    // Critério 1 (mais importante): maximizar a MENOR escala entre os dois posts (garante fonte grande e legível nos 2!)
    // Critério 2: maximizar a soma das escalas
    // Critério 3 (desempate): equilibrar o preenchimento visual entre Parte 1 e Parte 2
    const minScale = Math.min(slide1.scale, slide2.scale);
    const avgScale = (slide1.scale + slide2.scale) / 2;
    const fill1 = slide1.estimatedMaxHeight / Math.max(1, slide1.availableHeight);
    const fill2 = slide2.estimatedMaxHeight / Math.max(1, slide2.availableHeight);
    const fillDiff = Math.abs(fill1 - fill2);
    const overflowPenalty =
      (slide1.estimatedMaxHeight > slide1.availableHeight ? 10 : 0) +
      (slide2.estimatedMaxHeight > slide2.availableHeight ? 10 : 0);

    const score = minScale * 100 + avgScale * 10 - fillDiff * 2 - overflowPenalty;
    if (score > bestScore) {
      bestScore = score;
      bestSplit = cut;
      bestPair = [slide1, slide2];
    }
  }

  if (bestPair) return bestPair;

  const p1 = fitDaysIntoSlide(days.slice(0, bestSplit), metrics, channel, storyLayoutMode, 1, 2);
  const p2 = fitDaysIntoSlide(days.slice(bestSplit), metrics, channel, storyLayoutMode, 2, 2);
  return [p1, p2];
}

export function computeScheduleLayoutPlan(params: {
  days: DaySchedule[];
  hideEmptyDays: boolean;
  channel: ArtChannel;
  feedAspect: FeedAspect;
  splitMode: SplitMode;
  storyLayoutMode: StoryLayoutMode;
  contactsCount: number;
}): LayoutPlan {
  const activeDays = params.hideEmptyDays
    ? params.days.filter((d) => d.items.length > 0)
    : params.days;

  const totalItemsCount = activeDays.reduce((acc, d) => acc + d.items.length, 0);

  // 1. Testa primeiro caber tudo em 1 único post dentro da div-agenda
  const singleMetrics = getCanvasMetrics(params.channel, params.feedAspect, params.contactsCount, false);
  const singleSlide = fitDaysIntoSlide(
    activeDays,
    singleMetrics,
    params.channel,
    params.storyLayoutMode,
    1,
    1
  );

  const overflowInSinglePost =
    activeDays.length > 1 &&
    (singleSlide.scale < MIN_READABLE_SCALE || singleSlide.estimatedMaxHeight > singleMetrics.agendaHeight);

  const shouldSplit =
    activeDays.length > 1 &&
    (params.splitMode === "SPLIT_2" || (params.splitMode === "AUTO" && overflowInSinglePost));

  if (shouldSplit) {
    const splitMetrics = getCanvasMetrics(params.channel, params.feedAspect, params.contactsCount, true);
    const [slide1, slide2] = splitDaysIntoTwoPosts(
      activeDays,
      splitMetrics,
      params.channel,
      params.storyLayoutMode
    );
    return {
      metrics: splitMetrics,
      channel: params.channel,
      overflowInSinglePost,
      recommendsSplit: overflowInSinglePost,
      activeDaysCount: activeDays.length,
      totalItemsCount,
      slides: [slide1, slide2],
    };
  }

  return {
    metrics: singleMetrics,
    channel: params.channel,
    overflowInSinglePost,
    recommendsSplit: overflowInSinglePost,
    activeDaysCount: activeDays.length,
    totalItemsCount,
    slides: [singleSlide],
  };
}

export function formatPhoneToWaLink(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const normalized = digits.startsWith("55") ? digits : `55${digits}`;
  return `https://wa.me/${normalized}`;
}

export function formatPhoneToTelLink(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const normalized = digits.startsWith("55") ? `+${digits}` : `+55${digits}`;
  return `tel:${normalized}`;
}

export function formatAddressToMapsLink(address: string, explicitUrl: string | null): string {
  if (explicitUrl && explicitUrl.trim()) {
    return explicitUrl.trim();
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

export function slugifyFilename(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
