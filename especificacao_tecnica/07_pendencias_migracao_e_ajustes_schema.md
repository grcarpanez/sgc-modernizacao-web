# 07 — Pendências de Migração (ETL) e Ajustes no Schema Moderno

> **Propósito deste Documento:** Registrar problemas, lacunas de modelagem e decisões técnicas descobertas durante a revisão conjunta dos schemas (`01_schema_firebird_legado.sql` e `02_schema_postgresql_moderno.sql`). Este arquivo serve como **memória oficial para a IA Agêntica** revisar o `02_schema_postgresql_moderno.sql` antes do congelamento do banco e implementar corretamente o script de migração (`Firebird -> PostgreSQL`).
>
> **Status:** Concluído — Todas as 69 tabelas do banco principal (e 4 módulos operacionais futuros mapeados a partir das planilhas 2027), regras de negócio, identidade única/RBAC (64 permissões), segurança avançada (dispositivos confiáveis, logout por inatividade, defesa anti-ataque/HIBP), conformidade LGPD, catálogo de índices e checklist ETL fechados; pronto para refatoração final do `02_schema_postgresql_moderno.sql`.

---

## 1. Ajustes Pendentes no Schema (`02_schema_postgresql_moderno.sql`)

### 1.1 Unicidade de CPF em `clientes_pf` e Bloqueio Cruzado no PF
* **Estado Atual no SQL Moderno:** `clientes_pf.cpf` possui apenas um índice simples (`idx_clientes_pf_cpf`), sem constraint `UNIQUE`.
* **Decisão de Negócio:**
  * O sistema **deve impedir** a criação de dois cadastros de Titular PF para o mesmo CPF (ex-clientes que retornam devem passar pelo fluxo de **Reativação** — ver `08_rotinas_operacionais_nao_documentadas.md`).
  * Para **novos cadastros e inclusões no sistema novo**, o **backend** deve bloquear também que um mesmo CPF fique **Ativo (`situacao = 'A'`)** em mais de um vínculo PF ao mesmo tempo (Titular PF Ativo $\times$ Dependente PF Ativo). Se o vínculo anterior estiver Cancelado (`'C'`) ou Inativo (`'I'`), o CPF fica livre (e no cruzamento PF $\times$ PJ exibe apenas **alerta forte com confirmação**, sem bloqueio).
* **Ação no Schema:**
  * Adicionar `CONSTRAINT uq_clientes_pf_cpf UNIQUE (cpf)` em `clientes_pf`.
  * *Nota técnica PostgreSQL:* `UNIQUE (cpf)` permite múltiplos `NULL` (usado para CPFs inválidos/ausentes do legado preservados em `cpf_legado_bruto`), mas bloqueia estritamente qualquer CPF válido duplicado dentro de `clientes_pf`.
  * *Varredura Prévia + Rede de Segurança na Migração:* **Antes da migração definitiva**, será executada uma **varredura completa no `ABAC.FDB`** (Seção 2, item 2) para identificar e corrigir previamente com a equipe todas as duplicidades e CPFs cruzados ativos (Titular PF $\times$ Dependente PF, Dependente $\times$ Dependente e PF $\times$ PJ), garantindo a carga mais limpa possível. Como o bloqueio cruzado (Titular PF $\times$ Dependente PF) fica no **backend**, caso ainda reste algum caso excepcional que dependa de contato posterior com o associado, a carga inicial não quebra nem descarta o contrato assinado, deixando apenas esses residuais sinalizados para saneamento.

---

### 1.2 Colisão na Constraint `uq_parcelas_adesao_anomes` (`(num_adesao, anomes)`)
* **Estado Atual no SQL Moderno:**
  ```sql
  CONSTRAINT uq_parcelas_adesao_anomes UNIQUE (num_adesao, anomes)
  ```
* **Por que isso é um problema herdado do Firebird:**
  No legado, a PK era `(NUM_ADESAO, ANOMES)`. Como `ANOMES` tem apenas 4 caracteres, ocorrem **3 colisões reais** na operação:
  1. **Taxa de Adesão / Reativação (`'0000'`):** Um cliente pode passar por **"infinitas" reativações** ao longo da vida. Ele já possui `'0000'` da adesão original, então não é possível gerar outro `'0000'` se a unicidade for `(num_adesao, anomes)`.
  2. **Parcela `'ÚNICA'` (`AA + '99'` / `AA + '98'`):**
     * *Caso histórico (2018):* Na troca de banco por exigência da FEBRABAN (cobrança registrada), carnês já emitidos no ano precisaram ser cortados e reemitidos no mesmo ano — como `'1899'` já estava ocupado, foi necessário criar um código emergencial `'1898'`.
     * *Caso recorrente (Reativação no mesmo ano):* Cliente cancelou em fevereiro (carnê tinha `'2699'` e parcelas até novembro) e reativa em julho para gerar novo carnê a partir de agosto. O novo carnê também exigiria `'2699'`, colidindo com o carnê cancelado!
  3. **Meses sobrepostos (`YYMM`):** Parcelas futuras em aberto do carnê cancelado/substituído colidem com os meses do novo carnê caso não sejam deletadas (perdendo histórico no legado).

* **Diretriz de Solução para o Schema Moderno (a revisar na versão final do SQL):**
  * **Regra Universal de Carnê (1 Parcela = 1 Carnê):** Toda e qualquer parcela/boleto do sistema pertence obrigatoriamente a **1 e somente 1 carnê** (`carnes`, via `num_carne NOT NULL`): carnê anual PF (`CARNE_PF`), fatura mensal PJ (`BOLETO_PJ`), taxa de adesão (`ADESAO`), taxa de reativação (`REATIVACAO`), acordo/renegociação (`RENEGOCIACAO`), adição de dependente (`ADICAO_DEPENDENTE`) ou cobrança de 2ª via (`SEGUNDA_VIA`).
  * **Regra interna do banco de dados:** Alterar a unicidade estrutural da lâmina para **`(num_carne, anomes)`** (garantindo que não haja repetição dentro do mesmo carnê, mas permitindo novos carnês em reativações, reemissões no mesmo ano e acordos sem precisar da gambiarra `'YY98'`).
  * **Preservação visual no Boleto e Carnê:** Essa alteração é **estritamente interna no banco de dados** — as colunas `num_adesao` e `anomes` permanecem intactas na tabela `parcelas` e continuam sendo exibidas normalmente no campo **`Nº do Documento`** do boleto/carnê (conforme padrão do item **1.5**), garantindo que colaboradoras e associados identifiquem facilmente a competência (`anomes`) mesmo quando várias parcelas atrasadas caírem no mesmo vencimento.
  * **Classificação de Origem (`tipo_parcela`) e Status Financeiro (`situacao_parcela`):**
    * **`tipo_parcela_enum` (`tipo_parcela`):** Define a natureza/origem exata de cada parcela:
      1. `MENSALIDADE_PF` (parcelas mensais comuns `01/12`..`12/12` do carnê PF);
      2. `COTA_UNICA_ANUAL` (lâmina `'UNICA'` com desconto anual: no sistema novo volta a ser gerada sempre no padrão **`AA + '99'`** [ex.: `'2699'`], porém **tanto `'YY99'` quanto `'YY98'` históricos do legado migram igualmente com esta etiqueta**; além disso, na **Liquidação Manual / Busca Rápida** por `Adesão+AnoMês`, caso a colaboradora digite por hábito final **`98`** [ex.: `251232698`] e não exista parcela `'2698'`, o sistema busca automaticamente a `COTA_UNICA_ANUAL` `'2699'` daquele contrato/ano e exibe um aviso amigável antes da confirmação! No formato atual `CARNE_12_MAIS_UNICA`, sua **emissão no carnê é sempre obrigatória** — opcional é apenas o **pagamento** pelo cliente, por isso nesse formato não gera inadimplência nem entra em Contas a Receber; já no modo futuro `ANUAL_UNICA`, em que o cliente escolhe receber apenas 1 parcela anual sem as 12 mensais, ela passa a ser a cobrança oficial e **conta normalmente** em Contas a Receber e Inadimplência);
      3. `FATURA_MENSAL_PJ` (boleto mensal corporativo de empresa PJ);
      4. `TAXA_ADESAO` (lançamento inicial `'0000'` de entrada PF ou PJ — no **PF**, conforme cláusula contratual oficial, chama-se **Taxa de Inscrição**: o cliente paga no ato o valor fixo + 1ª mensalidade juntos em 1 único lançamento [hoje R\$ 25,00 fixos + R\$ 28,00 titular + R\$ 4,00/dep.], discriminando o valor fixo da taxa em **`valor_taxa_embutida`** [usa sempre o valor oficial configurado em `configuracoes_sistema`, podendo ser `0,00` temporariamente em campanhas promocionais]; no **PJ**, a Fatura de Entrada cobra a **1ª Mensalidade** dos funcionários iniciais **+** eventual Taxa de Adesão conforme a modalidade contratada em `clientes_pj.modalidade_taxa_adesao`: `ISENTO` [padrão hoje], `FIXO_POR_EMPRESA`, `POR_FUNCIONARIO` ou `POR_VIDA`);
      5. `TAXA_REATIVACAO` (lançamento de retorno/reativação de ex-cliente PF ou PJ — mesma regra da adesão: no **PF** cobra **Taxa de Reativação + 1ª Mensalidade** juntos discriminando `valor_taxa_embutida`, seguindo tabela vigente ou campanha `0,00`; no **PJ** segue a modalidade contratada no contrato PJ);
      6. `TAXA_MANUTENCAO` (**Manutenção Anual** do contrato PF ou PJ — no **PF**, conforme cláusula contratual, R\$ 25,00 anuais cobrados **a partir do 2º ano/renovação** [o 1º carnê pós-adesão ou pós-reativação é isento pois já pagou os R\$ 25,00 fixos na entrada], somados à `'01/12'` e **sem os 20% de desconto** na `'UNICA'`, discriminados em **`valor_taxa_embutida NUMERIC(12,2) NOT NULL DEFAULT 0.00`**, sem isenção individual na ficha; os 20% de desconto à vista da `'UNICA'` aplicam-se exclusivamente sobre a **Taxa Associativa** anual [hoje R\$ 336,00 titular + R\$ 48,00/dep. = 12× R\$ 28,00 + 12× R\$ 4,00]; no **PJ** segue a modalidade contratada em `clientes_pj.modalidade_taxa_manutencao`);
      7. `ACORDO_RENEGOCIACAO` (no sistema novo utiliza **exclusivamente** o padrão **`REN 01/M..REN M/M`** — inclusive **`REN 01/01`** para acordo à vista em 1×; o rótulo legado **`'DEBIT'`** é mantido reconhecido apenas para leitura/migração do histórico do `ABAC.FDB`, nunca mais sendo gerado pelo sistema novo);
      8. `TAXA_SEGUNDA_VIA` (cobrança futura de emissão de 2ª via de cartão/carnê);
      9. `TAXA_ADICAO_DEPENDENTE` (cobrança por inclusão de novo dependente após a adesão inicial — valor configurável em `configuracoes_sistema.taxa_adicao_dependente_pf`, padrão R\$ 35,00 por inclusão; remoção de dependente é gratuita).
    * **`situacao_parcela_enum` (`situacao_parcela`):** Define o estado financeiro no ciclo de vida da parcela:
      1. `ABERTA` (não paga: *A Vencer* se `data_vencimento >= CURRENT_DATE`, ou *Vencida/Inadimplente* se `data_vencimento < CURRENT_DATE`);
      2. `PAGA` (liquidada com entrada financeira real no caixa/banco: `valor_pago > 0`);
      3. `QUITADA_POR_UNICA` (mensalidade `01/12`..`12/12` liquidada em cascata com `valor_pago = 0.00` pelo pagamento da `COTA_UNICA_ANUAL`);
      4. `RENEGOCIADA` (parcela original atrasada encerrada definitivamente com `valor_pago = 0.00` por novação/substituição em um acordo `ACORDO_RENEGOCIACAO` — saindo da inadimplência e sendo liberada para Pedido de Baixa CNAB `'02'` no Sicoob assim que a entrada for paga, ou no ato da formalização quando o acordo não tiver entrada);
      5. `QUITADA_POR_ACORDO` (status de encerramento final assumido automaticamente pelas parcelas originais `RENEGOCIADA`, mantendo `valor_pago = 0.00` para não duplicar o caixa, no exato momento em que o cliente termina de pagar todas as $M$ parcelas do acordo vinculado);
      6. `PERDOADA` (parcela antiga dispensada com `valor_pago = 0.00` mediante autorização de alçada de Gerente/Administrador na reativação);
      7. `CANCELADA` (parcela futura de carnê interrompido/cancelado, preservando 100% da auditoria sem `DELETE` físico);
      8. `PARCIALMENTE_PAGA` (parcela que recebeu um ou mais pagamentos parciais presenciais no balcão registrados em `financeiro.parcelas_pagamentos` — ex.: manejo de troco — mantendo saldo restante em aberto até completar 100% do valor líquido a cobrar; somente muda para `PAGA` e libera baixa CNAB `'02'` quando totalmente quitada).
  * **Trava contra mensalidade duplicada:** Para evitar cobrança mensal duplicada sem bloquear acordos parcelados no mesmo mês (ex.: mensalidade `2610` em um carnê `CARNE_PF` + parcela `02/04` do acordo também em `2610` em um carnê `RENEGOCIACAO` distinto), a restrição de "apenas 1 parcela ativa por mês" aplica-se no backend apenas a **carnês mensais regulares (`CARNE_PF` / `BOLETO_PJ`)**, permitindo a convivência com carnês de `RENEGOCIACAO` (e como estarão em `num_carne` diferentes, `(num_carne, anomes)` nunca colide).
  * Taxas de adesão (`'0000'`) e reativações (`'REATIVACAO'`) nascem **`ABERTA`** dentro de seu próprio `num_carne` (`ADESAO` / `REATIVACAO`) e exigem liquidação como gatilho para efetivar o cliente e liberar a geração do carnê — hoje liquidadas manualmente no balcão, porém já estruturadas como parcelas plenas para futuramente aceitarem quitação automática por **boleto bancário, Pix, cartão ou qualquer outro meio** (assim como todas as demais parcelas do sistema).

---

### 1.3 Fila de Geração de Carnês (`fila_geracao_carnes`) e Isenção da Taxa de Manutenção Anual Pós-Reativação
* **Conceito de Negócio (Entrada `Taxa + 1ª Mensalidade`, Regra dos `25` Dias e Taxa de Manutenção Anual):**
  * No 1º ano (entrada do associado PF), o cliente paga no ato **`Taxa de Adesão + 1ª Mensalidade`** (ex.: Taxa R\$ 25,00 + Titular R\$ 28,00 + 3 dep. × R\$ 4,00 = R\$ 65,00, gravado em 1 único lançamento com `valor_taxa_embutida = 25,00`; Taxa de Manutenção Anual PF também R\$ 25,00). O mesmo ocorre na **Reativação PF** (`Taxa de Reativação + 1ª Mensalidade`). Por isso, o 1º carnê `CARNE_PF` (`12+1`) nunca possui taxa de manutenção na `01/12` nem na `ÚNICA`.
  * **Cálculo Configurável do Vencimento da `01/12` do 1º Carnê (validado no executável `SGCeFeGe.exe`):** O sistema toma a **data de pagamento da entrada (`ADESAO` ou `REATIVACAO`)** e busca a **primeira data do `dia_vencimento` escolhido pelo cliente que fique a MAIS DE `X` dias de distância** — usando duas configurações separadas e bem documentadas em `configuracoes_sistema`: **`dias_carencia_primeiro_carne_adesao`** (padrão **`25` dias**) e **`dias_carencia_primeiro_carne_reativacao`** (padrão **`25` dias**). Isso impede cobrar duas vezes num intervalo curto após a 1ª mensalidade paga no balcão.
  * A partir do 2º ano (renovações anuais subsequentes de PF), aquele valor adicional somado à parcela `'01/12'` ($M + A$) e à `'ÚNICA'` ($(12 \times M \times 0,80) + A$) é oficialmente a **Taxa de Manutenção Anual** (discriminada em `valor_taxa_embutida`).
  * **Regra Comercial — Separação Estrita entre PF e PJ:**
    * **Configuração Separada na Área Administrativa:** As taxas padrão (**Taxa de Adesão**, **Taxa de Reativação** e **Taxa de Manutenção Anual**) são configuradas **separadamente para PF e para PJ** na área administrativa.
    * **Pessoa Física (PF):** **Não** possui isenção nem valor negociado individual na ficha do cliente — utiliza sempre o valor oficial configurado na administração. Caso a associação realize uma **campanha promocional de isenção**, basta configurar temporariamente a taxa como `0,00` na área administrativa durante o período da campanha.
    * **Pessoa Jurídica (PJ):** Trabalha com **4 modalidades oficiais e rígidas (`modalidade_taxa_pj_enum`)**: **`ISENTO`** *(padrão hoje enquanto a carteirinha é barata)*, **`FIXO_POR_EMPRESA`** *(valor único pelo contrato PJ)*, **`POR_FUNCIONARIO`** *(por colaborador titular)* e **`POR_VIDA`** *(por carteirinha — colaborador + cada dependente, ideal para futuro Cartão PVC)*. **Importante:** `configuracoes_sistema` guarda apenas o **padrão inicial sugerido** para novos cadastros — a modalidade e o valor negociado ficam gravados **individualmente em cada contrato PJ (`clientes_pj`)** conforme alçada RBAC (`clientes_pj.negociar_taxas`), garantindo que alterações globais futuras nunca afetem contratos PJ já vigentes.
* **Necessidade Real na Reativação PF:**
  * Quando um cliente PF passa por **Reativação**, ele já paga `Taxa de Reativação + 1ª Mensalidade` no ato (ou tem sua condição aprovada), portanto o **primeiro carnê `CARNE_PF` (`12+1`) gerado após a reativação NÃO deve cobrar a Taxa de Manutenção Anual** ($A = 0,00$), exatamente como ocorre no 1º carnê de um cliente novo.
  * **Proteção contra conflito com Renegociação:** Um carnê de **`RENEGOCIACAO`** (que pode ocorrer antes ou depois da reativação) **nunca** cobra taxa de manutenção anual e **nunca** consome nem zera a isenção do cliente.
* **Ação no Schema (Modelo Híbrido: Fila + Varredura — Bloco 6, Especificação Fechada):**
  * **Colunas Fechadas de `fila_geracao_carnes`:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `num_adesao INTEGER NOT NULL REFERENCES adesoes(numero)`, `tipo_origem tipo_origem_fila_carne_enum NOT NULL` (`ADESAO`, `REATIVACAO`, `REABERTURA_ANULACAO`, `INCLUSAO_MANUAL`), `parcela_gatilho_id BIGINT REFERENCES parcelas(id)`, **`isento_taxa_manutencao BOOLEAN NOT NULL DEFAULT FALSE`** *(padrão `FALSE` por segurança contra isenções acidentais em inclusões manuais/reaberturas; o backend marca explicitamente `TRUE` somente para `ADESAO`, `REATIVACAO` ou anulação de carnê que era originalmente isento — fonte única da verdade, dispensando coluna redundante em `clientes_pf`!)*, `status status_fila_carne_enum NOT NULL DEFAULT 'PENDENTE'` (`PENDENTE`, `PROCESSADO`, `CANCELADO`), `carne_gerado_numero INTEGER REFERENCES carnes(numero)` *(nasce `NULL` enquanto `PENDENTE`, preenchido automaticamente quando o carnê nasce)*, `processado_em TIMESTAMPTZ` *(nasce `NULL`, preenchido na geração)*, `observacoes TEXT`, `created_at`, `updated_at`, `created_by`, `updated_by`.
  * **Trava:** Índice único parcial `(num_adesao) WHERE status = 'PENDENTE'` (garante no máximo 1 pedido pendente de carnê anual `12+1` por associado na fila ao mesmo tempo).
  * **Regra Estrita da Fila e da Remessa de Carnês:**
    * Apenas pedidos de carnê padrão **`12+1` (`tipo_carne = 'CARNE_PF'`)** entram em `fila_geracao_carnes` (disparados automaticamente na quitação da entrada de `ADESAO` ou `REATIVACAO` PF, ou reabertos na anulação de carnê com erro).
    * Boletos de **`ADESAO`** (1 boleto), **`REATIVACAO`** (1 boleto), **`RENEGOCIACAO`** (acordo), **`ADICAO_DEPENDENTE`** e **`SEGUNDA_VIA`** **nunca** entram nessa fila nem na remessa periódica de geração de carnês — são impressos/enviados diretamente ao associado pelo operador no ato da operação.
  * **Geração Periódica de Carnês (`CARNE_PF`), Varredura Prévia de Parcelas Puladas e Cota Única Paga Antecipadamente:**
    * Na geração periódica de carnês (`CARNE_PF`), o sistema combina: (1) os itens com `status = 'PENDENTE'` de `fila_geracao_carnes` (respeitando `isento_taxa_manutencao` e `dias_carencia_primeiro_carne_adesao` / `dias_carencia_primeiro_carne_reativacao`) e (2) a varredura automática de renovação dos clientes ativos existentes que atingiram o gatilho de **todas as parcelas `01/12` ATÉ `10/12` quitadas** *(sem buracos/parcelas puladas!)* dentro da janela configurada em `janela_renovacao_carne_dias` (padrão **`70` dias**, igual ao legado, com $A = \text{taxa\_manutencao\_anual\_pf}$ de `configuracoes_sistema`).
    * **Prévia Obrigatória com Relatório para Cobrança (Parcelas Puladas):** Antes de confirmar a geração do lote, o sistema exibe uma **varredura prévia** destacando separadamente os associados que já pagaram a `10/12`, porém **ficaram bloqueados na renovação por possuírem parcelas anteriores puladas em aberto**, já oferecendo **botão de geração/exportação de Relatório para a Equipe de Cobrança (PDF / XLSX)** com telefones/WhatsApp e os meses exatos em aberto!
    * **Regra de Cota Única Paga Antecipadamente (`pagamentos_antecipados`):** Ao gerar um carnê (da fila ou de renovação), o sistema consulta automaticamente `pagamentos_antecipados` (item `1.27`): caso a **Cota Única (`'YY99'`)** daquele ciclo já tenha sido quitada antecipadamente, o sistema **cria o registro contábil do carnê e das 13 parcelas no banco já 100% quitado em cascata** (sem enviar nenhum boleto ao CNAB `'01'`, preservando histórico e renovação do ano seguinte), **NÃO imprime as lâminas do carnê em `PDF_CARNES_PF`** e **gera apenas as Carteirinhas (`PDF_CARTEIRINHAS`)** (e a etiqueta de envio, se aplicável)!

---

### 1.4 Separação entre Vencimento Real da Competência e Vencimento de Registro/Impressão
* **Contexto:** Quando um cliente quita o carnê anterior com meses de atraso, as parcelas retroativas do novo carnê (ex.: março a julho geradas em julho) não podem ser registradas no banco com data de vencimento no passado (bancos rejeitam boletos vencidos na remessa).
* **Regra Crítica de Caixa/Impressão:** A data de vencimento impressa no carnê/boleto **DEVE ser idêntica** à data registrada no banco (CNAB 240), pois divergência entre o papel e o registro bancário faz o caixa/lotérica recusar o recebimento.
* **Necessidade Real e Ação no Schema:**
  * Manter `parcelas.data_vencimento` com o **vencimento real/original** da competência (`anomes`) para controle interno e histórico;
  * Criar **`data_vencimento_remessa DATE`** (opcional, preenchida quando houver ajuste de vencimento passado para o próximo vencimento válido do cliente);
  * Tanto na **remessa CNAB 240** quanto na **impressão do carnê/boleto em PDF**, utilizar obrigatoriamente **`COALESCE(data_vencimento_remessa, data_vencimento)`** como data de vencimento oficial, exibindo a competência original (`anomes` / `MM/AAAA`) no `Nº do Documento` e no campo de observação da lâmina.

---

### 1.5 Identificação Única no Sicoob CNAB 240 (`Nosso Número`, `Nº do Documento`, `Uso da Empresa` e `Informação 3/4`)
* **Verificação no Layout Oficial Sicoob (`Layouts_para_troca_de_informações - cooperativas.xls`, aba `03.Remessa - Opção CNAB240`) e no Boleto Real (`Modelo Boleto.pdf`):**
  1. **`Nosso Número` (Impresso no boleto | Seg. `P` `38..57` / Retorno `T` `38..57`):** Os `10` primeiros bytes são o `NumTitulo` (`7 dígitos` sequenciais via `seq_nosso_numero_sicoob` + `1` DV Módulo 11 `3197`, preenchidos com zeros à esquerda). É **único globalmente por parcela** — nunca se repete entre carnês e é a chave principal de conciliação.
  2. **`Nº do Documento` ("Seu Número" — Impresso no boleto | Seg. `P` `63..77` / Retorno `T` `59..73`):** Suporta **15 caracteres** (usar **somente dígitos numéricos**). Mantém visível no boleto e no carnê a identificação **`num_adesao + anomes(4) + tipo(1 dígito)`** (ex.: adesão `19500`, competência `2610`, carnê regular `1` $\to$ `1950026101`), com dígito final **fixo no código do sistema** ligado diretamente ao `tipo_parcela` (sem tela administrativa desnecessária, pois qualquer novo tipo exige rotina de backend):
     * `1` = Carnê Regular PF / Cota Única / Boleto Mensal PJ (`MENSALIDADE_PF`, `COTA_UNICA_ANUAL`, `FATURA_MENSAL_PJ`)
     * `2` = Taxa de Adesão Inicial (`TAXA_ADESAO`)
     * `3` = Taxa de Reativação (`TAXA_REATIVACAO`)
     * `4` = Renegociação / Acordo / Consolidação (`ACORDO_RENEGOCIACAO`, `DEBIT`)
     * `5` = Taxa de 2ª Via (`TAXA_SEGUNDA_VIA`)
     * `6` = Taxa de Manutenção Anual avulsa PJ (`TAXA_MANUTENCAO`)
     * `7` = Taxa de Adição de Dependente (`TAXA_ADICAO_DEPENDENTE`)
     * *(Dígitos `8`, `9` e `0` livres para rotinas futuras. **Regra da "Foto Congelada":** ao nascer a parcela, o `numero_documento_boleto` fica gravado e imutável na parcela — jamais alterar boletos já gerados nem reaproveitar um dígito já usado para outra finalidade. **Ajuda Rápida / "Colinha de Códigos":** o sistema deve exibir uma legenda fixa acessível a **todos os colaboradores internos** explicando o significado de cada dígito.)*
  3. **`Uso Empresa Beneficiário` (Invisível no papel do boleto | Seg. `P` `196..220` / Retorno `T` `106..130`):** Suporta **25 caracteres**, não é impresso para o pagador e é devolvido integralmente pelo Sicoob no arquivo de retorno.
  4. **Mensagem / Observação Impressa no Boleto (Seg. `R`, campos `18.3R Informação 3` [`100..139`, 40 chars] e `19.3R Informação 4` [`140..179`, 40 chars]):** Texto impresso no quadro *"Termo de Responsabilidade do Beneficiário"* do boleto Sicoob (e também nos PDFs próprios de carnê). O sistema **deve preencher automaticamente** esses campos em `Mov = '01'` (já em **MAIÚSCULAS, sem acentos e sem caracteres especiais**, ex.: `"MENSALIDADE 10 2026 CARNE REGULAR"`, `"ACORDO 02 DE 04 REF 10 2026"`, `"TAXA DE REATIVACAO ADESAO 19500"`), dando total clareza ao associado. *(Na Solicitação de Baixa `Mov = '02'` e Abatimento `'04'`/`'05'`, o Segmento `R` é omitido, enviando apenas o par `P` + `Q` com o mesmo código de movimento — ver `04_regras_negocio_financeiro_cnab_arquivos.md` Seção 3.3.)*
* **Diretriz Unificada (Papel + Banco/CNAB):**
  * **`Nosso Número`** identifica unicamente cada título no banco;
  * **`Nº do Documento`** garante a leitura humana clara de **`num_adesao + anomes + tipo`** no boleto/carnê impresso (atendendo ao item **1.2**);
  * **`Informação 3 e 4` (Segmento `R`)** explicam em texto legível no boleto o que é a parcela, sua competência e tipo;
  * **`Uso da Empresa` (25 posições)** grava a chave composta completa **`PadLeftZero(num_carne, 8) + PadLeftZero(num_adesao, 8) + anomes(4)`** (20 dígitos), garantindo conciliação 100% inequívoca no retorno bancário mesmo entre múltiplos carnês do mesmo associado no mesmo ano ou entre mensalidade e acordo no mesmo mês.

---

### 1.6 Suporte a Renegociação / Acordo Parcelado (Relação `N:M` em vez de apenas `N:1`)
* **Estado Atual no SQL Moderno:** `parcelas.parcela_consolidadora_id` aponta para apenas **1** parcela destino (atendendo somente o `'DEBIT'` à vista/`1x`).
* **Necessidade Real:** Permitir que $N$ parcelas vencidas (ex.: 4 parcelas de R\$ 28,00 = R\$ 112,00) sejam renegociadas com a possibilidade de **valor de Entrada** (opcional — pago no ato no balcão **ou** com **data de vencimento negociada**, não precisando ser no mesmo dia do acordo!) + parcelamento do saldo restante em $M$ novas parcelas de acordo (ex.: entrada de R\$ 22,00 + saldo de R\$ 90,00 em 3x, ou sem entrada em 3x de R\$ 37,34 + 2x R\$ 37,33, podendo ter valores que não são múltiplos das parcelas originais, além de juros ou descontos).
* **Regra de Arredondamento / Sobra de Centavos (Diferença na 1ª Parcela do Parcelamento):** Quando a divisão do saldo parcelado ($V_{\text{parcelado}} = V_{\text{total}} - V_{\text{entrada}}$) por $M$ parcelas gerar sobra/resíduo de centavos ($V_{\text{base}} = \text{TRUNC}(V_{\text{parcelado}} / M,\; 2)$ e $\text{sobra} = V_{\text{parcelado}} - (M \times V_{\text{base}})$), **essa diferença entra obrigatoriamente na 1ª parcela do parcelamento (`REN 01/M`)** ($V_1 = V_{\text{base}} + \text{sobra}$ e $V_{2\dots M} = V_{\text{base}}$), garantindo que Entrada + soma das $M$ parcelas fechem 100% com o valor negociado sem perda de centavos.
* **Ação no Schema e Ciclo de Vida das Parcelas Originais vs. Acordo (Bloco 4 — Regra Jurídica/Bancária Anti-Duplicidade DDA Fechada):**
  * **`renegociacoes`:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `num_adesao INTEGER NOT NULL REFERENCES adesoes(numero)`, `unidade_id INTEGER NOT NULL REFERENCES unidades(id)` *(preenchida automaticamente pela unidade ativa do usuário no ato do acordo, preservando histórico caso o colaborador mude de filial)*, `carne_acordo_numero INTEGER NOT NULL REFERENCES carnes(numero)`, `data_acordo DATE NOT NULL DEFAULT CURRENT_DATE`, `valor_original_total NUMERIC(12,2) NOT NULL CHECK (> 0)`, `valor_desconto NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (>= 0)`, `valor_acrescimo NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (>= 0)`, `valor_negociado_total NUMERIC(12,2) NOT NULL CHECK (> 0)`, `valor_entrada NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (>= 0)`, `quantidade_parcelas SMALLINT NOT NULL CHECK (>= 1)`, **`status status_renegociacao_enum NOT NULL DEFAULT 'EM_ANDAMENTO'`** (**`AGUARDANDO_ENTRADA`** *[quando `valor_entrada > 0`, até a quitação da entrada]*, `EM_ANDAMENTO`, `QUITADO`, `CANCELADO`), `autorizacao_excecao_id BIGINT REFERENCES autorizacoes_financeiras_excecao(id)`, `documento_emitido_id BIGINT REFERENCES documentos_emitidos(id)`, `observacoes TEXT`, `quitado_em TIMESTAMPTZ`, `cancelado_em TIMESTAMPTZ`, **`cancelado_por_usuario_id BIGINT REFERENCES usuarios(id)`**, `motivo_cancelamento TEXT`, `created_at`, `updated_at`, `created_by`, `updated_by`.
  * **`renegociacao_itens` *(tabela pura de ligação, sem `public_id`)*:** `renegociacao_id BIGINT NOT NULL REFERENCES renegociacoes(id) ON DELETE CASCADE`, `parcela_original_id BIGINT NOT NULL REFERENCES parcelas(id)`, `valor_original_parcela NUMERIC(12,2) NOT NULL CHECK (>= 0)`, `created_at`, `created_by`, `PRIMARY KEY (renegociacao_id, parcela_original_id)`. *(A coluna `parcelas.parcela_consolidadora_id` permanece restrita à cascata da parcela `'UNICA'`.)*
  * **Novação Jurídica e Fim da Cobrança Duplicada no Sicoob/DDA (CDC Art. 42):**
    * **Se o acordo NÃO possui entrada (`valor_entrada = 0`):** nasce já em **`EM_ANDAMENTO`**; as $N$ parcelas originais recebem encerramento técnico definitivo por substituição (`valor_pago = 0.00`, `situacao_parcela = 'RENEGOCIADA'`, `origem_liquidacao = 'RENEGOCIACAO'`), saindo imediatamente da inadimplência sem inflar o caixa, **E todas as originais que ainda estiverem `REGISTRADO` no Sicoob entram imediatamente na fila de Pedido de Baixa CNAB `'02'`** (evitando cobrança duplicada no DDA do associado!). As $M$ parcelas do acordo (`REN 01/M..REN M/M`, ou `REN 01/01` se à vista) nascem com `tipo_parcela = 'ACORDO_RENEGOCIACAO'`, `situacao_parcela = 'ABERTA'`, `nosso_numero` próprio, registro CNAB e liquidação automática pelo retorno bancário.
    * **Se o acordo POSSUI entrada (`valor_entrada > 0`, com pagamento no ato ou em data negociada):** nasce em **`AGUARDANDO_ENTRADA`** (as originais ficam vinculadas ao acordo em `RENEGOCIADA`, mas **só entram na fila de Pedido de Baixa CNAB `'02'` do Sicoob assim que a parcela de entrada for quitada** — momento em que o acordo passa automaticamente para `EM_ANDAMENTO`! Isso protege contra acordos de má-fé em que o cliente não paga nem a entrada, mantendo proteção contra cobrança dupla a partir da confirmação do acordo).
    * **No momento em que o cliente quita a última parcela do acordo:** o acordo passa para **`QUITADO`** e as $N$ parcelas originais passam de `'RENEGOCIADA'` para **`'QUITADA_POR_ACORDO'`** (mantendo `valor_pago = 0.00` para jamais duplicar o caixa).
    * **Inadimplência do Acordo e Novo Acordo Substitutivo (Novação Sucessiva):** Como o débito antigo foi substituído pelo acordo, **o cliente responde pelas parcelas do acordo**; se atrasar qualquer parcela do acordo, ela aparece na inadimplência e, caso renegocie novamente no futuro, firma-se um **novo acordo substituindo as parcelas abertas do acordo não cumprido** (mais eventuais novas mensalidades vencidas), sem ressuscitar os boletos originais já baixados. *(Apenas em caso de erro operacional de digitação em que nenhuma parcela nem a entrada foram pagas, o acordo pode ser cancelado devolvendo as originais para `'ABERTA'` — gerando novo `nosso_numero` caso alguma já tivesse sofrido baixa `'02'`.)*
  * **Impacto nos Relatórios de Inadimplência:** Como o débito original foi substituído (`RENEGOCIADA`), apenas os **valores em aberto do acordo** contam (parcelas do acordo vencidas na Inadimplência, e parcelas do acordo ainda a vencer em Contas a Receber / Acordos em Andamento). O Relatório de Clientes Inadimplentes (`REL-03`) terá:
    1. **Filtro Geral de Inadimplentes (Padrão):** Lista todos os clientes com parcelas `ABERTA` e vencidas, englobando tanto mensalidades regulares (`MENSALIDADE_PF` / `FATURA_MENSAL_PJ`) quanto parcelas de acordo vencidas (`ACORDO_RENEGOCIACAO`);
    2. **Filtro Exclusivo de Inadimplência de Renegociações:** Exibe apenas clientes que atrasaram parcelas de acordo (`tipo_parcela = 'ACORDO_RENEGOCIACAO'` com `situacao_parcela = 'ABERTA'` e vencidas);
    3. **Filtro Exclusivo de Mensalidades Regulares:** Exibe apenas inadimplência de parcelas normais, sem acordos.

---

### 1.7 Meio de Pagamento (`forma_pagamento_enum`) e Substituição de `empresas` + `convenios` por `unidades`
* **Descoberta Crítica sobre o Legado:** No sistema legado, a tabela `CONVENIOS` (`COD_CONVENIO` `0..19`) **nunca foi usada para comissionados** — ela já armazena na prática a **Matriz (`JUIZ DE FORA`, ID `4`) e todas as Filiais**.
* **Estrutura Unificada (Decisão Final):**
  * **Remover a antiga tabela `convenios` (cadastrantes/filiais)** e **renomear/transformar `empresas` em `unidades`** (uma única tabela contendo Matriz + Filiais, identificada por `eh_matriz BOOLEAN NOT NULL DEFAULT FALSE`, onde `JUIZ DE FORA` é `TRUE` e concentra CNPJ oficial, Razão Social, Nome Fantasia e Logomarca SVG para boletos/relatórios, além de **`ativo BOOLEAN NOT NULL DEFAULT TRUE`** para marcar unidades encerradas como Leopoldina e impedir envio de carnês para unidades inativas). *(Nota: o nome `convenios` foi reaproveitado no Módulo 1 — item `1.25` — exclusivamente para as faixas de preço de atendimento da Rede Credenciada e Clínicas Próprias: Particular, Associado, Parceiro, Prefeitura).*
  * `contas_bancarias` possui FK `unidade_id REFERENCES unidades(id)` — hoje vinculada à unidade Matriz (`id = 4` / Juiz de Fora) e já preparada caso alguma filial venha a ter conta própria no futuro.
  * `clientes_pj` = **Empresas Clientes** (contratantes para funcionários).
  * **Rede Credenciada / Parceiros:** Modelada integralmente no item **`1.25`** (Módulo 1).
* **Ação no Schema e ETL:**
  1. Criar `forma_pagamento_enum` (`DINHEIRO`, `PIX`, `CARTAO_DEBITO`, `CARTAO_CREDITO`, `BOLETO_BANCARIO`, `LEGADO`, `OUTRO`) e coluna `forma_pagamento` em `parcelas`.
  2. Migrar `CONVENIOS` (`0..19`) diretamente para **`unidades`** preservando os IDs originais, mesclar os dados de `EMPRESA` (CNPJ, Razão Social, Logomarca) no registro matriz (`id = 4` / `JUIZ DE FORA`), **unificar os dois registros de `LEOPOLDINA` (`14` e `15`)** e marcar unidades encerradas (como Leopoldina) com **`ativo = FALSE`** *(**regra de proteção:** marcar `ativo = FALSE` **jamais** impacta, cancela ou bloqueia clientes ativos dessa unidade — restringe apenas a escolha em novos cadastros e direciona o envio de carnês desses associados para os **Correios** ou retirada em unidade ativa, sem sugerir malote para a filial encerrada! Detalhado também na Seção 2, item 10)*.
  3. **Substituir todas as referências a `empresas(id)` / `empresa_id` no schema moderno:**
     * `seq_empresa_id` $\to$ `seq_unidade_id` (sincronizada após migração com `MAX(unidades.id) + 1`);
     * `usuarios.empresa_id` (linha 105) $\to$ `unidade_id` *(aceitando `NULL` para usuários sem vínculo de equipe interna — ex.: Associado PF, Empresa PJ ou Parceiro)*;
     * `adesoes.empresa_id` (linha 168) $\to$ `unidade_id`;
     * `lotes_arquivos.empresa_id` (linha 332) $\to$ `unidade_id` *(com `conta_bancaria_id` nos lotes bancários)*;
     * `fila_segunda_via.empresa_id` (linha 421) $\to$ `unidade_id`.
  4. Padronizar **`unidade_cadastro_id`** (`REFERENCES unidades(id)`) tanto em **`clientes_pf`** (substituindo `convenio_id`) quanto em **`clientes_pj`** (preenchida automaticamente pela unidade do usuário logado no ato do cadastro).
  5. Vincular `usuarios` a `unidade_id` e adicionar `unidade_recebimento_id` (FK -> `unidades.id`) em `parcelas`.
  6. **RBAC por Unidade:** Acesso de qualquer usuário interno **configurável livremente para `1`, `N` ou todas as unidades** via `usuario_unidades_acesso` / `acesso_todas_unidades` (item `1.10`).

---

### 1.8 Refatoração de `unidades` (ex-`empresas`): Separação da Central de Cobrança e Gestão de Planos/Adicionais
* **Decisões na Tabela `unidades` (Matriz/Filiais — Especificação Fechada):**
  * **Exclusividade:** O cadastro/gestão de unidades e o upload da logomarca institucional em **SVG** (`logomarca_storage_key` no Storage em nuvem, substituindo `logomarca_bytes BYTEA`) ficam protegidos pela permissão `unidades.gerenciar` (padrão: apenas `ADMINISTRADOR_MASTER`).
  * **Preservação de IDs no Módulo 1:** Como o Módulo 1 (Rede Credenciada) entrará em produção antes da migração do legado (`ABAC.FDB`), as unidades já devem ser cadastradas preservando os mesmos IDs do antigo `CONVENIOS` (`0..19`, sendo `4 = JUIZ DE FORA`). `EMPRESAS.DATA_ARQ` é descartado no ETL.
  * **Colunas Fechadas de `unidades`:**
    * `id INTEGER PRIMARY KEY DEFAULT nextval('seq_unidade_id')`, **`public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`**, `eh_matriz BOOLEAN NOT NULL DEFAULT FALSE`, `nome VARCHAR(100) NOT NULL`, `razao_social VARCHAR(120)` *(obrigatória na Matriz — usada no Header do CNAB 240)*, `nome_fantasia VARCHAR(120)` *(UI/PDF usa `COALESCE(nome_fantasia, razao_social, nome)`)*, `cnpj VARCHAR(14)` *(obrigatório na Matriz; opcional em filiais)*, `logomarca_storage_key VARCHAR(500)`, **`logomarca_sha256 CHAR(64)`** *(assinatura SHA-256 obrigatória quando `logomarca_storage_key` preenchida; armazenada no cofre `PUBLIC_MEDIA`)*, `endereco VARCHAR(120)` *(obrigatório na Matriz)*, `end_numero VARCHAR(15)`, `complemento VARCHAR(60)`, `bairro VARCHAR(60)`, `cidade VARCHAR(60)`, `estado CHAR(2)`, `cep VARCHAR(8)`, **`telefone1 VARCHAR(15)`**, **`telefone1_whatsapp BOOLEAN NOT NULL DEFAULT FALSE`**, **`telefone2 VARCHAR(15)`**, **`telefone2_whatsapp BOOLEAN NOT NULL DEFAULT FALSE`** *(apenas 2 telefones)*, `email VARCHAR(120)`, `responsavel_usuario_id BIGINT REFERENCES usuarios(id)`, `ativo BOOLEAN NOT NULL DEFAULT TRUE` *(ex.: Leopoldina `FALSE`)*, `created_at`, `updated_at`, `created_by`, `updated_by`.
  * **Travas:** Índice único parcial `WHERE eh_matriz = TRUE` (no máximo 1 Matriz); `CHECK (NOT eh_matriz OR (ativo = TRUE AND cnpj IS NOT NULL AND razao_social IS NOT NULL AND endereco IS NOT NULL))`; `CHECK (logomarca_storage_key IS NULL OR logomarca_sha256 IS NOT NULL)`.
* **Nova Tabela `unidades_dias_nao_uteis` *(63ª tabela — Feriados Municipais, Nacionais e Recessos por Unidade)*:**
  * Centraliza todos os dias e períodos sem expediente (feriados nacionais, municipais, recessos e pontos facultativos), com gestão **exclusiva do `ADMINISTRADOR_MASTER`** (permissão `unidades.gerenciar_calendario`).
  * **Colunas:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `unidade_id INTEGER REFERENCES unidades(id) ON DELETE CASCADE` *(quando `NULL` = feriado nacional ou recesso geral válido para **TODAS** as unidades; quando preenchido = feriado municipal ou recesso específico daquela unidade)*, `tipo tipo_dia_nao_util_enum NOT NULL` (`FERIADO_NACIONAL`, `FERIADO_MUNICIPAL`, `RECESSO`, `PONTO_FACULTATIVO`), `data_inicio DATE NOT NULL`, `data_fim DATE NOT NULL` *(`CHECK (data_fim >= data_inicio)` — permite cadastrar feriado de 1 dia ou período inteiro de recesso)*, `recorrente_anual BOOLEAN NOT NULL DEFAULT FALSE` *(**feriados fixos** usam `TRUE`: cadastrados 1 única vez e válidos automaticamente todo ano; **recessos e feriados móveis** usam `FALSE`: **recessos devem ser cadastrados anualmente** pelo `ADMINISTRADOR_MASTER`, nunca repetidos automaticamente de um ano para o outro!)*, `descricao VARCHAR(150) NOT NULL`, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `updated_at`, `created_by`, `updated_by`.
  * **Travas:** `CHECK (data_fim >= data_inicio)` e **`CHECK (tipo <> 'RECESSO' OR recorrente_anual = FALSE)`** (impede marcar um recesso como fixo/recorrente anual).
  * **Uso Transversal:** Alimenta o cálculo de último dia útil e evita falsos alertas de "Dever de Casa" no futuro Caixa Diário, além de alertar/bloquear criações de grade na Agenda Médica em dias sem expediente.
* **Nova Tabela `contas_bancarias` *(ex-`contas_cobranca` — Bloco 2, Especificação Fechada)*:**
  * Extrai os dados bancários da antiga `empresas` para tabela própria preparada tanto para **cobrança bancária** (CNAB 240 / futura API Sicoob v3 com QR Code Pix) quanto para o **futuro Módulo Financeiro / Importação de Extratos**.
  * **Colunas Fechadas de `contas_bancarias`:**
    * `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `unidade_id INTEGER NOT NULL REFERENCES unidades(id)`, `descricao VARCHAR(100) NOT NULL`, `codigo_banco VARCHAR(3) NOT NULL`, `nome_banco VARCHAR(60) NOT NULL`, `agencia VARCHAR(6) NOT NULL`, `dv_agencia VARCHAR(2)`, `conta VARCHAR(15) NOT NULL`, `dv_conta VARCHAR(2)`, `tipo_conta tipo_conta_bancaria_enum NOT NULL DEFAULT 'CORRENTE'` (`CORRENTE`, `POUPANCA`, `PAGAMENTO`), **`tipo_chave_pix tipo_chave_pix_enum`** (`CPF`, `CNPJ`, `EMAIL`, `TELEFONE`, `ALEATORIA`), **`chave_pix VARCHAR(120)`** *(com trava exigindo ambos preenchidos ou ambos nulos)*;
    * **Bloco Opcional de Cobrança / Boletos:** `habilitada_cobranca BOOLEAN NOT NULL DEFAULT FALSE`, `eh_padrao_cobranca BOOLEAN NOT NULL DEFAULT FALSE`, `codigo_cedente VARCHAR(15)`, `carteira VARCHAR(5)`, `modalidade VARCHAR(5)`, `tipo_formulario_sicoob CHAR(1) DEFAULT '3'`, `especie_documento VARCHAR(4) NOT NULL DEFAULT 'DS'`, `aceite BOOLEAN NOT NULL DEFAULT FALSE`, `percentual_multa NUMERIC(5,2) NOT NULL DEFAULT 0.00`, `juros_mora_dia NUMERIC(10,2) NOT NULL DEFAULT 0.00`, `nsa_sequencial INTEGER NOT NULL DEFAULT 0`, `modo_integracao modo_integracao_banco_enum NOT NULL DEFAULT 'CNAB_240'` (`CNAB_240`, `API_SICOOB_V3`), **`cadastrar_pix_api BOOLEAN NOT NULL DEFAULT TRUE`** *(ativa QR Code Pix nos boletos via API v3)*, `numero_cliente_sicoob VARCHAR(30)`, `numero_contrato_cobranca VARCHAR(30)`, `apelido_credencial_cofre VARCHAR(80)` *(etiqueta de referência ao cofre de segredos do servidor — certificado e-CNPJ e senhas nunca ficam no banco)*, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `updated_at`, `created_by`, `updated_by`. *(Sem `dias_baixa_automatica`, pois o Sicoob já aplica baixa compulsória após 180 dias do vencimento.)*
  * **Travas:** `UNIQUE (codigo_banco, agencia, conta)`; índice único parcial `WHERE eh_padrao_cobranca = TRUE` (no máximo 1 conta padrão); `CHECK (NOT eh_padrao_cobranca OR (ativo = TRUE AND habilitada_cobranca = TRUE))` (proíbe desativar a padrão antes de eleger outra); `CHECK (NOT habilitada_cobranca OR (codigo_cedente IS NOT NULL AND carteira IS NOT NULL AND modalidade IS NOT NULL))`; `CHECK ((chave_pix IS NULL) = (tipo_chave_pix IS NULL))`.
  * **Extinguir `banco_cobranca_enum` e REMOVER banco do cadastro do cliente:** Não haverá mais coluna de banco/conta em `clientes_pf` nem em `clientes_pj`; manter **`conta_bancaria_id REFERENCES contas_bancarias(id)`** apenas em **`parcelas`** e **`lotes_arquivos`** bancários.
* **Novas Tabelas de Gestão de Planos, Benefícios Adicionais e Configurações Globais (Bloco 3 — Especificação Fechada):**
  * Extrair os preços antigos da tabela `empresas`. **Decisão fechada sobre taxas:** como as taxas (Adesão, Reativação e Manutenção Anual) custeiam carnê e carteirinhas igualmente para todos os planos, elas ficam **centralizadas exclusivamente em `configuracoes_sistema`** (separadas para PF e PJ), **sem** repetir colunas de taxa em `planos`.
  * **`planos`:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `nome VARCHAR(100) NOT NULL UNIQUE`, `descricao TEXT`, `plano_base_id BIGINT REFERENCES planos(id)` *(opcional p/ combos; UI sugere soma mas permite preço fechado)*, `valor_titular NUMERIC(12,2) NOT NULL CHECK (>= 0)`, `valor_dependente NUMERIC(12,2) NOT NULL CHECK (>= 0)`, `desconto_parcela_unica_percent NUMERIC(5,2) NOT NULL DEFAULT 20.00 CHECK (BETWEEN 0 AND 100)`, **`carencias_regras JSONB`** *(matriz dinâmica de carências cadastráveis pelo Administrador: lista de regras suportando `DIAS`, `PARCELAS_PAGAS` ou `UTILIZACOES` — **regra de ouro:** carência aplica-se EXCLUSIVAMENTE ao direito de uso do benefício, NUNCA para suspender/isentar pagamento)*, **`regras_contrato_texto TEXT`** *(bloco de regras particulares do plano obrigatoriamente impresso no PDF do contrato pelo backend)*, `disponivel_pf BOOLEAN NOT NULL DEFAULT TRUE`, `disponivel_pj BOOLEAN NOT NULL DEFAULT TRUE`, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `updated_at`, `created_by`, `updated_by`.
  * **`beneficios_adicionais`:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `nome VARCHAR(100) NOT NULL UNIQUE`, `descricao TEXT`, **`parceiro_fornecedor_id BIGINT REFERENCES parceiros(id)`** *(opcional — vincula ao parceiro/seguradora fornecedor, ex.: Porto Seguro)*, `valor_mensal_titular NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (>= 0)`, `valor_mensal_dependente NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (>= 0)`, **`idade_minima_adesao_meses SMALLINT CHECK (>= 0)`**, **`idade_maxima_adesao_meses SMALLINT CHECK (>= 0)`** *(armazenada em **meses** — **SEMPRE configurável por benefício, jamais fixa em código!** Ex.: `69 anos e 9 meses` = `837` meses no Funeral, digitado na UI em **Anos + Meses**! Impede nova entrada de quem excede a idade configurada; quem já está vigente e cumpre termo LGPD + pagamento dentro da tolerância segue enviado normalmente em todas as planilhas mensais)*, **`idade_maxima_permanencia_meses SMALLINT CHECK (>= 0)`** *(`NULL` = sem teto enquanto vigente e dentro dos requisitos; ou limite como `252` meses = 21 anos para filhos dependentes legais)*, **`exige_termo_lgpd BOOLEAN NOT NULL DEFAULT FALSE`** *(no Funeral = `TRUE`: exige que o associado possua `lgpd_aceito_em IS NOT NULL` — consentimento formal LGPD autorizando compartilhamento dos dados com a seguradora/parceiro, totalmente distinto da data técnica `updated_at` de edição de endereço/telefone!)*, **`tolerancia_parcelas_atraso SMALLINT NOT NULL DEFAULT 0 CHECK (>= 0)`** *(**Tolerância de Parcelas em Atraso** — nome distinto de Carência! Define quantas parcelas vencidas em aberto são toleradas para continuar enviando a pessoa na planilha mensal, ex.: `2` = quem deve até 2 parcelas continua sendo enviado; **dado sensível de auditoria:** toda alteração grava evento dedicado `REGRA_BENEFICIO_ALTERADA` em `auditoria_eventos` para linha do tempo histórica de vigência [ex.: Jan–Out/26 = Y parcelas] e cada remessa mensal congela qual tolerância valia naquela competência!)*, **`bloqueia_retorno_acima_idade_maxima BOOLEAN NOT NULL DEFAULT TRUE`** *(quando alguém atinge/ultrapassa a `idade_maxima_adesao_meses` configurada naquele benefício e falha no termo LGPD OU excede `tolerancia_parcelas_atraso`, dispara o **Alerta de Perda Irreversível** antes de removê-lo da listagem mensal — uma vez excluído e marcado como `perda_definitiva_por_idade = TRUE`, fica permanentemente inapto, **grava o evento `PERDA_BENEFICIO_POR_IDADE` na linha do tempo do associado em `historico_contratos`** [além de `auditoria_eventos`] para consulta imediata na Ficha 360º, e **não aparece mais no alerta nos meses seguintes**!)*, **`carencias_regras JSONB`** *(matriz dinâmica cadastrável pelo Administrador: dias normais, acidente, prazo adicional de sorteio, nº de parcelas pagas ou nº de utilizações — **exclusivamente para direito de uso, jamais para pagamento**)*, **`dia_corte_envio_fornecedor SMALLINT CHECK (BETWEEN 1 AND 28)`** *(ex.: dia `17`/`18` p/ seguradora do Funeral — quem entra após o corte só entra na próxima remessa e só começa a pagar o adicional quando a vigência efetiva começar)*, **`regra_inicio_vigencia regra_vigencia_beneficio_enum NOT NULL DEFAULT 'IMEDIATO'`** (`IMEDIATO`, `PRIMEIRO_DIA_MES_SEGUINTE_CORTE`, `PROXIMO_DIA_UTIL`), **`permite_titular BOOLEAN NOT NULL DEFAULT TRUE`**, **`permite_dependente BOOLEAN NOT NULL DEFAULT TRUE`**, `exige_dados_completos_dependente BOOLEAN NOT NULL DEFAULT FALSE` *(ex.: Seguro Funeral obriga CPF, estado civil, sexo e nascimento)*, **`parentescos_permitidos JSONB`** *(opcional — `NULL` = todos)*, **`limite_vidas_por_contrato SMALLINT CHECK (> 0)`**, **`regras_contrato_texto TEXT`** *(regras particulares + carências + limites de idade + corte — **obrigatório no backend** imprimir tabela de carências, limites de idade, corte/vigência e este bloco de regras no PDF de todo contrato PF/PJ e congelar no `dados_snapshot_json` de `documentos_emitidos`!)*, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `updated_at`, `created_by`, `updated_by`.
  * **5 Tabelas de Ligação de Benefícios + 1 Tabela de Envio Mensal Completo (`beneficios_envios_mensais` — sem `public_id`):**
    1. `plano_beneficios_inclusos` (`plano_id`, `beneficio_adicional_id`, `created_at`, `created_by` — PK composta);
    2. `cliente_pf_beneficios_adicionais` (`id`, `cliente_pf_numero`, `beneficio_adicional_id`, **`origem_vinculo origem_beneficio_enum NOT NULL DEFAULT 'CONTRATADO_AVULSO'`** [`INCLUSO_NO_PLANO` — materializado automaticamente com `valor_contratado = 0.00` quando a pessoa entra dentro dos critérios do benefício incluso no plano — ou `CONTRATADO_AVULSO`], `valor_contratado`, `ativo`, `data_inclusao`, **`data_inicio_vigencia DATE`**, `data_exclusao`, **`deleted_at TIMESTAMPTZ`**, **`deleted_by BIGINT REFERENCES usuarios(id)`**, **`codigo_externo_fornecedor VARCHAR(30)`** *(guarda o nº `Item` de 11 dígitos atribuído pela seguradora/fornecedor, ex.: Porto Seguro, para reconciliação direta e histórico!)*, **`perda_definitiva_por_idade BOOLEAN NOT NULL DEFAULT FALSE`** *(`TRUE` quando um beneficiário em ou acima da `idade_maxima_adesao_meses` configurada no benefício é excluído uma vez da planilha mensal por descumprir requisitos — torna-se inapto definitivo, registra `PERDA_BENEFICIO_POR_IDADE` em `historico_contratos`, não podendo retornar e deixando de aparecer no alerta dos meses seguintes!)*, **`ultimo_envio_competencia VARCHAR(4)`**, **`ultimo_envio_em DATE`**, **`ultimo_status_envio status_envio_beneficio_enum`** *(atalhos de leitura instantânea para exibir o último envio na Ficha 360º e na futura Área Logada do Associado sem varrer a tabela histórica inteira!)*, auditoria);
    3. `dependente_pf_beneficios_adicionais` *(mesma estrutura completa)*;
    4. `funcionario_pj_beneficios_adicionais` *(mesma estrutura completa)*;
    5. `dependente_func_pj_beneficios_adicionais` *(mesma estrutura completa)*;
    6. **`beneficios_envios_mensais` *(Histórico Completo da Planilha Mensal — Enviados + Não Enviados + Espelho Financeiro Congelado da Remessa + Contador de Meses em Cortesia)*:** `id BIGSERIAL PK`, `beneficio_adicional_id BIGINT NOT NULL REFERENCES beneficios_adicionais(id)`, `competencia VARCHAR(4) NOT NULL` *(ex.: `'2612'`)*, `lote_arquivo_id BIGINT REFERENCES lotes_arquivos(id)` *(planilha/espelho mensal salvo no Storage com `hash_sha256`)*, **`tolerancia_parcelas_aplicada SMALLINT`** *(foto congelada da `tolerancia_parcelas_atraso` vigente nessa remessa — também gravada no `resumo_processamento` de `lotes_arquivos` para cruzamento imediato remessa $\times$ tolerância!)*, ponteiro exclusivo do beneficiário (`cliente_pf_numero`, `dependente_pf_id`, `funcionario_pj_id`, `dependente_func_pj_id` — `CHECK` exigindo exatamente 1 preenchido), **`status_envio status_envio_beneficio_enum NOT NULL`** (`ENVIADO_REGULAR`, `ENVIADO_CORTESIA_INADIMPLENTE`, `NAO_ENVIADO_INADIMPLENCIA`, `NAO_ENVIADO_SEM_LGPD`, `NAO_ENVIADO_FORA_IDADE`, `NAO_ENVIADO_PERDA_DEFINITIVA`, `NAO_ENVIADO_FORA_CORTE`, `CONFERENCIA_FALTANTE`, `CONFERENCIA_EXCEDENTE`), **`motivo_detalhado TEXT`** *(motivo claro gravado para pesquisa futura rápida sobre por que a pessoa foi ou não foi enviada)*, **`snapshot_situacao_json JSONB NOT NULL`** *(**Espelho Financeiro Congelado do Associado no Dia da Remessa** — substitui o processo manual de salvar planilha provisória + cópia `.zip` do banco todo mês! Grava: data do processamento, situação do contrato, idade exata em anos e meses na data, `lgpd_aceito_em`, **`qtd_parcelas_vencidas`**, **`qtd_parcelas_puladas`**, **`apenas_parcela_pulada` (`SO_PP`)**, **`valor_total_vencido`**, **`data_mais_antiga_vencida`**, **`tempo_debito_meses`**, **`ultima_parcela_paga_vencimento`**, lista exata das parcelas abertas naquela data `[{anomes, data_vencimento, valor}]`, tolerância aplicada, status de carência e motivo — permitindo provar com 100% de transparência à família em qualquer consulta futura ou falecimento todas as vezes em que perdeu o direito e exatamente por quê!)*, `decidido_por_usuario_id BIGINT REFERENCES usuarios(id)`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
    * **Cálculo Nativo de `Parcelas Puladas` (`PP` / `SO_PP`) e Relatório de Cobrança (substitui definitivamente a tabela manual `TESTE` + script do FlameRobin):**
      * O sistema calcula nativamente para qualquer associado (sem precisar criar tabela temporária manual `TESTE`, pois já sabe exatamente quem possui `lgpd_aceito_em` preenchido e vínculo ativo no benefício!):
        * **Parcelas elegíveis para análise:** parcelas vencidas em aberto (`situacao_parcela = 'ABERTA'`, `data_vencimento < data_referencia`) do tipo mensalidade (`tipo_parcela = 'MENSALIDADE_PF'`, ou `COTA_UNICA_ANUAL` apenas quando `carnes.modalidade_cobranca = 'ANUAL_UNICA'`, ignorando a `'UNICA'` opcional de `CARNE_12_MAIS_UNICA` e lançamentos `'DEBIT'`/`ACORDO_RENEGOCIACAO`);
        * **Parcela Pulada (`PP`):** parcela vencida em aberto `p1` para a qual já existe uma parcela mensal **paga** `p2` do mesmo contrato com competência posterior (`p2.anomes > p1.anomes`) — *com blindagem extra exigindo `p1.data_vencimento < data_referencia` em ambas as contagens para que uma parcela futura ainda não vencida nunca distorça a conta*;
        * **`apenas_parcela_pulada` (`SO_PP`):** `TRUE` (`OK`) quando `qtd_parcelas_vencidas = qtd_parcelas_puladas` (todas as parcelas em atraso são meses antigos pulados, sem inadimplência consecutiva recente); `FALSE` (`NÃO`) quando existem meses consecutivos em aberto;
        * **`tempo_debito_meses`:** diferença exata em meses inteiros entre a data de referência e `MIN(data_vencimento)` das parcelas vencidas (subtraindo `1` se o dia atual for menor que o dia do vencimento mais antigo).
      * Além de gravar esses indicadores no `snapshot_situacao_json` e exibi-los no fechamento da remessa do benefício, essa mesma consulta vira um **Relatório Nativo de Priorização de Cobrança (Parcelas Vencidas e Puladas)** filtrável por unidade, cidade, faixa etária e padrão `PP` / `SO_PP`.
    * **Fluxo Real da Planilha Mensal Completa + Backup Automático Pré-Remessa + Cofre de Prova Imutável (substitui FlameRobin + Planilha Provisória + cópia `.zip` manual do banco):** Todo mês, o sistema gera a **listagem completa** de todas as vidas que cumprem os requisitos vigentes (**termo LGPD aceito + pagamento dentro de `tolerancia_parcelas_atraso`**, destacando casos de **parcela pulada** [`PP` / `SO_PP`] para apoiar a decisão humana!). Antes de fechar a lista, exibe o **Painel de Alerta de Perda Irreversível** destacando uma a uma as pessoas que atingiram/ultrapassaram a `idade_maxima_adesao_meses` configurada no benefício, **ainda não marcadas como `perda_definitiva_por_idade`** e que não cumprem os requisitos — informando automaticamente **há quantos meses cada pessoa já está nessa situação/cortesia** — para decisão individual entre **manter por cortesia** ou **excluir definitivamente** (`perda_definitiva_por_idade = TRUE`, nunca mais alertando). Ao fechar a competência, o sistema executa de forma integrada:
      * **(0) Backup Automático Completo do Banco Pré-Remessa (com Download Exclusivo Master e Limpeza Programada da Nuvem):** Antes de finalizar a remessa mensal de qualquer benefício terceirizado (e também disponível sob demanda para o `ADMINISTRADOR_MASTER`), um processo em segundo plano executa um backup lógico compactado completo do PostgreSQL (`pg_dump -Fc`, usando a role dedicada somente-leitura `sgc_backup`), calcula sua assinatura criptográfica **`SHA-256`**, salva em bucket privado criptografado do Storage em nuvem e registra em **`financeiro.lotes_arquivos`** (`tipo_lote = 'BACKUP_BANCO_PRE_REMESSA'`, gravando `expira_em = NOW() + dias_retencao_backup_nuvem` e auditando `BACKUP_BANCO_GERADO`). O **`ADMINISTRADOR_MASTER`** (com 2FA ativo e link temporário assinado, gravando `DOWNLOAD_DOCUMENTO` + `download_em`/`download_por_usuario_id`) baixa o arquivo `.dump` para seu acervo local eterno (OneDrive/HD). Uma rotina diária remove automaticamente da nuvem os backups vencidos — **para nunca encher o servidor** — obedecendo a 3 proteções: (i) preserva sempre os últimos **`manter_minimo_backups_nuvem`** (padrão `3`); (ii) dispara **alerta no painel e por e-mail do Master 7 dias antes de expirar** caso o arquivo ainda não tenha sido baixado; e (iii) com **`bloquear_expurgo_backup_nao_baixado = TRUE`** (padrão), **nunca apaga da nuvem um backup que ainda não foi baixado pelo Master**! Mesmo após a remoção do arquivo binário da nuvem (`excluido_storage_em` + evento `BACKUP_BANCO_EXPURGADO_NUVEM`), o registro histórico e o `hash_sha256` permanecem gravados eternamente em `lotes_arquivos`, provando anos depois que a cópia local baixada é 100% autêntica e inalterada. *(Complementa o backup diário contínuo/PITR nativo do provedor de banco em nuvem.)*
      * **(1)** Grava todos os enviados e não enviados em `beneficios_envios_mensais` com `snapshot_situacao_json` e atualiza `ultimo_envio_*` no vínculo (leitura instantânea na ficha e na futura Área Logada);
      * **(2)** Gera e arquiva no Storage (`lotes_arquivos` com `hash_sha256` imutável, **permanente — sem expiração**) o **Espelho Congelado da Remessa (XLSX/PDF)** com 3 visões (**Enviados**, **Não Enviados/Retirados com Motivo** e **Espelho Financeiro Completo do Dia**) + a **Planilha de Envio no Layout do Fornecedor** (ex.: Porto Seguro Layout 3 — `NOME`, `CPF`, `SEXO` `M/F`, `ESTADO CIVIL` `1..5`, `DATA NASCIMENTO`, já pré-validada e com **bloqueio rígido impedindo gerar planilha com qualquer CPF duplicado ou inválido**!);
      * **(3)** **Reconciliação Automática da Fatura do Fornecedor (`*_ATL.xls` prioritário, `*_ATL.pdf` e `.xlsx`) + Alertas Críticos de Qualquer Inconsistência:** Aceita importar **tanto a planilha final enviada (`.xlsx`) quanto o arquivo oficial de confirmação/fatura devolvido pela Porto Seguro** — prioritariamente o **`*_ATL.xls`** *(que traz **`Item`**, **`Segurado`**, **`CPF`** e **`Prêmio V.G.+APC`**, sendo internamente texto delimitado por TAB em `Latin-1` — exigir exceção controlada no validador de *Magic Bytes* para este importador e aplicar `LPAD(..., 11, '0')` no CPF porque a seguradora omite zeros à esquerda antes do hífen!)* — e opcionalmente o **`*_ATL.pdf`** (cruzando por `Item` + nome normalizado truncado em 40 chars). Na hora da importação, o sistema atualiza `codigo_externo_fornecedor` (`Item`), verifica o total financeiro da fatura, dispara **Alerta Crítico Automático de "Fatura Repetida"** caso o conjunto de vidas/CPFs faturados venha idêntico ao da fatura do mês anterior *(indicando que a remessa do mês não foi processada pela seguradora!)*, dispara **alerta destacado para TODA E QUALQUER inconsistência encontrada** *(mesmo 1 única vida faltante, 1 excedente, CPF duplicado, valor unitário/total do prêmio divergente, competência/vigência incompatível ou grafia diferente — zero divergência silenciosa!)* e gera o **Painel + Relatório `.xlsx` de Conferência** pronto para contestação junto à seguradora (Confirmados por CPF $\times$ Enviados mas NÃO Faturados $\times$ Faturados mas NÃO Enviados $\times$ CPFs Duplicados $\times$ Divergência de Grafia/Truncamento de Nome);
      * **(4)** Emite **relatório gerencial interno** comparando entradas e saídas mês contra mês.
    * **Documentos de Referência do Plano Funerário (salvos localmente em `documentos_auxiliares/`, protegidos no `.gitignore` — REVISÃO OBRIGATÓRIA na etapa de geração dos PDFs de Contratos de Adesão e do Parser Porto Seguro):**
      * `Funeral_01_Cobertura_Servico_Assistencia_Funeral.pdf` *(descritivo oficial de cobertura SAF)*;
      * `Funeral_02_Orientacao_Modelo_Boleto_Vencimento.pdf` *(orientação visual sobre vencimento adiado vs. competência original no `Nº do Documento` e perda de cobertura em caso de atraso)*;
      * `Funeral_03_Regras_Especiais_Coberturas.pdf` *(regras oficiais MQC, IPA, SAF, Sorteio Mensal, carência 90 dias + 2 meses sorteio, limite exato de `69 anos e 9 meses` e regra de perda definitiva por inadimplência)*;
      * `Planilha_1426228_17_12_2026_16_06_27.xlsx`, `01_..._2026-11_..._ATL.xls`, `01_..._2026-12_..._ATL.xls` e `01_..._2026-12_..._ATL.pdf` *(exemplos reais completos de envio Layout 3 e retorno oficial de fatura da Porto Seguro — referência exata para o parser de reconciliação e detecção de fatura repetida!)*.
  * **`configuracoes_sistema` *(linha única global `id = 1`, sem `public_id` — toda configuração abaixo deve conter explicação clara na UI administrativa e via `COMMENT ON COLUMN` no `.sql`)*:** `id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1)`, **`plano_padrao_pf_id BIGINT REFERENCES planos(id)`** *(pré-selecionado/assumido em novos cadastros PF; proibido inativar plano enquanto for padrão)*, **`plano_padrao_pj_id BIGINT REFERENCES planos(id)`** *(sugerido em novos cadastros PJ; proibido inativar enquanto for padrão)*, **`permitir_escolha_modalidade_pf BOOLEAN NOT NULL DEFAULT FALSE`** *(versão futura: enquanto `FALSE`, todo carnê PF nasce `CARNE_12_MAIS_UNICA` com 12 mensais + `'UNICA'` obrigatória; quando `TRUE`, libera escolha Anual/Mensal na Área do Cliente)*, `taxa_adesao_pf NUMERIC(12,2) NOT NULL DEFAULT 25.00`, `taxa_reativacao_pf NUMERIC(12,2) NOT NULL DEFAULT 25.00`, `taxa_manutencao_anual_pf NUMERIC(12,2) NOT NULL DEFAULT 25.00`, **`taxa_adicao_dependente_pf NUMERIC(12,2) NOT NULL DEFAULT 35.00`** *(cobrada por inclusão de dependente após adesão inicial; remoção é gratuita)*, **`limite_maximo_dependentes_pf SMALLINT DEFAULT 6 CHECK (limite_maximo_dependentes_pf > 0)`** *(`NULL` = sem limite)*, **`limite_maximo_dependentes_pj SMALLINT CHECK (limite_maximo_dependentes_pj > 0)`** *(`DEFAULT NULL` = sem limite)*, **`idade_minima_adesao_titular SMALLINT NOT NULL DEFAULT 18 CHECK (>= 0)`**, **`idade_maxima_adesao_titular SMALLINT NOT NULL DEFAULT 110 CHECK (> 0)`** *(trava exclusiva contra erro de digitação de data na adesão/novo cadastro — jamais cancela, suspende ou interrompe contrato vigente de associado que atinja ou ultrapasse 110 anos!)*, **`validade_carteirinha_provisoria_mes_carne_dias SMALLINT NOT NULL DEFAULT 90 CHECK (> 0)`** *(validade da Carteirinha Provisória Digital quando o mês/ano de emissão for igual ao mês/ano de geração do carnê atual)*, **`validade_carteirinha_provisoria_outros_dias SMALLINT NOT NULL DEFAULT 30 CHECK (> 0)`** *(validade em qualquer outro mês/momento)*, **`validade_autorizacao_dias SMALLINT NOT NULL DEFAULT 30 CHECK (> 0)`**, **`modalidade_taxa_adesao_pj modalidade_taxa_pj_enum NOT NULL DEFAULT 'ISENTO'`** (`ISENTO`, `FIXO_POR_EMPRESA`, `POR_FUNCIONARIO`, `POR_VIDA`), `taxa_adesao_pj NUMERIC(12,2) NOT NULL DEFAULT 0.00`, **`modalidade_taxa_reativacao_pj modalidade_taxa_pj_enum NOT NULL DEFAULT 'ISENTO'`**, `taxa_reativacao_pj NUMERIC(12,2) NOT NULL DEFAULT 0.00`, **`modalidade_taxa_manutencao_pj modalidade_taxa_pj_enum NOT NULL DEFAULT 'ISENTO'`**, `taxa_manutencao_anual_pj NUMERIC(12,2) NOT NULL DEFAULT 0.00`, **`dias_carencia_primeiro_carne_adesao SMALLINT NOT NULL DEFAULT 25`** *(mínimo de dias após pagamento da entrada `Taxa de Adesão + 1ª Mensalidade` para definir vencimento da `01/12` do 1º carnê PF)*, **`dias_carencia_primeiro_carne_reativacao SMALLINT NOT NULL DEFAULT 25`** *(mesmo prazo configurável de forma independente para a Reativação PF)*, **`dia_corte_inclusao_pj SMALLINT NOT NULL DEFAULT 20 CHECK (BETWEEN 1 AND 28)`** *(dia limite do mês no PJ Pós-Pago: inclusões até esse dia entram na competência atual; após esse dia, na seguinte — salvo se desligadas no mesmo mês)*, `max_parcelas_aberto_renovacao SMALLINT NOT NULL DEFAULT 0`, **`janela_renovacao_carne_dias SMALLINT NOT NULL DEFAULT 70`** *(mesmo prazo de 70 dias validado no executável legado, configurável)*, **`dias_alerta_carne_na_unidade SMALLINT NOT NULL DEFAULT 7`**, **`dias_alerta_apos_aviso_carne SMALLINT NOT NULL DEFAULT 7`**, **`dias_sugerir_correios_carne SMALLINT NOT NULL DEFAULT 30`**, **`dias_alerta_vencimento_carne_nao_entregue SMALLINT NOT NULL DEFAULT 5`**, `cobrar_segunda_via_carne BOOLEAN NOT NULL DEFAULT FALSE`, `valor_segunda_via_carne NUMERIC(12,2) NOT NULL DEFAULT 0.00`, `cobrar_segunda_via_cartao BOOLEAN NOT NULL DEFAULT FALSE`, `valor_segunda_via_cartao NUMERIC(12,2) NOT NULL DEFAULT 0.00`, **`dias_retencao_backup_nuvem SMALLINT NOT NULL DEFAULT 90 CHECK (>= 7)`** *(prazo em dias para manter backups lógicos pré-remessa no Storage em nuvem antes da limpeza automática)*, **`manter_minimo_backups_nuvem SMALLINT NOT NULL DEFAULT 3 CHECK (>= 1)`** *(quantidade mínima de backups pré-remessa mais recentes sempre preservados na nuvem)*, **`bloquear_expurgo_backup_nao_baixado BOOLEAN NOT NULL DEFAULT TRUE`** *(trava de segurança impedindo que a limpeza automática apague um backup pré-remessa da nuvem antes de o `ADMINISTRADOR_MASTER` confirmar o download local, disparando alerta 7 dias antes de vencer)*, **`dias_validade_dispositivo_confiavel SMALLINT NOT NULL DEFAULT 30 CHECK (BETWEEN 1 AND 90)`** *(prazo máximo em dias que um dispositivo autenticado via 2FA pode permanecer marcado como confiável — jamais eterno!)*, **`minutos_inatividade_sessao_interna SMALLINT NOT NULL DEFAULT 20 CHECK (BETWEEN 5 AND 120)`** *(logout automático por inatividade da Equipe Interna — padrão `20` minutos, alinhado ao fechamento automático de turno de caixa! Aviso regressivo na tela 2 min antes; jamais deixa sessão aberta eternamente)*, **`minutos_inatividade_sessao_externa SMALLINT NOT NULL DEFAULT 30 CHECK (BETWEEN 5 AND 180)`** *(logout automático por inatividade para Portais Externos — Associados, Dependentes, Empresas PJ e Parceiros)*, `updated_at`, `updated_by`.

---

### 1.9 Auditoria Direta nas Tabelas (`created_by` e `updated_by`)
* **Estado Atual no SQL Moderno:** As tabelas possuem `created_at` e `updated_at`, mas não possuem colunas diretas de autoria (`created_by` / `updated_by`), ficando a identificação do usuário apenas em `auditoria_eventos` (ou `liquidado_por_usuario_id` [ex-`baixado_por_usuario_id`] em `parcelas`).
* **Ação no Schema:** Padronizar **`created_by BIGINT REFERENCES usuarios(id)`** e **`updated_by BIGINT REFERENCES usuarios(id)`** em `unidades` e nas demais tabelas principais de cadastro/negócio (permitindo `NULL` para registros iniciais de seed/ETL legado).

---

### 1.10 Arquitetura Completa de Identidade Única (`usuarios`), Vínculos/Papéis (`usuario_vinculos_acesso`), 2FA Obrigatório e Matriz RBAC Dinâmica por Unidade (Bloco 7 + Etapa 4 — Fechado)
* **Substituição Completa do Modelo Legado:** Eliminar as 18 colunas booleanas fixas da tabela `usuarios` e adotar arquitetura moderna de **Identidade Única por CPF (1 pessoa humana = 1 único login)** + **Seletor/Troca de Área (estilo "Mercado Livre")** + **Perfis-Modelo editáveis + Catálogo de Permissões com Hierarquia + Matriz Independente por Unidade**.
* **Especificação Fechada das 12 Tabelas de Segurança, Identidade Única, Sessões/Dispositivos, LGPD, RH e Log de E-mails:**
  1. **`perfis_modelo`:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `codigo VARCHAR(60) NOT NULL UNIQUE`, `nome VARCHAR(80) NOT NULL UNIQUE`, `descricao TEXT`, `acesso_todas_unidades_padrao BOOLEAN NOT NULL DEFAULT FALSE`, `eh_master_sistema BOOLEAN NOT NULL DEFAULT FALSE` *(blinda `ADMINISTRADOR_MASTER`: sempre acesso total em todas as unidades, impossível desativar ou restringir filial por acidente)*, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `updated_at`, `created_by`, `updated_by`. Nasce com 4 perfis padrão: `ADMINISTRADOR_MASTER` (blindado), `ADMINISTRADOR`, `GERENTE` e `OPERADOR` — podendo o Master criar, ativar/desativar e alterar livremente outros perfis-modelo na Área de Segurança.
  2. **`permissoes_catalogo`:** `id BIGSERIAL PK`, `codigo VARCHAR(80) NOT NULL UNIQUE` *(formato `area.acao`, ex.: `clientes_pf.cancelar_com_debitos`)*, `area VARCHAR(60) NOT NULL`, `nome VARCHAR(120) NOT NULL`, `descricao TEXT`, **`permissao_pai_id BIGINT REFERENCES permissoes_catalogo(id)`** *(**Hierarquia Obrigatória no Backend e na UI:** ao ligar uma permissão filha — ex.: Editar ou Excluir — o sistema liga automaticamente todas as permissões pré-requisito acima dela [ex.: Visualizar / Editar]; ao desligar uma pai [ex.: Visualizar], desliga automaticamente as dependentes abaixo dela, impedindo combinações absurdas como editar sem visualizar)*, `escopo_global BOOLEAN NOT NULL DEFAULT FALSE`, `ativo BOOLEAN NOT NULL DEFAULT TRUE`. *(Mais a tabela pura de ligação **`perfil_modelo_permissoes`** [`perfil_modelo_id`, `permissao_id`] sem `public_id`.)*
  3. **`usuarios` *(Identidade Única da Pessoa Física — sem colunas de vínculos externos soltas)*:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, **`eh_usuario_sistema BOOLEAN NOT NULL DEFAULT FALSE`** *(`TRUE` exclusivamente para contas técnicas bloqueadas para login humano como `MIGRACAO_LEGADO` e `INTEGRACAO_API_SICOOB`)*, **`cpf VARCHAR(11) UNIQUE`** *(somente dígitos, validado Módulo 11 — garante **1 pessoa humana = 1 único login**; aceita `NULL` apenas para contas `eh_usuario_sistema = TRUE` e na transição temporária dos 5 operadores legados até preenchimento obrigatório no 1º acesso)*, `nome VARCHAR(100) NOT NULL`, **`data_nascimento DATE`** *(opcional — viabiliza aviso de aniversário no painel inicial)*, **`telefone VARCHAR(20)`**, **`telefone_whatsapp BOOLEAN NOT NULL DEFAULT FALSE`**, **`apelido VARCHAR(50) NOT NULL`** *(único case-insensitive via `UNIQUE (LOWER(apelido))`)*, **`email VARCHAR(150)`** *(único case-insensitive quando preenchido via `UNIQUE (LOWER(email)) WHERE email IS NOT NULL`)*, **`senha_hash VARCHAR(255) NOT NULL`**, `trocar_senha_proximo_login BOOLEAN NOT NULL DEFAULT FALSE`, `dois_fatores_tipo tipo_2fa_enum NOT NULL DEFAULT 'APP_AUTHENTICATOR'` (`APP_AUTHENTICATOR`, `EMAIL` — **2FA Obrigatório para TODOS**, sem opção de desligar; perda de celular tratada via reset administrativo), `dois_fatores_segredo_criptografado TEXT`, `dois_fatores_configurado_em TIMESTAMPTZ`, `codigos_recuperacao_hash JSONB` *(códigos de emergência 2FA estilo GitHub: salvos EXCLUSIVAMENTE como hash irreversível, exibidos na tela **UMA ÚNICA VEZ** na ativação/regeneração sob responsabilidade do usuário — impossível visualizar posteriormente por qualquer pessoa ou via banco; tela de segurança mostra apenas quantos códigos restam e permite gerar novo lote exigindo Senha + 2FA, invalidando os antigos!)*, **`token_version INTEGER NOT NULL DEFAULT 1`** *(contador incrementado a cada troca de senha, reset de 2FA ou "Sair de todos os dispositivos" — invalida instantaneamente em 1 segundo todos os tokens JWT ativos em outros aparelhos sem esperar expiração!)*, `unidade_id INTEGER REFERENCES unidades(id)` *(unidade padrão quando possuir vínculo `EQUIPE_INTERNA`)*, `perfil_modelo_id BIGINT REFERENCES perfis_modelo(id)` *(último molde escolhido p/ Equipe Interna: selo `GERENTE`, `GERENTE (Alterado)` e reconhecimento automático se coincidir 100% com outro perfil ativo)*, `acesso_todas_unidades BOOLEAN NOT NULL DEFAULT FALSE`, `espelhar_permissoes_unidades BOOLEAN NOT NULL DEFAULT TRUE` *(nasce LIGADA; ao desligar preserva cópia em cada filial p/ edição independente)*, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `bloqueado_ate TIMESTAMPTZ`, `tentativas_login_falhas SMALLINT NOT NULL DEFAULT 0`, `ultimo_login_em TIMESTAMPTZ`, `created_at`, `updated_at`, `created_by`, `updated_by`.
     * **Login Flexível (3 Portas para a Mesma Conta):** A tela de login aceita **CPF** OU **Apelido (`apelido`)** OU **E-mail (`email`)** + Senha + **2FA obrigatório** em qualquer novo dispositivo.
     * **Blindagem Anti-Ataque de Credenciais (4 Camadas Obrigatórias no Backend + Redis):**
       1. *Força Bruta na Mesma Conta:* bloqueio progressivo por conta independente do IP (`tentativas_login_falhas` + `bloqueado_ate`) + alerta por e-mail ao titular + evento `BLOQUEIO_USUARIO`;
       2. *Ataque do Mesmo IP em Várias Contas (Credential Stuffing):* limite de velocidade por IP/sub-rede no Redis + bloqueio temporário (`BLOQUEIO_IP`) + desafio anti-robô invisível (ex.: *Cloudflare Turnstile*) em volume anormal;
       3. *Ataque Distribuído com a Mesma Senha em Contas/IPs Diferentes (Password Spraying):* contador em memória temporária no Redis usando assinatura criptográfica irreversível (`HMAC-SHA256` com chave secreta do servidor — nunca salva senha em texto!) detectando quando a mesma senha errada falha em múltiplas contas distintas (`>= 5` contas em 15 min, mesmo de IPs diferentes), gravando evento crítico **`ATAQUE_CREDENCIAIS_DETECTADO`**, alertando o `ADMINISTRADOR_MASTER` e travando a campanha;
       4. *Bloqueio de Senhas Vazadas em Outros Sites (Have I Been Pwned — Protocolo `k-Anonymity`):* na criação, troca e redefinição de senha, o backend calcula o `SHA-1` internamente e envia à API gratuita HIBP **apenas os 5 primeiros caracteres** do hash (privacidade absoluta — jamais envia a senha real!), comparando os sufixos localmente e **bloqueando na hora** qualquer senha já exposta em vazamentos mundiais (com fallback seguro para lista interna de senhas fracas em caso de indisponibilidade momentânea da API externa).
  4. **`usuario_vinculos_acesso` *(61ª Tabela — Papéis/Áreas do Login, Troca de Contexto e Gestão Individual de Representantes de Parceiros/Empresas)*:**
     * **Colunas Fechadas:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `usuario_id BIGINT NOT NULL REFERENCES usuarios(id)`, `tipo_vinculo tipo_vinculo_acesso_enum NOT NULL` (`EQUIPE_INTERNA`, `ASSOCIADO_PF`, `DEPENDENTE_PF`, `EMPRESA_PJ`, `FUNCIONARIO_PJ`, `DEPENDENTE_PJ`, `PARCEIRO_PF`, `PARCEIRO_PJ`), **`papel_externo papel_externo_enum`** (`ADMIN_CONTA`, `OPERADOR_CONTA` — usado em `PARCEIRO_PF`, `PARCEIRO_PJ` e `EMPRESA_PJ` para permitir que o dono/administrador da clínica ou empresa cadastre e revogue acessos individuais de suas recepcionistas/colaboradores sem jamais compartilhar senha, separando 100% a auditoria por CPF/pessoa física; `NULL` para demais vínculos), `cliente_pf_numero INTEGER REFERENCES clientes_pf(numero)`, `dependente_pf_id INTEGER REFERENCES dependentes_pf(id)`, `cliente_pj_numero INTEGER REFERENCES clientes_pj(numero)`, `contato_pj_id BIGINT REFERENCES clientes_pj_contatos(id)` *(opcional complementar para vínculo `EMPRESA_PJ`)*, `funcionario_pj_id INTEGER REFERENCES funcionarios_pj(id)`, `dependente_func_pj_id INTEGER REFERENCES dependentes_func_pj(id)`, `parceiro_id BIGINT REFERENCES parceiros(id)`, **`ativo BOOLEAN NOT NULL DEFAULT TRUE`**, **`revogado_em TIMESTAMPTZ`**, **`revogado_por_usuario_id BIGINT REFERENCES usuarios(id)`**, **`created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`**, **`updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`**, **`created_by BIGINT REFERENCES usuarios(id)`**, **`updated_by BIGINT REFERENCES usuarios(id)`**.
     * **Travas e Rastreabilidade Total de Vínculo/Revogação:** `CHECK` garantindo exatamente o ponteiro correspondente a cada `tipo_vinculo` (e nenhum ponteiro preenchido para `EQUIPE_INTERNA`); `CHECK (ativo = TRUE OR revogado_em IS NOT NULL)` — registrando com precisão forense **quando e por quem** cada login recebeu determinado papel (`created_at` / `created_by`), qualquer ajuste (`updated_at` / `updated_by`) e **quando e por quem** perdeu o vínculo (`ativo = FALSE`, `revogado_em`, `revogado_por_usuario_id`), espelhado nos eventos `VINCULO_ACESSO_CRIADO` e `VINCULO_ACESSO_REVOGADO` de `auditoria_eventos`.
     * **Experiência de Troca de Área/Conta (estilo "Mercado Livre") e Isolamento Estrito:** Se o usuário possuir apenas **1 vínculo ativo**, entra diretamente na sua área após login + 2FA; se possuir **2 ou mais vínculos ativos** (ex.: Colaborador da Associação + Associado PF + Representante de um Parceiro), o sistema exibe logo após o login a tela **"Em qual área você deseja entrar?"** e, já logado, oferece no menu do perfil o botão **"Trocar Área / Conta"** para alternar sem fazer logout. O `vinculo_acesso_id` ativo vai carimbado no token JWT/sessão e é enforçado pelo **backend** e pelo **RLS do PostgreSQL**, isolando completamente cada contexto (na área de Associado ou Parceiro nunca acessa dados da Equipe Interna e vice-versa).
  5. **`usuario_unidades_acesso` *(sem `public_id`)*:** `usuario_id`, `unidade_id`, `created_at`, `created_by` — PK composta `(usuario_id, unidade_id)` *(aplicável quando possui vínculo `EQUIPE_INTERNA`)*.
  6. **`usuario_unidade_permissoes` *(sem `public_id`)*:** `id BIGSERIAL PK`, `usuario_id`, `unidade_id` *(NULL p/ permissões globais ou replicação ligada; ID da filial quando replicação desligada)*, `permissao_id`, `permitido BOOLEAN NOT NULL DEFAULT TRUE`, `updated_at`, `updated_by` — `UNIQUE NULLS NOT DISTINCT (usuario_id, unidade_id, permissao_id)`.
  7. **`usuarios_tokens_seguranca` *(sem `public_id`)*:** `id BIGSERIAL PK`, `usuario_id`, `tipo_token tipo_token_seguranca_enum NOT NULL` (`RECUPERACAO_SENHA`, `CODIGO_2FA_EMAIL`, `VERIFICACAO_EMAIL`), `token_hash VARCHAR(255) NOT NULL` *(hash irreversível de **código de 8 dígitos** enviado por e-mail, nunca salvo em texto puro)*, `expira_em TIMESTAMPTZ NOT NULL`, `tentativas SMALLINT NOT NULL DEFAULT 0`, `utilizado_em TIMESTAMPTZ`, `ip_origem INET`, `created_at`.
  8. **`core.colaboradores_dados_rh` *(64ª tabela — 1:1 com `usuarios`, sem `public_id`, isolada do login e de portais externos)*:** Guarda todos os campos complementares da tabela `FUNCIONÁRIOS` das planilhas (sem RG, conforme regra CPF-único): `usuario_id BIGINT PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE`, `nome_exibicao_curto VARCHAR(60)` *(nome curto / crachá)*, `pis VARCHAR(11)` *(validado Módulo 11, somente dígitos)*, `ctps_numero VARCHAR(20)`, `ctps_serie VARCHAR(15)`, `data_admissao DATE`, `data_inicio_vigencia DATE`, `data_desligamento DATE`, `observacoes TEXT`, `created_at`, `updated_at`, `created_by`, `updated_by`.
  9. **`seguranca.notificacoes_email_log` *(65ª tabela — Log de Envios Imediatos e Confirmação de Entrega/Bounce, sem `public_id`)*:** **Importante:** no sistema web oficial **NÃO existe fila noturna estilo Excel/Outlook** — os e-mails transacionais são disparados **imediatamente** via provedor transacional com webhook de entrega/bounce (ex.: Resend, Postmark, AWS SES), registrando nesta tabela o status exato de envio e retorno: `id BIGSERIAL PK`, `unidade_id INTEGER REFERENCES unidades(id)`, `num_adesao INTEGER REFERENCES adesoes(numero)`, `parceiro_id BIGINT REFERENCES parceiros(id)`, `documento_emitido_id BIGINT REFERENCES documentos_emitidos(id)`, `tipo_evento VARCHAR(60) NOT NULL` *(ex.: `ADESAO`, `REATIVACAO`, `ATUALIZACAO`, `ALTERACAO_DEPENDENTE`, `CANCELAMENTO`, `OBITO`, `EXCLUSAO_DEPENDENTE`, `AUTORIZACAO`, `FATURA_PJ`, `RPA`)*, `destinatario_email VARCHAR(150) NOT NULL`, `assunto VARCHAR(200) NOT NULL`, `anexou_kit_funeral BOOLEAN NOT NULL DEFAULT FALSE` *(anexa os 3 PDFs do Funeral exclusivamente se o associado cumprir a idade configurada no benefício)*, `status_entrega status_entrega_email_enum NOT NULL DEFAULT 'ENVIADO'` (`ENVIADO`, `ENTREGUE`, `ERRO_BOUNCE_PERMANENTE`, `ERRO_BOUNCE_TEMPORARIO`, `FALHA_ENVIO`), `provider_message_id VARCHAR(150)`, `detalhe_retorno TEXT`, `entregue_em TIMESTAMPTZ`, `created_at`, `created_by`. Quando o webhook reporta `ERRO_BOUNCE_PERMANENTE` (e-mail inexistente), o backend marca automaticamente `email_invalido_bounce = TRUE` na ficha do cliente/contato e destaca aviso na UI para correção e reenvio em 1 clique!
  10. **`seguranca.usuarios_sessoes_dispositivos` *(67ª tabela — Sessões Ativas, Dispositivos Confiáveis, Logout por Inatividade e Encerramento Global)*:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE`, `vinculo_acesso_ativo_id BIGINT REFERENCES usuario_vinculos_acesso(id)`, `refresh_token_hash VARCHAR(255) NOT NULL UNIQUE` *(hash irreversível do refresh token HttpOnly)*, `dispositivo_token_hash VARCHAR(255)` *(hash do cookie seguro de identificação do dispositivo confiável)*, **`confiavel BOOLEAN NOT NULL DEFAULT FALSE`**, **`confiavel_ate TIMESTAMPTZ`** *(limitado por `configuracoes_sistema.dias_validade_dispositivo_confiavel`, padrão `30` dias — nunca eterno!)*, `device_fingerprint_resumo VARCHAR(150)` *(ex.: `"Chrome 131 - Windows 11"` para a tela "Meus Dispositivos Logados")*, `user_agent TEXT`, `ip_criacao INET`, `ip_ultimo_uso INET`, `localizacao_aproximada VARCHAR(100)`, `criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `ultimo_uso_em TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `expira_em TIMESTAMPTZ NOT NULL` *(teto absoluto de sessão, ex.: 12h interna / 24h externa — além do logout automático por inatividade de `20`/`30` min!)*, `revogado_em TIMESTAMPTZ`, `motivo_revogacao VARCHAR(60)` (`LOGOUT_MANUAL`, `INATIVIDADE`, `LOGOUT_OUTRO_DISPOSITIVO`, `LOGOUT_GLOBAL_USUARIO`, `TROCA_SENHA`, `RESET_2FA`, `REVOGACAO_ADMIN`, `EXPIRADO`). **Regras Obrigatórias:** (a) qualquer novo dispositivo exige **2FA obrigatório** + alerta imediato por e-mail; (b) **trocar senha exige 2FA obrigatório** e **derruba 100% das sessões e 100% dos dispositivos confiáveis** (incrementando `usuarios.token_version`); (c) **logout automático por inatividade** (nunca deixar sessão aberta eternamente, com aviso regressivo 2 min antes e fechamento automático de turno de caixa aberto); (d) tela **"Meus Dispositivos Conectados"** permitindo visualizar todos os aparelhos ativos, encerrar um a um, remover confiança ou **"Sair de TODOS os dispositivos"**.
  11. **`core.documentos_legais_versoes` *(68ª tabela — Versionamento Oficial de Políticas LGPD, Cookies e Termos de Uso — detalhada no item `1.33`)*:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `tipo tipo_documento_legal_enum NOT NULL` (`POLITICA_PRIVACIDADE`, `POLITICA_COOKIES`, `TERMO_USO_PORTAL`, `TERMO_LGPD_ASSOCIADO`, `TERMO_LGPD_PARCEIRO`), `versao VARCHAR(20) NOT NULL`, `titulo VARCHAR(150) NOT NULL`, `conteudo_markdown TEXT NOT NULL`, `sha256_conteudo CHAR(64) NOT NULL`, `vigente_desde TIMESTAMPTZ NOT NULL`, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `created_by` — `UNIQUE (tipo, versao)`.
  12. **`seguranca.lgpd_aceites_registros` *(69ª tabela — Prova Forense de Aceite de Termos/Políticas/Cookies — sem `public_id`, detalhada no item `1.33`)*:** `id BIGSERIAL PK`, `documento_legal_versao_id BIGINT REFERENCES documentos_legais_versoes(id)`, `usuario_id BIGINT REFERENCES usuarios(id)`, `cliente_pf_numero INTEGER REFERENCES clientes_pf(numero)`, `parceiro_id BIGINT REFERENCES parceiros(id)`, `visitante_anonimo_id UUID` *(para preferências de cookies no Guia Público sem login)*, `preferencias_cookies_json JSONB`, `aceito BOOLEAN NOT NULL`, `ip_origem INET`, `user_agent TEXT`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
* **Direitos básicos de todo usuário interno (não viram chavinha na matriz):** login com 2FA obrigatório em novos dispositivos, alterar/recuperar própria senha (com 2FA obrigatório + deslogando todos os dispositivos), consultar **quantidade restante** e **regenerar** códigos de emergência 2FA (exibidos **uma única vez** estilo GitHub — jamais acessíveis novamente após gerados!), gerenciar sua tela **"Meus Dispositivos Conectados"** (visualizar e deslogar sessões), consultar "Colinha de Códigos" (`1..7`), alternar unidade ativa e consultar listas de unidades/planos/taxas para atendimento.
* **Catálogo das 64 Chavinhas (`permissoes_catalogo` — 9 Áreas, todas `SIM`/`NÃO` e 100% mutáveis pelo Master, com hierarquia `permissao_pai_id`):**
    1. *Usuários, Segurança e Configurações Globais (8):* `usuarios.gerenciar_comuns`, `usuarios.gerenciar_admins_seguranca` (inclui criar/editar/ativar `perfis_modelo`), `unidades.gerenciar`, **`unidades.gerenciar_calendario`** *(feriados municipais, nacionais e recessos em `unidades_dias_nao_uteis` — padrão ligada exclusivamente no `ADMINISTRADOR_MASTER`)*, `contas_bancarias.gerenciar`, `planos_beneficios.gerenciar`, `configuracoes_taxas.gerenciar`, `tipos_documento.gerenciar`;
    2. *Clientes PF e Dependentes (11):* `clientes_pf.visualizar`, `clientes_pf.cadastrar_editar`, `clientes_pf.alterar_cpf_nome`* *(inclui correções de erro de digitação pós-cadastro em campos fixos: `CPF`, `Nome`, `Data de Nascimento` e `Nome da Mãe`, mediante justificativa obrigatória e trilha de auditoria)*, **`dependentes.cadastrar_sem_cpf`*** *(autoriza exceção para cadastrar dependente PF ou PJ com `cpf = NULL`; por padrão CPF é obrigatório em novos dependentes — nunca dispensa CPF para benefícios que exigem dados completos, ex.: Seguro Funeral)*, `clientes_pf.transferir_unidade`, `clientes_pf.inativar_dependente`, `clientes_pf.reverter_exclusao_dependente`, `clientes_pf.cancelar_sem_debitos`, `clientes_pf.cancelar_com_debitos`*, `clientes_pf.reativar`, `clientes_pf.reverter_cancelamento`;
    3. *Clientes PJ, Funcionários e Dependentes (9):* `clientes_pj.visualizar`, `clientes_pj.cadastrar_editar`, `clientes_pj.alterar_doc_nome`*, `clientes_pj.negociar_taxas`*, `clientes_pj.transferir_unidade`, `clientes_pj.cancelar_sem_debitos`, `clientes_pj.cancelar_com_debitos`*, `clientes_pj.reativar`, `clientes_pj.reverter_exclusao_cancelamento`;
    4. *Documentos e Protocolos (4):* `documentos.visualizar_anexar`, `documentos.inativar_anexo`, `solicitacoes.abrir_visualizar`, `solicitacoes.aprovar_rejeitar`;
    5. *Carnês PF, Faturamento PJ e 2ª Via (7):* `carnes.visualizar_baixar_pdfs` *(inclui controle/entrega de carnês e registro de contatos)*, `carnes.gerar_lote_pf`, `carnes.gerenciar_fila_manual`, `carnes.anular_carne`, `faturamento_pj.gerar`, **`faturamento_pj.aplicar_desconto`* *(desconto negocial na fatura PJ, inclusive após alerta de curta permanência `< 30 dias`)*, `segunda_via.solicitar_emitir`;
    6. *Cobrança Bancária CNAB / API (3):* `cobranca.consultar`, `cobranca.gerar_remessas`, `cobranca.importar_retorno`;
    7. *Liquidações, Estornos, Cortesias, Antecipados e Renegociações (9):* `financeiro.consultar_parcelas`, **`financeiro.liquidacao_manual_antecipado`**, **`financeiro.liquidar_cota_unica_atrasada`*** *(exige Gerente/Admin ou Modal de Superior para liquidar manualmente `COTA_UNICA_ANUAL` após o vencimento)*, **`financeiro.estornar_liquidacao`**, `financeiro.cortesia_isencao`*, `financeiro.abatimento_manual`*, `renegociacao.criar_sem_desconto`, `renegociacao.autorizar_desconto_perdao`*, `renegociacao.cancelar_acordo`;
    8. *Rede Credenciada / Parceiros — Módulo 1 (8):* `parceiros.visualizar_guia`, `parceiros.cadastrar_editar`, `parceiros.ativar_assinatura` (confirmar assinatura de contrato/LGPD saindo de `PRE_CADASTRO` para `ATIVO`), `parceiros.gerenciar_precadastros`, `parceiros.editar_precos`, `parceiros.gerenciar_destaques`, `parceiros.inativar_documento`, `parceiros.destravar_crm`;
    9. *Relatórios, Auditoria e Painel de Aprovações (5):* `relatorios.operacionais`, `relatorios.financeiros`, `relatorios.exportar`, `auditoria.consultar`, `aprovacoes.painel_remoto`.
  * *Desvio no Backend para Modal de Superior (`*`):* Na matriz toda chavinha é apenas `SIM`/`NÃO`. Quando uma rotina marcada com `*` (`alterar_cpf_nome`, **`dependentes.cadastrar_sem_cpf`**, `alterar_doc_nome`, `cancelar_com_debitos`, `negociar_taxas`, **`faturamento_pj.aplicar_desconto`**, **`financeiro.liquidar_cota_unica_atrasada`**, `cortesia_isencao`, `abatimento_manual`, `autorizar_desconto_perdao`) for acionada por usuário com `NÃO`, o backend aciona o **Modal de Autorização de Superior** (presencial com senha do gerente ou aprovação/código remoto de 8 dígitos); nas demais chavinhas sem `*`, bloqueia definitivamente com aviso de falta de permissão.

---

### 1.11 Simplificação da Tabela `adesoes`
* **Decisões sobre Colunas:**
  * Manter **`adesoes`** como supertabela de contratos (`PF` e `PJ`) garantindo a unicidade global de `numero` entre `clientes_pf`, `clientes_pj`, `carnes`, `parcelas` e `fila_segunda_via`.
  * **Remover `remessa_adesao`** (e o índice `idx_adesoes_remessa`), pois o sistema novo não gera lotes de números/fichas pré-impressas em branco (`REMADESAO`).
  * **Remover `DEFAULT 'PF_PRE_IMPRESSO'`** de `tipo_contrato` (novos contratos serão apenas `'PF'` ou `'PJ'`).
  * **`empresa_id` $\to$ `unidade_id`:** Indica a unidade de origem do contrato (não aponta para cliente; são `clientes_pf.numero` e `clientes_pj.numero` que apontam para `adesoes.numero`).
  * Manter `data_emissao` (data comercial/contratual) + `created_at` / `created_by` (auditoria técnica exata).
* **ETL:** Listagens antigas de números de adesão pré-impressos não utilizados (sem cliente vinculado em `CLIENTES` ou `PESSOAJURIDICA`), bem como seus registros vazios correspondentes em `CARNE` e `PARCELAS` (`ANOMES = '0000'`), não serão migradas (ver detalhamento completo no item **6** da Seção 2).

---

### 1.12 Refatoração da Tabela `clientes_pf` e Nova Tabela `historico_contratos`
* **Unidade, Plano e Remoção do Banco no Cadastro:**
  * `convenio_id` $\to$ **`unidade_cadastro_id`** (`REFERENCES unidades(id)` — mesmo nome padronizado em `clientes_pj`).
  * **Remover `banco_cobranca`:** O cliente PF não fica mais vinculado a um banco fixo em seu cadastro — a conta bancária é escolhida na geração da remessa/carnê (com a conta padrão pré-selecionada) e carimbada apenas na parcela (`parcelas.conta_bancaria_id`).
  * Adicionar **`plano_id`** (`REFERENCES planos(id)`), mantendo **`valor_plano`** como valor mensal consolidado vigente do associado (`plano + adicionais + dependentes`, ou valor histórico migrado), além da tabela N:M `cliente_pf_beneficios_adicionais`.
  * **Preferência de Modalidade de Cobrança PF (Preparada para Versão Futura):** Adicionar **`modalidade_cobranca modalidade_cobranca_pf_enum NOT NULL DEFAULT 'CARNE_12_MAIS_UNICA'`** (`CARNE_12_MAIS_UNICA` = padrão atual com 12 mensais + `'UNICA'` de emissão obrigatória e pagamento opcional; `MENSAL_12X` = futuro modo somente 12 mensais sem `'UNICA'`; `ANUAL_UNICA` = futuro modo somente 1 boleto anual com desconto, sem gerar as 12 mensais). Quando a chavinha `configuracoes_sistema.permitir_escolha_modalidade_pf` for ativada no futuro, o cliente poderá alternar essa preferência ao longo dos anos na Área do Cliente (passando a valer sempre na **próxima renovação/geração**, sem alterar o carnê vigente — ver `08_rotinas_operacionais_nao_documentadas.md`, Seção 25).
  * **Fluxo Pré-Cadastro $\to$ Confirmado (Trava Universal), Termo LGPD, E-mail Bounce e Atualização Contratual:** Alterar para **`cadastro_confirmado BOOLEAN NOT NULL DEFAULT FALSE`** *(registros históricos migrados do legado recebem `TRUE` no ETL)*. **Trava Universal (Balcão Presencial, WhatsApp e futuro cadastro pelo Site):** todo novo cadastro nasce com `cadastro_confirmado = FALSE` e parcela `TAXA_ADESAO` (`'0000'`) em `ABERTA`; **nenhum carnê (`CARNE_PF`), entrada em `fila_geracao_carnes` ou carteirinha (inclusive Carteirinha Provisória Digital) pode ser gerado enquanto `cadastro_confirmado = FALSE`**. A liberação (`cadastro_confirmado = TRUE`) exige obrigatoriamente a **liquidação efetiva da Taxa de Inscrição (`parcela ADESAO` com `situacao_parcela = 'PAGA'`)** com lançamento no caixa (no presencial, além de cadastrar, o operador é obrigado a liquidar a `ADESAO` no caixa para liberar; no WhatsApp/Site, aguarda quitação confirmada + assinatura quando aplicável). Durante o pré-cadastro (`FALSE`), o operador pode corrigir livremente qualquer campo; após confirmado (`TRUE`), alterar `cpf` ou `nome` exige justificativa obrigatória + aprovação de superior. Mantém ainda **`email_invalido_bounce BOOLEAN NOT NULL DEFAULT FALSE`**, **`email_bounce_em TIMESTAMPTZ`**, **`email_bounce_motivo TEXT`** *(sinalizados automaticamente pelo webhook de `notificacoes_email_log` quando um e-mail retorna como inexistente, e zerados automaticamente ao atualizar o `email`)*, **`lgpd_aceito_em TIMESTAMPTZ`** *(data formal de assinatura do termo LGPD/contrato vigente autorizando compartilhamento de dados com parceiros como o Seguro Funeral e sistemas de terceiros conveniados — totalmente distinto da data técnica `updated_at` de edição de endereço/telefone; verificado automaticamente quando `exige_termo_lgpd = TRUE`!)* e **`data_atualizacao_contratual DATE`** *(opcional — marca a última atualização formal de contrato para eventuais futuras revisões contratuais)*.
  * **Travas da Atualização Cadastral, Troca de Nome e Correção de Erro de Digitação:**
    * Na **Atualização Cadastral comum**, o operador altera livremente **dados mutáveis comuns** (endereço, telefones, e-mail) e também **`estado_civil` e `sexo`** *(estes vinculados à regra de troca de nome abaixo)*; **campos fixos** (`cpf`, `data_nascimento`, `nome_mae`) e a lista de **dependentes** ficam travados (dependentes vão sempre pela rotina própria de Alteração de Dependentes);
    * **Troca de Nome legítima:** liberada **exclusivamente** quando acompanhada de alteração de **Estado Civil** OU alteração de **Sexo/Gênero**, **exigindo obrigatoriamente o anexo/digitalização do documento de identificação atualizado** em `documentos_adesao`;
    * **Correção de erro de digitação pós-cadastro:** erros em campos fixos (`nome`, `cpf`, `data_nascimento`, `nome_mae`) não percebidos na conferência inicial só podem ser corrigidos por **`GERENTE`/`ADMINISTRADOR`** (ou via Modal de Superior `clientes_pf.alterar_cpf_nome`*), com **justificativa obrigatória** e trilha completa em `auditoria_eventos`.
  * **Taxas no PF:** **Não** adicionar colunas individuais de isenção/desconto de taxas em `clientes_pf` (PF segue sempre os valores oficiais configurados no plano/administração; campanhas temporárias de isenção são feitas configurando a taxa para `0,00` na área administrativa; a isenção técnica da Manutenção Anual no 1º carnê pós-adesão/reativação é controlada exclusivamente em `fila_geracao_carnes.isento_taxa_manutencao` — sem coluna redundante em `clientes_pf`).
* **Estado Civil e Sexo / Gênero:**
  * Padronizar **`estado_civil`** em `ENUM` próprio (`estado_civil_enum`): **`SOLTEIRO`**, **`CASADO`**, **`UNIAO_ESTAVEL`**, **`VIUVO`**, **`DESQUITADO`**, **`DIVORCIADO`**, **`OUTRO`** (aceitando `NULL` no legado).
  * Substituir `sexo CHAR(1) IN ('M','F')` por enum abrangente (`M` = Masculino, `F` = Feminino, `NB` = Não-binário, `O` = Outro, `NI` = Não informado, aceitando `NULL` no legado). **Regra em documentos de 1 caractere (ex.: Carteirinha Provisória Digital):** `NB`, `O` e `NI` são exibidos como **`X`**.
* **Remoção do Campo `rg`:** Remover `rg` de `clientes_pf` (e de `funcionarios_pj`), pois o documento regente atual é o CPF. *(Impacto verificado: no exportador gráfico `REMESSA` / `SEG_VIA` de 350 bytes, posições `86..99` passam a ser preenchidas com 14 espaços em branco).*
* **Telefones:** Substituir `telefone_comercial`, `telefone_residencial_fax`, `telefone_celular` por **`telefone1`**, **`telefone2`**, **`telefone3`**, cada um acompanhado de sua respectiva flag booleana **`telefone1_whatsapp`**, **`telefone2_whatsapp`**, **`telefone3_whatsapp`** (`DEFAULT FALSE`).
* **Dia de Vencimento:** Regra de negócio para novos cadastros restrita a **`5, 10, 15, 20, 25`** *(confirmado: validar e ajustar na varredura prévia antes da migração quaisquer dias diferentes no legado para impor `CHECK (dia_vencimento IN (5, 10, 15, 20, 25))` no banco novo)*.
* **Ciclo de Vida, Linha do Tempo (`historico_contratos`) e Auditoria:**
  * Em **`clientes_pf`**: manter `data_inscricao`, `data_cancelamento`, `motivo_cancelamento` e adicionar **`data_reativacao`** (representando o último evento atual na ficha); **`created_by`**, **`updated_at`** e **`updated_by`** pertencem a **`clientes_pf`** (guardam criação e última alteração; o histórico completo de todas as edições de campos fica em `auditoria_eventos`).
  * Criar tabela dedicada **`historico_contratos`** (Bloco 5 — Especificação Fechada, sem `public_id`, **somente inserção / imutável — `append-only`, portanto NÃO possui `updated_at` nem `updated_by`!**): `id BIGSERIAL PK`, `num_adesao INTEGER NOT NULL REFERENCES adesoes(numero)`, `unidade_id INTEGER REFERENCES unidades(id)`, `tipo_evento tipo_evento_contrato_enum NOT NULL` (`ADESAO`, `CANCELAMENTO`, `REATIVACAO`, `REVERSAO_CANCELAMENTO`, `INATIVACAO`, **`PERDA_BENEFICIO_POR_IDADE`** *[registra visivelmente na linha do tempo do associado quando um benefício é perdido definitivamente ao exceder a idade limite]*), `data_evento DATE NOT NULL DEFAULT CURRENT_DATE`, **`eh_obito BOOLEAN NOT NULL DEFAULT FALSE`**, **`solicitante_nome VARCHAR(120)`**, **`solicitante_cpf VARCHAR(11)`** *(separam claramente quem solicitou o cancelamento do titular falecido nos casos de óbito)*, `motivo TEXT`, `autorizacao_excecao_id BIGINT REFERENCES autorizacoes_financeiras_excecao(id)`, `documento_emitido_id BIGINT REFERENCES documentos_emitidos(id)`, `created_at`, `created_by` — linha do tempo limpa para PF e PJ exibida diretamente na ficha 360º do cliente sem misturar com `auditoria_eventos`.

---

### 1.13 Papel de `auditoria_eventos` vs. Histórico de Benefícios e 2ª Via
* **`auditoria_eventos` (Escopo Global Técnico):** Mantida exclusivamente como trilha forense/técnica do sistema inteiro (logins, logouts, criações, edições com `dados_anteriores`/`dados_novos`, baixas, estornos, cancelamentos, reativações, remessas e mudanças de plano/dependentes).
  * **Filtros Obrigatórios de Consulta:** Os logs devem poder ser filtrados por **data**, **intervalo de data**, **login (usuário)**, **tipo de evento** e **entidade**.
* **Histórico de 2ª Via e Uso de Benefícios (Escopo de Negócio/Futuro):**
  * Solicitações de 2ª via de carnê e carteirinha podem ser rastreadas via `fila_segunda_via` (preservando histórico de solicitações, não apenas fila volátil);
  * Além do módulo de **Parceiros / Empresas Credenciadas** (já modelado no item **`1.25`**), o módulo futuro de **Autorizações** (`autorizacoes_atendimento` — item **`1.32.2`**) registrará a utilização de benefícios (com parceiro, associado/dependente, valor tabela vs. valor com desconto e economia gerada) para viabilizar o relatório de **economia anual do associado**, sem misturar esses dados de negócio com o log técnico de `auditoria_eventos`.

---

### 1.14 Busca Inteligente por Fragmentos de Nome (`pg_trgm` + `unaccent`) e Padronização Global de Texto
* **Regra Global — Somente Letras MAIÚSCULAS, Sem Acentos e Sem Caracteres Especiais/Pontuação:** Todo o texto de negócio do sistema (nomes, endereços, bairros, cidades, observações, motivos, descrições, etc.) deve existir **exclusivamente em letras MAIÚSCULAS, SEM ACENTOS e SEM CARACTERES ESPECIAIS/PONTUAÇÕES** (permitindo apenas `A-Z`, `0-9` e espaços simples), tanto na exibição/digitação em tela quanto no banco de dados PostgreSQL — eliminando automaticamente qualquer risco de acentos ou pontuação nos arquivos bancários CNAB 240.
  * **Sanitização em Tempo Real (Frontend):** Os campos de texto devem tratar a digitação (e colagem via Ctrl+V) em tempo real, removendo acentos/diacríticos (ex.: `á` $\to$ `A`, `ç` $\to$ `C`, `ã` $\to$ `A`), removendo caracteres especiais e pontuações (`.`, `,`, `(`, `)`, `/`, `:`, `;`, `'`, `-`, etc.), **removendo espaços extras no início, no fim e duplicados no meio** (`"  JOAO   DA  SILVA  "` $\to$ `"JOAO DA SILVA"`) e convertendo para maiúsculas imediatamente no input, para que na tela só apareçam letras maiúsculas, números e espaços simples.
  * **Blindagem no Backend, Banco e Migração (ETL):** A API também deve reforçar a mesma sanitização (`REGEXP_REPLACE(TRIM(UPPER(unaccent(texto))), '\s+', ' ', 'g')` após remoção de `[^A-Z0-9 ]`) antes de persistir no PostgreSQL, garantindo integridade mesmo fora da UI web. **Obrigatório na migração (Seção 2, item 7):** sanitizar 100% dos registros legados seguindo exatamente essa mesma regra.
  * **Exceções Técnicas Naturais:** Campos que por natureza exigem minúsculas ou caracteres especiais não entram nessa conversão: **senhas** (antes do hash), **e-mails**, **URLs / links externos** (ex.: `google_maps_url`, redes sociais como `@instagram`), chaves de Storage e **máscaras visuais de campos numéricos** (CPF, CNPJ, CEP, telefone, datas e moeda — que armazenam apenas dígitos/tipos nativos no banco).
* **Comportamento Esperado na Busca de Clientes/Dependentes:** Ao digitar múltiplos fragmentos separados por espaço (ex.: `"gus ri car"` ou até meios de palavras como `"tav eir pan"` para localizar `"GUSTAVO RIBEIRO CARPANEZ"`), o input já sanitiza para maiúsculas sem acento e sem símbolos, e o backend quebra o termo pelos espaços aplicando filtro `AND` com `ILIKE '%termo%'`, aproveitando diretamente os índices `GIN (gin_trgm_ops)`.
* **Ajuste Técnico no Schema:** Como todos os textos gravados nas tabelas já estarão normalizados em **MAIÚSCULAS, sem acentos e sem caracteres especiais**, o índice `GIN (gin_trgm_ops)` atua diretamente sobre as colunas de nome sem necessidade de colunas extras (mantendo a extensão `unaccent` disponível para o ETL e sanitização de consultas).

---

### 1.15 Refatoração da Tabela `dependentes_pf` e Benefícios por Dependente
* **Novas Colunas em `dependentes_pf`:**
  * **`ativo BOOLEAN NOT NULL DEFAULT TRUE`**, **`data_exclusao DATE`**, **`deleted_at TIMESTAMPTZ`**, **`deleted_by BIGINT REFERENCES usuarios(id)`** e **`motivo_exclusao TEXT`** (exclusão lógica / *soft delete*, substituindo o antigo `DELETE` físico; `data_exclusao` guarda a data comercial/faturamento, enquanto `deleted_at`/`deleted_by` preservam exatamente quando e por quem foi excluído mesmo que uma observação seja editada depois; preserva histórico e libera o CPF imediatamente ao excluir; `created_at` registra a data de inclusão — no ETL do legado, preencher `created_at` com a `data_inscricao` do titular ou data da migração e `data_exclusao = NULL`);
  * `created_by` e `updated_by`;
  * `estado_civil` (mesmo `estado_civil_enum` de `clientes_pf`: **Solteiro, Casado, União Estável, Viúvo, Desquitado, Divorciado, Outro**);
  * `sexo` (mesmo enum abrangente de `clientes_pf`);
  * `telefone` (**não obrigatório**) + **`telefone_whatsapp BOOLEAN NOT NULL DEFAULT FALSE`** e `email` (opcional);
  * `valor_adicional` (`NUMERIC(12,2) DEFAULT 0.00`, representando o valor somado ao carnê por aquele dependente, incluindo taxa padrão + eventuais benefícios extras contratados individualmente para ele).
* **Benefícios Modulares por Dependente (`dependente_pf_beneficios_adicionais`):**
  * Permitir vincular benefícios extras (ex.: **Plano Funerário** para dependentes não cobertos automaticamente como filhos maiores, pais, sogro/sogra, netos) **individualmente para cada dependente** (0, 1 ou N benefícios independentes por dependente), compondo o cálculo da mensalidade (`clientes_pf.valor_plano`).
* **Regra de Obrigatoriedade de CPF e Condicional:**
  * **Titular PF (e Funcionário PJ):** `cpf` é **sempre obrigatório** em novos cadastros.
  * **Dependente (PF e PJ) no sistema novo:** **`cpf` é obrigatório por padrão**, permitindo cadastrar com `cpf = NULL` **exclusivamente mediante autorização de Gerente/Administrador** (`dependentes.cadastrar_sem_cpf`* / Modal de Superior `CADASTRO_DEPENDENTE_SEM_CPF`).
  * **Benefício que exige dados completos:** quando o dependente possuir benefício que exija dados completos (ex.: **Seguro Funeral**), **tornar obrigatórios sem exceção** `cpf`, `estado_civil`, `sexo` e `data_nascimento` na regra de negócio/UI.
  * **Migração do legado (`ABAC.FDB` — a revisitar e decidir na virada, ver Seção 2, item 2):** `cpf`, `estado_civil`, `sexo` e `data_nascimento` precisam aceitar `NULL` no schema para dependentes históricos incompletos; antes da carga será feita varredura para padronizar (`estado_civil = 'OUTRO'`, `sexo = 'O'`, conferência de `data_nascimento`) e definir o tratamento de CPFs ausentes em titulares inativos/cancelados *(alerta técnico: o placeholder `111.111.111-11` é rejeitado pelo filtro de dígitos repetidos e colidiria em `UNIQUE (cpf)` se usado em mais de 1 titular — recomenda-se `cpf = NULL` + `cpf_legado_bruto` ou arquivo morto `legado_arquivo`)*.
* **Novos Índices (Clientes e Dependentes):**
  * Criar índice de **`cpf`** em `dependentes_pf` (`WHERE cpf IS NOT NULL`) — em `clientes_pf`, a própria constraint `UNIQUE (cpf)` já gera índice automático;
  * Criar índices de **telefone** em `clientes_pf` (`telefone1`, `telefone2`, `telefone3`) e `dependentes_pf` (`telefone`), acelerando busca rápida por telefone (especialmente pensando na futura integração com Agenda Médica).

---

### 1.16 Novas Tabelas `documentos_adesao`, `documentos_emitidos` e Cadastro Unificado `tipos_documento` (Bloco 6 — Fechado)
* **Separação Clara (Anexos Digitalizados vs. Documentos Gerados pelo Sistema):**
  1. **`documentos_adesao` (Anexos Digitalizados/Recebidos):** Metadados e ponteiros no Storage externo isolado (nunca `BYTEA`) de arquivos trazidos/escaneados (CPF/CNH, comprovante, ou a versão assinada de um documento emitido, suportando digitalização multi-página em 1 único PDF compactado). Colunas: `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `num_adesao INTEGER NOT NULL REFERENCES adesoes(numero)`, **`dependente_pf_id INTEGER REFERENCES dependentes_pf(id)`**, **`dependente_func_pj_id INTEGER REFERENCES dependentes_func_pj(id)`** *(opcionais — distinguem claramente se o anexo pertence ao titular ou a um dependente específico)*, **`tipo_documento_id BIGINT NOT NULL REFERENCES tipos_documento(id)`**, `nome_arquivo VARCHAR(255) NOT NULL`, `mime_type VARCHAR(100) NOT NULL`, `tamanho_bytes BIGINT NOT NULL CHECK (> 0)`, **`storage_bucket storage_bucket_enum NOT NULL DEFAULT 'PRIVATE_DOCS'`** (`PUBLIC_MEDIA`, `PRIVATE_DOCS`, `PRIVATE_BACKUPS`, `PRIVATE_SAUDE`), `storage_key VARCHAR(500) NOT NULL UNIQUE`, `sha256_hash CHAR(64) NOT NULL`, `observacao TEXT`, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, **`deleted_at TIMESTAMPTZ`**, **`deleted_by BIGINT REFERENCES usuarios(id)`**, **`motivo_exclusao TEXT`** *(exclusão lógica para substituição de documentos — ex.: novo documento de identificação após casamento/alteração de nome — preservando histórico e `sha256_hash` anterior! Trava: `CHECK (ativo = TRUE OR deleted_at IS NOT NULL)`)*, `created_at`, `created_by`.
  2. **`documentos_emitidos` (Documentos Oficiais Gerados pelo Sistema — Especificação Fechada):** Registra com **numeração oficial única** todo documento oficial permanente gerado pelo sistema (Ficha de Adesão, Contrato de Adesão, Formulário de Inclusão/Exclusão de Dependente, Termo de Cancelamento/Óbito, Termo de Reativação, Contrato de Renegociação, Contrato de Credenciamento / Termo LGPD de Parceiro — **nunca** arquivos externos como CNH). Colunas: `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `numero_documento BIGINT NOT NULL UNIQUE DEFAULT nextval('seq_documento_emitido_numero')`, `tipo_documento_id BIGINT NOT NULL REFERENCES tipos_documento(id)`, `unidade_id INTEGER NOT NULL REFERENCES unidades(id)`, `num_adesao INTEGER REFERENCES adesoes(numero)`, `parceiro_id BIGINT REFERENCES parceiros(id)`, **`canal_atendimento canal_atendimento_enum NOT NULL DEFAULT 'PRESENCIAL'`** (`PRESENCIAL`, `ONLINE_WHATSAPP`, `PORTAL_APP`), **`requer_assinatura_para_concluir BOOLEAN NOT NULL DEFAULT TRUE`** *(no atendimento Online/WhatsApp, bloqueia a conclusão definitiva enquanto `documento_adesao_assinado_id IS NULL`)*, `dados_snapshot JSONB NOT NULL`, **`storage_bucket storage_bucket_enum NOT NULL DEFAULT 'PRIVATE_DOCS'`**, `storage_key VARCHAR(500)`, **`sha256_hash CHAR(64)`** *(obrigatório sempre que `storage_key IS NOT NULL` via `CHECK (storage_key IS NULL OR sha256_hash IS NOT NULL)`)*, `status status_documento_emitido_enum NOT NULL DEFAULT 'AGUARDANDO_ASSINATURA'` (`GERADO`, `AGUARDANDO_ASSINATURA`, `ASSINADO_ANEXADO`, `CANCELADO`), `documento_adesao_assinado_id BIGINT REFERENCES documentos_adesao(id)`, `parceiro_documento_assinado_id BIGINT REFERENCES parceiros_documentos(id)`, **`cancelado_em TIMESTAMPTZ`**, **`cancelado_por_usuario_id BIGINT REFERENCES usuarios(id)`**, **`motivo_cancelamento TEXT`**, `observacoes TEXT`, `created_at`, `updated_at`, `created_by`, `updated_by`. **Trava fechada:** `CHECK ((num_adesao IS NOT NULL) <> (parceiro_id IS NOT NULL))` — todo documento emitido pertence **ou** a um cliente (`num_adesao`) **ou** a um parceiro (`parceiro_id`), nunca aos dois e nunca sem dono (formulários em branco para ação externa são apenas PDFs-modelo sem numeração). *(**Nota — Carteirinha Provisória Digital:** é gerada **em tempo real, sob demanda e em memória** direto a partir dos dados atuais do cadastro — **não** grava registro em `documentos_emitidos` nem ocupa espaço no Storage! Sua validade é automática: **`90` dias** [`validade_carteirinha_provisoria_mes_carne_dias`] se o mês/ano de geração for igual ao mês/ano de geração do carnê atual, e **`30` dias** [`validade_carteirinha_provisoria_outros_dias`] em qualquer outro momento.)*
* **Cadastro Único Global `tipos_documento` (Especificação Fechada — Exclusivo do `ADMINISTRADOR_MASTER` por padrão):**
  * Colunas: `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `codigo VARCHAR(100) NOT NULL UNIQUE` *(gerado automaticamente a partir do `nome` substituindo espaços por `_`, maiúsculas sem acento/cedilha)*, `nome VARCHAR(100) NOT NULL UNIQUE`, `descricao TEXT`, `aplica_cliente_pf BOOLEAN NOT NULL DEFAULT FALSE`, `aplica_cliente_pj BOOLEAN NOT NULL DEFAULT FALSE`, `aplica_parceiro BOOLEAN NOT NULL DEFAULT FALSE`, `eh_gerado_pelo_sistema BOOLEAN NOT NULL DEFAULT FALSE`, `permite_guia_publico BOOLEAN NOT NULL DEFAULT FALSE`, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `updated_at`, `created_by`, `updated_by`. *(Sem coluna `ordem` — ordenação alfabética natural por `nome`!)*
  * Trava: `CHECK (aplica_cliente_pf OR aplica_cliente_pj OR aplica_parceiro)`.
* **Arquitetura de Segurança Inegociável de Arquivos — Storage Separado/Particionado, Compressão Automática, Acesso Exclusivo pelo Backend e `SHA-256` Universal:**
  * **1. Armazenamento Separado e Particionado por Domínio de Sensibilidade (`storage_bucket_enum` — avaliar na codificação uso imediato de Object Storage S3-compatível dedicado, ex.: OCI Object Storage, Cloudflare R2 ou MinIO isolado, atrás de interface única `FileStorageService`):**
    * **`PUBLIC_MEDIA`:** Somente logomarcas e banners explicitamente aprovados para o Guia Público (zero dado pessoal ou documento interno);
    * **`PRIVATE_DOCS`:** Anexos digitalizados (`documentos_adesao`), documentos oficiais emitidos (`documentos_emitidos`), contratos/termos/tabelas internas de parceiros (`parceiros_documentos`), comprovantes de solicitações (`solicitacoes_movimentacao`), PDFs de carnês/faturas, CNAB e espelhos de remessa (`lotes_arquivos`) — **100% bloqueado para acesso público**;
    * **`PRIVATE_BACKUPS`:** Cofre isolado para backups completos do banco (`BACKUP_BANCO_PRE_REMESSA`), com política de retenção própria e credencial exclusiva;
    * **`PRIVATE_SAUDE` *(Futuro — Exames, Receitas e Prontuários Médicos)*:** Cofre/bucket (e conta/chave) completamente segregado do SGC administrativo sob normas reforçadas do CFM e LGPD Art. 11 (em par com o 2º banco físico dedicado do item `1.31`).
  * **2. Garantias Severas de que SOMENTE o Backend Conversa com os Clouds/Buckets (Bloqueio Total de Acesso Direto):**
    * **Bloqueio Público Absoluto (`Block Public Access = ON`):** Buckets privados **jamais** possuem URL pública, listagem aberta ou CORS aberto ao navegador; o frontend/app **nunca** recebe credenciais de Storage nem acessa diretamente os buckets privados.
    * **Credenciais Isoladas por Cofre (Menor Privilégio) + Rede Restrita:** Cada domínio/bucket possui credencial própria com permissão estritamente mínima (a credencial de `PRIVATE_DOCS` não acessa `PRIVATE_BACKUPS` nem o futuro `PRIVATE_SAUDE`), guardada apenas no cofre de segredos do servidor; sempre que suportado pela nuvem, restringir o tráfego à rede privada / IP fixo do backend (*Service Gateway / Private Endpoint / IP Allowlist*), com **TLS 1.3** em trânsito e **criptografia em repouso (AES-256 / KMS)**.
    * **APIs Dedicadas e Proxy Autenticado no Backend:** Todo upload e todo download de arquivo privado trafega obrigatoriamente por APIs específicas do backend:
      * *Funil de Upload:* `JWT + 2FA + RBAC/Unidade/Titularidade` $\to$ **Validação de Assinatura Binária (*Magic Bytes*) + Lista Branca de MIME + Limite de Tamanho** (rejeitando arquivos disfarçados, extensões duplas, executáveis ou scripts) $\to$ **Compressão Automática Inteligente + Remoção de Metadados Ocultos (`EXIF`/GPS de fotos)** (otimizando fotos de celular e PDFs escaneados para ~300–800 KB legíveis, economizando disco e fazendo 200 GB durarem décadas!) $\to$ **Cálculo de `SHA-256` sobre os bytes finais gravados** $\to$ **Gravação como blob opaco com `storage_key` aleatório (UUID, nunca nome original nem diretório executável)** no bucket correspondente $\to$ Gravação no PostgreSQL + evento `UPLOAD_DOCUMENTO` em `auditoria_eventos`.
      * *Funil de Download / Visualização:* `JWT + 2FA + Anti-IDOR (`public_id`) + RBAC/Unidade/Titularidade + RLS` $\to$ **Conferência de Integridade (`SHA-256`)** (disparando alerta crítico **`INTEGRIDADE_ARQUIVO_FALHA`** caso qualquer byte divirja!) $\to$ **Registro obrigatório `DOWNLOAD_DOCUMENTO` em `auditoria_eventos`** $\to$ Entrega em *streaming* via proxy pelo backend com cabeçalhos `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` e `Content-Disposition` (garantindo que nem o endereço real do bucket vaze ao cliente; eventual link temporário assinado só para arquivos muito grandes, com validade curtíssima de 60–300 s e precedido pelas mesmas validações e auditoria).
  * **3. `SHA-256` Obrigatório em 100% dos Arquivos (Integridade Ponta a Ponta):**
    * Obrigatório (`CHAR(64)`) em **todas as 7 tabelas** que referenciam arquivos: `documentos_adesao`, `documentos_emitidos`, `parceiros_documentos`, `lotes_arquivos`, `solicitacoes_movimentacao` (`documento_comprovante_sha256`), `unidades` (`logomarca_sha256`) e `parceiros_destaques` (`banner_sha256`), suportando ainda rotina periódica de auditoria de integridade comparando os hashes do PostgreSQL com os objetos no Storage.

---

### 1.17 Substituição dos Arquivos `.TXT` de Gráfica por PDFs Diretos (`lotes_arquivos` e `lotes_geracao_carnes` — Bloco 5)
* **Decisão Operacional:** Os antigos arquivos `.TXT` de gráfica (`REMESSA_CARNE_PF_TXT`, `REMESSA_BOLETO_PJ_TXT`, `SEG_VIA_CARNE_TXT`, `SEG_VIA_CARTAO_TXT`) serão substituídos pela geração direta de **3 PDFs** no sistema (Carnês com imposição 3-por-página em **blocos fixos de 13 páginas**, Etiquetas de Correios e Dados Variáveis de Carteirinhas).
* **Colunas Fechadas de `lotes_arquivos` (Armário Central de Arquivos no Storage — sem `BYTEA`):**
  * `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `unidade_id INTEGER NOT NULL REFERENCES unidades(id)`, `conta_bancaria_id BIGINT REFERENCES contas_bancarias(id)` *(para CNAB `.REM`/`.RET`)*, `tipo_lote tipo_lote_arquivo_enum NOT NULL` (`PDF_CARNES_PF`, `PDF_ETIQUETAS_CORREIOS`, `PDF_CARTEIRINHAS`, `PDF_FATURA_PJ`, `PDF_SEG_VIA_CARNE`, `PDF_SEG_VIA_CARTAO`, `CNAB240_SICOOB_REMESSA_ENTRADA`, `CNAB240_SICOOB_REMESSA_BAIXA`, `CNAB240_SICOOB_REMESSA_ABATIMENTO`, `CNAB240_SICOOB_RETORNO`, `CNAB240_CAIXA_RETORNO`, **`IMPORTACAO_PLANILHA_LIQUIDACAO`**, **`ENVIO_BENEFICIO_FORNECEDOR`** *[planilha/arquivo de envio e reconciliação de benefícios com parceiros como Funeral]*, **`BACKUP_BANCO_PRE_REMESSA`** *[backup lógico compactado `pg_dump -Fc` gerado automaticamente antes das remessas de benefícios ou sob demanda, com download restrito exclusivamente ao `ADMINISTRADOR_MASTER` e limpeza automática configurável na nuvem]*), `numero_remessa INTEGER`, `nome_arquivo VARCHAR(255) NOT NULL`, `hash_sha256 CHAR(64) NOT NULL`, `tamanho_bytes BIGINT NOT NULL`, **`quantidade_registros INTEGER NOT NULL DEFAULT 0`** *(sempre **itens úteis de negócio**: CNAB Remessa = nº de boletos/Segmentos `P`; CNAB Retorno = nº de boletos/pares `T+U` ou `G`; Planilha = nº de pagamentos/vidas válidas; PDFs = nº de carnês / faturas PJ / etiquetas / carteirinhas — total bruto de linhas do arquivo CNAB vai em `resumo_processamento`)*, `valor_total NUMERIC(15,2)` *(permite `NULL` p/ etiquetas, carteirinhas, envios a fornecedor e backups)*, **`storage_bucket storage_bucket_enum NOT NULL DEFAULT 'PRIVATE_DOCS'`** *(`PRIVATE_DOCS` para carnês/CNAB/planilhas/espelhos; `PRIVATE_BACKUPS` para `BACKUP_BANCO_PRE_REMESSA`)*, `storage_uri VARCHAR(500) NOT NULL` *(chave opaca UUID no bucket correspondente, nunca URL pública hardcoded)*, `resumo_processamento JSONB`, **`expira_em TIMESTAMPTZ`** *(opcional: `NULL` para arquivos permanentes como PDFs/CNAB/espelhos que nunca são excluídos automaticamente; preenchido para backups rotativos em nuvem)*, **`download_em TIMESTAMPTZ`** *(data/hora do 1º download confirmado — libera limpeza segura da nuvem)*, **`download_por_usuario_id BIGINT REFERENCES usuarios(id)`**, **`excluido_storage_em TIMESTAMPTZ`** *(preenchido quando o binário é removido da nuvem após retenção, mantendo a linha histórica + `hash_sha256` eternamente no banco para validação da cópia local)*, `created_at`, `created_by`.
* **Colunas Fechadas de `lotes_geracao_carnes` (Pasta da Rodada que Agrupa os 3 PDFs):**
  * `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `numero_remessa INTEGER NOT NULL UNIQUE` *(continua numeração histórica das remessas)*, `unidade_id INTEGER NOT NULL REFERENCES unidades(id)`, `conta_bancaria_id BIGINT NOT NULL REFERENCES contas_bancarias(id)`, `data_geracao DATE NOT NULL DEFAULT CURRENT_DATE`, `selecao_manual BOOLEAN NOT NULL DEFAULT FALSE`, `quantidade_carnes INTEGER NOT NULL DEFAULT 0`, `quantidade_parcelas INTEGER NOT NULL DEFAULT 0`, `quantidade_bloqueados INTEGER NOT NULL DEFAULT 0`, `arquivo_carnes_pdf_id BIGINT REFERENCES lotes_arquivos(id)`, `arquivo_etiquetas_pdf_id BIGINT REFERENCES lotes_arquivos(id)`, `arquivo_carteirinhas_pdf_id BIGINT REFERENCES lotes_arquivos(id)`, `resumo_json JSONB`, `created_at`, `created_by`.
* **Regra de Posição Fixa na Imposição 3-por-Página (*Cut-and-Stack*):** Bloco 1 (páginas **`1` a `13`**): 1º carnê sempre na Posição `1` (topo), 2º carnê sempre na Posição `2` (meio) e 3º carnê sempre na Posição `3` (base); Bloco 2 (páginas **`14` a `26`**): 4º, 5º e 6º carnês nas Posições `1`, `2` e `3` respectivamente — e assim por diante de 13 em 13 páginas.
* **Pendência Futura:** Definir comportamento da imposição 3-por-página quando a quantidade de carnês do lote não for múltipla de 3.
* **Acervo Histórico de `.RET` / `.REM` Legados *(Decisão Fechada — Seção 2, item 17)*:** Arquivar todos os arquivos de retorno antigos (Sicoob + Caixa) e eventuais `.REM` em `lotes_arquivos` (`PRIVATE_DOCS`) com `hash_sha256` em modo **somente-consulta** (sem reprocessar liquidações e bloqueando reimportação acidental), preservando o histórico bancário centralizado no servidor.

---

### 1.18 Refatoração da Tabela `clientes_pj`, `clientes_pj_contatos` e `clientes_pj_planos_padrao`
* **Novas Colunas e Ajustes em `clientes_pj`:**
  * Adicionar **`unidade_cadastro_id`** (`REFERENCES unidades(id)` — mesmo padrão de `clientes_pf`) e **`plano_padrao_id BIGINT REFERENCES planos(id)`** *(plano padrão geral da empresa inteira — obrigatório para novas PJs; pré-sugerido a partir de `configuracoes_sistema.plano_padrao_pj_id`)*; **não** vincular conta bancária fixa na empresa PJ (a conta é selecionada no faturamento mensal PJ ou herdada da conta padrão);
  * Adicionar **`cadastro_confirmado BOOLEAN NOT NULL DEFAULT FALSE`** *(mesma trava universal de `clientes_pf`: registros migrados do legado recebem `TRUE`; novos cadastros nascem `FALSE` até liquidação da entrada `ADESAO` no caixa/banco, impedindo gerar faturas/carteirinhas antes do pagamento; após confirmado, alterar CNPJ/Razão Social exige justificativa + aprovação de superior)*;
  * Adicionar **`nome_fantasia`** (`VARCHAR(100)`);
  * Adicionar **Representante Legal:** `representante_legal_nome`, `representante_legal_cpf` (validado Módulo 11), `representante_legal_telefone` + **`representante_legal_telefone_whatsapp BOOLEAN NOT NULL DEFAULT FALSE`**;
  * **Telefones:** Mesmo padrão de `clientes_pf` — substituir `telefone_comercial`, `telefone_residencial_fax` / `telefone_fax`, `telefone_celular` por **`telefone1`**, **`telefone2`**, **`telefone3`** + **`telefone1_whatsapp`**, **`telefone2_whatsapp`**, **`telefone3_whatsapp`** (`DEFAULT FALSE`), migrando no ETL na mesma ordem (`CELULAR -> 1`, `COMERCIAL -> 2`, `FAX -> 3`);
  * Adicionar **Taxas Contratuais PJ em 4 Modalidades Rígidas (`modalidade_taxa_pj_enum`):** **`modalidade_taxa_adesao modalidade_taxa_pj_enum NOT NULL DEFAULT 'ISENTO'`** (`ISENTO`, `FIXO_POR_EMPRESA`, `POR_FUNCIONARIO`, `POR_VIDA`), **`valor_taxa_adesao_negociado NUMERIC(12,2)`** *(opcional; quando `NULL`, usa `configuracoes_sistema.taxa_adesao_pj`)*, **`taxa_adesao_empresa_faturada BOOLEAN NOT NULL DEFAULT FALSE`** *(para modo `FIXO_POR_EMPRESA`)*, **`modalidade_taxa_manutencao modalidade_taxa_pj_enum NOT NULL DEFAULT 'ISENTO'`**, **`valor_taxa_manutencao_negociado NUMERIC(12,2)`** *(opcional; quando `NULL`, usa `configuracoes_sistema.taxa_manutencao_anual_pj`)*, **`data_proxima_manutencao DATE`** *(aniversário do contrato PJ para modo `FIXO_POR_EMPRESA` — nos modos `POR_FUNCIONARIO` e `POR_VIDA`, vale `funcionarios_pj.data_proxima_manutencao`)*. *(Regra Comercial PJ Pós-Pago por Mês Calendário — ver `08_rotinas_operacionais_nao_documentadas.md`, Seção 26: a empresa paga entrada cobrindo o 1º mês para uso imediato e todas as movimentações seguintes fecham no pós-pago por mês calendário `01..31`, recomendando vencimentos em `10, 15, 20` ou `25` do mês seguinte, sempre acompanhado de Demonstrativo PDF auxiliar para o holerite.)*
  * Adicionar **`created_by`** e **`updated_by`**;
  * Adicionar datas de ciclo de vida: `data_atualizacao`, `data_cancelamento`, `motivo_cancelamento`, `data_reativacao` (com linha do tempo completa de eventos registrada também em `historico_contratos`);
  * **Unicidade e Validação de `cnpj`:** Aplicar **`CONSTRAINT uq_clientes_pj_cnpj UNIQUE (cnpj)`** (mesma regra do CPF em `clientes_pf`: valida Módulo 11 + dígitos repetidos; eventual CNPJ legado inválido é preservado em `cnpj_legado_bruto` com `cnpj = NULL`);
  * **Novos Índices:** Criar índice trigrama (`GIN gin_trgm_ops`) para **`nome_fantasia`** e índice para **`cidade`** (`(estado, cidade)` ou `(cidade)`).
* **Nova Tabela Auxiliar `clientes_pj_contatos` (Substitui o campo único `contato`):**
  * Permite cadastrar múltiplos contatos por empresa PJ (`+ Adicionar Contato` na UI): `id`, `cliente_pj_numero` (FK -> `clientes_pj.numero`), `nome`, `telefone` (+ `telefone_whatsapp`), `cargo`, `setor` (ex.: Financeiro, RH), `email`, **`email_invalido_bounce BOOLEAN NOT NULL DEFAULT FALSE`**, **`email_bounce_em TIMESTAMPTZ`**, **`email_bounce_motivo TEXT`**, **`responsavel_financeiro BOOLEAN NOT NULL DEFAULT FALSE`** (pode haver 1 ou N marcados; define os destinatários da fatura/boleto mensal), `observacoes`, `ativo`, **`deleted_at TIMESTAMPTZ`**, **`deleted_by BIGINT REFERENCES usuarios(id)`**, `created_at`, `updated_at`, `created_by`, `updated_by`.
  * **ETL:** Se `PESSOAJURIDICA.CONTATO` estiver preenchido no legado, migrar como primeiro registro em `clientes_pj_contatos`.
* **Nova Tabela Auxiliar `clientes_pj_planos_padrao` (Exceções por Setor/Cargo — Bloco 5, Especificação Fechada):**
  * Colunas: `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `cliente_pj_numero INTEGER NOT NULL REFERENCES clientes_pj(numero)`, `setor VARCHAR(60)`, `cargo VARCHAR(60)`, `plano_id BIGINT NOT NULL REFERENCES planos(id)`, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, **`deleted_at TIMESTAMPTZ`**, **`deleted_by BIGINT REFERENCES usuarios(id)`**, `created_at`, `updated_at`, `created_by`, `updated_by`.
  * Travas: `CHECK (setor IS NOT NULL OR cargo IS NOT NULL)` e `UNIQUE NULLS NOT DISTINCT (cliente_pj_numero, setor, cargo) WHERE ativo = TRUE`. Escada na inclusão de funcionário PJ: **Cargo/Setor específico $\to$ Setor $\to$ `clientes_pj.plano_padrao_id`** (garantindo que nenhum funcionário fique sem plano).

---

### 1.19 Refatoração de `funcionarios_pj` e Protocolo Unificado (`solicitacoes_movimentacao`)
* **Padronização de `funcionarios_pj`:**
  * **Remover `rg`**;
  * **`estado_civil`** e **`sexo`** no mesmo padrão abrangente definido para `clientes_pf` / `dependentes_pf`;
  * Adicionar **`cargo`** e **`setor`** (`VARCHAR(60)`);
  * **Telefones:** Mesmo padrão de `clientes_pf` (`telefone1`, `telefone2`, `telefone3` + flags `*_whatsapp`, migrando `CEL -> 1`, `COMERCIAL -> 2`, `RESIDENCIAL -> 3`);
  * **Planos, Benefícios, Controle Pós-Pago, Taxa de Adesão e Manutenção Anual Individual na Fatura PJ:** Adicionar **`plano_id`** (`REFERENCES planos(id)`), mantendo `valor_plano` calculado/vigente + vínculo N:M `funcionario_pj_beneficios_adicionais` (se o colaborador não cumprir critérios de idade/elegibilidade de algum benefício adicional, esse adicional **não** é vinculado nem cobrado dele, aparecendo discriminado no Demonstrativo da Fatura PJ como plano base + observação explicativa!) + **`taxa_adesao_faturada BOOLEAN NOT NULL DEFAULT FALSE`** + **`ultimo_anomes_faturado VARCHAR(4)`** *(garante que funcionários iniciais já pagos na entrada PJ nunca sejam cobrados duas vezes na mesma competência e que funcionários desligados no meio do mês sejam cobrados exatamente 1 última vez)* + **`cancelado_por_erro_cadastro BOOLEAN NOT NULL DEFAULT FALSE`** *(única exceção limpa de erro de digitação que isenta cobrança)* + **`data_proxima_manutencao DATE`** (**Aniversário Individual por Funcionário:** nasce preenchida com `data_inscricao + 1 ano` [ou `data_reativacao + 1 ano`]; quando `clientes_pj.modalidade_taxa_manutencao` for `POR_FUNCIONARIO` ou `POR_VIDA`, cobra na fatura do mês do aniversário — multiplicada pelas vidas ativas da família dele no modo `POR_VIDA` — e avança `+1 ano`).
  * **Ciclo de Vida e Auditoria:** Adicionar `data_atualizacao`, `data_cancelamento`, `motivo_cancelamento`, `data_reativacao`, `created_by` e `updated_by`;
  * **Novos Índices:** Criar índices para **`cpf`** (`WHERE cpf IS NOT NULL`), **`nome` (`GIN gin_trgm_ops`)**, **`telefone1/2/3`** (espelhando `clientes_pf`, para busca rápida e futura Agenda Médica), além de índices parciais de faturamento PJ em **`(cliente_pj_numero) WHERE situacao = 'A' AND taxa_adesao_faturada = FALSE`** e **`(cliente_pj_numero, data_proxima_manutencao) WHERE situacao = 'A'`**.
* **Nova Tabela Unificada `solicitacoes_movimentacao` (Protocolo de Solicitações PF, Dependentes e PJ):**
  * Generalizar o protocolo de solicitações para atender **todos os públicos** (Empresas PJ, Titulares PF e até **Dependentes PF** solicitando sua própria exclusão do titular) — já preparado para o futuro **aplicativo do associado**:
  * Campos previstos: `id` (protocolo), `num_adesao` (FK -> `adesoes.numero`), `tipo_solicitacao` (`INCLUSAO_DEPENDENTE`, `EXCLUSAO_DEPENDENTE_TITULAR`, `EXCLUSAO_PROPRIO_DEPENDENTE`, `ALTERACAO_DEPENDENTE`, `CANCELAMENTO_PLANO`, `ALTERACAO_PLANO`, `ADESAO_FUNCIONARIO_PJ`, `EXCLUSAO_FUNCIONARIO_PJ`, `OUTRO`), **`eh_obito BOOLEAN NOT NULL DEFAULT FALSE`**, **`solicitante_nome VARCHAR(120)`**, **`solicitante_cpf VARCHAR(11)`** *(separam solicitante e falecido no cancelamento por óbito)*, `solicitante_tipo` (`TITULAR_PF`, `DEPENDENTE_PF`, `CONTATO_PJ`, `OPERADOR_INTERNO`), `solicitante_contato_pj_id` (opcional -> `clientes_pj_contatos.id`), `dependente_pf_id` (opcional), `funcionario_pj_id` (opcional), `canal_origem` (`BALCAO`, `APLICATIVO_ASSOCIADO`, `PORTAL_EMPRESA`, `EMAIL`, `WHATSAPP`, `FORMULARIO_ASSINADO`, `TELEFONE`), `data_solicitacao`, `descricao`, **`documento_comprovante_bucket storage_bucket_enum`**, **`documento_comprovante_key VARCHAR(500)`**, **`documento_comprovante_sha256 CHAR(64)`** *(anexo no cofre `PRIVATE_DOCS`: formulário PDF gerado/assinado, print do WhatsApp ou e-mail — com `CHECK` exigindo `bucket` e `sha256` sempre que `documento_comprovante_key IS NOT NULL`)*, `status` (`PENDENTE`, `APROVADA_EXECUTADA`, `REJEITADA`), `executado_por_usuario_id`, `executado_em`, `created_at`, `created_by`.
  * Vincular esse protocolo às movimentações/auditoria para comprovação e rastreabilidade completa.

---

### 1.20 Replicação da Estrutura de `dependentes_pf` para `dependentes_func_pj`
* **Estado Atual no SQL Moderno:** `dependentes_func_pj` possui apenas `id`, `funcionario_pj_id`, `nome`, `parentesco`, `data_nascimento`, `created_at` e `updated_at`.
* **Ação no Schema:** Replicar integralmente o padrão definido para `dependentes_pf` (item **1.15**):
  * Adicionar **`ativo BOOLEAN NOT NULL DEFAULT TRUE`**, **`data_exclusao DATE`**, **`deleted_at TIMESTAMPTZ`**, **`deleted_by BIGINT REFERENCES usuarios(id)`**, **`motivo_exclusao TEXT`**, **`cancelado_por_erro_cadastro BOOLEAN NOT NULL DEFAULT FALSE`** (exclusão lógica / *soft delete*, preservando histórico e aplicando a mesma regra de faturamento pós-pago e alerta `< 30 dias` dos colaboradores; `created_at` registra a inclusão);
  * Adicionar **`taxa_adesao_faturada BOOLEAN NOT NULL DEFAULT FALSE`** *(para cobrança única por vida no modo `POR_VIDA` / futuro cartão PVC)* e **`ultimo_anomes_faturado VARCHAR(4)`**;
  * Adicionar **`cpf`**, **`cpf_legado_bruto`**, **`estado_civil`** (`estado_civil_enum`: Solteiro, Casado, União Estável, Viúvo, Desquitado, Divorciado, Outro), **`sexo`** abrangente, **`telefone`** (**não obrigatório**) + **`telefone_whatsapp BOOLEAN NOT NULL DEFAULT FALSE`**, **`email`** (opcional), **`valor_adicional`**, **`created_by`** e **`updated_by`**;
  * Criar vínculo **`dependente_func_pj_beneficios_adicionais`** (mesma regra de elegibilidade, carências, corte de fornecedor e obrigatoriedade condicional de dados quando possuir benefício que exija, ex.: Seguro Funeral);
  * Criar índices de **`nome` (`gin_trgm_ops`)**, **`cpf` (`WHERE cpf IS NOT NULL`)**, **`telefone`** e parcial `(funcionario_pj_id) WHERE ativo = TRUE AND taxa_adesao_faturada = FALSE` (além de `funcionario_pj_id`).

---

### 1.21 Refatoração da Tabela `carnes` e Nova Tabela `carnes_entrega_contatos` (Bloco 5 — Fechado)
* **Auditoria, Agrupamento de PDFs e Anulação de Carnê com Erro:** Adicionar **`created_by BIGINT REFERENCES usuarios(id)`** (além de `created_at`), substituir `lote_arquivo_id` por **`lote_geracao_id BIGINT REFERENCES lotes_geracao_carnes(id)`** (rodada que agrupa os 3 PDFs: Carnês, Etiquetas e Carteirinhas) e incluir controle de anulação (**`cancelado BOOLEAN NOT NULL DEFAULT FALSE`**, `cancelado_em TIMESTAMPTZ`, `cancelado_por_usuario_id`, `motivo_cancelamento`). Ao anular um carnê gerado com erro (ex.: erro de valor), o sistema cancela logicamente suas parcelas abertas (enfileirando baixa `'02'` se já registradas) e garante que o cliente volte a ficar **automaticamente apto na próxima geração** (reabrindo item na `fila_geracao_carnes` com isenção da Taxa de Manutenção preservada se era 1º carnê ou pós-reativação). Na geração de carnês PF, permitir escolher a **conta bancária** e **selecionar todos ou apenas 1/alguns clientes específicos**.
* **Controle de Entrega de Carnês (Unidade e Correios) em `carnes`:**
  * `status_entrega status_entrega_carne_enum NOT NULL DEFAULT 'NAO_ENTREGUE'` (`NAO_ENTREGUE`, `NA_UNIDADE`, `ENTREGUE_BALCAO`, `ENVIADO_CORREIOS`, `DEVOLVIDO_CORREIOS`);
  * `data_chegada_unidade DATE`, `data_entrega_envio DATE`, `retirado_por_tipo tipo_retirada_carne_enum` (`TITULAR`, `DEPENDENTE`, `TERCEIRO`), `retirado_por_dependente_id INTEGER REFERENCES dependentes_pf(id)`, `entregue_para_nome VARCHAR(100)` *(UI: combobox listando Titular + Dependentes, aceitando digitação livre para Terceiro)*, `entregue_para_cpf VARCHAR(11)` *(opcional quando Terceiro retirar; validado se preenchido)*, `codigo_postagem_correios VARCHAR(60)`, `entrega_registrada_por_usuario_id BIGINT REFERENCES usuarios(id)`.
* **Nova Tabela `carnes_entrega_contatos` *(Histórico de Avisos/Ocorrências da Entrega — sem `public_id`)*:**
  * `id BIGSERIAL PK`, `carne_numero INTEGER NOT NULL REFERENCES carnes(numero)`, `canal_contato canal_contato_entrega_enum NOT NULL` (`WHATSAPP`, `TELEFONE`, `PRESENCIAL`, `CORREIOS`, `OUTRO`), `tipo_ocorrencia tipo_ocorrencia_entrega_enum NOT NULL` (`AVISO_DISPONIVEL`, `LEMBRETE_RETIRADA`, `ENVIO_SEGUNDA_VIA_WHATSAPP`, `DEVOLUCAO_CORREIOS`, `OUTRO`), `observacao TEXT NOT NULL`, `created_at`, `created_by`.
  * Alimenta a rotina automática de alertas configurável em `configuracoes_sistema` (`7` dias na unidade, `7` dias após último aviso, `30` dias p/ sugerir Correios/WhatsApp e `5` dias antes do vencimento de boleto com carnê não entregue p/ disparo de 2ª via no WhatsApp).
* **Quantidade Real de Parcelas, `tipo_carne`, `modalidade_cobranca` e Vigência (`vigencia_inicio` / `vigencia_fim`):**
  * No legado (`CARNE.NUM_PARC`), o sistema gravava `12` para carnês PF (apesar de gerar `13` registros em `PARCELAS`: `ÚNICA` + `01/12`..`12/12`) e usava `NUM_PARC = 12` para detectar renovações.
  * No sistema novo, gravar a quantidade **real** de parcelas geradas em `num_parcelas` (`13` para `CARNE_12_MAIS_UNICA`, `12` para futuro `MENSAL_12X`, `1` para futuro `ANUAL_UNICA` / adesão / reativação / adição de dependente / PJ, `M` para renegociação parcelada) e adicionar **`tipo_carne`** (`CARNE_PF`, `BOLETO_PJ`, `ADESAO`, `REATIVACAO`, `RENEGOCIACAO`, **`ADICAO_DEPENDENTE`**, `SEGUNDA_VIA`) para distinguir claramente um carnê anual de um acordo parcelado, adição de dependente ou cobrança de 2ª via (e na migração do legado, mapear `NUM_PARC = 12` para `tipo_carne = 'CARNE_PF'` e `modalidade_cobranca = 'CARNE_12_MAIS_UNICA'`).
  * **Foto Congelada da Modalidade e Período de Cobertura (Preparado para Versão Futura Anual vs. Mensal):** Adicionar **`modalidade_cobranca modalidade_cobranca_pf_enum`** *(preenchida para `tipo_carne = 'CARNE_PF'`; `NULL` nos demais)*, **`vigencia_inicio DATE`** e **`vigencia_fim DATE`** *(período de 12 meses coberto pelo carnê)*. Essas colunas garantem duas regras críticas sem conflito futuro: (1) em Contas a Receber e Inadimplência, a parcela `COTA_UNICA_ANUAL` é ignorada **somente** quando `carnes.modalidade_cobranca = 'CARNE_12_MAIS_UNICA'` (pagamento opcional), passando a cobrar inadimplência normalmente quando for `ANUAL_UNICA`; (2) na renovação automática de um carnê `ANUAL_UNICA` (que não possui parcela `10/12`), o sistema usa `vigencia_fim` + quitação da parcela única dentro da janela configurada (`janela_renovacao_carne_dias`, padrão `70` dias) para gerar o próximo ciclo já no formato escolhido pelo cliente em `clientes_pf.modalidade_cobranca`.
  * **Preservação da Numeração Visual (`id_parc`):** Apesar de `num_parcelas` registrar `13` no carnê PF padrão (`CARNE_12_MAIS_UNICA`), a numeração visual das parcelas em `parcelas.id_parc` **permanece obrigatoriamente como `'UNICA'` e `'01/12'` a `'12/12'`** (jamais `'01/13'..'13/13'`).

---

### 1.22 Demais Ajustes da Tabela `parcelas` (Fechado)
* **Auditoria:** Adicionar **`created_by`** e **`updated_by`** (`REFERENCES usuarios(id)`), completando `created_at` e `updated_at`.
* **Campos de Origem, Status (`ISENTA_CORTESIA`), Trava de Data e Foto Congelada:**
  * Adicionar **`tipo_parcela tipo_parcela_enum NOT NULL`** (`MENSALIDADE_PF`, `COTA_UNICA_ANUAL`, `FATURA_MENSAL_PJ`, `TAXA_ADESAO`, `TAXA_REATIVACAO`, `TAXA_MANUTENCAO`, `ACORDO_RENEGOCIACAO`, `TAXA_SEGUNDA_VIA`, **`TAXA_ADICAO_DEPENDENTE`**);
  * Adicionar **`situacao_parcela situacao_parcela_enum NOT NULL DEFAULT 'ABERTA'`** (`ABERTA`, `PARCIALMENTE_PAGA`, `PAGA`, `QUITADA_POR_UNICA`, `RENEGOCIADA`, `QUITADA_POR_ACORDO`, `PERDOADA`, **`ISENTA_CORTESIA`** [aposenta oficialmente o antigo `11/11/1111`!], `CANCELADA`);
  * Atualizar **`origem_liquidacao_enum`** *(ex-`origem_baixa_enum` — padronizando o termo **liquidação** exclusivamente para pagamentos, reservando **baixa** para retirada do boleto no banco!)* contemplando: `MANUAL`, `CNAB_SICOOB_756_TU`, `CNAB_CAIXA_104_TU`, `CNAB_CAIXA_104_G`, `API_SICOOB_V3`, `PLANILHA_EXCEL`, `PAGAMENTO_ANTECIPADO`, `CASCATA_PARCELA_UNICA`, `RENEGOCIACAO`, `CONSOLIDACAO_DEBIT`, `PERDAO_DIVIDA`, `CORTESIA_ISENCAO`, `CANCELAMENTO`, `LEGADO_CAIXA`, `LEGADO_SICOOB`, `LEGADO_MANUAL`, `LEGADO`;
  * Adicionar **`numero_documento_boleto VARCHAR(15)`** ("foto congelada" imutável do `Nº do Documento` impresso no boleto/CNAB), **`valor_taxa_embutida NUMERIC(12, 2) NOT NULL DEFAULT 0.00`** *(discrimina o valor da taxa embutida no lançamento — seja Taxa de Inscrição/Reativação na entrada PF, Manutenção Anual na `'01/12'`/`'UNICA'` de renovação PF ou soma de taxas PJ na fatura PJ)*, **`valor_desconto_comercial NUMERIC(12, 2) NOT NULL DEFAULT 0.00`**, **`motivo_desconto_comercial TEXT`** *(desconto negocial concedido no fechamento da fatura PJ antes da emissão do boleto, sob alçada `faturamento_pj.aplicar_desconto*`, exibido no Demonstrativo PDF e preservado para relatórios futuros do cliente)* e **`observacoes TEXT`** *(ocorrências e anotações próprias da parcela — inclusive antes do pagamento; na tela da parcela, o sistema exibe também automaticamente as observações registradas nos seus pagamentos em `parcelas_pagamentos` e no Livro Caixa `caixa_lancamentos` sem precisar digitar duas vezes nem duplicar texto solto!)*;
  * **Trava Anti-Data Futura:** Na camada de negócio e no banco (`CHECK (data_pagamento IS NULL OR data_pagamento <= CURRENT_DATE)`), **nunca aceitar data de pagamento futura** (evitando carnês deslocados para anos futuros por erro de digitação).
* **`id_parc`:** Ampliar de `VARCHAR(10)` para **`VARCHAR(15)`** (mantido como rótulo visual impresso no boleto/carnê, sem acento e em maiúsculas). Para carnês PF de `13` registros (`num_parcelas = 13`), manter obrigatoriamente a numeração **`'UNICA'`** e **`'01/12'` a `'12/12'`**. Para parcelas de renegociação, adotar **sempre** o padrão **`'REN 01/M'`** (inclusive `'REN 01/01'` para acordo à vista em 1×, e `'ENTRADA'` quando houver entrada), além de `'ADESAO'`, `'REATIVACAO'`, `'ADICAO_DEP'`, `'MANUTENCAO'`, `'01/01'` (PJ) — mantendo **`'DEBIT'`** reconhecido exclusivamente para leitura/migração do histórico legado.
* **Nova Tabela `financeiro.parcelas_pagamentos` *(66ª tabela — Pagamentos Parciais no Balcão / Manejo de Troco, sem `public_id`)*:**
  * Permite receber **parte do valor de uma parcela** no balcão (ex.: para facilitar manejo de troco), deixando o saldo restante em aberto até completar 100% do valor líquido a cobrar (`valor_nominal - valor_abatimento`).
  * **Colunas:** `id BIGSERIAL PK`, `parcela_id BIGINT NOT NULL REFERENCES parcelas(id)`, `data_pagamento DATE NOT NULL CHECK (data_pagamento <= CURRENT_DATE)`, `valor_pago NUMERIC(12,2) NOT NULL CHECK (> 0)`, `forma_pagamento forma_pagamento_enum NOT NULL`, `unidade_recebimento_id INTEGER NOT NULL REFERENCES unidades(id)`, `recebido_por_usuario_id BIGINT NOT NULL REFERENCES usuarios(id)`, `origem_liquidacao origem_liquidacao_enum NOT NULL DEFAULT 'MANUAL'`, `justificativa TEXT` *(obrigatória quando `valor_pago < saldo_restante`)*, `estornado BOOLEAN NOT NULL DEFAULT FALSE`, `estornado_em TIMESTAMPTZ`, `estornado_por_usuario_id BIGINT REFERENCES usuarios(id)`, `motivo_estorno TEXT`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
  * **Regras de Negócio:** Mantém `parcelas.valor_nominal` intacto; contabiliza cada pagamento no caixa da data real; sugere apenas o saldo restante na próxima liquidação; bloqueia valor negativo ou acima do saldo; e só muda `parcelas.situacao_parcela` para `'PAGA'` (liberando baixa bancária CNAB `'02'`) quando `SUM(valor_pago WHERE estornado = FALSE) >= (valor_nominal - valor_abatimento)` — enquanto for parcial, permanece **`PARCIALMENTE_PAGA`**.
* **Regras Críticas de Validação na Liquidação Manual (Descobertas no `Caixa Diário 2027`):**
  1. **Cota Única com mensalidades já pagas no mesmo carnê:** ao receber a **`COTA_UNICA_ANUAL`** (`'UNICA'`), o sistema soma todos os pagamentos ativos de mensalidades do mesmo `num_carne`, exibe cada parcela abatida na tela (competência, data e valor pago), sugere automaticamente **`Valor Única - Total Já Pago`** e bloqueia se já atingiu ou superou o valor da Única. **Trava inversa absoluta:** se a `'UNICA'` já estiver paga, bloqueia receber qualquer mensalidade daquele carnê.
  2. **Trava de Liquidação de Cota Única Atrasada:** se a **`COTA_UNICA_ANUAL`** estiver vencida (`data_vencimento < data_pagamento` / `CURRENT_DATE`), a liquidação manual fica **bloqueada para operador comum**, exigindo permissão **`financeiro.liquidar_cota_unica_atrasada`*** (padrão Gerente/Admin) ou **Modal de Autorização de Superior** (`LIQUIDACAO_COTA_UNICA_ATRASADA`). *(Se o pagamento vier do arquivo de retorno bancário `.RET`, o valor real recebido é conciliado normalmente e destacado em alerta no Relatório de Importação do Retorno!)*
  3. **Aviso de Meses Anteriores em Aberto (*Gap Check*):** ao liquidar uma mensalidade, o sistema verifica automaticamente se há mensalidades anteriores em aberto (incluindo `PARCIALMENTE_PAGA`) e exibe alerta listando os meses pendentes — sem confundir mensalidades do mesmo carnê quando a liquidação for da `'UNICA'`.
* **Conta Bancária de Origem (`conta_bancaria_id`):** Adicionar **`conta_bancaria_id REFERENCES contas_bancarias(id)`** em `parcelas` (obrigatório em novos títulos no sistema web; na migração do legado vincula às **duas contas reais** — Caixa `104` e Sicoob `756` — conforme regra da Seção 2, item 14).
* **Liquidação por Leitor de Código de Barras e Estorno Pós-Baixa Bancária:**
  * Indexar `parcelas.codigo_barras` (`WHERE codigo_barras IS NOT NULL`) para liquidação instantânea via **leitor de código de barras** (além da busca por cadastro/nome/CPF e `nosso_numero`);
  * **Estorno de liquidação após baixa bancária `'02'` já enviada/confirmada no banco:** como um Nosso Número baixado (`'09'`) não pode ser reativado no Sicoob, o sistema mantém a parcela original preservada como `CANCELADA`/`BAIXADO` (guardando o Nosso Número histórico intacto) e gera automaticamente uma **nova parcela substituta** com **novo `nosso_numero`**, status `NAO_REGISTRADO` e `situacao_parcela = 'ABERTA'` para novo registro e 2ª via!
  * **Retorno Sicoob de Abatimentos:** Tratar também ocorrências **`'12'`** (*Confirmação de Abatimento*) e **`'13'`** (*Confirmação de Cancelamento de Abatimento*) no leitor de retorno bancário.
  * **Relatório Obrigatório de Importação de Arquivo de Retorno Bancário (`.RET`):** Em **toda** importação de retorno (Sicoob ou Caixa), o sistema gera automaticamente um relatório completo na tela — **exportável em PDF e XLSX** e salvo em `lotes_arquivos.resumo_processamento` — contendo: cabeçalho (banco, arquivo, `SHA-256`, data, operador), totais e quantidades (**liquidações `'06'`** com bruto, tarifas e líquido + cascatas `'UNICA'`, **entradas `'02'`**, **baixas `'09'`**, **abatimentos `'12'`/`'13'`** e **rejeições `'03'`/`'26'`/`'30'`**) e seção destacada de **toda e qualquer inconsistência** (rejeições com motivo traduzido, títulos não localizados, pagamentos em duplicidade balcão + banco, divergência de valor, Cota Única paga após vencimento e registros já processados/idempotência).
* **Obrigatoriedade de `liquidado_por_usuario_id` *(ex-`baixado_por_usuario_id` — Decisão Fechada)*:**
  * Incluir no **seed inicial do banco** usuários técnicos de sistema com **`ativo = FALSE`** (bloqueados para login humano, exclusivamente para rastreabilidade): **`MIGRACAO_LEGADO`** (`MIGRACAO DO SISTEMA LEGADO`, para liquidações vindas do `ABAC.FDB`) e **`INTEGRACAO_API_SICOOB`** (`INTEGRACAO AUTOMATICA API SICOOB`, para futuras liquidações automáticas via webhook/API sem intervenção humana). Liquidações por arquivo `.RET` ou planilha registram o login real do operador que importou o arquivo;
  * Na migração (`ABAC.FDB` $\to$ PostgreSQL), preencher `liquidado_por_usuario_id` com o `id` de `MIGRACAO_LEGADO` em todas as liquidações vindas do legado;
  * Ativar a trava rígida no banco garantindo obrigatoriedade **quando paga**: **`CHECK (data_pagamento IS NULL OR liquidado_por_usuario_id IS NOT NULL)`** *(mantendo `NULL` para parcelas em aberto; renomear também `baixado_em` $\to$ **`liquidado_em`**)*.
* **Abatimento de Parcelas e Instrução CNAB (`valor_abatimento`):**
  * Adicionar **`valor_abatimento NUMERIC(12, 2) NOT NULL DEFAULT 0.00`** (mantendo o `valor_nominal` original do carnê impresso; o valor líquido a cobrar passa a ser `valor_nominal - valor_abatimento`) e **`abatimento_pendente_cnab BOOLEAN NOT NULL DEFAULT FALSE`** (para enfileirar parcelas já registradas no banco que precisam de instrução CNAB `'04'` Concessão de Abatimento ou `'05'` Cancelamento de Abatimento na próxima remessa ao Sicoob).
* **Código de Barras, Linha Digitável e Boleto Híbrido Pix (`parcelas`):**
  * Armazenar **`codigo_barras VARCHAR(44)`** e **`linha_digitavel VARCHAR(47)`** na tabela `parcelas` (calculados pelo sistema conforme regra oficial Sicoob no modo CNAB 240, ou gravados diretamente do retorno da API v3 no futuro), garantindo reprodutibilidade exata em reimpressões/2ª via;
  * **Já construir fisicamente desde o Dia 1 com padrão `NULL`:** **`pix_copia_cola TEXT DEFAULT NULL`** e **`txid_pix VARCHAR(60) DEFAULT NULL`** em `parcelas` para armazenar o QR Code Pix retornado pela futura API v3 do Sicoob e imprimi-lo diretamente nas lâminas dos carnês/boletos em PDF.
* **Blindagem do Status de Registro Bancário CNAB (`status_registro_cnab_enum` — Correção do Bug Legado `S`/`B` $\to$ `N`):**
  * **Causa Raiz Comprovada no Legado (`SGCeFeGe.exe` @ `0x58eeac`):** O único local que gravava `'N'` era o processamento de retorno Sicoob código `'03'` (*Rejeição*), que sobrescrevia `REGISTRADO = 'N'` cegamente sem ler `Motivo da Ocorrência` (`pos 214..223`) nem proteger estados anteriores (rebaixando títulos `'S'` ou `'B'` para `'N'`, inclusive boletos já pagos no banco ou retornados com `'A5'` *"título baixado, liquidado ou quitado"*), além de o código `'06'` (*Liquidação*) deixar títulos pagos no banco presos como `'S'`.
  * **Ação no Schema (`status_registro_cnab_enum`):** Ampliar o enum (hoje `('N', 'S', 'B')`) para **5 estados explícitos**:
    1. **`NAO_REGISTRADO`** (nunca enviado ao banco);
    2. **`REGISTRADO`** (entrada confirmada `'02'` e ativo no banco);
    3. **`BAIXADO`** (retirado do banco por `'09'` ou retorno `'A5'` em parcela paga em carteira/cancelada);
    4. **`LIQUIDADO_BANCO`** (pago diretamente na rede bancária via `'06'`, ou `'A5'` em parcela já paga no banco);
    5. **`REJEITADO`** (recusado na 1ª tentativa de registro `'01'` — acompanha as novas colunas opcionais **`codigo_rejeicao_cnab VARCHAR(20)`** e **`motivo_rejeicao_cnab TEXT`** para exibição e correção).
  * **Regra de Transição ("Caminho Sem Volta" no Backend):** Títulos em `REGISTRADO`, `BAIXADO` ou `LIQUIDADO_BANCO` **jamais** podem voltar para `NAO_REGISTRADO` em retornos `'03'`, `'26'` ou `'30'` (interpretar obrigatoriamente `pos 214..223` conforme regra completa em `04_regras_negocio_financeiro_cnab_arquivos.md` Seção 3.4.A). Travar Remessa `'01'` apenas para `ABERTA` + (`NAO_REGISTRADO` | `REJEITADO`) e Remessa `'02'` apenas para `REGISTRADO`.
  * **Saneamento Automático na Migração (`ABAC.FDB` $\to$ PostgreSQL):** Corrigir na carga os registros históricos rebaixados pelo bug legado:
    * `REGISTRADO = 'B'` $\to$ `'BAIXADO'`;
    * `REGISTRADO = 'S'` com `DTPAG IS NOT NULL AND COALESCE(VALOR_COMP, 0) > 0` $\to$ `'LIQUIDADO_BANCO'`; demais `'S'` $\to$ `'REGISTRADO'`;
    * `REGISTRADO = 'N'` com `DTPAG IS NOT NULL AND COALESCE(VALOR_COMP, 0) > 0` *(~3.597 títulos históricos pagos no banco rebaixados por `'03'`)* $\to$ `'LIQUIDADO_BANCO'`;
    * `REGISTRADO = 'N'` com `DTPAG IS NOT NULL AND COALESCE(VALOR_COMP, 0) = 0` *(ex.: títulos `'A5'` já baixados no banco)* $\to$ `'BAIXADO'`;
    * `REGISTRADO = 'N'` com `DTPAG IS NULL` *(rejeitados em aberto)* $\to$ `'REJEITADO'`;
    * `REGISTRADO IS NULL` $\to$ `'NAO_REGISTRADO'`.

---

### 1.23 Refatoração da Tabela `fila_segunda_via` (Suporte a PJ e Cobrança Futura)
* **Padronização:** `empresa_id` $\to$ **`unidade_id`** e `usuario_id` $\to$ **`created_by`**.
* **Suporte a PJ:** Adicionar **`funcionario_pj_id`** (`REFERENCES funcionarios_pj(id)`) e **`dependente_func_pj_id`** (`REFERENCES dependentes_func_pj(id)`), ampliando `tipo_item` para incluir cartões de funcionários PJ e seus dependentes (`CARTAO_FUNC_PJ`, `CARTAO_DEP_PJ`).
* **Preparação para Cobrança Futura (ex.: Cartão PVC / com Chip):**
  * Adicionar **`cobranca_obrigatoria BOOLEAN NOT NULL DEFAULT FALSE`** (hoje gratuita) e **`parcela_id BIGINT REFERENCES parcelas(id)`** (opcional).
  * A fila lê automaticamente os parâmetros de `configuracoes_sistema` (`cobrar_segunda_via_carne`/`valor_segunda_via_carne` e `cobrar_segunda_via_cartao`/`valor_segunda_via_cartao`) para definir se o item exige pagamento.
  * Quando cobrada no futuro, o pagamento (balcão em dinheiro, Pix, boleto CNAB 240, conferência de extrato) reaproveita integralmente a estrutura de `carnes` (`tipo_carne = 'SEGUNDA_VIA'`) + `parcelas` (`tipo_parcela = 'TAXA_SEGUNDA_VIA'`) — sem duplicar tabelas financeiras — liberando a impressão somente após quitação da parcela vinculada.
* **Novos Índices:**
  * Índice parcial para itens pendentes: `(unidade_id, tipo_item, created_at) WHERE processado = FALSE`;
  * Histórico por contrato: `(num_adesao, created_at DESC)`;
  * Busca por lote gerado: `(lote_arquivo_id) WHERE lote_arquivo_id IS NOT NULL`.

---

### 1.24 Padronização da Tabela `auditoria_eventos`
* **Auditoria e Contexto de Atuação:** Padronizar **`usuario_id` $\to$ `created_by`** (atualizando `idx_auditoria_usuario` para `created_by`) e adicionar coluna opcional **`vinculo_acesso_id BIGINT REFERENCES usuario_vinculos_acesso(id)`** para registrar exatamente sob qual papel/contexto (ex.: Equipe Interna, Parceiro X, Empresa PJ Y ou Associado PF) a pessoa realizou a ação.
* **Filtros Obrigatórios e Índices de Consulta (`/auditoria`):**
  * Suportar pesquisa combinada por **data**, **intervalo de data** (`created_at`), **login (usuário)** (`created_by` vinculado a `usuarios.apelido` / `cpf`), **contexto/papel** (`vinculo_acesso_id`), **tipo de evento** (`acao`) e **entidade** (`entidade` / `entidade_id`).
  * Além de `idx_auditoria_entidade (entidade, entidade_id, created_at DESC)` e `idx_auditoria_usuario (created_by, created_at DESC)`, adicionar:
    * **`idx_auditoria_created_at`** em `(created_at DESC)` para buscas globais por data ou intervalo de datas;
    * **`idx_auditoria_acao`** em `(acao, created_at DESC)` para buscas por tipo de evento no período;
    * **`idx_auditoria_vinculo`** parcial em `(vinculo_acesso_id, created_at DESC) WHERE vinculo_acesso_id IS NOT NULL` para filtrar histórico de um parceiro, empresa PJ ou papel específico.
  * **Dicionário Oficial de Tipos de Evento (`acao` — 39 Eventos):**

| Categoria | Código (`acao`) | O que Registra e Quando é Disparado |
|---|---|---|
| **Segurança e Acesso** | `LOGIN` | Entrada bem-sucedida de qualquer pessoa (via CPF, apelido ou e-mail + 2FA) e seleção/troca de área ativa (`vinculo_acesso_id`) |
| **Segurança e Acesso** | `LOGOUT` | Saída voluntária ou encerramento de sessão por expiração |
| **Segurança e Acesso** | `LOGIN_FALHA` | Tentativa de login com usuário/CPF/e-mail ou senha inválidos (registra `ip_origem` e `user_agent`) |
| **Segurança e Acesso** | `BLOQUEIO_USUARIO` | Bloqueio automático da conta por tentativas massivas de senha errada ou bloqueio manual pelo Administrador |
| **Segurança e Acesso** | `BLOQUEIO_IP` | Bloqueio de endereço IP por tentativas massivas, força bruta ou comportamento suspeito |
| **Segurança e Acesso** | `DESBLOQUEIO_SEGURANCA` | Desbloqueio manual (pelo Administrador) ou automático (após tempo de espera) de usuário ou IP |
| **Segurança e Acesso** | `DISPOSITIVO_CONFIAVEL_CRIADO` | Autorização de novo dispositivo como confiável após validação 2FA (registrando navegador, IP e prazo de validade `confiavel_ate`) |
| **Segurança e Acesso** | `SESSAO_REVOGADA` | Encerramento individual de dispositivo, logout automático por inatividade ou logout global de todos os dispositivos (manual ou via troca de senha) |
| **Segurança e Acesso** | `ATAQUE_CREDENCIAIS_DETECTADO` | Alerta crítico de segurança disparado por detecção de ataque distribuído (*Password Spraying* / mesma senha tentada em múltiplas contas ou *Credential Stuffing* massivo) |
| **Segurança e Acesso** | `SENHA_ALTERADA` | Troca de senha realizada pelo próprio usuário *(sem gravar a senha em texto)* |
| **Segurança e Acesso** | `SENHA_REDEFINIDA` | Reset/redefinição de senha feito pelo Administrador ou via fluxo de recuperação de senha |
| **Segurança e Acesso** | `PERMISSAO_ALTERADA` | Alteração de perfil-modelo, unidade(s) autorizada(s) ou permissões RBAC de um usuário interno |
| **Segurança e Acesso** | `VINCULO_ACESSO_CRIADO` | Concessão de um novo papel/vínculo em `usuario_vinculos_acesso` (quem vinculou, qual papel/entidade e quando) |
| **Segurança e Acesso** | `VINCULO_ACESSO_REVOGADO` | Revogação/desativação de um papel/vínculo em `usuario_vinculos_acesso` (quem revogou, qual papel/entidade e quando) |
| **Segurança e Acesso** | `ACESSO_NEGADO` | Tentativa bloqueada de acessar rota, operação ou registro de outra unidade/titularidade sem permissão |
| **Segurança e Acesso** | `BACKUP_BANCO_GERADO` | Geração automática pré-remessa ou sob demanda de backup lógico compactado do PostgreSQL (`pg_dump -Fc`) gravado em bucket privado com `hash_sha256` |
| **Segurança e Acesso** | `BACKUP_BANCO_EXPURGADO_NUVEM` | Remoção automática de arquivo de backup vencido do Storage em nuvem após cumprimento da política de retenção/download (mantendo o registro histórico e `hash_sha256` em `lotes_arquivos`) |
| **Segurança e Acesso** | `INTEGRIDADE_ARQUIVO_FALHA` | Alerta crítico de segurança disparado quando a conferência de `SHA-256` detecta divergência, corrupção, adulteração ou ausência física de um arquivo no Storage |
| **Cadastro e LGPD** | `CREATE` | Criação de novo registro (cliente, dependente, empresa PJ, plano, parceiro, usuário, etc.) |
| **Cadastro e LGPD** | `UPDATE` | Edição de registro existente, gravando obrigatoriamente `dados_anteriores` e `dados_novos` |
| **Cadastro e LGPD** | `DELETE` | Exclusão lógica (*soft delete*) ou desativação de registro (ex.: dependente, contato, documento) |
| **Cadastro e LGPD** | `UPLOAD_DOCUMENTO` | Envio de anexo digital (`documentos_adesao`, `parceiros_documentos`) com `sha256_hash` |
| **Cadastro e LGPD** | `DOWNLOAD_DOCUMENTO` | Visualização ou download de documento sensível anexado ou de backup completo do banco (`BACKUP_BANCO_PRE_REMESSA` exclusivo pelo `ADMINISTRADOR_MASTER` — rastreabilidade LGPD) |
| **Cadastro e LGPD** | `EXPORTACAO_RELATORIO` | Exportação de relatório em PDF, XLSX ou CSV contendo dados de clientes ou financeiros (LGPD) |
| **Cadastro e LGPD** | `TERMO_LGPD_ACEITO` | Aceite formal de termo de privacidade/LGPD por Parceiro ou Associado (com data/hora e IP) |
| **Cadastro e LGPD** | `EMAIL_BOUNCE_DETECTADO` | Retorno automático de e-mail inexistente via webhook do provedor transacional (`notificacoes_email_log`), sinalizando `email_invalido_bounce = TRUE` na ficha para correção e reenvio |
| **Financeiro** | `LIQUIDACAO` | Pagamento / quitação de parcela/título (manual no balcão, retorno CNAB 240 `'06'` ou planilha; *ex-`BAIXA` — baixas bancárias `'02'`/`'09'` ficam em `REMESSA`/`RETORNO_PROCESSADO`*) |
| **Financeiro** | `ESTORNO` | Cancelamento de liquidação/pagamento anteriormente registrado (incluindo reversão de cascata `'UNICA'`) |
| **Financeiro** | `REMESSA` | Geração de lote de cobrança bancária (CNAB 240 — entrada `'01'`, baixa bancária `'02'`, abatimento `'04'`/`'05'`) ou lote de impressão em PDF (carnês, etiquetas, carteirinhas) |
| **Financeiro** | `RETORNO_PROCESSADO` | Importação e processamento de arquivo de retorno bancário (`.ret`) ou planilha de liquidações |
| **Financeiro** | `RENEGOCIACAO` | Formalização de acordo parcelado ou consolidação de parcelas vencidas |
| **Financeiro** | `AUTORIZACAO_EXCECAO` | Liberação por alçada de Gerente/Administrador (senha presencial ou código único) para desconto, perdão de dívida, correção pós-cadastro de erro de digitação em campos fixos ou desbloqueio retroativo de data no caixa |
| **Contratos e Portais** | `CANCELAMENTO` | Cancelamento formal de contrato PF ou PJ (com motivo e quem executou) |
| **Contratos e Portais** | `REATIVACAO` | Reativação de ex-cliente PF ou ex-empresa PJ |
| **Contratos e Portais** | `MUDANCA_PLANO` | Troca de plano ou alteração de benefícios adicionais vinculados ao contrato/dependente |
| **Contratos e Portais** | `REGRA_BENEFICIO_ALTERADA` | Alteração de regras sensíveis de um benefício adicional (especialmente `tolerancia_parcelas_atraso`, limites de idade, carências ou corte), gravando `dados_anteriores` e `dados_novos` para linha do tempo histórica e cruzamento com remessas enviadas ao fornecedor |
| **Contratos e Portais** | `SOLICITACAO_ABERTA` | Abertura de protocolo pelo titular PF, dependente PF/PJ, empresa PJ ou operador (`solicitacoes_movimentacao`) |
| **Contratos e Portais** | `SOLICITACAO_APROVADA` | Aprovação/execução de uma solicitação de movimentação pela equipe interna |
| **Contratos e Portais** | `SOLICITACAO_REJEITADA` | Recusa fundamentada de uma solicitação de movimentação |

---

### 1.25 Módulo de Rede Credenciada / Parceiros e Clínicas Próprias (Módulo 1 — Primeira Entrega em Produção)

* **Objetivo Arquitetural:** Criar uma estrutura completa, normalizada e sem ambiguidades para gerenciar **parceiros credenciados** (de comércios locais a redes nacionais, médicos e hospitais) e as **Clínicas Próprias das Unidades da Associação**, servindo como **Módulo 1** a entrar em produção de forma independente sobre o banco oficial PostgreSQL.
* **Convenções Gerais deste Módulo:**
  * **Chaves Primárias:** `BIGSERIAL PRIMARY KEY` nas tabelas principais; **chave primária composta** nas tabelas puras de ligação (`5`, `8`, `10`, `13`), impedindo vínculos duplicados na raiz.
  * **Auditoria Padrão:** Tabelas editáveis possuem `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `created_by BIGINT REFERENCES usuarios(id)`, `updated_by BIGINT REFERENCES usuarios(id)`. Subcadastros sujeitos a exclusão lógica (*soft delete* — ex.: `parceiros_locais`, `parceiros_profissionais`, `parceiros_contatos`, `parceiros_precos_beneficios`, `parceiros_destaques`) devem prever também **`deleted_at TIMESTAMPTZ`** e **`deleted_by BIGINT REFERENCES usuarios(id)`** opcionais ao marcar `ativo = FALSE`. Tabelas puras de ligação, anexos e histórico imutável possuem `created_at` e `created_by` (ou `alterado_em`/`alterado_por_usuario_id` no histórico).
  * **Normalização de Texto:** `MAIÚSCULAS, SEM ACENTOS E SEM CARACTERES ESPECIAIS` (`A-Z`, `0-9` e espaços) em campos de texto de negócio, preservando formato original apenas em exceções técnicas (e-mails, URLs, chaves de Storage e redes sociais como `@instagram`).
  * **Comentários no `.sql`:** Ao refatorar o `02_schema_postgresql_moderno.sql`, transcrever as descrições dos campos não óbvios como comentários inline (`-- ...`) e `COMMENT ON COLUMN` / `COMMENT ON TABLE` (Protocolo 3, item 5).

---

#### 1.25.1 Mapa Geral das 18 Tabelas Exclusivas do Módulo + 1 Tabela Global (`tipos_documento`)

| Nº | Bloco | Tabela | Papel Resumido | Visibilidade |
| :---: | :--- | :--- | :--- | :--- |
| **1** | Pré-Cadastro | `categorias` | Grandes grupos cadastráveis pelo `ADMINISTRADOR` (ex.: *Saúde*, *Comércio e Serviços*, *Educação*...) com ordem de exibição | Público |
| **2** | Pré-Cadastro | `subcategorias` | Especialidades médicas/odontológicas e ramos comerciais | Público |
| **3** | Pré-Cadastro | `catalogo_procedimentos` | Lista padrão de consultas, exames e serviços (pronta p/ agenda futura) | Misto |
| **4** | Pré-Cadastro | `profissionais` | Cadastro único da pessoa física (CRM/CRO/OAB, CPF e contatos pessoais sigilosos) | Misto *(dados pessoais sigilosos)* |
| **5** | Pré-Cadastro | `profissionais_subcategorias` | Liga o profissional às suas várias especialidades | Público |
| **6** | Pré-Cadastro | `convenios` | Cadastro extensível de convênios/faixas de atendimento (*Particular*, *Associado*, *Parceiro*, *Prefeitura* e futuros) | Misto |
| **7** | Parceiros | `parceiros` | Ficha principal do convênio (Empresa PJ, Autônomo PF ou Clínica Própria), travas CRM e revisão semestral | Misto |
| **8** | Parceiros | `parceiros_subcategorias` | Especialidades **gerais da rede** (valem para **todos** os endereços do parceiro) | Público |
| **9** | Parceiros | `parceiros_locais` | Endereços/filiais de atendimento, telefones públicos, redes sociais (LGPD), horários e mapa | Público |
| **10** | Parceiros | `parceiros_locais_subcategorias` | Especialidades **exclusivas de uma filial** (para filiais que atendem serviços diferentes) | Público |
| **11** | Parceiros | `parceiros_profissionais` | Lista de escala opcional (com `ativo`): liga profissional ao parceiro e, opcionalmente, a uma filial | Público |
| **12** | Parceiros | `parceiros_contatos` | Contatos internos/particulares (secretária, gerente, financeiro) com abrangência geral ou por filiais | **Interno / Sigiloso** |
| **13** | Parceiros | `parceiros_contatos_locais` | Liga um contato interno específico (`abrange_todos_locais = FALSE`) a 1 ou N filiais | **Interno / Sigiloso** |
| **14** | Parceiros | `parceiros_documentos` | Anexos no Storage em nuvem (contrato, termo LGPD, tabela em PDF, logomarca, banner) | Misto |
| **15** | Pré-Cadastro | `tipos_documento` *(unificada — ex-`tipos_documento_parceiro`)* | Cadastro único global gerenciado exclusivamente pelo `ADMINISTRADOR_MASTER` para anexos de Parceiros, Clientes PF e Clientes PJ | Misto |
| **16** | Preços/Guia | `parceiros_precos_beneficios` | Caderno de preços/descontos por `convenio_id`, com `local_id` (todas ou 1 unidade), `profissional_id` e `procedimento_id` opcionais | Controlado pela Trava CRM |
| **17** | Preços/Guia | `parceiros_precos_historico` | Histórico imutável de reajustes de preço/desconto por tabela de preço | **Interno** |
| **18** | Preços/Guia | `parceiros_planos_elegiveis` | *(Futura)* Restringe parceiro ou benefício a planos/adicionais específicos (vazio = todos elegíveis) | Interno / Regra de Guia |
| **19** | Preços/Guia | `parceiros_destaques` | Destaques editoriais ou patrocinados no guia (parceiro e `local_id` opcional, por cidade/categoria/geral) | Público |

---

#### 1.25.2 Listas de Opções Fixas (`ENUM`s do Módulo)

* `tipo_parceiro_enum`: `'ESTABELECIMENTO_PJ'`, `'PROFISSIONAL_PF'`, `'UNIDADE_PROPRIA'`
* `tipo_precificacao_enum`: `'VALOR_FIXO'`, `'PERCENTUAL_DESCONTO'`, `'SOB_CONSULTA'`
* `tipo_destaque_parceiro_enum`: `'EDITORIAL_INTERNO'`, `'PATROCINADO'`
* `escopo_destaque_parceiro_enum`: `'GERAL'`, `'CIDADE'`, `'CATEGORIA'`, `'CIDADE_CATEGORIA'`
* `tipo_repasse_enum`: `'PERCENTUAL'`, `'VALOR_FIXO'`

---

#### 1.25.3 Especificação Detalhada das 18 Tabelas Exclusivas + `tipos_documento`

##### 1. `categorias`
* **Para que serve:** Agrupa as grandes áreas da rede credenciada (ex.: *Saúde*, *Odontologia*, *Comércio e Serviços*, *Educação*, *Lazer*). **Cadastro livre e gerenciado exclusivamente pelo `ADMINISTRADOR`** (sem `ENUM` fixo).
* **Visibilidade:** Público no Guia.
* **Relacionamento:** 1 Categoria possui várias Subcategorias (`subcategorias.categoria_id`).

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Identificador único da categoria |
| `nome` | `VARCHAR(100)` | `NOT NULL UNIQUE` | Nome da categoria principal (maiúsculas, sem acentos e sem caracteres especiais) |
| `ordem` | `INTEGER` | `NOT NULL DEFAULT 100` | Posição numérica de exibição nas telas, listas e guia público (recomenda-se `10, 20, 30...` para encaixes futuros) |
| `ativo` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Indica se a categoria aparece para novos cadastros e no guia |
| *Auditoria* | `created_at`, `updated_at`, `created_by`, `updated_by` | Padrão do módulo | Rastreabilidade de criação e última alteração |

* **Travas e Índices:** `UNIQUE (nome)`; índice em `(ativo, ordem, nome)` para ordenação instantânea nas telas e no guia.

---

##### 2. `subcategorias`
* **Para que serve:** Lista padronizada de especialidades médicas/odontológicas e ramos comerciais (evita digitar *Cardiologia*, *Cardio* e *Cardiologista* separados).
* **Visibilidade:** Público no Guia.
* **Relacionamento:** Pertence a 1 Categoria (`categoria_id -> categorias(id)`).

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Identificador único da subcategoria/especialidade |
| `categoria_id` | `BIGINT` | `NOT NULL REFERENCES categorias(id)` | Categoria principal à qual pertence |
| `nome` | `VARCHAR(120)` | `NOT NULL` | Nome da especialidade ou ramo comercial |
| `observacoes` | `TEXT` | Opcional | Notas de uso interno ou descrição complementar |
| `ativo` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Indica se está ativa |
| *Auditoria* | `created_at`, `updated_at`, `created_by`, `updated_by` | Padrão do módulo | Rastreabilidade |

* **Travas e Índices:** `UNIQUE (categoria_id, nome)`; índice em `(categoria_id)` e índice parcial `WHERE ativo = TRUE`.

---

##### 3. `catalogo_procedimentos`
* **Para que serve:** Pré-cadastro padronizado de consultas, exames e serviços (aproveitando campos já planejados em `ABBAC Cadastro 2026.xlsm` para futura Agenda Médica). Procedimentos genéricos que atendem múltiplas áreas (ex.: `CONSULTA`, `TRATAMENTO DE UNHA ENCRAVADA`) ficam cadastrados **uma única vez** com `subcategoria_id = NULL` e são combinados com a especialidade no momento de precificar — evitando duplicação artificial de nomes (como criar `CONSULTA CARDIOLOGIA`, `CONSULTA OFTALMOLOGIA`, `CONSULTA JURIDICA` etc.).
* **Visibilidade:** Misto (nome e preparo podem ir ao guia; duração auxilia a futura agenda).
* **Relacionamento:** Opcionalmente vinculado a 1 Subcategoria (`subcategoria_id -> subcategorias(id)`), apenas como etiqueta de organização do catálogo (**jamais** como trava rígida que proíba combinar um procedimento com outras especialidades em `parceiros_precos_beneficios`).

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Identificador único do procedimento |
| `subcategoria_id` | `BIGINT` | Opcional `REFERENCES subcategorias(id)` | Especialidade associada (opcional para itens genéricos) |
| `nome` | `VARCHAR(160)` | `NOT NULL` | Nome padronizado do procedimento/exame/serviço |
| `duracao_padrao_min` | `INTEGER` | Opcional (`CHECK > 0`) | Duração média em minutos (preparado para futura Agenda Médica) |
| `preparo_necessario` | `TEXT` | Opcional | Instruções de preparo ao paciente (ex.: jejum de 8h) |
| `tags_requisito` | `JSONB` | Opcional | Etiquetas de equipamentos/recursos exigidos da sala/consultório (ex.: `["ULTRASSOM"]`) para cruzamento com `consultorios.tags_capacidade` na futura Agenda Médica |
| `ativo` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Indica se o procedimento está ativo |
| *Auditoria* | `created_at`, `updated_at`, `created_by`, `updated_by` | Padrão do módulo | Rastreabilidade |

* **Travas e Índices:** `UNIQUE NULLS NOT DISTINCT (subcategoria_id, nome)`; índice trigrama (`GIN gin_trgm_ops`) em `nome` para busca rápida por texto.

---

##### 4. `profissionais`
* **Para que serve:** Cadastro único de pessoas físicas que atendem (médicos, dentistas, psicólogos, fisioterapeutas, advogados), evitando duplicar o profissional quando ele atende em várias clínicas.
* **Visibilidade:** Misto — **Nome e Conselho (CRM/CRO/etc.) são públicos**; **CPF, endereço pessoal e telefones pessoais são estritamente internos (LGPD)**.
* **Relacionamento:** Pode ter várias especialidades (`profissionais_subcategorias`) e atender em vários parceiros/locais (`parceiros_profissionais`), além de poder ser titular de um cadastro de Parceiro PF (`parceiros.profissional_titular_id`).

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Identificador único do profissional |
| `nome` | `VARCHAR(150)` | `NOT NULL` | Nome completo do profissional |
| `cpf` | `VARCHAR(11)` | Opcional `UNIQUE` | CPF validado (11 dígitos) — uso interno/LGPD |
| `conselho_tipo` | `VARCHAR(20)` | Opcional | Sigla do conselho de classe (`CRM`, `CRO`, `CRP`, `CREFITO`, `CRN`, `OAB`, etc.) |
| `conselho_numero` | `VARCHAR(30)` | Opcional | Número do registro no conselho profissional |
| `conselho_uf` | `CHAR(2)` | Opcional | UF do conselho profissional (ex.: `PR`, `SP`) |
| `endereco_pessoal` | `VARCHAR(200)` | Opcional | Endereço particular do profissional (**interno/sigiloso — nunca exibir no guia**) |
| `cep_pessoal` | `VARCHAR(8)` | Opcional | CEP particular (**interno/sigiloso**) |
| `telefone_pessoal1` | `VARCHAR(20)` | Opcional | Telefone/celular pessoal principal (**interno/sigiloso**) |
| `telefone_pessoal2` | `VARCHAR(20)` | Opcional | Telefone/celular pessoal secundário (**interno/sigiloso**) |
| `email` | `VARCHAR(150)` | Opcional | E-mail de contato interno do profissional (formato original preservado) |
| `ativo` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Indica se o profissional está ativo na base |
| *Auditoria* | `created_at`, `updated_at`, `created_by`, `updated_by` | Padrão do módulo | Rastreabilidade |

* **Travas e Índices:** `UNIQUE (cpf)` (permite múltiplos `NULL`); `UNIQUE (conselho_tipo, conselho_numero, conselho_uf)` quando preenchidos; índice parcial `WHERE ativo = TRUE`; índice trigrama (`GIN gin_trgm_ops`) em `nome`.

---

##### 5. `profissionais_subcategorias`
* **Para que serve:** Liga um profissional às suas múltiplas especialidades (ex.: um médico que é *Clínico Geral* e *Cardiologista*).
* **Visibilidade:** Público no Guia.
* **Relacionamento:** Muitos-para-muitos entre `profissionais` e `subcategorias`.

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `profissional_id` | `BIGINT` | `NOT NULL REFERENCES profissionais(id) ON DELETE CASCADE` | Profissional vinculado |
| `subcategoria_id` | `BIGINT` | `NOT NULL REFERENCES subcategorias(id)` | Especialidade do profissional |
| *Auditoria* | `created_at`, `created_by` | Padrão ligação | Data e usuário que criou o vínculo |

* **Travas e Índices:** `PRIMARY KEY (profissional_id, subcategoria_id)`; **índice invertido** `idx_prof_subcat_subcat_prof ON profissionais_subcategorias (subcategoria_id, profissional_id)` (acelera a busca de todos os profissionais de uma especialidade).

---

##### 6. `convenios`
* **Para que serve:** Cadastro extensível dos convênios/faixas de atendimento praticados por parceiros e Clínicas Próprias (permite criar **N** convênios/faixas no futuro sem alterar a estrutura do banco).
* **Visibilidade:** Misto (controlado por `exibir_guia_publico` + Trava CRM do parceiro).
* **Relacionamento:** 1 Convênio é referenciado por vários itens em `parceiros_precos_beneficios` e `parceiros_precos_historico`.

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Identificador único do convênio |
| `codigo` | `VARCHAR(40)` | `NOT NULL UNIQUE` | Código interno fixo (ex.: `PARTICULAR`, `ASSOCIADO`, `PARCEIRO`, `PREFEITURA`) |
| `nome` | `VARCHAR(100)` | `NOT NULL UNIQUE` | Nome de exibição na tela e relatórios (ex.: `PRECO ASSOCIADO`, `ENCAMINHAMENTO PREFEITURA`) |
| `descricao` | `TEXT` | Opcional | Explicação de quando esse convênio/faixa se aplica |
| `uso_exclusivo_unidade_propria` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Quando `TRUE`, aparece por padrão apenas nas Clínicas Próprias (`UNIDADE_PROPRIA`) |
| `exibir_guia_publico` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Indica se esta faixa pode aparecer no guia público (sempre respeitando a Trava Dupla CRM do parceiro) |
| `ordem` | `INTEGER` | `NOT NULL DEFAULT 100` | Ordem de exibição das colunas/linhas na grade de preços (`10, 20, 30...`) |
| `ativo` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Indica se o convênio está ativo |
| *Auditoria* | `created_at`, `updated_at`, `created_by`, `updated_by` | Padrão do módulo | Rastreabilidade |

* **Seed Inicial Obrigatório:** `PARTICULAR` (ordem 10, geral), `ASSOCIADO` (ordem 20, geral), `PARCEIRO` (ordem 30, exclusivo unidade própria), `PREFEITURA` (ordem 40, exclusivo unidade própria). *(Nota operacional: os convênios são **acordos de desconto para clientes/públicos de locais específicos** — não existe faturamento pós-pago; o cliente continua pagando **na hora do atendimento**, apenas com um valor diferenciado do Particular, motivo pelo qual se cadastram tabelas específicas de preço e repasse por `convenio_id`.)*
* **Travas e Índices:** `UNIQUE (codigo)`, `UNIQUE (nome)`; índice em `(ativo, ordem)`.

---

##### 7. `parceiros`
* **Para que serve:** Ficha principal do convênio/estabelecimento (Empresa PJ, Profissional Autônomo PF ou Clínica Própria da Associação). Centraliza regras de autorização, travas CRM de privacidade de preços e datas de revisão semestral.
* **Visibilidade:** Misto (`nome_fantasia`, `exige_autorizacao` e `observacoes_atendimento` são públicos; `observacoes_internas` e controles contratuais são internos).
* **Relacionamento:** 1 Parceiro possui vários Locais (`parceiros_locais`), Especialidades Gerais (`parceiros_subcategorias`), Profissionais (`parceiros_profissionais`), Contatos (`parceiros_contatos`), Documentos (`parceiros_documentos`), Preços (`parceiros_precos_beneficios`) e Destaques (`parceiros_destaques`).

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Identificador único do parceiro |
| `tipo_parceiro` | `tipo_parceiro_enum` | `NOT NULL` | `ESTABELECIMENTO_PJ`, `PROFISSIONAL_PF` ou `UNIDADE_PROPRIA` |
| `unidade_propria_id` | `INTEGER` *(mesmo tipo exato de `unidades.id`)* | Opcional `REFERENCES unidades(id)` | Obrigatório quando `tipo_parceiro = 'UNIDADE_PROPRIA'` (liga à Matriz/Filial da Associação) |
| `profissional_titular_id` | `BIGINT` | Opcional `REFERENCES profissionais(id)` | Obrigatório quando `tipo_parceiro = 'PROFISSIONAL_PF'` (liga ao cadastro pessoal do autônomo) |
| `cpf_cnpj` | `VARCHAR(14)` | Opcional `UNIQUE` | CPF (11) ou CNPJ (14) validado (somente dígitos; impede parceiro duplicado mantendo múltiplos `NULL` permitidos no PostgreSQL) |
| `razao_social` | `VARCHAR(160)` | Opcional | Razão social da empresa ou nome civil |
| `nome_fantasia` | `VARCHAR(160)` | `NOT NULL` | Nome de divulgação no guia e no livreto (ex.: `CLINICA VIDA` ou `CONSULTORIO DR. JOAO SILVA`) |
| `exige_autorizacao` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Indica se o associado precisa retirar guia/autorização prévia antes do atendimento |
| `observacoes_atendimento` | `TEXT` | Opcional | Orientações públicas ao associado (ex.: *"Apresentar carteirinha e documento com foto"*) |
| `observacoes_internas` | `TEXT` | Opcional | Anotações sigilosas da equipe da associação (**nunca exibir no guia**) |
| `bloqueio_divulgacao_valores` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | **Trava CRM (Nível 1):** impede divulgação de preços/descontos no guia público (**somente `ADMINISTRADOR` pode alterar**) |
| `exibir_valores_guia_publico` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | **Trava CRM (Nível 2):** liga/desliga exibição de preços no guia (só pode ser `TRUE` se `bloqueio_divulgacao_valores = FALSE`) |
| `lgpd_aceito_em` | `TIMESTAMPTZ` | Opcional | Data/hora em que o parceiro assinou o termo LGPD |
| `status_credenciamento` | `VARCHAR(20)` (`ENUM`) | `NOT NULL DEFAULT 'PRE_CADASTRO'` | `PRE_CADASTRO` (nasce invisível no guia/atendimento até assinar Contrato + Termo LGPD), `ATIVO` (contrato assinado confirmado) ou `INATIVO` |
| `contrato_assinado_em` | `TIMESTAMPTZ` | Opcional | Data/hora em que a assinatura do contrato de credenciamento foi confirmada |
| `ativado_por_usuario_id` | `BIGINT` | Opcional `REFERENCES usuarios(id)` | Usuário responsável por confirmar a assinatura e ativar o parceiro no sistema |
| `cadastro_atualizado_em` | `TIMESTAMPTZ` | Opcional | Última conferência dos dados cadastrais (gera alerta de revisão a cada 6 meses) |
| `precos_atualizados_em` | `TIMESTAMPTZ` | Opcional | Última conferência da tabela de preços/descontos (gera alerta a cada 6 meses) |
| `ativo` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Sincronizado com `status_credenciamento = 'ATIVO'` (`FALSE` em `PRE_CADASTRO` e `INATIVO`, garantindo invisibilidade até assinatura) |
| *Auditoria* | `created_at`, `updated_at`, `created_by`, `updated_by` | Padrão do módulo | Rastreabilidade |

* **Travas e Índices:**
  * `UNIQUE (cpf_cnpj)` *(bloqueia cadastro duplicado do mesmo CPF/CNPJ de parceiro)*;
  * `CHECK (NOT exibir_valores_guia_publico OR NOT bloqueio_divulgacao_valores)` (Trava Dupla CRM);
  * `CHECK ((tipo_parceiro <> 'UNIDADE_PROPRIA') OR unidade_propria_id IS NOT NULL)`;
  * `CHECK ((tipo_parceiro <> 'PROFISSIONAL_PF') OR profissional_titular_id IS NOT NULL)`;
  * Índices: **`(status_credenciamento, nome_fantasia)`** (acelera filtros de `PRE_CADASTRO`, `ATIVO` e `INATIVO`), parcial `WHERE ativo = TRUE`, trigrama (`GIN gin_trgm_ops`) em `nome_fantasia`, e índices dedicados em `cadastro_atualizado_em` e `precos_atualizados_em` (alertas semestrais).

---

##### 8. `parceiros_subcategorias`
* **Para que serve:** Especialidades/ramos **gerais da rede** — valem automaticamente para **todos** os endereços (`parceiros_locais`) daquele parceiro (ideal para redes com várias filiais que oferecem os mesmos serviços).
* **Visibilidade:** Público no Guia.
* **Relacionamento:** Muitos-para-muitos entre `parceiros` e `subcategorias`.

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `parceiro_id` | `BIGINT` | `NOT NULL REFERENCES parceiros(id) ON DELETE CASCADE` | Parceiro dono das especialidades gerais |
| `subcategoria_id` | `BIGINT` | `NOT NULL REFERENCES subcategorias(id)` | Especialidade válida para todos os endereços do parceiro |
| *Auditoria* | `created_at`, `created_by` | Padrão ligação | Data e usuário que criou o vínculo |

* **Travas e Índices:** `PRIMARY KEY (parceiro_id, subcategoria_id)`; **índice invertido** `idx_parceiros_subcat_subcat_parceiro ON parceiros_subcategorias (subcategoria_id, parceiro_id)`.

---

##### 9. `parceiros_locais`
* **Para que serve:** Endereços físicos / filiais públicas onde o parceiro atende, com telefones da recepção, horários, redes sociais autorizadas pela LGPD e coordenadas de mapa.
* **Visibilidade:** Público no Guia *(redes sociais só são exibidas se a respectiva flag `permite_divulgar_*` for `TRUE`)*.
* **Relacionamento:** **1 Parceiro possui vários Locais** — cada local aponta para o seu parceiro via `parceiro_id`.

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Identificador único do local/filial |
| `parceiro_id` | `BIGINT` | `NOT NULL REFERENCES parceiros(id) ON DELETE CASCADE` | Parceiro ao qual este endereço pertence |
| `nome_local` | `VARCHAR(120)` | Opcional | Nome identificador da unidade/filial (ex.: `FILIAL CENTRO`, `MATRIZ`, `UNIDADE BATEL`) |
| `endereco` | `VARCHAR(150)` | `NOT NULL` | Logradouro (rua, avenida) |
| `end_numero` | `VARCHAR(20)` | Opcional | Número do imóvel |
| `complemento` | `VARCHAR(100)` | Opcional | Sala, andar, bloco, referência |
| `bairro` | `VARCHAR(100)` | Opcional | Bairro |
| `cidade` | `VARCHAR(100)` | `NOT NULL` | Cidade de atendimento |
| `estado` | `CHAR(2)` | `NOT NULL` | UF (2 letras) |
| `cep` | `VARCHAR(8)` | Opcional | CEP (8 dígitos) |
| `telefone_publico1` | `VARCHAR(20)` | Opcional | Telefone público principal da recepção |
| `telefone_publico1_whatsapp` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Indica se o telefone 1 atende WhatsApp |
| `telefone_publico2` | `VARCHAR(20)` | Opcional | Telefone público secundário |
| `telefone_publico2_whatsapp` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Indica se o telefone 2 atende WhatsApp |
| `email_publico` | `VARCHAR(150)` | Opcional | E-mail público para agendamento/contato (formato original) |
| `instagram` | `VARCHAR(120)` | Opcional | Perfil do Instagram (formato original) |
| `permite_divulgar_instagram` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Consentimento LGPD (`LGPD.pdf`) para exibir Instagram no guia |
| `facebook` | `VARCHAR(150)` | Opcional | Página do Facebook (formato original) |
| `permite_divulgar_facebook` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Consentimento LGPD para exibir Facebook no guia |
| `whatsapp_divulgacao` | `VARCHAR(20)` | Opcional | Número de WhatsApp específico para divulgação no guia |
| `permite_divulgar_whatsapp` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Consentimento LGPD para exibir WhatsApp de divulgação no guia |
| `horario_funcionamento_texto` | `VARCHAR(250)` | Opcional | Horário legível ao público (ex.: `SEG A SEX 08H AS 18H`) |
| `horario_funcionamento_json` | `JSONB` | Opcional | Horário estruturado para futuro filtro *"Aberto agora"* |
| `latitude` | `NUMERIC(10, 7)` | Opcional | Latitude para futura busca por proximidade no mapa |
| `longitude` | `NUMERIC(10, 7)` | Opcional | Longitude para futura busca por proximidade no mapa |
| `google_maps_url` | `TEXT` | Opcional | Link direto do Google Maps (formato original) |
| `ativo` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Indica se a filial está ativa |
| *Auditoria* | `created_at`, `updated_at`, `created_by`, `updated_by` | Padrão do módulo | Rastreabilidade |

* **Travas e Índices:** Índice em `(parceiro_id)`, índice em `(estado, cidade, bairro)`, índice parcial `WHERE ativo = TRUE`, e índice parcial `(latitude, longitude) WHERE latitude IS NOT NULL AND longitude IS NOT NULL`.

---

##### 10. `parceiros_locais_subcategorias`
* **Para que serve:** Especialidades/ramos **exclusivos de uma filial específica**, permitindo que filiais da mesma empresa atendam especialidades completamente diferentes (ex.: Filial A só *Cardiologia*; Filial B só *Odontologia*).
* **Visibilidade:** Público no Guia.
* **Relacionamento:** Muitos-para-muitos entre `parceiros_locais` e `subcategorias`.

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `local_id` | `BIGINT` | `NOT NULL REFERENCES parceiros_locais(id) ON DELETE CASCADE` | Filial/endereço específico |
| `subcategoria_id` | `BIGINT` | `NOT NULL REFERENCES subcategorias(id)` | Especialidade oferecida exclusivamente nesta filial |
| *Auditoria* | `created_at`, `created_by` | Padrão ligação | Data e usuário que criou o vínculo |

* **Travas e Índices:** `PRIMARY KEY (local_id, subcategoria_id)`; **índice invertido** `idx_parceiros_locais_subcat_subcat_local ON parceiros_locais_subcategorias (subcategoria_id, local_id)`.

---

##### 11. `parceiros_profissionais`
* **Para que serve:** "Lista de escala" **opcional** que liga profissionais aos parceiros (e, opcionalmente, a uma filial específica), permitindo que um profissional atenda em vários estabelecimentos e preservando o histórico quando ele sai (`ativo = FALSE`).
* **Visibilidade:** Público no Guia *(exibe apenas vínculos com `ativo = TRUE`)*.
* **Relacionamento:** Muitos-para-muitos entre `parceiros` (+ `parceiros_locais` opcional) e `profissionais`.

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Identificador único do vínculo de atendimento |
| `parceiro_id` | `BIGINT` | `NOT NULL REFERENCES parceiros(id) ON DELETE CASCADE` | Parceiro/clínica onde o profissional atende |
| `local_id` | `BIGINT` | Opcional `REFERENCES parceiros_locais(id) ON DELETE CASCADE` | Se `NULL`, atende em **todas** as unidades do parceiro; se preenchido, atende **apenas nesta filial** |
| `profissional_id` | `BIGINT` | `NOT NULL REFERENCES profissionais(id)` | Profissional vinculado |
| `ativo` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | `FALSE` desativa o médico naquela clínica/filial sem apagar histórico |
| *Auditoria* | `created_at`, `updated_at`, `created_by`, `updated_by` | Padrão do módulo | Rastreabilidade |

* **Travas e Índices:**
  * `UNIQUE NULLS NOT DISTINCT (parceiro_id, local_id, profissional_id)` (evita duplicar o mesmo médico na mesma clínica/filial, inclusive quando `local_id IS NULL`);
  * Índices: `(parceiro_id, profissional_id) WHERE ativo = TRUE`, `(local_id, profissional_id) WHERE ativo = TRUE AND local_id IS NOT NULL`, e **índice invertido** `idx_parceiros_prof_prof_parceiro ON parceiros_profissionais (profissional_id, parceiro_id) WHERE ativo = TRUE`.

---

##### 12. `parceiros_contatos`
* **Para que serve:** Contatos **internos/particulares** do parceiro (secretária, gerente, financeiro, comercial), seguindo o mesmo padrão de `clientes_pj_contatos`. Pode valer para toda a rede (`abrange_todos_locais = TRUE`) ou para filiais específicas (`abrange_todos_locais = FALSE` + tabela `13`).
* **Visibilidade:** **Estritamente Interno / Sigiloso (nunca exibir no guia público)**.
* **Relacionamento:** Pertence a 1 Parceiro (`parceiro_id -> parceiros(id)`); quando `abrange_todos_locais = FALSE`, liga-se a 1 ou N locais em `parceiros_contatos_locais`.

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Identificador único do contato interno |
| `parceiro_id` | `BIGINT` | `NOT NULL REFERENCES parceiros(id) ON DELETE CASCADE` | Parceiro ao qual o contato pertence |
| `abrange_todos_locais` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | `TRUE` = responsável por **todas** as unidades da rede; `FALSE` = responsável apenas pelos locais marcados em `parceiros_contatos_locais` |
| `nome` | `VARCHAR(120)` | `NOT NULL` | Nome da pessoa de contato |
| `telefone` | `VARCHAR(20)` | Opcional | Telefone/celular interno do contato |
| `telefone_whatsapp` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Indica se o telefone atende WhatsApp |
| `cargo` | `VARCHAR(80)` | Opcional | Cargo (ex.: `GERENTE REGIONAL`, `SECRETARIA`, `PROPRIETARIO`) |
| `setor` | `VARCHAR(80)` | Opcional | Setor (ex.: `FINANCEIRO`, `RECEPCAO`, `COMERCIAL`) |
| `email` | `VARCHAR(150)` | Opcional | E-mail interno do contato (formato original) |
| `email_invalido_bounce` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Sinalizado automaticamente pelo webhook quando o e-mail retorna como inexistente |
| `email_bounce_em` | `TIMESTAMPTZ` | Opcional | Data/hora do último bounce permanente detectado |
| `email_bounce_motivo` | `TEXT` | Opcional | Motivo retornado pelo provedor de e-mail |
| `observacoes` | `TEXT` | Opcional | Notas sobre horário preferencial de contato, assuntos que resolve, etc. |
| `ativo` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Indica se o contato ainda trabalha no parceiro |
| *Auditoria* | `created_at`, `updated_at`, `created_by`, `updated_by` | Padrão do módulo | Rastreabilidade |

* **Travas e Índices:** Índice em `(parceiro_id) WHERE ativo = TRUE`.

---

##### 13. `parceiros_contatos_locais`
* **Para que serve:** Liga um contato interno específico (`abrange_todos_locais = FALSE`) a **1 ou N filiais** (ex.: secretária de uma unidade ou gerente regional que responde por 3 unidades).
* **Visibilidade:** **Estritamente Interno / Sigiloso**.
* **Relacionamento:** Muitos-para-muitos entre `parceiros_contatos` e `parceiros_locais`.

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `contato_id` | `BIGINT` | `NOT NULL REFERENCES parceiros_contatos(id) ON DELETE CASCADE` | Contato interno |
| `local_id` | `BIGINT` | `NOT NULL REFERENCES parceiros_locais(id) ON DELETE CASCADE` | Filial sob responsabilidade deste contato |
| *Auditoria* | `created_at`, `created_by` | Padrão ligação | Data e usuário que criou o vínculo |

* **Travas e Índices:** `PRIMARY KEY (contato_id, local_id)`; índice invertido em `(local_id, contato_id)` para listar rapidamente os contatos internos de uma filial específica.

---

##### 14. `parceiros_documentos`
* **Para que serve:** Guarda os metadados e chaves de acesso no Storage em nuvem dos anexos do parceiro (contrato, termo LGPD assinado, tabela de preços em PDF, logomarca, banner), seguindo o mesmo padrão de segurança de `documentos_adesao` (item 1.16).
* **Visibilidade:** Misto (`LOGOMARCA` e `BANNER_PATROCINIO` podem ir ao guia; contratos, termos LGPD e tabelas internas são restritos).
* **Relacionamento:** Pertence a 1 Parceiro (`parceiro_id -> parceiros(id)`).

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Identificador único do anexo |
| `parceiro_id` | `BIGINT` | `NOT NULL REFERENCES parceiros(id) ON DELETE CASCADE` | Parceiro dono do documento |
| `tipo_documento_id` | `BIGINT` | `NOT NULL REFERENCES tipos_documento(id)` | Tipo do documento cadastrado na tabela global `tipos_documento` (escopo Parceiro/Todos) |
| `nome_arquivo` | `VARCHAR(255)` | `NOT NULL` | Nome original do arquivo enviado |
| `mime_type` | `VARCHAR(100)` | `NOT NULL` | Tipo validado por assinatura binária (*Magic Bytes*) |
| `tamanho_bytes` | `BIGINT` | `NOT NULL CHECK (tamanho_bytes > 0)` | Tamanho do arquivo em bytes |
| `storage_bucket` | `storage_bucket_enum` | `NOT NULL DEFAULT 'PRIVATE_DOCS'` | Cofre lógico onde o arquivo mora: `PUBLIC_MEDIA` (logomarca/banner liberados no guia) ou `PRIVATE_DOCS` (contrato, termo LGPD e tabela interna — 100% bloqueado ao público) |
| `storage_key` | `VARCHAR(500)` | `NOT NULL UNIQUE` | Chave opaca/UUID no Storage externo isolado (nunca `BYTEA` no banco) |
| `sha256_hash` | `CHAR(64)` | `NOT NULL` | Assinatura de integridade SHA-256 do arquivo (calculada após compressão/sanitização) |
| `observacao` | `TEXT` | Opcional | Descrição livre do documento |
| `ativo` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Exclusão lógica (*soft delete*): `FALSE` oculta anexo inativado preservando trilha forense e `sha256_hash` |
| `deleted_at` | `TIMESTAMPTZ` | Opcional | Data/hora exata da inativação/substituição (obrigatório se `ativo = FALSE`) |
| `deleted_by` | `BIGINT` | Opcional `REFERENCES usuarios(id)` | Usuário responsável pela inativação/substituição do anexo |
| `motivo_exclusao` | `TEXT` | Opcional | Motivo da inativação/substituição (ex.: novo contrato ou tabela atualizada) |
| *Auditoria* | `created_at`, `updated_at`, `created_by`, `updated_by` | Padrão do módulo | Data e usuário do upload e de eventual inativação |

* **Travas e Índices:** `UNIQUE (storage_key)`; `CHECK (ativo = TRUE OR deleted_at IS NOT NULL)`; índice parcial em **`(parceiro_id, tipo_documento_id) WHERE ativo = TRUE`**.

---

##### 15. `tipos_documento` *(Unificada para Parceiros, Clientes PF e Clientes PJ — Especificação Fechada no Bloco 6)*
* **Para que serve:** Cadastro **único e extensível** dos tipos de documento gerados pelo sistema ou anexados em todo o sistema (**Parceiros**, **Clientes PF** e **Clientes PJ**), gerenciado por padrão **exclusivamente pelo `ADMINISTRADOR_MASTER`**.
* **Visibilidade:** Misto (controlado por `permite_guia_publico` para anexos de parceiros).
* **Relacionamento:** Referenciado por `parceiros_documentos.tipo_documento_id`, `documentos_adesao.tipo_documento_id` e `documentos_emitidos.tipo_documento_id`.

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Identificador único interno do tipo de documento |
| `public_id` | `UUID` | `NOT NULL DEFAULT gen_random_uuid() UNIQUE` | Código aleatório seguro para URLs/API |
| `codigo` | `VARCHAR(100)` | `NOT NULL UNIQUE` | Código interno gerado automaticamente do `nome` (maiúsculas, sem acentos/cedilha, espaços $\to$ `_`) |
| `nome` | `VARCHAR(100)` | `NOT NULL UNIQUE` | Nome de exibição na tela (ordenado alfabeticamente) |
| `descricao` | `TEXT` | Opcional | Orientação de uso desse tipo de documento |
| `aplica_cliente_pf` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Disponível para Clientes PF |
| `aplica_cliente_pj` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Disponível para Clientes PJ |
| `aplica_parceiro` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Disponível para Parceiros da Rede Credenciada |
| `eh_gerado_pelo_sistema` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | `TRUE` = documento oficial gerado/numerado (`documentos_emitidos`); `FALSE` = anexo externo (CNH, etc.) |
| `permite_guia_publico` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | `TRUE` apenas para anexos de parceiro exibidos no guia público (`LOGOMARCA`, `BANNER_PATROCINIO`) |
| `ativo` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Indica se o tipo está ativo para novos usos |
| *Auditoria* | `created_at`, `updated_at`, `created_by`, `updated_by` | Padrão do módulo | Rastreabilidade |

* **Seed Inicial Obrigatório:** Tipos de Parceiro (`CONTRATO_CREDENCIAMENTO`, `TERMO_LGPD`, `TABELA_PRECOS_PDF`, `LOGOMARCA` [`permite_guia_publico = TRUE`], `BANNER_PATROCINIO` [`TRUE`]) + Tipos de Clientes PF/PJ (`FICHA_ADESAO`, `CONTRATO_ADESAO`, `FORMULARIO_ALTERACAO_DEPENDENTE`, `TERMO_CANCELAMENTO`, `TERMO_REATIVACAO`, `CONTRATO_RENEGOCIACAO`, `DOCUMENTO_PESSOAL_CNH_CPF`, `COMPROVANTE_RESIDENCIA`, `OUTRO`).
* **Travas e Índices:** `UNIQUE (codigo)`, `UNIQUE (nome)`, `CHECK (aplica_cliente_pf OR aplica_cliente_pj OR aplica_parceiro)`; índice em `(ativo, nome)` (ordenação alfabética natural).

---

##### 16. `parceiros_precos_beneficios`
* **Para que serve:** Caderno de preços e descontos do parceiro, estruturado por **Convênio (`convenio_id`)** — suportando tanto 2 faixas padrão para credenciados (*Particular* e *Associado*) quanto **N convênios** para Clínicas Próprias (*Particular*, *Associado*, *Parceiro*, *Prefeitura*, etc.). Permite preço geral para toda a rede (`local_id IS NULL`) ou preço específico por unidade (`local_id` preenchido), podendo variar também por médico ou procedimento.
* **Visibilidade:** Controlado pela **Trava Dupla CRM** de `parceiros` + flag `exibir_guia_publico` de `convenios`.
* **Relacionamento:** Pertence a 1 Parceiro (`parceiro_id`) e a 1 Convênio (`convenio_id`), com vínculos opcionais a `parceiros_locais`, `profissionais`, `subcategorias` e `catalogo_procedimentos`.

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Identificador único da regra de preço/desconto |
| `parceiro_id` | `BIGINT` | `NOT NULL REFERENCES parceiros(id) ON DELETE CASCADE` | Parceiro dono do caderno de preços |
| `convenio_id` | `BIGINT` | `NOT NULL REFERENCES convenios(id)` | Qual convênio/faixa este valor representa (*Particular*, *Associado*, *Parceiro*, *Prefeitura*, etc.) |
| `local_id` | `BIGINT` | Opcional `REFERENCES parceiros_locais(id) ON DELETE CASCADE` | **Escada Anti-Empate:** se `NULL`, vale para **todas as unidades** da rede (Degrau 1 — exige `profissional_id IS NULL`); se preenchido, vale **apenas para esta unidade** (Degrau 2 ou Degrau 3) |
| `profissional_id` | `BIGINT` | Opcional `REFERENCES profissionais(id)` | Permite diferenciar preço/desconto por profissional **dentro de um local específico** (Degrau 3 — exige `local_id IS NOT NULL` e vínculo ativo em `parceiros_profissionais`) |
| `subcategoria_id` | `BIGINT` | Opcional `REFERENCES subcategorias(id)` | Especialidade/ramo ao qual o benefício se aplica (filtrado no funil pelas especialidades ativas daquele parceiro/local) |
| `procedimento_id` | `BIGINT` | Opcional `REFERENCES catalogo_procedimentos(id)` | Procedimento/exame do catálogo (ex.: `CONSULTA` combinado com `subcategoria_id`, ou exame específico como `ECOCARDIOGRAMA`) |
| `tipo_precificacao` | `tipo_precificacao_enum` | `NOT NULL` | `VALOR_FIXO`, `PERCENTUAL_DESCONTO` ou `SOB_CONSULTA` |
| `valor` | `NUMERIC(12, 2)` | Opcional (`CHECK >= 0`) | Valor em reais (usado quando `tipo_precificacao = 'VALOR_FIXO'`) |
| `percentual_desconto` | `NUMERIC(5, 2)` | Opcional (`CHECK > 0 AND <= 100`) | Percentual de desconto (usado quando `tipo_precificacao = 'PERCENTUAL_DESCONTO'`) |
| `descricao_beneficio` | `VARCHAR(255)` | Opcional | Texto livre quando não há procedimento no catálogo (ex.: *"20% EM MEDICAMENTOS GENERICOS"*) |
| `regras_pagamento` | `VARCHAR(255)` | Opcional | Condições comerciais (ex.: *"SOMENTE NO PIX OU DINHEIRO"*, *"ATE 3X NO CARTAO"*) |
| `observacoes` | `TEXT` | Opcional | Observações complementares |
| `vigencia_inicio` | `DATE` | Opcional | Data a partir da qual o preço/desconto passou a valer |
| `tempo_estimado_min` | `SMALLINT` | Opcional (`CHECK > 0`) | Duração estimada do atendimento para organização da Agenda Médica nas Clínicas Próprias |
| `repasse_medico_tipo` | `tipo_repasse_enum` | Opcional | Tipo de repasse ao profissional (`PERCENTUAL` ou `VALOR_FIXO`) nas Clínicas Próprias |
| `repasse_medico_valor` | `NUMERIC(12, 2)` | Opcional (`CHECK >= 0`) | Valor ou percentual do repasse ao profissional (sempre pareado com `repasse_medico_tipo`) |
| `repasse_clinica_tipo` | `tipo_repasse_enum` | Opcional | Tipo de repasse/retenção da clínica (`PERCENTUAL` ou `VALOR_FIXO`) nas Clínicas Próprias |
| `repasse_clinica_valor` | `NUMERIC(12, 2)` | Opcional (`CHECK >= 0`) | Valor ou percentual retido pela clínica (sempre pareado com `repasse_clinica_tipo`) |
| `ativo` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Indica se o item de preço está vigente |
| *Auditoria* | `created_at`, `updated_at`, `created_by`, `updated_by` | Padrão do módulo | Rastreabilidade |

* **Travas e Índices:**
  * **Consistência de Preço e Repasses:** `CHECK ((tipo_precificacao = 'VALOR_FIXO' AND valor IS NOT NULL AND percentual_desconto IS NULL) OR (tipo_precificacao = 'PERCENTUAL_DESCONTO' AND percentual_desconto IS NOT NULL AND valor IS NULL) OR (tipo_precificacao = 'SOB_CONSULTA' AND valor IS NULL AND percentual_desconto IS NULL))`; `CHECK ((repasse_medico_tipo IS NULL) = (repasse_medico_valor IS NULL))`; `CHECK ((repasse_clinica_tipo IS NULL) = (repasse_clinica_valor IS NULL))`;
  * **Trava Anti-Empate (Profissional sempre exige Local):** `CHECK (profissional_id IS NULL OR local_id IS NOT NULL)` — elimina matematicamente qualquer empate entre "preço do profissional sem local" e "preço da filial sem profissional";
  * **Trava Anti-Linha Vazia ("Muda"):** `CHECK (procedimento_id IS NOT NULL OR subcategoria_id IS NOT NULL OR NULLIF(TRIM(descricao_beneficio), '') IS NOT NULL)` — impede cadastrar valor/desconto sem informar a que item/serviço se refere;
  * **Trava Anti-Duplicidade Ativa (PostgreSQL 15+):** `CREATE UNIQUE INDEX uq_parceiros_precos_ativo ON parceiros_precos_beneficios (parceiro_id, convenio_id, local_id, profissional_id, subcategoria_id, procedimento_id, COALESCE(NULLIF(TRIM(descricao_beneficio), ''), '')) NULLS NOT DISTINCT WHERE ativo = TRUE` — impede fisicamente duas regras ativas duplicadas para a mesma combinação;
  * **Validação no Backend (Funil):** Se `local_id` preenchido, confirmar que pertence ao `parceiro_id`; se `profissional_id` preenchido, confirmar vínculo ativo em `parceiros_profissionais` para aquele `parceiro_id` e `local_id` (ou vínculo geral de rede do profissional); se `subcategoria_id` preenchida, confirmar que pertence ao conjunto de especialidades ativas do parceiro/local;
  * Índices: `(parceiro_id, convenio_id) WHERE ativo = TRUE`, `(local_id, convenio_id) WHERE ativo = TRUE AND local_id IS NOT NULL`, `(procedimento_id) WHERE ativo = TRUE AND procedimento_id IS NOT NULL`, `(profissional_id) WHERE ativo = TRUE AND profissional_id IS NOT NULL`.

---

##### 17. `parceiros_precos_historico`
* **Para que serve:** Registro automático e imutável de todos os reajustes de preço ou desconto (além do log técnico em `auditoria_eventos`), facilitando auditoria comercial e histórico de negociações.
* **Visibilidade:** **Estritamente Interno**.
* **Relacionamento:** Vinculado ao item alterado (`preco_beneficio_id`), ao parceiro (`parceiro_id`) e ao convênio (`convenio_id`).

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Identificador único do registro de histórico |
| `preco_beneficio_id` | `BIGINT` | `NOT NULL REFERENCES parceiros_precos_beneficios(id) ON DELETE CASCADE` | Item de preço que sofreu reajuste |
| `parceiro_id` | `BIGINT` | `NOT NULL REFERENCES parceiros(id) ON DELETE CASCADE` | Parceiro correspondente (atalho para relatórios de histórico) |
| `convenio_id` | `BIGINT` | `NOT NULL REFERENCES convenios(id)` | Convênio/faixa afetado (*Particular*, *Associado*, *Prefeitura*, etc.) |
| `tipo_precificacao_anterior` | `tipo_precificacao_enum` | `NOT NULL` | Tipo anterior do preço |
| `tipo_precificacao_novo` | `tipo_precificacao_enum` | `NOT NULL` | Novo tipo do preço |
| `valor_anterior` | `NUMERIC(12, 2)` | Opcional | Valor monetário anterior |
| `valor_novo` | `NUMERIC(12, 2)` | Opcional | Novo valor monetário |
| `percentual_anterior` | `NUMERIC(5, 2)` | Opcional | Percentual de desconto anterior |
| `percentual_novo` | `NUMERIC(5, 2)` | Opcional | Novo percentual de desconto |
| `tempo_estimado_anterior` / `tempo_estimado_novo` | `SMALLINT` | Opcional | Duração estimada antes/depois do reajuste |
| `repasse_medico_tipo_anterior` / `repasse_medico_tipo_novo` | `tipo_repasse_enum` | Opcional | Tipo de repasse ao médico antes/depois |
| `repasse_medico_valor_anterior` / `repasse_medico_valor_novo` | `NUMERIC(12, 2)` | Opcional | Valor/% de repasse ao médico antes/depois |
| `repasse_clinica_tipo_anterior` / `repasse_clinica_tipo_novo` | `tipo_repasse_enum` | Opcional | Tipo de repasse da clínica antes/depois |
| `repasse_clinica_valor_anterior` / `repasse_clinica_valor_novo` | `NUMERIC(12, 2)` | Opcional | Valor/% de repasse da clínica antes/depois |
| `motivo` | `TEXT` | Opcional | Justificativa do reajuste (ex.: *"REAJUSTE ANUAL 2026"*) |
| `alterado_em` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Data/hora exata da alteração |
| `alterado_por_usuario_id` | `BIGINT` | `NOT NULL REFERENCES usuarios(id)` | Usuário responsável pela alteração |

* **Travas e Índices:** Índice em `(preco_beneficio_id, alterado_em DESC)` e `(parceiro_id, alterado_em DESC)`.

---

##### 18. `parceiros_planos_elegiveis` *(Preparada para o Futuro)*
* **Para que serve:** Permite restringir no futuro um parceiro ou um benefício específico apenas a associados que pagam determinados **planos da associação** (`planos`, ex.: *Básico*, *Bronze*, *Plus*) ou **benefícios adicionais** (`beneficios_adicionais`, ex.: *Cuidado Pet*, *Seguro Funeral*). **Quando não houver registros para um parceiro/benefício, qualquer associado de qualquer plano/unidade tem direito.**
  * **Atenção — Não confundir com `convenios` (obrigatório documentar no SQL via `COMMENT ON` e comentário inline):** `convenios` define a **faixa de preço no atendimento** (`PARTICULAR`, `ASSOCIADO`, `PARCEIRO`, `PREFEITURA`), usada em `parceiros_precos_beneficios`; já `planos` define o **pacote mensal contratado pelo associado no carnê**. Esta tabela (`parceiros_planos_elegiveis`) controla **quem tem acesso** (ex.: clínica veterinária liberada apenas para quem tem *Plano Plus* ou adicional *Cuidado Pet*).
* **Visibilidade:** Interno / Regra de filtro do Guia.
* **Relacionamento:** Liga `parceiros` (e opcionalmente `parceiros_precos_beneficios`) a `planos` e/ou `beneficios_adicionais`.

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Identificador único da regra de elegibilidade |
| `parceiro_id` | `BIGINT` | `NOT NULL REFERENCES parceiros(id) ON DELETE CASCADE` | Parceiro restrito |
| `preco_beneficio_id` | `BIGINT` | Opcional `REFERENCES parceiros_precos_beneficios(id) ON DELETE CASCADE` | Se `NULL`, aplica-se ao parceiro todo; se preenchido, apenas àquele benefício |
| `plano_id` | `BIGINT` | Opcional `REFERENCES planos(id)` | Plano mensal do associado na Associação (ex.: Básico, Plus — **não** é faixa de `convenios`) |
| `beneficio_adicional_id` | `BIGINT` | Opcional `REFERENCES beneficios_adicionais(id)` | Benefício adicional contratado pelo associado/dependente (ex.: Cuidado Pet, Seguro Funeral) |
| *Auditoria* | `created_at`, `created_by` | Padrão ligação | Data e usuário que configurou a regra |

* **Travas e Índices:** `CHECK (plano_id IS NOT NULL OR beneficio_adicional_id IS NOT NULL)`; índice em `(parceiro_id)` e `(preco_beneficio_id) WHERE preco_beneficio_id IS NOT NULL`.
* **Orientação Obrigatória para o Novo SQL (`02_schema_postgresql_moderno.sql`):** Inserir `COMMENT ON TABLE parceiros_planos_elegiveis`, `COMMENT ON COLUMN parceiros_planos_elegiveis.plano_id` e comentário inline explicando explicitamente a diferença entre `planos` (pacote mensal pago pelo associado) e `convenios` (faixa de preço praticada no atendimento).

---

##### 19. `parceiros_destaques`
* **Para que serve:** Gerencia parceiros, filiais, profissionais ou ofertas em destaque (editorial interno ou patrocinado) no guia online/app, com controle de vigência, escopo geográfico/categoria e ordem de exibição.
* **Visibilidade:** Público no Guia *(apenas registros ativos dentro de `data_inicio`..`data_fim`)*.
* **Relacionamento:** Liga-se a `parceiros` (obrigatório) e opcionalmente a `parceiros_locais`, `profissionais`, `parceiros_precos_beneficios` e `subcategorias`.

| Coluna | Tipo PostgreSQL | Obrigatório / Padrão | Significado / Comentário SQL |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Identificador único do destaque |
| `tipo_destaque` | `tipo_destaque_parceiro_enum` | `NOT NULL` | `EDITORIAL_INTERNO` ou `PATROCINADO` |
| `parceiro_id` | `BIGINT` | `NOT NULL REFERENCES parceiros(id) ON DELETE CASCADE` | Parceiro destacado |
| `local_id` | `BIGINT` | Opcional `REFERENCES parceiros_locais(id) ON DELETE CASCADE` | Se preenchido, destaca especificamente aquela filial da rede |
| `profissional_id` | `BIGINT` | Opcional `REFERENCES profissionais(id)` | Opcional para destacar um médico específico |
| `preco_beneficio_id` | `BIGINT` | Opcional `REFERENCES parceiros_precos_beneficios(id) ON DELETE SET NULL` | Opcional para vincular uma oferta específica (respeitando Trava CRM) |
| `subcategoria_id` | `BIGINT` | Opcional `REFERENCES subcategorias(id)` | Especialidade/ramo onde o destaque aparece (obrigatório nos escopos `CATEGORIA` e `CIDADE_CATEGORIA`) |
| `escopo` | `escopo_destaque_parceiro_enum` | `NOT NULL` | Onde o destaque aparece: `GERAL`, `CIDADE`, `CATEGORIA` ou `CIDADE_CATEGORIA` |
| `cidade` | `VARCHAR(100)` | Opcional | Cidade-alvo (obrigatória nos escopos `CIDADE` e `CIDADE_CATEGORIA`) |
| `estado` | `CHAR(2)` | Opcional | UF-alvo (obrigatória quando `cidade` informada) |
| `nivel_patrocinio` | `INTEGER` | `NOT NULL DEFAULT 0` | Peso/nível do patrocínio (quanto maior, maior prioridade na vitrine) |
| `texto_promocional` | `VARCHAR(255)` | Opcional | Chamada curta exibida no card de destaque |
| `banner_storage_key` | `VARCHAR(500)` | Opcional | Chave opaca UUID no cofre `PUBLIC_MEDIA` da imagem do banner |
| `banner_sha256` | `CHAR(64)` | Opcional | Assinatura de integridade SHA-256 do banner (`CHECK (banner_storage_key IS NULL OR banner_sha256 IS NOT NULL)`) |
| `ordem` | `INTEGER` | `NOT NULL DEFAULT 100` | Posição numérica de exibição para desempate dentro do mesmo escopo (`10, 20, 30...`) |
| `data_inicio` | `DATE` | `NOT NULL` | Início da vigência do destaque |
| `data_fim` | `DATE` | Opcional | Fim da vigência (`NULL` = sem data de término; se preenchido, `CHECK (data_fim >= data_inicio)`) |
| `ativo` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Permite pausar o destaque manualmente antes do fim da vigência |
| *Auditoria* | `created_at`, `updated_at`, `created_by`, `updated_by` | Padrão do módulo | Rastreabilidade |

* **Travas e Índices:** `CHECK (data_fim IS NULL OR data_fim >= data_inicio)`; `CHECK (banner_storage_key IS NULL OR banner_sha256 IS NOT NULL)`; índice em `(ativo, escopo, estado, cidade, subcategoria_id, nivel_patrocinio DESC, ordem ASC)` para montagem instantânea da vitrine do guia.

---

#### 1.25.4 Regras de Negócio Consolidadas do Módulo

1. **Múltiplas Especialidades e Independência:** Tanto a rede (`parceiros_subcategorias`), cada filial (`parceiros_locais_subcategorias`) quanto os profissionais (`profissionais_subcategorias`) podem possuir **múltiplas especialidades**, de forma independente (as especialidades da clínica ou filial **não restringem** as dos profissionais vinculados a ela).
2. **Regra da União (`UNION`) por Filial na Pesquisa, Guia e Livreto:** Toda busca por especialidade/ramo (no sistema, no guia online e na geração do livreto) deve avaliar cada filial ativa (`parceiros_locais`) retornando a **união sem duplicatas** entre:
   * **(a)** especialidades gerais do parceiro (`parceiros_subcategorias`);
   * **(b)** especialidades exclusivas daquela filial (`parceiros_locais_subcategorias`);
   * **(c)** especialidades dos profissionais ativos (`profissionais.ativo = TRUE`) vinculados de forma ativa (`parceiros_profissionais.ativo = TRUE`) àquela filial específica **ou** ao parceiro com `local_id IS NULL`.
   * *Resultado garantido:* uma filial que só oferece *Odontologia* nunca aparece numa busca de *Cardiologia*, mesmo que outra filial da mesma empresa ofereça *Cardiologia*.
3. **Escada Anti-Empate de 3 Degraus, Zero Duplicidade e Procedimentos Genéricos (`parceiros_precos_beneficios`):**
   * **Zero Empates (`CHECK (profissional_id IS NULL OR local_id IS NOT NULL)`):** É proibido cadastrar preço de profissional sem informar o `local_id`. A resolução de preço para um dado `convenio_id` segue uma hierarquia estrita em 3 degraus sem sobreposição lateral:
     1. **Degrau 3 (Mais específico — prevalece sempre):** `local_id` preenchido + `profissional_id` preenchido (exceção do profissional naquela filial);
     2. **Degrau 2:** `local_id` preenchido + `profissional_id IS NULL` (padrão da filial);
     3. **Degrau 1 (Mais genérico):** `local_id IS NULL` + `profissional_id IS NULL` (padrão geral da rede).
   * **Zero Duplicidade e Zero Linha Vazia:** Índice único parcial (`NULLS NOT DISTINCT WHERE ativo = TRUE`) bloqueia regras ativas duplicadas, e `CHECK` exige ao menos `procedimento_id`, `subcategoria_id` ou `descricao_beneficio`.
   * **Reuso de Procedimentos Genéricos:** Não exigir lista prévia de procedimentos por filial nem criar procedimentos duplicados por especialidade (ex.: manter um único `CONSULTA` em `catalogo_procedimentos` combinado com `subcategoria_id` no funil de preços).
4. **Trava Dupla CRM (Privacidade de Preços):** Nenhum preço ou desconto aparece no guia público a menos que: `parceiros.bloqueio_divulgacao_valores = FALSE` (alterável apenas por `ADMINISTRADOR`) **E** `parceiros.exibir_valores_guia_publico = TRUE` **E** `convenios.exibir_guia_publico = TRUE`.
5. **Revisão Semestral:** Painel/alerta automático sinaliza parceiros ativos cujas datas `cadastro_atualizado_em` ou `precos_atualizados_em` estejam nulas ou com mais de 6 meses. Cada data é atualizada **automaticamente** quando há alteração na respectiva área (cadastro/locais/contatos $\to$ `cadastro_atualizado_em`; preços/benefícios/PDF de tabela $\to$ `precos_atualizados_em`) e também **manualmente** via botão **"Confirmar como Conferido Hoje"** na ficha do parceiro (quando na conferência semestral não houve alteração).
6. **Segurança de Anexos:** `parceiros_documentos` e banners seguem integralmente a regra de validação de assinatura binária (*Magic Bytes*), Storage isolado sem execução e `sha256_hash` definida no item **1.16**.

---

#### 1.25.5 Regras de Tela e Experiência de Uso (UX)

* **Ficha Única (Mestre-Detalhe) com Botões `+`:** Todo o cadastro do parceiro acontece em uma **única tela** organizada em blocos logo abaixo dos dados principais, com botões **`+`** para adicionar especialidades, endereços (1º endereço já aberto), profissionais, contatos internos, preços/benefícios e documentos — sem obrigar o operador a navegar entre várias telas.
* **Cadastro Unificado para Profissional Autônomo (`PROFISSIONAL_PF`):** Ao escolher *"Profissional Autônomo (Consultório Próprio)"*, a mesma tela exibe o bloco de dados pessoais internos do profissional (ou permite selecionar um profissional já cadastrado) integrado aos dados públicos do consultório; ao salvar, o sistema grava e vincula `profissionais` + `parceiros` + `parceiros_locais` automaticamente.
* **Clareza de Alcance nas Especialidades:**
  * Bloco superior: **"Especialidades da Rede (valem para TODOS os endereços)"** — botão **`+ Adicionar para todos os endereços`**, com texto de apoio orientando a deixar vazio quando as filiais atendem especialidades diferentes.
  * Dentro de cada card de endereço: **"Especialidades exclusivas deste endereço"** — botão **`+ Adicionar só neste endereço`** (exibindo como lembrete visual eventuais especialidades herdadas da rede).
* **Clareza de Alcance nos Contatos Internos:** Ao clicar em `+ Adicionar contato interno`, o operador escolhe entre `(•) Responsável por todos os endereços` (`abrange_todos_locais = TRUE`) ou `( ) Responsável apenas por endereços específicos` (`abrange_todos_locais = FALSE`, abrindo caixas de seleção para marcar 1 ou N filiais).
* **Fluxo em Funil de Precificação (6 Passos — Zero Erros e Zero Empates):** Ao adicionar preços em `parceiros_precos_beneficios`, os seletores pesquisáveis (comboboxes) filtram em cascata no backend e na UI:
  1. **Parceiro** *(já selecionado na ficha)*;
  2. **Local (`local_id`):** *"Todos os Locais (Padrão da Rede)"* (`NULL`) ou uma filial específica daquele parceiro *(se o parceiro possuir apenas 1 local, pré-selecionar automaticamente)*;
  3. **Especialidade / Ramo (`subcategoria_id`, opcional):** lista apenas as especialidades ativas daquele parceiro/local (ou vazio para desconto geral da loja);
  4. **Profissional (`profissional_id`, opcional):** **habilitado somente quando um Local foi escolhido no Passo 2**, listando apenas profissionais ativos naquele local e especialidade *(com botão de conveniência **"Aplicar para todas as filiais onde este profissional atende"**, que grava 1 linha por filial onde o profissional atua sem gerar empates)*;
  5. **Procedimento (`procedimento_id`) ou Descrição Livre (`descricao_beneficio`):** caixa pesquisável do catálogo geral (reaproveitando itens genéricos como `CONSULTA` combinados à especialidade do Passo 3) ou descrição livre (ex.: farmácias/comércios);
  6. **Grade de Convênios e Preços (`convenio_id`):** na ficha de parceiros credenciados, exibe lado a lado as colunas padrão (**Particular** e **Associado**) para digitação rápida; nas Clínicas Próprias (`UNIDADE_PROPRIA`), exibe todos os convênios ativos (**Particular**, **Associado**, **Parceiro**, **Prefeitura** e futuros).

---

### 1.26 Nova Tabela `autorizacoes_financeiras_excecao` (Alçada de Superior — Presencial ou Remota)
* **Objetivo:** Controlar e auditar todas as liberações feitas pelo **Modal de Autorização de Superior** (presencial com senha do gerente ou remota via painel / código único de e-mail) quando um operador sem a respectiva chavinha ligada aciona uma rotina que permite aprovação de superior.
* **Operações Cobertas (`tipo_operacao`):** `PERDAO_DIVIDA_REATIVACAO`, `DESCONTO_RENEGOCIACAO`, **`DESCONTO_FATURA_PJ`**, **`LIQUIDACAO_COTA_UNICA_ATRASADA`**, **`CADASTRO_DEPENDENTE_SEM_CPF`**, `CORTESIA_ISENCAO_PARCELA`, `ABATIMENTO_MANUAL`, `CANCELAMENTO_COM_DEBITOS`, `ALTERACAO_DOC_NOME_POS_CONFIRMACAO`, `NEGOCIACAO_TAXAS_PJ`.
* **Estrutura Prevista:** `id`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `unidade_id` (`REFERENCES unidades(id)`), `solicitante_usuario_id` (`REFERENCES usuarios(id)`), `tipo_operacao`, `num_adesao` (`REFERENCES adesoes(numero)`), `valor_original NUMERIC(12,2)`, `valor_desconto_perdao NUMERIC(12,2)`, `motivo_solicitacao TEXT`, `modo_liberacao` (`SENHA_PRESENCIAL_GERENTE`, `CODIGO_UNICO_EMAIL`, `PAINEL_ADMIN`), `codigo_hash VARCHAR(255)` (hash irreversível do **código aleatório de 8 dígitos** de uso único e validade curta), `expira_em TIMESTAMPTZ`, `autorizador_usuario_id` (`REFERENCES usuarios(id)`), `status` (`PENDENTE`, `APROVADA`, `REJEITADA`, `EXPIRADA`, `UTILIZADA`), `autorizado_em TIMESTAMPTZ`, `utilizado_em TIMESTAMPTZ`, `created_at TIMESTAMPTZ`.

---

### 1.27 Nova Tabela `pagamentos_antecipados` ("Caderninho Digital" — Bloco 4, Especificação Fechada)
* **Objetivo:** Substituir definitivamente o controle manual em papel ("caderninho") para associados que pagam mensalidades futuras cujos carnês ainda não foram gerados (devido à trava da janela de renovação `janela_renovacao_carne_dias`, padrão `70` dias).
* **Colunas Fechadas de `pagamentos_antecipados`:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `num_adesao INTEGER NOT NULL REFERENCES adesoes(numero)`, `anomes_destino VARCHAR(4) NOT NULL`, `data_pagamento DATE NOT NULL CHECK (data_pagamento <= CURRENT_DATE)`, `valor_pago NUMERIC(12,2) NOT NULL CHECK (> 0)`, `forma_pagamento forma_pagamento_enum NOT NULL`, `unidade_recebimento_id INTEGER NOT NULL REFERENCES unidades(id)`, `recebido_por_usuario_id BIGINT NOT NULL REFERENCES usuarios(id)`, `status status_pagamento_antecipado_enum NOT NULL DEFAULT 'PENDENTE_COMPENSACAO'` (`PENDENTE_COMPENSACAO`, `APLICADO`, `ESTORNADO`), `parcela_aplicada_id BIGINT REFERENCES parcelas(id)`, `aplicado_em TIMESTAMPTZ`, **`estornado_em TIMESTAMPTZ`**, **`estornado_por_usuario_id BIGINT REFERENCES usuarios(id)`**, **`motivo_estorno TEXT`**, `observacoes TEXT`, `created_at`, `updated_at`, `created_by`, `updated_by`.
* **Trava:** Índice único parcial `(num_adesao, anomes_destino) WHERE status IN ('PENDENTE_COMPENSACAO', 'APLICADO')` impedindo recebimento duplicado da mesma competência futura.
* **Regras de Negócio (Trava Obrigatória no Backend):**
  * O pagamento entra imediatamente no **Resumo de Recebimentos** da data real em que o dinheiro entrou, com status **`PENDENTE_COMPENSACAO`**;
  * **Compensação Automática e Atômica na Geração de Carnês + Cota Única Antecipada (obrigatório travar na mesma transação do backend):** Toda rotina de geração de carnê PF varre `pagamentos_antecipados WHERE num_adesao = X AND status = 'PENDENTE_COMPENSACAO'` com bloqueio transacional (`FOR UPDATE`) e já liquida automaticamente as parcelas correspondentes assim que nascem (`situacao_parcela = 'PAGA'`, `origem_liquidacao = 'PAGAMENTO_ANTECIPADO'`, vinculada em `parcela_aplicada_id` e marcando `status = 'APLICADO'`), **quitando integralmente aquela competência pelo valor pago na época (sem cobrar diferença mesmo se o plano tiver reajustado)**, sem duplicar no caixa e **sem ir para a remessa bancária CNAB `'01'`**. **Regra especial da Cota Única Antecipada (`'YY99'`):** se o associado já quitou antecipadamente a `COTA_UNICA_ANUAL` do ciclo que está sendo gerado, o sistema gera o registro do carnê e suas 13 parcelas no banco já 100% quitadas em cascata (`QUITADA_POR_UNICA`), **NÃO imprime lâminas do carnê em `PDF_CARNES_PF`** e **emite somente as Carteirinhas (`PDF_CARTEIRINHAS`)** (e etiqueta se aplicável)!
  * **Destaque na Montagem e Envio para Unidades:** Lâminas já pagas recebem marcação/aviso na montagem do carnê e destaque na **Listagem/Protocolo de Envio de Carnês por Unidade**.

---

### 1.28 Padronização da Planilha de Liquidação em Lote (`.xlsx` / `.csv`)
* **Layout Oficial Definido (com botão *"Baixar Planilha Modelo"* na tela):**
  1. `DATA_PAGAMENTO` *(obrigatório — `DD/MM/AAAA`, travado contra data futura)*
  2. `IDENTIFICADOR` *(obrigatório — aceita `Nosso Número`, `Código de Barras` 44 dígitos ou `Adesão+AnoMês`)*
  3. `VALOR_PAGO` *(obrigatório — decimal)*
  4. `VALOR_COMPENSACAO` *(opcional — default `0,00`)*
  5. `FORMA_PAGAMENTO` *(opcional — default `BOLETO_BANCARIO` / `PLANILHA`)*
* Importação 100% **idempotente** com prévia linha a linha antes de confirmar.

---

### 1.29 Blindagem de URLs / Anti-IDOR (`public_id UUID` + Fechadura Dupla Backend/RLS)
* **Padrão Bancário Adotado (Dupla Camada):**
  1. **Camada 1 — Fechadura Real (Obrigatória em 100% das rotas):** Verificação estrita de permissão/escopo no backend + *Row-Level Security* (RLS) no PostgreSQL; tentativas indevidas retornam resposta genérica `404` (sem confirmar existência do registro) e gravam evento `ACESSO_NEGADO` em `auditoria_eventos`. Nos portais externos (associado/dependente/parceiro), rotas pessoais usam endpoints sem ID na URL (`/meu-perfil`, `/meus-carnes`, `/minha-carteirinha`), identificando o titular direto pelo token JWT autenticado.
  2. **Camada 2 — `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`:**
     * **Onde INCLUIR:** Em **todas as tabelas principais / de negócio** que podem aparecer em URLs, rotas de API, downloads ou links (`unidades`, `unidades_dias_nao_uteis`, `documentos_legais_versoes`, `usuarios`, `usuario_vinculos_acesso`, `usuarios_sessoes_dispositivos`, `perfis_modelo`, `contas_bancarias`, `planos`, `beneficios_adicionais`, `clientes_pf`, `dependentes_pf`, `clientes_pj`, `clientes_pj_contatos`, `clientes_pj_planos_padrao`, `funcionarios_pj`, `dependentes_func_pj`, `carnes`, `parcelas`, `lotes_arquivos`, `lotes_geracao_carnes`, `renegociacoes`, `pagamentos_antecipados`, `documentos_adesao`, `documentos_emitidos`, `solicitacoes_movimentacao`, `autorizacoes_financeiras_excecao`, `fila_segunda_via`, `fila_geracao_carnes`, `tipos_documento`, e entidades principais do Módulo 1: `categorias`, `subcategorias`, `catalogo_procedimentos`, `profissionais`, `convenios`, `parceiros`, `parceiros_locais`, `parceiros_contatos`, `parceiros_documentos`, `parceiros_precos_beneficios`, `parceiros_destaques`).
     * **Onde NÃO precisa:** Em **tabelas puras de ligação N:M** (ex.: `parceiros_subcategorias`, `profissionais_subcategorias`, `usuario_unidades_acesso`, `usuario_unidade_permissoes`, `perfil_modelo_permissoes`, `plano_beneficios_inclusos`, `renegociacao_itens`, `carnes_entrega_contatos`, 4 tabelas `*_beneficios_adicionais`, `beneficios_envios_mensais`) e **tabelas estritamente internas** nunca expostas em URL (ex.: `usuarios_tokens_seguranca`, `lgpd_aceites_registros`, `colaboradores_dados_rh`, `notificacoes_email_log`, `parcelas_pagamentos`, `configuracoes_sistema`, `auditoria_eventos`, `historico_contratos`, `parceiros_precos_historico`).
     * **Chaves Internas:** Internamente o banco mantém `id` / `numero` numéricos (`INTEGER` / `BIGSERIAL`) para máxima performance e 100% de compatibilidade com a migração e o CNAB Sicoob; na URL/API externa circula exclusivamente `public_id` (jamais expor PK sequencial na URL).

---

### 1.30 Catálogo Consolidado das 69 Tabelas e Plano Completo de Índices (Etapa 4 + Retroalimentação 2027 + Segurança/LGPD — Fechado)

* **Total Oficial Consolidado do Banco PostgreSQL Moderno: `69` Tabelas**
  * **Módulo A — Estrutura, Configurações, Segurança, Sessões/Dispositivos, LGPD, RH e E-mail Log (21 tabelas):** `unidades`, `unidades_dias_nao_uteis`, `documentos_legais_versoes`, `contas_bancarias`, `planos`, `beneficios_adicionais`, `plano_beneficios_inclusos`, `configuracoes_sistema`, `tipos_documento`, `perfis_modelo`, `permissoes_catalogo`, `perfil_modelo_permissoes`, `usuarios`, `colaboradores_dados_rh`, `usuario_vinculos_acesso`, `usuario_unidades_acesso`, `usuario_unidade_permissoes`, `usuarios_tokens_seguranca`, `usuarios_sessoes_dispositivos`, `notificacoes_email_log`, `lgpd_aceites_registros`.
  * **Módulo B — Contratos, Clientes PF/PJ, Dependentes, Benefícios e Histórico (14 tabelas):** `adesoes`, `clientes_pf`, `dependentes_pf`, `cliente_pf_beneficios_adicionais`, `dependente_pf_beneficios_adicionais`, `clientes_pj`, `clientes_pj_contatos`, `clientes_pj_planos_padrao`, `funcionarios_pj`, `dependentes_func_pj`, `funcionario_pj_beneficios_adicionais`, `dependente_func_pj_beneficios_adicionais`, `beneficios_envios_mensais`, `historico_contratos`.
  * **Módulo C — Carnês, Parcelas, Pagamentos Parciais, Cobrança CNAB/API, Entregas, Documentos e Auditoria (16 tabelas):** `lotes_arquivos`, `lotes_geracao_carnes`, `fila_geracao_carnes`, `carnes`, `carnes_entrega_contatos`, `parcelas`, `parcelas_pagamentos`, `renegociacoes`, `renegociacao_itens`, `pagamentos_antecipados`, `fila_segunda_via`, `documentos_adesao`, `documentos_emitidos`, `solicitacoes_movimentacao`, `autorizacoes_financeiras_excecao`, `auditoria_eventos`.
  * **Módulo D — Rede Credenciada / Parceiros — Módulo 1 (18 tabelas exclusivas):** `categorias`, `subcategorias`, `catalogo_procedimentos`, `profissionais`, `profissionais_subcategorias`, `convenios`, `parceiros`, `parceiros_subcategorias`, `parceiros_locais`, `parceiros_locais_subcategorias`, `parceiros_profissionais`, `parceiros_contatos`, `parceiros_contatos_locais`, `parceiros_documentos`, `parceiros_precos_beneficios`, `parceiros_precos_historico`, `parceiros_planos_elegiveis`, `parceiros_destaques`.

* **3 Índices Obsoletos ou Redundantes a REMOVER do Schema Antigo:**
  1. `idx_adesoes_remessa` *(coluna `remessa_adesao` eliminada)*;
  2. `idx_clientes_pf_cpf` *(redundante com `CONSTRAINT uq_clientes_pf_cpf UNIQUE (cpf)`)*;
  3. `idx_clientes_pj_cnpj` *(redundante com `CONSTRAINT uq_clientes_pj_cnpj UNIQUE (cnpj)`)*;

* **Plano Completo de Índices Obrigatórios por Módulo (a materializar no `02_schema_postgresql_moderno.sql`):**
  * **Módulo A (21 tabelas):**
    * `unidades`: único parcial `(eh_matriz) WHERE eh_matriz = TRUE`; `(ativo, nome)`.
    * `unidades_dias_nao_uteis`: `(unidade_id, data_inicio, data_fim) WHERE ativo = TRUE`; `(recorrente_anual, data_inicio) WHERE ativo = TRUE`.
    * `documentos_legais_versoes`: `UNIQUE (tipo, versao)`; `(tipo, vigente_desde DESC) WHERE ativo = TRUE`.
    * `contas_bancarias`: `UNIQUE (codigo_banco, agencia, conta)`; único parcial `(eh_padrao_cobranca) WHERE eh_padrao_cobranca = TRUE`; `(unidade_id, ativo)`.
    * `planos` / `beneficios_adicionais` / `tipos_documento`: `UNIQUE (nome)` (e `UNIQUE (codigo)` em `tipos_documento`); `(ativo, nome)`.
    * `perfis_modelo`: `UNIQUE (codigo)`, `UNIQUE (nome)`, `(ativo, nome)`.
    * `permissoes_catalogo`: `UNIQUE (codigo)`; `(area, codigo)`; `(permissao_pai_id) WHERE permissao_pai_id IS NOT NULL`.
    * `usuarios`: **`UNIQUE (cpf)`** *(aceita múltiplos `NULL` para contas de sistema/transição)*; **`UNIQUE (LOWER(apelido))`**; **`UNIQUE (LOWER(email)) WHERE email IS NOT NULL`**; `(unidade_id, ativo) WHERE eh_usuario_sistema = FALSE`.
    * `colaboradores_dados_rh`: `UNIQUE (pis) WHERE pis IS NOT NULL`.
    * `usuario_vinculos_acesso`: **`(usuario_id) WHERE ativo = TRUE`** (seletor de áreas no login e botão "Trocar Área / Conta"); índices parciais de busca reversa e unicidade ativa por entidade-alvo: `(cliente_pf_numero) WHERE ativo = TRUE AND cliente_pf_numero IS NOT NULL`, `(dependente_pf_id) WHERE ativo = TRUE AND dependente_pf_id IS NOT NULL`, `(cliente_pj_numero) WHERE ativo = TRUE AND cliente_pj_numero IS NOT NULL`, `(funcionario_pj_id) WHERE ativo = TRUE AND funcionario_pj_id IS NOT NULL`, `(dependente_func_pj_id) WHERE ativo = TRUE AND dependente_func_pj_id IS NOT NULL`, `(parceiro_id) WHERE ativo = TRUE AND parceiro_id IS NOT NULL` (lista de representantes ativos do parceiro/empresa).
    * `usuario_unidade_permissoes`: `UNIQUE NULLS NOT DISTINCT (usuario_id, unidade_id, permissao_id)`; `(usuario_id, unidade_id)`.
    * `usuarios_tokens_seguranca`: `(usuario_id, tipo_token, expira_em DESC) WHERE utilizado_em IS NULL`.
    * `usuarios_sessoes_dispositivos`: `UNIQUE (refresh_token_hash)`; `(usuario_id, ultimo_uso_em DESC) WHERE revogado_em IS NULL` (tela "Meus Dispositivos Conectados" e revogação global); `(usuario_id, dispositivo_token_hash) WHERE confiavel = TRUE AND revogado_em IS NULL` (validação instantânea de dispositivo confiável no login); `(expira_em) WHERE revogado_em IS NULL` (expurgo de sessões expiradas).
    * `lgpd_aceites_registros`: `(usuario_id, documento_legal_versao_id, created_at DESC) WHERE usuario_id IS NOT NULL`; `(cliente_pf_numero, created_at DESC) WHERE cliente_pf_numero IS NOT NULL`; `(parceiro_id, created_at DESC) WHERE parceiro_id IS NOT NULL`.
    * `notificacoes_email_log`: `(num_adesao, created_at DESC) WHERE num_adesao IS NOT NULL`; `(status_entrega, created_at DESC) WHERE status_entrega IN ('ERRO_BOUNCE_PERMANENTE', 'FALHA_ENVIO')`; `(provider_message_id) WHERE provider_message_id IS NOT NULL`.
  * **Módulo B (14 tabelas):**
    * `adesoes`: `(unidade_id, tipo_contrato)`.
    * `clientes_pf`: `UNIQUE (cpf)`; `GIN (nome gin_trgm_ops)`; `(unidade_cadastro_id, situacao)`; `(situacao, dia_vencimento)` (varredura de renovação); `(EXTRACT(MONTH FROM data_nascimento), EXTRACT(DAY FROM data_nascimento)) WHERE situacao = 'A' AND data_nascimento IS NOT NULL` (aniversariantes); `(email) WHERE email_invalido_bounce = TRUE` (painel de correção de e-mails devolvidos); `(telefone1)`, `(telefone2)`, `(telefone3)` *(parciais `WHERE telefoneX IS NOT NULL`)*; `(plano_id)`.
    * `dependentes_pf`: `(cliente_pf_numero) WHERE ativo = TRUE`; `GIN (nome gin_trgm_ops)`; `(cpf) WHERE ativo = TRUE AND cpf IS NOT NULL`; `(telefone) WHERE telefone IS NOT NULL`.
    * `clientes_pj`: `UNIQUE (cnpj)`; `GIN (razao_social gin_trgm_ops)`; `GIN (nome_fantasia gin_trgm_ops)`; `(unidade_cadastro_id, situacao)`; `(estado, cidade)`.
    * `clientes_pj_contatos`: `(cliente_pj_numero) WHERE ativo = TRUE`; `(cliente_pj_numero) WHERE ativo = TRUE AND responsavel_financeiro = TRUE`.
    * `clientes_pj_planos_padrao`: `UNIQUE NULLS NOT DISTINCT (cliente_pj_numero, setor, cargo) WHERE ativo = TRUE`.
    * `funcionarios_pj`: `(cliente_pj_numero, situacao)`; `GIN (nome gin_trgm_ops)`; `(cpf) WHERE cpf IS NOT NULL`; `(telefone1)`, `(telefone2)`, `(telefone3)` *(parciais)*; **`(cliente_pj_numero) WHERE situacao = 'A' AND taxa_adesao_faturada = FALSE`** (adesões pendentes na fatura PJ); **`(cliente_pj_numero, data_proxima_manutencao) WHERE situacao = 'A'`** (manutenção anual por aniversário do funcionário).
    * `dependentes_func_pj`: `(funcionario_pj_id) WHERE ativo = TRUE`; `GIN (nome gin_trgm_ops)`; `(cpf) WHERE ativo = TRUE AND cpf IS NOT NULL`; `(telefone) WHERE telefone IS NOT NULL`; `(funcionario_pj_id) WHERE ativo = TRUE AND taxa_adesao_faturada = FALSE`.
    * 4 tabelas `*_beneficios_adicionais`: índices parciais por dono `(dono_id, beneficio_adicional_id) WHERE ativo = TRUE` e `(beneficio_adicional_id) WHERE ativo = TRUE AND perda_definitiva_por_idade = FALSE` (montagem instantânea da planilha mensal completa por benefício).
    * **`beneficios_envios_mensais` *(preparada para alto volume + futuro particionamento por ano/competência)*:** `(beneficio_adicional_id, competencia, status_envio)` (listagem mensal, foto congelada de remessas e comparativo gerencial mês contra mês); **4 índices parciais ordenados por `competencia DESC`** para busca instantânea da última data de envio e linha do tempo completa do associado na ficha interna e na futura **Área Logada do Associado**: `(cliente_pf_numero, beneficio_adicional_id, competencia DESC) WHERE cliente_pf_numero IS NOT NULL`, `(dependente_pf_id, beneficio_adicional_id, competencia DESC) WHERE dependente_pf_id IS NOT NULL`, `(funcionario_pj_id, beneficio_adicional_id, competencia DESC) WHERE funcionario_pj_id IS NOT NULL` e `(dependente_func_pj_id, beneficio_adicional_id, competencia DESC) WHERE dependente_func_pj_id IS NOT NULL` (também conta instantaneamente há quantos meses cada beneficiário está em `ENVIADO_CORTESIA_INADIMPLENTE`!).
    * `historico_contratos`: `(num_adesao, data_evento DESC, created_at DESC)`.
  * **Módulo C (16 tabelas):**
    * `lotes_arquivos`: `(tipo_lote, created_at DESC)`; `(unidade_id, created_at DESC)`; `UNIQUE (hash_sha256, tipo_lote)` *(proteção extra anti-duplicação de importação `.RET`/planilha)*; índice parcial de retenção/alertas `(expira_em) WHERE expira_em IS NOT NULL AND excluido_storage_em IS NULL` *(rotina diária de limpeza segura da nuvem e alerta 7 dias antes de vencer backup ainda não baixado pelo Master)*.
    * `lotes_geracao_carnes`: `UNIQUE (numero_remessa)`; `(unidade_id, data_geracao DESC)`.
    * `fila_geracao_carnes`: único parcial `(num_adesao) WHERE status = 'PENDENTE'`; `(status, unidade_id, created_at)`.
    * `carnes`: `(num_adesao, tipo_carne, created_at DESC)`; `(lote_geracao_id)`; **índice parcial de alertas/entregas** `(status_entrega, data_chegada_unidade) WHERE cancelado = FALSE AND status_entrega IN ('NAO_ENTREGUE', 'NA_UNIDADE', 'DEVOLVIDO_CORREIOS')`.
    * `carnes_entrega_contatos`: `(carne_numero, created_at DESC)`.
    * `parcelas` **(11 índices cirúrgicos):**
      1. `UNIQUE (nosso_numero) WHERE nosso_numero IS NOT NULL`;
      2. `(num_adesao, anomes, situacao_parcela)` *(ficha 360º, renovação e verificação de competência)*;
      3. `(num_carne, id_parc)` *(montagem do carnê e cascata `'UNICA'`)*;
      4. `(codigo_barras) WHERE codigo_barras IS NOT NULL` *(liquidação instantânea por leitor óptico)*;
      5. `(numero_documento_boleto) WHERE numero_documento_boleto IS NOT NULL` *(localização por nº impresso no boleto)*;
      6. `(situacao_parcela, data_vencimento) WHERE situacao_parcela = 'ABERTA'` *(inadimplência e vencimentos)*;
      7. `(data_pagamento, unidade_recebimento_id, forma_pagamento) WHERE data_pagamento IS NOT NULL` *(Resumo de Recebimentos / Caixa)*;
      8. `(conta_bancaria_id, data_vencimento) WHERE situacao_parcela = 'ABERTA' AND status_registro_cnab IN ('NAO_REGISTRADO', 'REJEITADO')` *(fila Remessa CNAB `'01'` — exclui `RENEGOCIADA` automaticamente)*;
      9. `(conta_bancaria_id) WHERE status_registro_cnab = 'REGISTRADO' AND situacao_parcela IN ('PAGA', 'QUITADA_POR_UNICA', 'RENEGOCIADA', 'QUITADA_POR_ACORDO', 'PERDOADA', 'ISENTA_CORTESIA', 'CANCELADA')` *(fila Remessa CNAB `'02'` — para parcelas `'RENEGOCIADA'`, o backend filtra apenas acordos com `status IN ('EM_ANDAMENTO', 'QUITADO')`, liberando a baixa `'02'` no Sicoob assim que a entrada for paga ou imediatamente em acordos sem entrada, eliminando cobrança duplicada no DDA!)*;
      10. `(conta_bancaria_id) WHERE abatimento_pendente_cnab = TRUE AND status_registro_cnab = 'REGISTRADO'` *(fila Remessa CNAB `'04'`/`'05'`)*;
      11. `(renegociacao_id) WHERE renegociacao_id IS NOT NULL` *(parcelas geradas por acordo)*.
    * `parcelas_pagamentos`: `(parcela_id) WHERE estornado = FALSE`; `(data_pagamento, unidade_recebimento_id, forma_pagamento) WHERE estornado = FALSE`.
    * `renegociacoes` / `renegociacao_itens`: `(num_adesao, created_at DESC)`; `(unidade_id, status)`; índice invertido `renegociacao_itens (parcela_original_id)` + `UNIQUE (renegociacao_id, parcela_original_id)`.
    * `pagamentos_antecipados`: único parcial `(num_adesao, anomes_destino) WHERE status IN ('PENDENTE_COMPENSACAO', 'APLICADO')`; `(num_adesao) WHERE status = 'PENDENTE_COMPENSACAO'`; `(data_pagamento, unidade_recebimento_id)`.
    * `fila_segunda_via`: `(unidade_id, tipo_item, created_at) WHERE processado = FALSE`; `(num_adesao, created_at DESC)`; `(lote_arquivo_id) WHERE lote_arquivo_id IS NOT NULL`.
    * `documentos_adesao`: `UNIQUE (storage_key)`; `(num_adesao, tipo_documento_id) WHERE ativo = TRUE`.
    * `documentos_emitidos`: `UNIQUE (numero_documento)`; `(num_adesao, created_at DESC) WHERE num_adesao IS NOT NULL`; `(parceiro_id, created_at DESC) WHERE parceiro_id IS NOT NULL`; `(status, created_at) WHERE status = 'PENDENTE_ASSINATURA'`.
    * `solicitacoes_movimentacao`: `(status, created_at) WHERE status = 'PENDENTE'`; `(num_adesao, created_at DESC)`.
    * `autorizacoes_financeiras_excecao`: `(status, expira_em) WHERE status = 'PENDENTE'`; `(num_adesao, created_at DESC)`.
    * `auditoria_eventos`: `(entidade, entidade_id, created_at DESC)`; `(created_by, created_at DESC)`; `(created_at DESC)`; `(acao, created_at DESC)`; `(vinculo_acesso_id, created_at DESC) WHERE vinculo_acesso_id IS NOT NULL`.
  * **Módulo D (18 tabelas exclusivas do Módulo 1):** Todos os índices detalhados no item **`1.25.3`** (incluindo os ajustes finais da Etapa 4: `parceiros` com `UNIQUE (cpf_cnpj)` + `(status_credenciamento, nome_fantasia)` e `parceiros_documentos` com índice parcial `(parceiro_id, tipo_documento_id) WHERE ativo = TRUE`).

---

### 1.31 Arquitetura de Isolamento em 5 `Schemas`, Crachás de Banco (`Roles`), Vitrine Pública (`VIEW`) e Infraestrutura de Escala (Fechado)

* **Decisão Arquitetural Oficial (Padrão Ouro PostgreSQL):** Manter **1 único banco PostgreSQL** (preservando chaves estrangeiras reais, transações atômicas "tudo ou nada" para baixas/carnês/CNAB e backup sincronizado), porém **eliminando o uso do schema `public` aberto** (`REVOKE ALL ON SCHEMA public FROM PUBLIC`) e organizando as **69 tabelas em 5 `schemas` isolados** com **usuários de banco (`roles`) de menor privilégio**:
  1. **`seguranca` (`12` tabelas):** `perfis_modelo`, `permissoes_catalogo`, `perfil_modelo_permissoes`, `usuarios`, `usuario_vinculos_acesso`, `usuario_unidades_acesso`, `usuario_unidade_permissoes`, `usuarios_tokens_seguranca`, `usuarios_sessoes_dispositivos`, `notificacoes_email_log`, `lgpd_aceites_registros`, `auditoria_eventos`.
  2. **`core` (`10` tabelas):** `unidades`, `unidades_dias_nao_uteis`, `documentos_legais_versoes`, `colaboradores_dados_rh`, `contas_bancarias`, `planos`, `beneficios_adicionais`, `plano_beneficios_inclusos`, `configuracoes_sistema`, `tipos_documento`.
  3. **`associados` (`17` tabelas):** `adesoes`, `clientes_pf`, `dependentes_pf`, `cliente_pf_beneficios_adicionais`, `dependente_pf_beneficios_adicionais`, `clientes_pj`, `clientes_pj_contatos`, `clientes_pj_planos_padrao`, `funcionarios_pj`, `dependentes_func_pj`, `funcionario_pj_beneficios_adicionais`, `dependente_func_pj_beneficios_adicionais`, `beneficios_envios_mensais`, `historico_contratos`, `documentos_adesao`, `documentos_emitidos`, `solicitacoes_movimentacao`.
  4. **`financeiro` (`12` tabelas):** `lotes_arquivos`, `lotes_geracao_carnes`, `fila_geracao_carnes`, `carnes`, `carnes_entrega_contatos`, `parcelas`, `parcelas_pagamentos`, `renegociacoes`, `renegociacao_itens`, `pagamentos_antecipados`, `fila_segunda_via`, `autorizacoes_financeiras_excecao`.
  5. **`rede` (`18` tabelas exclusivas do Módulo 1 + Vitrine Pública `VIEW`):** `categorias`, `subcategorias`, `catalogo_procedimentos`, `profissionais`, `profissionais_subcategorias`, `convenios`, `parceiros`, `parceiros_subcategorias`, `parceiros_locais`, `parceiros_locais_subcategorias`, `parceiros_profissionais`, `parceiros_contatos`, `parceiros_contatos_locais`, `parceiros_documentos`, `parceiros_precos_beneficios`, `parceiros_precos_historico`, `parceiros_planos_elegiveis`, `parceiros_destaques` + **`VIEW` pública somente-leitura (`rede.vw_guia_publico_*`)** filtrando exclusivamente parceiros `ATIVO`, sem contatos internos, sem observações internas, respeitando flags LGPD de redes sociais e a **Trava Dupla CRM** de preços.
  * *(Nota de Migração — 6º Schema Congelado Opcional `legado_arquivo`):* No momento da virada/migração (ver Seção 2, item **16**), será avaliada/instituída a gaveta congelada **`legado_arquivo`** dentro do mesmo PostgreSQL (sem manter Firebird em produção) para guardar 100% fielmente o arquivo morto de clientes antigos/inativos/"ativos fantasmas" e viabilizar busca automática por CPF + resgate sob demanda na Reativação com perdão automático de dívidas antigas.

* **5 Papéis / Usuários de Banco Separados (Princípio do Menor Privilégio — `Roles` PostgreSQL):**
  1. **`sgc_guia_publico` (Vitrine Pública / Site / Busca Aberta):** Permissão **exclusiva de `SELECT`** nas `VIEW`s públicas do schema `rede` (zero acesso de leitura ou escrita em `seguranca`, `associados`, `financeiro`, `core` ou tabelas sigilosas de `rede`).
  2. **`sgc_portal_externo` (Portais de Associados, Dependentes, Empresas PJ e Parceiros):** Acesso restrito com **RLS (*Row-Level Security*) obrigatório** ativado nas tabelas sensíveis (cada sessão acessa apenas linhas do seu `vinculo_acesso_id` / titularidade ativa; bloqueio físico de leitura de outros usuários em `seguranca.usuarios`, salvo representantes do mesmo `parceiro_id`/`cliente_pj_numero` quando `ADMIN_CONTA`).
  3. **`sgc_app_interno` (Sistema Operacional das Unidades e Financeiro):** Leitura e escrita operacional nos 5 schemas respeitando RBAC da aplicação e **sem permissão de `UPDATE` nem `DELETE` em `seguranca.auditoria_eventos`** (*append-only* — somente `INSERT` e `SELECT`, garantindo auditoria imutável mesmo em caso de comprometimento da aplicação) e **sem permissão de `DDL`** (`DROP`/`ALTER TABLE`).
  4. **`sgc_migrador` (Somente Migrações/ETL):** Usado exclusivamente por scripts de migração/atualização de estrutura (`Alembic`/`Flyway`), nunca utilizado pelo servidor web em produção.
  5. **`sgc_backup` (Somente Leitura para Backups Automáticos `pg_dump`):** Permissão exclusiva de leitura (`SELECT` + `BYPASSRLS`) nos 5 schemas para geração automática de backups lógicos compactados (`pg_dump -Fc`) antes das remessas de benefícios ou sob demanda — zero permissão de escrita (`INSERT`/`UPDATE`/`DELETE`) ou `DDL`.

* **Blindagem Complementar da Identidade Única (`seguranca.usuarios`):**
  * Mantém-se **1 tabela única de identidade** (padrão de mercado para suportar CPF único + troca de área/conta sem senhas duplicadas), reforçada por:
    1. Separação estrita entre **Autenticação** (`seguranca.usuarios`) e **Autorização** (`usuario_vinculos_acesso`, `usuario_unidades_acesso`, `usuario_unidade_permissoes` — portais de Parceiro/PJ só podem criar vínculos de `OPERADOR_CONTA` para o próprio estabelecimento, nunca `EQUIPE_INTERNA`);
    2. **RLS** impedindo que logins externos listem ou consultem outros logins (como o Master);
    3. **Tokens JWT curtos carimbados com `vinculo_acesso_id`** (rotas internas `/api/v1/interno/*` rejeitam qualquer token que não seja `EQUIPE_INTERNA`);
    4. **Separação lógica/domínio de acesso** (possibilidade de servir painel interno e portais externos em rotas/subdomínios distintos com *rate limiting* independente);
    5. **Endurecimento para `ADMINISTRADOR_MASTER` e Equipe Interna:** 2FA obrigatório via App Autenticador preferencialmente, sessão ociosa mais curta e alerta automático de login/alteração de permissão.

* **Diretrizes Obrigatórias de Infraestrutura e Escala (a espelhar também no `06_guia_execucao_ia_agentica.md`):**
  1. **Cache na Frente do Guia Público (Redis / Cache HTTP / CDN):** Armazenar em cache de memória rápida as consultas públicas do Guia de Parceiros (invalidando automaticamente quando um parceiro/destaque/preço é alterado), absorvendo picos de milhares de acessos sem sobrecarregar o PostgreSQL.
  2. **Connection Pooler Obrigatório (`PgBouncer` em modo `transaction`):** Organizar milhares de requisições simultâneas sobre um número enxuto e controlado de conexões reais ao PostgreSQL (recurso nativo em provedores gerenciados como Supabase, Neon e Google Cloud SQL).
  3. **Réplica de Leitura (*Read Replica* — Escala Horizontal Futura):** Quando o volume de buscas públicas e relatórios analíticos crescer, ativar uma réplica somente-leitura para direcionar o Guia Público e relatórios pesados, deixando o banco primário 100% dedicado às transações operacionais e financeiras.
  4. **Exceção Futura de 2º Banco Físico:** Caso seja desenvolvido futuramente um módulo de **Prontuário Médico Eletrônico** (dados clínicos sensíveis de saúde sob normas do CFM/LGPD reforçada), recomenda-se isolá-lo em um banco físico dedicado, integrado apenas por identificador seguro (`public_id UUID`).
  5. **Armazenamento de Objetos Separado e Particionado por Domínio (`PUBLIC_MEDIA` / `PRIVATE_DOCS` / `PRIVATE_BACKUPS` / futuro `PRIVATE_SAUDE` — detalhado no item `1.16`):** Avaliar na codificação o uso imediato de Object Storage S3-compatível segregado do servidor de aplicação/banco (ex.: OCI Object Storage, Cloudflare R2 ou MinIO isolado), com bloqueio total de acesso público nos buckets privados, credenciais independentes por cofre, tráfego exclusivo via APIs/proxy autenticado do backend (zero acesso direto pelo navegador), compressão automática no upload e verificação `SHA-256` universal em 100% dos arquivos (com evento crítico `INTEGRIDADE_ARQUIVO_FALHA` em caso de divergência).
  6. **Conversa Dedicada Pré-Deploy (Servidores e Dimensionamento):** Antes da implantação em produção, realizar revisão específica definindo quantos servidores/serviços serão usados, o papel exato de cada um (API, Frontend, PostgreSQL, Redis, Storage, Backup), estimativa de armazenamento/processamento e melhores escolhas de provedores/instâncias (ver Protocolo 3, item 6).

---

### 1.32 Roadmap Estrutural dos 4 Módulos Operacionais Futuros (Retroalimentado pelas Planilhas `ABBAC Cadastro 2027` e `Caixa Diário 2027`)

> **Propósito:** Preservar no nível arquitetural todas as entidades e regras de negócio já testadas e aprovadas nas duas planilhas de transição 2027, garantindo que nenhum detalhe operacional seja perdido quando os 4 módulos abaixo forem modelados e construídos sobre o PostgreSQL oficial (detalhamento funcional em `08_rotinas_operacionais_nao_documentadas.md`).

#### 1.32.1 Módulo Financeiro Completo (Caixa Diário, Turnos, Reserva/Cofre, Contas a Pagar e Fornecedores)
* **Tabelas Previstas (`financeiro`):**
  1. **`caixa_lancamentos`** *(Livro-Razão Imutável)*: `data_evento` (dia real do dinheiro) separada de `data_lancamento` (carimbo automático da digitação), `unidade_id`, `unidade_ref` (suporta rateio entre unidades via `RATEIO`), `modulo` (`DIARIO`, `RM`, `AP`), `tipo` (`PG`, `RG`, `CM`, `AD`, `RA`, `RM`), `categoria_financeira`, `forma_pagamento` (`DINHEIRO`, `PIX`, `CARTAO_DEBITO`, `CARTAO_CREDITO`), `valor_original`, `debito`, `credito`, `historico`, `observacoes` *(anotações livres do lançamento no caixa — vinculadas automaticamente à tela da parcela via `parcela_id`/`parcela_pagamento_id` sem duplicação solta!)*, `nf`, `parcela_id`, `parcela_pagamento_id`, `origem`, `status` (`ATIVO`/`INATIVO` — *soft delete*, nunca apagar linhas), `ref_id_estornado`.
  2. **`caixa_conferencias`** *(Turnos e Conferência Cega)*: contagem cega de cédulas e moedas (`R\$ 200` a `R\$ 0,05`) sem exibir o saldo do sistema antes, `saldo_sistema`, `saldo_informado`, `diferenca` (radar de sobra/falta), `tipo_fechamento` (`ABERTURA_TURNO`, `ABERTURA_EXPRESSA`, `FECHAMENTO_TURNO`, `FECHAMENTO_DIA`, `TOMADA_CAIXA`, `FECHAMENTO_ABANDONO_TIMEOUT`, `FECHAMENTO_ZERADO_AUDITADO`).
  3. **`caixa_reserva`** *(Cofre Imutável)*: extrato contínuo sem exclusão física (`FECHAMENTO_DIARIO`, `RESGATE_RESERVA`, `DEPOSITO_RESERVA`, `ESTORNO_*` com `ref_financeiro`), `entrada`, `saida`, `saldo_continuo`.
  4. **`fornecedores`**: `razao_social`, `nome_fantasia`, `cpf_cnpj` (validado Módulo 11, consulta automática de CNPJ via BrasilAPI), `telefone`, `email`, `observacoes`, `ativo`.
  5. **`contas_pagar`**: `fornecedor_id`, `unidade_ref`, `categoria_financeira`, `documento_nf`, `data_lancamento`, `data_vencimento`, `parcela`, `valor_original`, `valor_pago`, `status` (`PENDENTE`, `PAGO`, `CANCELADA`), `data_pagamento`, `ref_caixa_lancamento_id`, `motivo_cancelamento`.
* **Regras Obrigatórias:**
  * **Fechamento Automático por Inatividade (20 min):** ao expirar a sessão com turno aberto, executa fechamento cego automático por abandono antes de encerrar a sessão;
  * **Dupla Proteção de Saldo Físico:** o saldo do dia pode fechar negativo, mas o **saldo físico em espécie da gaveta nunca pode ficar negativo** (validado tanto no saldo global de hoje quanto no saldo existente na data retroativa);
  * **Datas e Feriados (`unidades_dias_nao_uteis`):** liberação retroativa inteligente até o último dia útil com movimento real (desconsiderando sábados, domingos e feriados/recessos cadastrados pelo `ADMINISTRADOR_MASTER`); datas mais antigas exigem alçada de superior; datas futuras sempre bloqueadas;
  * **Reserva Automática Diária (10%):** no fechamento do dia, calcula **10% arredondados para cima em múltiplos de `R\$ 5,00` (`CEILING(..., 5)`)**, calculados **separadamente** sobre entradas em **DINHEIRO** de Mensalidades/Adesões (`RM`/`RA`/`AD`) e de Consultas Médicas (`CM`);
  * **Alçadas:** Resgate/Reposição da Reserva e fechamento zerado no Radar "Dever de Casa" restritos a `GERENTE`/`ADMIN`; `SALDO INICIAL` e seu estorno exclusivos de `ADMIN`; reabertura de dia fechado estorna automaticamente a reserva do dia;
  * **Contas a Pagar:** lançamento avulso ou em lote recorrente (`Única`, `Semanal`, `Quinzenal`, `Mensal` sem desvio de datas e ajuste de sobra de centavos na última parcela), baixa com juros ou desconto, e **estorno pela Auditoria reabrindo a conta automaticamente para `PENDENTE`**.

#### 1.32.2 Módulo de Autorizações da Rede Credenciada
* **Tabela Prevista:** **`autorizacoes_atendimento`** — vinculada a `num_adesao`, opcionalmente `dependente_pf_id`/`funcionario_pj_id`/`dependente_func_pj_id`, `parceiro_id`, `procedimento_id`/descrição, `data_agendamento`, `horario`, `data_emissao`, `data_validade` (`data_emissao + configuracoes_sistema.validade_autorizacao_dias`, padrão `30` dias), **snapshot de `situacao_cliente` e `em_debito` no ato**, `detalhe_divergencia` (enviado à matriz), `valor_tabela`, `valor_com_desconto`, `economia_gerada` (base do futuro relatório de **Economia Anual do Associado**), `documento_emitido_id`, `created_by`.

#### 1.32.3 Módulo de RPA (Recibo de Pagamento Autônomo)
* **Tabelas Previstas:**
  1. **`prestadores_rpa`**: cadastro completo sem RG (`nome`, `cpf` validado Módulo 11, `pis_cnis` validado Módulo 11, `ctps_numero`, `ctps_serie`, `data_nascimento`, `nome_mae`, `nome_pai`, `naturalidade`, `naturalidade_uf`, endereço com ViaCEP, `telefone1`, `telefone2`, `email`, `ativo`) — **regra contábil obrigatória:** exige **`pis_cnis` OU `nome_mae` preenchidos**;
  2. **`solicitacoes_rpa`**: `numero_rpa`, `prestador_id`, `unidade_id`, `servico_descricao`, `tipo_valor` (`VALOR_LIQUIDO` ou `VALOR_BRUTO`), `valor`, `orientacao_inss_texto`, `documento_emitido_id`, `conta_pagar_id` *(integração futura com `contas_pagar`)*, `created_by`.

#### 1.32.4 Módulo Clínico, Agenda Médica, Prontuário Físico Transitório e Impressão Calibrável
* **Tabelas Previstas:**
  1. **`pacientes`** *(fase transitória enquanto não há Prontuário Eletrônico Digital)*: `numero_prontuario`, vínculo opcional a `cliente_pf_numero`/`dependente_pf_id`/`funcionario_pj_id`/`dependente_func_pj_id` (sincronizando telefones/endereço ao atualizar na recepção), `cpf`, `nome`, `data_nascimento`, `nome_mae`, `estado_civil`, `sexo`, endereço, `telefone1/2/3`, `email`, `eh_obito`, `arquivo_morto`, **`posicao_fisica`** (estante/caixa), mais **`prontuarios_log_movimentacao`** (auditoria de transferências) e **`prontuarios_controle_vagas`** (reaproveitamento de posições liberadas);
  2. **`consultorios`**: `unidade_id`, `nome_visual`, **`tags_capacidade JSONB`** (equipamentos/recursos da sala, cruzando com `catalogo_procedimentos.tags_requisito`), `ativo`, `observacao`;
  3. **`grade_agenda`**: `profissional_id`, `unidade_id`, `data`, `hora_inicio`, `hora_fim`, **`consultorio_id`** (controle de sala para agendar próximas vindas do profissional sem choque de consultório; valida contra `unidades_dias_nao_uteis`), `tipo_grade`;
  4. **`agendamentos`** e **`agendamento_itens`**: múltiplos procedimentos por consulta, **pagamento na hora do atendimento (sem faturamento pós-pago — convênios são apenas acordos de desconto com tabelas diferenciadas do Particular para públicos de locais específicos)**, snapshot de `valor_tabela`, `valor_cobrado_real`, `economia_associado`, `convenio_id`, e **cálculo automático de `repasse_medico_calc` × `repasse_clinica_calc`** (puxando de `parceiros_precos_beneficios`) integrado ao fechamento do caixa diário;
  5. **`perfis_impressao_clinica`** *(enquanto o modelo físico pré-impresso de evolução clínica estiver em uso)*: perfis por estação/computador e modelo de impressora (`margem_topo_mm`, `margem_esquerda_mm`, `espacamento_linhas`), atendendo etiquetas de prontuário (8 por folha, com modo sequencial) e evolução clínica em papel pré-impresso da gráfica.

---

### 1.33 Conformidade Obrigatória LGPD (Lei nº 13.709/2018 — Cookies, Termos Versionados, Retenção Mínima, DPO e Direitos do Titular)

* **1. Banner e Política de Cookies (Padrão Oficial ANPD):**
  * **Cookies Estritamente Necessários** (sessão `HttpOnly`/`Secure`/`SameSite`, proteção CSRF, cookie de dispositivo confiável e preferência de interface): ativos por base legal de execução/segurança e claramente descritos na Política de Cookies;
  * **Cookies Opcionais (Métricas/Analytics/Marketing — caso venham a ser usados no Guia Público):** nascem **100% desligados por padrão** (*opt-in* real), exibindo banner inicial com botões **"Aceitar"**, **"Rejeitar opcionais"** (no mesmo destaque visual!) e **"Gerenciar preferências"**, além de link permanente *"Preferências de Cookies"* no rodapé — gravando a escolha em `seguranca.lgpd_aceites_registros`. *(No painel interno operacional e portais autenticados, evitar rastreadores de terceiros para minimizar riscos.)*
* **2. Políticas e Termos Versionados com Prova Forense (`core.documentos_legais_versoes` + `seguranca.lgpd_aceites_registros`):**
  * Mantém histórico imutável de versões da **Política de Privacidade**, **Política de Cookies**, **Termos de Uso** e **Termos LGPD** (com `sha256_conteudo`), exigindo novo aceite automático no próximo acesso sempre que uma nova versão entrar em vigor e registrando quem aceitou, qual versão, data/hora e IP.
* **3. Princípio da Minimização e Política de Retenção Mínima Necessária (Art. 15 e 16 da LGPD):**
  * **Coleta Mínima:** eliminar campos desnecessários (sem `RG`, remoção automática de metadados `EXIF`/GPS em uploads de fotos);
  * **Prazos de Retenção e Descarte Seguro:**
    * *Logs de acesso e IPs (`auditoria_eventos`, `usuarios_sessoes_dispositivos`):* mínimo obrigatório de **6 meses** (*Marco Civil da Internet — Lei 12.965/2014*), com limpeza/compactação programada de IPs e `user_agent` antigos após o prazo legal (ex.: 2–5 anos), preservando a trilha financeira/contratual;
    * *Tokens temporários (`usuarios_tokens_seguranca`):* expurgo automático após 30 dias expirados;
    * *Dados contratuais, financeiros, documentos emitidos e espelhos de benefícios (`beneficios_envios_mensais`):* retidos pelo prazo legal/prescricional (mínimo **5 anos** após quitação ou encerramento — Código Civil / CTN / defesa jurídica em sinistros do plano funerário);
    * *Backups pré-remessa na nuvem (`PRIVATE_BACKUPS`):* retenção configurável na nuvem (`dias_retencao_backup_nuvem = 90` dias) com expurgo automático pós-download pelo Master;
    * *Futuro Módulo Clínico / Prontuários:* retenção legal mínima de **20 anos** (Lei 13.787/2018 e Resolução CFM) em banco e cofre separados (`PRIVATE_SAUDE`).
* **4. Canal do Encarregado (DPO — Art. 41) e Direitos do Titular (Art. 18):**
  * Exibir em página pública dedicada o nome e canal oficial do **Encarregado pelo Tratamento de Dados Pessoais (DPO)** da associação;
  * Disponibilizar rotina **"Exportar Meus Dados" (PDF / JSON)** para atendimento imediato de pedidos de acesso e portabilidade do titular (no portal ou via atendimento interno protocolado);
  * Disponibilizar rotina auditada exclusiva do **`ADMINISTRADOR_MASTER`** para **anonimização irreversível** de registros pessoais sem obrigação legal/financeira pendente (substituindo nome/CPF/contatos/endereço por `ANONIMIZADO LGPD #ID` sem distorcer os totais contábeis históricos do caixa, tanto nos schemas principais quanto no `legado_arquivo`).

---

## 2. Pendências Obrigatórias para o ETL de Migração (`Firebird -> PostgreSQL`)

> **Regra Transversal Obrigatória — Idempotência Total:** Todos os scripts e rotinas de migração e saneamento descritos abaixo **devem ser 100% idempotentes** (executar o processo mais de uma vez sobre a mesma base deve produzir exatamente o mesmo estado final, sem duplicar registros nem sobrescrever ou corromper correções já aplicadas).

1. **Validação Matemática e Saneamento de CPFs em `CLIENTES`:**
   * Para cada registro legado: aplicar `SomenteNumeros(CPF)` e validar **Módulo 11 + rejeição de dígitos repetidos** (`00000000000`, `11111111111`, etc.).
   * **Se válido (e não duplicado):** gravar os 11 dígitos em `clientes_pf.cpf`.
   * **Se inválido ou vazio:** gravar `clientes_pf.cpf = NULL` e preservar o valor original exato do legado em **`cpf_legado_bruto`** (sinalizando para saneamento cadastral sem perder histórico).
2. **Varredura Prévia Obrigatória de Saneamento e Correção Antes da Migração (CPFs Duplicados, Cruzados e Inconsistências):**
   * **Etapa obrigatória ANTES da carga definitiva:** Rodar uma varredura completa automatizada no `ABAC.FDB` gerando um **Relatório Local de Saneamento Pré-Migração** *(protegido no `.gitignore` / fora do Git por LGPD)* para que a equipe analise e corrija o máximo possível de inconsistências **antes** de migrar (garantindo uma base nova bem limpa desde o dia 1!), cobrindo:
     * **CPFs válidos duplicados dentro de `CLIENTES`** (ex.: ex-clientes que fizeram novo cadastro antes de existir o fluxo de reativação) — como `UNIQUE (cpf)` será aplicado em `clientes_pf`, decidir previamente unificação/correção (ou preservação temporária em `cpf_legado_bruto` com `cpf = NULL` apenas para casos irresolúveis na hora);
     * **CPFs cruzados ativos entre `CLIENTES` (Titular PF) $\times$ `DEPENDENTES` (Dependente PF) $\times$ `FUNCIONARIOSPESSOAJURIDICA`** e **mesmo CPF ativo como dependente em mais de um titular** — corrigindo antes da virada tudo o que for erro cadastral ou exclusão pendente, e deixando para saneamento pós-migração apenas eventuais casos excepcionais que dependam de contato/autorização do cliente (sem excluir contratos assinados existentes);
     * **Visão consolidada das demais inconsistências da Seção 2** (CPFs inválidos/ausentes, nomes com anotações/parênteses, campos obrigatórios vazios após limpeza, adesões recentes sem liquidação `'0000'`, `DIAVENC` fora do padrão `(5,10,15,20,25)` e carnês/datas anômalas).
     * **Padronização Pré-Migração (a decidir em conjunto na hora da migração):** definir `estado_civil = 'OUTRO'` e `sexo = 'O'` para registros legados vazios, revisar eventuais `data_nascimento` inválidas e decidir tratamento de CPFs ausentes de titulares inativos/cancelados *(lembrando que `111.111.111-11` é bloqueado por validação de dígitos repetidos e colidiria em `UNIQUE (cpf)` se repetido em múltiplos titulares — recomenda-se `cpf = NULL` + `cpf_legado_bruto` ou isolamento no `legado_arquivo`; para dependentes legados, `cpf = NULL` é totalmente aceito)*.
3. **Migração de Telefones Legados:**
   * Mapear `TELEFONE_CELULAR` $\to$ `telefone1`, `TELEFONE_COMERCIAL` $\to$ `telefone2`, `TELEFONE_FAX` $\to$ `telefone3` (com flags `*_whatsapp = FALSE`).
4. **Verificação e Padronização de `DIAVENC` Legado:**
   * Checar no `ABAC.FDB` e ajustar previamente com a equipe eventuais clientes com `DIAVENC` fora de `(5, 10, 15, 20, 25)` antes da carga definitiva, viabilizando impor `CHECK (dia_vencimento IN (5, 10, 15, 20, 25))` no PostgreSQL.
5. **Mapeamento de `PARCELAS` Históricas (`'YY98'`, `'YY99'` e `'0000'`):**
   * Na carga principal e também no resgate sob demanda do `legado_arquivo`, mapear **tanto `'YY98'` quanto `'YY99'` (e qualquer parcela com `ID_PARC = 'ÚNICA'`)** para **`tipo_parcela = 'COTA_UNICA_ANUAL'`** (preservando o `anomes` original apenas como referência visual/histórica) e taxas `'0000'` para `TAXA_ADESAO` / `TAXA_REATIVACAO`, garantindo que todas migrem com `origem_liquidacao` e `situacao_parcela` corretos. *(Novos carnês gerados no sistema novo voltam ao padrão `'AA99'`, mantendo o atalho amigável `'98' -> '99'` na Liquidação Manual.)*
6. **Tratamento de Adesões Vazias, Adesões Perdidas (`> 180 dias`) e Adesões Recentes sem Baixa (`<= 180 dias`):**
   * **A. Adesões Vazias (sem cliente em `CLIENTES` nem em `PESSOAJURIDICA`):** Descartar integralmente na migração os registros órfãos de `ADESAO`, `CARNE` (`NUM_PARC = 1`) e `PARCELAS` (`ANOMES = '0000'`) que nunca tiveram cliente cadastrado, mantendo esses números históricos como "pulados" e sincronizando `seq_adesao_numero` a partir de `MAX(NUMERO) + 1`.
   * **B. Adesões Perdidas / Antigas (`INSCRICAO < Data_Migracao - 180 dias` e parcela `'0000'` não paga):**
     * **Se o CPF for inválido ou vazio** (falhar no Módulo 11 ou tiver todos os dígitos repetidos): **excluir/descartar integralmente na migração** (cliente, dependentes, `ADESAO`, `CARNE` e `PARCELA '0000'`), pois nunca houve pagamento/carnê nem há CPF válido para futura reativação;
     * **Se o CPF for válido:** migrar o cadastro do cliente para preservar o histórico (caso retorne no futuro via Reativação pelo CPF), porém definindo automaticamente **`situacao = 'C'` (Cancelado)**, **`motivo_cancelamento = 'Cancelado por não pagamento de adesão.'`** (com `data_cancelamento` preenchida) e marcando a parcela `'0000'` como **`situacao_parcela = 'CANCELADA'`**.
   * **C. Adesões Recentes sem Baixa (`INSCRICAO >= Data_Migracao - 180 dias` e parcela `'0000'` não paga — Erro de Operação):**
     * Como no atendimento presencial o cliente já pagou a adesão no ato do cadastro e a ausência de baixa na `'0000'` decorre de esquecimento operacional da colaboradora (o que impedia o legado de gerar o 1º carnê), listar todos esses registros separadamente no **Relatório Prévio de Saneamento** antes da virada;
     * Para os registros confirmados, liquidar a parcela `'0000'` na migração (`situacao_parcela = 'PAGA'`, `origem_liquidacao = 'LEGADO'`) e **inserir automaticamente o cliente na `fila_geracao_carnes` (`status = 'PENDENTE'`)** para emissão imediata do seu 1º carnê no sistema novo.
7. **Normalização Global de Texto (`MAIÚSCULAS`, `SEM ACENTOS`, `SEM CARACTERES ESPECIAIS` e `SEM ESPAÇOS EXTRAS`):**
   * Durante a migração do `ABAC.FDB` para o PostgreSQL, aplicar conversão para **MAIÚSCULAS, remoção de acentos/cedilha, remoção de caracteres especiais/pontuações** (substituindo `[^A-Z0-9 ]` por espaço) **e remoção de espaços extras no início, no fim e duplicados no meio** (`REGEXP_REPLACE(TRIM(...), '\s+', ' ', 'g')`) em 100% dos campos de texto de negócio (nomes, endereços, bairros, cidades, observações, motivos, etc.), preservando em formato original apenas exceções técnicas (e-mails, URLs, `@instagram` e hashes de senha).
   * **Proteção contra campo obrigatório zerado após limpeza:** Na auditoria real da base `ABAC.FDB`, foram encontrados registros cujo campo obrigatório continha apenas pontuação (ex.: `BAIRRO = '.'`). Quando um campo `NOT NULL` (como `endereco`, `bairro` ou `cidade`) ficar vazio após a remoção de caracteres especiais, preencher com **`NAO INFORMADO`** na carga e listar o registro no **Relatório Prévio de Saneamento** para regularização cadastral (evitando quebra na migração e rejeição futura no Segmento `Q` do CNAB 240).
8. **Inclusão no Seed e Vínculo dos Usuários Técnicos (`MIGRACAO_LEGADO` e `INTEGRACAO_API_SICOOB`):**
   * O script de **seed inicial** do banco deve criar obrigatoriamente dois usuários técnicos com `ativo = FALSE` (senha aleatória inutilizável, bloqueados para login humano): **`MIGRACAO_LEGADO`** (`MIGRACAO DO SISTEMA LEGADO`) e **`INTEGRACAO_API_SICOOB`** (`INTEGRACAO AUTOMATICA API SICOOB`, para futuras liquidações automáticas via webhook/API).
   * Na carga de `PARCELAS`, atribuir o `id` de `MIGRACAO_LEGADO` ao campo `liquidado_por_usuario_id` *(ex-`baixado_por_usuario_id`)* de todas as parcelas legadas já pagas, viabilizando a constraint `CHECK (data_pagamento IS NULL OR liquidado_por_usuario_id IS NOT NULL)`.
9. **Saneamento Manual Obrigatório de Nomes com Anotações e Informações Variadas (Varredura Prévia pela IA):**
   * **Problema Real Encontrado no `ABAC.FDB`:** No sistema legado, foram digitadas informações operacionais e recados variados misturados diretamente dentro do campo `NOME` (em `CLIENTES`, `DEPENDENTES`, `PESSOAJURIDICA`, `FUNCIONARIOSPESSOAJURIDICA` e `DEPFUNCPESSOAJURIDICA`), como textos entre parênteses (ex.: `(UNIDADE)`, `(ENTREGAR NA FILIAL)`, indicações de destino/retirada), números, barras, abreviações de status ou parênteses truncados no limite de caracteres.
   * **Proibição de Limpeza Automática Cega:** A retirada dessas informações extras nos nomes **deve ser feita manualmente**, **nunca** por exclusão automática no script de migração — para evitar cortar partes do nome verdadeiro da pessoa ou perder informações operacionais que precisem ser conferidas/movidas para o campo adequado.
   * **Procedimento Obrigatório Antes da Carga Final:**
     1. **Varredura pela IA:** Solicitar à IA que vasculhe integralmente o `ABAC.FDB` (titulares PF, dependentes PF, empresas PJ, funcionários PJ e dependentes PJ) e identifique todos os registros cujo campo `NOME` contenha parênteses, caracteres especiais/pontuação, números, palavras/recados operacionais (ex.: indicações de unidade, entrega, envio, cancelamento, observações) ou qualquer padrão incomum;
     2. **Listagem para Conferência Manual:** Gerar um relatório local (protegido no `.gitignore` / fora do Git por LGPD) listando esses registros para conferência manual e limpeza pela equipe responsável;
     3. **Aplicação Pós-Aprovação:** Somente após a revisão manual e limpeza aprovada pela equipe, aplicar os nomes corrigidos na carga definitiva para o PostgreSQL (respeitando também a regra global de MAIÚSCULAS, sem acentos e sem caracteres especiais).
10. **Migração de `CONVENIOS` + `EMPRESA` $\to$ `unidades`, Unificação de `LEOPOLDINA`, Consolidação `mapa_unidades` e Unidades Inativas:**
    * Migrar `CONVENIOS` (`0..19`) diretamente para `unidades` preservando os IDs originais, mesclando os dados cadastrais oficiais de `EMPRESA` (CNPJ, Razão Social e Logomarca SVG no Storage) na matriz (`id = 4` / `JUIZ DE FORA`, `eh_matriz = TRUE`).
    * **Unificar os dois registros de `LEOPOLDINA` (`14` e `15`)** redirecionando todos os vínculos de clientes/adesões para o ID único mantido.
    * Marcar unidades encerradas (como `LEOPOLDINA`) com **`ativo = FALSE`** *(**nunca** cancela nem bloqueia clientes ativos dessa unidade — apenas impede novos cadastros para a unidade encerrada e impede sugerir malote para a filial, direcionando os carnês desses associados para envio pelos **Correios** ou retirada na unidade ativa!)*.
    * **Validação Obrigatória do Agrupamento Operacional (`mapa_unidades`):** No script real usado atualmente pelo usuário na análise do plano funerário, os códigos históricos `0..19` de `CONVENIOS` são agrupados em **6 unidades operacionais**: `0, 2, 8` $\to$ `RIO NOVO`; `1, 3` $\to$ `BOM JARDIM DE MINAS`; `5` $\to$ `LIMA DUARTE`; `7` $\to$ `ANDRELANDIA`; `10` $\to$ `SANTOS DUMONT`; `4, 6, 9, 11..19` $\to$ `JUIZ DE FORA`. Antes da carga definitiva, confirmar com o usuário quais códigos encerrados devem permanecer apenas como registros históricos com `ativo = FALSE` vs. quais associados devem ser remanejados diretamente para sua unidade ativa de atendimento (ex.: Rio Novo, Bom Jardim de Minas ou Juiz de Fora).
11. **Saneamento Idempotente dos 5 Estados Bancários CNAB (`PARCELAS.REGISTRADO`):**
    * Aplicar de forma **100% idempotente** a regra de mapeamento e correção do item **`1.22`** (corrigindo os ~3.597 títulos pagos no banco que foram rebaixados para `'N'` pelo bug legado do retorno `'03'`: `REGISTRADO = 'N'` com `DTPAG IS NOT NULL` e `VALOR_COMP > 0` $\to$ `'LIQUIDADO_BANCO'`; com `VALOR_COMP = 0` $\to$ `'BAIXADO'`; `REGISTRADO = 'B'` $\to$ `'BAIXADO'`; `'S'` pago no banco $\to$ `'LIQUIDADO_BANCO'`; demais `'S'` $\to$ `'REGISTRADO'`; `'N'` em aberto $\to$ `'REJEITADO'`; `NULL` $\to$ `'NAO_REGISTRADO'`).
12. **Avaliação Prévia Obrigatória de Contratos PJ Antes da Migração (`PESSOAJURIDICA`):**
    * **Lembrete Operacional Pré-Virada:** Antes de executar a migração definitiva, realizar verificação manual para confirmar se existe alguma **Pessoa Jurídica com contrato realmente ativo** no momento da virada (pois o sistema legado não reflete sozinho se o contrato corporativo segue vigente na prática).
    * **Regra de Carga:** **Só migrar a carteira PJ se houver contrato ativo.** Havendo migração PJ, aplicar validação matemática de `CNPJ` (`UNIQUE` + `cnpj_legado_bruto`), migração de telefones (`CEL -> 1`, `COMERCIAL -> 2`, `FAX/RESIDENCIAL -> 3`) e migração de `PESSOAJURIDICA.CONTATO` para `clientes_pj_contatos`.
13. **Levantamento de Baixas Zeradas (`VALOR_PAGO = 0` / `11/11/1111`), Datas Inconsistentes e Carnês Anômalos (ex.: `2028`):**
    * **Baixas Zeradas fora da `'ÚNICA'`:** Levantar estatisticamente todas as parcelas com `DTPAG IS NOT NULL` e `COALESCE(VALOR_PAGO, 0) = 0` que não pertencem à cascata da `'ÚNICA'`, separando especialmente as marcadas com a data simbólica **`11/11/1111`** (cortesias/isenções manuais no legado) das consolidações `'DEBIT'`. Na carga definitiva, **redefinir datas `11/11/1111` para a data da migração** e classificar corretamente em `ISENTA_CORTESIA` / `PERDOADA` / `RENEGOCIADA`.
    * **Datas Inconsistentes e Carnês em Anos Futuros (ex.: `2028`):** Levantar todos os carnês/parcelas gerados com datas anômalas (causadas no legado por baixa de adesão digitada com ano futuro) e datas impossíveis. **Não alterar à força vencimentos de títulos já registrados no banco** — listar esses casos no **Relatório Prévio de Saneamento** para definição caso a caso (evitando colisões futuras em 2028+).
14. **Mapeamento Histórico de `conta_bancaria_id` e `origem_liquidacao` com as Contas Reais (Caixa `104` + Sicoob `756`):**
    * Cadastrar as **duas contas bancárias reais** da associação em `contas_bancarias` (**Caixa `104`** e **Sicoob `756`**).
    * Na carga de `PARCELAS`, aplicar de forma **100% idempotente** (`liquidado_por_usuario_id = MIGRACAO_LEGADO` em todas as liquidações legadas):
      * `DTPAG IS NOT NULL` + `COALESCE(VALOR_COMP, 0) > 0` + `NOSSONUMERO IS NULL` $\to$ conta real **Caixa (`104`)**, `origem_liquidacao = 'LEGADO_CAIXA'`, `forma_pagamento = 'BOLETO_BANCARIO'`;
      * `DTPAG IS NOT NULL` + `COALESCE(VALOR_COMP, 0) > 0` + `NOSSONUMERO IS NOT NULL` $\to$ conta real **Sicoob (`756`)**, `origem_liquidacao = 'LEGADO_SICOOB'`, `forma_pagamento = 'BOLETO_BANCARIO'`;
      * `DTPAG IS NOT NULL` + `COALESCE(VALOR_COMP, 0) = 0` + `COALESCE(VALOR_PAGO, 0) > 0` $\to$ `origem_liquidacao = 'LEGADO_MANUAL'`, `forma_pagamento = 'LEGADO'` (e `conta_bancaria_id` definida pelo `NOSSONUMERO` / `CLIENTES.BANCO`);
      * Parcelas **em aberto**: `NOSSONUMERO IS NOT NULL` ou `CLIENTES.BANCO = 2` $\to$ conta real **Sicoob (`756`)**; sem `NOSSONUMERO` e `CLIENTES.BANCO = 1` $\to$ conta real **Caixa (`104`)** (aceitando `NULL` apenas para registros residuais sem pista).
15. **Mapeamento Pré-Virada de `lgpd_aceito_em` e `data_atualizacao_contratual` (`ABAC.FDB` + `Planilha Provisória` $\to$ PostgreSQL):**
    * Antes da migração definitiva, cruzar a base saneada do `ABAC.FDB` com a **`Planilha Provisória`** real mantida pelo usuário (origem da antiga tabela temporária manual `TESTE`, onde constam todos os associados que já assinaram atualização contratual pós-2022/LGPD, reativação ou adesão) para preencher com segurança `clientes_pf.lgpd_aceito_em` (e `data_atualizacao_contratual`) — deixando `lgpd_aceito_em = NULL` apenas para quem ainda não regularizou o termo LGPD, sem jamais confundir essa data com `updated_at` (edição cadastral), e aposentando definitivamente a tabela manual `TESTE` e o script do FlameRobin!
16. **Estratégia de Migração Limpa (Base Ativa/Recente) + Arquivo Morto Congelado (`ABAC.FDB` $\to$ SQL Legado no PostgreSQL `schema legado_arquivo`) + Rotina de Comunicação e Resgate na Reativação *(Regras de Corte a Definir no Momento da Migração)*:**
    * **Objetivo:** Manter o banco operacional novo (`associados`/`financeiro`) impecavelmente limpo desde o Dia 1 — filtrando fora cadastros cancelados muito antigos e os **"ativos fantasmas"** (clientes marcados como `'A'` no legado mas sem pagamento há anos) e reduzindo drasticamente o esforço de saneamento manual — **sem perder o histórico de ex-clientes** caso retornem no futuro.
    * **A. Migração Fiel do `ABAC.FDB` para o Novo `.sql` do Arquivo Morto (`schema legado_arquivo` no PostgreSQL — Sem Firebird em Produção):**
      * **Não instalar Firebird 2.5 no servidor:** Criar um script `.sql` dedicado de estrutura e carga 100% fiel e idempotente (`ABAC.FDB` $\to$ PostgreSQL `schema legado_arquivo`), armazenando apenas as tabelas históricas necessárias (`legado_clientes`, `legado_dependentes`, `legado_carnes`, `legado_parcelas` e, se aplicável, `legado_pessoajuridica`/`legado_funcionarios`), acrescidas das colunas auxiliares `cpf_limpo VARCHAR(11)` (indexado), índice trigrama em `nome`, `resgatado_para_novo BOOLEAN NOT NULL DEFAULT FALSE`, `resgatado_em TIMESTAMPTZ`, `resgatado_por_usuario_id BIGINT` e `anonimizado_lgpd_em TIMESTAMPTZ`.
      * **Blindagem de Acesso no Banco:** O papel `sgc_app_interno` recebe permissão **somente leitura (`SELECT`)** sobre os dados históricos de `legado_arquivo` e **`UPDATE` estritamente restrito** às colunas de controle (`resgatado_*` e anonimização LGPD exclusiva do `ADMINISTRADOR_MASTER`), preservando o arquivo congelado intacto (~200 MB fixos, sem crescimento).
    * **B. Definição da Linha de Corte (Executar SOMENTE no Momento da Migração):**
      * Somente na época da virada, rodar levantamento estatístico anônimo (somente totais, zero exposição de PII) no `ABAC.FDB` separando clientes ativos reais, **"ativos fantasmas"** sem pagamento há 1/2/3/5+ anos, cancelados/inativos por faixa temporal e registros da `Planilha Provisória` (Funeral/LGPD);
      * Com os números reais em mãos, definir com o usuário a regra oficial de corte: quais clientes sobem limpos para os 5 schemas operacionais principais vs. quais permanecem arquivados apenas em `legado_arquivo`.
      * **Trava Obrigatória Anti-Colisão de Números:** Independentemente de quantos clientes fiquem em `legado_arquivo`, inicializar obrigatoriamente `seq_adesao_numero`, `seq_carne_numero` e `seq_nosso_numero` do banco novo **estritamente acima do `MAX()` global de todo o `ABAC.FDB`**, garantindo que todos os números históricos fiquem reservados para futuros resgates sem jamais colidir!
    * **C. Rotina Obrigatória no Backend de Comunicação entre o Banco Novo e `legado_arquivo` (Busca + Resgate Sob Demanda + Perdão Automático):**
      1. **Busca Encadeada no Cadastro de Novo Titular PF:** Ao informar um CPF para novo cadastro PF, o backend consulta primeiro `associados.clientes_pf`; não encontrando, consulta automaticamente `legado_arquivo.legado_clientes` por `cpf_limpo` (`WHERE resgatado_para_novo = FALSE`). *(Disponibilizar também tela auxiliar **"Pesquisar no Arquivo Morto"** por Nome ou Número de Adesão antigo para casos em que o CPF legado estava inválido/em branco.)*
      2. **Detecção de Ex-Titular:** Encontrando o CPF no `legado_arquivo`, o sistema interrompe a criação de nova adesão do zero, exibe resumo do cadastro antigo (número original, datas e situação) e oferece **"Importar Histórico e Iniciar Reativação"**.
      3. **Importação Atômica ("Tudo ou Nada") + Perdão Automático de Dívidas Antigas:** Ao confirmar, o backend executa em 1 única transação:
         * Cria `associados.adesoes` + `associados.clientes_pf` **preservando o `adesoes.numero` original** (com sanitização MAIÚSCULAS/sem acento);
         * Importa antigos dependentes em `associados.dependentes_pf` com `ativo = FALSE` (para o operador escolher quem reativar ou incluir novos);
         * Importa os carnês (`financeiro.carnes`) e toda a ficha financeira histórica (`financeiro.parcelas`) convertidos ao padrão moderno (`origem_liquidacao = 'LEGADO'`, estados CNAB saneados);
         * **Perdão Automático no Arquivo Morto (Regra Fechada):** Todas as parcelas que ainda constavam abertas/vencidas no `legado_arquivo` são importadas já automaticamente liquidadas como **`situacao_parcela = 'PERDOADA'`** (`origem_liquidacao = 'PERDAO_DIVIDA'`, `valor_pago = 0.00`, observação *"Perdão automático no resgate do arquivo morto legado"*) — **sem exigir negociação de dívida nem autorização de superior**;
         * Marca `resgatado_para_novo = TRUE`, `resgatado_em = NOW()`, `resgatado_por_usuario_id` no `legado_arquivo` (impedindo reimportação duplicada) e registra auditoria (`auditoria_eventos` + `historico_contratos`);
         * Encaminha imediatamente o cliente para o fluxo normal de **Reativação** (`Taxa de Reativação + 1ª Mensalidade`, com isenção da Taxa de Manutenção Anual no 1º carnê pós-reativação).
      4. **Anonimização LGPD no Arquivo Morto:** Ação exclusiva do **`ADMINISTRADOR_MASTER`** (auditada) para anonimizar os dados pessoais de um ex-cliente específico em `legado_arquivo` mediante solicitação formal de eliminação pela LGPD.
17. **Acervo Histórico de Retornos (`.RET` Sicoob + Caixa) e Remessas (`.REM`) Legados *(Decisão Fechada)*:**
    * Subir todos os arquivos `.RET` antigos (Sicoob e Caixa) e eventuais `.REM` para `PRIVATE_DOCS` e catalogá-los em `lotes_arquivos` com `hash_sha256` em modo **somente-consulta** (zero reprocessamento financeiro), servindo simultaneamente como acervo probatório centralizado e trava automática contra reimportação acidental de retornos antigos. Já os `.TXT` antigos de gráfica não precisam subir — apenas os resumos históricos das rodadas (`CARNE.REMESSA`) são preservados em `lotes_geracao_carnes`.

---

## 3. Protocolo Obrigatório de Execução e Validação de Conformidade

> **Regra para quando formos aplicar as alterações no `02_schema_postgresql_moderno.sql` e demais documentos:**

1. **Leitura Integral e Cruzada Prévia:**
   * Antes de editar qualquer arquivo estrutural, ler **todos** os documentos da pasta `especificacao_tecnica/` (`01` a `08`) e o `DOCUMENTO_REQUISITOS_E_ESPECIFICACAO_SGC.md` para garantir visão completa de coerência e concordância entre banco, regras de negócio, telas, CNAB e relatórios.
2. **Varredura de Impacto em Cada Alteração (Zero Referências Órfãs):**
   * A cada mudança aplicada (ex.: remover ou renomear um `ENUM`, tabela, coluna, `SEQUENCE` ou constraint), varrer **todo o `.sql` e os demais documentos** para atualizar ou eliminar todas as referências dependentes (`DEFAULT`, `REFERENCES`, `INDEX`, `CHECK`, regras financeiras, endpoints e relatórios) — evitando que um item removido continue aparecendo em outro trecho (como remover `'PF_PRE_IMPRESSO'` do enum e esquecê-lo em `DEFAULT` ou em índices/telas).
3. **Interrupção Diante de Quebra de Conformidade (Sem Loop de Revisão):**
   * Se qualquer alteração proposta entrar em conflito com outra tabela, regra financeira, layout bancário, tela ou relatório, **não improvisar nem aplicar silenciosamente**: parar antes da edição, explicar o contexto completo do conflito, orientar com as alternativas e fazer perguntas objetivas ao usuário até fechar uma decisão definitiva.
4. **Conferência Global Pós-Edição:**
   * Ao concluir as atualizações, revisar o `02_schema_postgresql_moderno.sql` de ponta a ponta (tipos, FKs, `DEFAULT`s, `CHECK`s, índices, `SEQUENCE`s e auditoria `created_by`/`updated_by`) e confirmar alinhamento integral com `03`, `04`, `05`, `06`, `07` e `08`.
5. **Documentação Obrigatória de Campos Não Óbvios no `.sql` (`COMMENT ON` e Comentários Inline):**
   * Ao refatorar/gerar o `02_schema_postgresql_moderno.sql`, todo campo, flag, enum ou regra cujo significado ou uso prático não seja imediatamente óbvio pelo nome (ex.: `ordem` em `categorias` e `parceiros_destaques`, `exige_autorizacao`, `bloqueio_divulgacao_valores`, `exibir_valores_guia_publico`, `nivel_patrocinio`, **`permitir_escolha_modalidade_pf`**, **`modalidade_cobranca`**, **`vigencia_inicio`/`vigencia_fim`**, **`dias_carencia_primeiro_carne_adesao`**, **`dias_carencia_primeiro_carne_reativacao`**, **`dia_corte_inclusao_pj`**, **`modalidade_taxa_*_pj`**, **`taxa_adicao_dependente_pf`**, **`limite_maximo_dependentes_pf`**, **`idade_maxima_adesao_titular`**, **`validade_carteirinha_provisoria_mes_carne_dias`**, **`validade_carteirinha_provisoria_outros_dias`**, **`deleted_at`/`deleted_by`**, **`liquidado_por_usuario_id`**, **`origem_liquidacao`**, **`download_em`**, **`validade_autorizacao_dias`**, **`recorrente_anual`** em `unidades_dias_nao_uteis`, **`canal_atendimento`**, **`email_invalido_bounce`**, **`tags_requisito`**, **`repasse_medico_*` / `repasse_clinica_*`**, **`carencias_regras`**, **`tolerancia_parcelas_atraso`**, **`tolerancia_parcelas_aplicada`**, **`idade_maxima_adesao_meses`**, **`dia_corte_envio_fornecedor`**, **`dias_retencao_backup_nuvem`**, **`manter_minimo_backups_nuvem`**, **`bloquear_expurgo_backup_nao_baixado`**, **`expira_em`/`excluido_storage_em`**, **`storage_bucket`/`sha256_hash`**, **`token_version`**, **`dias_validade_dispositivo_confiavel`**, **`minutos_inatividade_sessao_interna`/`externa`**, **`valor_taxa_embutida`**, **`valor_desconto_comercial`**, códigos herdados, e a **distinção entre `planos` [pacote mensal do associado em `parceiros_planos_elegiveis`] vs. `convenios` [faixa de preço no atendimento em `parceiros_precos_beneficios`]**, etc.) **deve** receber comentários claros no próprio `.sql` — usando **comentários inline (`-- ...`)** junto à definição da coluna **e/ou** comandos **`COMMENT ON COLUMN` / `COMMENT ON TABLE`** do PostgreSQL, explicando em linguagem direta o que o campo representa e como deve ser usado.
6. **Conversa Obrigatória Pré-Deploy (Servidores, Capacidade e Arquitetura de Nuvem):**
   * Antes de publicar o sistema em produção, reservar uma conversa dedicada com o usuário para definir: quantos servidores/serviços serão utilizados, o papel de cada um (Frontend, Backend/API, PostgreSQL, Redis, Object Storage e Backups), estimativa realista de armazenamento e processamento (CPU/RAM) e as melhores opções de provedores/planos para segurança e custo-benefício.
