package br.com.abbac.sgc.marketing.controller;

import br.com.abbac.sgc.marketing.dto.DuplicateTemplateRequest;
import br.com.abbac.sgc.marketing.dto.MarketingTemplateDto;
import br.com.abbac.sgc.marketing.dto.MarketingTemplateRequest;
import br.com.abbac.sgc.marketing.model.PostType;
import br.com.abbac.sgc.marketing.service.MarketingTemplateService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/marketing/templates")
public class MarketingTemplateController {

    private final MarketingTemplateService templateService;

    public MarketingTemplateController(MarketingTemplateService templateService) {
        this.templateService = templateService;
    }

    @GetMapping
    public List<MarketingTemplateDto> list(@RequestParam(required = false) PostType postType) {
        return templateService.listAll(postType);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public MarketingTemplateDto create(@Valid @RequestBody MarketingTemplateRequest request) {
        return templateService.create(request);
    }

    @PutMapping("/{id}")
    public MarketingTemplateDto update(@PathVariable UUID id, @Valid @RequestBody MarketingTemplateRequest request) {
        return templateService.update(id, request);
    }

    @PostMapping("/{id}/duplicate")
    @ResponseStatus(HttpStatus.CREATED)
    public MarketingTemplateDto duplicate(
            @PathVariable UUID id,
            @Valid @RequestBody DuplicateTemplateRequest request
    ) {
        return templateService.duplicate(id, request.newName());
    }

    @PostMapping("/{id}/set-default")
    public MarketingTemplateDto setAsDefault(@PathVariable UUID id) {
        return templateService.setAsDefault(id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id) {
        templateService.delete(id);
    }
}
