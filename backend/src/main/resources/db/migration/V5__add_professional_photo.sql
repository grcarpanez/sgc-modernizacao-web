-- =============================================================================
-- V5: Campo opcional de foto do profissional (PNG/JPG/WEBP via upload seguro)
--     para reutilização automática em artes com foto do médico e carrosséis.
-- =============================================================================

ALTER TABLE tmp_marketing_professionals ADD COLUMN photo_url TEXT;
