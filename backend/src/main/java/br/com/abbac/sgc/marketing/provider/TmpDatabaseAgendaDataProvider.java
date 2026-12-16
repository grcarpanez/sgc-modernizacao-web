package br.com.abbac.sgc.marketing.provider;

import br.com.abbac.sgc.marketing.dto.MarketingTemplateDto;
import br.com.abbac.sgc.marketing.dto.MarketingUnitDto;
import br.com.abbac.sgc.marketing.dto.UnitContactDto;
import br.com.abbac.sgc.marketing.dto.WeeklyScheduleArtData;
import br.com.abbac.sgc.marketing.model.*;
import br.com.abbac.sgc.marketing.repository.TmpMarketingUnitRepository;
import br.com.abbac.sgc.marketing.repository.TmpMarketingWeekRepository;
import br.com.abbac.sgc.marketing.service.MarketingTemplateService;
import br.com.abbac.sgc.marketing.service.MarketingUnitService;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.TemporalAdjusters;
import java.util.*;

/**
 * Implementação temporária do adaptador {@link AgendaDataProvider} conectada às
 * tabelas isoladas {@code tmp_marketing_*}.
 */
@Component
public class TmpDatabaseAgendaDataProvider implements AgendaDataProvider {

    private static final DateTimeFormatter DD_MM = DateTimeFormatter.ofPattern("dd/MM");
    private static final List<String> WEEKDAY_NAMES = List.of(
            "Segunda-feira",
            "Terça-feira",
            "Quarta-feira",
            "Quinta-feira",
            "Sexta-feira",
            "Sábado"
    );

    private final TmpMarketingUnitRepository unitRepository;
    private final TmpMarketingWeekRepository weekRepository;
    private final MarketingUnitService unitService;
    private final MarketingTemplateService templateService;

    public TmpDatabaseAgendaDataProvider(
            TmpMarketingUnitRepository unitRepository,
            TmpMarketingWeekRepository weekRepository,
            MarketingUnitService unitService,
            MarketingTemplateService templateService
    ) {
        this.unitRepository = unitRepository;
        this.weekRepository = weekRepository;
        this.unitService = unitService;
        this.templateService = templateService;
    }

    public static LocalDate normalizeToMonday(LocalDate date) {
        return date.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    }

    @Override
    @Transactional(readOnly = true)
    public WeeklyScheduleArtData getWeeklyScheduleArtData(UUID unitId, LocalDate weekStartDate) {
        LocalDate monday = normalizeToMonday(weekStartDate);
        TmpMarketingUnit unit = unitService.getEntity(unitId);
        Optional<TmpMarketingWeek> weekOpt = weekRepository.findByUnitIdAndWeekStartDate(unitId, monday);
        return buildArtData(unit, weekOpt.orElse(null), monday);
    }

    @Override
    @Transactional(readOnly = true)
    public List<WeeklyScheduleArtData> getAllActiveUnitsWeeklyScheduleArtData(LocalDate weekStartDate) {
        LocalDate monday = normalizeToMonday(weekStartDate);
        List<TmpMarketingUnit> activeUnits = unitRepository.findByActiveTrueOrderByNameAsc();
        Map<UUID, TmpMarketingWeek> weeksByUnit = new HashMap<>();
        for (TmpMarketingWeek week : weekRepository.findByWeekStartDateOrderByUnitNameAsc(monday)) {
            weeksByUnit.put(week.getUnit().getId(), week);
        }
        return activeUnits.stream()
                .map(unit -> buildArtData(unit, weeksByUnit.get(unit.getId()), monday))
                .toList();
    }

