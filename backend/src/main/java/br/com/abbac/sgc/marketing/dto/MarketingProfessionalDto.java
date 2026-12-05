package br.com.abbac.sgc.marketing.dto;

import java.util.List;
import java.util.UUID;

public record MarketingProfessionalDto(
        UUID id,
        String displayName,
        String defaultSpecialty,
        List<UUID> unitIds,
        boolean active
) {
}
