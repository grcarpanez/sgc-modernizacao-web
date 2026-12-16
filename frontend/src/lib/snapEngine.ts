export interface BoxRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapGuideLine {
  axis: "x" | "y";
  pos: number; // coordenada X (se vertical) ou Y (se horizontal)
  start: number;
  end: number;
  kind: "canvas-center" | "edge" | "center";
}

export interface DistanceBadge {
  axis: "x" | "y";
  from: number;
  to: number;
  crossPos: number; // linha onde o traço/etiqueta aparece
  distancePx: number;
}

export interface SnapResult {
  x: number;
  y: number;
  width: number;
  height: number;
  guides: SnapGuideLine[];
  distances: DistanceBadge[];
}

/**
 * Motor de Guias Inteligentes com "efeito ímã" (idêntico às linhas magenta e etiquetas
 * de distância em pixels do Canva!).
 */
export function computeSnapForMove(
  moving: BoxRect,
  others: BoxRect[],
  canvasWidth: number,
  canvasHeight: number,
  threshold = 8
): SnapResult {
  let snappedX = moving.x;
  let snappedY = moving.y;
  const guides: SnapGuideLine[] = [];

  // Candidatos verticais (eixo X): bordas e centro do canvas + bordas e centros dos outros blocos
  const xTargets: { value: number; start: number; end: number; kind: SnapGuideLine["kind"] }[] = [
    { value: 0, start: 0, end: canvasHeight, kind: "edge" },
    { value: canvasWidth / 2, start: 0, end: canvasHeight, kind: "canvas-center" },
    { value: canvasWidth, start: 0, end: canvasHeight, kind: "edge" },
  ];

  const yTargets: { value: number; start: number; end: number; kind: SnapGuideLine["kind"] }[] = [
    { value: 0, start: 0, end: canvasWidth, kind: "edge" },
    { value: canvasHeight / 2, start: 0, end: canvasWidth, kind: "canvas-center" },
    { value: canvasHeight, start: 0, end: canvasWidth, kind: "edge" },
  ];

  for (const o of others) {
    if (o.id === moving.id) continue;
    const minY = Math.min(moving.y, o.y);
    const maxY = Math.max(moving.y + moving.height, o.y + o.height);
    xTargets.push({ value: o.x, start: minY, end: maxY, kind: "edge" });
    xTargets.push({ value: o.x + o.width / 2, start: minY, end: maxY, kind: "center" });
    xTargets.push({ value: o.x + o.width, start: minY, end: maxY, kind: "edge" });

    const minX = Math.min(moving.x, o.x);
    const maxX = Math.max(moving.x + moving.width, o.x + o.width);
    yTargets.push({ value: o.y, start: minX, end: maxX, kind: "edge" });
    yTargets.push({ value: o.y + o.height / 2, start: minX, end: maxX, kind: "center" });
    yTargets.push({ value: o.y + o.height, start: minX, end: maxX, kind: "edge" });
  }

  // Pontos de ancoragem do bloco sendo movido (esquerda, centro, direita)
  const xOffsets = [0, moving.width / 2, moving.width];
  let bestDx = threshold + 1;
  let matchedXTarget: (typeof xTargets)[number] | null = null;
  let matchedXOffset = 0;

  for (const offset of xOffsets) {
    const edgeVal = moving.x + offset;
    for (const target of xTargets) {
      const dist = Math.abs(edgeVal - target.value);
      if (dist < bestDx) {
        bestDx = dist;
        matchedXTarget = target;
        matchedXOffset = offset;
      }
    }
  }

  if (matchedXTarget && bestDx <= threshold) {
    snappedX = Math.round(matchedXTarget.value - matchedXOffset);
    // Coleta todas as linhas X exatamente alinhadas após o snap (ex.: esquerda + centro + direita juntas!)
    for (const offset of xOffsets) {
      const edgeVal = snappedX + offset;
      for (const t of xTargets) {
        if (Math.abs(edgeVal - t.value) <= 1) {
          guides.push({ axis: "x", pos: t.value, start: t.start, end: t.end, kind: t.kind });
        }
      }
    }
  }

  const yOffsets = [0, moving.height / 2, moving.height];
  let bestDy = threshold + 1;
  let matchedYTarget: (typeof yTargets)[number] | null = null;
  let matchedYOffset = 0;

  for (const offset of yOffsets) {
    const edgeVal = moving.y + offset;
    for (const target of yTargets) {
      const dist = Math.abs(edgeVal - target.value);
      if (dist < bestDy) {
        bestDy = dist;
        matchedYTarget = target;
        matchedYOffset = offset;
      }
    }
  }

  if (matchedYTarget && bestDy <= threshold) {
    snappedY = Math.round(matchedYTarget.value - matchedYOffset);
    for (const offset of yOffsets) {
      const edgeVal = snappedY + offset;
      for (const t of yTargets) {
        if (Math.abs(edgeVal - t.value) <= 1) {
          guides.push({ axis: "y", pos: t.value, start: t.start, end: t.end, kind: t.kind });
        }
      }
    }
  }

  // Mantém dentro dos limites da arte
  snappedX = Math.max(0, Math.min(canvasWidth - moving.width, Math.round(snappedX)));
  snappedY = Math.max(0, Math.min(canvasHeight - moving.height, Math.round(snappedY)));

  const finalRect: BoxRect = {
    id: moving.id,
    x: snappedX,
    y: snappedY,
    width: moving.width,
    height: moving.height,
  };

  const distances = computeNeighborDistances(finalRect, others);
  return {
    x: snappedX,
    y: snappedY,
    width: moving.width,
    height: moving.height,
    guides: deduplicateGuides(guides),
    distances,
  };
}

