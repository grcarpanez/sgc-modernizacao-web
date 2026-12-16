package br.com.abbac.sgc.marketing.dto;

import br.com.abbac.sgc.marketing.model.ElementCategory;
import br.com.abbac.sgc.marketing.model.ElementKind;
import br.com.abbac.sgc.marketing.model.ElementSourceType;

import java.util.UUID;

public record MarketingElementDto(
        UUID id,
        String name,
        ElementCategory category,
        ElementKind elementKind,
        ElementSourceType sourceType,
        String svgContent,
        String imageUrl,
        String defaultColor,
        String secondaryColor,
        int defaultWidth,
        int defaultHeight,
        String textSlotsJson,
        boolean active
) {
}
