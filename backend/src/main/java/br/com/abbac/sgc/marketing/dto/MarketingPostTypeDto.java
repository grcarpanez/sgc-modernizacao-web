package br.com.abbac.sgc.marketing.dto;

public record MarketingPostTypeDto(
        String code,
        String name,
        String description,
        String icon,
        boolean supportsCarousel,
        boolean isSystem,
        int sortOrder,
        boolean active
) {
}
