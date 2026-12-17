import type {
  MarketingPostType,
  MarketingPostTypeRequest,
  MarketingProfessional,
  MarketingProfessionalRequest,
  MarketingTemplate,
  MarketingTemplateRequest,
  MarketingUnit,
  MarketingUnitRequest,
  PostType,
  SaveWeeklyScheduleRequest,
  WeeklyScheduleArtData,
} from "./types";
import type {
  ElementCategory,
  ElementKind,
  MarketingElement,
  MarketingElementRequest,
  UploadedImageInfo,
} from "./studioTypes";

// Usa caminho relativo (/api/...) via proxy do Next.js para funcionar tanto em localhost quanto em túneis (Cloudflare Tunnel / celular)
const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

/**
 * Converte URLs antigas salvas como "http://localhost:8080/api/..." para caminho relativo "/api/..."
 * para que fotos de profissionais e artes PNG abram normalmente também pelo celular via túnel.
 */
function normalizeApiAssetUrls<T>(value: T): T {
  if (typeof value === "string") {
    return value.replace(/^https?:\/\/(localhost|127\.0\.0\.1):8080(\/api\/)/i, "$2") as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeApiAssetUrls(item)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = normalizeApiAssetUrls(v);
    }
    return out as T;
  }
  return value;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });

  if (!res.ok) {
    let message = `Erro na comunicação com o servidor (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignora erro de parse
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const parsed = (await res.json()) as T;
  return normalizeApiAssetUrls(parsed);
}

export const marketingApi = {
  // Unidades
  listUnits: (onlyActive = false) =>
    request<MarketingUnit[]>(`/api/v1/marketing/units?onlyActive=${onlyActive}`),

  createUnit: (payload: MarketingUnitRequest) =>
    request<MarketingUnit>("/api/v1/marketing/units", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateUnit: (id: string, payload: MarketingUnitRequest) =>
    request<MarketingUnit>(`/api/v1/marketing/units/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  deactivateUnit: (id: string) =>
    request<void>(`/api/v1/marketing/units/${id}`, {
      method: "DELETE",
    }),

  // Profissionais
  listProfessionals: (params?: { unitId?: string; onlyActive?: boolean }) => {
    const query = new URLSearchParams();
    if (params?.unitId) query.set("unitId", params.unitId);
    if (params?.onlyActive) query.set("onlyActive", "true");
    const suffix = query.toString() ? `?${query.toString()}` : "";
    return request<MarketingProfessional[]>(`/api/v1/marketing/professionals${suffix}`);
  },

  createProfessional: (payload: MarketingProfessionalRequest) =>
    request<MarketingProfessional>("/api/v1/marketing/professionals", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateProfessional: (id: string, payload: MarketingProfessionalRequest) =>
    request<MarketingProfessional>(`/api/v1/marketing/professionals/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  deactivateProfessional: (id: string) =>
    request<void>(`/api/v1/marketing/professionals/${id}`, {
      method: "DELETE",
    }),

  // Tipos de Post (cadastráveis dinamicamente)
  listPostTypes: (onlyActive = false) =>
    request<MarketingPostType[]>(`/api/v1/marketing/post-types?onlyActive=${onlyActive}`),

  createPostType: (payload: MarketingPostTypeRequest) =>
    request<MarketingPostType>("/api/v1/marketing/post-types", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updatePostType: (code: string, payload: MarketingPostTypeRequest) =>
    request<MarketingPostType>(`/api/v1/marketing/post-types/${encodeURIComponent(code)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  deletePostType: (code: string) =>
    request<void>(`/api/v1/marketing/post-types/${encodeURIComponent(code)}`, {
      method: "DELETE",
    }),

  // Bases / Modelos de Post
  listTemplates: (postType?: PostType) =>
    request<MarketingTemplate[]>(
      postType ? `/api/v1/marketing/templates?postType=${postType}` : "/api/v1/marketing/templates"
    ),

  createTemplate: (payload: MarketingTemplateRequest) =>
    request<MarketingTemplate>("/api/v1/marketing/templates", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateTemplate: (id: string, payload: MarketingTemplateRequest) =>
    request<MarketingTemplate>(`/api/v1/marketing/templates/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  duplicateTemplate: (id: string, newName: string) =>
    request<MarketingTemplate>(`/api/v1/marketing/templates/${id}/duplicate`, {
      method: "POST",
      body: JSON.stringify({ newName }),
    }),

  setDefaultTemplate: (id: string) =>
    request<MarketingTemplate>(`/api/v1/marketing/templates/${id}/set-default`, {
      method: "POST",
    }),

  deleteTemplate: (id: string) =>
    request<void>(`/api/v1/marketing/templates/${id}`, {
      method: "DELETE",
    }),

  // Biblioteca de Elementos
  listElements: (params?: { category?: ElementCategory; kind?: ElementKind; onlyActive?: boolean }) => {
    const query = new URLSearchParams();
    if (params?.category) query.set("category", params.category);
    if (params?.kind) query.set("kind", params.kind);
    if (params?.onlyActive) query.set("onlyActive", "true");
    const suffix = query.toString() ? `?${query.toString()}` : "";
    return request<MarketingElement[]>(`/api/v1/marketing/elements${suffix}`);
  },

  createElement: (payload: MarketingElementRequest) =>
    request<MarketingElement>("/api/v1/marketing/elements", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateElement: (id: string, payload: MarketingElementRequest) =>
    request<MarketingElement>(`/api/v1/marketing/elements/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  deactivateElement: (id: string) =>
    request<void>(`/api/v1/marketing/elements/${id}`, {
      method: "DELETE",
    }),

  // Upload seguro de imagens PNG / JPG / WEBP
  uploadImage: async (file: File): Promise<UploadedImageInfo> => {
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch(`${API_BASE}/api/v1/marketing/uploads`, {
      method: "POST",
      body: formData,
    });
    if (!res.ok) {
      let msg = `Falha ao enviar imagem (${res.status})`;
      try {
        const data = await res.json();
        if (data?.error) msg = data.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    const uploaded = (await res.json()) as UploadedImageInfo;
    return normalizeApiAssetUrls(uploaded);
  },

  // Agenda Semanal
  getWeeklySchedule: (unitId: string, weekStartDate: string) =>
    request<WeeklyScheduleArtData>(
      `/api/v1/marketing/weekly-schedules?unitId=${encodeURIComponent(unitId)}&weekStartDate=${encodeURIComponent(weekStartDate)}`
    ),

  getBatchForWeek: (weekStartDate: string) =>
    request<WeeklyScheduleArtData[]>(
      `/api/v1/marketing/weekly-schedules/batch?weekStartDate=${encodeURIComponent(weekStartDate)}`
    ),

  listSavedWeeks: (unitId: string) =>
    request<string[]>(`/api/v1/marketing/weekly-schedules/history?unitId=${encodeURIComponent(unitId)}`),

  saveWeeklySchedule: (payload: SaveWeeklyScheduleRequest) =>
    request<WeeklyScheduleArtData>("/api/v1/marketing/weekly-schedules", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  copyPreviousWeek: (unitId: string, targetWeekStartDate: string) =>
    request<WeeklyScheduleArtData>("/api/v1/marketing/weekly-schedules/copy-previous", {
      method: "POST",
      body: JSON.stringify({ unitId, targetWeekStartDate }),
    }),
};
