-- =============================================================================
-- V1: Tabelas temporárias desacopladas do Estúdio de Marketing / Agenda Semanal
-- Prefixo tmp_marketing_* para isolamento total até os cadastros definitivos
-- do SGC (core.unidades, rede.profissionais, rede.subcategorias) entrarem no ar.
-- =============================================================================

CREATE TABLE tmp_marketing_templates (
    id UUID PRIMARY KEY,
    code VARCHAR(60) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    post_type VARCHAR(30) NOT NULL,
    primary_color VARCHAR(20) NOT NULL DEFAULT '#3B438D',
    secondary_color VARCHAR(20) NOT NULL DEFAULT '#238B1E',
    whatsapp_color VARCHAR(20) NOT NULL DEFAULT '#65CF72',
    title_shadow_color VARCHAR(20) NOT NULL DEFAULT '#B4B4B4',
    text_color VARCHAR(20) NOT NULL DEFAULT '#000000',
    background_color VARCHAR(20) NOT NULL DEFAULT '#FFFFFF',
    title_line1 VARCHAR(80) NOT NULL DEFAULT 'AGENDA MÉDICA',
    title_line2 VARCHAR(80) NOT NULL DEFAULT 'DA SEMANA',
    footer_cta_text VARCHAR(80) NOT NULL DEFAULT 'Agende sua consulta',
    background_image_feed_url TEXT,
    background_image_story_url TEXT,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE tmp_marketing_units (
    id UUID PRIMARY KEY,
    legacy_unit_code INTEGER,
    name VARCHAR(120) NOT NULL,
    short_name VARCHAR(80) NOT NULL,
    cnpj VARCHAR(18),
    display_address VARCHAR(220) NOT NULL,
    google_maps_url TEXT,
    contacts_json TEXT NOT NULL DEFAULT '[]',
    default_template_id UUID REFERENCES tmp_marketing_templates(id),
    instagram_business_account_id VARCHAR(100),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE tmp_marketing_professionals (
    id UUID PRIMARY KEY,
    display_name VARCHAR(120) NOT NULL,
    default_specialty VARCHAR(160) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE tmp_marketing_professional_units (
    professional_id UUID NOT NULL REFERENCES tmp_marketing_professionals(id) ON DELETE CASCADE,
    unit_id UUID NOT NULL REFERENCES tmp_marketing_units(id) ON DELETE CASCADE,
    PRIMARY KEY (professional_id, unit_id)
);

CREATE TABLE tmp_marketing_weeks (
    id UUID PRIMARY KEY,
    unit_id UUID NOT NULL REFERENCES tmp_marketing_units(id) ON DELETE CASCADE,
    template_id UUID REFERENCES tmp_marketing_templates(id),
    week_start_date DATE NOT NULL,
    hide_empty_days BOOLEAN NOT NULL DEFAULT TRUE,
    feed_aspect VARCHAR(20) NOT NULL DEFAULT 'PORTRAIT_3_4',
    split_mode VARCHAR(20) NOT NULL DEFAULT 'AUTO',
    story_layout_mode VARCHAR(20) NOT NULL DEFAULT 'AUTO',
    caption TEXT,
    scheduled_at TIMESTAMP WITH TIME ZONE,
    published_image_url TEXT,
    publish_status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_tmp_marketing_weeks_unit_date UNIQUE (unit_id, week_start_date)
);

CREATE TABLE tmp_marketing_entries (
    id UUID PRIMARY KEY,
    week_id UUID NOT NULL REFERENCES tmp_marketing_weeks(id) ON DELETE CASCADE,
    day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 6),
    professional_id UUID REFERENCES tmp_marketing_professionals(id) ON DELETE SET NULL,
    professional_display_name VARCHAR(120) NOT NULL,
    specialty_display_name VARCHAR(160) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_tmp_mkt_units_active ON tmp_marketing_units (active, name);
CREATE INDEX idx_tmp_mkt_prof_active ON tmp_marketing_professionals (active, display_name);
CREATE INDEX idx_tmp_mkt_weeks_unit_start ON tmp_marketing_weeks (unit_id, week_start_date DESC);
CREATE INDEX idx_tmp_mkt_entries_week_day ON tmp_marketing_entries (week_id, day_of_week, sort_order);
