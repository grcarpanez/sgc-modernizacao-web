-- =============================================================================
-- V4: Seed inicial da Biblioteca de Elementos (Saúde, Aviso, Agenda, Logo ABBAC
--     recolorível e Card Comunicado Importante com exclamação verde 3D)
--     + Layouts padrão das Bases (Feed 1080x1350 e Story 1080x1920)
-- =============================================================================

-- 1. Atualiza a Base Padrão da Agenda Semanal com zonas demarcadas iniciais (Feed 1080x1350 e Story 1080x1920)
UPDATE tmp_marketing_templates
SET
    feed_layout_json = '{"zones":[{"id":"zone-agenda-feed","type":"CONTEUDO_AGENDA","label":"Agenda Médica","x":48,"y":208,"width":984,"height":858},{"id":"zone-contatos-feed","type":"CONTATOS_UNIDADE","label":"Contatos da Unidade","x":42,"y":1150,"width":996,"height":162,"contactFields":{"includePhones":true,"includeAddress":true,"includeEmail":false}}],"placedElements":[]}',
    story_layout_json = '{"zones":[{"id":"zone-agenda-story","type":"CONTEUDO_AGENDA","label":"Agenda Médica","x":54,"y":280,"width":972,"height":1320},{"id":"zone-contatos-story","type":"CONTATOS_UNIDADE","label":"Contatos da Unidade","x":44,"y":1685,"width":992,"height":185,"contactFields":{"includePhones":true,"includeAddress":true,"includeEmail":false}}],"placedElements":[]}'
WHERE id = '10000000-0000-0000-0000-000000000001';

-- 2. Base pronta de exemplo para Avisos (estilo Comunicado Importante ABBAC)
INSERT INTO tmp_marketing_templates (
    id, code, name, post_type,
    primary_color, secondary_color, whatsapp_color, title_shadow_color,
    text_color, background_color,
    title_line1, title_line2, footer_cta_text,
    feed_layout_json, story_layout_json,
    is_default, active
) VALUES (
    '10000000-0000-0000-0000-000000000002',
    'AVISO_COMUNICADO_ABBAC',
    'Aviso — Comunicado Importante (Fundo Azul)',
    'AVISO',
    '#3B438D', '#238B1E', '#65CF72', '#262C63',
    '#1E2554', '#3B438D',
    'AVISO', '', 'Fale conosco',
    '{"zones":[{"id":"zone-aviso-livre","type":"AREA_LIVRE","label":"Área Livre do Aviso","x":110,"y":160,"width":860,"height":980}],"placedElements":[{"id":"el-card-aviso-1","elementId":"60000000-0000-0000-0000-000000000001","x":110,"y":165,"width":860,"height":960,"rotation":0,"colorOverride":"#238B1E","textValues":{"slot-titulo-1":"Comunicado","slot-titulo-2":"Importante","slot-abertura":"Informamos que, devido ao feriado,","slot-destaque":"estaremos fechados nos dias 20 e 21 de Novembro.","slot-retorno":"Retornaremos com nossas atividades normalmente na segunda-feira, dia 23 de Novembro.","slot-rodape":"Agradecemos a compreensão!"}},{"id":"el-logo-aviso-1","elementId":"60000000-0000-0000-0000-000000000002","x":390,"y":1190,"width":300,"height":124,"rotation":0,"colorOverride":"#FFFFFF","monochromeTint":true,"textValues":{}}]}',
    '{"zones":[{"id":"zone-aviso-livre-st","type":"AREA_LIVRE","label":"Área Livre do Aviso","x":100,"y":360,"width":880,"height":1080}],"placedElements":[{"id":"el-card-aviso-st","elementId":"60000000-0000-0000-0000-000000000001","x":100,"y":370,"width":880,"height":1020,"rotation":0,"colorOverride":"#238B1E","textValues":{"slot-titulo-1":"Comunicado","slot-titulo-2":"Importante","slot-abertura":"Informamos que, devido ao feriado,","slot-destaque":"estaremos fechados nos dias 20 e 21 de Novembro.","slot-retorno":"Retornaremos com nossas atividades normalmente na segunda-feira, dia 23 de Novembro.","slot-rodape":"Agradecemos a compreensão!"}},{"id":"el-logo-aviso-st","elementId":"60000000-0000-0000-0000-000000000002","x":380,"y":1520,"width":320,"height":132,"rotation":0,"colorOverride":"#FFFFFF","monochromeTint":true,"textValues":{}}]}',
    FALSE, TRUE
);

