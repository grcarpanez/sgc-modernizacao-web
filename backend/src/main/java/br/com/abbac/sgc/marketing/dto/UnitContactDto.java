package br.com.abbac.sgc.marketing.dto;

import jakarta.validation.constraints.NotBlank;

public record UnitContactDto(
        @NotBlank(message = "Número de contato é obrigatório")
        String number,
        boolean isWhatsapp
) {
}
