# 07 — Pendências de Migração (ETL) e Ajustes no Schema Moderno

> **Propósito deste Documento:** Registrar problemas, lacunas de modelagem e decisões técnicas descobertas durante a revisão conjunta dos schemas (`01_schema_firebird_legado.sql` e `02_schema_postgresql_moderno.sql`). Este arquivo serve como **memória oficial para a IA Agêntica** revisar o `02_schema_postgresql_moderno.sql` antes do congelamento do banco e implementar corretamente o script de migração (`Firebird -> PostgreSQL`).
>
> **Status:** Concluído — Todas as 61 tabelas, regras de negócio, identidade única/RBAC, catálogo de índices e checklist ETL fechados; pronto para refatoração final do `02_schema_postgresql_moderno.sql`.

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
  * *Compatibilidade na Migração:* Como o bloqueio cruzado (Titular PF $\times$ Dependente PF) fica no **backend**, a carga inicial do `ABAC.FDB` não quebra caso haja registros históricos cruzados assinados no legado.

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
  * **Regra Universal de Carnê (1 Parcela = 1 Carnê):** Toda e qualquer parcela/boleto do sistema pertence obrigatoriamente a **1 e somente 1 carnê** (`carnes`, via `num_carne NOT NULL`): carnê anual PF (`CARNE_PF`), fatura mensal PJ (`BOLETO_PJ`), taxa de adesão (`ADESAO`), taxa de reativação (`REATIVACAO`), acordo/renegociação (`RENEGOCIACAO`) ou cobrança de 2ª via (`SEGUNDA_VIA`).
  * **Regra interna do banco de dados:** Alterar a unicidade estrutural da lâmina para **`(num_carne, anomes)`** (garantindo que não haja repetição dentro do mesmo carnê, mas permitindo novos carnês em reativações, reemissões no mesmo ano e acordos sem precisar da gambiarra `'YY98'`).
  * **Preservação visual no Boleto e Carnê:** Essa alteração é **estritamente interna no banco de dados** — as colunas `num_adesao` e `anomes` permanecem intactas na tabela `parcelas` e continuam sendo exibidas normalmente no campo **`Nº do Documento`** do boleto/carnê (conforme padrão do item **1.5**), garantindo que colaboradoras e associados identifiquem facilmente a competência (`anomes`) mesmo quando várias parcelas atrasadas caírem no mesmo vencimento.
  * **Classificação de Origem (`tipo_parcela`) e Status Financeiro (`situacao_parcela`):**
    * **`tipo_parcela_enum` (`tipo_parcela`):** Define a natureza/origem exata de cada parcela:
      1. `MENSALIDADE_PF` (parcelas mensais comuns `01/12`..`12/12` do carnê PF);
      2. `COTA_UNICA_ANUAL` (lâmina opcional `'ÚNICA'` com desconto anual — nunca gera inadimplência);
      3. `FATURA_MENSAL_PJ` (boleto mensal corporativo de empresa PJ);
      4. `TAXA_ADESAO` (taxa inicial `'0000'` de entrada PF ou PJ — configurada separadamente para PF e PJ na área administrativa; no **PF** usa sempre o valor oficial configurado, podendo ser `0,00` temporariamente em campanhas promocionais; no **PJ** incide **por funcionário** e permite isentar ou negociar valor no contrato PJ);
      5. `TAXA_REATIVACAO` (taxa de retorno/reativação de ex-cliente PF ou PJ — mesma regra: valores separados para PF e PJ na administração; **PF** segue a tabela vigente ou campanha temporária `0,00`, enquanto **PJ** incide **por funcionário** com opção de isentar ou negociar no contrato PJ);
      6. `TAXA_MANUTENCAO` (taxa de manutenção anual do contrato PF ou PJ — configurada separadamente para PF e PJ na administração; no **PF** vai somada/embutida na parcela `'01/12'` e na `'UNICA'` a partir do 2º ano, registrada em `valor_taxa_manutencao_embutida NUMERIC(12,2) NOT NULL DEFAULT 0.00`, sem isenção individual na ficha; no **PJ** incide **por funcionário**, permitindo isentar ou negociar o valor no contrato PJ como margem comercial);
      7. `ACORDO_RENEGOCIACAO` (parcelas `REN 01/M`..`REN M/M` de acordo parcelado ou consolidação `'DEBIT'`);
      8. `TAXA_SEGUNDA_VIA` (cobrança futura de emissão de 2ª via de cartão/carnê).
    * **`situacao_parcela_enum` (`situacao_parcela`):** Define o estado financeiro no ciclo de vida da parcela:
      1. `ABERTA` (não paga: *A Vencer* se `data_vencimento >= CURRENT_DATE`, ou *Vencida/Inadimplente* se `data_vencimento < CURRENT_DATE`);
      2. `PAGA` (liquidada com entrada financeira real no caixa/banco: `valor_pago > 0`);
      3. `QUITADA_POR_UNICA` (mensalidade `01/12`..`12/12` baixada em cascata com `valor_pago = 0.00` pelo pagamento da `COTA_UNICA_ANUAL`);
      4. `RENEGOCIADA` (parcela original atrasada encerrada com `valor_pago = 0.00` e transferida para um acordo `ACORDO_RENEGOCIACAO` ainda em andamento);
      5. `QUITADA_POR_ACORDO` (status assumido automaticamente pelas parcelas originais `RENEGOCIADA`, mantendo `valor_pago = 0.00` para não duplicar o caixa, no exato momento em que o cliente termina de pagar todas as $M$ parcelas do acordo vinculado);
      6. `PERDOADA` (parcela antiga dispensada com `valor_pago = 0.00` mediante autorização de alçada de Gerente/Administrador na reativação);
      7. `CANCELADA` (parcela futura de carnê interrompido/cancelado, preservando 100% da auditoria sem `DELETE` físico).
  * **Trava contra mensalidade duplicada:** Para evitar cobrança mensal duplicada sem bloquear acordos parcelados no mesmo mês (ex.: mensalidade `2610` em um carnê `CARNE_PF` + parcela `02/04` do acordo também em `2610` em um carnê `RENEGOCIACAO` distinto), a restrição de "apenas 1 parcela ativa por mês" aplica-se no backend apenas a **carnês mensais regulares (`CARNE_PF` / `BOLETO_PJ`)**, permitindo a convivência com carnês de `RENEGOCIACAO` (e como estarão em `num_carne` diferentes, `(num_carne, anomes)` nunca colide).
  * Taxas de adesão (`'0000'`) e reativações (`'REATIVACAO'`) nascem **`ABERTA`** dentro de seu próprio `num_carne` (`ADESAO` / `REATIVACAO`) e exigem liquidação (manual ou automática) como gatilho para efetivar o cliente e liberar a geração do carnê.

---

### 1.3 Fila de Geração de Carnês (`fila_geracao_carnes`) e Isenção da Taxa de Manutenção Anual Pós-Reativação
* **Conceito de Negócio (Taxa de Adesão vs. Taxa de Manutenção Anual):**
  * No 1º ano (entrada do associado), cobra-se a **Taxa de Adesão** (`TAXA_ADESAO`, ou `TAXA_REATIVACAO` no retorno de ex-cliente). Por isso, o 1º carnê `CARNE_PF` (`12+1`) nunca possui acréscimo na `01/12` nem na `ÚNICA`.
  * A partir do 2º ano (renovações anuais subsequentes de PF), aquele valor adicional somado à parcela `'01/12'` ($M + A$) e à `'ÚNICA'` ($(12 \times M \times 0,80) + A$) é oficialmente a **Taxa de Manutenção Anual** (que tem a mesma natureza da taxa de adesão, porém cobrada anualmente na renovação do carnê PF).
  * **Regra Comercial — Separação Estrita entre PF e PJ:**
    * **Configuração Separada na Área Administrativa:** As taxas padrão (**Taxa de Adesão**, **Taxa de Reativação** e **Taxa de Manutenção Anual**) são configuradas **separadamente para PF e para PJ** na área administrativa.
    * **Pessoa Física (PF):** **Não** possui isenção nem valor negociado individual na ficha do cliente — utiliza sempre o valor oficial configurado no plano/administração. Caso a associação realize uma **campanha promocional de isenção**, basta configurar temporariamente a taxa como `0,00` na área administrativa durante o período da campanha.
    * **Pessoa Jurídica (PJ):** As taxas incidem **por funcionário** (como se cada funcionário fosse um cadastro PF distinto — ex.: contrato PJ com 10 funcionários gera 10 taxas de manutenção). Por isso os valores padrão de PJ são configurados à parte (para não ficarem inviáveis ao multiplicar pelos funcionários) e, na tela do contrato PJ, existe opção explícita para **isentar** ou **informar um valor negociado** como margem comercial (respeitando a alçada definida na matriz RBAC).
* **Necessidade Real na Reativação PF:**
  * Quando um cliente PF passa por **Reativação**, ele já paga a taxa de reativação no ato (ou tem sua condição aprovada), portanto o **primeiro carnê `CARNE_PF` (`12+1`) gerado após a reativação NÃO deve cobrar a Taxa de Manutenção Anual** ($A = 0,00$), exatamente como ocorre no 1º carnê de um cliente novo.
  * **Proteção contra conflito com Renegociação:** Um carnê de **`RENEGOCIACAO`** (que pode ocorrer antes ou depois da reativação) **nunca** cobra taxa de manutenção anual e **nunca** consome nem zera a isenção do cliente.
* **Ação no Schema (Modelo Híbrido: Fila + Varredura — Bloco 6, Especificação Fechada):**
  * **Colunas Fechadas de `fila_geracao_carnes`:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `num_adesao INTEGER NOT NULL REFERENCES adesoes(numero)`, `tipo_origem tipo_origem_fila_carne_enum NOT NULL` (`ADESAO`, `REATIVACAO`, `REABERTURA_ANULACAO`, `INCLUSAO_MANUAL`), `parcela_gatilho_id BIGINT REFERENCES parcelas(id)`, `isento_taxa_manutencao BOOLEAN NOT NULL DEFAULT TRUE`, `status status_fila_carne_enum NOT NULL DEFAULT 'PENDENTE'` (`PENDENTE`, `PROCESSADO`, `CANCELADO`), `carne_gerado_numero INTEGER REFERENCES carnes(numero)` *(nasce `NULL` enquanto `PENDENTE`, preenchido automaticamente quando o carnê nasce)*, `processado_em TIMESTAMPTZ` *(nasce `NULL`, preenchido na geração)*, `observacoes TEXT`, `created_at`, `updated_at`, `created_by`, `updated_by`.
  * **Trava:** Índice único parcial `(num_adesao) WHERE status = 'PENDENTE'` (garante no máximo 1 pedido pendente de carnê anual `12+1` por associado na fila ao mesmo tempo).
  * **Regra Estrita da Fila e da Remessa de Carnês:**
    * Apenas pedidos de carnê padrão **`12+1` (`tipo_carne = 'CARNE_PF'`)** entram em `fila_geracao_carnes` (disparados automaticamente na quitação da taxa de `ADESAO` ou `REATIVACAO` PF, ou reabertos na anulação de carnê com erro).
    * Boletos de **`ADESAO`** (1 boleto), **`REATIVACAO`** (1 boleto), **`RENEGOCIACAO`** (acordo) e **`SEGUNDA_VIA`** **nunca** entram nessa fila nem na remessa periódica de geração de carnês — são impressos/enviados diretamente ao associado pelo operador no ato da operação.
  * Na geração periódica de carnês (`CARNE_PF`), o sistema combina: (1) os itens com `status = 'PENDENTE'` de `fila_geracao_carnes` (sempre com Taxa de Manutenção Anual $A = 0,00$) e (2) a varredura de renovação dos clientes ativos existentes que atingiram o gatilho da `10/12` quitada dentro da janela de 60 dias (com $A = \text{taxa\_manutencao\_anual\_pf}$ de `configuracoes_sistema`).
  * *(Opcionalmente, manter também `isento_taxa_proxima_renovacao BOOLEAN NOT NULL DEFAULT FALSE` em `clientes_pf` como trava redundante, consumida **exclusivamente** por `tipo_carne = 'CARNE_PF'`.)*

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
     * *(Dígitos `7`, `8`, `9` e `0` livres para rotinas futuras. **Regra da "Foto Congelada":** ao nascer a parcela, o `numero_documento_boleto` fica gravado e imutável na parcela — jamais alterar boletos já gerados nem reaproveitar um dígito já usado para outra finalidade. **Ajuda Rápida / "Colinha de Códigos":** o sistema deve exibir uma legenda fixa acessível a **todos os colaboradores internos** explicando o significado de cada dígito.)*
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
* **Necessidade Real:** Permitir que $N$ parcelas vencidas (ex.: 4 parcelas de R\$ 25,00 = R\$ 100,00) sejam renegociadas com a possibilidade de **valor de Entrada no ato** (opcional, pago no balcão ou boleto imediato) + parcelamento do saldo restante em $M$ novas parcelas de acordo (ex.: entrada de R\$ 20,00 + saldo de R\$ 80,00 em 3x, ou sem entrada em 3x de R\$ 33,34 + 2x R\$ 33,33, podendo ter valores que não são múltiplos das parcelas originais, além de juros ou descontos).
* **Regra de Arredondamento / Sobra de Centavos (Diferença na 1ª Parcela do Parcelamento):** Quando a divisão do saldo parcelado ($V_{\text{parcelado}} = V_{\text{total}} - V_{\text{entrada}}$) por $M$ parcelas gerar sobra/resíduo de centavos ($V_{\text{base}} = \text{TRUNC}(V_{\text{parcelado}} / M,\; 2)$ e $\text{sobra} = V_{\text{parcelado}} - (M \times V_{\text{base}})$), **essa diferença entra obrigatoriamente na 1ª parcela do parcelamento (`REN 01/M`)** ($V_1 = V_{\text{base}} + \text{sobra}$ e $V_{2\dots M} = V_{\text{base}}$), garantindo que Entrada + soma das $M$ parcelas fechem 100% com o valor negociado sem perda de centavos.
* **Ação no Schema e Ciclo de Vida das Parcelas Originais vs. Acordo (Bloco 4 — Especificação Fechada):**
  * **`renegociacoes`:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `num_adesao INTEGER NOT NULL REFERENCES adesoes(numero)`, `unidade_id INTEGER NOT NULL REFERENCES unidades(id)` *(preenchida automaticamente pela unidade ativa do usuário no ato do acordo, preservando histórico caso o colaborador mude de filial)*, `carne_acordo_numero INTEGER NOT NULL REFERENCES carnes(numero)`, `data_acordo DATE NOT NULL DEFAULT CURRENT_DATE`, `valor_original_total NUMERIC(12,2) NOT NULL CHECK (> 0)`, `valor_desconto NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (>= 0)`, `valor_acrescimo NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (>= 0)`, `valor_negociado_total NUMERIC(12,2) NOT NULL CHECK (> 0)`, `valor_entrada NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (>= 0)`, `quantidade_parcelas SMALLINT NOT NULL CHECK (>= 1)`, `status status_renegociacao_enum NOT NULL DEFAULT 'EM_ANDAMENTO'` (`EM_ANDAMENTO`, `QUITADO`, `CANCELADO`), `autorizacao_excecao_id BIGINT REFERENCES autorizacoes_financeiras_excecao(id)`, `documento_emitido_id BIGINT REFERENCES documentos_emitidos(id)`, `observacoes TEXT`, `quitado_em TIMESTAMPTZ`, `cancelado_em TIMESTAMPTZ`, `motivo_cancelamento TEXT`, `created_at`, `updated_at`, `created_by`, `updated_by`.
  * **`renegociacao_itens` *(tabela pura de ligação, sem `public_id`)*:** `renegociacao_id BIGINT NOT NULL REFERENCES renegociacoes(id) ON DELETE CASCADE`, `parcela_original_id BIGINT NOT NULL REFERENCES parcelas(id)`, `valor_original_parcela NUMERIC(12,2) NOT NULL CHECK (>= 0)`, `created_at`, `created_by`, `PRIMARY KEY (renegociacao_id, parcela_original_id)`. *(A coluna `parcelas.parcela_consolidadora_id` permanece restrita à cascata da parcela `'UNICA'`.)*
  * **No momento em que o acordo é firmado:** As $N$ parcelas originais recebem baixa técnica interna de substituição com **`valor_pago = 0.00`** e **`situacao_parcela = 'RENEGOCIADA'`** (`origem_baixa = 'RENEGOCIACAO'`), saindo da fila de cobrança interna sem inflar o caixa — **PORÉM permanecem quietas no banco (NÃO enviar liquidação nem pedido de baixa CNAB `'02'` para o Sicoob enquanto o acordo estiver em andamento!)**. As parcelas do acordo (entrada opcional + $M$ parcelas `REN 01/M..M/M`) nascem com **`tipo_parcela = 'ACORDO_RENEGOCIACAO'`**, **`situacao_parcela = 'ABERTA'`**, `nosso_numero` próprio, registro CNAB e baixa automática pelo retorno bancário.
  * **No momento em que o cliente quita a última parcela do acordo:** As $N$ parcelas originais vinculadas àquele acordo têm seu status atualizado automaticamente de **`'RENEGOCIADA'`** para **`'QUITADA_POR_ACORDO'`** (permanecendo sempre com **`valor_pago = 0.00`** para jamais duplicar o caixa) — e **somente nesse momento** as originais que ainda estiverem `REGISTRADO` no banco são liberadas para a fila de **Pedido de Baixa `'02'`**.
  * **Quebra de acordo (acordo sobre acordo) e cancelamento por engano:** Se o cliente atrasar parcelas de um acordo em andamento, o acordo permanece aberto; se retornar depois, um **novo acordo** pode englobar as parcelas abertas do acordo anterior + quaisquer outras parcelas vencidas. Se um acordo foi lançado por engano e **nenhuma parcela dele foi paga**, pode ser cancelado/desfeito (cancelando as parcelas `REN` — enviando `'02'` se já registradas — e devolvendo as originais para `'ABERTA'`).
  * **Impacto nos Relatórios de Inadimplência:** O Relatório de Clientes Inadimplentes (`REL-03`) terá:
    1. **Filtro Geral de Inadimplentes (Padrão):** Lista todos os clientes com parcelas `ABERTA` e vencidas, englobando tanto mensalidades regulares (`MENSALIDADE_PF` / `FATURA_MENSAL_PJ`) quanto parcelas de acordo vencidas (`ACORDO_RENEGOCIACAO`);
    2. **Filtro Exclusivo de Inadimplência de Renegociações:** Exibe apenas clientes que atrasaram parcelas de acordo (`tipo_parcela = 'ACORDO_RENEGOCIACAO'` com `situacao_parcela = 'ABERTA'` e vencidas);
    3. **Filtro Exclusivo de Mensalidades Regulares:** Exibe apenas inadimplência de parcelas normais, sem acordos.

