package br.com.abbac.sgc.marketing.dto;

import br.com.abbac.sgc.marketing.model.FeedAspect;
import br.com.abbac.sgc.marketing.model.PublishStatus;
import br.com.abbac.sgc.marketing.model.SplitMode;
import br.com.abbac.sgc.marketing.model.StoryLayoutMode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public record SaveWeeklyScheduleRequest(
        @NotNull(message = "Unidade é obrigatória")
        UUID unitId,
        @NotNull(message = "Data de início da semana é obrigatória")
        LocalDate weekStartDate,
        UUID templateId,
        Boolean hideEmptyDays,
        FeedAspect feedAspect,
        SplitMode splitMode,
        StoryLayoutMode storyLayoutMode,
        String caption,
        OffsetDateTime scheduledAt,
        String publishedImageUrl,
        PublishStatus publishStatus,
        @Valid
        List<WeeklyScheduleEntryRequest> entries
) {
}
