package br.com.abbac.sgc.marketing.service;

import br.com.abbac.sgc.marketing.dto.MarketingTemplateDto;
import br.com.abbac.sgc.marketing.dto.MarketingTemplateRequest;
import br.com.abbac.sgc.marketing.model.TmpMarketingTemplate;
import br.com.abbac.sgc.marketing.repository.TmpMarketingTemplateRepository;
import br.com.abbac.sgc.marketing.repository.TmpMarketingUnitRepository;
import br.com.abbac.sgc.marketing.repository.TmpMarketingWeekRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.UUID;

@Service
public class MarketingTemplateService {

    private final TmpMarketingTemplateRepository templateRepository;
    private final TmpMarketingUnitRepository unitRepository;
    private final TmpMarketingWeekRepository weekRepository;
    private final MarketingPostTypeService postTypeService;

    public MarketingTemplateService(
            TmpMarketingTemplateRepository templateRepository,
            TmpMarketingUnitRepository unitRepository,
            TmpMarketingWeekRepository weekRepository,
            MarketingPostTypeService postTypeService
    ) {
        this.templateRepository = templateRepository;
        this.unitRepository = unitRepository;
        this.weekRepository = weekRepository;
        this.postTypeService = postTypeService;
    }

    @Transactional(readOnly = true)
    public List<MarketingTemplateDto> listAll(String postType) {
        List<TmpMarketingTemplate> list = (postType != null && !postType.isBlank())
                ? templateRepository.findByPostTypeAndActiveTrueOrderByIsDefaultDescNameAsc(
                        MarketingPostTypeService.normalizeCode(postType))
                : templateRepository.findAllByOrderByPostTypeAscIsDefaultDescNameAsc();
        return list.stream().map(this::toDto).toList();
    }

    @Transactional(readOnly = true)
    public TmpMarketingTemplate getEntityOrDefault(UUID templateId) {
        if (templateId != null) {
            return templateRepository.findById(templateId)
                    .orElseThrow(() -> new NoSuchElementException("Modelo de arte não encontrado."));
        }
        return getDefaultForPostType(MarketingPostTypeService.AGENDA_SEMANAL_CODE);
    }

    @Transactional(readOnly = true)
    public TmpMarketingTemplate getDefaultForPostType(String postType) {
        String normalized = MarketingPostTypeService.normalizeCode(postType);
        return templateRepository.findFirstByPostTypeAndIsDefaultTrueAndActiveTrue(normalized)
                .or(() -> templateRepository.findFirstByPostTypeAndActiveTrueOrderByNameAsc(normalized))
                .or(templateRepository::findFirstByIsDefaultTrueAndActiveTrue)
                .orElseGet(() -> templateRepository.findAll().stream()
                        .findFirst()
                        .orElseThrow(() -> new NoSuchElementException("Nenhum modelo de arte cadastrado.")));
    }

    @Transactional
    public MarketingTemplateDto create(MarketingTemplateRequest request) {
        String validPostType = postTypeService.requireValidCode(request.postType());
        String code = normalizeCode(request.code());
        templateRepository.findByCode(code).ifPresent(existing -> {
            throw new IllegalArgumentException("Já existe uma base cadastrada com o código: " + code);
        });
        if (request.isDefault()) {
            templateRepository.clearDefaultByPostType(validPostType);
        }
        TmpMarketingTemplate entity = new TmpMarketingTemplate();
        applyRequest(entity, request, code, validPostType);
        return toDto(templateRepository.save(entity));
    }

    @Transactional
    public MarketingTemplateDto update(UUID id, MarketingTemplateRequest request) {
        String validPostType = postTypeService.requireValidCode(request.postType());
        if (!templateRepository.existsById(id)) {
            throw new NoSuchElementException("Modelo de arte não encontrado.");
        }
        if (request.isDefault()) {
            templateRepository.clearDefaultByPostType(validPostType);
        }
        TmpMarketingTemplate entity = templateRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Modelo de arte não encontrado."));
        String code = normalizeCode(request.code());
        applyRequest(entity, request, code, validPostType);
        return toDto(templateRepository.save(entity));
    }

    @Transactional
    public MarketingTemplateDto setAsDefault(UUID id) {
        TmpMarketingTemplate existing = templateRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Base de arte não encontrada."));
        if (!existing.isActive()) {
            throw new IllegalArgumentException("Ative esta base antes de marcá-la como padrão.");
        }
        if (existing.isDefault()) {
            return toDto(existing);
        }
        String postType = existing.getPostType();
        templateRepository.clearDefaultByPostType(postType);
        TmpMarketingTemplate managed = templateRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Base de arte não encontrada."));
        managed.setDefault(true);
        return toDto(templateRepository.save(managed));
    }

