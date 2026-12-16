import type {
  ArtChannel,
  DaySchedule,
  FeedAspect,
  MarketingTemplate,
  ScheduleItem,
  SplitMode,
  StoryLayoutMode,
} from "./types";
import { parseStudioLayout } from "./studioTypes";

export interface CustomAgendaBox {
  width: number;
  height: number;
}

export interface CanvasMetrics {
  width: number;
  height: number;
  topSafeZone: number;
  headerHeight: number;
  agendaHeight: number; // Altura útil exata travada da div-agenda
  agendaWidth: number; // Largura útil exata da div-agenda
  footerHeight: number;
  bottomSafeZone: number;
  horizontalPadding: number;
  columnGap: number;
}

/**
 * Peças do motor inteligente por faixas horizontais (sempre em ordem cronológica):
 * - PAIR: 2 dias lado a lado na mesma linha horizontal
 * - CENTERED_SINGLE: 1 dia sozinho centralizado na linha (mesma largura de uma coluna)
 * - WIDE_TWO_COL: 1 dia grande em largura total, com os atendimentos divididos em 2 colunas internas
 * - ASYMMETRIC_TWO_COL: plano B de 2 colunas contínuas cronológicas para semanas muito cheias/desiguais
 */
export type LayoutBand =
  | {
      kind: "PAIR";
      left: DaySchedule;
      right: DaySchedule;
    }
  | {
      kind: "CENTERED_SINGLE";
      day: DaySchedule;
    }
  | {
      kind: "WIDE_TWO_COL";
      day: DaySchedule;
      leftItems: ScheduleItem[];
      rightItems: ScheduleItem[];
    }
  | {
      kind: "ASYMMETRIC_TWO_COL";
      leftDays: DaySchedule[];
      rightDays: DaySchedule[];
    };

