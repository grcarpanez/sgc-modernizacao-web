import type {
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

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").replace(/\/$/, "");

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

  return res.json() as Promise<T>;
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
