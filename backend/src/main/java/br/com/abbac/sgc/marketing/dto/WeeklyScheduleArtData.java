package br.com.abbac.sgc.marketing.dto;

import br.com.abbac.sgc.marketing.model.FeedAspect;
import br.com.abbac.sgc.marketing.model.PublishStatus;
import br.com.abbac.sgc.marketing.model.ServiceItemType;
import br.com.abbac.sgc.marketing.model.SplitMode;
import br.com.abbac.sgc.marketing.model.StoryLayoutMode;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/**
 * Contrato padronizado entregue pela camada adaptadora ({@code AgendaDataProvider})
 * para o editor e o motor de renderização de artes (Feed 1080x1440 / Story 1080x1920).
 *
 * Quando os cadastros definitivos do SGC (core.unidades, rede.profissionais, rede.subcategorias)
 * estiverem prontos, apenas a implementação de {@code AgendaDataProvider} será trocada,
 * mantendo este DTO 100% intacto.
 */
public record WeeklyScheduleArtData(
        UUID weekId,
        MarketingUnitDto unit,
        MarketingTemplateDto template,
        LocalDate weekStartDate,
        boolean hideEmptyDays,
        FeedAspect feedAspect,
        SplitMode splitMode,
        StoryLayoutMode storyLayoutMode,
        String caption,
        String generatedCaption,
        OffsetDateTime scheduledAt,
        String publishedImageUrl,
        PublishStatus publishStatus,
        List<DayScheduleDto> days
) {
    public record DayScheduleDto(
            short dayOfWeek,
            String weekday,
            LocalDate date,
            String dateLabel,
            List<ScheduleItemDto> items
    ) {
    }

    public record ScheduleItemDto(
            UUID id,
            UUID professionalId,
            ServiceItemType itemType,
            String specialty,
            String professionalName,
            String crm,
            String photoUrl,
            int sortOrder
    ) {
    }
}
