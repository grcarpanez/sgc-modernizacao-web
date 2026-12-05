-- =============================================================================
-- V2: Carga inicial (Seed) — Base padrão do Canva + 6 Unidades ABBAC +
--     Profissionais e Semana Exemplo de Lima Duarte (modelo DAHctNE92XA)
-- =============================================================================

-- 1. Base padrão fiel ao modelo oficial do Canva (DAHctNE92XA)
INSERT INTO tmp_marketing_templates (
    id, code, name, post_type,
    primary_color, secondary_color, whatsapp_color, title_shadow_color,
    text_color, background_color,
    title_line1, title_line2, footer_cta_text,
    is_default, active
) VALUES (
    '10000000-0000-0000-0000-000000000001',
    'AGENDA_PADRAO_ABBAC',
    'Agenda Médica — Padrão Azul e Verde',
    'AGENDA_SEMANAL',
    '#3B438D', '#238B1E', '#65CF72', '#B4B4B4',
    '#000000', '#FFFFFF',
    'AGENDA MÉDICA', 'DA SEMANA', 'Agende sua consulta',
    TRUE, TRUE
);

-- 2. As 6 Unidades ABBAC (contatos ordenados com flag isWhatsapp: false = ícone azul, true = ícone verde)
INSERT INTO tmp_marketing_units (
    id, legacy_unit_code, name, short_name, cnpj, display_address, google_maps_url, contacts_json, default_template_id, active
) VALUES
(
    '20000000-0000-0000-0000-000000000001',
    5,
    'ABBAC Lima Duarte',
    'Lima Duarte',
    '07.030.719/0003-86',
    'Rua Alfredo Catão, 223, Centro - Lima Duarte',
    'https://share.google/tUlrqAExHdCbIRe0B',
    '[{"number":"(32) 3281-2933","isWhatsapp":false},{"number":"(32) 98405-5684","isWhatsapp":true},{"number":"(32) 98414-8580","isWhatsapp":true}]',
    '10000000-0000-0000-0000-000000000001',
    TRUE
),
(
    '20000000-0000-0000-0000-000000000002',
    7,
    'ABBAC Andrelândia',
    'Andrelândia',
    '07.030.719/0006-29',
    'Av. José Bernardino, 61, Centro - Andrelândia',
    NULL,
    '[{"number":"(35) 3325-1345","isWhatsapp":false},{"number":"(35) 98466-1645","isWhatsapp":true},{"number":"(35) 99932-0619","isWhatsapp":true}]',
    '10000000-0000-0000-0000-000000000001',
    TRUE
),
(
    '20000000-0000-0000-0000-000000000003',
    1,
    'ABBAC Bom Jardim de Minas',
    'Bom Jardim de Minas',
    '07.030.719/0002-03',
    'Rua Padre Francisco Rei, 125, Centro - Bom Jardim de Minas',
    NULL,
    '[{"number":"(32) 3292-1455","isWhatsapp":false},{"number":"(32) 98413-7628","isWhatsapp":true},{"number":"(32) 98413-5816","isWhatsapp":true}]',
    '10000000-0000-0000-0000-000000000001',
    TRUE
),
(
    '20000000-0000-0000-0000-000000000004',
    4,
    'ABBAC Juiz de Fora',
    'Juiz de Fora',
    '07.030.719/0001-14',
    'Av. Barão do Rio Branco, 2288/1907, Centro - Juiz de Fora',
    NULL,
    '[{"number":"(32) 3215-8688","isWhatsapp":false},{"number":"(32) 98405-5352","isWhatsapp":true}]',
    '10000000-0000-0000-0000-000000000001',
    TRUE
),
(
    '20000000-0000-0000-0000-000000000005',
    0,
    'ABBAC Rio Novo',
    'Rio Novo',
    '07.030.719/0005-48',
    'Travessa Silva Ribeiro, 45, Centro - Rio Novo',
    NULL,
    '[{"number":"(32) 3274-1690","isWhatsapp":false},{"number":"(32) 98413-7621","isWhatsapp":true}]',
    '10000000-0000-0000-0000-000000000001',
    TRUE
),
(
    '20000000-0000-0000-0000-000000000006',
    10,
    'ABBAC Santos Dumont',
    'Santos Dumont',
    '07.030.719/0009-71',
    'Av. Getúlio Vargas, 223 - Santos Dumont',
    NULL,
    '[{"number":"(32) 3251-3085","isWhatsapp":false},{"number":"(32) 98433-5044","isWhatsapp":true}]',
    '10000000-0000-0000-0000-000000000001',
    TRUE
);

