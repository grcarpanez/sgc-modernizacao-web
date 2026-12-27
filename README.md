# SGC Web — Modernização de Sistema Legado de Gestão de Planos e Cobrança Recorrente

> **Estudo de Caso de Engenharia de Software & Modernização de Legado (Legacy Modernization)**  
> Reengenharia completa de um sistema desktop financeiro e cadastral em produção desde 2008 (**Borland Delphi 7 + Firebird 2.5 + Rave Reports**, com mais de **1,03 milhão de parcelas** históricas) para uma arquitetura **Web Cloud-Native Moderna** com **PostgreSQL 16+**.

---

## Visão Geral do Projeto

O **SGC (Sistema de Gestão de Carnês e Planos Assistenciais)** gerencia todo o ciclo de vida comercial, cadastral e financeiro de planos assistenciais recorrentes para **Pessoas Físicas (Titulares e Dependentes)** e **Pessoas Jurídicas (Contratos Corporativos, Funcionários e Dependentes)**.

### O Desafio Real
O sistema original operava exclusivamente offline na matriz, exigindo a pré-geração física de lotes de números de adesão para as filiais, exportação local de arquivos posicionais para gráfica e conciliação bancária desktop. Após mais de 15 anos de operação contínua, o banco de dados acumulou:
- **+1.030.000** parcelas financeiras (`PARCELAS`);
- **+111.000** carnês e faturas emitidos (`CARNE`);
- **+71.000** vidas cadastradas entre titulares PF, dependentes e funcionários corporativos PJ.

### A Solução e Modernização Arquitetural
1. **De Offline (Papel/Matriz) para 100% Online Multiunidade:** Eliminação do fluxo manual de pré-geração de lotes de fichas em branco (`ADESAO`), permitindo cadastro direto em tempo real pelas filiais (e autosserviço web futuro) com numeração sequencial atômica gerenciada pelo PostgreSQL.
2. **Saneamento e Evolução do Modelo de Dados (`Firebird 2.5 -> PostgreSQL 16+`):**
   - Higienização de mais de 10 mil registros de fichas em branco não utilizadas no legado;
   - Tipagem forte com `ENUMs` de domínio, precisão monetária estrita (`NUMERIC(12,2)`), coluna calculada automática de receita líquida (`valor_liquido = valor_pago - valor_compensacao`) e índices parciais otimizados para consultas abaixo de `300 ms` sobre mais de 1 milhão de títulos;
   - Rastreabilidade completa de arquivos gerados/importados (`lotes_arquivos` com validação `SHA-256` contra reprocessamento duplicado) e trilha de auditoria (`auditoria_eventos`).
3. **Motor Financeiro e Integração Bancária FEBRABAN CNAB 240:**
   - Geração de carnês anuais PF com **12 parcelas mensais + 13ª cota anual (`ÚNICA`) com 20% de desconto** e liquidação automática em cascata;
   - Faturamento mensal corporativo PJ baseado na folha ativa;
   - Cobrança registrada **CNAB 240 Sicoob (`756`)** (cálculo de dígito verificador Módulo 11 com peso cíclico `3197`) e conciliação multicanal (**Sicoob `756`**, **Caixa Econômica Federal `104`** e importação de planilhas);
   - Correção de **10 bugs históricos** identificados na engenharia reversa do binário legado.

---

## Nota de Privacidade e Conformidade (LGPD)

Este repositório foi estruturado seguindo práticas rigorosas de **Privacy by Design**:
- **Nenhum dado pessoal (PII)** de clientes, CPFs, endereços, senhas ou arquivos de banco de dados reais (`*.FDB`, `*.GBK`, remessas `.TXT`/`.RET` ou planilhas) é versionado neste repositório (protegido via [`.gitignore`](.gitignore)).
- Todos os esquemas SQL e documentos técnicos contêm exclusivamente a **estrutura de metadados (DDL)**, regras matemáticas e especificações funcionais.

---

## Estrutura da Documentação Técnica

Todo o levantamento de engenharia reversa e a especificação da nova plataforma estão documentados em detalhes:

- **[Documento Mestre de Requisitos e Especificação (`DOCUMENTO_REQUISITOS_E_ESPECIFICACAO_SGC.md`)](DOCUMENTO_REQUISITOS_E_ESPECIFICACAO_SGC.md)**  
  *Sumário executivo, glossário do domínio de negócio, diagramas de arquitetura e fluxo financeiro, catálogo de 32 Requisitos Funcionais (`RF-001` a `RF-032`) e 15 Requisitos Não Funcionais (`RNF-001` a `RNF-015`).*