---

### 1.7 Meio de Pagamento (`forma_pagamento_enum`) e Substituição de `empresas` + `convenios` por `unidades`
* **Descoberta Crítica sobre o Legado:** No sistema legado, a tabela `CONVENIOS` (`COD_CONVENIO` `0..19`) **nunca foi usada para comissionados** — ela já armazena na prática a **Matriz (`JUIZ DE FORA`, ID `4`) e todas as Filiais**.
* **Estrutura Unificada (Decisão Final):**
  * **Remover a antiga tabela `convenios` (cadastrantes/filiais)** e **renomear/transformar `empresas` em `unidades`** (uma única tabela contendo Matriz + Filiais, identificada por `eh_matriz BOOLEAN NOT NULL DEFAULT FALSE`, onde `JUIZ DE FORA` é `TRUE` e concentra CNPJ oficial, Razão Social, Nome Fantasia e Logomarca SVG para boletos/relatórios, além de **`ativo BOOLEAN NOT NULL DEFAULT TRUE`** para marcar unidades encerradas como Leopoldina e impedir envio de carnês para unidades inativas). *(Nota: o nome `convenios` foi reaproveitado no Módulo 1 — item `1.25` — exclusivamente para as faixas de preço de atendimento da Rede Credenciada e Clínicas Próprias: Particular, Associado, Parceiro, Prefeitura).*
  * `contas_bancarias` fica vinculada à unidade matriz (ou à tabela `unidades`), pois a conta bancária é única na matriz.
  * `clientes_pj` = **Empresas Clientes** (contratantes para funcionários).
  * **Rede Credenciada / Parceiros:** Modelada integralmente no item **`1.25`** (Módulo 1).
* **Ação no Schema e ETL:**
  1. Criar `forma_pagamento_enum` (`DINHEIRO`, `PIX`, `CARTAO_DEBITO`, `CARTAO_CREDITO`, `BOLETO_BANCARIO`, `LEGADO`, `OUTRO`) e coluna `forma_pagamento` em `parcelas`.
  2. Migrar `CONVENIOS` (`0..19`) diretamente para **`unidades`** preservando os IDs originais, mesclar os dados de `EMPRESA` (CNPJ, Razão Social, Logomarca) no registro matriz (`id = 4` / `JUIZ DE FORA`), **unificar os dois registros de `LEOPOLDINA` (`14` e `15`)** e marcar unidades encerradas (como Leopoldina) com **`ativo = FALSE`** (detalhado também na Seção 2, item 10).
  3. **Substituir todas as referências a `empresas(id)` / `empresa_id` no schema moderno:**
     * `seq_empresa_id` $\to$ `seq_unidade_id` (sincronizada após migração com `MAX(unidades.id) + 1`);
     * `usuarios.empresa_id` (linha 105) $\to$ `unidade_id` *(aceitando `NULL` para usuários sem vínculo de equipe interna)*;
     * `adesoes.empresa_id` (linha 168) $\to$ `unidade_id`;
     * `lotes_arquivos.empresa_id` (linha 332) $\to$ `unidade_id` *(com `conta_bancaria_id` nos lotes bancários)*;
     * `fila_segunda_via.empresa_id` (linha 421) $\to$ `unidade_id`.
  4. Padronizar **`unidade_cadastro_id`** (`REFERENCES unidades(id)`) tanto em **`clientes_pf`** (substituindo `convenio_id`) quanto em **`clientes_pj`** (preenchida automaticamente pela unidade do usuário logado no ato do cadastro).
  5. Vincular `usuarios` a `unidade_id` e adicionar `unidade_recebimento_id` (FK -> `unidades.id`) em `parcelas`.
  6. **RBAC por Unidade:** Usuários comuns só visualizam/operam registros da sua própria `unidade_id`; supervisores podem ter acesso regionalizado e Administradores acesso global.

---

### 1.8 Refatoração de `unidades` (ex-`empresas`): Separação da Central de Cobrança e Gestão de Planos/Adicionais
* **Decisões na Tabela `unidades` (Matriz/Filiais — Especificação Fechada):**
  * **Exclusividade:** O cadastro/gestão de unidades e o upload da logomarca institucional em **SVG** (`logomarca_storage_key` no Storage em nuvem, substituindo `logomarca_bytes BYTEA`) ficam protegidos pela permissão `unidades.gerenciar` (padrão: apenas `ADMINISTRADOR_MASTER`).
  * **Preservação de IDs no Módulo 1:** Como o Módulo 1 (Rede Credenciada) entrará em produção antes da migração do legado (`ABAC.FDB`), as unidades já devem ser cadastradas preservando os mesmos IDs do antigo `CONVENIOS` (`0..19`, sendo `4 = JUIZ DE FORA`). `EMPRESAS.DATA_ARQ` é descartado no ETL.
  * **Colunas Fechadas de `unidades`:**
    * `id INTEGER PRIMARY KEY DEFAULT nextval('seq_unidade_id')`, **`public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`**, `eh_matriz BOOLEAN NOT NULL DEFAULT FALSE`, `nome VARCHAR(100) NOT NULL`, `razao_social VARCHAR(120)` *(obrigatória na Matriz — usada no Header do CNAB 240)*, `nome_fantasia VARCHAR(120)` *(UI/PDF usa `COALESCE(nome_fantasia, razao_social, nome)`)*, `cnpj VARCHAR(14)` *(obrigatório na Matriz; opcional em filiais)*, `logomarca_storage_key VARCHAR(500)`, `endereco VARCHAR(120)` *(obrigatório na Matriz)*, `end_numero VARCHAR(15)`, `complemento VARCHAR(60)`, `bairro VARCHAR(60)`, `cidade VARCHAR(60)`, `estado CHAR(2)`, `cep VARCHAR(8)`, **`telefone1 VARCHAR(15)`**, **`telefone1_whatsapp BOOLEAN NOT NULL DEFAULT FALSE`**, **`telefone2 VARCHAR(15)`**, **`telefone2_whatsapp BOOLEAN NOT NULL DEFAULT FALSE`** *(apenas 2 telefones)*, `email VARCHAR(120)`, `responsavel_usuario_id BIGINT REFERENCES usuarios(id)`, `ativo BOOLEAN NOT NULL DEFAULT TRUE` *(ex.: Leopoldina `FALSE`)*, `created_at`, `updated_at`, `created_by`, `updated_by`.
  * **Travas:** Índice único parcial `WHERE eh_matriz = TRUE` (no máximo 1 Matriz); `CHECK (NOT eh_matriz OR (ativo = TRUE AND cnpj IS NOT NULL AND razao_social IS NOT NULL AND endereco IS NOT NULL))`.
