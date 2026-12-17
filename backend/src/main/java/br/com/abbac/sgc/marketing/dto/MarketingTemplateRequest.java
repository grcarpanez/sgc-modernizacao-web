package br.com.abbac.sgc.marketing.dto;

import jakarta.validation.constraints.NotBlank;

public record MarketingTemplateRequest(
        @NotBlank(message = "Código do modelo é obrigatório")
        String code,
        @NotBlank(message = "Nome do modelo é obrigatório")
        String name,
        @NotBlank(message = "Tipo de post é obrigatório")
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
