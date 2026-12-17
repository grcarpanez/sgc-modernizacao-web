package br.com.abbac.sgc.marketing.service;

import br.com.abbac.sgc.marketing.dto.MarketingPostTypeDto;
import br.com.abbac.sgc.marketing.dto.MarketingPostTypeRequest;
import br.com.abbac.sgc.marketing.model.TmpMarketingPostType;
import br.com.abbac.sgc.marketing.repository.TmpMarketingPostTypeRepository;
import br.com.abbac.sgc.marketing.repository.TmpMarketingTemplateRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.util.List;
import java.util.NoSuchElementException;

@Service
public class MarketingPostTypeService {

    public static final String AGENDA_SEMANAL_CODE = "AGENDA_SEMANAL";

    private final TmpMarketingPostTypeRepository postTypeRepository;
    private final TmpMarketingTemplateRepository templateRepository;

    public MarketingPostTypeService(
            TmpMarketingPostTypeRepository postTypeRepository,
            TmpMarketingTemplateRepository templateRepository
    ) {
        this.postTypeRepository = postTypeRepository;
        this.templateRepository = templateRepository;
    }

    @Transactional(readOnly = true)
    public List<MarketingPostTypeDto> listAll(boolean onlyActive) {
        List<TmpMarketingPostType> list = onlyActive
                ? postTypeRepository.findByActiveTrueOrderBySortOrderAscNameAsc()
                : postTypeRepository.findAllByOrderBySortOrderAscNameAsc();
        return list.stream().map(this::toDto).toList();
    }

    @Transactional(readOnly = true)
    public String requireValidCode(String rawCode) {
        if (rawCode == null || rawCode.isBlank()) {
            throw new IllegalArgumentException("Tipo de post é obrigatório.");
        }
        String normalized = normalizeCode(rawCode);
        if (!postTypeRepository.existsById(normalized)) {
            throw new IllegalArgumentException("Tipo de post não encontrado: " + normalized);
        }
        return normalized;
    }

    @Transactional
    public MarketingPostTypeDto create(MarketingPostTypeRequest request) {
        String trimmedName = request.name().trim();
        String baseCode = (request.code() != null && !request.code().isBlank())
                ? normalizeCode(request.code())
                : normalizeCode(trimmedName);
        if (baseCode.length() > 36) {
            baseCode = baseCode.substring(0, 36);
        }
        String code = baseCode;
        if (request.code() != null && !request.code().isBlank()) {
            if (postTypeRepository.existsById(code)) {
                throw new IllegalArgumentException("Já existe um tipo de post com o código: " + code);
            }
        } else {
            int suffix = 2;
            while (postTypeRepository.existsById(code)) {
                code = baseCode + "_" + suffix++;
            }
        }

        // Impede duplicar nomes iguais ignorando acentos/maiúsculas
        String targetNorm = normalizeKey(trimmedName);
        boolean dupName = postTypeRepository.findAll().stream()
                .anyMatch(pt -> normalizeKey(pt.getName()).equals(targetNorm));
        if (dupName) {
            throw new IllegalArgumentException("Já existe um tipo de post chamado \"" + trimmedName + "\".");
        }

        TmpMarketingPostType entity = new TmpMarketingPostType();
        entity.setCode(code);
        entity.setName(trimmedName);
        entity.setDescription(blankToNull(request.description()));
        entity.setIcon(sanitizeIcon(request.icon()));
        entity.setSupportsCarousel(request.supportsCarousel() == null || request.supportsCarousel());
        entity.setSystem(false);
        entity.setSortOrder(request.sortOrder() != null ? request.sortOrder() : 100);
        entity.setActive(request.active() == null || request.active());
        return toDto(postTypeRepository.save(entity));
    }

    @Transactional
    public MarketingPostTypeDto update(String rawCode, MarketingPostTypeRequest request) {
        String code = normalizeCode(rawCode);
        TmpMarketingPostType entity = postTypeRepository.findById(code)
                .orElseThrow(() -> new NoSuchElementException("Tipo de post não encontrado."));

        String trimmedName = request.name().trim();
        String targetNorm = normalizeKey(trimmedName);
        boolean dupName = postTypeRepository.findAll().stream()
                .anyMatch(pt -> !pt.getCode().equals(code) && normalizeKey(pt.getName()).equals(targetNorm));
        if (dupName) {
            throw new IllegalArgumentException("Já existe outro tipo de post chamado \"" + trimmedName + "\".");
        }

        entity.setName(trimmedName);
        entity.setDescription(blankToNull(request.description()));
        if (request.icon() != null && !request.icon().isBlank()) {
            entity.setIcon(sanitizeIcon(request.icon()));
        }
        if (request.supportsCarousel() != null) {
            entity.setSupportsCarousel(request.supportsCarousel());
        }
        if (request.sortOrder() != null) {
            entity.setSortOrder(request.sortOrder());
        }
        if (request.active() != null) {
            if (entity.isSystem() && !request.active()) {
                throw new IllegalArgumentException("O tipo principal do sistema não pode ser desativado.");
            }
            entity.setActive(request.active());
        }
        return toDto(postTypeRepository.save(entity));
    }

    @Transactional
    public void delete(String rawCode) {
        String code = normalizeCode(rawCode);
        TmpMarketingPostType entity = postTypeRepository.findById(code)
                .orElseThrow(() -> new NoSuchElementException("Tipo de post não encontrado."));
        if (entity.isSystem()) {
            throw new IllegalArgumentException("O tipo \"" + entity.getName() + "\" faz parte do núcleo do sistema e não pode ser excluído.");
        }
        long linkedTemplates = templateRepository.countByPostType(code);
        if (linkedTemplates > 0) {
            throw new IllegalArgumentException(
                    "Não é possível excluir \"" + entity.getName() + "\" porque existem " + linkedTemplates +
                            " base(s) cadastrada(s) neste tipo. Exclua ou mova essas bases primeiro."
            );
        }
        postTypeRepository.delete(entity);
    }

    public MarketingPostTypeDto toDto(TmpMarketingPostType e) {
        return new MarketingPostTypeDto(
                e.getCode(),
                e.getName(),
                e.getDescription(),
                e.getIcon(),
                e.isSupportsCarousel(),
                e.isSystem(),
                e.getSortOrder(),
                e.isActive()
        );
    }

    public static String normalizeCode(String raw) {
        String normalized = Normalizer.normalize(raw.trim(), Normalizer.Form.NFD)
                .replaceAll("\\p{InCombiningDiacriticalMarks}+", "")
                .toUpperCase()
                .replaceAll("[^A-Z0-9]+", "_")
                .replaceAll("^_+|_+$", "");
        return normalized.isBlank() ? "TIPO_" + System.currentTimeMillis() : normalized;
    }

    private String normalizeKey(String raw) {
        return Normalizer.normalize(raw.trim().replaceAll("\\s+", " "), Normalizer.Form.NFD)
                .replaceAll("\\p{InCombiningDiacriticalMarks}+", "")
                .toLowerCase();
    }

    private String sanitizeIcon(String icon) {
        if (icon == null || icon.isBlank()) return "sparkles";
        return icon.trim().toLowerCase();
    }

    private String blankToNull(String value) {
        return (value == null || value.isBlank()) ? null : value.trim();
    }
}
