package br.com.abbac.sgc.marketing.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record MarketingPostTypeRequest(
        String code,
        @NotBlank(message = "Nome do tipo de post é obrigatório")
        @Size(max = 80, message = "Nome do tipo deve ter no máximo 80 caracteres")
        String name,
        @Size(max = 240, message = "Descrição deve ter no máximo 240 caracteres")
        String description,
        String icon,
        Boolean supportsCarousel,
        Integer sortOrder,
        Boolean active
) {
}
