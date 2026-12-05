package br.com.abbac.sgc.marketing.controller;

import br.com.abbac.sgc.marketing.dto.MarketingProfessionalDto;
import br.com.abbac.sgc.marketing.dto.MarketingProfessionalRequest;
import br.com.abbac.sgc.marketing.service.MarketingProfessionalService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/marketing/professionals")
public class MarketingProfessionalController {

    private final MarketingProfessionalService professionalService;

    public MarketingProfessionalController(MarketingProfessionalService professionalService) {
        this.professionalService = professionalService;
    }

    @GetMapping
    public List<MarketingProfessionalDto> list(
            @RequestParam(required = false) UUID unitId,
            @RequestParam(defaultValue = "false") boolean onlyActive
    ) {
        return professionalService.listAll(unitId, onlyActive);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public MarketingProfessionalDto create(@Valid @RequestBody MarketingProfessionalRequest request) {
        return professionalService.create(request);
    }

    @PutMapping("/{id}")
    public MarketingProfessionalDto update(@PathVariable UUID id, @Valid @RequestBody MarketingProfessionalRequest request) {
        return professionalService.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deactivate(@PathVariable UUID id) {
        professionalService.deactivate(id);
    }
}