* **Nova Tabela `contas_bancarias` *(ex-`contas_cobranca` — Bloco 2, Especificação Fechada)*:**
  * Extrai os dados bancários da antiga `empresas` para tabela própria preparada tanto para **cobrança bancária** (CNAB 240 / futura API Sicoob v3 com QR Code Pix) quanto para o **futuro Módulo Financeiro / Importação de Extratos**.
  * **Colunas Fechadas de `contas_bancarias`:**
    * `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `unidade_id INTEGER NOT NULL REFERENCES unidades(id)`, `descricao VARCHAR(100) NOT NULL`, `codigo_banco VARCHAR(3) NOT NULL`, `nome_banco VARCHAR(60) NOT NULL`, `agencia VARCHAR(6) NOT NULL`, `dv_agencia VARCHAR(2)`, `conta VARCHAR(15) NOT NULL`, `dv_conta VARCHAR(2)`, `tipo_conta tipo_conta_bancaria_enum NOT NULL DEFAULT 'CORRENTE'` (`CORRENTE`, `POUPANCA`, `PAGAMENTO`), **`tipo_chave_pix tipo_chave_pix_enum`** (`CPF`, `CNPJ`, `EMAIL`, `TELEFONE`, `ALEATORIA`), **`chave_pix VARCHAR(120)`** *(com trava exigindo ambos preenchidos ou ambos nulos)*;
    * **Bloco Opcional de Cobrança / Boletos:** `habilitada_cobranca BOOLEAN NOT NULL DEFAULT FALSE`, `eh_padrao_cobranca BOOLEAN NOT NULL DEFAULT FALSE`, `codigo_cedente VARCHAR(15)`, `carteira VARCHAR(5)`, `modalidade VARCHAR(5)`, `tipo_formulario_sicoob CHAR(1) DEFAULT '3'`, `especie_documento VARCHAR(4) NOT NULL DEFAULT 'DS'`, `aceite BOOLEAN NOT NULL DEFAULT FALSE`, `percentual_multa NUMERIC(5,2) NOT NULL DEFAULT 0.00`, `juros_mora_dia NUMERIC(10,2) NOT NULL DEFAULT 0.00`, `nsa_sequencial INTEGER NOT NULL DEFAULT 0`, `modo_integracao modo_integracao_banco_enum NOT NULL DEFAULT 'CNAB_240'` (`CNAB_240`, `API_SICOOB_V3`), **`cadastrar_pix_api BOOLEAN NOT NULL DEFAULT TRUE`** *(ativa QR Code Pix nos boletos via API v3)*, `numero_cliente_sicoob VARCHAR(30)`, `numero_contrato_cobranca VARCHAR(30)`, `apelido_credencial_cofre VARCHAR(80)` *(etiqueta de referência ao cofre de segredos do servidor — certificado e-CNPJ e senhas nunca ficam no banco)*, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `updated_at`, `created_by`, `updated_by`. *(Sem `dias_baixa_automatica`, pois o Sicoob já aplica baixa compulsória após 180 dias do vencimento.)*
  * **Travas:** `UNIQUE (codigo_banco, agencia, conta)`; índice único parcial `WHERE eh_padrao_cobranca = TRUE` (no máximo 1 conta padrão); `CHECK (NOT eh_padrao_cobranca OR (ativo = TRUE AND habilitada_cobranca = TRUE))` (proíbe desativar a padrão antes de eleger outra); `CHECK (NOT habilitada_cobranca OR (codigo_cedente IS NOT NULL AND carteira IS NOT NULL AND modalidade IS NOT NULL))`; `CHECK ((chave_pix IS NULL) = (tipo_chave_pix IS NULL))`.
  * **Extinguir `banco_cobranca_enum` e REMOVER banco do cadastro do cliente:** Não haverá mais coluna de banco/conta em `clientes_pf` nem em `clientes_pj`; manter **`conta_bancaria_id REFERENCES contas_bancarias(id)`** apenas em **`parcelas`** e **`lotes_arquivos`** bancários.
* **Novas Tabelas de Gestão de Planos, Benefícios Adicionais e Configurações Globais (Bloco 3 — Especificação Fechada):**
  * Extrair os preços antigos da tabela `empresas`. **Decisão fechada sobre taxas:** como as taxas (Adesão, Reativação e Manutenção Anual) custeiam carnê e carteirinhas igualmente para todos os planos, elas ficam **centralizadas exclusivamente em `configuracoes_sistema`** (separadas para PF e PJ), **sem** repetir colunas de taxa em `planos`.
  * **`planos`:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `nome VARCHAR(100) NOT NULL UNIQUE`, `descricao TEXT`, `plano_base_id BIGINT REFERENCES planos(id)` *(opcional p/ combos; UI sugere soma mas permite preço fechado)*, `valor_titular NUMERIC(12,2) NOT NULL CHECK (>= 0)`, `valor_dependente NUMERIC(12,2) NOT NULL CHECK (>= 0)`, `desconto_parcela_unica_percent NUMERIC(5,2) NOT NULL DEFAULT 20.00 CHECK (BETWEEN 0 AND 100)`, `disponivel_pf BOOLEAN NOT NULL DEFAULT TRUE`, `disponivel_pj BOOLEAN NOT NULL DEFAULT TRUE`, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `updated_at`, `created_by`, `updated_by`.
  * **`beneficios_adicionais`:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `nome VARCHAR(100) NOT NULL UNIQUE`, `descricao TEXT`, `valor_mensal_titular NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (>= 0)`, `valor_mensal_dependente NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (>= 0)`, `exige_dados_completos_dependente BOOLEAN NOT NULL DEFAULT FALSE` *(ex.: Seguro Funeral obriga CPF, estado civil, sexo e nascimento do dependente)*, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `updated_at`, `created_by`, `updated_by`.
  * **5 Tabelas de Ligação de Benefícios *(sem `public_id`)*:**
    1. `plano_beneficios_inclusos` (`plano_id`, `beneficio_adicional_id`, `created_at`, `created_by` — PK composta);
    2. `cliente_pf_beneficios_adicionais` (`id`, `cliente_pf_numero`, `beneficio_adicional_id`, `valor_contratado`, `ativo`, `data_inclusao`, `data_exclusao`, auditoria);
    3. `dependente_pf_beneficios_adicionais` (`id`, `dependente_pf_id`, `beneficio_adicional_id`, `valor_contratado`, `ativo`, `data_inclusao`, `data_exclusao`, auditoria);
    4. `funcionario_pj_beneficios_adicionais` (`id`, `funcionario_pj_id`, `beneficio_adicional_id`, `valor_contratado`, `ativo`, `data_inclusao`, `data_exclusao`, auditoria);
    5. `dependente_func_pj_beneficios_adicionais` (`id`, `dependente_func_pj_id`, `beneficio_adicional_id`, `valor_contratado`, `ativo`, `data_inclusao`, `data_exclusao`, auditoria).
  * **`configuracoes_sistema` *(linha única global `id = 1`, sem `public_id`)*:** `id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1)`, **`plano_padrao_pf_id BIGINT REFERENCES planos(id)`** *(pré-selecionado/assumido em novos cadastros PF; proibido inativar plano enquanto for padrão)*, **`plano_padrao_pj_id BIGINT REFERENCES planos(id)`** *(sugerido em novos cadastros PJ; proibido inativar enquanto for padrão)*, `taxa_adesao_pf NUMERIC(12,2) NOT NULL DEFAULT 0.00`, `taxa_reativacao_pf NUMERIC(12,2) NOT NULL DEFAULT 0.00`, `taxa_manutencao_anual_pf NUMERIC(12,2) NOT NULL DEFAULT 12.00`, `taxa_adesao_pj NUMERIC(12,2) NOT NULL DEFAULT 0.00`, `taxa_reativacao_pj NUMERIC(12,2) NOT NULL DEFAULT 0.00`, `taxa_manutencao_anual_pj NUMERIC(12,2) NOT NULL DEFAULT 0.00`, `max_parcelas_aberto_renovacao SMALLINT NOT NULL DEFAULT 0`, `janela_renovacao_carne_dias SMALLINT NOT NULL DEFAULT 60`, **`dias_alerta_carne_na_unidade SMALLINT NOT NULL DEFAULT 7`**, **`dias_alerta_apos_aviso_carne SMALLINT NOT NULL DEFAULT 7`**, **`dias_sugerir_correios_carne SMALLINT NOT NULL DEFAULT 30`**, **`dias_alerta_vencimento_carne_nao_entregue SMALLINT NOT NULL DEFAULT 5`**, `cobrar_segunda_via_carne BOOLEAN NOT NULL DEFAULT FALSE`, `valor_segunda_via_carne NUMERIC(12,2) NOT NULL DEFAULT 0.00`, `cobrar_segunda_via_cartao BOOLEAN NOT NULL DEFAULT FALSE`, `valor_segunda_via_cartao NUMERIC(12,2) NOT NULL DEFAULT 0.00`, `updated_at`, `updated_by`.

---

### 1.9 Auditoria Direta nas Tabelas (`created_by` e `updated_by`)
* **Estado Atual no SQL Moderno:** As tabelas possuem `created_at` e `updated_at`, mas não possuem colunas diretas de autoria (`created_by` / `updated_by`), ficando a identificação do usuário apenas em `auditoria_eventos` (ou `baixado_por_usuario_id` em `parcelas`).
* **Ação no Schema:** Padronizar **`created_by BIGINT REFERENCES usuarios(id)`** e **`updated_by BIGINT REFERENCES usuarios(id)`** em `unidades` e nas demais tabelas principais de cadastro/negócio (permitindo `NULL` para registros iniciais de seed/ETL legado).

---

### 1.10 Arquitetura Completa de Identidade Única (`usuarios`), Vínculos/Papéis (`usuario_vinculos_acesso`), 2FA Obrigatório e Matriz RBAC Dinâmica por Unidade (Bloco 7 + Etapa 4 — Fechado)
* **Substituição Completa do Modelo Legado:** Eliminar as 18 colunas booleanas fixas da tabela `usuarios` e adotar arquitetura moderna de **Identidade Única por CPF (1 pessoa humana = 1 único login)** + **Seletor/Troca de Área (estilo "Mercado Livre")** + **Perfis-Modelo editáveis + Catálogo de Permissões com Hierarquia + Matriz Independente por Unidade**.
* **Especificação Fechada das 7 Tabelas de Segurança e Identidade Única:**
  1. **`perfis_modelo`:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `codigo VARCHAR(60) NOT NULL UNIQUE`, `nome VARCHAR(80) NOT NULL UNIQUE`, `descricao TEXT`, `acesso_todas_unidades_padrao BOOLEAN NOT NULL DEFAULT FALSE`, `eh_master_sistema BOOLEAN NOT NULL DEFAULT FALSE` *(blinda `ADMINISTRADOR_MASTER`: sempre acesso total em todas as unidades, impossível desativar ou restringir filial por acidente)*, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `updated_at`, `created_by`, `updated_by`. Nasce com 4 perfis padrão: `ADMINISTRADOR_MASTER` (blindado), `ADMINISTRADOR`, `GERENTE` e `OPERADOR` — podendo o Master criar, ativar/desativar e alterar livremente outros perfis-modelo na Área de Segurança.
  2. **`permissoes_catalogo`:** `id BIGSERIAL PK`, `codigo VARCHAR(80) NOT NULL UNIQUE` *(formato `area.acao`, ex.: `clientes_pf.cancelar_com_debitos`)*, `area VARCHAR(60) NOT NULL`, `nome VARCHAR(120) NOT NULL`, `descricao TEXT`, **`permissao_pai_id BIGINT REFERENCES permissoes_catalogo(id)`** *(**Hierarquia Obrigatória no Backend e na UI:** ao ligar uma permissão filha — ex.: Editar ou Excluir — o sistema liga automaticamente todas as permissões pré-requisito acima dela [ex.: Visualizar / Editar]; ao desligar uma pai [ex.: Visualizar], desliga automaticamente as dependentes abaixo dela, impedindo combinações absurdas como editar sem visualizar)*, `escopo_global BOOLEAN NOT NULL DEFAULT FALSE`, `ativo BOOLEAN NOT NULL DEFAULT TRUE`. *(Mais a tabela pura de ligação **`perfil_modelo_permissoes`** [`perfil_modelo_id`, `permissao_id`] sem `public_id`.)*
  3. **`usuarios` *(Identidade Única da Pessoa Física — sem colunas de vínculos externos soltas)*:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, **`eh_usuario_sistema BOOLEAN NOT NULL DEFAULT FALSE`** *(`TRUE` exclusivamente para contas técnicas bloqueadas para login humano como `MIGRACAO_LEGADO` e `INTEGRACAO_API_SICOOB`)*, **`cpf VARCHAR(11) UNIQUE`** *(somente dígitos, validado Módulo 11 — garante **1 pessoa humana = 1 único login**; aceita `NULL` apenas para contas `eh_usuario_sistema = TRUE` e na transição temporária dos 5 operadores legados até preenchimento obrigatório no 1º acesso)*, `nome VARCHAR(100) NOT NULL`, **`apelido VARCHAR(50) NOT NULL`** *(único case-insensitive via `UNIQUE (LOWER(apelido))`)*, **`email VARCHAR(150)`** *(único case-insensitive quando preenchido via `UNIQUE (LOWER(email)) WHERE email IS NOT NULL`)*, **`senha_hash VARCHAR(255) NOT NULL`**, `trocar_senha_proximo_login BOOLEAN NOT NULL DEFAULT FALSE`, `dois_fatores_tipo tipo_2fa_enum NOT NULL DEFAULT 'APP_AUTHENTICATOR'` (`APP_AUTHENTICATOR`, `EMAIL` — **2FA Obrigatório para TODOS**, sem opção de desligar; perda de celular tratada via reset administrativo), `dois_fatores_segredo_criptografado TEXT`, `dois_fatores_configurado_em TIMESTAMPTZ`, `codigos_recuperacao_hash JSONB`, `unidade_id INTEGER REFERENCES unidades(id)` *(unidade padrão quando possuir vínculo `EQUIPE_INTERNA`)*, `perfil_modelo_id BIGINT REFERENCES perfis_modelo(id)` *(último molde escolhido p/ Equipe Interna: selo `GERENTE`, `GERENTE (Alterado)` e reconhecimento automático se coincidir 100% com outro perfil ativo)*, `acesso_todas_unidades BOOLEAN NOT NULL DEFAULT FALSE`, `espelhar_permissoes_unidades BOOLEAN NOT NULL DEFAULT TRUE` *(nasce LIGADA; ao desligar preserva cópia em cada filial p/ edição independente)*, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `bloqueado_ate TIMESTAMPTZ`, `tentativas_login_falhas SMALLINT NOT NULL DEFAULT 0`, `ultimo_login_em TIMESTAMPTZ`, `created_at`, `updated_at`, `created_by`, `updated_by`.
     * **Login Flexível (3 Portas para a Mesma Conta):** A tela de login aceita **CPF** OU **Apelido (`apelido`)** OU **E-mail (`email`)** + Senha + **2FA obrigatório**.
  4. **`usuario_vinculos_acesso` *(61ª Tabela — Papéis/Áreas do Login, Troca de Contexto e Gestão Individual de Representantes de Parceiros/Empresas)*:**
     * **Colunas Fechadas:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `usuario_id BIGINT NOT NULL REFERENCES usuarios(id)`, `tipo_vinculo tipo_vinculo_acesso_enum NOT NULL` (`EQUIPE_INTERNA`, `ASSOCIADO_PF`, `DEPENDENTE_PF`, `EMPRESA_PJ`, `FUNCIONARIO_PJ`, `DEPENDENTE_PJ`, `PARCEIRO_PF`, `PARCEIRO_PJ`), **`papel_externo papel_externo_enum`** (`ADMIN_CONTA`, `OPERADOR_CONTA` — usado em `PARCEIRO_PF`, `PARCEIRO_PJ` e `EMPRESA_PJ` para permitir que o dono/administrador da clínica ou empresa cadastre e revogue acessos individuais de suas recepcionistas/colaboradores sem jamais compartilhar senha, separando 100% a auditoria por CPF/pessoa física; `NULL` para demais vínculos), `cliente_pf_numero INTEGER REFERENCES clientes_pf(numero)`, `dependente_pf_id INTEGER REFERENCES dependentes_pf(id)`, `cliente_pj_numero INTEGER REFERENCES clientes_pj(numero)`, `contato_pj_id BIGINT REFERENCES clientes_pj_contatos(id)` *(opcional complementar para vínculo `EMPRESA_PJ`)*, `funcionario_pj_id INTEGER REFERENCES funcionarios_pj(id)`, `dependente_func_pj_id INTEGER REFERENCES dependentes_func_pj(id)`, `parceiro_id BIGINT REFERENCES parceiros(id)`, **`ativo BOOLEAN NOT NULL DEFAULT TRUE`**, **`revogado_em TIMESTAMPTZ`**, **`revogado_por_usuario_id BIGINT REFERENCES usuarios(id)`**, **`created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`**, **`updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`**, **`created_by BIGINT REFERENCES usuarios(id)`**, **`updated_by BIGINT REFERENCES usuarios(id)`**.
     * **Travas e Rastreabilidade Total de Vínculo/Revogação:** `CHECK` garantindo exatamente o ponteiro correspondente a cada `tipo_vinculo` (e nenhum ponteiro preenchido para `EQUIPE_INTERNA`); `CHECK (ativo = TRUE OR revogado_em IS NOT NULL)` — registrando com precisão forense **quando e por quem** cada login recebeu determinado papel (`created_at` / `created_by`), qualquer ajuste (`updated_at` / `updated_by`) e **quando e por quem** perdeu o vínculo (`ativo = FALSE`, `revogado_em`, `revogado_por_usuario_id`), espelhado nos eventos `VINCULO_ACESSO_CRIADO` e `VINCULO_ACESSO_REVOGADO` de `auditoria_eventos`.
     * **Experiência de Troca de Área/Conta (estilo "Mercado Livre") e Isolamento Estrito:** Se o usuário possuir apenas **1 vínculo ativo**, entra diretamente na sua área após login + 2FA; se possuir **2 ou mais vínculos ativos** (ex.: Colaborador da Associação + Associado PF + Representante de um Parceiro), o sistema exibe logo após o login a tela **"Em qual área você deseja entrar?"** e, já logado, oferece no menu do perfil o botão **"Trocar Área / Conta"** para alternar sem fazer logout. O `vinculo_acesso_id` ativo vai carimbado no token JWT/sessão e é enforçado pelo **backend** e pelo **RLS do PostgreSQL**, isolando completamente cada contexto (na área de Associado ou Parceiro nunca acessa dados da Equipe Interna e vice-versa).
  5. **`usuario_unidades_acesso` *(sem `public_id`)*:** `usuario_id`, `unidade_id`, `created_at`, `created_by` — PK composta `(usuario_id, unidade_id)` *(aplicável quando possui vínculo `EQUIPE_INTERNA`)*.
  6. **`usuario_unidade_permissoes` *(sem `public_id`)*:** `id BIGSERIAL PK`, `usuario_id`, `unidade_id` *(NULL p/ permissões globais ou replicação ligada; ID da filial quando replicação desligada)*, `permissao_id`, `permitido BOOLEAN NOT NULL DEFAULT TRUE`, `updated_at`, `updated_by` — `UNIQUE NULLS NOT DISTINCT (usuario_id, unidade_id, permissao_id)`.
  7. **`usuarios_tokens_seguranca` *(sem `public_id`)*:** `id BIGSERIAL PK`, `usuario_id`, `tipo_token tipo_token_seguranca_enum NOT NULL` (`RECUPERACAO_SENHA`, `CODIGO_2FA_EMAIL`, `VERIFICACAO_EMAIL`), `token_hash VARCHAR(255) NOT NULL` *(hash irreversível de **código de 8 dígitos** enviado por e-mail, nunca salvo em texto puro)*, `expira_em TIMESTAMPTZ NOT NULL`, `tentativas SMALLINT NOT NULL DEFAULT 0`, `utilizado_em TIMESTAMPTZ`, `ip_origem INET`, `created_at`.
* **Direitos básicos de todo usuário interno (não viram chavinha na matriz):** login com 2FA obrigatório, alterar/recuperar própria senha, ver códigos de emergência 2FA, consultar "Colinha de Códigos" (`1..6`), alternar unidade ativa e consultar listas de unidades/planos/taxas para atendimento.
* **Catálogo das 60 Chavinhas (`permissoes_catalogo` — 9 Áreas, todas `SIM`/`NÃO` e 100% mutáveis pelo Master, com hierarquia `permissao_pai_id`):**
    1. *Usuários, Segurança e Configurações Globais (7):* `usuarios.gerenciar_comuns`, `usuarios.gerenciar_admins_seguranca` (inclui criar/editar/ativar `perfis_modelo`), `unidades.gerenciar`, `contas_bancarias.gerenciar`, `planos_beneficios.gerenciar`, `configuracoes_taxas.gerenciar`, `tipos_documento.gerenciar`;
    2. *Clientes PF e Dependentes (10):* `clientes_pf.visualizar`, `clientes_pf.cadastrar_editar`, `clientes_pf.alterar_cpf_nome`*, `clientes_pf.transferir_unidade`, `clientes_pf.inativar_dependente`, `clientes_pf.reverter_exclusao_dependente`, `clientes_pf.cancelar_sem_debitos`, `clientes_pf.cancelar_com_debitos`*, `clientes_pf.reativar`, `clientes_pf.reverter_cancelamento`;
    3. *Clientes PJ, Funcionários e Dependentes (9):* `clientes_pj.visualizar`, `clientes_pj.cadastrar_editar`, `clientes_pj.alterar_doc_nome`*, `clientes_pj.negociar_taxas`*, `clientes_pj.transferir_unidade`, `clientes_pj.cancelar_sem_debitos`, `clientes_pj.cancelar_com_debitos`*, `clientes_pj.reativar`, `clientes_pj.reverter_exclusao_cancelamento`;
    4. *Documentos e Protocolos (4):* `documentos.visualizar_anexar`, `documentos.inativar_anexo`, `solicitacoes.abrir_visualizar`, `solicitacoes.aprovar_rejeitar`;
    5. *Carnês PF, Faturamento PJ e 2ª Via (6):* `carnes.visualizar_baixar_pdfs` *(inclui controle/baixa de entrega de carnês e registro de contatos)*, `carnes.gerar_lote_pf`, `carnes.gerenciar_fila_manual`, `carnes.anular_carne`, `faturamento_pj.gerar`, `segunda_via.solicitar_emitir`;
    6. *Cobrança Bancária CNAB / API (3):* `cobranca.consultar`, `cobranca.gerar_remessas`, `cobranca.importar_retorno`;
    7. *Baixas, Estornos, Cortesias, Antecipados e Renegociações (8):* `financeiro.consultar_parcelas`, `financeiro.baixa_manual_antecipado`, `financeiro.estornar_baixa`, `financeiro.cortesia_isencao`*, `financeiro.abatimento_manual`*, `renegociacao.criar_sem_desconto`, `renegociacao.autorizar_desconto_perdao`*, `renegociacao.cancelar_acordo`;
    8. *Rede Credenciada / Parceiros — Módulo 1 (8):* `parceiros.visualizar_guia`, `parceiros.cadastrar_editar`, `parceiros.ativar_assinatura` (confirmar assinatura de contrato/LGPD saindo de `PRE_CADASTRO` para `ATIVO`), `parceiros.gerenciar_precadastros`, `parceiros.editar_precos`, `parceiros.gerenciar_destaques`, `parceiros.inativar_documento`, `parceiros.destravar_crm`;
    9. *Relatórios, Auditoria e Painel de Aprovações (5):* `relatorios.operacionais`, `relatorios.financeiros`, `relatorios.exportar`, `auditoria.consultar`, `aprovacoes.painel_remoto`.
  * *Desvio no Backend para Modal de Superior (`*`):* Na matriz toda chavinha é apenas `SIM`/`NÃO`. Quando uma rotina marcada com `*` (`alterar_cpf_nome`, `alterar_doc_nome`, `cancelar_com_debitos`, `negociar_taxas`, `cortesia_isencao`, `abatimento_manual`, `autorizar_desconto_perdao`) for acionada por usuário com `NÃO`, o backend aciona o **Modal de Autorização de Superior** (presencial com senha do gerente ou aprovação/código remoto de 8 dígitos); nas demais chavinhas sem `*`, bloqueia definitivamente com aviso de falta de permissão.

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
  * **Fluxo Pré-Cadastro $\to$ Confirmado:** Prever `cadastro_confirmado BOOLEAN NOT NULL DEFAULT TRUE` (no sistema novo, nasce `FALSE` durante o pré-cadastro para impressão da ficha e conferência presencial, permitindo correção livre de qualquer campo pelo operador; após confirmado como `TRUE`, alterar `cpf` ou `nome` exige justificativa obrigatória + aprovação de superior).
  * **Taxas no PF:** **Não** adicionar colunas individuais de isenção/desconto de taxas em `clientes_pf` (PF segue sempre os valores oficiais configurados no plano/administração; campanhas temporárias de isenção são feitas configurando a taxa para `0,00` na área administrativa). Manter apenas `isento_taxa_proxima_renovacao BOOLEAN NOT NULL DEFAULT FALSE` (para isenção técnica do 1º carnê pós-reativação).
* **Estado Civil e Sexo / Gênero:**
  * Padronizar **`estado_civil`** em `ENUM` próprio (`estado_civil_enum`): **`SOLTEIRO`**, **`CASADO`**, **`UNIAO_ESTAVEL`**, **`VIUVO`**, **`DESQUITADO`**, **`DIVORCIADO`**, **`OUTRO`** (aceitando `NULL` no legado).
  * Substituir `sexo CHAR(1) IN ('M','F')` por enum abrangente (`M` = Masculino, `F` = Feminino, `NB` = Não-binário, `O` = Outro, `NI` = Não informado, aceitando `NULL` no legado).
* **Remoção do Campo `rg`:** Remover `rg` de `clientes_pf` (e de `funcionarios_pj`), pois o documento regente atual é o CPF. *(Impacto verificado: no exportador gráfico `REMESSA` / `SEG_VIA` de 350 bytes, posições `86..99` passam a ser preenchidas com 14 espaços em branco).*
* **Telefones:** Substituir `telefone_comercial`, `telefone_residencial_fax`, `telefone_celular` por **`telefone1`**, **`telefone2`**, **`telefone3`**, cada um acompanhado de sua respectiva flag booleana **`telefone1_whatsapp`**, **`telefone2_whatsapp`**, **`telefone3_whatsapp`** (`DEFAULT FALSE`).
* **Dia de Vencimento:** Regra de negócio para novos cadastros restrita a **`5, 10, 15, 20, 25`** (validar na migração se existem dias diferentes no legado antes de impor `CHECK IN (5,10,15,20,25)` no banco).
* **Ciclo de Vida, Linha do Tempo (`historico_contratos`) e Auditoria:**
  * Manter `data_inscricao`, `data_cancelamento`, `motivo_cancelamento` e adicionar **`data_reativacao`** (representando o último evento atual na ficha);
  * Criar tabela dedicada **`historico_contratos`** (Bloco 5 — Especificação Fechada, sem `public_id`): `id BIGSERIAL PK`, `num_adesao INTEGER NOT NULL REFERENCES adesoes(numero)`, `unidade_id INTEGER REFERENCES unidades(id)`, `tipo_evento tipo_evento_contrato_enum NOT NULL` (`ADESAO`, `CANCELAMENTO`, `REATIVACAO`, `REVERSAO_CANCELAMENTO`, `INATIVACAO`), `data_evento DATE NOT NULL DEFAULT CURRENT_DATE`, `motivo TEXT`, `autorizacao_excecao_id BIGINT REFERENCES autorizacoes_financeiras_excecao(id)`, `documento_emitido_id BIGINT REFERENCES documentos_emitidos(id)`, `created_at`, `created_by` — linha do tempo limpa para PF e PJ exibida diretamente na ficha 360º do cliente sem misturar com `auditoria_eventos`;
  * `updated_at` e **`updated_by`** guardam a última alteração; o histórico completo de todas as edições de campos fica em `auditoria_eventos`;
  * Adicionar **`created_by`** e **`updated_by`**.

---

### 1.13 Papel de `auditoria_eventos` vs. Histórico de Benefícios e 2ª Via
* **`auditoria_eventos` (Escopo Global Técnico):** Mantida exclusivamente como trilha forense/técnica do sistema inteiro (logins, logouts, criações, edições com `dados_anteriores`/`dados_novos`, baixas, estornos, cancelamentos, reativações, remessas e mudanças de plano/dependentes).
  * **Filtros Obrigatórios de Consulta:** Os logs devem poder ser filtrados por **data**, **intervalo de data**, **login (usuário)**, **tipo de evento** e **entidade**.
* **Histórico de 2ª Via e Uso de Benefícios (Escopo de Negócio/Futuro):**
  * Solicitações de 2ª via de carnê e carteirinha podem ser rastreadas via `fila_segunda_via` (preservando histórico de solicitações, não apenas fila volátil);
  * Quando o módulo de **Parceiros / Empresas Credenciadas** for implementado, criar tabela dedicada de **autorizações / utilização de benefícios** (com parceiro, associado/dependente, valor tabela vs. valor com desconto e economia gerada) para viabilizar o relatório de **economia anual do associado**, sem misturar esses dados de negócio com o log técnico de `auditoria_eventos`.

---

### 1.14 Busca Inteligente por Fragmentos de Nome (`pg_trgm` + `unaccent`) e Padronização Global de Texto
* **Regra Global — Somente Letras MAIÚSCULAS, Sem Acentos e Sem Caracteres Especiais/Pontuação:** Todo o texto de negócio do sistema (nomes, endereços, bairros, cidades, observações, motivos, descrições, etc.) deve existir **exclusivamente em letras MAIÚSCULAS, SEM ACENTOS e SEM CARACTERES ESPECIAIS/PONTUAÇÕES** (permitindo apenas `A-Z`, `0-9` e espaços simples), tanto na exibição/digitação em tela quanto no banco de dados PostgreSQL — eliminando automaticamente qualquer risco de acentos ou pontuação nos arquivos bancários CNAB 240.
  * **Sanitização em Tempo Real (Frontend):** Os campos de texto devem tratar a digitação (e colagem via Ctrl+V) em tempo real, removendo acentos/diacríticos (ex.: `á` $\to$ `A`, `ç` $\to$ `C`, `ã` $\to$ `A`), removendo caracteres especiais e pontuações (`.`, `,`, `(`, `)`, `/`, `:`, `;`, `'`, `-`, etc.), colapsando espaços duplicados e convertendo para maiúsculas imediatamente no input, para que na tela só apareçam letras maiúsculas, números e espaços.
  * **Blindagem no Backend e Banco:** A API também deve reforçar a mesma sanitização (`UPPER` + `unaccent` + remoção de `[^A-Z0-9 ]` + `TRIM` / colapso de espaços) antes de persistir no PostgreSQL, garantindo integridade mesmo fora da UI web.
  * **Exceções Técnicas Naturais:** Campos que por natureza exigem minúsculas ou caracteres especiais não entram nessa conversão: **senhas** (antes do hash), **e-mails**, **URLs / links externos** (ex.: `google_maps_url`, redes sociais como `@instagram`), chaves de Storage e **máscaras visuais de campos numéricos** (CPF, CNPJ, CEP, telefone, datas e moeda — que armazenam apenas dígitos/tipos nativos no banco).
