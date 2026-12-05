package br.com.abbac.sgc.marketing.dto;

import java.util.List;
import java.util.UUID;

public record MarketingUnitDto(
        UUID id,
        Integer legacyUnitCode,
        String name,
        String shortName,
        String cnpj,
        String displayAddress,
        String googleMapsUrl,
        List<UnitContactDto> contacts,
        UUID defaultTemplateId,
        String instagramBusinessAccountId,
        boolean active
) {
}
