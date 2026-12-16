package br.com.abbac.sgc.marketing.dto;

import jakarta.validation.constraints.NotBlank;

public record DuplicateTemplateRequest(
        @NotBlank(message = "Informe um nome para a cópia da base")
        String newName
) {
}