export function computeSnapForResize(
  rect: BoxRect,
  handle: string,
  others: BoxRect[],
  canvasWidth: number,
  canvasHeight: number,
  threshold = 8
): SnapResult {
  let { x, y, width, height } = rect;
  const guides: SnapGuideLine[] = [];

  const xValues: { value: number; start: number; end: number; kind: SnapGuideLine["kind"] }[] = [
    { value: 0, start: 0, end: canvasHeight, kind: "edge" },
    { value: canvasWidth / 2, start: 0, end: canvasHeight, kind: "canvas-center" },
    { value: canvasWidth, start: 0, end: canvasHeight, kind: "edge" },
  ];
  const yValues: { value: number; start: number; end: number; kind: SnapGuideLine["kind"] }[] = [
    { value: 0, start: 0, end: canvasWidth, kind: "edge" },
    { value: canvasHeight / 2, start: 0, end: canvasWidth, kind: "canvas-center" },
    { value: canvasHeight, start: 0, end: canvasWidth, kind: "edge" },
  ];

  for (const o of others) {
    if (o.id === rect.id) continue;
    const minY = Math.min(y, o.y);
    const maxY = Math.max(y + height, o.y + o.height);
    xValues.push({ value: o.x, start: minY, end: maxY, kind: "edge" });
    xValues.push({ value: o.x + o.width, start: minY, end: maxY, kind: "edge" });

    const minX = Math.min(x, o.x);
    const maxX = Math.max(x + width, o.x + o.width);
    yValues.push({ value: o.y, start: minX, end: maxX, kind: "edge" });
    yValues.push({ value: o.y + o.height, start: minX, end: maxX, kind: "edge" });
  }

  if (handle.includes("e")) {
    const right = x + width;
    for (const t of xValues) {
      if (Math.abs(right - t.value) <= threshold) {
        width = Math.max(40, Math.round(t.value - x));
        guides.push({ axis: "x", pos: t.value, start: t.start, end: t.end, kind: t.kind });
        break;
      }
    }
  }
  if (handle.includes("w")) {
    for (const t of xValues) {
      if (Math.abs(x - t.value) <= threshold) {
        const right = x + width;
        x = Math.round(t.value);
        width = Math.max(40, right - x);
        guides.push({ axis: "x", pos: t.value, start: t.start, end: t.end, kind: t.kind });
        break;
      }
    }
  }
  if (handle.includes("s")) {
    const bottom = y + height;
    for (const t of yValues) {
      if (Math.abs(bottom - t.value) <= threshold) {
        height = Math.max(32, Math.round(t.value - y));
        guides.push({ axis: "y", pos: t.value, start: t.start, end: t.end, kind: t.kind });
        break;
      }
    }
  }
  if (handle.includes("n")) {
    for (const t of yValues) {
      if (Math.abs(y - t.value) <= threshold) {
        const bottom = y + height;
        y = Math.round(t.value);
        height = Math.max(32, bottom - y);
        guides.push({ axis: "y", pos: t.value, start: t.start, end: t.end, kind: t.kind });
        break;
      }
    }
  }

  x = Math.max(0, Math.min(canvasWidth - 40, Math.round(x)));
  y = Math.max(0, Math.min(canvasHeight - 32, Math.round(y)));
  width = Math.max(40, Math.min(canvasWidth - x, Math.round(width)));
  height = Math.max(32, Math.min(canvasHeight - y, Math.round(height)));

  const finalRect: BoxRect = { id: rect.id, x, y, width, height };
  return {
    x,
    y,
    width,
    height,
    guides: deduplicateGuides(guides),
    distances: computeNeighborDistances(finalRect, others),
  };
}

