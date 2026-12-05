package br.com.abbac.sgc.marketing.dto;

import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.util.UUID;

public record CopyPreviousWeekRequest(
        @NotNull(message = "Unidade é obrigatória")
        UUID unitId,
        @NotNull(message = "Data da segunda-feira de destino é obrigatória")
        LocalDate targetWeekStartDate
) {
}
