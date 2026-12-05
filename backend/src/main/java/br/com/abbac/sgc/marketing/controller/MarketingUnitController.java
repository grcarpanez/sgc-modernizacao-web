package br.com.abbac.sgc.marketing.controller;

import br.com.abbac.sgc.marketing.dto.MarketingUnitDto;
import br.com.abbac.sgc.marketing.dto.MarketingUnitRequest;
import br.com.abbac.sgc.marketing.service.MarketingUnitService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/marketing/units")
public class MarketingUnitController {

    private final MarketingUnitService unitService;

    public MarketingUnitController(MarketingUnitService unitService) {
        this.unitService = unitService;
    }

    @GetMapping
    public List<MarketingUnitDto> list(@RequestParam(defaultValue = "false") boolean onlyActive) {
        return unitService.listAll(onlyActive);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public MarketingUnitDto create(@Valid @RequestBody MarketingUnitRequest request) {
        return unitService.create(request);
    }

    @PutMapping("/{id}")
    public MarketingUnitDto update(@PathVariable UUID id, @Valid @RequestBody MarketingUnitRequest request) {
        return unitService.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deactivate(@PathVariable UUID id) {
        unitService.deactivate(id);
    }
}
