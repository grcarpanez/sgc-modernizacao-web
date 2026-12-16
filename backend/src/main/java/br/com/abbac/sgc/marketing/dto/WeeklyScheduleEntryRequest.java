package br.com.abbac.sgc.marketing.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import java.util.UUID;

public record WeeklyScheduleEntryRequest(
        @Min(value = 1, message = "Dia da semana deve ser entre 1 (Segunda) e 6 (Sábado)")
        @Max(value = 6, message = "Dia da semana deve ser entre 1 (Segunda) e 6 (Sábado)")
        short dayOfWeek,
        UUID professionalId,
        String professionalDisplayName,
        @NotBlank(message = "Especialidade, exame ou serviço na arte é obrigatório")
        String specialtyDisplayName,
        Integer sortOrder
) {
}