* **Comportamento Esperado na Busca de Clientes/Dependentes:** Ao digitar múltiplos fragmentos separados por espaço (ex.: `"gus ri car"` ou até meios de palavras como `"tav eir pan"` para localizar `"GUSTAVO RIBEIRO CARPANEZ"`), o input já sanitiza para maiúsculas sem acento e sem símbolos, e o backend quebra o termo pelos espaços aplicando filtro `AND` com `ILIKE '%termo%'`, aproveitando diretamente os índices `GIN (gin_trgm_ops)`.
* **Ajuste Técnico no Schema:** Como todos os textos gravados nas tabelas já estarão normalizados em **MAIÚSCULAS, sem acentos e sem caracteres especiais**, o índice `GIN (gin_trgm_ops)` atua diretamente sobre as colunas de nome sem necessidade de colunas extras (mantendo a extensão `unaccent` disponível para o ETL e sanitização de consultas).

---

### 1.15 Refatoração da Tabela `dependentes_pf` e Benefícios por Dependente
* **Novas Colunas em `dependentes_pf`:**
  * **`ativo BOOLEAN NOT NULL DEFAULT TRUE`**, **`data_exclusao DATE`** e **`motivo_exclusao TEXT`** (exclusão lógica / *soft delete*, substituindo o antigo `DELETE` físico; preserva histórico e libera o CPF imediatamente ao excluir; `created_at` registra a data de inclusão — no ETL do legado, preencher `created_at` com a `data_inscricao` do titular ou data da migração e `data_exclusao = NULL`);
  * `created_by` e `updated_by`;
  * `estado_civil` (mesmo `estado_civil_enum` de `clientes_pf`: **Solteiro, Casado, União Estável, Viúvo, Desquitado, Divorciado, Outro**);
  * `sexo` (mesmo enum abrangente de `clientes_pf`);
  * `telefone` (**não obrigatório**) + **`telefone_whatsapp BOOLEAN NOT NULL DEFAULT FALSE`** e `email` (opcional);
  * `valor_adicional` (`NUMERIC(12,2) DEFAULT 0.00`, representando o valor somado ao carnê por aquele dependente, incluindo taxa padrão + eventuais benefícios extras contratados individualmente para ele).
* **Benefícios Modulares por Dependente (`dependente_beneficios_adicionais`):**
  * Permitir vincular benefícios extras (ex.: **Plano Funerário** para dependentes não cobertos automaticamente como filhos maiores, pais, sogro/sogra, netos) individualmente por dependente, compondo o cálculo da mensalidade (`clientes_pf.valor_plano`).
* **Regra de Obrigatoriedade Condicional:**
  * Na migração do legado (`ABAC.FDB`), `cpf`, `estado_civil`, `sexo` e `data_nascimento` precisam aceitar `NULL` para não bloquear registros históricos incompletos.
  * No sistema novo, quando o dependente possuir benefício que exija dados completos (ex.: **Seguro Funeral**), **tornar obrigatórios** `cpf`, `estado_civil`, `sexo` e `data_nascimento` na regra de negócio/UI.
* **Novos Índices (Clientes e Dependentes):**
  * Criar índice de **`cpf`** em `dependentes_pf` (`WHERE cpf IS NOT NULL`) — em `clientes_pf`, a própria constraint `UNIQUE (cpf)` já gera índice automático;
  * Criar índices de **telefone** em `clientes_pf` (`telefone1`, `telefone2`, `telefone3`) e `dependentes_pf` (`telefone`), acelerando busca rápida por telefone (especialmente pensando na futura integração com Agenda Médica).

---

### 1.16 Novas Tabelas `documentos_adesao`, `documentos_emitidos` e Cadastro Unificado `tipos_documento` (Bloco 6 — Fechado)
* **Separação Clara (Anexos Digitalizados vs. Documentos Gerados pelo Sistema):**
  1. **`documentos_adesao` (Anexos Digitalizados/Recebidos):** Metadados e ponteiros no Storage (nunca `BYTEA`) de arquivos trazidos/escaneados (CNH, CPF, comprovante, ou a versão assinada de um documento emitido). Colunas: `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `num_adesao INTEGER NOT NULL REFERENCES adesoes(numero)`, **`tipo_documento_id BIGINT NOT NULL REFERENCES tipos_documento(id)`**, `nome_arquivo VARCHAR(255) NOT NULL`, `mime_type VARCHAR(100) NOT NULL`, `tamanho_bytes BIGINT NOT NULL CHECK (> 0)`, `storage_key VARCHAR(500) NOT NULL UNIQUE`, `sha256_hash CHAR(64) NOT NULL`, `observacao TEXT`, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `created_by`.
  2. **`documentos_emitidos` (Documentos Oficiais Gerados pelo Sistema — Especificação Fechada):** Registra com **numeração oficial única** todo documento gerado pelo sistema (Ficha de Adesão, Contrato de Adesão, Formulário de Inclusão/Exclusão de Dependente, Termo de Cancelamento, Termo de Reativação, Contrato de Renegociação, Contrato de Credenciamento / Termo LGPD de Parceiro — **nunca** arquivos externos como CNH). Colunas: `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `numero_documento BIGINT NOT NULL UNIQUE DEFAULT nextval('seq_documento_emitido_numero')`, `tipo_documento_id BIGINT NOT NULL REFERENCES tipos_documento(id)`, `unidade_id INTEGER NOT NULL REFERENCES unidades(id)`, `num_adesao INTEGER REFERENCES adesoes(numero)`, `parceiro_id BIGINT REFERENCES parceiros(id)`, `dados_snapshot JSONB NOT NULL`, `storage_key VARCHAR(500)`, `status status_documento_emitido_enum NOT NULL DEFAULT 'AGUARDANDO_ASSINATURA'` (`GERADO`, `AGUARDANDO_ASSINATURA`, `ASSINADO_ANEXADO`, `CANCELADO`), `documento_adesao_assinado_id BIGINT REFERENCES documentos_adesao(id)`, `parceiro_documento_assinado_id BIGINT REFERENCES parceiros_documentos(id)`, `observacoes TEXT`, `created_at`, `updated_at`, `created_by`, `updated_by`. **Trava fechada:** `CHECK ((num_adesao IS NOT NULL) <> (parceiro_id IS NOT NULL))` — todo documento emitido pertence **ou** a um cliente (`num_adesao`) **ou** a um parceiro (`parceiro_id`), nunca aos dois e nunca sem dono (formulários em branco para ação externa são apenas PDFs-modelo sem numeração).
* **Cadastro Único Global `tipos_documento` (Especificação Fechada — Exclusivo do `ADMINISTRADOR_MASTER` por padrão):**
  * Colunas: `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `codigo VARCHAR(100) NOT NULL UNIQUE` *(gerado automaticamente a partir do `nome` substituindo espaços por `_`, maiúsculas sem acento/cedilha)*, `nome VARCHAR(100) NOT NULL UNIQUE`, `descricao TEXT`, `aplica_cliente_pf BOOLEAN NOT NULL DEFAULT FALSE`, `aplica_cliente_pj BOOLEAN NOT NULL DEFAULT FALSE`, `aplica_parceiro BOOLEAN NOT NULL DEFAULT FALSE`, `eh_gerado_pelo_sistema BOOLEAN NOT NULL DEFAULT FALSE`, `permite_guia_publico BOOLEAN NOT NULL DEFAULT FALSE`, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `updated_at`, `created_by`, `updated_by`. *(Sem coluna `ordem` — ordenação alfabética natural por `nome`!)*
  * Trava: `CHECK (aplica_cliente_pf OR aplica_cliente_pj OR aplica_parceiro)`.
* **Regra de Segurança Inegociável (Validação de Cabeçalho e Zero Execução no Servidor):**
  * **Verificação de Assinatura Binária (*Magic Bytes*):** Todo documento importado deve ter seu cabeçalho binário inspecionado pelo backend para confirmar que o conteúdo real condiz com a extensão e o `mime_type` permitidos (lista fechada segura, ex.: PDF, JPG, PNG), rejeitando arquivos disfarçados, extensões duplas, executáveis ou scripts.
  * **Armazenamento Isolado e Sem Execução:** Nenhum documento anexado (`documentos_adesao`, `parceiros_documentos`, logomarcas ou banners) é lido, interpretado ou executado pelo servidor — é tratado como blob binário opaco, gravado com `storage_key` aleatório (UUID) em Storage externo isolado (nunca em diretório executável), com limite de tamanho, registro de `sha256_hash` e entrega segura (`X-Content-Type-Options: nosniff` e `Content-Disposition`).

---

### 1.17 Substituição dos Arquivos `.TXT` de Gráfica por PDFs Diretos (`lotes_arquivos` e `lotes_geracao_carnes` — Bloco 5)
* **Decisão Operacional:** Os antigos arquivos `.TXT` de gráfica (`REMESSA_CARNE_PF_TXT`, `REMESSA_BOLETO_PJ_TXT`, `SEG_VIA_CARNE_TXT`, `SEG_VIA_CARTAO_TXT`) serão substituídos pela geração direta de **3 PDFs** no sistema (Carnês com imposição 3-por-página, Etiquetas de Correios e Dados Variáveis de Carteirinhas).
* **Colunas Fechadas de `lotes_arquivos` (Armário Central de Arquivos no Storage — sem `BYTEA`):**
  * `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `unidade_id INTEGER NOT NULL REFERENCES unidades(id)`, `conta_bancaria_id BIGINT REFERENCES contas_bancarias(id)` *(para CNAB `.REM`/`.RET`)*, `tipo_lote tipo_lote_arquivo_enum NOT NULL` (`PDF_CARNES_PF`, `PDF_ETIQUETAS_CORREIOS`, `PDF_CARTEIRINHAS`, `PDF_FATURA_PJ`, `PDF_SEG_VIA_CARNE`, `PDF_SEG_VIA_CARTAO`, `CNAB240_SICOOB_REMESSA_ENTRADA`, `CNAB240_SICOOB_REMESSA_BAIXA`, `CNAB240_SICOOB_REMESSA_ABATIMENTO`, `CNAB240_SICOOB_RETORNO`, `CNAB240_CAIXA_RETORNO`, `IMPORTACAO_PLANILHA_BAIXA`), `numero_remessa INTEGER`, `nome_arquivo VARCHAR(255) NOT NULL`, `hash_sha256 CHAR(64) NOT NULL`, `tamanho_bytes BIGINT NOT NULL`, **`quantidade_registros INTEGER NOT NULL DEFAULT 0`** *(sempre **itens úteis de negócio**: CNAB Remessa = nº de boletos/Segmentos `P`; CNAB Retorno = nº de boletos/pares `T+U` ou `G`; Planilha = nº de pagamentos válidos; PDFs = nº de carnês / faturas PJ / etiquetas / carteirinhas — total bruto de linhas do arquivo CNAB vai em `resumo_processamento`)*, `valor_total NUMERIC(15,2)` *(permite `NULL` p/ etiquetas e carteirinhas)*, `storage_uri VARCHAR(500) NOT NULL`, `resumo_processamento JSONB`, `created_at`, `created_by`.
