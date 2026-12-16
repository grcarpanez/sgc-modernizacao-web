package br.com.abbac.sgc.marketing.dto;

import br.com.abbac.sgc.marketing.model.ServiceItemType;
import java.util.List;
import java.util.UUID;

public record MarketingProfessionalDto(
        UUID id,
        ServiceItemType itemType,
        String displayName,
        String defaultSpecialty,
        String crm,
        String photoUrl,
        List<UUID> unitIds,
        boolean active
) {
}