    @Transactional
    public void delete(UUID id) {
        TmpMarketingTemplate entity = templateRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Base de arte não encontrada."));
        if (entity.isDefault()) {
            throw new IllegalArgumentException(
                    "A base padrão não pode ser excluída. Defina outra base deste tipo como padrão antes de excluí-la."
            );
        }
        unitRepository.clearDefaultTemplate(id);
        weekRepository.clearTemplate(id);
        templateRepository.deleteById(id);
    }

    @Transactional
    public MarketingTemplateDto duplicate(UUID id, String newName) {
        TmpMarketingTemplate source = templateRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Base de origem não encontrada."));
        String trimmedName = newName.trim();
        String baseCode = normalizeCode(trimmedName);
        if (baseCode.length() > 46) {
            baseCode = baseCode.substring(0, 46);
        }
        String uniqueCode = baseCode;
        int suffix = 2;
        while (templateRepository.findByCode(uniqueCode).isPresent()) {
            uniqueCode = baseCode + "_" + suffix++;
        }

        TmpMarketingTemplate copy = new TmpMarketingTemplate();
        copy.setCode(uniqueCode);
        copy.setName(trimmedName);
        copy.setPostType(source.getPostType());
        copy.setPrimaryColor(source.getPrimaryColor());
        copy.setSecondaryColor(source.getSecondaryColor());
        copy.setWhatsappColor(source.getWhatsappColor());
        copy.setTitleShadowColor(source.getTitleShadowColor());
        copy.setTextColor(source.getTextColor());
        copy.setBackgroundColor(source.getBackgroundColor());
        copy.setTitleLine1(source.getTitleLine1());
        copy.setTitleLine2(source.getTitleLine2());
        copy.setFooterCtaText(source.getFooterCtaText());
        copy.setBackgroundImageFeedUrl(source.getBackgroundImageFeedUrl());
        copy.setBackgroundImageStoryUrl(source.getBackgroundImageStoryUrl());
        copy.setFeedLayoutJson(source.getFeedLayoutJson());
        copy.setStoryLayoutJson(source.getStoryLayoutJson());
        copy.setDefault(false);
        copy.setActive(true);
        return toDto(templateRepository.save(copy));
    }

    private void applyRequest(TmpMarketingTemplate entity, MarketingTemplateRequest request, String code, String validPostType) {
        entity.setCode(code);
        entity.setName(request.name().trim());
        entity.setPostType(validPostType);
        if (request.primaryColor() != null && !request.primaryColor().isBlank()) entity.setPrimaryColor(request.primaryColor().trim());
        if (request.secondaryColor() != null && !request.secondaryColor().isBlank()) entity.setSecondaryColor(request.secondaryColor().trim());
        if (request.whatsappColor() != null && !request.whatsappColor().isBlank()) entity.setWhatsappColor(request.whatsappColor().trim());
        if (request.titleShadowColor() != null && !request.titleShadowColor().isBlank()) entity.setTitleShadowColor(request.titleShadowColor().trim());
        if (request.textColor() != null && !request.textColor().isBlank()) entity.setTextColor(request.textColor().trim());
        if (request.backgroundColor() != null && !request.backgroundColor().isBlank()) entity.setBackgroundColor(request.backgroundColor().trim());
        if (request.titleLine1() != null) entity.setTitleLine1(request.titleLine1().trim());
        if (request.titleLine2() != null) entity.setTitleLine2(request.titleLine2().trim());
        if (request.footerCtaText() != null) entity.setFooterCtaText(request.footerCtaText().trim());
        String feedBg = blankToNull(request.backgroundImageFeedUrl());
        String storyBg = blankToNull(request.backgroundImageStoryUrl());
        if ((feedBg != null) != (storyBg != null)) {
            throw new IllegalArgumentException(
                    "Para evitar faixas brancas, informe as duas artes de fundo (Feed 1080x1350 e Story 1080x1920) ou deixe ambas sem imagem."
            );
        }
        entity.setBackgroundImageFeedUrl(feedBg);
        entity.setBackgroundImageStoryUrl(storyBg);
        if (request.feedLayoutJson() != null) {
            entity.setFeedLayoutJson(blankToNull(request.feedLayoutJson()));
        }
        if (request.storyLayoutJson() != null) {
            entity.setStoryLayoutJson(blankToNull(request.storyLayoutJson()));
        }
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
                e.getFeedLayoutJson(),
                e.getStoryLayoutJson(),
                e.isDefault(),
                e.isActive()
        );
    }

    private String normalizeCode(String raw) {
        String normalized = Normalizer.normalize(raw.trim(), Normalizer.Form.NFD)
                .replaceAll("\\p{InCombiningDiacriticalMarks}+", "")
                .toUpperCase()
                .replaceAll("[^A-Z0-9]+", "_")
                .replaceAll("^_+|_+$", "");
        return normalized.isBlank() ? "BASE_" + System.currentTimeMillis() : normalized;
    }

    private String blankToNull(String value) {
        return (value == null || value.isBlank()) ? null : value.trim();
    }
}
