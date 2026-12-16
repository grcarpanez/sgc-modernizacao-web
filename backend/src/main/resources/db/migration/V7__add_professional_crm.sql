-- =============================================================================
-- V7: Campo opcional de registro profissional / CRM (ex.: CRM-MG 12345, CRO, CRP)
--     disponível nos 3 tipos (Consulta, Exame e Serviço), pronto para posts
--     individuais com foto do profissional e futura migração para o SGC oficial.
-- =============================================================================

ALTER TABLE tmp_marketing_professionals ADD COLUMN crm VARCHAR(60);
