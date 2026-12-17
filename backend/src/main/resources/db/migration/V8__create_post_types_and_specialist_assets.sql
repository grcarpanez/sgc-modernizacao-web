-- =============================================================================
-- V8: Cadastro dinâmico de Tipos de Post + 10 Elementos Vetoriais SVG novos
--     (recriados do zero, 100% vetoriais e recoloríveis) + Base pronta
--     "Agenda Unitária — Especialista (Padrão)" (Feed 1080x1350 e Story 1080x1920)
-- =============================================================================

-- 1. Tabela de Tipos de Post cadastráveis pelo usuário
CREATE TABLE tmp_marketing_post_types (
    code VARCHAR(40) PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    description VARCHAR(240),
    icon VARCHAR(40) NOT NULL DEFAULT 'sparkles',
    supports_carousel BOOLEAN NOT NULL DEFAULT TRUE,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 100,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Amplia coluna post_type em tmp_marketing_templates para suportar códigos de novos tipos
ALTER TABLE tmp_marketing_templates ALTER COLUMN post_type TYPE VARCHAR(40);

-- 2. Seed inicial dos Tipos de Post
INSERT INTO tmp_marketing_post_types (code, name, description, icon, supports_carousel, is_system, sort_order, active) VALUES
    ('AGENDA_SEMANAL', 'Agenda Semanal', 'Grade semanal de Segunda a Sábado com motor inteligente por faixas e carrossel automático.', 'calendar', TRUE, TRUE, 10, TRUE),
    ('AGENDA_UNITARIA', 'Agenda Unitária (Especialista)', 'Arte individual de um profissional com foto e data — ou vários cards dos médicos do mesmo dia.', 'user', TRUE, FALSE, 20, TRUE),
    ('AVISO', 'Aviso / Comunicado', 'Comunicados, feriados, horários especiais e avisos rápidos com textos editáveis.', 'megaphone', TRUE, FALSE, 30, TRUE),
    ('CAMPANHA', 'Campanha / Divulgação', 'Campanhas mensais (Outubro Rosa, Novembro Azul, exames e ações especiais).', 'sparkles', TRUE, FALSE, 40, TRUE),
    ('CARROSSEL_DIA', 'Carrossel Diário', 'Sequência de cards para destacar especialidades ou novidades em carrossel.', 'layers', TRUE, FALSE, 50, TRUE);

-- Garante que o Aviso inicial seja padrão do tipo AVISO caso nenhum outro AVISO esteja marcado
UPDATE tmp_marketing_templates
SET is_default = TRUE
WHERE id = '10000000-0000-0000-0000-000000000002'
  AND NOT EXISTS (
      SELECT 1 FROM tmp_marketing_templates WHERE post_type = 'AVISO' AND is_default = TRUE
  );

-- 3. Novos Elementos Vetoriais SVG (100% recriados do zero, nítidos e recoloríveis)
INSERT INTO tmp_marketing_elements (
    id, name, category, element_kind, source_type, svg_content, image_url, default_color, secondary_color, default_width, default_height, text_slots_json, active
) VALUES
-- 14) Ícone Calendário com Relógio (traço limpo)
(
    '60000000-0000-0000-0000-000000000014',
    'Calendário com Relógio (Traço)',
    'AGENDA',
    'DECORATIVO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 130 120" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"><rect x="10" y="20" width="84" height="72" rx="10"/><line x1="10" y1="38" x2="94" y2="38"/><line x1="28" y1="10" x2="28" y2="26"/><line x1="52" y1="10" x2="52" y2="26"/><line x1="76" y1="10" x2="76" y2="26"/><line x1="34" y1="38" x2="34" y2="92"/><line x1="58" y1="38" x2="58" y2="92"/><line x1="10" y1="56" x2="94" y2="56"/><line x1="10" y1="74" x2="66" y2="74"/><circle cx="94" cy="86" r="24" fill="#FFFFFF" stroke="currentColor" stroke-width="4.5"/><polyline points="94,74 94,87 104,92" stroke="currentColor" stroke-width="4.5"/></svg>',
    NULL,
    '#639F57',
    NULL,
    110,
    102,
    '[]',
    TRUE
),
-- 15) Crachá Médico / Especialista
(
    '60000000-0000-0000-0000-000000000015',
    'Crachá Ícone Médico',
    'SAUDE',
    'DECORATIVO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><rect x="4" y="4" width="92" height="92" rx="18" fill="currentColor"/><circle cx="50" cy="31" r="13" fill="#FFFFFF"/><path d="M24 78 C24 59 35 50 50 50 C65 50 76 59 76 78 Z" fill="#FFFFFF"/><path d="M39 53 V64 C39 70 44 74 50 74 C56 74 61 70 61 64 V53" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="61" cy="65" r="4" fill="currentColor"/></svg>',
    NULL,
    '#3B438D',
    NULL,
    84,
    84,
    '[]',
    TRUE
),
-- 16) Crachá Telefone / Contato
(
    '60000000-0000-0000-0000-000000000016',
    'Crachá Ícone Telefone',
    'AGENDA',
    'DECORATIVO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><rect x="4" y="4" width="92" height="92" rx="18" fill="currentColor"/><circle cx="50" cy="50" r="28" fill="#FFFFFF"/><path d="M62.5 57.5c-1.7-.9-3.7-1.9-5.1-2.2-1-.2-1.8.2-2.5.9l-2.3 2.3c-4.3-2.2-7.8-5.7-10-10l2.3-2.3c.7-.7 1.1-1.5.9-2.5-.3-1.4-1.3-3.4-2.2-5.1-.8-1.4-2-2.1-3.5-2.1h-3.2c-1.9 0-3.3 1.5-3.1 3.4 1.1 11.7 10.5 21.1 22.2 22.2 1.9.2 3.4-1.2 3.4-3.1v-3.2c0-1.5-.7-2.7-2.1-3.5z" fill="currentColor"/></svg>',
    NULL,
    '#3B438D',
    NULL,
    84,
    84,
    '[]',
    TRUE
),
-- 17) Crachá Localização / Pin
(
    '60000000-0000-0000-0000-000000000017',
    'Crachá Ícone Localização',
    'AGENDA',
    'DECORATIVO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><rect x="4" y="4" width="92" height="92" rx="18" fill="currentColor"/><path d="M50 20 C36 20 26 30 26 43 C26 59 50 78 50 78 C50 78 74 59 74 43 C74 30 64 20 50 20 Z" fill="none" stroke="#FFFFFF" stroke-width="5.5" stroke-linejoin="round"/><circle cx="50" cy="43" r="8.5" fill="none" stroke="#FFFFFF" stroke-width="5"/><ellipse cx="50" cy="81" rx="22" ry="5" fill="none" stroke="#FFFFFF" stroke-width="4"/></svg>',
    NULL,
    '#3B438D',
    NULL,
    84,
    84,
    '[]',
    TRUE
),
-- 18) Faixa Lateral Decorativa (Bloco Vertical Recolorível)
(
    '60000000-0000-0000-0000-000000000018',
    'Faixa Lateral Decorativa',
    'DECORATIVO',
    'DECORATIVO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 220 1350" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="220" height="1350" fill="currentColor"/></svg>',
    NULL,
    '#3B438D',
    NULL,
    214,
    1350,
    '[]',
    TRUE
),
-- 19) Textura Geométrica Sutil (Fundo Arquitetônico Claro)
(
    '60000000-0000-0000-0000-000000000019',
    'Textura Geométrica Sutil (Fundo)',
    'DECORATIVO',
    'DECORATIVO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 880 1350" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><g fill="currentColor"><rect x="0" y="0" width="210" height="165" fill-opacity="0.35"/><polygon points="210,0 265,35 265,180 210,165" fill-opacity="0.22"/><rect x="610" y="60" width="120" height="140" fill-opacity="0.30"/><polygon points="730,60 775,90 775,215 730,200" fill-opacity="0.18"/><rect x="0" y="1090" width="160" height="260" fill-opacity="0.32"/><rect x="160" y="1210" width="150" height="140" fill-opacity="0.22"/><polygon points="160,1090 215,1125 215,1210 160,1210" fill-opacity="0.18"/></g></svg>',
    NULL,
    '#E8EDF5',
    NULL,
    880,
    1350,
    '[]',
    TRUE
),
-- 20) Sombra Suave Horizontal (para debaixo de faixas inclinadas)
(
    '60000000-0000-0000-0000-000000000020',
    'Sombra Suave Horizontal',
    'DECORATIVO',
    'DECORATIVO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 400 60" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="softShadowGrad" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="currentColor" stop-opacity="0.48"/><stop offset="65%" stop-color="currentColor" stop-opacity="0.18"/><stop offset="100%" stop-color="currentColor" stop-opacity="0"/></radialGradient></defs><ellipse cx="200" cy="30" rx="190" ry="22" fill="url(#softShadowGrad)"/></svg>',
    NULL,
    '#64748B',
    NULL,
    360,
    46,
    '[]',
    TRUE
),
-- 21) Pílula Bipartida com Texto — Profissional
(
    '60000000-0000-0000-0000-000000000021',
    'Pílula Bipartida — Profissional',
    'CARDS',
    'CARD_COM_TEXTO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 460 88" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="2" width="456" height="84" rx="14" fill="currentColor"/><path d="M16 2 H90 V86 H16 Q2 86 2 72 V16 Q2 2 16 2 Z" fill="#3B438D"/><circle cx="46" cy="29" r="11" fill="#FFFFFF"/><path d="M24 70 C24 54 33 46 46 46 C59 46 68 54 68 70 Z" fill="#FFFFFF"/><path d="M37 49 V58 C37 63 41 66 46 66 C51 66 55 63 55 58 V49" fill="none" stroke="#3B438D" stroke-width="3.2" stroke-linecap="round"/></svg>',
    NULL,
    '#639F57',
    '#3B438D',
    440,
    84,
    '[{"id":"slot-pill-prof","label":"Nome do Profissional","defaultText":"Nome do Profissional","xPct":22,"yPct":14,"wPct":75,"hPct":72,"fontSize":28,"fontWeight":"bold","color":"#FFFFFF","align":"left"}]',
    TRUE
),
-- 22) Pílula Bipartida com Texto — Telefone
(
    '60000000-0000-0000-0000-000000000022',
    'Pílula Bipartida — Telefone',
    'CARDS',
    'CARD_COM_TEXTO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 460 88" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="2" width="456" height="84" rx="14" fill="currentColor"/><path d="M16 2 H90 V86 H16 Q2 86 2 72 V16 Q2 2 16 2 Z" fill="#3B438D"/><circle cx="46" cy="44" r="24" fill="#FFFFFF"/><path d="M56.5 50.5c-1.4-.8-3.1-1.6-4.3-1.8-.8-.2-1.5.2-2.1.8l-1.9 1.9c-3.6-1.8-6.6-4.8-8.4-8.4l1.9-1.9c.6-.6.9-1.3.8-2.1-.3-1.2-1.1-2.9-1.8-4.3-.7-1.2-1.7-1.8-3-1.8h-2.7c-1.6 0-2.8 1.3-2.6 2.9.9 9.9 8.8 17.8 18.7 18.7 1.6.2 2.9-1 2.9-2.6v-2.7c0-1.3-.6-2.3-1.8-3z" fill="#3B438D"/></svg>',
    NULL,
    '#639F57',
    '#3B438D',
    440,
    84,
    '[{"id":"slot-pill-tel","label":"Telefone / WhatsApp","defaultText":"(00) 00000-0000","xPct":22,"yPct":14,"wPct":75,"hPct":72,"fontSize":30,"fontWeight":"bold","color":"#FFFFFF","align":"left"}]',
    TRUE
),
-- 23) Pílula Bipartida com Texto — Endereço
(
    '60000000-0000-0000-0000-000000000023',
    'Pílula Bipartida — Endereço',
    'CARDS',
    'CARD_COM_TEXTO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 460 112" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="2" width="456" height="108" rx="14" fill="currentColor"/><path d="M16 2 H90 V110 H16 Q2 110 2 96 V16 Q2 2 16 2 Z" fill="#3B438D"/><path d="M46 27 C35 27 27 35 27 46 C27 59 46 76 46 76 C46 76 65 59 65 46 C65 35 57 27 46 27 Z" fill="none" stroke="#FFFFFF" stroke-width="4.8" stroke-linejoin="round"/><circle cx="46" cy="46" r="7" fill="none" stroke="#FFFFFF" stroke-width="4.2"/><ellipse cx="46" cy="79" rx="18" ry="4.2" fill="none" stroke="#FFFFFF" stroke-width="3.6"/></svg>',
    NULL,
    '#639F57',
    '#3B438D',
    440,
    108,
    '[{"id":"slot-pill-end","label":"Endereço","defaultText":"Rua Exemplo, 125 - Centro","xPct":22,"yPct":10,"wPct":75,"hPct":80,"fontSize":22,"fontWeight":"bold","color":"#FFFFFF","align":"left"}]',
    TRUE
);