function computeNeighborDistances(active: BoxRect, others: BoxRect[]): DistanceBadge[] {
  const badges: DistanceBadge[] = [];
  const aLeft = active.x;
  const aRight = active.x + active.width;
  const aTop = active.y;
  const aBottom = active.y + active.height;

  let nearestAbove: { dist: number; from: number; to: number; crossX: number } | null = null;
  let nearestBelow: { dist: number; from: number; to: number; crossX: number } | null = null;
  let nearestLeft: { dist: number; from: number; to: number; crossY: number } | null = null;
  let nearestRight: { dist: number; from: number; to: number; crossY: number } | null = null;

  for (const o of others) {
    if (o.id === active.id) continue;
    const oLeft = o.x;
    const oRight = o.x + o.width;
    const oTop = o.y;
    const oBottom = o.y + o.height;

    const overlapX = Math.min(aRight, oRight) - Math.max(aLeft, oLeft);
    if (overlapX > 8) {
      const midX = (Math.max(aLeft, oLeft) + Math.min(aRight, oRight)) / 2;
      if (oBottom <= aTop) {
        const dist = Math.round(aTop - oBottom);
        if (dist > 0 && dist <= 320 && (!nearestAbove || dist < nearestAbove.dist)) {
          nearestAbove = { dist, from: oBottom, to: aTop, crossX: midX };
        }
      } else if (aBottom <= oTop) {
        const dist = Math.round(oTop - aBottom);
        if (dist > 0 && dist <= 320 && (!nearestBelow || dist < nearestBelow.dist)) {
          nearestBelow = { dist, from: aBottom, to: oTop, crossX: midX };
        }
      }
    }

    const overlapY = Math.min(aBottom, oBottom) - Math.max(aTop, oTop);
    if (overlapY > 8) {
      const midY = (Math.max(aTop, oTop) + Math.min(aBottom, oBottom)) / 2;
      if (oRight <= aLeft) {
        const dist = Math.round(aLeft - oRight);
        if (dist > 0 && dist <= 320 && (!nearestLeft || dist < nearestLeft.dist)) {
          nearestLeft = { dist, from: oRight, to: aLeft, crossY: midY };
        }
      } else if (aRight <= oLeft) {
        const dist = Math.round(oLeft - aRight);
        if (dist > 0 && dist <= 320 && (!nearestRight || dist < nearestRight.dist)) {
          nearestRight = { dist, from: aRight, to: oLeft, crossY: midY };
        }
      }
    }
  }

  if (nearestAbove) {
    badges.push({
      axis: "y",
      from: nearestAbove.from,
      to: nearestAbove.to,
      crossPos: nearestAbove.crossX,
      distancePx: nearestAbove.dist,
    });
  }
  if (nearestBelow) {
    badges.push({
      axis: "y",
      from: nearestBelow.from,
      to: nearestBelow.to,
      crossPos: nearestBelow.crossX,
      distancePx: nearestBelow.dist,
    });
  }
  if (nearestLeft) {
    badges.push({
      axis: "x",
      from: nearestLeft.from,
      to: nearestLeft.to,
      crossPos: nearestLeft.crossY,
      distancePx: nearestLeft.dist,
    });
  }
  if (nearestRight) {
    badges.push({
      axis: "x",
      from: nearestRight.from,
      to: nearestRight.to,
      crossPos: nearestRight.crossY,
      distancePx: nearestRight.dist,
    });
  }

  return badges;
}

function deduplicateGuides(guides: SnapGuideLine[]): SnapGuideLine[] {
  const map = new Map<string, SnapGuideLine>();
  for (const g of guides) {
    const key = `${g.axis}:${Math.round(g.pos)}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...g });
    } else {
      existing.start = Math.min(existing.start, g.start);
      existing.end = Math.max(existing.end, g.end);
    }
  }
  return Array.from(map.values());
}