* **Colunas Fechadas de `lotes_geracao_carnes` (Pasta da Rodada que Agrupa os 3 PDFs):**
  * `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `numero_remessa INTEGER NOT NULL UNIQUE` *(continua numeração histórica das remessas)*, `unidade_id INTEGER NOT NULL REFERENCES unidades(id)`, `conta_bancaria_id BIGINT NOT NULL REFERENCES contas_bancarias(id)`, `data_geracao DATE NOT NULL DEFAULT CURRENT_DATE`, `selecao_manual BOOLEAN NOT NULL DEFAULT FALSE`, `quantidade_carnes INTEGER NOT NULL DEFAULT 0`, `quantidade_parcelas INTEGER NOT NULL DEFAULT 0`, `quantidade_bloqueados INTEGER NOT NULL DEFAULT 0`, `arquivo_carnes_pdf_id BIGINT REFERENCES lotes_arquivos(id)`, `arquivo_etiquetas_pdf_id BIGINT REFERENCES lotes_arquivos(id)`, `arquivo_carteirinhas_pdf_id BIGINT REFERENCES lotes_arquivos(id)`, `resumo_json JSONB`, `created_at`, `created_by`.
* **Pendência Futura:** Definir comportamento da imposição 3-por-página quando a quantidade de carnês do lote não for múltipla de 3.

---

### 1.18 Refatoração da Tabela `clientes_pj`, `clientes_pj_contatos` e `clientes_pj_planos_padrao`
* **Novas Colunas e Ajustes em `clientes_pj`:**
  * Adicionar **`unidade_cadastro_id`** (`REFERENCES unidades(id)` — mesmo padrão de `clientes_pf`) e **`plano_padrao_id BIGINT REFERENCES planos(id)`** *(plano padrão geral da empresa inteira — obrigatório para novas PJs; pré-sugerido a partir de `configuracoes_sistema.plano_padrao_pj_id`)*; **não** vincular conta bancária fixa na empresa PJ (a conta é selecionada no faturamento mensal PJ ou herdada da conta padrão);
  * Adicionar **`cadastro_confirmado BOOLEAN NOT NULL DEFAULT TRUE`** (mesmo fluxo de Pré-Cadastro para conferência $\to$ Confirmação; após confirmado, alterar CNPJ/Razão Social exige justificativa + aprovação de superior);
  * Adicionar **`nome_fantasia`** (`VARCHAR(100)`);
  * Adicionar **Representante Legal:** `representante_legal_nome`, `representante_legal_cpf` (validado Módulo 11), `representante_legal_telefone` + **`representante_legal_telefone_whatsapp BOOLEAN NOT NULL DEFAULT FALSE`**;
  * **Telefones:** Mesmo padrão de `clientes_pf` — substituir `telefone_comercial`, `telefone_residencial_fax` / `telefone_fax`, `telefone_celular` por **`telefone1`**, **`telefone2`**, **`telefone3`** + **`telefone1_whatsapp`**, **`telefone2_whatsapp`**, **`telefone3_whatsapp`** (`DEFAULT FALSE`), migrando no ETL na mesma ordem (`CELULAR -> 1`, `COMERCIAL -> 2`, `FAX -> 3`);
  * Adicionar **Taxas Contratuais Negociáveis PJ (Incidem por Funcionário):** `isento_taxa_adesao BOOLEAN NOT NULL DEFAULT FALSE`, `valor_taxa_adesao_negociado NUMERIC(12,2)` (opcional; quando `NULL` e não isento, usa a taxa padrão de PJ configurada separadamente na área administrativa), `isento_taxa_manutencao_anual BOOLEAN NOT NULL DEFAULT FALSE`, `valor_taxa_manutencao_anual_negociado NUMERIC(12,2)` (opcional). *(Regra PJ: diferentemente do PF, no contrato PJ as taxas de Adesão, Reativação e Manutenção Anual são cobradas **por funcionário** — ex.: 10 funcionários = 10 taxas — partindo da tabela própria de PJ e permitindo isenção ou desconto negociado no contrato conforme alçada RBAC)*;
  * Adicionar **`created_by`** e **`updated_by`**;
  * Adicionar datas de ciclo de vida: `data_atualizacao`, `data_cancelamento`, `motivo_cancelamento`, `data_reativacao` (com linha do tempo completa de eventos registrada também em `historico_contratos`);
  * **Unicidade e Validação de `cnpj`:** Aplicar **`CONSTRAINT uq_clientes_pj_cnpj UNIQUE (cnpj)`** (mesma regra do CPF em `clientes_pf`: valida Módulo 11 + dígitos repetidos; eventual CNPJ legado inválido é preservado em `cnpj_legado_bruto` com `cnpj = NULL`);
  * **Novos Índices:** Criar índice trigrama (`GIN gin_trgm_ops`) para **`nome_fantasia`** e índice para **`cidade`** (`(estado, cidade)` ou `(cidade)`).
* **Nova Tabela Auxiliar `clientes_pj_contatos` (Substitui o campo único `contato`):**
  * Permite cadastrar múltiplos contatos por empresa PJ (`+ Adicionar Contato` na UI): `id`, `cliente_pj_numero` (FK -> `clientes_pj.numero`), `nome`, `telefone` (+ `telefone_whatsapp`), `cargo`, `setor` (ex.: Financeiro, RH), `email`, **`responsavel_financeiro BOOLEAN NOT NULL DEFAULT FALSE`** (pode haver 1 ou N marcados; define os destinatários da fatura/boleto mensal), `observacoes`, `ativo`, `created_at`, `updated_at`, `created_by`, `updated_by`.
  * **ETL:** Se `PESSOAJURIDICA.CONTATO` estiver preenchido no legado, migrar como primeiro registro em `clientes_pj_contatos`.
* **Nova Tabela Auxiliar `clientes_pj_planos_padrao` (Exceções por Setor/Cargo — Bloco 5, Especificação Fechada):**
  * Colunas: `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `cliente_pj_numero INTEGER NOT NULL REFERENCES clientes_pj(numero)`, `setor VARCHAR(60)`, `cargo VARCHAR(60)`, `plano_id BIGINT NOT NULL REFERENCES planos(id)`, `ativo BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `updated_at`, `created_by`, `updated_by`.
  * Travas: `CHECK (setor IS NOT NULL OR cargo IS NOT NULL)` e `UNIQUE NULLS NOT DISTINCT (cliente_pj_numero, setor, cargo) WHERE ativo = TRUE`. Escada na inclusão de funcionário PJ: **Cargo/Setor específico $\to$ Setor $\to$ `clientes_pj.plano_padrao_id`** (garantindo que nenhum funcionário fique sem plano).

---

### 1.19 Refatoração de `funcionarios_pj` e Protocolo Unificado (`solicitacoes_movimentacao`)
* **Padronização de `funcionarios_pj`:**
  * **Remover `rg`**;
  * **`estado_civil`** e **`sexo`** no mesmo padrão abrangente definido para `clientes_pf` / `dependentes_pf`;
  * Adicionar **`cargo`** e **`setor`** (`VARCHAR(60)`);
  * **Telefones:** Mesmo padrão de `clientes_pf` (`telefone1`, `telefone2`, `telefone3` + flags `*_whatsapp`, migrando `CEL -> 1`, `COMERCIAL -> 2`, `RESIDENCIAL -> 3`);
  * **Planos, Benefícios, Taxa de Adesão e Taxa de Manutenção Anual Individual na Fatura PJ:** Adicionar **`plano_id`** (`REFERENCES planos(id)`), mantendo `valor_plano` calculado/vigente + vínculo N:M `funcionario_pj_beneficios_adicionais` (permitindo configurar planos padrão por empresa/cargo/setor e sobrescrever individualmente) + **`taxa_adesao_faturada BOOLEAN NOT NULL DEFAULT FALSE`** (quando entra novo funcionário PJ no meio do contrato e a empresa PJ não é isenta de taxa de adesão, a taxa entra somada **uma única vez na próxima fatura mensal PJ** e marca `TRUE` para nunca duplicar) + **`data_proxima_manutencao DATE`** (**Modelo A — Aniversário Individual por Funcionário:** nasce preenchida com `data_inscricao + 1 ano` [ou `data_reativacao + 1 ano` em caso de retorno]; a cada faturamento mensal PJ, se `clientes_pj.isento_taxa_manutencao_anual = FALSE` e o funcionário ativo atingir `data_proxima_manutencao <= data_referencia_fatura`, o sistema soma sua taxa de manutenção anual na fatura mensal PJ e avança `data_proxima_manutencao` em **`+1 ano`**, evitando cobrar manutenção de quem acabou de entrar e impedindo cobrança duplicada);
  * **Ciclo de Vida e Auditoria:** Adicionar `data_atualizacao`, `data_cancelamento`, `motivo_cancelamento`, `data_reativacao`, `created_by` e `updated_by`;
  * **Novos Índices:** Criar índices para **`cpf`** (`WHERE cpf IS NOT NULL`), **`nome` (`GIN gin_trgm_ops`)**, **`telefone1/2/3`** (espelhando `clientes_pf`, para busca rápida e futura Agenda Médica), além de índices parciais de faturamento PJ em **`(cliente_pj_numero) WHERE situacao = 'A' AND taxa_adesao_faturada = FALSE`** e **`(cliente_pj_numero, data_proxima_manutencao) WHERE situacao = 'A'`**.
* **Nova Tabela Unificada `solicitacoes_movimentacao` (Protocolo de Solicitações PF, Dependentes e PJ):**
  * Generalizar o protocolo de solicitações para atender **todos os públicos** (Empresas PJ, Titulares PF e até **Dependentes PF** solicitando sua própria exclusão do titular) — já preparado para o futuro **aplicativo do associado**:
  * Campos previstos: `id` (protocolo), `num_adesao` (FK -> `adesoes.numero`), `tipo_solicitacao` (`INCLUSAO_DEPENDENTE`, `EXCLUSAO_DEPENDENTE_TITULAR`, `EXCLUSAO_PROPRIO_DEPENDENTE`, `ALTERACAO_DEPENDENTE`, `CANCELAMENTO_PLANO`, `ALTERACAO_PLANO`, `ADESAO_FUNCIONARIO_PJ`, `EXCLUSAO_FUNCIONARIO_PJ`, `OUTRO`), `solicitante_tipo` (`TITULAR_PF`, `DEPENDENTE_PF`, `CONTATO_PJ`, `OPERADOR_INTERNO`), `solicitante_contato_pj_id` (opcional -> `clientes_pj_contatos.id`), `dependente_pf_id` (opcional), `funcionario_pj_id` (opcional), `canal_origem` (`BALCAO`, `APLICATIVO_ASSOCIADO`, `PORTAL_EMPRESA`, `EMAIL`, `WHATSAPP`, `FORMULARIO_ASSINADO`, `TELEFONE`), `data_solicitacao`, `descricao`, **`documento_comprovante_key`** (anexo no Storage: formulário PDF gerado/assinado, print do WhatsApp ou e-mail), `status` (`PENDENTE`, `APROVADA_EXECUTADA`, `REJEITADA`), `executado_por_usuario_id`, `executado_em`, `created_at`, `created_by`.
  * Vincular esse protocolo às movimentações/auditoria para comprovação e rastreabilidade completa.

---

### 1.20 Replicação da Estrutura de `dependentes_pf` para `dependentes_func_pj`
* **Estado Atual no SQL Moderno:** `dependentes_func_pj` possui apenas `id`, `funcionario_pj_id`, `nome`, `parentesco`, `data_nascimento`, `created_at` e `updated_at`.
* **Ação no Schema:** Replicar integralmente o padrão definido para `dependentes_pf` (item **1.15**):
  * Adicionar **`ativo BOOLEAN NOT NULL DEFAULT TRUE`**, **`data_exclusao DATE`** e **`motivo_exclusao TEXT`** (exclusão lógica / *soft delete*, preservando histórico; `created_at` registra a inclusão);
  * Adicionar **`cpf`**, **`cpf_legado_bruto`**, **`estado_civil`** (`estado_civil_enum`: Solteiro, Casado, União Estável, Viúvo, Desquitado, Divorciado, Outro), **`sexo`** abrangente, **`telefone`** (**não obrigatório**) + **`telefone_whatsapp BOOLEAN NOT NULL DEFAULT FALSE`**, **`email`** (opcional), **`valor_adicional`**, **`created_by`** e **`updated_by`**;
  * Criar vínculo **`dependente_func_pj_beneficios_adicionais`** (mesma regra de obrigatoriedade condicional quando possuir benefício que exija, ex.: Seguro Funeral);
  * Criar índices de **`nome` (`gin_trgm_ops`)**, **`cpf` (`WHERE cpf IS NOT NULL`)** e **`telefone`** (além de `funcionario_pj_id`).

---

### 1.21 Refatoração da Tabela `carnes` e Nova Tabela `carnes_entrega_contatos` (Bloco 5 — Fechado)
* **Auditoria, Agrupamento de PDFs e Anulação de Carnê com Erro:** Adicionar **`created_by BIGINT REFERENCES usuarios(id)`** (além de `created_at`), substituir `lote_arquivo_id` por **`lote_geracao_id BIGINT REFERENCES lotes_geracao_carnes(id)`** (rodada que agrupa os 3 PDFs: Carnês, Etiquetas e Carteirinhas) e incluir controle de anulação (**`cancelado BOOLEAN NOT NULL DEFAULT FALSE`**, `cancelado_em TIMESTAMPTZ`, `cancelado_por_usuario_id`, `motivo_cancelamento`). Ao anular um carnê gerado com erro (ex.: erro de valor), o sistema cancela logicamente suas parcelas abertas (enfileirando baixa `'02'` se já registradas) e garante que o cliente volte a ficar **automaticamente apto na próxima geração** (reabrindo item na `fila_geracao_carnes` com isenção da Taxa de Manutenção preservada se era 1º carnê ou pós-reativação). Na geração de carnês PF, permitir escolher a **conta bancária** e **selecionar todos ou apenas 1/alguns clientes específicos**.
* **Controle de Entrega de Carnês (Unidade e Correios) em `carnes`:**
  * `status_entrega status_entrega_carne_enum NOT NULL DEFAULT 'NAO_ENTREGUE'` (`NAO_ENTREGUE`, `NA_UNIDADE`, `ENTREGUE_BALCAO`, `ENVIADO_CORREIOS`, `DEVOLVIDO_CORREIOS`);
  * `data_chegada_unidade DATE`, `data_entrega_envio DATE`, `retirado_por_tipo tipo_retirada_carne_enum` (`TITULAR`, `DEPENDENTE`, `TERCEIRO`), `retirado_por_dependente_id INTEGER REFERENCES dependentes_pf(id)`, `entregue_para_nome VARCHAR(100)` *(UI: combobox listando Titular + Dependentes, aceitando digitação livre para Terceiro)*, `entregue_para_cpf VARCHAR(11)` *(opcional quando Terceiro retirar; validado se preenchido)*, `codigo_postagem_correios VARCHAR(60)`, `entrega_registrada_por_usuario_id BIGINT REFERENCES usuarios(id)`.
* **Nova Tabela `carnes_entrega_contatos` *(Histórico de Avisos/Ocorrências da Entrega — sem `public_id`)*:**
  * `id BIGSERIAL PK`, `carne_numero INTEGER NOT NULL REFERENCES carnes(numero)`, `canal_contato canal_contato_entrega_enum NOT NULL` (`WHATSAPP`, `TELEFONE`, `PRESENCIAL`, `CORREIOS`, `OUTRO`), `tipo_ocorrencia tipo_ocorrencia_entrega_enum NOT NULL` (`AVISO_DISPONIVEL`, `LEMBRETE_RETIRADA`, `ENVIO_SEGUNDA_VIA_WHATSAPP`, `DEVOLUCAO_CORREIOS`, `OUTRO`), `observacao TEXT NOT NULL`, `created_at`, `created_by`.
  * Alimenta a rotina automática de alertas configurável em `configuracoes_sistema` (`7` dias na unidade, `7` dias após último aviso, `30` dias p/ sugerir Correios/WhatsApp e `5` dias antes do vencimento de boleto com carnê não entregue p/ disparo de 2ª via no WhatsApp).
* **Quantidade Real de Parcelas (`13`) e `tipo_carne`:**
  * No legado (`CARNE.NUM_PARC`), o sistema gravava `12` para carnês PF (apesar de gerar `13` registros em `PARCELAS`: `ÚNICA` + `01/12`..`12/12`) e usava `NUM_PARC = 12` para detectar renovações.
  * No sistema novo, gravar a quantidade **real** de parcelas geradas em `num_parcelas` (`13` para carnê PF, `1` para adesão/reativação/PJ, `M` para renegociação parcelada) e adicionar **`tipo_carne`** (`CARNE_PF`, `BOLETO_PJ`, `ADESAO`, `REATIVACAO`, `RENEGOCIACAO`, `SEGUNDA_VIA`) para distinguir claramente um carnê anual de um acordo parcelado ou cobrança de 2ª via (e na migração do legado, mapear `NUM_PARC = 12` para `tipo_carne = 'CARNE_PF'`).
  * **Preservação da Numeração Visual (`id_parc`):** Apesar de `num_parcelas` registrar `13` no carnê PF, a numeração visual das parcelas em `parcelas.id_parc` **permanece obrigatoriamente como `'UNICA'` e `'01/12'` a `'12/12'`** (jamais `'01/13'..'13/13'`).

---

### 1.22 Demais Ajustes da Tabela `parcelas` (Fechado)
* **Auditoria:** Adicionar **`created_by`** e **`updated_by`** (`REFERENCES usuarios(id)`), completando `created_at` e `updated_at`.
* **Campos de Origem, Status (`ISENTA_CORTESIA`), Trava de Data e Foto Congelada:**
  * Adicionar **`tipo_parcela tipo_parcela_enum NOT NULL`** (`MENSALIDADE_PF`, `COTA_UNICA_ANUAL`, `FATURA_MENSAL_PJ`, `TAXA_ADESAO`, `TAXA_REATIVACAO`, `TAXA_MANUTENCAO`, `ACORDO_RENEGOCIACAO`, `TAXA_SEGUNDA_VIA`);
  * Adicionar **`situacao_parcela situacao_parcela_enum NOT NULL DEFAULT 'ABERTA'`** (`ABERTA`, `PAGA`, `QUITADA_POR_UNICA`, `RENEGOCIADA`, `QUITADA_POR_ACORDO`, `PERDOADA`, **`ISENTA_CORTESIA`** [aposenta oficialmente o antigo `11/11/1111`!], `CANCELADA`);
  * Atualizar **`origem_baixa_enum`** contemplando: `MANUAL`, `CNAB_SICOOB_756_TU`, `CNAB_CAIXA_104_TU`, `CNAB_CAIXA_104_G`, `API_SICOOB_V3`, `PLANILHA_EXCEL`, `PAGAMENTO_ANTECIPADO`, `CASCATA_PARCELA_UNICA`, `RENEGOCIACAO`, `CONSOLIDACAO_DEBIT`, `PERDAO_DIVIDA`, `CORTESIA_ISENCAO`, `CANCELAMENTO`, `LEGADO_CAIXA`, `LEGADO_SICOOB`, `LEGADO_MANUAL`, `LEGADO`;
  * Adicionar **`numero_documento_boleto VARCHAR(15)`** ("foto congelada" imutável do `Nº do Documento` impresso no boleto/CNAB) e **`valor_taxa_manutencao_embutida NUMERIC(12, 2) NOT NULL DEFAULT 0.00`**;
  * **Trava Anti-Data Futura:** Na camada de negócio e no banco (`CHECK (data_pagamento IS NULL OR data_pagamento <= CURRENT_DATE)`), **nunca aceitar data de pagamento futura** (evitando carnês deslocados para anos futuros por erro de digitação).
* **`id_parc`:** Ampliar de `VARCHAR(10)` para **`VARCHAR(15)`** (mantido como rótulo visual impresso no boleto/carnê, sem acento e em maiúsculas). Para carnês PF de `13` registros (`num_parcelas = 13`), manter obrigatoriamente a numeração **`'UNICA'`** e **`'01/12'` a `'12/12'`**. Para parcelas de renegociação parcelada, adotar o padrão **`'REN 01/04'`** (e `'ENTRADA'` quando houver entrada), além de `'ADESAO'`, `'REATIVACAO'`, `'MANUTENCAO'`, `'01/01'` (PJ) e `'DEBIT'` (legado 1x).
* **Conta Bancária de Origem (`conta_bancaria_id`):** Adicionar **`conta_bancaria_id REFERENCES contas_bancarias(id)`** em `parcelas` (obrigatório em novos títulos no sistema web; na migração do legado vincula às **duas contas reais** — Caixa `104` e Sicoob `756` — conforme regra da Seção 2, item 14).
* **Baixa por Leitor de Código de Barras e Estorno Pós-Baixa Bancária:**
  * Indexar `parcelas.codigo_barras` (`WHERE codigo_barras IS NOT NULL`) para baixa instantânea via **leitor de código de barras** (além da busca por cadastro/nome/CPF e `nosso_numero`);
  * **Estorno de baixa após `'02'` já enviada/confirmada no banco:** como um Nosso Número baixado (`'09'`) não pode ser reativado no Sicoob, o sistema mantém a parcela original preservada como `CANCELADA`/`BAIXADO` (guardando o Nosso Número histórico intacto) e gera automaticamente uma **nova parcela substituta** com **novo `nosso_numero`**, status `NAO_REGISTRADO` e `situacao_parcela = 'ABERTA'` para novo registro e 2ª via!
  * **Retorno Sicoob de Abatimentos:** Tratar também ocorrências **`'12'`** (*Confirmação de Abatimento*) e **`'13'`** (*Confirmação de Cancelamento de Abatimento*) no leitor de retorno bancário.
* **Obrigatoriedade de `baixado_por_usuario_id` (Decisão Fechada):**
  * Incluir no **seed inicial do banco** usuários técnicos de sistema com **`ativo = FALSE`** (bloqueados para login humano, exclusivamente para rastreabilidade): **`MIGRACAO_LEGADO`** (`MIGRACAO DO SISTEMA LEGADO`, para baixas vindas do `ABAC.FDB`) e **`INTEGRACAO_API_SICOOB`** (`INTEGRACAO AUTOMATICA API SICOOB`, para futuras baixas automáticas via webhook/API sem intervenção humana). Baixas por arquivo `.RET` ou planilha registram o login real do operador que importou o arquivo;
  * Na migração (`ABAC.FDB` $\to$ PostgreSQL), preencher `baixado_por_usuario_id` com o `id` de `MIGRACAO_LEGADO` em todas as baixas vindas do legado;
  * Ativar a trava rígida no banco garantindo obrigatoriedade **quando paga**: **`CHECK (data_pagamento IS NULL OR baixado_por_usuario_id IS NOT NULL)`** *(mantendo `NULL` para parcelas em aberto)*.
* **Abatimento de Parcelas e Instrução CNAB (`valor_abatimento`):**
  * Adicionar **`valor_abatimento NUMERIC(12, 2) NOT NULL DEFAULT 0.00`** (mantendo o `valor_nominal` original do carnê impresso; o valor líquido a cobrar passa a ser `valor_nominal - valor_abatimento`) e **`abatimento_pendente_cnab BOOLEAN NOT NULL DEFAULT FALSE`** (para enfileirar parcelas já registradas no banco que precisam de instrução CNAB `'04'` Concessão de Abatimento ou `'05'` Cancelamento de Abatimento na próxima remessa ao Sicoob).
* **Código de Barras, Linha Digitável e Boleto Híbrido Pix (`parcelas`):**
  * Armazenar **`codigo_barras VARCHAR(44)`** e **`linha_digitavel VARCHAR(47)`** na tabela `parcelas` (calculados pelo sistema conforme regra oficial Sicoob no modo CNAB 240, ou gravados diretamente do retorno da API v3 no futuro), garantindo reprodutibilidade exata em reimpressões/2ª via;
  * Prever colunas opcionais futuras **`pix_copia_cola TEXT`** e **`txid_pix VARCHAR(60)`** em `parcelas` para armazenar o QR Code Pix retornado pela API v3 do Sicoob e imprimi-lo diretamente nas lâminas dos carnês/boletos em PDF.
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
  * **Dicionário Oficial de Tipos de Evento (`acao` — 31 Eventos):**

| Categoria | Código (`acao`) | O que Registra e Quando é Disparado |
|---|---|---|
| **Segurança e Acesso** | `LOGIN` | Entrada bem-sucedida de qualquer pessoa (via CPF, apelido ou e-mail + 2FA) e seleção/troca de área ativa (`vinculo_acesso_id`) |
| **Segurança e Acesso** | `LOGOUT` | Saída voluntária ou encerramento de sessão por expiração |
| **Segurança e Acesso** | `LOGIN_FALHA` | Tentativa de login com usuário/CPF/e-mail ou senha inválidos (registra `ip_origem` e `user_agent`) |
| **Segurança e Acesso** | `BLOQUEIO_USUARIO` | Bloqueio automático da conta por tentativas massivas de senha errada ou bloqueio manual pelo Administrador |
| **Segurança e Acesso** | `BLOQUEIO_IP` | Bloqueio de endereço IP por tentativas massivas, força bruta ou comportamento suspeito |
| **Segurança e Acesso** | `DESBLOQUEIO_SEGURANCA` | Desbloqueio manual (pelo Administrador) ou automático (após tempo de espera) de usuário ou IP |
| **Segurança e Acesso** | `SENHA_ALTERADA` | Troca de senha realizada pelo próprio usuário *(sem gravar a senha em texto)* |
| **Segurança e Acesso** | `SENHA_REDEFINIDA` | Reset/redefinição de senha feito pelo Administrador ou via fluxo de recuperação de senha |
| **Segurança e Acesso** | `PERMISSAO_ALTERADA` | Alteração de perfil-modelo, unidade(s) autorizada(s) ou permissões RBAC de um usuário interno |
| **Segurança e Acesso** | `VINCULO_ACESSO_CRIADO` | Concessão de um novo papel/vínculo em `usuario_vinculos_acesso` (quem vinculou, qual papel/entidade e quando) |
| **Segurança e Acesso** | `VINCULO_ACESSO_REVOGADO` | Revogação/desativação de um papel/vínculo em `usuario_vinculos_acesso` (quem revogou, qual papel/entidade e quando) |
| **Segurança e Acesso** | `ACESSO_NEGADO` | Tentativa bloqueada de acessar rota, operação ou registro de outra unidade/titularidade sem permissão |
| **Cadastro e LGPD** | `CREATE` | Criação de novo registro (cliente, dependente, empresa PJ, plano, parceiro, usuário, etc.) |
| **Cadastro e LGPD** | `UPDATE` | Edição de registro existente, gravando obrigatoriamente `dados_anteriores` e `dados_novos` |
| **Cadastro e LGPD** | `DELETE` | Exclusão lógica (*soft delete*) ou desativação de registro (ex.: dependente, contato, documento) |
| **Cadastro e LGPD** | `UPLOAD_DOCUMENTO` | Envio de anexo digital (`documentos_adesao`, `parceiros_documentos`) com `sha256_hash` |
| **Cadastro e LGPD** | `DOWNLOAD_DOCUMENTO` | Visualização ou download de documento sensível anexado (rastreabilidade LGPD) |
| **Cadastro e LGPD** | `EXPORTACAO_RELATORIO` | Exportação de relatório em PDF, XLSX ou CSV contendo dados de clientes ou financeiros (LGPD) |
| **Cadastro e LGPD** | `TERMO_LGPD_ACEITO` | Aceite formal de termo de privacidade/LGPD por Parceiro ou Associado (com data/hora e IP) |
| **Financeiro** | `BAIXA` | Liquidação de parcela/título (manual no balcão, retorno CNAB 240 ou planilha) |
| **Financeiro** | `ESTORNO` | Cancelamento de baixa/pagamento anteriormente registrado (incluindo reversão de cascata `'UNICA'`) |
| **Financeiro** | `REMESSA` | Geração de lote de cobrança bancária (CNAB 240) ou lote de impressão em PDF (carnês, etiquetas, carteirinhas) |
| **Financeiro** | `RETORNO_PROCESSADO` | Importação e processamento de arquivo de retorno bancário (`.ret`) ou planilha de baixas |
| **Financeiro** | `RENEGOCIACAO` | Formalização de acordo parcelado ou consolidação de parcelas vencidas |
| **Financeiro** | `AUTORIZACAO_EXCECAO` | Liberação por alçada de Gerente/Administrador (senha presencial ou código único) para desconto ou perdão de dívida |
| **Contratos e Portais** | `CANCELAMENTO` | Cancelamento formal de contrato PF ou PJ (com motivo e quem executou) |
| **Contratos e Portais** | `REATIVACAO` | Reativação de ex-cliente PF ou ex-empresa PJ |
| **Contratos e Portais** | `MUDANCA_PLANO` | Troca de plano ou alteração de benefícios adicionais vinculados ao contrato/dependente |
| **Contratos e Portais** | `SOLICITACAO_ABERTA` | Abertura de protocolo pelo titular PF, dependente PF/PJ, empresa PJ ou operador (`solicitacoes_movimentacao`) |
| **Contratos e Portais** | `SOLICITACAO_APROVADA` | Aprovação/execução de uma solicitação de movimentação pela equipe interna |
| **Contratos e Portais** | `SOLICITACAO_REJEITADA` | Recusa fundamentada de uma solicitação de movimentação |

---

### 1.25 Módulo de Rede Credenciada / Parceiros e Clínicas Próprias (Módulo 1 — Primeira Entrega em Produção)

* **Objetivo Arquitetural:** Criar uma estrutura completa, normalizada e sem ambiguidades para gerenciar **parceiros credenciados** (de comércios locais a redes nacionais, médicos e hospitais) e as **Clínicas Próprias das Unidades da Associação**, servindo como **Módulo 1** a entrar em produção de forma independente sobre o banco oficial PostgreSQL.
* **Convenções Gerais deste Módulo:**
  * **Chaves Primárias:** `BIGSERIAL PRIMARY KEY` nas tabelas principais; **chave primária composta** nas tabelas puras de ligação (`5`, `8`, `10`, `13`), impedindo vínculos duplicados na raiz.
  * **Auditoria Padrão:** Tabelas editáveis possuem `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `created_by BIGINT REFERENCES usuarios(id)`, `updated_by BIGINT REFERENCES usuarios(id)`. Tabelas puras de ligação, anexos e histórico imutável possuem `created_at` e `created_by` (ou `alterado_em`/`alterado_por_usuario_id` no histórico).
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

