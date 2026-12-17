package br.com.abbac.sgc.marketing.controller;

import br.com.abbac.sgc.marketing.dto.MarketingPostTypeDto;
import br.com.abbac.sgc.marketing.dto.MarketingPostTypeRequest;
import br.com.abbac.sgc.marketing.service.MarketingPostTypeService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/marketing/post-types")
public class MarketingPostTypeController {

    private final MarketingPostTypeService postTypeService;

    public MarketingPostTypeController(MarketingPostTypeService postTypeService) {
        this.postTypeService = postTypeService;
    }

    @GetMapping
    public List<MarketingPostTypeDto> list(@RequestParam(defaultValue = "false") boolean onlyActive) {
        return postTypeService.listAll(onlyActive);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public MarketingPostTypeDto create(@Valid @RequestBody MarketingPostTypeRequest request) {
        return postTypeService.create(request);
    }

    @PutMapping("/{code}")
    public MarketingPostTypeDto update(
            @PathVariable String code,
            @Valid @RequestBody MarketingPostTypeRequest request
    ) {
        return postTypeService.update(code, request);
    }

    @DeleteMapping("/{code}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String code) {
        postTypeService.delete(code);
    }
}
