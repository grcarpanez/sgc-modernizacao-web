package br.com.abbac.sgc.marketing.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.UUID;

public record MarketingUnitRequest(
        Integer legacyUnitCode,
        @NotBlank(message = "Nome da unidade é obrigatório")
        String name,
        @NotBlank(message = "Nome curto da unidade é obrigatório")
        String shortName,
        String cnpj,
        @NotBlank(message = "Endereço de exibição na arte é obrigatório")
        String displayAddress,
        String googleMapsUrl,
        @Valid
        List<UnitContactDto> contacts,
        UUID defaultTemplateId,
        String instagramBusinessAccountId,
        Boolean active
) {
}