    public WeeklyScheduleArtData buildArtData(TmpMarketingUnit unit, TmpMarketingWeek week, LocalDate monday) {
        MarketingUnitDto unitDto = unitService.toDto(unit);

        TmpMarketingTemplate templateEntity = (week != null && week.getTemplate() != null)
                ? week.getTemplate()
                : (unit.getDefaultTemplate() != null ? unit.getDefaultTemplate() : templateService.getEntityOrDefault(null));
        MarketingTemplateDto templateDto = templateService.toDto(templateEntity);

        Map<Short, List<WeeklyScheduleArtData.ScheduleItemDto>> itemsByDay = new HashMap<>();
        if (week != null && week.getEntries() != null) {
            week.getEntries().stream()
                    .sorted(Comparator.comparingInt(TmpMarketingEntry::getDayOfWeek)
                            .thenComparingInt(TmpMarketingEntry::getSortOrder))
                    .forEach(entry -> itemsByDay
                            .computeIfAbsent(entry.getDayOfWeek(), k -> new ArrayList<>())
                            .add(new WeeklyScheduleArtData.ScheduleItemDto(
                                    entry.getId(),
                                    entry.getProfessional() != null ? entry.getProfessional().getId() : null,
                                    entry.getProfessional() != null ? entry.getProfessional().getItemType() : ServiceItemType.CONSULTA,
                                    entry.getSpecialtyDisplayName(),
                                    entry.getProfessionalDisplayName(),
                                    entry.getProfessional() != null ? entry.getProfessional().getCrm() : null,
                                    entry.getProfessional() != null ? entry.getProfessional().getPhotoUrl() : null,
                                    entry.getSortOrder()
                            )));
        }

        List<WeeklyScheduleArtData.DayScheduleDto> days = new ArrayList<>(6);
        for (short d = 1; d <= 6; d++) {
            LocalDate dayDate = monday.plusDays(d - 1);
            List<WeeklyScheduleArtData.ScheduleItemDto> dayItems = itemsByDay.getOrDefault(d, List.of());
            days.add(new WeeklyScheduleArtData.DayScheduleDto(
                    d,
                    WEEKDAY_NAMES.get(d - 1),
                    dayDate,
                    dayDate.format(DD_MM),
                    dayItems
            ));
        }

        String generatedCaption = generateCaption(unitDto, monday, days);

        return new WeeklyScheduleArtData(
                week != null ? week.getId() : null,
                unitDto,
                templateDto,
                monday,
                week == null || week.isHideEmptyDays(),
                week != null ? week.getFeedAspect() : FeedAspect.PORTRAIT_4_5,
                week != null ? week.getSplitMode() : SplitMode.AUTO,
                week != null ? week.getStoryLayoutMode() : StoryLayoutMode.AUTO,
                week != null ? week.getCaption() : null,
                generatedCaption,
                week != null ? week.getScheduledAt() : null,
                week != null ? week.getPublishedImageUrl() : null,
                week != null ? week.getPublishStatus() : PublishStatus.DRAFT,
                days
        );
    }

    private String generateCaption(
            MarketingUnitDto unit,
            LocalDate monday,
            List<WeeklyScheduleArtData.DayScheduleDto> days
    ) {
        LocalDate saturday = monday.plusDays(5);
        StringBuilder sb = new StringBuilder();
        sb.append("📅 AGENDA MÉDICA DA SEMANA — ").append(unit.name()).append("\n");
        sb.append("🗓️ De ").append(monday.format(DD_MM)).append(" a ").append(saturday.format(DD_MM)).append("\n\n");

        boolean hasAny = false;
        for (WeeklyScheduleArtData.DayScheduleDto day : days) {
            if (day.items().isEmpty()) continue;
            hasAny = true;
            sb.append("🔹 ").append(day.weekday()).append(" (").append(day.dateLabel()).append(")\n");
            for (WeeklyScheduleArtData.ScheduleItemDto item : day.items()) {
                String profName = item.professionalName() != null ? item.professionalName().trim() : "";
                if (profName.isEmpty()) {
                    sb.append("• ").append(item.specialty()).append("\n");
                } else {
                    sb.append("• ").append(item.specialty()).append(" — ").append(profName).append("\n");
                }
            }
            sb.append("\n");
        }

        if (!hasAny) {
            sb.append("Confira nossos atendimentos da semana e agende sua consulta!\n\n");
        }

        sb.append("📲 Agende sua consulta:\n");
        for (UnitContactDto contact : unit.contacts()) {
            sb.append(contact.isWhatsapp() ? "💬 WhatsApp: " : "☎️ Telefone: ")
                    .append(contact.number())
                    .append("\n");
        }
        sb.append("📍 ").append(unit.displayAddress());
        return sb.toString().trim();
    }
}
