package br.com.abbac.sgc.marketing.service;

import br.com.abbac.sgc.marketing.dto.SaveWeeklyScheduleRequest;
import br.com.abbac.sgc.marketing.dto.WeeklyScheduleArtData;
import br.com.abbac.sgc.marketing.dto.WeeklyScheduleEntryRequest;
import br.com.abbac.sgc.marketing.model.*;
import br.com.abbac.sgc.marketing.provider.AgendaDataProvider;
import br.com.abbac.sgc.marketing.provider.TmpDatabaseAgendaDataProvider;
import br.com.abbac.sgc.marketing.repository.TmpMarketingProfessionalRepository;
import br.com.abbac.sgc.marketing.repository.TmpMarketingWeekRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.*;

@Service
public class WeeklyScheduleService {

    private final TmpMarketingWeekRepository weekRepository;
    private final TmpMarketingProfessionalRepository professionalRepository;
    private final MarketingUnitService unitService;
    private final MarketingTemplateService templateService;
    private final AgendaDataProvider agendaDataProvider;
    private final TmpDatabaseAgendaDataProvider tmpProvider;

    public WeeklyScheduleService(
            TmpMarketingWeekRepository weekRepository,
            TmpMarketingProfessionalRepository professionalRepository,
            MarketingUnitService unitService,
            MarketingTemplateService templateService,
            AgendaDataProvider agendaDataProvider,
            TmpDatabaseAgendaDataProvider tmpProvider
    ) {
        this.weekRepository = weekRepository;
        this.professionalRepository = professionalRepository;
        this.unitService = unitService;
        this.templateService = templateService;
        this.agendaDataProvider = agendaDataProvider;
        this.tmpProvider = tmpProvider;
    }

    @Transactional(readOnly = true)
    public WeeklyScheduleArtData getSchedule(UUID unitId, LocalDate weekStartDate) {
        return agendaDataProvider.getWeeklyScheduleArtData(unitId, weekStartDate);
    }

    @Transactional(readOnly = true)
    public List<WeeklyScheduleArtData> getBatchForWeek(LocalDate weekStartDate) {
        return agendaDataProvider.getAllActiveUnitsWeeklyScheduleArtData(weekStartDate);
    }

    @Transactional(readOnly = true)
    public List<LocalDate> listSavedWeeksForUnit(UUID unitId) {
        return weekRepository.findByUnitIdOrderByWeekStartDateDesc(unitId)
                .stream()
                .map(TmpMarketingWeek::getWeekStartDate)
                .toList();
    }

    @Transactional
    public WeeklyScheduleArtData saveSchedule(SaveWeeklyScheduleRequest request) {
        LocalDate monday = TmpDatabaseAgendaDataProvider.normalizeToMonday(request.weekStartDate());
        TmpMarketingUnit unit = unitService.getEntity(request.unitId());

        TmpMarketingWeek week = weekRepository.findByUnitIdAndWeekStartDate(unit.getId(), monday)
                .orElseGet(() -> {
                    TmpMarketingWeek w = new TmpMarketingWeek();
                    w.setUnit(unit);
                    w.setWeekStartDate(monday);
                    return w;
                });

        if (request.templateId() != null) {
            week.setTemplate(templateService.getEntityOrDefault(request.templateId()));
        } else if (week.getTemplate() == null) {
            week.setTemplate(unit.getDefaultTemplate() != null
                    ? unit.getDefaultTemplate()
                    : templateService.getEntityOrDefault(null));
        }

        if (request.hideEmptyDays() != null) week.setHideEmptyDays(request.hideEmptyDays());
        if (request.feedAspect() != null) week.setFeedAspect(request.feedAspect());
        if (request.splitMode() != null) week.setSplitMode(request.splitMode());
        if (request.storyLayoutMode() != null) week.setStoryLayoutMode(request.storyLayoutMode());
        week.setCaption(request.caption() != null && !request.caption().isBlank() ? request.caption().trim() : null);
        week.setScheduledAt(request.scheduledAt());
        week.setPublishedImageUrl(request.publishedImageUrl());
        if (request.publishStatus() != null) week.setPublishStatus(request.publishStatus());

        // Limpa e recria itens ordenados por dia da semana
        week.getEntries().clear();
        if (request.entries() != null) {
            Map<Short, Integer> dayCounter = new HashMap<>();
            for (WeeklyScheduleEntryRequest itemReq : request.entries()) {
                TmpMarketingEntry entry = new TmpMarketingEntry();
                entry.setWeek(week);
                entry.setDayOfWeek(itemReq.dayOfWeek());
                if (itemReq.professionalId() != null) {
                    professionalRepository.findById(itemReq.professionalId()).ifPresent(entry::setProfessional);
                }
                entry.setProfessionalDisplayName(itemReq.professionalDisplayName().trim());
                entry.setSpecialtyDisplayName(itemReq.specialtyDisplayName().trim());
                int order = itemReq.sortOrder() != null
                        ? itemReq.sortOrder()
                        : dayCounter.getOrDefault(itemReq.dayOfWeek(), 0);
                dayCounter.put(itemReq.dayOfWeek(), order + 1);
                entry.setSortOrder(order);
                week.getEntries().add(entry);
            }
        }

        TmpMarketingWeek saved = weekRepository.save(week);
        return tmpProvider.buildArtData(unit, saved, monday);
    }

    @Transactional
    public WeeklyScheduleArtData copyFromPreviousWeek(UUID unitId, LocalDate targetWeekStartDate) {
        LocalDate targetMonday = TmpDatabaseAgendaDataProvider.normalizeToMonday(targetWeekStartDate);
        TmpMarketingUnit unit = unitService.getEntity(unitId);

        TmpMarketingWeek previousWeek = weekRepository
                .findFirstByUnitIdAndWeekStartDateBeforeOrderByWeekStartDateDesc(unitId, targetMonday)
                .orElseThrow(() -> new NoSuchElementException("Nenhuma semana anterior encontrada para esta unidade."));

        TmpMarketingWeek targetWeek = weekRepository.findByUnitIdAndWeekStartDate(unitId, targetMonday)
                .orElseGet(() -> {
                    TmpMarketingWeek w = new TmpMarketingWeek();
                    w.setUnit(unit);
                    w.setWeekStartDate(targetMonday);
                    return w;
                });

        targetWeek.setTemplate(previousWeek.getTemplate());
        targetWeek.setHideEmptyDays(previousWeek.isHideEmptyDays());
        targetWeek.setFeedAspect(previousWeek.getFeedAspect());
        targetWeek.setSplitMode(previousWeek.getSplitMode());
        targetWeek.setStoryLayoutMode(previousWeek.getStoryLayoutMode());
        targetWeek.getEntries().clear();

        for (TmpMarketingEntry prev : previousWeek.getEntries()) {
            TmpMarketingEntry copy = new TmpMarketingEntry();
            copy.setWeek(targetWeek);
            copy.setDayOfWeek(prev.getDayOfWeek());
            copy.setProfessional(prev.getProfessional());
            copy.setProfessionalDisplayName(prev.getProfessionalDisplayName());
            copy.setSpecialtyDisplayName(prev.getSpecialtyDisplayName());
            copy.setSortOrder(prev.getSortOrder());
            targetWeek.getEntries().add(copy);
        }

        TmpMarketingWeek saved = weekRepository.save(targetWeek);
        return tmpProvider.buildArtData(unit, saved, targetMonday);
    }
}
