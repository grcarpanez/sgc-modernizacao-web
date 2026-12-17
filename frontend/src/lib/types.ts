export type PostType = string;

export interface MarketingPostType {
  code: string;
  name: string;
  description: string | null;
  icon: string;
  supportsCarousel: boolean;
  isSystem: boolean;
  sortOrder: number;
  active: boolean;
}

export interface MarketingPostTypeRequest {
  code?: string;
  name: string;
  description?: string | null;
  icon?: string;
  supportsCarousel?: boolean;
  sortOrder?: number;
  active?: boolean;
}
export type ServiceItemType = "CONSULTA" | "EXAME" | "SERVICO";
export type FeedAspect = "PORTRAIT_3_4" | "PORTRAIT_4_5";
export type SplitMode = "AUTO" | "SINGLE" | "SPLIT_2";
export type StoryLayoutMode = "AUTO" | "ONE_COLUMN" | "TWO_COLUMNS";
export type PublishStatus = "DRAFT" | "SCHEDULED" | "PUBLISHED" | "FAILED";
export type ArtChannel = "FEED" | "STORY";

export interface UnitContact {
  number: string;
  isWhatsapp: boolean;
}

export interface MarketingTemplate {
  id: string;
  code: string;
  name: string;
  postType: PostType;
  primaryColor: string;
  secondaryColor: string;
  whatsappColor: string;
  titleShadowColor: string;
  textColor: string;
  backgroundColor: string;
  titleLine1: string;
  titleLine2: string;
  footerCtaText: string;
  backgroundImageFeedUrl: string | null;
  backgroundImageStoryUrl: string | null;
  feedLayoutJson: string | null;
  storyLayoutJson: string | null;
  isDefault: boolean;
  active: boolean;
}

export interface MarketingTemplateRequest {
  code: string;
  name: string;
  postType: PostType;
  primaryColor: string;
  secondaryColor: string;
  whatsappColor: string;
  titleShadowColor: string;
  textColor: string;
  backgroundColor: string;
  titleLine1: string;
  titleLine2: string;
  footerCtaText: string;
  backgroundImageFeedUrl?: string | null;
  backgroundImageStoryUrl?: string | null;
  feedLayoutJson?: string | null;
  storyLayoutJson?: string | null;
  isDefault: boolean;
  active: boolean;
}

export interface MarketingUnit {
  id: string;
  legacyUnitCode: number | null;
  name: string;
  shortName: string;
  cnpj: string | null;
  displayAddress: string;
  googleMapsUrl: string | null;
  contacts: UnitContact[];
  defaultTemplateId: string | null;
  instagramBusinessAccountId: string | null;
  active: boolean;
}

export interface MarketingUnitRequest {
  legacyUnitCode?: number | null;
  name: string;
  shortName: string;
  cnpj?: string | null;
  displayAddress: string;
  googleMapsUrl?: string | null;
  contacts: UnitContact[];
  defaultTemplateId?: string | null;
  instagramBusinessAccountId?: string | null;
  active?: boolean;
}

export interface MarketingProfessional {
  id: string;
  itemType: ServiceItemType;
  displayName: string;
  defaultSpecialty: string;
  crm: string | null;
  photoUrl: string | null;
  unitIds: string[];
  active: boolean;
}

export interface MarketingProfessionalRequest {
  itemType: ServiceItemType;
  displayName: string;
  defaultSpecialty: string;
  crm?: string | null;
  photoUrl?: string | null;
  unitIds: string[];
  active?: boolean;
}

export interface ScheduleItem {
  id: string | null;
  professionalId: string | null;
  itemType?: ServiceItemType;
  specialty: string;
  professionalName: string;
  crm?: string | null;
  photoUrl?: string | null;
  sortOrder: number;
}

export interface DaySchedule {
  dayOfWeek: number; // 1 = Segunda ... 6 = Sábado
  weekday: string;
  date: string; // YYYY-MM-DD
  dateLabel: string; // DD/MM
  items: ScheduleItem[];
}

export interface WeeklyScheduleArtData {
  weekId: string | null;
  unit: MarketingUnit;
  template: MarketingTemplate;
  weekStartDate: string; // YYYY-MM-DD (Segunda)
  hideEmptyDays: boolean;
  feedAspect: FeedAspect;
  splitMode: SplitMode;
  storyLayoutMode: StoryLayoutMode;
  caption: string | null;
  generatedCaption: string;
  scheduledAt: string | null;
  publishedImageUrl: string | null;
  publishStatus: PublishStatus;
  days: DaySchedule[];
}

export interface SaveWeeklyScheduleRequest {
  unitId: string;
  weekStartDate: string;
  templateId?: string | null;
  hideEmptyDays: boolean;
  feedAspect: FeedAspect;
  splitMode: SplitMode;
  storyLayoutMode: StoryLayoutMode;
  caption?: string | null;
  publishStatus?: PublishStatus;
  entries: {
    dayOfWeek: number;
    professionalId: string | null;
    professionalDisplayName: string;
    specialtyDisplayName: string;
    sortOrder: number;
  }[];
}