-- 4. Base Pronta e 100% Editável: Agenda Unitária — Especialista (Padrão)
INSERT INTO tmp_marketing_templates (
    id, code, name, post_type,
    primary_color, secondary_color, whatsapp_color, title_shadow_color,
    text_color, background_color,
    title_line1, title_line2, footer_cta_text,
    feed_layout_json, story_layout_json,
    is_default, active
) VALUES (
    '10000000-0000-0000-0000-000000000003',
    'AGENDA_UNITARIA_ESPECIALISTA',
    'Agenda Unitária — Especialista (Padrão)',
    'AGENDA_UNITARIA',
    '#3B438D', '#639F57', '#65CF72', '#B4B4B4',
    '#1E2554', '#FFFFFF',
    'ESPECIALISTA', '', 'Faça seu agendamento!',
    '{"zones":[{"id":"zone-spec-kicker","type":"CAMPO_TEXTO","label":"Etiqueta Especialista","x":170,"y":158,"width":355,"height":66,"rotation":-1.8,"textStyle":{"defaultText":"ESPECIALISTA","fontSize":38,"fontWeight":"bold","fontFamily":"body","color":"#FFFFFF","backgroundColor":"#639F57","borderRadius":8,"align":"center","binding":"FIXED"}},{"id":"zone-spec-title","type":"CAMPO_TEXTO","label":"Especialidade do Profissional","x":44,"y":210,"width":992,"height":146,"rotation":-1.8,"textStyle":{"defaultText":"Especialidade","fontSize":80,"fontWeight":"bold","fontFamily":"body","color":"#FFFFFF","backgroundColor":"#3B438D","borderRadius":14,"align":"center","binding":"PROFESSIONAL_SPECIALTY","fieldLabel":"Especialidade","autoFit":true}},{"id":"zone-spec-date","type":"CAMPO_TEXTO","label":"Data do Atendimento","x":68,"y":564,"width":456,"height":74,"rotation":0,"textStyle":{"defaultText":"27 de Outubro","fontSize":48,"fontWeight":"bold","fontFamily":"body","color":"#3B438D","align":"left","binding":"EVENT_DATE","fieldLabel":"Data do Atendimento","dateFormat":"LONG_PT","autoFit":true}},{"id":"zone-spec-prof","type":"CAMPO_TEXTO","label":"Nome do Profissional","x":70,"y":658,"width":438,"height":84,"rotation":0,"textStyle":{"defaultText":"Nome do Profissional","fontSize":30,"fontWeight":"bold","fontFamily":"body","color":"#FFFFFF","backgroundColor":"#639F57","borderRadius":14,"align":"left","binding":"PROFESSIONAL_NAME","fieldLabel":"Profissional","badgeIcon":"doctor","badgeBgColor":"#3B438D","autoFit":true}},{"id":"zone-spec-phone","type":"CAMPO_TEXTO","label":"Telefone da Unidade","x":70,"y":760,"width":438,"height":84,"rotation":0,"textStyle":{"defaultText":"(00) 00000-0000","fontSize":31,"fontWeight":"bold","fontFamily":"body","color":"#FFFFFF","backgroundColor":"#639F57","borderRadius":14,"align":"left","binding":"UNIT_PHONE","fieldLabel":"Telefone / WhatsApp","badgeIcon":"phone","badgeBgColor":"#3B438D","autoFit":true}},{"id":"zone-spec-address","type":"CAMPO_TEXTO","label":"Endereço da Unidade","x":70,"y":862,"width":438,"height":114,"rotation":0,"textStyle":{"defaultText":"Endereço da Unidade","fontSize":23,"fontWeight":"bold","fontFamily":"body","color":"#FFFFFF","backgroundColor":"#639F57","borderRadius":14,"align":"left","binding":"UNIT_ADDRESS","fieldLabel":"Endereço","badgeIcon":"pin","badgeBgColor":"#3B438D","autoFit":true}},{"id":"zone-spec-photo","type":"FOTO_PROFISSIONAL","label":"Foto do Profissional","x":548,"y":384,"width":456,"height":594,"rotation":0,"photoStyle":{"shape":"rounded","borderRadius":34,"borderColor":"#639F57","borderWidth":8,"backgroundColor":"#E2E8F0","fitMode":"cover"}},{"id":"zone-spec-cta","type":"CAMPO_TEXTO","label":"Chamada Agendamento","x":88,"y":1062,"width":790,"height":74,"rotation":0,"textStyle":{"defaultText":"Faça seu agendamento!","fontSize":52,"fontWeight":"bold","fontFamily":"body","color":"#3B438D","align":"center","binding":"FIXED"}}],"placedElements":[{"id":"el-spec-geo","elementId":"60000000-0000-0000-0000-000000000019","x":0,"y":0,"width":880,"height":1350,"rotation":0,"colorOverride":"#E8EDF5","textValues":{}},{"id":"el-spec-bar","elementId":"60000000-0000-0000-0000-000000000018","x":866,"y":0,"width":214,"height":1350,"rotation":0,"colorOverride":"#3B438D","textValues":{}},{"id":"el-spec-shadow","elementId":"60000000-0000-0000-0000-000000000020","x":140,"y":356,"width":380,"height":44,"rotation":0,"colorOverride":"#64748B","textValues":{}},{"id":"el-spec-cal","elementId":"60000000-0000-0000-0000-000000000014","x":76,"y":458,"width":106,"height":98,"rotation":0,"colorOverride":"#639F57","textValues":{}},{"id":"el-spec-logo","elementId":"60000000-0000-0000-0000-000000000002","x":415,"y":1190,"width":250,"height":104,"rotation":0,"textValues":{}}]}',
    '{"zones":[{"id":"zone-spec-kicker-st","type":"CAMPO_TEXTO","label":"Etiqueta Especialista","x":170,"y":240,"width":355,"height":66,"rotation":-1.8,"textStyle":{"defaultText":"ESPECIALISTA","fontSize":38,"fontWeight":"bold","fontFamily":"body","color":"#FFFFFF","backgroundColor":"#639F57","borderRadius":8,"align":"center","binding":"FIXED"}},{"id":"zone-spec-title-st","type":"CAMPO_TEXTO","label":"Especialidade do Profissional","x":44,"y":292,"width":992,"height":152,"rotation":-1.8,"textStyle":{"defaultText":"Especialidade","fontSize":80,"fontWeight":"bold","fontFamily":"body","color":"#FFFFFF","backgroundColor":"#3B438D","borderRadius":14,"align":"center","binding":"PROFESSIONAL_SPECIALTY","fieldLabel":"Especialidade","autoFit":true}},{"id":"zone-spec-date-st","type":"CAMPO_TEXTO","label":"Data do Atendimento","x":68,"y":760,"width":456,"height":74,"rotation":0,"textStyle":{"defaultText":"27 de Outubro","fontSize":48,"fontWeight":"bold","fontFamily":"body","color":"#3B438D","align":"left","binding":"EVENT_DATE","fieldLabel":"Data do Atendimento","dateFormat":"LONG_PT","autoFit":true}},{"id":"zone-spec-prof-st","type":"CAMPO_TEXTO","label":"Nome do Profissional","x":70,"y":862,"width":438,"height":88,"rotation":0,"textStyle":{"defaultText":"Nome do Profissional","fontSize":30,"fontWeight":"bold","fontFamily":"body","color":"#FFFFFF","backgroundColor":"#639F57","borderRadius":14,"align":"left","binding":"PROFESSIONAL_NAME","fieldLabel":"Profissional","badgeIcon":"doctor","badgeBgColor":"#3B438D","autoFit":true}},{"id":"zone-spec-phone-st","type":"CAMPO_TEXTO","label":"Telefone da Unidade","x":70,"y":972,"width":438,"height":88,"rotation":0,"textStyle":{"defaultText":"(00) 00000-0000","fontSize":31,"fontWeight":"bold","fontFamily":"body","color":"#FFFFFF","backgroundColor":"#639F57","borderRadius":14,"align":"left","binding":"UNIT_PHONE","fieldLabel":"Telefone / WhatsApp","badgeIcon":"phone","badgeBgColor":"#3B438D","autoFit":true}},{"id":"zone-spec-address-st","type":"CAMPO_TEXTO","label":"Endereço da Unidade","x":70,"y":1082,"width":438,"height":124,"rotation":0,"textStyle":{"defaultText":"Endereço da Unidade","fontSize":23,"fontWeight":"bold","fontFamily":"body","color":"#FFFFFF","backgroundColor":"#639F57","borderRadius":14,"align":"left","binding":"UNIT_ADDRESS","fieldLabel":"Endereço","badgeIcon":"pin","badgeBgColor":"#3B438D","autoFit":true}},{"id":"zone-spec-photo-st","type":"FOTO_PROFISSIONAL","label":"Foto do Profissional","x":548,"y":530,"width":456,"height":676,"rotation":0,"photoStyle":{"shape":"rounded","borderRadius":34,"borderColor":"#639F57","borderWidth":8,"backgroundColor":"#E2E8F0","fitMode":"cover"}},{"id":"zone-spec-cta-st","type":"CAMPO_TEXTO","label":"Chamada Agendamento","x":88,"y":1360,"width":790,"height":78,"rotation":0,"textStyle":{"defaultText":"Faça seu agendamento!","fontSize":54,"fontWeight":"bold","fontFamily":"body","color":"#3B438D","align":"center","binding":"FIXED"}}],"placedElements":[{"id":"el-spec-geo-st","elementId":"60000000-0000-0000-0000-000000000019","x":0,"y":0,"width":880,"height":1920,"rotation":0,"colorOverride":"#E8EDF5","textValues":{}},{"id":"el-spec-bar-st","elementId":"60000000-0000-0000-0000-000000000018","x":866,"y":0,"width":214,"height":1920,"rotation":0,"colorOverride":"#3B438D","textValues":{}},{"id":"el-spec-shadow-st","elementId":"60000000-0000-0000-0000-000000000020","x":140,"y":444,"width":380,"height":44,"rotation":0,"colorOverride":"#64748B","textValues":{}},{"id":"el-spec-cal-st","elementId":"60000000-0000-0000-0000-000000000014","x":76,"y":650,"width":106,"height":98,"rotation":0,"colorOverride":"#639F57","textValues":{}},{"id":"el-spec-logo-st","elementId":"60000000-0000-0000-0000-000000000002","x":400,"y":1520,"width":280,"height":116,"rotation":0,"textValues":{}}]}',
    TRUE, TRUE
);
