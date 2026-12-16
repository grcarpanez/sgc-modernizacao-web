-- =============================================================================
-- V3: Evolução do Estúdio Visual de Marketing
--   1. Corrige padrão do Feed para 1080x1350 (PORTRAIT_4_5)
--   2. Adiciona layout visual por zonas e elementos (feed_layout_json / story_layout_json)
--      nas bases (tmp_marketing_templates)
--   3. Cria a Biblioteca de Elementos reutilizáveis (decorativos e cards com texto)
-- =============================================================================

ALTER TABLE tmp_marketing_templates ADD COLUMN feed_layout_json TEXT;
ALTER TABLE tmp_marketing_templates ADD COLUMN story_layout_json TEXT;

ALTER TABLE tmp_marketing_weeks
    ALTER COLUMN feed_aspect SET DEFAULT 'PORTRAIT_4_5';

UPDATE tmp_marketing_weeks
SET feed_aspect = 'PORTRAIT_4_5'
WHERE feed_aspect = 'PORTRAIT_3_4';

CREATE TABLE tmp_marketing_elements (
    id UUID PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    category VARCHAR(40) NOT NULL DEFAULT 'DECORATIVO',
    element_kind VARCHAR(30) NOT NULL DEFAULT 'DECORATIVO',
    source_type VARCHAR(30) NOT NULL DEFAULT 'SVG_RECOLORABLE',
    svg_content TEXT,
    image_url TEXT,
    default_color VARCHAR(20) NOT NULL DEFAULT '#3B438D',
    secondary_color VARCHAR(20),
    default_width INTEGER NOT NULL DEFAULT 160,
    default_height INTEGER NOT NULL DEFAULT 160,
    text_slots_json TEXT NOT NULL DEFAULT '[]',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_tmp_mkt_elements_active ON tmp_marketing_elements (active, category, name);
