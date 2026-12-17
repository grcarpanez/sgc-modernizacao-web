package br.com.abbac.sgc.marketing.dto;

import java.util.UUID;

public record MarketingTemplateDto(
        UUID id,
        String code,
        String name,
        String postType,
        String primaryColor,
        String secondaryColor,
        String whatsappColor,
        String titleShadowColor,
        String textColor,
        String backgroundColor,
        String titleLine1,
        String titleLine2,
        String footerCtaText,
        String backgroundImageFeedUrl,
        String backgroundImageStoryUrl,
        String feedLayoutJson,
        String storyLayoutJson,
        boolean isDefault,
        boolean active
) {
}