* **Seed Inicial Obrigatório:** `PARTICULAR` (ordem 10, geral), `ASSOCIADO` (ordem 20, geral), `PARCEIRO` (ordem 30, exclusivo unidade própria), `PREFEITURA` (ordem 40, exclusivo unidade própria).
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
| `storage_key` | `VARCHAR(500)` | `NOT NULL UNIQUE` | Chave opaca/UUID no Storage externo isolado (nunca `BYTEA` no banco) |
| `sha256_hash` | `CHAR(64)` | `NOT NULL` | Assinatura de integridade SHA-256 do arquivo |
| `observacao` | `TEXT` | Opcional | Descrição livre do documento |
| `ativo` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Exclusão lógica (*soft delete*): `FALSE` oculta anexo inativado preservando trilha forense e `sha256_hash` |
| *Auditoria* | `created_at`, `updated_at`, `created_by`, `updated_by` | Padrão do módulo | Data e usuário do upload e de eventual inativação |

* **Travas e Índices:** `UNIQUE (storage_key)`; índice parcial em **`(parceiro_id, tipo_documento_id) WHERE ativo = TRUE`**.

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
| `ativo` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Indica se o item de preço está vigente |
| *Auditoria* | `created_at`, `updated_at`, `created_by`, `updated_by` | Padrão do módulo | Rastreabilidade |

* **Travas e Índices:**
  * **Consistência de Preço:** `CHECK ((tipo_precificacao = 'VALOR_FIXO' AND valor IS NOT NULL AND percentual_desconto IS NULL) OR (tipo_precificacao = 'PERCENTUAL_DESCONTO' AND percentual_desconto IS NOT NULL AND valor IS NULL) OR (tipo_precificacao = 'SOB_CONSULTA' AND valor IS NULL AND percentual_desconto IS NULL))`;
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
| `banner_storage_key` | `VARCHAR(500)` | Opcional | Chave no Storage da imagem do banner |
| `ordem` | `INTEGER` | `NOT NULL DEFAULT 100` | Posição numérica de exibição para desempate dentro do mesmo escopo (`10, 20, 30...`) |
| `data_inicio` | `DATE` | `NOT NULL` | Início da vigência do destaque |
| `data_fim` | `DATE` | Opcional | Fim da vigência (`NULL` = sem data de término; se preenchido, `CHECK (data_fim >= data_inicio)`) |
| `ativo` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Permite pausar o destaque manualmente antes do fim da vigência |
| *Auditoria* | `created_at`, `updated_at`, `created_by`, `updated_by` | Padrão do módulo | Rastreabilidade |

* **Travas e Índices:** `CHECK (data_fim IS NULL OR data_fim >= data_inicio)`; índice em `(ativo, escopo, estado, cidade, subcategoria_id, nivel_patrocinio DESC, ordem ASC)` para montagem instantânea da vitrine do guia.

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
* **Operações Cobertas (`tipo_operacao`):** `PERDAO_DIVIDA_REATIVACAO`, `DESCONTO_RENEGOCIACAO`, `CORTESIA_ISENCAO_PARCELA`, `ABATIMENTO_MANUAL`, `CANCELAMENTO_COM_DEBITOS`, `ALTERACAO_DOC_NOME_POS_CONFIRMACAO`, `NEGOCIACAO_TAXAS_PJ`.
* **Estrutura Prevista:** `id`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `unidade_id` (`REFERENCES unidades(id)`), `solicitante_usuario_id` (`REFERENCES usuarios(id)`), `tipo_operacao`, `num_adesao` (`REFERENCES adesoes(numero)`), `valor_original NUMERIC(12,2)`, `valor_desconto_perdao NUMERIC(12,2)`, `motivo_solicitacao TEXT`, `modo_liberacao` (`SENHA_PRESENCIAL_GERENTE`, `CODIGO_UNICO_EMAIL`, `PAINEL_ADMIN`), `codigo_hash VARCHAR(255)` (hash irreversível do **código aleatório de 8 dígitos** de uso único e validade curta), `expira_em TIMESTAMPTZ`, `autorizador_usuario_id` (`REFERENCES usuarios(id)`), `status` (`PENDENTE`, `APROVADA`, `REJEITADA`, `EXPIRADA`, `UTILIZADA`), `autorizado_em TIMESTAMPTZ`, `utilizado_em TIMESTAMPTZ`, `created_at TIMESTAMPTZ`.

---

### 1.27 Nova Tabela `pagamentos_antecipados` ("Caderninho Digital" — Bloco 4, Especificação Fechada)
* **Objetivo:** Substituir definitivamente o controle manual em papel ("caderninho") para associados que pagam mensalidades futuras cujos carnês ainda não foram gerados (devido à trava da janela de 60 dias).
* **Colunas Fechadas de `pagamentos_antecipados`:** `id BIGSERIAL PK`, `public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE`, `num_adesao INTEGER NOT NULL REFERENCES adesoes(numero)`, `anomes_destino VARCHAR(4) NOT NULL`, `data_pagamento DATE NOT NULL CHECK (data_pagamento <= CURRENT_DATE)`, `valor_pago NUMERIC(12,2) NOT NULL CHECK (> 0)`, `forma_pagamento forma_pagamento_enum NOT NULL`, `unidade_recebimento_id INTEGER NOT NULL REFERENCES unidades(id)`, `recebido_por_usuario_id BIGINT NOT NULL REFERENCES usuarios(id)`, `status status_pagamento_antecipado_enum NOT NULL DEFAULT 'PENDENTE_COMPENSACAO'` (`PENDENTE_COMPENSACAO`, `APLICADO`, `ESTORNADO`), `parcela_aplicada_id BIGINT REFERENCES parcelas(id)`, `aplicado_em TIMESTAMPTZ`, `observacoes TEXT`, `created_at`, `updated_at`, `created_by`, `updated_by`.
* **Trava:** Índice único parcial `(num_adesao, anomes_destino) WHERE status IN ('PENDENTE_COMPENSACAO', 'APLICADO')` impedindo recebimento duplicado da mesma competência futura.
* **Regras de Negócio (Trava Obrigatória no Backend):**
  * O pagamento entra imediatamente no **Resumo de Recebimentos** da data real em que o dinheiro entrou, com status **`PENDENTE_COMPENSACAO`**;
  * **Compensação Automática e Atômica na Geração de Carnês (obrigatório travar na mesma transação do backend):** Toda rotina de geração de carnê PF varre `pagamentos_antecipados WHERE num_adesao = X AND status = 'PENDENTE_COMPENSACAO'` com bloqueio transacional (`FOR UPDATE`) e já liquida automaticamente as parcelas correspondentes assim que nascem (`situacao_parcela = 'PAGA'`, `origem_baixa = 'PAGAMENTO_ANTECIPADO'`, vinculada em `parcela_aplicada_id` e marcando `status = 'APLICADO'`), **quitando integralmente aquela competência pelo valor pago na época (sem cobrar diferença mesmo se o plano tiver reajustado)**, sem duplicar no caixa e **sem ir para a remessa bancária CNAB `'01'`**;
  * **Destaque na Montagem e Envio para Unidades:** Lâminas já pagas recebem marcação/aviso na montagem do carnê e destaque na **Listagem/Protocolo de Envio de Carnês por Unidade**.

