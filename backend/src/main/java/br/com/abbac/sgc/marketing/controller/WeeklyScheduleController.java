package br.com.abbac.sgc.marketing.controller;

import br.com.abbac.sgc.marketing.dto.CopyPreviousWeekRequest;
import br.com.abbac.sgc.marketing.dto.SaveWeeklyScheduleRequest;
import br.com.abbac.sgc.marketing.dto.WeeklyScheduleArtData;
import br.com.abbac.sgc.marketing.service.WeeklyScheduleService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/marketing/weekly-schedules")
public class WeeklyScheduleController {

    private final WeeklyScheduleService scheduleService;

    public WeeklyScheduleController(WeeklyScheduleService scheduleService) {
        this.scheduleService = scheduleService;
    }

    @GetMapping
    public WeeklyScheduleArtData get(
            @RequestParam UUID unitId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate weekStartDate
    ) {
        return scheduleService.getSchedule(unitId, weekStartDate);
    }

    @GetMapping("/batch")
    public List<WeeklyScheduleArtData> getBatchForWeek(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate weekStartDate
    ) {
        return scheduleService.getBatchForWeek(weekStartDate);
    }

    @GetMapping("/history")
    public List<LocalDate> listSavedWeeks(@RequestParam UUID unitId) {
        return scheduleService.listSavedWeeksForUnit(unitId);
    }

    @PutMapping
    public WeeklyScheduleArtData save(@Valid @RequestBody SaveWeeklyScheduleRequest request) {
        return scheduleService.saveSchedule(request);
    }

    @PostMapping("/copy-previous")
    public WeeklyScheduleArtData copyPrevious(@Valid @RequestBody CopyPreviousWeekRequest request) {
        return scheduleService.copyFromPreviousWeek(request.unitId(), request.targetWeekStartDate());
    }
}
