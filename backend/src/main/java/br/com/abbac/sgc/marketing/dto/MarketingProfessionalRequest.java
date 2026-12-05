package br.com.abbac.sgc.marketing.dto;

import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.UUID;

public record MarketingProfessionalRequest(
        @NotBlank(message = "Nome de exibição do profissional é obrigatório")
        String displayName,
        @NotBlank(message = "Especialidade padrão é obrigatória")
        String defaultSpecialty,
        List<UUID> unitIds,
        Boolean active
) {
}