---

### 1.28 Padronização da Planilha de Baixa em Lote (`.xlsx` / `.csv`)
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
     * **Onde INCLUIR:** Em **todas as tabelas principais / de negócio** que podem aparecer em URLs, rotas de API, downloads ou links (`unidades`, `usuarios`, `usuario_vinculos_acesso`, `perfis_modelo`, `contas_bancarias`, `planos`, `beneficios_adicionais`, `clientes_pf`, `dependentes_pf`, `clientes_pj`, `clientes_pj_contatos`, `clientes_pj_planos_padrao`, `funcionarios_pj`, `dependentes_func_pj`, `carnes`, `parcelas`, `lotes_arquivos`, `lotes_geracao_carnes`, `renegociacoes`, `pagamentos_antecipados`, `documentos_adesao`, `documentos_emitidos`, `solicitacoes_movimentacao`, `autorizacoes_financeiras_excecao`, `fila_segunda_via`, `fila_geracao_carnes`, `tipos_documento`, e entidades principais do Módulo 1: `categorias`, `subcategorias`, `catalogo_procedimentos`, `profissionais`, `convenios`, `parceiros`, `parceiros_locais`, `parceiros_contatos`, `parceiros_documentos`, `parceiros_precos_beneficios`, `parceiros_destaques`).
     * **Onde NÃO precisa:** Em **tabelas puras de ligação N:M** (ex.: `parceiros_subcategorias`, `profissionais_subcategorias`, `usuario_unidades_acesso`, `usuario_unidade_permissoes`, `perfil_modelo_permissoes`, `plano_beneficios_inclusos`, `renegociacao_itens`, `carnes_entrega_contatos`, 4 tabelas `*_beneficios_adicionais`) e **tabelas estritamente internas** nunca expostas em URL (ex.: `usuarios_tokens_seguranca`, `configuracoes_sistema`, `auditoria_eventos`, `historico_contratos`, `parceiros_precos_historico`).
     * **Chaves Internas:** Internamente o banco mantém `id` / `numero` numéricos (`INTEGER` / `BIGSERIAL`) para máxima performance e 100% de compatibilidade com a migração e o CNAB Sicoob; na URL/API externa circula exclusivamente `public_id` (jamais expor PK sequencial na URL).

---

### 1.30 Catálogo Consolidado das 61 Tabelas e Plano Completo de Índices (Etapa 4 — Fechado)

* **Total Oficial Consolidado do Banco PostgreSQL Moderno: `61` Tabelas**
  * **Módulo A — Estrutura, Configurações, Segurança e Identidade Única (15 tabelas):** `unidades`, `contas_bancarias`, `planos`, `beneficios_adicionais`, `plano_beneficios_inclusos`, `configuracoes_sistema`, `tipos_documento`, `perfis_modelo`, `permissoes_catalogo`, `perfil_modelo_permissoes`, `usuarios`, `usuario_vinculos_acesso`, `usuario_unidades_acesso`, `usuario_unidade_permissoes`, `usuarios_tokens_seguranca`.
  * **Módulo B — Contratos, Clientes PF/PJ, Dependentes e Histórico (13 tabelas):** `adesoes`, `clientes_pf`, `dependentes_pf`, `cliente_pf_beneficios_adicionais`, `dependente_pf_beneficios_adicionais`, `clientes_pj`, `clientes_pj_contatos`, `clientes_pj_planos_padrao`, `funcionarios_pj`, `dependentes_func_pj`, `funcionario_pj_beneficios_adicionais`, `dependente_func_pj_beneficios_adicionais`, `historico_contratos`.
  * **Módulo C — Carnês, Parcelas, Cobrança CNAB/API, Entregas, Documentos e Auditoria (15 tabelas):** `lotes_arquivos`, `lotes_geracao_carnes`, `fila_geracao_carnes`, `carnes`, `carnes_entrega_contatos`, `parcelas`, `renegociacoes`, `renegociacao_itens`, `pagamentos_antecipados`, `fila_segunda_via`, `documentos_adesao`, `documentos_emitidos`, `solicitacoes_movimentacao`, `autorizacoes_financeiras_excecao`, `auditoria_eventos`.
  * **Módulo D — Rede Credenciada / Parceiros — Módulo 1 (18 tabelas exclusivas):** `categorias`, `subcategorias`, `catalogo_procedimentos`, `profissionais`, `profissionais_subcategorias`, `convenios`, `parceiros`, `parceiros_subcategorias`, `parceiros_locais`, `parceiros_locais_subcategorias`, `parceiros_profissionais`, `parceiros_contatos`, `parceiros_contatos_locais`, `parceiros_documentos`, `parceiros_precos_beneficios`, `parceiros_precos_historico`, `parceiros_planos_elegiveis`, `parceiros_destaques`.

* **3 Índices Obsoletos ou Redundantes a REMOVER do Schema Antigo:**
  1. `idx_adesoes_remessa` *(coluna `remessa_adesao` eliminada)*;
  2. `idx_clientes_pf_cpf` *(redundante com `CONSTRAINT uq_clientes_pf_cpf UNIQUE (cpf)`)*;
  3. `idx_clientes_pj_cnpj` *(redundante com `CONSTRAINT uq_clientes_pj_cnpj UNIQUE (cnpj)`)*;

* **Plano Completo de Índices Obrigatórios por Módulo (a materializar no `02_schema_postgresql_moderno.sql`):**
  * **Módulo A (15 tabelas):**
    * `unidades`: único parcial `(eh_matriz) WHERE eh_matriz = TRUE`; `(ativo, nome)`.
    * `contas_bancarias`: `UNIQUE (codigo_banco, agencia, conta)`; único parcial `(eh_padrao_cobranca) WHERE eh_padrao_cobranca = TRUE`; `(unidade_id, ativo)`.
    * `planos` / `beneficios_adicionais` / `tipos_documento`: `UNIQUE (nome)` (e `UNIQUE (codigo)` em `tipos_documento`); `(ativo, nome)`.
    * `perfis_modelo`: `UNIQUE (codigo)`, `UNIQUE (nome)`, `(ativo, nome)`.
    * `permissoes_catalogo`: `UNIQUE (codigo)`; `(area, codigo)`; `(permissao_pai_id) WHERE permissao_pai_id IS NOT NULL`.
    * `usuarios`: **`UNIQUE (cpf)`** *(aceita múltiplos `NULL` para contas de sistema/transição)*; **`UNIQUE (LOWER(apelido))`**; **`UNIQUE (LOWER(email)) WHERE email IS NOT NULL`**; `(unidade_id, ativo) WHERE eh_usuario_sistema = FALSE`.
    * `usuario_vinculos_acesso`: **`(usuario_id) WHERE ativo = TRUE`** (seletor de áreas no login e botão "Trocar Área / Conta"); índices parciais de busca reversa e unicidade ativa por entidade-alvo: `(cliente_pf_numero) WHERE ativo = TRUE AND cliente_pf_numero IS NOT NULL`, `(dependente_pf_id) WHERE ativo = TRUE AND dependente_pf_id IS NOT NULL`, `(cliente_pj_numero) WHERE ativo = TRUE AND cliente_pj_numero IS NOT NULL`, `(funcionario_pj_id) WHERE ativo = TRUE AND funcionario_pj_id IS NOT NULL`, `(dependente_func_pj_id) WHERE ativo = TRUE AND dependente_func_pj_id IS NOT NULL`, `(parceiro_id) WHERE ativo = TRUE AND parceiro_id IS NOT NULL` (lista de representantes ativos do parceiro/empresa).
    * `usuario_unidade_permissoes`: `UNIQUE NULLS NOT DISTINCT (usuario_id, unidade_id, permissao_id)`; `(usuario_id, unidade_id)`.
    * `usuarios_tokens_seguranca`: `(usuario_id, tipo_token, expira_em DESC) WHERE utilizado_em IS NULL`.
  * **Módulo B (13 tabelas):**
    * `adesoes`: `(unidade_id, tipo_contrato)`.
    * `clientes_pf`: `UNIQUE (cpf)`; `GIN (nome gin_trgm_ops)`; `(unidade_cadastro_id, situacao)`; `(situacao, dia_vencimento)` (varredura de renovação); `(EXTRACT(MONTH FROM data_nascimento), EXTRACT(DAY FROM data_nascimento)) WHERE situacao = 'A' AND data_nascimento IS NOT NULL` (aniversariantes); `(telefone1)`, `(telefone2)`, `(telefone3)` *(parciais `WHERE telefoneX IS NOT NULL`)*; `(plano_id)`.
    * `dependentes_pf`: `(cliente_pf_numero) WHERE ativo = TRUE`; `GIN (nome gin_trgm_ops)`; `(cpf) WHERE ativo = TRUE AND cpf IS NOT NULL`; `(telefone) WHERE telefone IS NOT NULL`.
    * `clientes_pj`: `UNIQUE (cnpj)`; `GIN (razao_social gin_trgm_ops)`; `GIN (nome_fantasia gin_trgm_ops)`; `(unidade_cadastro_id, situacao)`; `(estado, cidade)`.
    * `clientes_pj_contatos`: `(cliente_pj_numero) WHERE ativo = TRUE`; `(cliente_pj_numero) WHERE ativo = TRUE AND responsavel_financeiro = TRUE`.
    * `clientes_pj_planos_padrao`: `UNIQUE NULLS NOT DISTINCT (cliente_pj_numero, setor, cargo) WHERE ativo = TRUE`.
    * `funcionarios_pj`: `(cliente_pj_numero, situacao)`; `GIN (nome gin_trgm_ops)`; `(cpf) WHERE cpf IS NOT NULL`; `(telefone1)`, `(telefone2)`, `(telefone3)` *(parciais)*; **`(cliente_pj_numero) WHERE situacao = 'A' AND taxa_adesao_faturada = FALSE`** (adesões pendentes na fatura PJ); **`(cliente_pj_numero, data_proxima_manutencao) WHERE situacao = 'A'`** (manutenção anual por aniversário do funcionário).
    * `dependentes_func_pj`: `(funcionario_pj_id) WHERE ativo = TRUE`; `GIN (nome gin_trgm_ops)`; `(cpf) WHERE ativo = TRUE AND cpf IS NOT NULL`; `(telefone) WHERE telefone IS NOT NULL`.
    * 4 tabelas `*_beneficios_adicionais`: índices parciais por dono `(dono_id, beneficio_adicional_id) WHERE ativo = TRUE`.
    * `historico_contratos`: `(num_adesao, data_evento DESC, created_at DESC)`.
  * **Módulo C (15 tabelas):**
    * `lotes_arquivos`: `(tipo_lote, created_at DESC)`; `(unidade_id, created_at DESC)`; `UNIQUE (hash_sha256, tipo_lote)` *(proteção extra anti-duplicação de importação `.RET`/planilha)*.
    * `lotes_geracao_carnes`: `UNIQUE (numero_remessa)`; `(unidade_id, data_geracao DESC)`.
    * `fila_geracao_carnes`: único parcial `(num_adesao) WHERE status = 'PENDENTE'`; `(status, unidade_id, created_at)`.
    * `carnes`: `(num_adesao, tipo_carne, created_at DESC)`; `(lote_geracao_id)`; **índice parcial de alertas/entregas** `(status_entrega, data_chegada_unidade) WHERE cancelado = FALSE AND status_entrega IN ('NAO_ENTREGUE', 'NA_UNIDADE', 'DEVOLVIDO_CORREIOS')`.
    * `carnes_entrega_contatos`: `(carne_numero, created_at DESC)`.
    * `parcelas` **(11 índices cirúrgicos):**
      1. `UNIQUE (nosso_numero) WHERE nosso_numero IS NOT NULL`;
      2. `(num_adesao, anomes, situacao_parcela)` *(ficha 360º, renovação e verificação de competência)*;
      3. `(num_carne, id_parc)` *(montagem do carnê e cascata `'UNICA'`)*;
      4. `(codigo_barras) WHERE codigo_barras IS NOT NULL` *(baixa instantânea por leitor óptico)*;
      5. `(numero_documento_boleto) WHERE numero_documento_boleto IS NOT NULL` *(localização por nº impresso no boleto)*;
      6. `(situacao_parcela, data_vencimento) WHERE situacao_parcela = 'ABERTA'` *(inadimplência e vencimentos)*;
      7. `(data_pagamento, unidade_recebimento_id, forma_pagamento) WHERE data_pagamento IS NOT NULL` *(Resumo de Recebimentos / Caixa)*;
      8. `(conta_bancaria_id, data_vencimento) WHERE situacao_parcela = 'ABERTA' AND status_registro_cnab IN ('NAO_REGISTRADO', 'REJEITADO')` *(fila Remessa CNAB `'01'` — exclui `RENEGOCIADA` automaticamente)*;
      9. `(conta_bancaria_id) WHERE status_registro_cnab = 'REGISTRADO' AND situacao_parcela IN ('PAGA', 'QUITADA_POR_UNICA', 'QUITADA_POR_ACORDO', 'PERDOADA', 'ISENTA_CORTESIA', 'CANCELADA')` *(fila Remessa CNAB `'02'` — mantém `RENEGOCIADA` fora da baixa até quitação final do acordo)*;
      10. `(conta_bancaria_id) WHERE abatimento_pendente_cnab = TRUE AND status_registro_cnab = 'REGISTRADO'` *(fila Remessa CNAB `'04'`/`'05'`)*;
      11. `(renegociacao_id) WHERE renegociacao_id IS NOT NULL` *(parcelas geradas por acordo)*.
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

* **Decisão Arquitetural Oficial (Padrão Ouro PostgreSQL):** Manter **1 único banco PostgreSQL** (preservando chaves estrangeiras reais, transações atômicas "tudo ou nada" para baixas/carnês/CNAB e backup sincronizado), porém **eliminando o uso do schema `public` aberto** (`REVOKE ALL ON SCHEMA public FROM PUBLIC`) e organizando as **61 tabelas em 5 `schemas` isolados** com **usuários de banco (`roles`) de menor privilégio**:
  1. **`seguranca` (`9` tabelas):** `perfis_modelo`, `permissoes_catalogo`, `perfil_modelo_permissoes`, `usuarios`, `usuario_vinculos_acesso`, `usuario_unidades_acesso`, `usuario_unidade_permissoes`, `usuarios_tokens_seguranca`, `auditoria_eventos`.
  2. **`core` (`7` tabelas):** `unidades`, `contas_bancarias`, `planos`, `beneficios_adicionais`, `plano_beneficios_inclusos`, `configuracoes_sistema`, `tipos_documento`.
  3. **`associados` (`16` tabelas):** `adesoes`, `clientes_pf`, `dependentes_pf`, `cliente_pf_beneficios_adicionais`, `dependente_pf_beneficios_adicionais`, `clientes_pj`, `clientes_pj_contatos`, `clientes_pj_planos_padrao`, `funcionarios_pj`, `dependentes_func_pj`, `funcionario_pj_beneficios_adicionais`, `dependente_func_pj_beneficios_adicionais`, `historico_contratos`, `documentos_adesao`, `documentos_emitidos`, `solicitacoes_movimentacao`.
  4. **`financeiro` (`11` tabelas):** `lotes_arquivos`, `lotes_geracao_carnes`, `fila_geracao_carnes`, `carnes`, `carnes_entrega_contatos`, `parcelas`, `renegociacoes`, `renegociacao_itens`, `pagamentos_antecipados`, `fila_segunda_via`, `autorizacoes_financeiras_excecao`.
  5. **`rede` (`18` tabelas exclusivas do Módulo 1 + Vitrine Pública `VIEW`):** `categorias`, `subcategorias`, `catalogo_procedimentos`, `profissionais`, `profissionais_subcategorias`, `convenios`, `parceiros`, `parceiros_subcategorias`, `parceiros_locais`, `parceiros_locais_subcategorias`, `parceiros_profissionais`, `parceiros_contatos`, `parceiros_contatos_locais`, `parceiros_documentos`, `parceiros_precos_beneficios`, `parceiros_precos_historico`, `parceiros_planos_elegiveis`, `parceiros_destaques` + **`VIEW` pública somente-leitura (`rede.vw_guia_publico_*`)** filtrando exclusivamente parceiros `ATIVO`, sem contatos internos, sem observações internas, respeitando flags LGPD de redes sociais e a **Trava Dupla CRM** de preços.