export interface ComputedSlideLayout {
  partIndex: number; // 1 .. totalParts
  totalParts: number; // 1, 2, 3, 4... quantos forem necessários!
  partLabel: string | null; // Ex.: "PARTE 1 DE 3 • SEG A TER"
  columns: 1 | 2;
  bands: LayoutBand[];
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

/**
 * Quando a base usa PNG próprio (ou tipo diferente de agenda clássica), lê a caixa
 * CONTEUDO_AGENDA demarcada na Área de Trabalho para travar o cálculo de espaço exatamente nela.
 */
export function extractAgendaBoxForChannel(
  template: MarketingTemplate | null | undefined,
  channel: ArtChannel
): CustomAgendaBox | null {
  if (!template) return null;
  const bgImage =
    channel === "STORY" ? template.backgroundImageStoryUrl : template.backgroundImageFeedUrl;
  const isCustomMode = Boolean(bgImage && bgImage.trim()) || template.postType !== "AGENDA_SEMANAL";
  if (!isCustomMode) return null;

  const layoutJson = channel === "STORY" ? template.storyLayoutJson : template.feedLayoutJson;
  const layout = parseStudioLayout(layoutJson);
  const agendaZone = layout.zones.find((z) => z.type === "CONTEUDO_AGENDA");
  if (!agendaZone) return null;

  return {
    width: Math.max(240, Math.round(agendaZone.width)),
    height: Math.max(160, Math.round(agendaZone.height)),
  };
}

export function getCanvasMetrics(
  channel: ArtChannel,
  feedAspect: FeedAspect,
  contactsCount: number,
  hasSplitBadge: boolean,
  customAgendaBox?: CustomAgendaBox | null
): CanvasMetrics {
  // Se houver mais de 3 contatos, o rodapé pode quebrar em 2 linhas
  const extraFooter = contactsCount > 3 ? 52 : 0;
  // Não estampamos contador de partes dentro da arte final, liberando 100% da altura para os atendimentos
  const splitBadgeExtra = hasSplitBadge ? 0 : 0;

  // Modo PNG Personalizado / Área Demarcada: trava o motor exatamente dentro da caixa escolhida!
  if (customAgendaBox && customAgendaBox.width > 120 && customAgendaBox.height > 120) {
    const height = channel === "STORY" ? 1920 : feedAspect === "PORTRAIT_4_5" ? 1350 : 1440;
    const hPad = 12;
    const effectiveWidth = Math.max(240, Math.round(customAgendaBox.width - hPad * 2));
    const effectiveHeight = Math.max(140, Math.round(customAgendaBox.height - splitBadgeExtra - 12));
    return {
      width: 1080,
      height,
      topSafeZone: 0,
      headerHeight: 0,
      agendaHeight: effectiveHeight,
      agendaWidth: effectiveWidth,
      footerHeight: 0,
      bottomSafeZone: 0,
      horizontalPadding: hPad,
      columnGap: effectiveWidth >= 760 ? 36 : 22,
    };
  }

  if (channel === "STORY") {
    const height = 1920;
    // Sem barras brancas sobrando no topo ou rodapé: cruzes no topo e tarja/barra encostadas na base!
    const topSafeZone = 0;
    const headerHeight = 268 + splitBadgeExtra;
    const footerHeight = 274 + extraFooter;
    const bottomSafeZone = 0;
    const verticalBuffers = 28;
    const horizontalPadding = 58;
    return {
      width: 1080,
      height,
      topSafeZone,
      headerHeight,
      agendaHeight: height - headerHeight - footerHeight - verticalBuffers,
      agendaWidth: 1080 - horizontalPadding * 2,
      footerHeight,
      bottomSafeZone,
      horizontalPadding,
      columnGap: 40,
    };
  }

  // Feed oficial Instagram: 1080x1350 (4:5 padrão) ou 1080x1440 (3:4 opcional)
  const height = feedAspect === "PORTRAIT_3_4" ? 1440 : 1350;
  const headerHeight = 210 + splitBadgeExtra;
  const footerHeight = 250 + extraFooter;
  const verticalBuffers = 22;
  const horizontalPadding = 54;
  return {
    width: 1080,
    height,
    topSafeZone: 0,
    headerHeight,
    agendaHeight: height - headerHeight - footerHeight - verticalBuffers,
    agendaWidth: 1080 - horizontalPadding * 2,
    footerHeight,
    bottomSafeZone: 0,
    horizontalPadding,
    columnGap: 40,
  };
}

/**
 * Estima de forma conservadora (nunca subestima) a altura em pixels de uma lista de itens
 * (especialidades e profissionais) dentro de uma coluna com largura conhecida e fator de escala.
 */
function estimateItemsHeight(
  items: ScheduleItem[],
  columnWidth: number,
  scale: number
): number {
  const specialtyFontSize = 33 * scale;
  const specialtyLineHeight = specialtyFontSize * 1.18;
  const doctorFontSize = 27 * scale;
  const doctorLineHeight = doctorFontSize * 1.24;
  const itemGap = 13 * scale;

  // Largura útil do texto (descontando o losango + espaçamento à esquerda)
  const textWidth = Math.max(180, columnWidth - 34 * scale);
  const avgSpecialtyCharWidth = specialtyFontSize * 0.56;
  const charsPerSpecialtyLine = Math.max(12, Math.floor(textWidth / avgSpecialtyCharWidth));
  const avgDoctorCharWidth = doctorFontSize * 0.53;
  const charsPerDoctorLine = Math.max(14, Math.floor(textWidth / avgDoctorCharWidth));

  if (items.length === 0) {
    return 44 * scale;
  }

  let total = 0;
  items.forEach((item, idx) => {
    const specLines = estimateWrappedLines(item.specialty, charsPerSpecialtyLine);
    const hasProf = item.professionalName.trim().length > 0;
    const docLines = hasProf ? estimateWrappedLines(item.professionalName, charsPerDoctorLine) : 0;
    total +=
      specLines * specialtyLineHeight + (hasProf ? docLines * doctorLineHeight + 2 * scale : 0);
    if (idx < items.length - 1) {
      total += itemGap;
    }
  });

  return total;
}

/**
 * Estima a altura de um bloco de dia completo (pílula + itens, sem o espaçamento inferior extra).
 */
function estimateDayContentHeight(day: DaySchedule, columnWidth: number, scale: number): number {
  const pillHeight = 58 * scale;
  const pillBottomGap = 14 * scale;
  return pillHeight + pillBottomGap + estimateItemsHeight(day.items, columnWidth, scale);
}

/**
 * Divide os itens de um dia cheio em 2 colunas internas equilibradas (mantendo a ordem original
 * e preferindo a coluna esquerda igual ou 1 item maior em empates, ex.: 4 à esquerda e 3 à direita).
 */
function splitDayItemsIntoTwoColumns(
  items: ScheduleItem[],
  columnWidth: number,
  scale: number
): { leftItems: ScheduleItem[]; rightItems: ScheduleItem[]; maxItemsHeight: number } {
  if (items.length <= 1) {
    return {
      leftItems: items,
      rightItems: [],
      maxItemsHeight: estimateItemsHeight(items, columnWidth, scale),
    };
  }

  let bestCut = Math.ceil(items.length / 2);
  let bestScore = Number.POSITIVE_INFINITY;
  let bestMaxH = Number.POSITIVE_INFINITY;

  for (let cut = 1; cut < items.length; cut++) {
    const left = items.slice(0, cut);
    const right = items.slice(cut);
    const leftH = estimateItemsHeight(left, columnWidth, scale);
    const rightH = estimateItemsHeight(right, columnWidth, scale);
    const maxH = Math.max(leftH, rightH);
    const diff = Math.abs(leftH - rightH);
    // Desempate gentil: prefere a coluna da esquerda >= direita (ex.: 4 + 3 em vez de 3 + 4)
    const tieBias = rightH > leftH ? 1 : 0;
    const score = maxH * 10 + diff + tieBias;
    if (score < bestScore) {
      bestScore = score;
      bestCut = cut;
      bestMaxH = maxH;
    }
  }

  return {
    leftItems: items.slice(0, bestCut),
    rightItems: items.slice(bestCut),
    maxItemsHeight: bestMaxH,
  };
}

function estimateWideDayLayout(
  day: DaySchedule,
  columnWidth: number,
  scale: number
): {
  band: Extract<LayoutBand, { kind: "WIDE_TWO_COL" }>;
  height: number;
} {
  const pillHeight = 58 * scale;
  const pillBottomGap = 14 * scale;
  const split = splitDayItemsIntoTwoColumns(day.items, columnWidth, scale);
  return {
    band: {
      kind: "WIDE_TWO_COL",
      day,
      leftItems: split.leftItems,
      rightItems: split.rightItems,
    },
    height: pillHeight + pillBottomGap + split.maxItemsHeight,
  };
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
  const dayGap = 24 * scale;
  let sum = 0;
  for (let i = 0; i < days.length; i++) {
    sum += estimateDayContentHeight(days[i], columnWidth, scale);
    if (i < days.length - 1) {
      sum += dayGap;
    }
  }
  return sum;
}

/**
 * Escolhe o ponto de corte cronológico entre Coluna Esquerda e Coluna Direita
 * (Plano B de alta densidade para semanas muito cheias e desiguais).
 */
function balanceTwoColumns(
  days: DaySchedule[],
  columnWidth: number,
  scale: number
): { leftDays: DaySchedule[]; rightDays: DaySchedule[]; maxHeight: number; diffHeight: number } {
  if (days.length === 0) {
    return { leftDays: [], rightDays: [], maxHeight: 0, diffHeight: 0 };
  }
  if (days.length === 1) {
    const h = estimateColumnHeight(days, columnWidth, scale);
    return { leftDays: days, rightDays: [], maxHeight: h, diffHeight: h };
  }

  let bestCut = 1;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestMaxH = Number.POSITIVE_INFINITY;
  let bestDiff = Number.POSITIVE_INFINITY;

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
      bestDiff = diff;
    }
  }

  return {
    leftDays: days.slice(0, bestCut),
    rightDays: days.slice(bestCut),
    maxHeight: bestMaxH,
    diffHeight: bestDiff,
  };
}

