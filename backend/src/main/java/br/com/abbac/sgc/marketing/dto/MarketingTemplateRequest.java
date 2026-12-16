package br.com.abbac.sgc.marketing.dto;

import br.com.abbac.sgc.marketing.model.PostType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record MarketingTemplateRequest(
        @NotBlank(message = "Código do modelo é obrigatório")
        String code,
        @NotBlank(message = "Nome do modelo é obrigatório")
        String name,
        @NotNull(message = "Tipo de post é obrigatório")
        PostType postType,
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