* **4 Papéis / Usuários de Banco Separados (Princípio do Menor Privilégio — `Roles` PostgreSQL):**
  1. **`sgc_guia_publico` (Vitrine Pública / Site / Busca Aberta):** Permissão **exclusiva de `SELECT`** nas `VIEW`s públicas do schema `rede` (zero acesso de leitura ou escrita em `seguranca`, `associados`, `financeiro`, `core` ou tabelas sigilosas de `rede`).
  2. **`sgc_portal_externo` (Portais de Associados, Dependentes, Empresas PJ e Parceiros):** Acesso restrito com **RLS (*Row-Level Security*) obrigatório** ativado nas tabelas sensíveis (cada sessão acessa apenas linhas do seu `vinculo_acesso_id` / titularidade ativa; bloqueio físico de leitura de outros usuários em `seguranca.usuarios`, salvo representantes do mesmo `parceiro_id`/`cliente_pj_numero` quando `ADMIN_CONTA`).
  3. **`sgc_app_interno` (Sistema Operacional das Unidades e Financeiro):** Leitura e escrita operacional nos 5 schemas respeitando RBAC da aplicação e **sem permissão de `UPDATE` nem `DELETE` em `seguranca.auditoria_eventos`** (*append-only* — somente `INSERT` e `SELECT`, garantindo auditoria imutável mesmo em caso de comprometimento da aplicação) e **sem permissão de `DDL`** (`DROP`/`ALTER TABLE`).
  4. **`sgc_migrador` (Somente Migrações/ETL):** Usado exclusivamente por scripts de migração/atualização de estrutura (`Alembic`/`Flyway`), nunca utilizado pelo servidor web em produção.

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

---

## 2. Pendências Obrigatórias para o ETL de Migração (`Firebird -> PostgreSQL`)

> **Regra Transversal Obrigatória — Idempotência Total:** Todos os scripts e rotinas de migração e saneamento descritos abaixo **devem ser 100% idempotentes** (executar o processo mais de uma vez sobre a mesma base deve produzir exatamente o mesmo estado final, sem duplicar registros nem sobrescrever ou corromper correções já aplicadas).

1. **Validação Matemática e Saneamento de CPFs em `CLIENTES`:**
   * Para cada registro legado: aplicar `SomenteNumeros(CPF)` e validar **Módulo 11 + rejeição de dígitos repetidos** (`00000000000`, `11111111111`, etc.).
   * **Se válido (e não duplicado):** gravar os 11 dígitos em `clientes_pf.cpf`.
   * **Se inválido ou vazio:** gravar `clientes_pf.cpf = NULL` e preservar o valor original exato do legado em **`cpf_legado_bruto`** (sinalizando para saneamento cadastral sem perder histórico).
2. **Relatório Prévio de Saneamento e Auditoria de CPFs Duplicados:**
   * Antes da carga final, rodar levantamento completo no `ABAC.FDB` para detectar:
     * CPFs válidos duplicados dentro de `CLIENTES` (ex.: ex-clientes que fizeram novo cadastro antes de existir o fluxo de reativação) — `UNIQUE (cpf)` será aplicado em `clientes_pf`, exigindo decisão/unificação ou preservação temporária em `cpf_legado_bruto` com `cpf = NULL`;
     * CPFs cruzados ativos entre `CLIENTES`, `DEPENDENTES` e `FUNCIONARIOSPESSOAJURIDICA` (para saneamento gradual pós-migração, sem excluir contratos assinados existentes).
3. **Migração de Telefones Legados:**
   * Mapear `TELEFONE_CELULAR` $\to$ `telefone1`, `TELEFONE_COMERCIAL` $\to$ `telefone2`, `TELEFONE_FAX` $\to$ `telefone3` (com flags `*_whatsapp = FALSE`).
4. **Verificação de `DIAVENC` Legado:**
   * Checar no `ABAC.FDB` se existem clientes ativos/históricos com `DIAVENC` fora de `(5, 10, 15, 20, 25)` antes de definir `CHECK` rígido no PostgreSQL.
5. **Mapeamento de `PARCELAS` Históricas:**
   * Verificar no banco Firebird atual se existem parcelas com `ANOMES` `'YY98'`, `'YY99'` e taxas `'0000'` para garantir que todas migrem com `origem_baixa = 'LEGADO'` e o status correto.
6. **Tratamento de Adesões Vazias, Adesões Perdidas (`> 180 dias`) e Adesões Recentes sem Baixa (`<= 180 dias`):**
   * **A. Adesões Vazias (sem cliente em `CLIENTES` nem em `PESSOAJURIDICA`):** Descartar integralmente na migração os registros órfãos de `ADESAO`, `CARNE` (`NUM_PARC = 1`) e `PARCELAS` (`ANOMES = '0000'`) que nunca tiveram cliente cadastrado, mantendo esses números históricos como "pulados" e sincronizando `seq_adesao_numero` a partir de `MAX(NUMERO) + 1`.
   * **B. Adesões Perdidas / Antigas (`INSCRICAO < Data_Migracao - 180 dias` e parcela `'0000'` não paga):**
     * **Se o CPF for inválido ou vazio** (falhar no Módulo 11 ou tiver todos os dígitos repetidos): **excluir/descartar integralmente na migração** (cliente, dependentes, `ADESAO`, `CARNE` e `PARCELA '0000'`), pois nunca houve pagamento/carnê nem há CPF válido para futura reativação;
     * **Se o CPF for válido:** migrar o cadastro do cliente para preservar o histórico (caso retorne no futuro via Reativação pelo CPF), porém definindo automaticamente **`situacao = 'C'` (Cancelado)**, **`motivo_cancelamento = 'Cancelado por não pagamento de adesão.'`** (com `data_cancelamento` preenchida) e marcando a parcela `'0000'` como **`situacao_parcela = 'CANCELADA'`**.
   * **C. Adesões Recentes sem Baixa (`INSCRICAO >= Data_Migracao - 180 dias` e parcela `'0000'` não paga — Erro de Operação):**
     * Como no atendimento presencial o cliente já pagou a adesão no ato do cadastro e a ausência de baixa na `'0000'` decorre de esquecimento operacional da colaboradora (o que impedia o legado de gerar o 1º carnê), listar todos esses registros separadamente no **Relatório Prévio de Saneamento** antes da virada;
     * Para os registros confirmados, liquidar a parcela `'0000'` na migração (`situacao_parcela = 'PAGA'`, `origem_baixa = 'LEGADO'`) e **inserir automaticamente o cliente na `fila_geracao_carnes` (`status = 'PENDENTE'`)** para emissão imediata do seu 1º carnê no sistema novo.
7. **Normalização Global de Texto (`MAIÚSCULAS`, `SEM ACENTOS` e `SEM CARACTERES ESPECIAIS`):**
   * Durante a migração do `ABAC.FDB` para o PostgreSQL, aplicar conversão para **MAIÚSCULAS, remoção de acentos/cedilha e remoção de caracteres especiais/pontuações** (substituindo `[^A-Z0-9 ]` por espaço e colapsando espaços múltiplos) em todos os campos de texto de negócio (nomes, endereços, bairros, cidades, observações, motivos, etc.), preservando em formato original apenas exceções técnicas (e-mails, URLs, `@instagram` e hashes de senha).
   * **Proteção contra campo obrigatório zerado após limpeza:** Na auditoria real da base `ABAC.FDB`, foram encontrados registros cujo campo obrigatório continha apenas pontuação (ex.: `BAIRRO = '.'`). Quando um campo `NOT NULL` (como `endereco`, `bairro` ou `cidade`) ficar vazio após a remoção de caracteres especiais, preencher com **`NAO INFORMADO`** na carga e listar o registro no **Relatório Prévio de Saneamento** para regularização cadastral (evitando quebra na migração e rejeição futura no Segmento `Q` do CNAB 240).
8. **Inclusão no Seed e Vínculo dos Usuários Técnicos (`MIGRACAO_LEGADO` e `INTEGRACAO_API_SICOOB`):**
   * O script de **seed inicial** do banco deve criar obrigatoriamente dois usuários técnicos com `ativo = FALSE` (senha aleatória inutilizável, bloqueados para login humano): **`MIGRACAO_LEGADO`** (`MIGRACAO DO SISTEMA LEGADO`) e **`INTEGRACAO_API_SICOOB`** (`INTEGRACAO AUTOMATICA API SICOOB`, para futuras baixas automáticas via webhook/API).
   * Na carga de `PARCELAS`, atribuir o `id` de `MIGRACAO_LEGADO` ao campo `baixado_por_usuario_id` de todas as parcelas legadas já pagas, viabilizando a constraint `CHECK (data_pagamento IS NULL OR baixado_por_usuario_id IS NOT NULL)`.
9. **Saneamento Manual Obrigatório de Nomes com Anotações e Informações Variadas (Varredura Prévia pela IA):**
   * **Problema Real Encontrado no `ABAC.FDB`:** No sistema legado, foram digitadas informações operacionais e recados variados misturados diretamente dentro do campo `NOME` (em `CLIENTES`, `DEPENDENTES`, `PESSOAJURIDICA`, `FUNCIONARIOSPESSOAJURIDICA` e `DEPFUNCPESSOAJURIDICA`), como textos entre parênteses (ex.: `(UNIDADE)`, `(ENTREGAR NA FILIAL)`, indicações de destino/retirada), números, barras, abreviações de status ou parênteses truncados no limite de caracteres.
   * **Proibição de Limpeza Automática Cega:** A retirada dessas informações extras nos nomes **deve ser feita manualmente**, **nunca** por exclusão automática no script de migração — para evitar cortar partes do nome verdadeiro da pessoa ou perder informações operacionais que precisem ser conferidas/movidas para o campo adequado.
   * **Procedimento Obrigatório Antes da Carga Final:**
     1. **Varredura pela IA:** Solicitar à IA que vasculhe integralmente o `ABAC.FDB` (titulares PF, dependentes PF, empresas PJ, funcionários PJ e dependentes PJ) e identifique todos os registros cujo campo `NOME` contenha parênteses, caracteres especiais/pontuação, números, palavras/recados operacionais (ex.: indicações de unidade, entrega, envio, cancelamento, observações) ou qualquer padrão incomum;
     2. **Listagem para Conferência Manual:** Gerar um relatório local (protegido no `.gitignore` / fora do Git por LGPD) listando esses registros para conferência manual e limpeza pela equipe responsável;
     3. **Aplicação Pós-Aprovação:** Somente após a revisão manual e limpeza aprovada pela equipe, aplicar os nomes corrigidos na carga definitiva para o PostgreSQL (respeitando também a regra global de MAIÚSCULAS, sem acentos e sem caracteres especiais).
10. **Migração de `CONVENIOS` + `EMPRESA` $\to$ `unidades`, Unificação de `LEOPOLDINA` e Unidades Inativas:**
    * Migrar `CONVENIOS` (`0..19`) diretamente para `unidades` preservando os IDs originais, mesclando os dados cadastrais oficiais de `EMPRESA` (CNPJ, Razão Social e Logomarca SVG no Storage) na matriz (`id = 4` / `JUIZ DE FORA`, `eh_matriz = TRUE`).
    * **Unificar os dois registros de `LEOPOLDINA` (`14` e `15`)** redirecionando todos os vínculos de clientes/adesões para o ID único mantido.
    * Marcar unidades encerradas (como `LEOPOLDINA`) com **`ativo = FALSE`** para impedir que o sistema sugira envio de carnês ou novos cadastros para unidades inativas.
11. **Saneamento Idempotente dos 5 Estados Bancários CNAB (`PARCELAS.REGISTRADO`):**
    * Aplicar de forma **100% idempotente** a regra de mapeamento e correção do item **`1.22`** (corrigindo os ~3.597 títulos pagos no banco que foram rebaixados para `'N'` pelo bug legado do retorno `'03'`: `REGISTRADO = 'N'` com `DTPAG IS NOT NULL` e `VALOR_COMP > 0` $\to$ `'LIQUIDADO_BANCO'`; com `VALOR_COMP = 0` $\to$ `'BAIXADO'`; `REGISTRADO = 'B'` $\to$ `'BAIXADO'`; `'S'` pago no banco $\to$ `'LIQUIDADO_BANCO'`; demais `'S'` $\to$ `'REGISTRADO'`; `'N'` em aberto $\to$ `'REJEITADO'`; `NULL` $\to$ `'NAO_REGISTRADO'`).
12. **Avaliação Prévia Obrigatória de Contratos PJ Antes da Migração (`PESSOAJURIDICA`):**
    * **Lembrete Operacional Pré-Virada:** Antes de executar a migração definitiva, realizar verificação manual para confirmar se existe alguma **Pessoa Jurídica com contrato realmente ativo** no momento da virada (pois o sistema legado não reflete sozinho se o contrato corporativo segue vigente na prática).
    * **Regra de Carga:** **Só migrar a carteira PJ se houver contrato ativo.** Havendo migração PJ, aplicar validação matemática de `CNPJ` (`UNIQUE` + `cnpj_legado_bruto`), migração de telefones (`CEL -> 1`, `COMERCIAL -> 2`, `FAX/RESIDENCIAL -> 3`) e migração de `PESSOAJURIDICA.CONTATO` para `clientes_pj_contatos`.
13. **Levantamento de Baixas Zeradas (`VALOR_PAGO = 0` / `11/11/1111`), Datas Inconsistentes e Carnês Anômalos (ex.: `2028`):**
    * **Baixas Zeradas fora da `'ÚNICA'`:** Levantar estatisticamente todas as parcelas com `DTPAG IS NOT NULL` e `COALESCE(VALOR_PAGO, 0) = 0` que não pertencem à cascata da `'ÚNICA'`, separando especialmente as marcadas com a data simbólica **`11/11/1111`** (cortesias/isenções manuais no legado) das consolidações `'DEBIT'`. Na carga definitiva, **redefinir datas `11/11/1111` para a data da migração** e classificar corretamente em `ISENTA_CORTESIA` / `PERDOADA` / `RENEGOCIADA`.
    * **Datas Inconsistentes e Carnês em Anos Futuros (ex.: `2028`):** Levantar todos os carnês/parcelas gerados com datas anômalas (causadas no legado por baixa de adesão digitada com ano futuro) e datas impossíveis. **Não alterar à força vencimentos de títulos já registrados no banco** — listar esses casos no **Relatório Prévio de Saneamento** para definição caso a caso (evitando colisões futuras em 2028+).
14. **Mapeamento Histórico de `conta_bancaria_id` e `origem_baixa` com as Contas Reais (Caixa `104` + Sicoob `756`):**
    * Cadastrar as **duas contas bancárias reais** da associação em `contas_bancarias` (**Caixa `104`** e **Sicoob `756`**).
    * Na carga de `PARCELAS`, aplicar de forma **100% idempotente** (`baixado_por_usuario_id = MIGRACAO_LEGADO` em todas as baixas legadas):
      * `DTPAG IS NOT NULL` + `COALESCE(VALOR_COMP, 0) > 0` + `NOSSONUMERO IS NULL` $\to$ conta real **Caixa (`104`)**, `origem_baixa = 'LEGADO_CAIXA'`, `forma_pagamento = 'BOLETO_BANCARIO'`;
      * `DTPAG IS NOT NULL` + `COALESCE(VALOR_COMP, 0) > 0` + `NOSSONUMERO IS NOT NULL` $\to$ conta real **Sicoob (`756`)**, `origem_baixa = 'LEGADO_SICOOB'`, `forma_pagamento = 'BOLETO_BANCARIO'`;
      * `DTPAG IS NOT NULL` + `COALESCE(VALOR_COMP, 0) = 0` + `COALESCE(VALOR_PAGO, 0) > 0` $\to$ `origem_baixa = 'LEGADO_MANUAL'`, `forma_pagamento = 'LEGADO'` (e `conta_bancaria_id` definida pelo `NOSSONUMERO` / `CLIENTES.BANCO`);
      * Parcelas **em aberto**: `NOSSONUMERO IS NOT NULL` ou `CLIENTES.BANCO = 2` $\to$ conta real **Sicoob (`756`)**; sem `NOSSONUMERO` e `CLIENTES.BANCO = 1` $\to$ conta real **Caixa (`104`)** (aceitando `NULL` apenas para registros residuais sem pista).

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
   * Ao refatorar/gerar o `02_schema_postgresql_moderno.sql`, todo campo, flag, enum ou regra cujo significado ou uso prático não seja imediatamente óbvio pelo nome (ex.: `ordem` em `categorias` e `parceiros_destaques`, `exige_autorizacao`, `bloqueio_divulgacao_valores`, `exibir_valores_guia_publico`, `nivel_patrocinio`, códigos herdados, e a **distinção entre `planos` [pacote mensal do associado em `parceiros_planos_elegiveis`] vs. `convenios` [faixa de preço no atendimento em `parceiros_precos_beneficios`]**, etc.) **deve** receber comentários claros no próprio `.sql` — usando **comentários inline (`-- ...`)** junto à definição da coluna **e/ou** comandos **`COMMENT ON COLUMN` / `COMMENT ON TABLE`** do PostgreSQL, explicando em linguagem direta o que o campo representa e como deve ser usado.
