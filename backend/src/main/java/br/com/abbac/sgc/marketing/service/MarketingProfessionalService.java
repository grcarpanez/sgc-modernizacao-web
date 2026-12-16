package br.com.abbac.sgc.marketing.service;

import br.com.abbac.sgc.marketing.dto.MarketingProfessionalDto;
import br.com.abbac.sgc.marketing.dto.MarketingProfessionalRequest;
import br.com.abbac.sgc.marketing.model.ServiceItemType;
import br.com.abbac.sgc.marketing.model.TmpMarketingProfessional;
import br.com.abbac.sgc.marketing.model.TmpMarketingUnit;
import br.com.abbac.sgc.marketing.repository.TmpMarketingProfessionalRepository;
import br.com.abbac.sgc.marketing.repository.TmpMarketingUnitRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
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
        ServiceItemType itemType = request.itemType() != null ? request.itemType() : ServiceItemType.CONSULTA;
        validateByItemType(itemType, request.displayName());
        ensureUniqueNameAndSpecialty(null, request.displayName(), request.defaultSpecialty());
        TmpMarketingProfessional prof = new TmpMarketingProfessional();
        applyRequest(prof, request, itemType);
        return toDto(professionalRepository.save(prof));
    }

    @Transactional
    public MarketingProfessionalDto update(UUID id, MarketingProfessionalRequest request) {
        TmpMarketingProfessional prof = professionalRepository.findWithUnitsById(id)
                .orElseThrow(() -> new NoSuchElementException("Profissional não encontrado."));
        ServiceItemType itemType = request.itemType() != null ? request.itemType() : prof.getItemType();
        validateByItemType(itemType, request.displayName());
        ensureUniqueNameAndSpecialty(id, request.displayName(), request.defaultSpecialty());
        applyRequest(prof, request, itemType);
        return toDto(professionalRepository.save(prof));
    }

    @Transactional
    public void deactivate(UUID id) {
        TmpMarketingProfessional prof = professionalRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Profissional não encontrado."));
        prof.setActive(false);
        professionalRepository.save(prof);
    }

    private void validateByItemType(ServiceItemType itemType, String rawName) {
        if (itemType == ServiceItemType.CONSULTA && (rawName == null || rawName.isBlank())) {
            throw new IllegalArgumentException(
                    "Informe o nome do profissional para atendimentos do tipo Consulta (para itens sem médico definido, escolha Exame ou Serviço)."
            );
        }
    }

    private void ensureUniqueNameAndSpecialty(UUID excludeId, String rawName, String rawSpecialty) {
        String targetName = normalizeKey(rawName);
        String targetSpecialty = normalizeKey(rawSpecialty);

        for (TmpMarketingProfessional existing : professionalRepository.findAll()) {
            if (excludeId != null && excludeId.equals(existing.getId())) {
                continue;
            }
            if (normalizeKey(existing.getDisplayName()).equals(targetName)
                    && normalizeKey(existing.getDefaultSpecialty()).equals(targetSpecialty)) {
                String label = existing.getDisplayName().isBlank()
                        ? existing.getDefaultSpecialty()
                        : existing.getDisplayName() + " — " + existing.getDefaultSpecialty();
                if (!existing.isActive()) {
                    throw new IllegalArgumentException(
                            "Já existe um cadastro inativo igual (\"" + label
                                    + "\"). Edite o registro existente para reativá-lo."
                    );
                }
                throw new IllegalArgumentException(
                        "Já existe um cadastro com o mesmo nome e especialidade/serviço: \"" + label + "\"."
                );
            }
        }
    }

    private static String normalizeKey(String text) {
        if (text == null) return "";
        String collapsed = text.trim().replaceAll("\\s+", " ");
        return Normalizer.normalize(collapsed, Normalizer.Form.NFD)
                .replaceAll("\\p{InCombiningDiacriticalMarks}+", "")
                .toLowerCase(Locale.ROOT);
    }

    private void applyRequest(TmpMarketingProfessional prof, MarketingProfessionalRequest request, ServiceItemType itemType) {
        prof.setItemType(itemType);
        prof.setDisplayName(request.displayName() != null ? request.displayName().trim() : "");
        prof.setDefaultSpecialty(request.defaultSpecialty().trim());
        prof.setCrm(
                request.crm() != null && !request.crm().isBlank()
                        ? request.crm().trim()
                        : null
        );
        prof.setPhotoUrl(
                request.photoUrl() != null && !request.photoUrl().isBlank()
                        ? request.photoUrl().trim()
                        : null
        );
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
                p.getItemType(),
                p.getDisplayName(),
                p.getDefaultSpecialty(),
                p.getCrm(),
                p.getPhotoUrl(),
                unitIds,
                p.isActive()
        );
    }
}