-- 3. Biblioteca de Elementos (12 elementos iniciais: Cards com Texto, Logo ABBAC recolorível, Saúde, Aviso e Agenda)
INSERT INTO tmp_marketing_elements (
    id, name, category, element_kind, source_type, svg_content, image_url, default_color, secondary_color, default_width, default_height, text_slots_json, active
) VALUES
-- 1) Card Comunicado Importante (recorte limpo vetorial com hexágono verde 3D + recorte no topo + 6 áreas de texto!)
(
    '60000000-0000-0000-0000-000000000001',
    'Card Comunicado Importante (!)',
    'CARDS',
    'CARD_COM_TEXTO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 860 960" xmlns="http://www.w3.org/2000/svg"><defs><filter id="cardShadow" x="-8%" y="-8%" width="116%" height="116%"><feDropShadow dx="0" dy="10" stdDeviation="16" flood-color="#000000" flood-opacity="0.16"/></filter><linearGradient id="hexGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#69C455"/><stop offset="55%" stop-color="currentColor"/><stop offset="100%" stop-color="#145A11"/></linearGradient></defs><path d="M56 160 H292 C314 160 326 172 340 198 C362 238 394 256 430 256 C466 256 498 238 520 198 C534 172 546 160 568 160 H804 Q844 160 844 200 V900 Q844 940 804 940 H56 Q16 940 16 900 V200 Q16 160 56 160 Z" fill="#FFFFFF" filter="url(#cardShadow)"/><rect x="74" y="294" width="712" height="152" rx="46" fill="none" stroke="currentColor" stroke-width="2.5"/><g transform="translate(430, 128) rotate(10)" filter="url(#cardShadow)"><path d="M0 -98 L82 -50 Q94 -43 94 -29 V29 Q94 43 82 50 L0 98 Q-12 105 -24 98 L-82 50 Q-94 43 -94 29 V-29 Q-94 -43 -82 -50 L-24 -98 Q-12 -105 0 -98 Z" fill="url(#hexGrad)"/><path d="M0 -76 L63 -39 Q72 -34 72 -23 V23 Q72 34 63 39 L0 76 Q-9 81 -18 76 L-63 39 Q-72 34 -72 23 V-23 Q-72 -34 -63 -39 L-18 -76 Q-9 -81 0 -76 Z" fill="none" stroke="#FFFFFF" stroke-opacity="0.88" stroke-width="6"/><rect x="-11" y="-44" width="22" height="54" rx="8" fill="#FFFFFF"/><circle cx="0" cy="34" r="12" fill="#FFFFFF"/></g></svg>',
    NULL,
    '#238B1E',
    '#3B438D',
    860,
    960,
    '[{"id":"slot-titulo-1","label":"Título Linha 1","defaultText":"Comunicado","xPct":12,"yPct":31.5,"wPct":76,"hPct":6.5,"fontSize":48,"fontWeight":"bold","color":"#3B438D","align":"center"},{"id":"slot-titulo-2","label":"Título Linha 2","defaultText":"Importante","xPct":12,"yPct":37,"wPct":76,"hPct":8.5,"fontSize":72,"fontWeight":"bold","color":"#238B1E","align":"center"},{"id":"slot-abertura","label":"Texto de Abertura","defaultText":"Informamos que, devido ao feriado,","xPct":9,"yPct":50,"wPct":82,"hPct":6,"fontSize":32,"fontWeight":"normal","color":"#1E2554","align":"center"},{"id":"slot-destaque","label":"Faixa de Destaque","defaultText":"estaremos fechados nos dias 20 e 21 de Novembro.","xPct":10,"yPct":57.5,"wPct":80,"hPct":12,"fontSize":33,"fontWeight":"bold","color":"#FFFFFF","backgroundColor":"#3B438D","borderRadius":22,"align":"center"},{"id":"slot-retorno","label":"Informação de Retorno","defaultText":"Retornaremos com nossas atividades normalmente na segunda-feira, dia 23 de Novembro.","xPct":12,"yPct":72,"wPct":76,"hPct":13,"fontSize":30,"fontWeight":"normal","italic":true,"color":"#1E2554","align":"center"},{"id":"slot-rodape","label":"Frase de Encerramento","defaultText":"Agradecemos a compreensão!","xPct":10,"yPct":87,"wPct":80,"hPct":6,"fontSize":32,"fontWeight":"normal","color":"#1E2554","align":"center"}]',
    TRUE
),
-- 2) Logo ABBAC Oficial (PNG real — original colorido ou 1 clique para deixar toda branca/monocromática!)
(
    '60000000-0000-0000-0000-000000000002',
    'Logo ABBAC Oficial',
    'LOGO',
    'DECORATIVO',
    'UPLOADED_IMAGE',
    NULL,
    '/assets/marketing/logo-abbac.png',
    '#3B438D',
    NULL,
    340,
    140,
    '[]',
    TRUE
),
-- 3) Símbolo / Boneco ABBAC Oficial (PNG real — original colorido ou recolorível!)
(
    '60000000-0000-0000-0000-000000000013',
    'Boneco ABBAC (Símbolo)',
    'LOGO',
    'DECORATIVO',
    'UPLOADED_IMAGE',
    NULL,
    '/assets/marketing/boneco-abbac.png',
    '#238B1E',
    NULL,
    120,
    105,
    '[]',
    TRUE
),
-- 4) Cruz Médica Arredondada
(
    '60000000-0000-0000-0000-000000000003',
    'Cruz Médica Arredondada',
    'SAUDE',
    'DECORATIVO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><g fill="currentColor"><rect x="42" y="8" width="36" height="104" rx="12"/><rect x="8" y="42" width="104" height="36" rx="12"/></g></svg>',
    NULL,
    '#238B1E',
    NULL,
    96,
    96,
    '[]',
    TRUE
),
-- 5) Pontilhado Suave (Halftone decorativo)
(
    '60000000-0000-0000-0000-000000000004',
    'Pontilhado Suave (Fundo)',
    'DECORATIVO',
    'DECORATIVO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg"><g fill="currentColor" fill-opacity="0.38"><circle cx="20" cy="20" r="4"/><circle cx="52" cy="20" r="4"/><circle cx="84" cy="20" r="4"/><circle cx="116" cy="20" r="4.5"/><circle cx="148" cy="20" r="5"/><circle cx="180" cy="20" r="5.5"/><circle cx="52" cy="52" r="3.5"/><circle cx="84" cy="52" r="4"/><circle cx="116" cy="52" r="4.5"/><circle cx="148" cy="52" r="5"/><circle cx="180" cy="52" r="5.5"/><circle cx="84" cy="84" r="3.5"/><circle cx="116" cy="84" r="4"/><circle cx="148" cy="84" r="4.5"/><circle cx="180" cy="84" r="5"/><circle cx="116" cy="116" r="3.5"/><circle cx="148" cy="116" r="4"/><circle cx="180" cy="116" r="4.5"/><circle cx="148" cy="148" r="3.5"/><circle cx="180" cy="148" r="4"/><circle cx="180" cy="180" r="3.5"/></g></svg>',
    NULL,
    '#238B1E',
    NULL,
    200,
    200,
    '[]',
    TRUE
),
-- 6) Ícone Calendário (estilo arte de Aviso)
(
    '60000000-0000-0000-0000-000000000005',
    'Ícone Calendário',
    'AGENDA',
    'DECORATIVO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><rect x="12" y="22" width="96" height="86" rx="14" fill="none" stroke="currentColor" stroke-width="8"/><path d="M12 48 H108" stroke="currentColor" stroke-width="8"/><rect x="30" y="10" width="12" height="24" rx="6" fill="currentColor"/><rect x="78" y="10" width="12" height="24" rx="6" fill="currentColor"/><g fill="currentColor"><rect x="26" y="60" width="14" height="12" rx="3"/><rect x="53" y="60" width="14" height="12" rx="3"/><rect x="80" y="60" width="14" height="12" rx="3"/><rect x="26" y="82" width="14" height="12" rx="3"/><rect x="53" y="82" width="14" height="12" rx="3"/><rect x="80" y="82" width="14" height="12" rx="3"/></g></svg>',
    NULL,
    '#238B1E',
    NULL,
    110,
    110,
    '[]',
    TRUE
),
-- 7) Selo Exclamação 3D (!)
(
    '60000000-0000-0000-0000-000000000006',
    'Selo Exclamação (!)',
    'AVISO',
    'DECORATIVO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg"><g transform="translate(100,100) rotate(8)"><path d="M0 -88 L74 -45 Q84 -39 84 -26 V26 Q84 39 74 45 L0 88 Q-11 94 -22 88 L-74 45 Q-84 39 -84 26 V-26 Q-84 -39 -74 -45 L-22 -88 Q-11 -94 0 -88 Z" fill="currentColor"/><path d="M0 -68 L56 -35 Q64 -30 64 -20 V20 Q64 30 56 35 L0 68 Q-8 73 -16 68 L-56 35 Q-64 30 -64 20 V-20 Q-64 -30 -56 -35 L-16 -68 Q-8 -73 0 -68 Z" fill="none" stroke="#FFFFFF" stroke-width="5"/><rect x="-10" y="-38" width="20" height="48" rx="7" fill="#FFFFFF"/><circle cx="0" cy="30" r="11" fill="#FFFFFF"/></g></svg>',
    NULL,
    '#238B1E',
    NULL,
    150,
    150,
    '[]',
    TRUE
),
-- 8) Estetoscópio
(
    '60000000-0000-0000-0000-000000000007',
    'Estetoscópio Médico',
    'SAUDE',
    'DECORATIVO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M26 16 V44 C26 60 38 72 52 72 C66 72 78 60 78 44 V16"/><path d="M20 16 H32 M72 16 H84"/><path d="M52 72 V86 C52 99 63 108 76 108 C89 108 98 99 98 86 V64"/><circle cx="98" cy="54" r="10" fill="currentColor" stroke="none"/></svg>',
    NULL,
    '#3B438D',
    NULL,
    110,
    110,
    '[]',
    TRUE
),
-- 9) Coração com Batimento (ECG)
(
    '60000000-0000-0000-0000-000000000008',
    'Coração Saúde (ECG)',
    'SAUDE',
    'DECORATIVO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><path d="M60 104 C60 104 14 75 14 42 C14 25 27 14 42 14 C51 14 57 19 60 25 C63 19 69 14 78 14 C93 14 106 25 106 42 C106 75 60 104 60 104 Z" fill="currentColor"/><polyline points="24,54 44,54 52,36 62,72 70,48 78,54 96,54" fill="none" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    NULL,
    '#238B1E',
    NULL,
    110,
    110,
    '[]',
    TRUE
),
-- 10) Laço de Campanha (Outubro Rosa / Novembro Azul / Setembro Amarelo)
(
    '60000000-0000-0000-0000-000000000009',
    'Laço de Campanha (Muda Cor)',
    'SAUDE',
    'DECORATIVO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 120 140" xmlns="http://www.w3.org/2000/svg"><path d="M60 14 C38 14 26 28 26 48 C26 68 44 86 68 122 L84 112 C62 82 44 65 44 48 C44 37 51 30 60 30 C69 30 76 37 76 48 C76 65 58 82 36 112 L52 122 C76 86 94 68 94 48 C94 28 82 14 60 14 Z" fill="currentColor"/></svg>',
    NULL,
    '#D63384',
    NULL,
    100,
    120,
    '[]',
    TRUE
),
-- 11) Megafone de Aviso
(
    '60000000-0000-0000-0000-000000000010',
    'Megafone de Aviso',
    'AVISO',
    'DECORATIVO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><path d="M18 48 H44 L94 22 V92 L44 66 H18 Q12 66 12 60 V54 Q12 48 18 48 Z" fill="currentColor"/><path d="M36 68 L44 100 H58 L50 68 Z" fill="currentColor"/><path d="M102 44 Q112 57 102 70" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/></svg>',
    NULL,
    '#3B438D',
    NULL,
    110,
    110,
    '[]',
    TRUE
),
-- 12) Faixa / Pílula de Destaque com Texto (Card simples 1 campo)
(
    '60000000-0000-0000-0000-000000000011',
    'Faixa Pílula com Texto',
    'CARDS',
    'CARD_COM_TEXTO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 640 120" xmlns="http://www.w3.org/2000/svg"><rect x="6" y="6" width="628" height="108" rx="54" fill="currentColor"/></svg>',
    NULL,
    '#3B438D',
    NULL,
    640,
    110,
    '[{"id":"slot-faixa","label":"Texto da Faixa","defaultText":"Destaque importante aqui","xPct":6,"yPct":18,"wPct":88,"hPct":64,"fontSize":34,"fontWeight":"bold","color":"#FFFFFF","align":"center"}]',
    TRUE
),
-- 13) Cartão Branco Limpo com Título e Texto
(
    '60000000-0000-0000-0000-000000000012',
    'Cartão Branco com Borda (2 Textos)',
    'CARDS',
    'CARD_COM_TEXTO',
    'SVG_RECOLORABLE',
    '<svg viewBox="0 0 700 420" xmlns="http://www.w3.org/2000/svg"><rect x="10" y="10" width="680" height="400" rx="34" fill="#FFFFFF" stroke="currentColor" stroke-width="6"/></svg>',
    NULL,
    '#3B438D',
    NULL,
    700,
    420,
    '[{"id":"slot-card-titulo","label":"Título do Cartão","defaultText":"Título do Aviso","xPct":8,"yPct":12,"wPct":84,"hPct":22,"fontSize":42,"fontWeight":"bold","color":"#3B438D","align":"center"},{"id":"slot-card-corpo","label":"Mensagem","defaultText":"Digite aqui o conteúdo do seu recado ou campanha.","xPct":8,"yPct":38,"wPct":84,"hPct":50,"fontSize":30,"fontWeight":"normal","color":"#1E2554","align":"center"}]',
    TRUE
);