-- 3. Profissionais iniciais (extraídos do modelo de Lima Duarte — já com grafia corrigida!)
INSERT INTO tmp_marketing_professionals (id, display_name, default_specialty, active) VALUES
('30000000-0000-0000-0000-000000000001', 'Dr. Valmir', 'Ginecologia', TRUE),
('30000000-0000-0000-0000-000000000002', 'Gabriela', 'Psicologia', TRUE),
('30000000-0000-0000-0000-000000000003', 'Dr. Carlos', 'Psiquiatria', TRUE),
('30000000-0000-0000-0000-000000000004', 'Dr. Caio', 'Pós-graduado em Gastroenterologia', TRUE),
('30000000-0000-0000-0000-000000000005', 'Nádia', 'Neuropsicologia', TRUE),
('30000000-0000-0000-0000-000000000006', 'Dr. Leopoldo', 'Ortopedia', TRUE),
('30000000-0000-0000-0000-000000000007', 'Dr. Wagner', 'Cirurgia Geral', TRUE),
('30000000-0000-0000-0000-000000000008', 'Dr. Rodrigo', 'Cardiologia', TRUE),
('30000000-0000-0000-0000-000000000009', 'Dra. Juliana', 'Endocrinologia', TRUE),
('30000000-0000-0000-0000-000000000010', 'Raone', 'Homeopatia e Auriculoterapia', TRUE),
('30000000-0000-0000-0000-000000000011', 'Danieli', 'Psicologia', TRUE);

-- Vínculo dos profissionais iniciais com Lima Duarte
INSERT INTO tmp_marketing_professional_units (professional_id, unit_id) VALUES
('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001'),
('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001'),
('30000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001'),
('30000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000001'),
('30000000-0000-0000-0000-000000000006', '20000000-0000-0000-0000-000000000001'),
('30000000-0000-0000-0000-000000000007', '20000000-0000-0000-0000-000000000001'),
('30000000-0000-0000-0000-000000000008', '20000000-0000-0000-0000-000000000001'),
('30000000-0000-0000-0000-000000000009', '20000000-0000-0000-0000-000000000001'),
('30000000-0000-0000-0000-000000000010', '20000000-0000-0000-0000-000000000001'),
('30000000-0000-0000-0000-000000000011', '20000000-0000-0000-0000-000000000001');

-- 4. Semana exemplo de Lima Duarte (07/12/2026) — já com Sábado 12/12 calculado automaticamente e Psicologia sem erro!
INSERT INTO tmp_marketing_weeks (
    id, unit_id, template_id, week_start_date, hide_empty_days, feed_aspect, split_mode, story_layout_mode, publish_status
) VALUES (
    '40000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    DATE '2026-12-07',
    TRUE,
    'PORTRAIT_3_4',
    'AUTO',
    'AUTO',
    'DRAFT'
);

INSERT INTO tmp_marketing_entries (id, week_id, day_of_week, professional_id, professional_display_name, specialty_display_name, sort_order) VALUES
-- Segunda-feira (07/12)
('50000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 1, '30000000-0000-0000-0000-000000000001', 'Dr. Valmir', 'Ginecologia', 0),
('50000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000001', 1, '30000000-0000-0000-0000-000000000002', 'Gabriela', 'Psicologia', 1),
-- Terça-feira (08/12)
('50000000-0000-0000-0000-000000000003', '40000000-0000-0000-0000-000000000001', 2, '30000000-0000-0000-0000-000000000003', 'Dr. Carlos', 'Psiquiatria', 0),
-- Quarta-feira (09/12)
('50000000-0000-0000-0000-000000000004', '40000000-0000-0000-0000-000000000001', 3, '30000000-0000-0000-0000-000000000004', 'Dr. Caio', 'Pós-graduado em Gastroenterologia', 0),
('50000000-0000-0000-0000-000000000005', '40000000-0000-0000-0000-000000000001', 3, '30000000-0000-0000-0000-000000000002', 'Gabriela', 'Psicologia', 1),
('50000000-0000-0000-0000-000000000006', '40000000-0000-0000-0000-000000000001', 3, '30000000-0000-0000-0000-000000000005', 'Nádia', 'Neuropsicologia', 2),
-- Quinta-feira (10/12)
('50000000-0000-0000-0000-000000000007', '40000000-0000-0000-0000-000000000001', 4, '30000000-0000-0000-0000-000000000006', 'Dr. Leopoldo', 'Ortopedia', 0),
('50000000-0000-0000-0000-000000000008', '40000000-0000-0000-0000-000000000001', 4, '30000000-0000-0000-0000-000000000007', 'Dr. Wagner', 'Cirurgia Geral', 1),
('50000000-0000-0000-0000-000000000009', '40000000-0000-0000-0000-000000000001', 4, '30000000-0000-0000-0000-000000000008', 'Dr. Rodrigo', 'Cardiologia', 2),
('50000000-0000-0000-0000-000000000010', '40000000-0000-0000-0000-000000000001', 4, '30000000-0000-0000-0000-000000000002', 'Gabriela', 'Psicologia', 3),
-- Sexta-feira (11/12)
('50000000-0000-0000-0000-000000000011', '40000000-0000-0000-0000-000000000001', 5, '30000000-0000-0000-0000-000000000009', 'Dra. Juliana', 'Endocrinologia', 0),
-- Sábado (12/12)
('50000000-0000-0000-0000-000000000012', '40000000-0000-0000-0000-000000000001', 6, '30000000-0000-0000-0000-000000000010', 'Raone', 'Homeopatia e Auriculoterapia', 0),
('50000000-0000-0000-0000-000000000013', '40000000-0000-0000-0000-000000000001', 6, '30000000-0000-0000-0000-000000000005', 'Nádia', 'Neuropsicologia', 1),
('50000000-0000-0000-0000-000000000014', '40000000-0000-0000-0000-000000000001', 6, '30000000-0000-0000-0000-000000000011', 'Danieli', 'Psicologia', 2);
