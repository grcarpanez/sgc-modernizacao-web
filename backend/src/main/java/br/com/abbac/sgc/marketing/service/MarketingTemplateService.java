package br.com.abbac.sgc.marketing.service;

import br.com.abbac.sgc.marketing.dto.MarketingTemplateDto;
import br.com.abbac.sgc.marketing.dto.MarketingTemplateRequest;
import br.com.abbac.sgc.marketing.model.PostType;
import br.com.abbac.sgc.marketing.model.TmpMarketingTemplate;
import br.com.abbac.sgc.marketing.repository.TmpMarketingTemplateRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.NoSuchElementException;
import java.util.UUID;

@Service
public class MarketingTemplateService {

    private final TmpMarketingTemplateRepository templateRepository;

    public MarketingTemplateService(TmpMarketingTemplateRepository templateRepository) {
        this.templateRepository = templateRepository;
    }

    @Transactional(readOnly = true)
    public List<MarketingTemplateDto> listAll(PostType postType) {
        List<TmpMarketingTemplate> list = (postType != null)
                ? templateRepository.findByPostTypeAndActiveTrueOrderByIsDefaultDescNameAsc(postType)
                : templateRepository.findAll();
        return list.stream().map(this::toDto).toList();
    }

    @Transactional(readOnly = true)
    public TmpMarketingTemplate getEntityOrDefault(UUID templateId) {
        if (templateId != null) {
            return templateRepository.findById(templateId)
                    .orElseThrow(() -> new NoSuchElementException("Modelo de arte não encontrado."));
        }
        return templateRepository.findFirstByIsDefaultTrueAndActiveTrue()
                .orElseGet(() -> templateRepository.findAll().stream()
                        .findFirst()
                        .orElseThrow(() -> new NoSuchElementException("Nenhum modelo de arte cadastrado.")));
    }

    @Transactional
    public MarketingTemplateDto create(MarketingTemplateRequest request) {
        templateRepository.findByCode(request.code().trim()).ifPresent(existing -> {
            throw new IllegalArgumentException("Já existe uma base cadastrada com o código: " + request.code());
        });
        TmpMarketingTemplate entity = new TmpMarketingTemplate();
        applyRequest(entity, request);
        return toDto(templateRepository.save(entity));
    }

    @Transactional
    public MarketingTemplateDto update(UUID id, MarketingTemplateRequest request) {
        TmpMarketingTemplate entity = templateRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Modelo de arte não encontrado."));
        applyRequest(entity, request);
        return toDto(templateRepository.save(entity));
    }

    private void applyRequest(TmpMarketingTemplate entity, MarketingTemplateRequest request) {
        entity.setCode(request.code().trim());
        entity.setName(request.name().trim());
        entity.setPostType(request.postType());
        if (request.primaryColor() != null && !request.primaryColor().isBlank()) entity.setPrimaryColor(request.primaryColor().trim());
        if (request.secondaryColor() != null && !request.secondaryColor().isBlank()) entity.setSecondaryColor(request.secondaryColor().trim());
        if (request.whatsappColor() != null && !request.whatsappColor().isBlank()) entity.setWhatsappColor(request.whatsappColor().trim());
        if (request.titleShadowColor() != null && !request.titleShadowColor().isBlank()) entity.setTitleShadowColor(request.titleShadowColor().trim());
        if (request.textColor() != null && !request.textColor().isBlank()) entity.setTextColor(request.textColor().trim());
        if (request.backgroundColor() != null && !request.backgroundColor().isBlank()) entity.setBackgroundColor(request.backgroundColor().trim());
        if (request.titleLine1() != null && !request.titleLine1().isBlank()) entity.setTitleLine1(request.titleLine1().trim());
        if (request.titleLine2() != null && !request.titleLine2().isBlank()) entity.setTitleLine2(request.titleLine2().trim());
        if (request.footerCtaText() != null && !request.footerCtaText().isBlank()) entity.setFooterCtaText(request.footerCtaText().trim());
        entity.setBackgroundImageFeedUrl(blankToNull(request.backgroundImageFeedUrl()));
        entity.setBackgroundImageStoryUrl(blankToNull(request.backgroundImageStoryUrl()));
        entity.setDefault(request.isDefault());
        entity.setActive(request.active());
    }

    public MarketingTemplateDto toDto(TmpMarketingTemplate e) {
        return new MarketingTemplateDto(
                e.getId(),
                e.getCode(),
                e.getName(),
                e.getPostType(),
                e.getPrimaryColor(),
                e.getSecondaryColor(),
                e.getWhatsappColor(),
                e.getTitleShadowColor(),
                e.getTextColor(),
                e.getBackgroundColor(),
                e.getTitleLine1(),
                e.getTitleLine2(),
                e.getFooterCtaText(),
                e.getBackgroundImageFeedUrl(),
                e.getBackgroundImageStoryUrl(),
                e.isDefault(),
                e.isActive()
        );
    }

    private String blankToNull(String value) {
        return (value == null || value.isBlank()) ? null : value.trim();
    }
}
