package br.com.abbac.sgc.marketing;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class WeeklyScheduleIntegrationTest {

    private static final String LIMA_DUARTE_ID = "20000000-0000-0000-0000-000000000001";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void shouldListSixSeededUnitsWithWhatsappFlags() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/marketing/units"))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode units = objectMapper.readTree(result.getResponse().getContentAsString());
        assertThat(units.size()).isGreaterThanOrEqualTo(6);

        boolean foundLimaDuarte = false;
        for (JsonNode u : units) {
            if (LIMA_DUARTE_ID.equals(u.get("id").asText())) {
                foundLimaDuarte = true;
                assertThat(u.get("name").asText()).isEqualTo("ABBAC Lima Duarte");
                assertThat(u.get("contacts").size()).isEqualTo(3);
                assertThat(u.get("contacts").get(0).get("isWhatsapp").asBoolean()).isFalse();
                assertThat(u.get("contacts").get(1).get("isWhatsapp").asBoolean()).isTrue();
                assertThat(u.get("contacts").get(2).get("isWhatsapp").asBoolean()).isTrue();
            }
        }
        assertThat(foundLimaDuarte).isTrue();
    }

    @Test
    void shouldAutoCalculateDatesIncludingSaturdayCorrectly() throws Exception {
        // Mesmo passando uma quarta-feira (2026-12-09), normaliza para segunda 2026-12-07
        MvcResult result = mockMvc.perform(get("/api/v1/marketing/weekly-schedules")
                        .param("unitId", LIMA_DUARTE_ID)
                        .param("weekStartDate", "2026-12-09"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.weekStartDate").value("2026-12-07"))
                .andExpect(jsonPath("$.days[0].weekday").value("Segunda-feira"))
                .andExpect(jsonPath("$.days[0].dateLabel").value("07/12"))
                .andExpect(jsonPath("$.days[4].weekday").value("Sexta-feira"))
                .andExpect(jsonPath("$.days[4].dateLabel").value("11/12"))
                .andExpect(jsonPath("$.days[5].weekday").value("Sábado"))
                .andExpect(jsonPath("$.days[5].dateLabel").value("12/12"))
                .andExpect(jsonPath("$.template.primaryColor").value("#3B438D"))
                .andExpect(jsonPath("$.template.secondaryColor").value("#238B1E"))
                .andReturn();

        JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
        assertThat(body.get("generatedCaption").asText()).contains("ABBAC Lima Duarte");
        assertThat(body.get("generatedCaption").asText()).contains("Psicologia");
        assertThat(body.get("generatedCaption").asText()).doesNotContain("Psicólogia");
    }

    @Test
    void shouldCopyPreviousWeekAndPreserveAccents() throws Exception {
        String copyPayload = """
                {
                  "unitId": "%s",
                  "targetWeekStartDate": "2026-12-14"
                }
                """.formatted(LIMA_DUARTE_ID);

        mockMvc.perform(post("/api/v1/marketing/weekly-schedules/copy-previous")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(copyPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.weekStartDate").value("2026-12-14"))
                .andExpect(jsonPath("$.days[0].dateLabel").value("14/12"))
                .andExpect(jsonPath("$.days[5].dateLabel").value("19/12"))
                .andExpect(jsonPath("$.days[0].items[0].professionalName").value("Dr. Valmir"))
                .andExpect(jsonPath("$.days[2].items[2].professionalName").value("Nádia"));
    }

    @Test
    void shouldCreateUnitWithCustomContactsAndWhatsappFlag() throws Exception {
        String payload = """
                {
                  "name": "ABBAC Unidade Teste",
                  "shortName": "Teste",
                  "cnpj": "00.000.000/0001-00",
                  "displayAddress": "Rua Exemplo, 100, Centro - Teste",
                  "contacts": [
                    { "number": "(32) 3000-0000", "isWhatsapp": false },
                    { "number": "(32) 99999-0000", "isWhatsapp": true }
                  ]
                }
                """;

        mockMvc.perform(post("/api/v1/marketing/units")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("ABBAC Unidade Teste"))
                .andExpect(jsonPath("$.contacts[0].isWhatsapp").value(false))
                .andExpect(jsonPath("$.contacts[1].isWhatsapp").value(true));
    }
}