### Volumes Especializados (`especificacao_tecnica/`)
1. **[`01_schema_firebird_legado.sql`](especificacao_tecnica/01_schema_firebird_legado.sql)**  
   *Estrutura original extraída do banco Firebird 2.5 (`ABAC.FDB`), com análise de volumetria, relacionamentos e particularidades de codificação (`Windows-1252`).*
2. **[`02_schema_postgresql_moderno.sql`](especificacao_tecnica/02_schema_postgresql_moderno.sql)**  
   *Novo esquema relacional moderno para PostgreSQL 16+, remodelado para operação online sem lotes prévios de adesão, com auditoria, controle de lotes de arquivos e índices de alta performance.*
3. **[`03_catalogo_telas_e_fluxos_ui.md`](especificacao_tecnica/03_catalogo_telas_e_fluxos_ui.md)**  
   *Mapeamento das 33 telas do sistema legado, matriz de controle de acesso (18 permissões RBAC) e desenho das novas telas Web.*
4. **[`04_regras_negocio_financeiro_cnab_arquivos.md`](especificacao_tecnica/04_regras_negocio_financeiro_cnab_arquivos.md)**  
   *Fórmulas financeiras exatas, regras de cascata da parcela única, consolidação de inadimplência (`DEBIT`), catálogo de bugs corrigidos e layouts posicionais de arquivos (CNAB 240 e gráfica).*
5. **[`05_especificacao_relatorios_rave.md`](especificacao_tecnica/05_especificacao_relatorios_rave.md)**  
   *Especificação completa das consultas SQL, agrupamentos e fórmulas dos relatórios gerenciais e financeiros.*
6. **[`06_guia_execucao_ia_agentica.md`](especificacao_tecnica/06_guia_execucao_ia_agentica.md)**  
   *Guia arquitetural de implementação da aplicação Web, endpoints da API REST, estratégia de migração de dados (ETL) e plano de testes.*
7. **[`07_pendencias_migracao_e_ajustes_schema.md`](especificacao_tecnica/07_pendencias_migracao_e_ajustes_schema.md)**  
   *Memória consolidada de revisão do schema moderno (69 tabelas em 5 schemas PostgreSQL), regras de segurança/LGPD, benefícios terceirizados, módulos futuros e checklist completo do ETL.*
8. **[`08_rotinas_operacionais_nao_documentadas.md`](especificacao_tecnica/08_rotinas_operacionais_nao_documentadas.md)**  
   *Catálogo das rotinas operacionais reais que não existiam no sistema desktop legado (reativação, acordos parcelados, pagamentos antecipados, PJ pós-pago, conferência Porto Seguro, arquivo morto e futuros módulos).*

---

## Glossário de Nomenclaturas do Sistema

