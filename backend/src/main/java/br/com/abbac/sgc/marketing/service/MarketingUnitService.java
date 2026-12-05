package br.com.abbac.sgc.marketing.service;

import br.com.abbac.sgc.marketing.dto.MarketingUnitDto;
import br.com.abbac.sgc.marketing.dto.MarketingUnitRequest;
import br.com.abbac.sgc.marketing.dto.UnitContactDto;
import br.com.abbac.sgc.marketing.model.TmpMarketingTemplate;
import br.com.abbac.sgc.marketing.model.TmpMarketingUnit;
import br.com.abbac.sgc.marketing.repository.TmpMarketingUnitRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collections;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.UUID;

@Service
public class MarketingUnitService {

    private final TmpMarketingUnitRepository unitRepository;
    private final MarketingTemplateService templateService;
    private final ObjectMapper objectMapper;

    public MarketingUnitService(
            TmpMarketingUnitRepository unitRepository,
            MarketingTemplateService templateService,
            ObjectMapper objectMapper
    ) {
        this.unitRepository = unitRepository;
        this.templateService = templateService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<MarketingUnitDto> listAll(boolean onlyActive) {
        List<TmpMarketingUnit> units = onlyActive
                ? unitRepository.findByActiveTrueOrderByNameAsc()
                : unitRepository.findAllByOrderByActiveDescNameAsc();
        return units.stream().map(this::toDto).toList();
    }

    @Transactional(readOnly = true)
    public TmpMarketingUnit getEntity(UUID id) {
        return unitRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Unidade não encontrada."));
    }

    @Transactional
    public MarketingUnitDto create(MarketingUnitRequest request) {
        TmpMarketingUnit unit = new TmpMarketingUnit();
        applyRequest(unit, request);
        return toDto(unitRepository.save(unit));
    }

    @Transactional
    public MarketingUnitDto update(UUID id, MarketingUnitRequest request) {
        TmpMarketingUnit unit = getEntity(id);
        applyRequest(unit, request);
        return toDto(unitRepository.save(unit));
    }

    @Transactional
    public void deactivate(UUID id) {
        TmpMarketingUnit unit = getEntity(id);
        unit.setActive(false);
        unitRepository.save(unit);
    }

    private void applyRequest(TmpMarketingUnit unit, MarketingUnitRequest request) {
        unit.setLegacyUnitCode(request.legacyUnitCode());
        unit.setName(request.name().trim());
        unit.setShortName(request.shortName().trim());
        unit.setCnpj(blankToNull(request.cnpj()));
        unit.setDisplayAddress(request.displayAddress().trim());
        unit.setGoogleMapsUrl(blankToNull(request.googleMapsUrl()));
        unit.setContactsJson(serializeContacts(request.contacts()));
        TmpMarketingTemplate tpl = templateService.getEntityOrDefault(request.defaultTemplateId());
        unit.setDefaultTemplate(tpl);
        unit.setInstagramBusinessAccountId(blankToNull(request.instagramBusinessAccountId()));
        unit.setActive(request.active() == null || request.active());
    }

    public MarketingUnitDto toDto(TmpMarketingUnit u) {
        return new MarketingUnitDto(
                u.getId(),
                u.getLegacyUnitCode(),
                u.getName(),
                u.getShortName(),
                u.getCnpj(),
                u.getDisplayAddress(),
                u.getGoogleMapsUrl(),
                parseContacts(u.getContactsJson()),
                u.getDefaultTemplate() != null ? u.getDefaultTemplate().getId() : null,
                u.getInstagramBusinessAccountId(),
                u.isActive()
        );
    }

    public List<UnitContactDto> parseContacts(String json) {
        if (json == null || json.isBlank()) {
            return Collections.emptyList();
        }
        try {
            return objectMapper.readValue(json, new TypeReference<List<UnitContactDto>>() {});
        } catch (JsonProcessingException e) {
            return Collections.emptyList();
        }
    }

    private String serializeContacts(List<UnitContactDto> contacts) {
        List<UnitContactDto> cleaned = contacts == null ? Collections.emptyList() : contacts.stream()
                .filter(c -> c != null && c.number() != null && !c.number().isBlank())
                .map(c -> new UnitContactDto(c.number().trim(), c.isWhatsapp()))
                .toList();
        try {
            return objectMapper.writeValueAsString(cleaned);
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException("Não foi possível gravar a lista de contatos.");
        }
    }

    private String blankToNull(String value) {
        return (value == null || value.isBlank()) ? null : value.trim();
    }
}
