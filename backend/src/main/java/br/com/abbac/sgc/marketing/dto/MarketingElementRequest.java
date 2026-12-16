package br.com.abbac.sgc.marketing.dto;

import br.com.abbac.sgc.marketing.model.ElementCategory;
import br.com.abbac.sgc.marketing.model.ElementKind;
import br.com.abbac.sgc.marketing.model.ElementSourceType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record MarketingElementRequest(
        @NotBlank(message = "Nome do elemento é obrigatório")
        String name,
        @NotNull(message = "Categoria do elemento é obrigatória")
        ElementCategory category,
        @NotNull(message = "Tipo do elemento (Decorativo ou Card com Texto) é obrigatório")
        ElementKind elementKind,
        @NotNull(message = "Origem visual é obrigatória")
        ElementSourceType sourceType,
        String svgContent,
        String imageUrl,
        String defaultColor,
        String secondaryColor,
        Integer defaultWidth,
        Integer defaultHeight,
        String textSlotsJson,
        Boolean active
) {
}
