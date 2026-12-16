package br.com.abbac.sgc.marketing.dto;

import br.com.abbac.sgc.marketing.model.ServiceItemType;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.UUID;

public record MarketingProfessionalRequest(
        ServiceItemType itemType,
        String displayName,
        @NotBlank(message = "Especialidade, exame ou serviço é obrigatório")
        String defaultSpecialty,
        String crm,
        String photoUrl,
        List<UUID> unitIds,
        Boolean active
) {
}