const WIDE_BAND_MIN_ITEMS = 5;
const PAIR_SOFT_DIFF_THRESHOLD_PX = 180; // ~2 atendimentos em escala 1.0
const SINGLE_BAND_PENALTY = 85;
const WIDE_BAND_PENALTY = 110;
const SINGLE_BEFORE_PAIR_PENALTY = 35;

/**
 * Monta a melhor sequência cronológica de faixas horizontais usando as 3 peças:
 * 1) PAIR ([Dia A | Dia B]) quando dois dias vizinhos têm porte parecido;
 * 2) CENTERED_SINGLE ([Dia A]) quando sobra 1 dia curto/médio sozinho na linha;
 * 3) WIDE_TWO_COL ([=== Dia Grande (2 cols internas) ===]) quando 1 dia cheio (5+ itens)
 *    ficaria sem par do mesmo porte ou geraria um grande espaço vazio ao lado.
 */
function buildOptimalBands(
  days: DaySchedule[],
  twoColWidth: number,
  scale: number
): { bands: LayoutBand[]; totalHeight: number } {
  const n = days.length;
  if (n === 0) {
    return { bands: [], totalHeight: 0 };
  }

  const bandGap = 24 * scale;
  const singleHeights = days.map((d) => estimateDayContentHeight(d, twoColWidth, scale));
  const wideOptions = days.map((d) =>
    d.items.length >= WIDE_BAND_MIN_ITEMS ? estimateWideDayLayout(d, twoColWidth, scale) : null
  );

  interface BandDpResult {
    cost: number;
    height: number;
    bands: LayoutBand[];
  }

  const memo = new Map<number, BandDpResult>();

  const solve = (idx: number): BandDpResult => {
    if (idx >= n) {
      return { cost: 0, height: 0, bands: [] };
    }
    const cached = memo.get(idx);
    if (cached) return cached;

    let best: BandDpResult | null = null;
    const consider = (candidate: BandDpResult) => {
      if (!best || candidate.cost < best.cost) {
        best = candidate;
      }
    };

    // Peça 1: PAIR (consome idx e idx+1 lado a lado)
    if (idx + 1 < n) {
      const hA = singleHeights[idx];
      const hB = singleHeights[idx + 1];
      const bandH = Math.max(hA, hB);
      const diffNorm = Math.abs(hA - hB) / scale;
      const diffPenalty =
        diffNorm <= PAIR_SOFT_DIFF_THRESHOLD_PX
          ? diffNorm * 0.35
          : PAIR_SOFT_DIFF_THRESHOLD_PX * 0.35 + (diffNorm - PAIR_SOFT_DIFF_THRESHOLD_PX) * 1.9;
      const tail = solve(idx + 2);
      const gapHere = idx + 2 < n ? bandGap : 0;
      const totalH = bandH + gapHere + tail.height;
      const cost = (bandH + gapHere) / scale + diffPenalty + tail.cost;
      consider({
        cost,
        height: totalH,
        bands: [{ kind: "PAIR", left: days[idx], right: days[idx + 1] }, ...tail.bands],
      });
    }

    // Peça 2: CENTERED_SINGLE (1 dia sozinho centralizado na linha)
    {
      const bandH = singleHeights[idx];
      const tail = solve(idx + 1);
      const gapHere = idx + 1 < n ? bandGap : 0;
      const totalH = bandH + gapHere + tail.height;
      // Prefere deixar o bloco solteiro no final (ex.: 2 em cima + 1 centralizado embaixo),
      // sem penalizar quando ele vem logo antes de uma Faixa Larga (ex.: Qua=2, Qui=7, Sex=2).
      const nextKind = tail.bands[0]?.kind;
      const orderPenalty = nextKind === "PAIR" ? SINGLE_BEFORE_PAIR_PENALTY : 0;
      const cost = (bandH + gapHere) / scale + SINGLE_BAND_PENALTY + orderPenalty + tail.cost;
      consider({
        cost,
        height: totalH,
        bands: [{ kind: "CENTERED_SINGLE", day: days[idx] }, ...tail.bands],
      });
    }

    // Peça 3: WIDE_TWO_COL (1 dia grande em largura inteira com 2 colunas internas)
    const wide = wideOptions[idx];
    if (wide) {
      const bandH = wide.height;
      const tail = solve(idx + 1);
      const gapHere = idx + 1 < n ? bandGap : 0;
      const totalH = bandH + gapHere + tail.height;
      const cost = (bandH + gapHere) / scale + WIDE_BAND_PENALTY + tail.cost;
      consider({
        cost,
        height: totalH,
        bands: [wide.band, ...tail.bands],
      });
    }

    const chosen = best!;
    memo.set(idx, chosen);
    return chosen;
  };

  const optimal = solve(0);
  return {
    bands: optimal.bands,
    totalHeight: optimal.height,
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
  const usableWidth = metrics.agendaWidth;
  const twoColWidth = (usableWidth - metrics.columnGap) / 2;
  const oneColWidth = Math.min(820, usableWidth - (usableWidth > 500 ? 40 : 8));

  // Decide se usa 1 coluna (Story com poucos itens, caixa estreita, modo forçado ou 1 dia que cabe folgado)
  let useOneColumn = false;
  if (usableWidth < 540) {
    useOneColumn = true;
  } else if (channel === "STORY") {
    if (storyLayoutMode === "ONE_COLUMN") {
      useOneColumn = true;
    } else if (storyLayoutMode === "AUTO") {
      const hOneCol = estimateColumnHeight(days, oneColWidth, 0.96);
      if (hOneCol <= metrics.agendaHeight * 0.94 && days.length <= 5) {
        useOneColumn = true;
      }
    }
  } else if (days.length <= 1) {
    if (days.length === 0) {
      useOneColumn = true;
    } else {
      const hOneColFull = estimateColumnHeight(days, oneColWidth, 1.0);
      // Se 1 único dia cabe folgado em 1 coluna (escala 100%) ou tem poucos itens, mantém 1 coluna;
      // se for um dia gigante (5+ itens que já apertariam em 1 coluna), libera Faixa Larga em 2 colunas internas!
      if (hOneColFull <= metrics.agendaHeight || days[0].items.length < WIDE_BAND_MIN_ITEMS) {
        useOneColumn = true;
      }
    }
  }

  let chosenScale = ABSOLUTE_MIN_SCALE;
  let chosenBands: LayoutBand[] = [];
  let chosenLeft: DaySchedule[] = days;
  let chosenRight: DaySchedule[] = [];
  let chosenMaxH = Number.POSITIVE_INFINITY;

  if (useOneColumn) {
    for (let s = 100; s >= Math.round(ABSOLUTE_MIN_SCALE * 100); s -= 2) {
      const scale = s / 100;
      const h = estimateColumnHeight(days, oneColWidth, scale);
      chosenScale = scale;
      chosenBands = days.map((day) => ({ kind: "CENTERED_SINGLE", day }));
      chosenLeft = days;
      chosenRight = [];
      chosenMaxH = h;
      if (h <= metrics.agendaHeight) break;
    }
  } else {
    // 1. Tenta primeiro o motor principal por Faixas Inteligentes (3 peças: PAIR, CENTERED_SINGLE, WIDE_TWO_COL)
    for (let s = 100; s >= Math.round(ABSOLUTE_MIN_SCALE * 100); s -= 2) {
      const scale = s / 100;
      const built = buildOptimalBands(days, twoColWidth, scale);
      chosenScale = scale;
      chosenBands = built.bands;
      chosenLeft = days;
      chosenRight = [];
      chosenMaxH = built.totalHeight;
      if (built.totalHeight <= metrics.agendaHeight) break;
    }

    // 2. Plano B cronológico (2 colunas contínuas): só entra em semanas muito cheias/desiguais
    //    onde ele realmente salva a fonte ou evita dividir em carrossel, SEM criar buracos grandes.
    const bandedCramped = chosenScale < MIN_READABLE_SCALE || chosenMaxH > metrics.agendaHeight;
    if (days.length >= 2 && (bandedCramped || chosenScale < 0.86)) {
      let planBScale = ABSOLUTE_MIN_SCALE;
      let planBHeight = Number.POSITIVE_INFINITY;
      let planBDiffNorm = Number.POSITIVE_INFINITY;
      let planBLeft: DaySchedule[] = days;
      let planBRight: DaySchedule[] = [];

      for (let s = 100; s >= Math.round(ABSOLUTE_MIN_SCALE * 100); s -= 2) {
        const scale = s / 100;
        const balanced = balanceTwoColumns(days, twoColWidth, scale);
        planBScale = scale;
        planBHeight = balanced.maxHeight;
        planBDiffNorm = balanced.diffHeight / scale;
        planBLeft = balanced.leftDays;
        planBRight = balanced.rightDays;
        if (balanced.maxHeight <= metrics.agendaHeight) break;
      }

      const planBFits = planBHeight <= metrics.agendaHeight;
      const planBCramped = planBScale < MIN_READABLE_SCALE || !planBFits;
      const planBBalanced = planBDiffNorm <= 240; // no máx. ~2,5 atendimentos de diferença
      const savesFromCramped = bandedCramped && !planBCramped;
      const majorScaleGain = planBFits && planBScale >= chosenScale + 0.08;

      if (planBBalanced && (savesFromCramped || majorScaleGain)) {
        chosenScale = planBScale;
        chosenMaxH = planBHeight;
        chosenLeft = planBLeft;
        chosenRight = planBRight;
        chosenBands = [
          {
            kind: "ASYMMETRIC_TWO_COL",
            leftDays: planBLeft,
            rightDays: planBRight,
          },
        ];
      }
    }
  }

  const partLabel = buildPartLabel(days, partIndex, totalParts);
  const isCramped = chosenScale < MIN_READABLE_SCALE || chosenMaxH > metrics.agendaHeight;

  return {
    partIndex,
    totalParts,
    partLabel,
    columns: useOneColumn ? 1 : 2,
    bands: chosenBands,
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
 * Se algum dia isolado tiver tantos médicos que não caiba confortavelmente nem em um post só dele,
 * divide os atendimentos daquele dia em blocos equilibrados ("Segunda-feira" e "Segunda-feira (cont.)")
 * para nunca cortar nem espremer nenhum médico.
 */
function expandOversizedDays(
  days: DaySchedule[],
  metrics: CanvasMetrics,
  channel: ArtChannel,
  storyLayoutMode: StoryLayoutMode
): DaySchedule[] {
  const expanded: DaySchedule[] = [];

  for (const day of days) {
    const testSolo = fitDaysIntoSlide([day], metrics, channel, storyLayoutMode, 1, 2);
    if (!testSolo.isCramped || day.items.length <= 2) {
      expanded.push(day);
      continue;
    }

    // Encontra o menor número de fatias para esse dia gigante caber com boa leitura
    let bestChunks: DaySchedule[] | null = null;
    for (let numChunks = 2; numChunks <= day.items.length; numChunks++) {
      const perChunk = Math.ceil(day.items.length / numChunks);
      const chunks: DaySchedule[] = [];
      let allFit = true;

      for (let c = 0; c < numChunks; c++) {
        const slice = day.items.slice(c * perChunk, (c + 1) * perChunk);
        if (slice.length === 0) continue;
        const chunkDay: DaySchedule = {
          ...day,
          weekday: c === 0 ? day.weekday : `${day.weekday} (cont.)`,
          items: slice,
        };
        const fitted = fitDaysIntoSlide([chunkDay], metrics, channel, storyLayoutMode, 1, 2);
        if (fitted.isCramped) {
          allFit = false;
        }
        chunks.push(chunkDay);
      }

      bestChunks = chunks;
      if (allFit) break;
    }

    if (bestChunks) {
      expanded.push(...bestChunks);
    } else {
      expanded.push(day);
    }
  }

  return expanded;
}

/**
 * Encontra a melhor divisão cronológica de N blocos em exatamente `targetParts` posts,
 * maximizando a menor escala (fonte legível em todos os posts) e equilibrando o preenchimento visual.
 */
function partitionChunksIntoExactParts(
  chunks: DaySchedule[],
  targetParts: number,
  metrics: CanvasMetrics,
  channel: ArtChannel,
  storyLayoutMode: StoryLayoutMode
): ComputedSlideLayout[] {
  const n = chunks.length;
  const k = Math.max(1, Math.min(targetParts, n));

  // Cache de slides ajustados para cada sub-intervalo [i, j)
  const slideCache = new Map<string, ComputedSlideLayout>();
  const getFitted = (start: number, end: number): ComputedSlideLayout => {
    const key = `${start}:${end}`;
    let cached = slideCache.get(key);
    if (!cached) {
      cached = fitDaysIntoSlide(
        chunks.slice(start, end),
        metrics,
        channel,
        storyLayoutMode,
        1,
        k
      );
      slideCache.set(key, cached);
    }
    return cached;
  };

  interface DpState {
    score: number;
    minScale: number;
    sumScale: number;
    overflowCount: number;
    minFill: number;
    maxFill: number;
    cuts: [number, number][];
  }

  const memo = new Map<string, DpState>();

  const solve = (start: number, partsLeft: number): DpState => {
    const key = `${start}|${partsLeft}`;
    const found = memo.get(key);
    if (found) return found;

    if (partsLeft === 1) {
      const sl = getFitted(start, n);
      const fill = sl.estimatedMaxHeight / Math.max(1, sl.availableHeight);
      const overflow = sl.estimatedMaxHeight > sl.availableHeight ? 1 : 0;
      const state: DpState = {
        score: sl.scale * 100 - overflow * 1000,
        minScale: sl.scale,
        sumScale: sl.scale,
        overflowCount: overflow,
        minFill: fill,
        maxFill: fill,
        cuts: [[start, n]],
      };
      memo.set(key, state);
      return state;
    }

    let best: DpState | null = null;
    const maxEnd = n - (partsLeft - 1);

    for (let end = start + 1; end <= maxEnd; end++) {
      const head = getFitted(start, end);
      const tail = solve(end, partsLeft - 1);

      const minScale = Math.min(head.scale, tail.minScale);
      const sumScale = head.scale + tail.sumScale;
      const headFill = head.estimatedMaxHeight / Math.max(1, head.availableHeight);
      const minFill = Math.min(headFill, tail.minFill);
      const maxFill = Math.max(headFill, tail.maxFill);
      const overflowCount =
        (head.estimatedMaxHeight > head.availableHeight ? 1 : 0) + tail.overflowCount;

      const avgScale = sumScale / partsLeft;
      const fillSpread = maxFill - minFill;
      const score = minScale * 100 + avgScale * 12 - fillSpread * 3 - overflowCount * 1000;

      if (!best || score > best.score) {
        best = {
          score,
          minScale,
          sumScale,
          overflowCount,
          minFill,
          maxFill,
          cuts: [[start, end], ...tail.cuts],
        };
      }
    }

    const result = best!;
    memo.set(key, result);
    return result;
  };

  const optimal = solve(0, k);
  return optimal.cuts.map(([s, e], idx) => {
    const group = chunks.slice(s, e);
    const fitted = getFitted(s, e);
    return {
      ...fitted,
      partIndex: idx + 1,
      totalParts: optimal.cuts.length,
      partLabel: buildPartLabel(group, idx + 1, optimal.cuts.length),
    };
  });
}

/**
 * Divide os dias ativos em QUANTOS posts forem necessários (2, 3, 4, 5, 6 ou mais!)
 * até que TODOS os slides caibam confortavelmente na div-agenda sem cortar nem espremer nada.
 */
function splitDaysIntoNeededPosts(
  days: DaySchedule[],
  metrics: CanvasMetrics,
  channel: ArtChannel,
  storyLayoutMode: StoryLayoutMode,
  minParts = 2
): ComputedSlideLayout[] {
  const chunks = expandOversizedDays(days, metrics, channel, storyLayoutMode);
  if (chunks.length <= 1) {
    return [fitDaysIntoSlide(chunks, metrics, channel, storyLayoutMode, 1, 1)];
  }

  const startK = Math.min(Math.max(2, minParts), chunks.length);
  let bestSlides: ComputedSlideLayout[] | null = null;

  for (let k = startK; k <= chunks.length; k++) {
    const candidate = partitionChunksIntoExactParts(chunks, k, metrics, channel, storyLayoutMode);
    bestSlides = candidate;
    const allComfortable = candidate.every(
      (sl) => !sl.isCramped && sl.estimatedMaxHeight <= sl.availableHeight
    );
    if (allComfortable) {
      return candidate;
    }
  }

  return bestSlides ?? [fitDaysIntoSlide(chunks, metrics, channel, storyLayoutMode, 1, 1)];
}

export function computeScheduleLayoutPlan(params: {
  days: DaySchedule[];
  hideEmptyDays: boolean;
  channel: ArtChannel;
  feedAspect: FeedAspect;
  splitMode: SplitMode;
  storyLayoutMode: StoryLayoutMode;
  contactsCount: number;
  customAgendaBox?: CustomAgendaBox | null;
}): LayoutPlan {
  const activeDays = params.hideEmptyDays
    ? params.days.filter((d) => d.items.length > 0)
    : params.days;

  const totalItemsCount = activeDays.reduce((acc, d) => acc + d.items.length, 0);

  // 1. Testa primeiro caber tudo em 1 único post dentro da div-agenda
  const singleMetrics = getCanvasMetrics(
    params.channel,
    params.feedAspect,
    params.contactsCount,
    false,
    params.customAgendaBox
  );
  const singleSlide = fitDaysIntoSlide(
    activeDays,
    singleMetrics,
    params.channel,
    params.storyLayoutMode,
    1,
    1
  );

  const canSplit = activeDays.length > 1 || totalItemsCount > 2;
  const overflowInSinglePost =
    canSplit &&
    (singleSlide.scale < MIN_READABLE_SCALE ||
      singleSlide.estimatedMaxHeight > singleMetrics.agendaHeight);

  const shouldSplit =
    canSplit &&
    (params.splitMode === "SPLIT_2" || (params.splitMode === "AUTO" && overflowInSinglePost));

  if (shouldSplit) {
    const splitMetrics = getCanvasMetrics(
      params.channel,
      params.feedAspect,
      params.contactsCount,
      true,
      params.customAgendaBox
    );
    const slides = splitDaysIntoNeededPosts(
      activeDays,
      splitMetrics,
      params.channel,
      params.storyLayoutMode,
      2
    );
    return {
      metrics: splitMetrics,
      channel: params.channel,
      overflowInSinglePost,
      recommendsSplit: overflowInSinglePost,
      activeDaysCount: activeDays.length,
      totalItemsCount,
      slides,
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
