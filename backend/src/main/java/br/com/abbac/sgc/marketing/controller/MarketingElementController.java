package br.com.abbac.sgc.marketing.controller;

import br.com.abbac.sgc.marketing.dto.MarketingElementDto;
import br.com.abbac.sgc.marketing.dto.MarketingElementRequest;
import br.com.abbac.sgc.marketing.model.ElementCategory;
import br.com.abbac.sgc.marketing.model.ElementKind;
import br.com.abbac.sgc.marketing.service.MarketingElementService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/marketing/elements")
public class MarketingElementController {

    private final MarketingElementService elementService;

    public MarketingElementController(MarketingElementService elementService) {
        this.elementService = elementService;
    }

    @GetMapping
    public List<MarketingElementDto> list(
            @RequestParam(required = false) ElementCategory category,
            @RequestParam(required = false) ElementKind kind,
            @RequestParam(defaultValue = "false") boolean onlyActive
    ) {
        return elementService.listAll(category, kind, onlyActive);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public MarketingElementDto create(@Valid @RequestBody MarketingElementRequest request) {
        return elementService.create(request);
    }

    @PutMapping("/{id}")
    public MarketingElementDto update(
            @PathVariable UUID id,
            @Valid @RequestBody MarketingElementRequest request
    ) {
        return elementService.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deactivate(@PathVariable UUID id) {
        elementService.deactivate(id);
    }
}