| Termo Oficial | O que Significa na Prática |
| :--- | :--- |
| **Liquidação vs. Baixa (Regra Oficial)** | **Liquidação** é exclusivamente o **pagamento / quitação** da parcela ou boleto (no balcão/caixa, Pix, cartão, planilha ou retorno bancário CNAB `'06'`; no banco: `liquidado_por_usuario_id`, `liquidado_em`, `origem_liquidacao` e evento `LIQUIDACAO`). **Baixa (Bancária)** é exclusivamente a **retirada / cancelamento do registro do boleto no banco** (remessa CNAB `'02'` — Pedido de Baixa, e retorno CNAB `'09'` — Baixa Confirmada, avisando ao banco para não cobrar mais aquele título). *(Para retirada de arquivos da nuvem ao computador usa-se sempre **Download**: `download_em`, `download_por_usuario_id`.)* |
| **Taxa de Inscrição** (`TAXA_ADESAO`) | Cobrança paga no ato da assinatura do contrato PF: valor fixo (hoje R\$ 25,00) + 1ª mensalidade do titular e dependentes (hoje R\$ 28,00 titular + R\$ 4,00/dep.). Na ficha técnica, o valor fixo fica discriminado em `valor_taxa_embutida`. |
| **Taxa Associativa** (`MENSALIDADE_PF`) | Anuidade do plano assistencial (hoje R\$ 336,00/ano titular + R\$ 48,00/ano por dependente), paga em 12 parcelas mensais iguais (`01/12` a `12/12`) ou à vista na **Cota Única** com 20% de desconto. |
| **Manutenção Anual** (`TAXA_MANUTENCAO`) | Valor fixo anual (hoje R\$ 25,00) cobrado **a partir do 2º ano/renovação** do contrato PF (o 1º carnê pós-adesão ou pós-reativação é isento). Somada na parcela `01/12` e, **sem desconto dos 20%**, na lâmina `UNICA`. |
| **Cota Única Anual** (`COTA_UNICA_ANUAL` / `'UNICA'`) | Lâmina opcional de pagamento à vista com 20% de desconto exclusivo sobre as 12 mensalidades (`Taxa Associativa`), quitando em cascata todas as 12 parcelas do carnê. Padrão novo: `anomes = AA + '99'` (com suporte automático ao histórico `'AA98'`). |
| **Taxa de Adição de Dependente** (`TAXA_ADICAO_DEPENDENTE`) | Cobrança por inclusão de novo dependente após a adesão inicial (configurável; remoção de dependente é gratuita). |
| **Parcela Pulada (`PP` / `SO_PP`)** | Mensalidade vencida em aberto para a qual o associado já pagou outra mensalidade de mês posterior. `SO_PP` indica que todas as pendências em atraso são meses antigos pulados, sem atraso consecutivo recente. |
| **Carência vs. Tolerância de Atraso** | **Carência** é o prazo/requisito de espera para ter **direito de uso** de um benefício (jamais isenta pagamento). **Tolerância de Parcelas em Atraso** é quantas parcelas vencidas um benefício terceirizado (ex.: Funeral) tolera antes de excluir a pessoa da planilha mensal. |
| **Novação / Acordo (`REN 01/M..REN M/M`)** | Renegociação que substitui parcelas vencidas por novas parcelas de acordo (`REN 01/M`, inclusive `REN 01/01` à vista). As parcelas antigas são baixadas no Sicoob após quitação da entrada (ou no ato se sem entrada), evitando cobrança dupla no DDA. *(O rótulo `'DEBIT'` existe apenas para histórico legado.)* |
| **Nosso Número** | Código sequencial único de cada boleto no Sicoob (7 dígitos + 1 dígito verificador Módulo 11), usado como chave principal de conciliação bancária. |
| **NSA (`nsa_sequencial`)** | *Número Sequencial de Arquivo* — contador automático crescente das remessas CNAB 240 enviadas ao banco (evita envio duplicado). |
| **Uso da Empresa (CNAB)** | Campo invisível no boleto impresso (25 posições no CNAB 240) devolvido pelo banco no retorno, gravando `num_carne(8) + num_adesao(8) + anomes(4)` para conciliação sem ambiguidade. |
| **Arquivo Morto (`legado_arquivo`)** | Gaveta congelada somente-leitura no PostgreSQL (sem manter o Firebird em produção) prevista para a etapa de migração, preservando o histórico antigo para busca por CPF e resgate automático na Reativação com perdão de dívidas antigas. |

---

## Tabela Oficial de Códigos do `Nº do Documento` no Boleto/Carnê

Todo boleto emitido carrega no campo **`Nº do Documento`** ("Seu Número", gravado de forma imutável em `parcelas.numero_documento_boleto`) o padrão numérico **`num_adesao + anomes(4) + dígito_tipo(1)`** *(ex.: adesão `19500`, competência `2610`, carnê regular `1` → `1950026101`)*:

| Dígito Final | Significado / Finalidade | `tipo_parcela` no Banco |
| :---: | :--- | :--- |
| **`1`** | Carnê Regular PF, Cota Única Anual ou Boleto Mensal PJ | `MENSALIDADE_PF`, `COTA_UNICA_ANUAL`, `FATURA_MENSAL_PJ` |
| **`2`** | Taxa de Inscrição / Adesão Inicial | `TAXA_ADESAO` |
| **`3`** | Taxa de Reativação de Contrato | `TAXA_REATIVACAO` |
| **`4`** | Renegociação / Acordo (`REN 01/M`) ou `'DEBIT'` legado | `ACORDO_RENEGOCIACAO` |
| **`5`** | Taxa de 2ª Via (Carteirinha ou Carnê) | `TAXA_SEGUNDA_VIA` |
| **`6`** | Taxa de Manutenção Anual avulsa PJ | `TAXA_MANUTENCAO` |
| **`7`** | Taxa de Adição de Dependente | `TAXA_ADICAO_DEPENDENTE` |
| **`8`, `9`, `0`** | *Reservados livres para rotinas futuras* | — |

> **Regra da Foto Congelada:** Um dígito já atribuído nunca é reaproveitado para outra finalidade, e o `numero_documento_boleto` de uma parcela já emitida jamais é alterado.
