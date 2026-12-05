package br.com.abbac.sgc.marketing.service;

import br.com.abbac.sgc.marketing.dto.MarketingProfessionalDto;
import br.com.abbac.sgc.marketing.dto.MarketingProfessionalRequest;
import br.com.abbac.sgc.marketing.model.TmpMarketingProfessional;
import br.com.abbac.sgc.marketing.model.TmpMarketingUnit;
import br.com.abbac.sgc.marketing.repository.TmpMarketingProfessionalRepository;
import br.com.abbac.sgc.marketing.repository.TmpMarketingUnitRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
public class MarketingProfessionalService {

    private final TmpMarketingProfessionalRepository professionalRepository;
    private final TmpMarketingUnitRepository unitRepository;

    public MarketingProfessionalService(
            TmpMarketingProfessionalRepository professionalRepository,
            TmpMarketingUnitRepository unitRepository
    ) {
        this.professionalRepository = professionalRepository;
        this.unitRepository = unitRepository;
    }

    @Transactional(readOnly = true)
    public List<MarketingProfessionalDto> listAll(UUID unitId, boolean onlyActive) {
        List<TmpMarketingProfessional> professionals;
        if (unitId != null) {
            professionals = professionalRepository.findActiveForUnitOrGlobal(unitId);
        } else if (onlyActive) {
            professionals = professionalRepository.findByActiveTrueOrderByDisplayNameAsc();
        } else {
            professionals = professionalRepository.findAllByOrderByActiveDescDisplayNameAsc();
        }
        return professionals.stream().map(this::toDto).toList();
    }

    @Transactional
    public MarketingProfessionalDto create(MarketingProfessionalRequest request) {
        TmpMarketingProfessional prof = new TmpMarketingProfessional();
        applyRequest(prof, request);
        return toDto(professionalRepository.save(prof));
    }

    @Transactional
    public MarketingProfessionalDto update(UUID id, MarketingProfessionalRequest request) {
        TmpMarketingProfessional prof = professionalRepository.findWithUnitsById(id)
                .orElseThrow(() -> new NoSuchElementException("Profissional não encontrado."));
        applyRequest(prof, request);
        return toDto(professionalRepository.save(prof));
    }

    @Transactional
    public void deactivate(UUID id) {
        TmpMarketingProfessional prof = professionalRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Profissional não encontrado."));
        prof.setActive(false);
        professionalRepository.save(prof);
    }

    private void applyRequest(TmpMarketingProfessional prof, MarketingProfessionalRequest request) {
        prof.setDisplayName(request.displayName().trim());
        prof.setDefaultSpecialty(request.defaultSpecialty().trim());
        prof.setActive(request.active() == null || request.active());
        Set<TmpMarketingUnit> linkedUnits = new HashSet<>();
        if (request.unitIds() != null && !request.unitIds().isEmpty()) {
            linkedUnits.addAll(unitRepository.findAllById(request.unitIds()));
        }
        prof.setUnits(linkedUnits);
    }

    public MarketingProfessionalDto toDto(TmpMarketingProfessional p) {
        List<UUID> unitIds = p.getUnits().stream()
                .map(TmpMarketingUnit::getId)
                .sorted()
                .toList();
        return new MarketingProfessionalDto(
                p.getId(),
                p.getDisplayName(),
                p.getDefaultSpecialty(),
                unitIds,
                p.isActive()
        );
    }
}
