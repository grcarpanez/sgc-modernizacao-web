package br.com.abbac.sgc.marketing.service;

import br.com.abbac.sgc.marketing.dto.MarketingElementDto;
import br.com.abbac.sgc.marketing.dto.MarketingElementRequest;
import br.com.abbac.sgc.marketing.model.ElementCategory;
import br.com.abbac.sgc.marketing.model.ElementKind;
import br.com.abbac.sgc.marketing.model.TmpMarketingElement;
import br.com.abbac.sgc.marketing.repository.TmpMarketingElementRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.NoSuchElementException;
import java.util.UUID;

@Service
public class MarketingElementService {

    private final TmpMarketingElementRepository elementRepository;

    public MarketingElementService(TmpMarketingElementRepository elementRepository) {
        this.elementRepository = elementRepository;
    }

    @Transactional(readOnly = true)
    public List<MarketingElementDto> listAll(ElementCategory category, ElementKind kind, boolean onlyActive) {
        List<TmpMarketingElement> list;
        if (category != null) {
            list = elementRepository.findByActiveTrueAndCategoryOrderByNameAsc(category);
        } else if (kind != null) {
            list = elementRepository.findByActiveTrueAndElementKindOrderByNameAsc(kind);
        } else if (onlyActive) {
            list = elementRepository.findByActiveTrueOrderByElementKindDescCategoryAscNameAsc();
        } else {
            list = elementRepository.findAllByOrderByActiveDescElementKindDescCategoryAscNameAsc();
        }
        return list.stream().map(this::toDto).toList();
    }

    @Transactional
    public MarketingElementDto create(MarketingElementRequest request) {
        TmpMarketingElement entity = new TmpMarketingElement();
        applyRequest(entity, request);
        return toDto(elementRepository.save(entity));
    }

    @Transactional
    public MarketingElementDto update(UUID id, MarketingElementRequest request) {
        TmpMarketingElement entity = elementRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Elemento não encontrado na biblioteca."));
        applyRequest(entity, request);
        return toDto(elementRepository.save(entity));
    }

    @Transactional
    public void deactivate(UUID id) {
        TmpMarketingElement entity = elementRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Elemento não encontrado na biblioteca."));
        entity.setActive(false);
        elementRepository.save(entity);
    }

    private void applyRequest(TmpMarketingElement entity, MarketingElementRequest req) {
        entity.setName(req.name().trim());
        entity.setCategory(req.category());
        entity.setElementKind(req.elementKind());
        entity.setSourceType(req.sourceType());
        entity.setSvgContent(blankToNull(req.svgContent()));
        entity.setImageUrl(blankToNull(req.imageUrl()));
        if (req.defaultColor() != null && !req.defaultColor().isBlank()) {
            entity.setDefaultColor(req.defaultColor().trim());
        }
        entity.setSecondaryColor(blankToNull(req.secondaryColor()));
        if (req.defaultWidth() != null && req.defaultWidth() > 10) {
            entity.setDefaultWidth(req.defaultWidth());
        }
        if (req.defaultHeight() != null && req.defaultHeight() > 10) {
            entity.setDefaultHeight(req.defaultHeight());
        }
        entity.setTextSlotsJson(
                req.textSlotsJson() != null && !req.textSlotsJson().isBlank()
                        ? req.textSlotsJson().trim()
                        : "[]"
        );
        entity.setActive(req.active() == null || req.active());
    }

    public MarketingElementDto toDto(TmpMarketingElement e) {
        return new MarketingElementDto(
                e.getId(),
                e.getName(),
                e.getCategory(),
                e.getElementKind(),
                e.getSourceType(),
                e.getSvgContent(),
                e.getImageUrl(),
                e.getDefaultColor(),
                e.getSecondaryColor(),
                e.getDefaultWidth(),
                e.getDefaultHeight(),
                e.getTextSlotsJson(),
                e.isActive()
        );
    }

    private String blankToNull(String value) {
        return (value == null || value.isBlank()) ? null : value.trim();
    }
}
