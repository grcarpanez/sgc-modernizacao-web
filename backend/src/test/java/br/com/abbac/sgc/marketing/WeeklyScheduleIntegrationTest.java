package br.com.abbac.sgc.marketing;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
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
    private static final String DEFAULT_TEMPLATE_ID = "10000000-0000-0000-0000-000000000001";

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
    void shouldAutoCalculateDatesAndDefaultToInstagramFeed4x5() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/marketing/weekly-schedules")
                        .param("unitId", LIMA_DUARTE_ID)
                        .param("weekStartDate", "2026-12-09"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.weekStartDate").value("2026-12-07"))
                .andExpect(jsonPath("$.feedAspect").value("PORTRAIT_4_5"))
                .andExpect(jsonPath("$.days[0].weekday").value("Segunda-feira"))
                .andExpect(jsonPath("$.days[0].dateLabel").value("07/12"))
                .andExpect(jsonPath("$.days[5].weekday").value("Sábado"))
                .andExpect(jsonPath("$.days[5].dateLabel").value("12/12"))
                .andExpect(jsonPath("$.template.feedLayoutJson").isNotEmpty())
                .andReturn();

        JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
        assertThat(body.get("generatedCaption").asText()).contains("ABBAC Lima Duarte");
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
    void shouldListSeededElementsLibraryWithNoticeCardAndRecolorableLogo() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/marketing/elements"))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode elements = objectMapper.readTree(result.getResponse().getContentAsString());
        assertThat(elements.size()).isGreaterThanOrEqualTo(13);
        String body = result.getResponse().getContentAsString();
        assertThat(body).contains("Card Comunicado Importante");
        assertThat(body).contains("Logo ABBAC Oficial");
        assertThat(body).contains("Boneco ABBAC");
        assertThat(body).contains("/assets/marketing/logo-abbac.png");
        assertThat(body).contains("/assets/marketing/boneco-abbac.png");
        assertThat(body).contains("CARD_COM_TEXTO");
    }

    @Test
    void shouldRequireBothFeedAndStoryBackgroundImagesWhenUsingCustomPng() throws Exception {
        String onlyFeedPayload = """
                {
                  "code": "TESTE_SO_FEED",
                  "name": "Base Incompleta Só Feed",
                  "postType": "AGENDA_SEMANAL",
                  "backgroundImageFeedUrl": "http://localhost:8080/api/v1/marketing/uploads/feed.png",
                  "backgroundImageStoryUrl": null,
                  "active": true
                }
                """;

        mockMvc.perform(post("/api/v1/marketing/templates")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(onlyFeedPayload))
                .andExpect(status().isBadRequest());

        String bothPngsPayload = """
                {
                  "code": "TESTE_PAR_COMPLETO",
                  "name": "Base Completa Feed + Story",
                  "postType": "AGENDA_SEMANAL",
                  "backgroundImageFeedUrl": "http://localhost:8080/api/v1/marketing/uploads/feed.png",
                  "backgroundImageStoryUrl": "http://localhost:8080/api/v1/marketing/uploads/story.png",
                  "active": true
                }
                """;

        mockMvc.perform(post("/api/v1/marketing/templates")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(bothPngsPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.backgroundImageFeedUrl").value("http://localhost:8080/api/v1/marketing/uploads/feed.png"))
                .andExpect(jsonPath("$.backgroundImageStoryUrl").value("http://localhost:8080/api/v1/marketing/uploads/story.png"));
    }

    @Test
    void shouldDuplicateTemplateAsNamedCopy() throws Exception {
        String payload = """
                {
                  "newName": "Agenda Dezembro — Feriado Especial"
                }
                """;

        mockMvc.perform(post("/api/v1/marketing/templates/" + DEFAULT_TEMPLATE_ID + "/duplicate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Agenda Dezembro — Feriado Especial"))
                .andExpect(jsonPath("$.isDefault").value(false))
                .andExpect(jsonPath("$.feedLayoutJson").isNotEmpty());
    }

    @Test
    void shouldRejectDisguisedFileOnUploadAndAcceptValidPng() throws Exception {
        MockMultipartFile fakeFile = new MockMultipartFile(
                "file", "fake.png", "image/png", "not-a-real-png-script".getBytes()
        );
        mockMvc.perform(multipart("/api/v1/marketing/uploads").file(fakeFile))
                .andExpect(status().isBadRequest());

        // 1x1 PNG mínimo válido (magic bytes reais 89 50 4E 47 0D 0A 1A 0A)
        byte[] valid1x1Png = new byte[]{
                (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
                0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
                0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
                0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, (byte) 0xC4,
                (byte) 0x89, 0x00, 0x00, 0x00, 0x0A, 0x49, 0x44, 0x41,
                0x54, 0x78, (byte) 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00,
                0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, (byte) 0xB4, 0x00,
                0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, (byte) 0xAE,
                0x42, 0x60, (byte) 0x82
        };

        MockMultipartFile validPng = new MockMultipartFile(
                "file", "base.png", "image/png", valid1x1Png
        );
        MvcResult uploadRes = mockMvc.perform(multipart("/api/v1/marketing/uploads").file(validPng))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mimeType").value("image/png"))
                .andExpect(jsonPath("$.width").value(1))
                .andExpect(jsonPath("$.height").value(1))
                .andReturn();

        String filename = objectMapper.readTree(uploadRes.getResponse().getContentAsString())
                .get("filename").asText();

        mockMvc.perform(get("/api/v1/marketing/uploads/" + filename))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));
    }

    @Test
    void shouldBlockDuplicateProfessionalWithSameNameAndSpecialty() throws Exception {
        String firstPayload = """
                {
                  "displayName": "Dra. Helena Costa",
                  "defaultSpecialty": "Pediatria Clínica",
                  "unitIds": [],
                  "active": true
                }
                """;
        mockMvc.perform(post("/api/v1/marketing/professionals")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(firstPayload))
                .andExpect(status().isCreated());

        // Mesmo nome e especialidade (ignorando maiúsculas, acentos e espaços extras) -> BLOQUEADO!
        String duplicatePayload = """
                {
                  "displayName": "  dra.  helena costa ",
                  "defaultSpecialty": "pediatria clinica",
                  "unitIds": [],
                  "active": true
                }
                """;
        mockMvc.perform(post("/api/v1/marketing/professionals")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(duplicatePayload))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value(org.hamcrest.Matchers.containsString("Já existe um cadastro")));

        // Mesmo nome mas especialidade DIFERENTE + CRM + foto do profissional -> PERMITIDO e persiste!
        String differentSpecialtyPayload = """
                {
                  "displayName": "Dra. Helena Costa",
                  "defaultSpecialty": "Alergologia",
                  "crm": "CRM-MG 54321",
                  "photoUrl": "http://localhost:8080/api/v1/marketing/uploads/helena.png",
                  "unitIds": [],
                  "active": true
                }
                """;
        mockMvc.perform(post("/api/v1/marketing/professionals")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(differentSpecialtyPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.crm").value("CRM-MG 54321"))
                .andExpect(jsonPath("$.photoUrl").value("http://localhost:8080/api/v1/marketing/uploads/helena.png"));
    }

    @Test
    void shouldBlockDuplicateProfessionalInSameDayScheduleButAllowDifferentDays() throws Exception {
        String profId = "30000000-0000-0000-0000-000000000001";

        // Mesmo profissional 2x na Segunda-feira (dayOfWeek=1) -> BLOQUEADO!
        String duplicateSameDay = """
                {
                  "unitId": "%s",
                  "weekStartDate": "2026-12-21",
                  "entries": [
                    {
                      "dayOfWeek": 1,
                      "professionalId": "%s",
                      "professionalDisplayName": "Dr. Valmir",
                      "specialtyDisplayName": "Clínico Geral",
                      "sortOrder": 0
                    },
                    {
                      "dayOfWeek": 1,
                      "professionalId": "%s",
                      "professionalDisplayName": "Dr. Valmir",
                      "specialtyDisplayName": "Clínico Geral",
                      "sortOrder": 1
                    }
                  ]
                }
                """.formatted(LIMA_DUARTE_ID, profId, profId);

        mockMvc.perform(put("/api/v1/marketing/weekly-schedules")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(duplicateSameDay))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value(org.hamcrest.Matchers.containsString("duplicado na agenda de Segunda-feira")));

        // Mesmo profissional em Segunda (1) e Quarta (3) -> PERMITIDO!
        String differentDays = """
                {
                  "unitId": "%s",
                  "weekStartDate": "2026-12-21",
                  "entries": [
                    {
                      "dayOfWeek": 1,
                      "professionalId": "%s",
                      "professionalDisplayName": "Dr. Valmir",
                      "specialtyDisplayName": "Clínico Geral",
                      "sortOrder": 0
                    },
                    {
                      "dayOfWeek": 3,
                      "professionalId": "%s",
                      "professionalDisplayName": "Dr. Valmir",
                      "specialtyDisplayName": "Clínico Geral",
                      "sortOrder": 0
                    }
                  ]
                }
                """.formatted(LIMA_DUARTE_ID, profId, profId);

        mockMvc.perform(put("/api/v1/marketing/weekly-schedules")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(differentDays))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].items.length()").value(1))
                .andExpect(jsonPath("$.days[2].items.length()").value(1));
    }

    @Test
    void shouldSupportExamsAndServicesWithoutProfessionalNameAndKeepCleanCaption() throws Exception {
        // 1. Serviço sem profissional fixo (Medicina do Trabalho) -> PERMITIDO!
        String medTrabPayload = """
                {
                  "itemType": "SERVICO",
                  "displayName": "",
                  "defaultSpecialty": "Medicina do Trabalho",
                  "unitIds": [],
                  "active": true
                }
                """;
        MvcResult createdServ = mockMvc.perform(post("/api/v1/marketing/professionals")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(medTrabPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.itemType").value("SERVICO"))
                .andExpect(jsonPath("$.displayName").value(""))
                .andExpect(jsonPath("$.defaultSpecialty").value("Medicina do Trabalho"))
                .andReturn();
        String servId = objectMapper.readTree(createdServ.getResponse().getContentAsString()).get("id").asText();

        // Duplicar Medicina do Trabalho sem profissional -> BLOQUEADO!
        mockMvc.perform(post("/api/v1/marketing/professionals")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(medTrabPayload))
                .andExpect(status().isBadRequest());

        // 2. Exame sem profissional (Ultrassom) -> PERMITIDO!
        String usgSemMedico = """
                {
                  "itemType": "EXAME",
                  "displayName": "",
                  "defaultSpecialty": "Ultrassom",
                  "unitIds": [],
                  "active": true
                }
                """;
        mockMvc.perform(post("/api/v1/marketing/professionals")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(usgSemMedico))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.itemType").value("EXAME"));

        // 3. Consulta SEM profissional -> BLOQUEADO!
        String consultaSemMedico = """
                {
                  "itemType": "CONSULTA",
                  "displayName": "",
                  "defaultSpecialty": "Dermatologia",
                  "unitIds": [],
                  "active": true
                }
                """;
        mockMvc.perform(post("/api/v1/marketing/professionals")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(consultaSemMedico))
                .andExpect(status().isBadRequest());

        // 4. Salvar Medicina do Trabalho (sem médico) na agenda gera legenda limpa (sem " — " sobrando)
        String schedWithService = """
                {
                  "unitId": "%s",
                  "weekStartDate": "2026-12-28",
                  "entries": [
                    {
                      "dayOfWeek": 1,
                      "professionalId": "%s",
                      "professionalDisplayName": "",
                      "specialtyDisplayName": "Medicina do Trabalho",
                      "sortOrder": 0
                    }
                  ]
                }
                """.formatted(LIMA_DUARTE_ID, servId);
        MvcResult savedSched = mockMvc.perform(put("/api/v1/marketing/weekly-schedules")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(schedWithService))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].items[0].itemType").value("SERVICO"))
                .andExpect(jsonPath("$.days[0].items[0].professionalName").value(""))
                .andReturn();

        String caption = objectMapper.readTree(savedSched.getResponse().getContentAsString())
                .get("generatedCaption").asText();
        assertThat(caption).contains("• Medicina do Trabalho");
        assertThat(caption).doesNotContain("Medicina do Trabalho —");
    }

    @Test
    void shouldAllowOneDefaultPerPostTypeAndSafelyDeleteNonDefaultTemplate() throws Exception {
        String avisoTemplateId = "10000000-0000-0000-0000-000000000002";

        // 1. Marcar o Aviso como padrão do tipo AVISO não altera o padrão de AGENDA_SEMANAL
        mockMvc.perform(post("/api/v1/marketing/templates/" + avisoTemplateId + "/set-default"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(avisoTemplateId))
                .andExpect(jsonPath("$.postType").value("AVISO"))
                .andExpect(jsonPath("$.isDefault").value(true));

        // 2. Criar uma base de teste de AGENDA_SEMANAL
        String tempPayload = """
                {
                  "code": "TESTE_EXCLUSAO_PADRAO",
                  "name": "Base Teste Exclusão",
                  "postType": "AGENDA_SEMANAL",
                  "isDefault": false,
                  "active": true
                }
                """;
        MvcResult createdRes = mockMvc.perform(post("/api/v1/marketing/templates")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(tempPayload))
                .andExpect(status().isCreated())
                .andReturn();
        String tempId = objectMapper.readTree(createdRes.getResponse().getContentAsString()).get("id").asText();

        // 3. Promover a base de teste a padrão de AGENDA_SEMANAL substitui a anterior do mesmo tipo, mas mantém AVISO padrão!
        mockMvc.perform(post("/api/v1/marketing/templates/" + tempId + "/set-default"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isDefault").value(true));

        MvcResult listAfterPromote = mockMvc.perform(get("/api/v1/marketing/templates"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode allTemplates = objectMapper.readTree(listAfterPromote.getResponse().getContentAsString());
        boolean originalStillDefault = false;
        boolean tempIsDefault = false;
        boolean avisoStillDefault = false;
        for (JsonNode t : allTemplates) {
            String id = t.get("id").asText();
            if (DEFAULT_TEMPLATE_ID.equals(id)) originalStillDefault = t.get("isDefault").asBoolean();
            if (tempId.equals(id)) tempIsDefault = t.get("isDefault").asBoolean();
            if (avisoTemplateId.equals(id)) avisoStillDefault = t.get("isDefault").asBoolean();
        }
        assertThat(originalStillDefault).isFalse();
        assertThat(tempIsDefault).isTrue();
        assertThat(avisoStillDefault).isTrue();

        // 4. Tentar excluir a base que está marcada como padrão -> BLOQUEADO (400)!
        mockMvc.perform(delete("/api/v1/marketing/templates/" + tempId))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value(org.hamcrest.Matchers.containsString("base padrão não pode ser excluída")));

        // 5. Vincular a base temporária a uma semana salva, devolver o padrão para a base original e excluir a temporária!
        String saveWeekWithTemp = """
                {
                  "unitId": "%s",
                  "weekStartDate": "2027-01-04",
                  "templateId": "%s",
                  "entries": []
                }
                """.formatted(LIMA_DUARTE_ID, tempId);
        mockMvc.perform(put("/api/v1/marketing/weekly-schedules")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(saveWeekWithTemp))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.template.id").value(tempId));

        mockMvc.perform(post("/api/v1/marketing/templates/" + DEFAULT_TEMPLATE_ID + "/set-default"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isDefault").value(true));

        mockMvc.perform(delete("/api/v1/marketing/templates/" + tempId))
                .andExpect(status().isNoContent());

        // 6. A semana salva continua intacta e cai automaticamente na base padrão de AGENDA_SEMANAL (não no Aviso!)
        mockMvc.perform(get("/api/v1/marketing/weekly-schedules")
                        .param("unitId", LIMA_DUARTE_ID)
                        .param("weekStartDate", "2027-01-04"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.template.id").value(DEFAULT_TEMPLATE_ID));
    }

    @Test
    void shouldManageDynamicPostTypesAndExposeSeededSpecialistAssets() throws Exception {
        // 1. Tipos iniciais (incluindo AGENDA_SEMANAL e AGENDA_UNITARIA) + base pronta Especialista + 23 elementos vetoriais
        MvcResult typesRes = mockMvc.perform(get("/api/v1/marketing/post-types"))
                .andExpect(status().isOk())
                .andReturn();
        String typesBody = typesRes.getResponse().getContentAsString();
        assertThat(typesBody).contains("AGENDA_SEMANAL");
        assertThat(typesBody).contains("AGENDA_UNITARIA");

        MvcResult elemsRes = mockMvc.perform(get("/api/v1/marketing/elements"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode elems = objectMapper.readTree(elemsRes.getResponse().getContentAsString());
        assertThat(elems.size()).isGreaterThanOrEqualTo(23);
        assertThat(elemsRes.getResponse().getContentAsString()).contains("Calendário com Relógio");
        assertThat(elemsRes.getResponse().getContentAsString()).contains("Pílula Bipartida — Profissional");

        mockMvc.perform(get("/api/v1/marketing/templates").param("postType", "AGENDA_UNITARIA"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].code").value("AGENDA_UNITARIA_ESPECIALISTA"))
                .andExpect(jsonPath("$[0].isDefault").value(true));

        // 2. Criar tipo personalizado, vincular uma base, bloquear exclusão enquanto vinculado e excluir após remover a base
        String newTypePayload = """
                {
                  "name": "Destaque de Exame",
                  "description": "Divulgação de exames especiais do mês",
                  "icon": "stethoscope",
                  "supportsCarousel": true
                }
                """;
        MvcResult createdType = mockMvc.perform(post("/api/v1/marketing/post-types")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(newTypePayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.code").value("DESTAQUE_DE_EXAME"))
                .andReturn();
        String customCode = objectMapper.readTree(createdType.getResponse().getContentAsString()).get("code").asText();

        String tplForCustom = """
                {
                  "code": "BASE_EXAME_TESTE",
                  "name": "Base Exame Mensal",
                  "postType": "%s",
                  "isDefault": false,
                  "active": true
                }
                """.formatted(customCode);
        MvcResult createdTpl = mockMvc.perform(post("/api/v1/marketing/templates")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(tplForCustom))
                .andExpect(status().isCreated())
                .andReturn();
        String customTplId = objectMapper.readTree(createdTpl.getResponse().getContentAsString()).get("id").asText();

        // Tipo com base vinculada não pode ser excluído
        mockMvc.perform(delete("/api/v1/marketing/post-types/" + customCode))
                .andExpect(status().isBadRequest());

        // Tipo de sistema AGENDA_SEMANAL também não pode ser excluído
        mockMvc.perform(delete("/api/v1/marketing/post-types/AGENDA_SEMANAL"))
                .andExpect(status().isBadRequest());

        // Após excluir a base vinculada, o tipo personalizado pode ser excluído
        mockMvc.perform(delete("/api/v1/marketing/templates/" + customTplId))
                .andExpect(status().isNoContent());
        mockMvc.perform(delete("/api/v1/marketing/post-types/" + customCode))
                .andExpect(status().isNoContent());
    }
}
