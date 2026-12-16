-- =============================================================================
-- V6: Suporte a Exames (ex.: Ultrassom) e Serviços sem profissional fixo
--     (ex.: Medicina do Trabalho) no cadastro temporário e na agenda semanal.
-- =============================================================================

ALTER TABLE tmp_marketing_professionals ADD COLUMN item_type VARCHAR(20) NOT NULL DEFAULT 'CONSULTA';
ALTER TABLE tmp_marketing_professionals ALTER COLUMN display_name DROP NOT NULL;
ALTER TABLE tmp_marketing_entries ALTER COLUMN professional_display_name DROP NOT NULL;
