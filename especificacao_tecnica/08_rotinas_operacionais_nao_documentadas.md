# 08 — Rotinas Operacionais Reais Ainda Não Documentadas no Legado

> **Propósito deste Documento:** Registrar regras e rotinas de trabalho executadas na operação diária da empresa que **não existiam implementadas no sistema legado (`SGCeFeGe.exe`)** — e que, portanto, não constam nos documentos de engenharia reversa (`03`, `04` e `05`). Todas estas rotinas **devem ser implementadas nativamente** no novo sistema web e refletidas na revisão final do `02_schema_postgresql_moderno.sql`.
>
> **Status:** Concluído — Rotinas operacionais reais fechadas e sincronizadas com o arquivo `07_pendencias_migracao_e_ajustes_schema.md` (69 tabelas no banco principal + 4 módulos futuros mapeados das planilhas 2027); pronto para refletir no schema e nos demais documentos técnicos.

---

## 1. Rotina de Reativação de Cliente (PF e PJ)

### 1.1 Quando Ocorre
* Ex-clientes (**PF ou PJ**) com cadastro **Cancelado (`'C'`)** ou **Inativo (`'I'`)** que desejam retornar;
* Clientes que, mesmo sem cancelamento formal no sistema, estão **"parados no tempo"** (deixaram de pagar há muito tempo) e retornam mediante **negociação/quitação** do débito ou **perdão da dívida** (`situacao_parcela = 'PERDOADA'`).

### 1.2 Regras Fundamentais
1. **Sem Novo Cadastro (CPF / CNPJ Único):**
   * Não se deve criar um novo registro de cliente (`clientes_pf` ou `clientes_pj`) nem duplicar o documento no sistema. O cliente retorna no seu cadastro existente, voltando à situação **`'A'` (Ativo)**.
2. **Mesmo Rito da Adesão Inicial (Separação de Taxas PF vs. PJ):**
   * O processo funciona operacionalmente como uma nova adesão:
     * Atualização dos dados cadastrais / nova ficha de contrato;
     * **Taxas e Parâmetros Configurados Separadamente (PF vs. PJ — Tabela 2027):** As taxas padrão (**Taxa de Adesão R\$ 25,00**, **Taxa de Reativação R\$ 25,00**, **Taxa de Manutenção Anual R\$ 25,00** e **Taxa de Adição de Dependente R\$ 35,00** [remoção gratuita]) e os valores mensais (**Titular R\$ 28,00**, **Dependente R\$ 4,00**, desconto de **20% da Cota Única somente sobre as mensalidades**) são configurados **separadamente para PF e para PJ** na área administrativa (`configuracoes_sistema`), que também guarda o **`limite_maximo_dependentes_pf`** configurável (`6` por padrão; vazio = sem limite), **`limite_maximo_dependentes_pj`** (vazio = sem limite), **`idade_minima_adesao_titular` (`18`)** e **`idade_maxima_adesao_titular` (`110`)** — *esta última é exclusivamente uma trava contra erro de digitação de data na adesão/novo cadastro e **jamais** cancela, suspende ou impede a renovação de um associado já cadastrado que atinja ou ultrapasse 110 anos!*:
       * **Pessoa Física (PF):** Na adesão inicial e na reativação, o cliente paga no ato **`Taxa de Adesão/Reativação + 1ª Mensalidade`** em um único lançamento (discriminando a taxa internamente em `valor_taxa_embutida`). Não há isenção nem valor negociado individual na ficha — aplica-se sempre o valor oficial vigente (campanhas promocionais zeram temporariamente para `0,00` na administração). O vencimento da parcela `01/12` do 1º carnê cai no primeiro dia de vencimento escolhido que fique a **mais de `X` dias** do pagamento da entrada, com duas configurações independentes em `configuracoes_sistema`: **`dias_carencia_primeiro_carne_adesao`** (padrão `25` dias) e **`dias_carencia_primeiro_carne_reativacao`** (padrão `25` dias).
       * **Pessoa Jurídica (PJ):** Trabalha com **4 modalidades rígidas de taxa (`modalidade_taxa_pj_enum`)**: **`ISENTO`** *(padrão hoje)*, **`FIXO_POR_EMPRESA`** *(valor único pelo contrato PJ)*, **`POR_FUNCIONARIO`** *(por colaborador titular)* e **`POR_VIDA`** *(por carteirinha emitida — titular + dependentes, ideal para futuro Cartão PVC)*, configuráveis globalmente e negociáveis no contrato PJ conforme alçada RBAC. Ver regra completa do PJ Pós-Pago na **Seção 26**.
3. **Registro Financeiro Obrigatório no Caixa (Correção de Ponto Cego do Legado):**
   * **Como era feito manualmente no legado:** O sistema legado não reconhecia a entrada financeira da reativação. O operador precisava ir direto ao banco, pegar a última parcela do último carnê, alterar manualmente o `ANOMES` e o `DTVENC` para o mês atual, liquidar/baixar os débitos e aguardar o próximo lote de carnês.
   * **Como deve funcionar no novo sistema:** A rotina de reativação deve gerar um lançamento financeiro próprio (ex.: carnê avulso com `id_parc = 'REATIVACAO'` ou equivalente), registrando **data de pagamento, valor recebido e usuário responsável**, para que o dinheiro entre oficialmente nos relatórios de **Caixa / Contas Recebidas** e na trilha de `auditoria_eventos`.
4. **Tratamento das Parcelas Antigas / Carnê Anterior Interrompido:**
   * **Cenário real:** Cliente cancelou em fevereiro com carnê vigente até novembro (tendo parcelas em aberto de março a novembro e a cota `'2699'`). Em julho, ele solicita reativação para começar novo carnê em agosto.
   * **Regra:** Ao reativar:
     * Débitos passados negociados são liquidados conforme o valor pago (ou encerrados por perdão de dívida/negociação, com registro auditável);
     * Parcelas futuras em aberto do carnê anterior (incluindo a `'ÚNICA'` não paga do carnê interrompido) devem ser **canceladas logicamente** (sem `DELETE` físico, preservando histórico) para que não fiquem como pendência em aberto nem colidam com o novo carnê a ser gerado.
5. **Isenção da Taxa de Manutenção Anual no 1º Carnê Pós-Reativação e Fila de Geração:**
   * **Como era feito manualmente no legado:** Como o cliente já possuía `CARNE` anterior (`NUM_PARC = 12`), o sistema legado enxergava o novo carnê como uma *renovação* e somava automaticamente a taxa de manutenção anual ($A$, ex.: R\$ 12,00) na parcela `'01/12'` e na `'ÚNICA'`. O operador precisava editar o banco manualmente após a geração para remover esse valor.
   * **Como deve funcionar no novo sistema:**
     * Ao quitar a taxa de **Adesão** ou de **Reativação**, o sistema insere automaticamente um item na **`fila_geracao_carnes`** (com isenção de taxa anual: $A = 0,00$).
     * O **primeiro carnê padrão `12+1` (`CARNE_PF`) gerado após uma reativação tem $A = 0,00$**, comportando-se exatamente como o primeiro carnê de um cliente recém-matriculado. A cobrança da taxa anual volta a ocorrer apenas nas renovações subsequentes (2º carnê pós-reativação em diante, via varredura de renovação).
     * **Escopo Exclusivo da Remessa de Carnês:** Apenas carnês padrão **`12+1` (`CARNE_PF`)** entram na `fila_geracao_carnes` e na remessa periódica de geração de carnês. Os boletos/recibos de **Adesão** (1 boleto), **Reativação** (1 boleto), **Adição de Dependente** (`ADICAO_DEPENDENTE`), **Renegociação** (acordo) e **2ª Via** **nunca** entram nessa fila nem na remessa de carnês — são impressos/enviados diretamente ao associado pelo operador no ato da operação, e uma renegociação **jamais** consome a isenção pós-reativação.

---

## 2. Histórico Operacional: Substituição Extraordinária de Carnês no Mesmo Ano (`YY99` vs `YY98`)

* **O que aconteceu no passado (2018):** Devido à mudança de banco e à proibição da FEBRABAN de cobrança sem registro, foi necessário cancelar/excluir as parcelas não pagas de carnês já emitidos para o ano e gerar novos carnês a partir de abril do mesmo ano.
* **Por que surgiu o `'YY98'`:** Como os carnês originais já ocupavam `ANOMES = '1899'` (regra da `'ÚNICA'`), a chave primária composta `(NUM_ADESAO, ANOMES)` impediu a criação do novo `'1899'`, forçando a criação emergencial da regra `'AA + 98'`.
* **Diretriz para o Novo Sistema:** O sistema moderno **não deve depender de gambiarras como `'98'`** para reemitir carnês ou reativar clientes no mesmo ano civil. O controle de unicidade deve ser vinculado ao carnê (`num_carne`) e ao status da parcela (conforme detalhado em `07_pendencias_migracao_e_ajustes_schema.md`).

---

## 3. Geração de Carnê em Atraso: Vencimento Real vs. Vencimento de Remessa Bancária

* **Cenário Real:** O carnê anterior terminava em fevereiro, mas o cliente só quitou a 10ª parcela (gatilho de renovação) em julho. Ao gerar o novo carnê em julho, as parcelas de março a julho já estariam com vencimento no passado.
* **Comportamento no Legado:** Como o banco não aceita registrar boletos vencidos, o sistema gerava todas essas parcelas atrasadas diretamente com o próximo vencimento futuro (ex.: agosto). O cliente ficava com várias parcelas no mesmo vencimento, dependendo do campo `ANOMES` para identificar a qual mês cada lâmina pertencia.
* **Diretriz para o Novo Sistema:**
  1. Manter o campo `anomes` e `data_vencimento` no banco guardando a competência e o vencimento real/original para controle interno;
  2. Quando houver parcelas com vencimento no passado, gravar em **`data_vencimento_remessa`** o próximo vencimento válido do cliente;
  3. **Regra Obrigatória de Igualdade (Banco = Papel):** Tanto o registro bancário **CNAB 240** quanto a **impressão do carnê/boleto em PDF** devem usar exatamente a mesma data (**`COALESCE(data_vencimento_remessa, data_vencimento)`**), evitando qualquer recusa no caixa por divergência de vencimento, enquanto `Nº do Documento` e a observação da lâmina deixam claro a qual mês (`anomes`) a parcela se refere.

---

## 4. Fluxo Moderno de Adesão Inicial e Reativação (Gatilho de Pagamento)

* **Mudança Operacional:** No legado, geravam-se números de adesão pré-impressos em estoque (`PF_PRE_IMPRESSO`). No sistema novo, não haverá mais geração prévia de números em estoque.
* **Regra de Pagamento e Ativação (Adesão e Reativação):**
  * **Regra de Pagamento e Ativação Universal (`cadastro_confirmado` — Balcão, WhatsApp e Futuro Site):**
    * A taxa de **Inscrição/Adesão** ou **Reativação** **NÃO nasce paga** — ela nasce **`ABERTA`** e o cadastro nasce com **`cadastro_confirmado = FALSE`** para **todos os canais** (presencial, WhatsApp ou futuro cadastro online pelo site/app);
    * **Trava Universal:** Enquanto `cadastro_confirmado = FALSE`, **nenhum carnê (`CARNE_PF`), entrada em `fila_geracao_carnes` ou carteirinha (inclusive Carteirinha Provisória Digital) pode ser gerado**;
    * A confirmação (`cadastro_confirmado = TRUE`) ocorre exclusivamente mediante a **liquidação efetiva da Taxa de Inscrição (`parcela ADESAO` paga)** com lançamento do valor no caixa (no presencial, além de cadastrar, o operador é obrigado a efetuar a liquidação no caixa para liberar; no WhatsApp/Site, aguarda quitação confirmada + assinatura quando aplicável).

---

## 5. Acordo / Renegociação Parcelada de Dívida (`N` Parcelas em `M` Parcelas)

* **Cenário Real:** Um cliente deve, por exemplo, **R\$ 100,00** (4 parcelas de R\$ 25,00) e negocia pagar essa dívida com ou sem **valor de Entrada no ato** + parcelamento do saldo restante em **$M$ vezes** (ex.: entrada de R\$ 20,00 + restante em 3x, ou sem entrada em 3x — valores que **não são múltiplos** das parcelas originais, podendo ainda envolver desconto ou acréscimo).
* **Como é feito hoje ("por baixo dos panos"):** O sistema legado só consolida em 1 única parcela `'DEBIT'`. Quando há parcelamento da dívida, a equipe gera boletos avulsos fora do sistema, precisa ficar conferindo manualmente no banco se o cliente pagou e ainda enfrenta a dúvida de quais parcelas originais baixar no sistema quando os valores pagos não batem com múltiplos das parcelas antigas.
* **Como deve funcionar no novo sistema:**
  1. O operador seleciona as $N$ parcelas em aberto que entrarão no acordo;
  2. Define as condições do acordo: valor negociado (com eventual desconto/juros), **valor de entrada opcional** (pago no ato/balcão **ou em data de vencimento negociada**), quantidade $M$ de parcelas para o saldo restante e datas de vencimento (usando sempre o padrão **`REN 01/M..REN M/M`**, inclusive **`REN 01/01`** para acordo à vista — aposentando definitivamente o antigo `'DEBIT'`, que fica reconhecido apenas para o passado legado);
  3. **Novação Jurídica e Baixa CNAB `'02'` Segura (Fim da Cobrança Duplicada no Sicoob/DDA):**
     * **Acordo sem entrada (`valor_entrada = 0`):** nasce em `EM_ANDAMENTO`; as $N$ parcelas originais recebem encerramento técnico definitivo por substituição (`valor_pago = 0.00`, `situacao_parcela = 'RENEGOCIADA'`, saindo da inadimplência sem inflar o caixa) **e as originais ainda registradas no Sicoob entram imediatamente na fila de Pedido de Baixa CNAB `'02'`** (evitando duplicidade no DDA / Art. 42 CDC!);
     * **Acordo com entrada (`valor_entrada > 0`):** nasce em `AGUARDANDO_ENTRADA` e **libera as parcelas originais registradas para a fila de Pedido de Baixa CNAB `'02'` no Sicoob assim que a entrada for paga** (passando o acordo para `EM_ANDAMENTO`);
  4. O sistema gera a parcela de **entrada** (quando houver) e as **$M$ novas parcelas do acordo** (`tipo_parcela = 'ACORDO_RENEGOCIACAO'`, `situacao_parcela = 'ABERTA'`) com `nosso_numero` próprio, integradas normalmente à remessa CNAB 240 e com **liquidação automática via arquivo de retorno bancário**, preservando o vínculo completo entre o acordo, as parcelas geradas e as $N$ parcelas originais;
  5. **Quitação Final ou Quebra do Acordo:** Ao quitar a última parcela do acordo, o acordo passa para `QUITADO` e as $N$ originais passam de `'RENEGOCIADA'` para **`'QUITADA_POR_ACORDO'`** (`valor_pago = 0.00`). Se o cliente não pagar o acordo, responde diretamente pelas **parcelas vencidas do acordo** (o débito antigo já foi substituído); se renegociar de novo, um **novo acordo substitui o acordo não cumprido** (mais eventuais novas mensalidades vencidas). *(Apenas se o acordo foi lançado por engano e nenhuma parcela nem entrada foram pagas, pode ser cancelado devolvendo as originais para `'ABERTA'` — com novo `nosso_numero` caso alguma já tenha sido baixada no Sicoob.)*;
  6. **Regra da Sobra de Centavos na 1ª Parcela do Parcelamento:** Sempre que a divisão do saldo parcelado ($V_{\text{total}} - V_{\text{entrada}}$) pelas $M$ parcelas não for exata nos centavos (ex.: R\$ 100,00 dividido em 3x $\to$ base de R\$ 33,33 e sobra de R\$ 0,01), **a diferença de centavos deve ser somada obrigatoriamente na 1ª parcela do parcelamento (`REN 01/M`)** (1ª de R\$ 33,34 e as demais de R\$ 33,33), garantindo que a Entrada + soma das parcelas batam exatamente com o total negociado;
  7. **Filtros no Relatório de Inadimplentes:** O relatório de inadimplentes contará com um **Filtro Geral** (onde aparecem tanto clientes com mensalidades vencidas quanto clientes com parcelas de renegociação vencidas) e um **Filtro Exclusivo de Inadimplência de Renegociações** (para visualizar apenas acordos em atraso).

---

## 6. Rastreabilidade de Caixa e Produção por Unidade, Usuário e Meio de Pagamento (RBAC por Filial)

* **Descoberta Operacional:** A tabela `CONVENIOS` do legado era usada exclusivamente para identificar as **Unidades/Filiais** da associação (controle de produção por unidade), e **não** para comissionados (rotina de comissão não existe na operação e não será implantada). Toda a cobrança bancária é centralizada na **Unidade Matriz (`unidades` com `eh_matriz = TRUE` e suas `contas_bancarias`)**.
* **Comportamento Esperado no Novo Sistema:**
  * Cada **usuário** é vinculado a uma **Unidade/Filial (`unidades`)**;
  * Ao cadastrar um associado, a unidade de origem (`unidade_cadastro_id`) é preenchida automaticamente pela unidade do usuário logado (não mais escolhida em lista de "cadastrantes");
  * Toda liquidação manual/presencial registra automaticamente o usuário logado, a unidade de recebimento (`unidade_recebimento_id`) e o meio de pagamento (`DINHEIRO`, `PIX`, `CARTAO_DEBITO`, `CARTAO_CREDITO`);
  * **Controle de Acesso (RBAC por Unidade):** Funcionários comuns enxergam e operam apenas dados da **sua unidade**; **Administradores** têm visão e gestão global de todas as unidades;
  * Permitir fechamento de caixa diário e relatórios de produção filtrados por **Unidade**, **Usuário** e **Meio de Pagamento**.

---

## 7. Catálogo de Planos, Pacotes Prontos e Benefícios Agregados

* **Evolução em Relação ao Legado:** O sistema legado trabalhava com apenas um valor padrão global digitado pelo operador na hora de gerar o carnê (`valor_titular`, `valor_dependente` e `valor_acrescimo`). **No novo sistema, o operador não digita mais esses valores na geração do carnê** — todos os valores vêm automaticamente da configuração administrativa do plano e dos benefícios vinculados a cada cliente.
* **Novo Modelo Desejado:**
  1. **Gestão de Planos e Combos (`planos` + `plano_beneficios_inclusos` + `configuracoes_sistema`):** O Administrador pode cadastrar planos independentes ou montar novos **pacotes/combos** selecionando um **plano base + quaisquer benefícios adicionais** (ex.: *Básico R\$ 28,00 + Pet R\$ 5,00*). O sistema **sugere** o valor final somando as partes, mas o Administrador tem autonomia para definir um **preço fechado diferente da soma**, cadastrar a **matriz dinâmica de carências (`carencias_regras JSONB`)** (suportando dias, parcelas pagas ou número de utilizações — sempre apenas para direito de uso, jamais para pagamento) e o **bloco de regras particulares (`regras_contrato_texto`)**. As taxas padrão (Adesão R\$ 25,00, Reativação R\$ 25,00, Manutenção Anual R\$ 25,00 e Adição de Dependente R\$ 35,00) ficam centralizadas e separadas para PF e PJ em `configuracoes_sistema`.
  2. **Benefícios / Serviços Agregados (`beneficios_adicionais`) — Elegibilidade (`Anos + Meses`), Termo LGPD, Carência vs. Tolerância de Inadimplência e Impressão Obrigatória no Contrato:** Cada benefício adicional (ex.: *Seguro Funeral*, *Seguro Residencial*, *Cuidado Pet*) pode configurar: **fornecedor vinculado**, **faixa etária exata em meses** (`idade_minima_adesao_meses`, `idade_maxima_adesao_meses` [ex.: **`69 anos e 9 meses` = `837` meses** conforme regra oficial da Seguradora Mongeral — digitado na tela como Anos + Meses], `idade_maxima_permanencia_meses`), **`exige_termo_lgpd`** *(verifica `lgpd_aceito_em IS NOT NULL` — consentimento formal LGPD/contrato atualizado pós-2022, distinto da data técnica `updated_at` de alteração de endereço/telefone!)*, **`tolerancia_parcelas_atraso`** *(**Tolerância de Parcelas em Atraso** — distinto de Carência! Ex.: `2` = continua enviando quem deve até 2 parcelas; toda alteração gera evento de auditoria `REGRA_BENEFICIO_ALTERADA` para linha do tempo histórica por período [ex.: Jan–Out/26 = Y parcelas] cruzável com cada remessa enviada!)*, **`bloqueia_retorno_acima_idade_maxima`**, **matriz dinâmica de carências (`carencias_regras JSONB`)**, **dia de corte e regra de vigência do parceiro (`dia_corte_envio_fornecedor` / `regra_inicio_vigencia`)**, **regras de parentesco/titularidade/limite de vidas**, **`exige_dados_completos_dependente`** e **bloco de regras contratuais (`regras_contrato_texto`)**. **Obrigatório no backend:** ao gerar o PDF de qualquer contrato PF ou PJ, imprimir automaticamente a **Tabela de Carências**, **Limites de Idade**, **Datas de Corte/Vigência** e o **Bloco de Regras Particulares** de cada plano e adicional contratado (congelando tudo no `dados_snapshot_json` de `documentos_emitidos`). Todo beneficiário vigente que cumpre termo LGPD + pagamento dentro da tolerância segue enviado normalmente em todas as planilhas mensais.
  3. **Planilha Mensal Completa, Foto Congelada por Remessa e Alerta de Cortesia (`beneficios_envios_mensais`):** O envio ao parceiro funerário **não é incremental** — todo mês gera-se a **planilha completa** de todas as vidas que cumprem os requisitos no mês vigente (substituindo o processo manual no FlameRobin), congelando a **`tolerancia_parcelas_aplicada`** e gravando uma **foto congelada completa (`snapshot_situacao_json`)** de cada associado (enviado ou não enviado — com idade na data, `lgpd_aceito_em`, parcelas vencidas em aberto, tolerância e motivo exato, permitindo prestar retorno transparente à família em qualquer consulta futura ou falecimento!). Antes de fechar a relação do mês, o sistema exibe o **Alerta de Perda Irreversível** listando uma a uma as pessoas que atingiram/ultrapassaram `idade_maxima_adesao_meses` (`69a9m`), **ainda não marcadas como inaptas definitivas**, que descumprirem LGPD ou tolerância — mostrando **há quantos meses cada pessoa já está nessa situação/cortesia** — para o operador decidir individualmente entre **manter por cortesia** ou **excluir definitivamente** (`perda_definitiva_por_idade = TRUE`, deixando de alertar nos meses seguintes!). Com índices otimizados (`competencia DESC`) + atalhos `ultimo_envio_*` no vínculo, a última data de envio e o histórico ficam instantâneos na ficha interna e na futura **Área Logada do Associado**. Aceita ainda importar de volta a planilha enviada ao parceiro para conferência automática de CPFs (Confirmados $\times$ Faltantes $\times$ Excedentes) e emite **relatório gerencial interno** comparando entradas e saídas mês contra mês.

---

## 8. Central de Contas Bancárias de Cobrança (Multibanco)

* **Necessidade Real:** Os dados bancários pertencem às **contas de cobrança** (e não ao cadastro da empresa matriz), podendo existir múltiplas contas/bancos configurados (ex.: Sicoob `756`, Caixa `104`, Banco do Brasil `001`, etc.) com seus próprios parâmetros de agência, conta, cedente, carteira, multa, juros e controle de remessa.

---

## 9. Pendências de Revisão Jurídica / Documentos Associativos

* **Contratos e Termos de Adesão:** Os documentos associativos atuais não preveem a contratação modular de **bloquinhos de benefícios adicionais** (nem para o titular, nem individualmente por dependente, como cobertura funerária avulsa para pais, sogros, filhos maiores e netos), além de citarem valores de 2022 e apenas vencimentos nos dias `10` ou `25` (no novo sistema: `5, 10, 15, 20, 25`). Nos modelos atualizados **2027** (a espelhar no sistema web), já ficam estabelecidos:
  * **Tabela 2027 oficial:** Titular **R\$ 28,00**, Dependente **R\$ 4,00**, Taxa de Adesão **R\$ 25,00**, Taxa de Reativação **R\$ 25,00**, Taxa de Manutenção Anual **R\$ 25,00**, Taxa de Adição de Dependente **R\$ 35,00** (remoção gratuita) e desconto de **20% na Cota Única exclusivamente sobre as mensalidades**;
  * **Fim definitivo do RG / DI:** apenas o **CPF** é adotado como documento nacional oficial de identificação em todos os cadastros e contratos;
  * **Cláusula LGPD ampliada:** autorização expressa para uso e compartilhamento de dados do titular e dependentes em **sistemas de parceiros terceiros conveniados** (ex.: farmácias conveniadas como Drogasil, clínicas, laboratórios e clubes), contemplando **dependentes maiores** (cônjuge, pais, sogros, filhos e netos maiores — declaração de autorização prévia pelo titular) e **menores** (Art. 14 da LGPD).
* **Documentos de Orientação do Plano Funerário (salvos localmente em `documentos_auxiliares/`, protegidos no `.gitignore`):**
  1. `Funeral_01_Cobertura_Servico_Assistencia_Funeral.pdf` — descritivo detalhado dos serviços da cobertura de Assistência Funeral;
  2. `Funeral_02_Orientacao_Modelo_Boleto_Vencimento.pdf` — folha explicativa sobre vencimento adiado no boleto vs. mês original no `Nº do Documento` (`Adesão+AAMM`) e obrigatoriedade de pagamento em dia para manter seguros/funeral/sorteio;
  3. `Funeral_03_Regras_Especiais_Coberturas.pdf` — regras oficiais das coberturas (MQC, IPA, SAF, Reembolso Funeral e Sorteio Mensal), carência de 90 dias a partir do 1º dia útil do mês seguinte (+ 2 meses para sorteio), limite exato de **`69 anos e 9 meses`** e regra de perda definitiva de retorno por inadimplência acima dessa idade.
* **Lembrete Obrigatório para a Etapa de Implementação dos Contratos PDF:** **Revisar obrigatoriamente esses 3 arquivos (`Funeral_01..03*.pdf`)** junto ao usuário quando chegarmos na fase de construir todos os modelos/templates de **Contratos e Documentos de Adesão em PDF** (`documentos_emitidos`), garantindo atualização de valores, novos dias de vencimento, plano funeral avulso para dependentes, tabela dinâmica de carências e cláusulas particulares.

---

## 10. Clínica Própria, Agenda Médica, Salas, Prontuário Físico Transitório e Impressão Calibrável

* **Contexto Atual:** Hoje os cadastros de **pacientes** (agenda médica) e **associados/dependentes** são mantidos em sistemas/bases separados, gerando contatos desatualizados na associação — já que o associado comparece com muito mais frequência às consultas médicas do que ao atendimento administrativo de carnês.
* **Diretrizes Consolidadas (incorporando o aprendizado do `ABBAC Cadastro 2027`):**
  1. **Vínculo Paciente $\leftrightarrow$ Associado/Dependente:** Um paciente na agenda pode ser **Associado Titular** (`clientes_pf`), **Dependente** (`dependentes_pf` / `dependentes_func_pj`) ou **Paciente Particular/Avulso**. Ao atualizar telefone ou endereço na recepção durante agendamento/consulta, o sistema sincroniza automaticamente o cadastro associativo correspondente (aproveitando índices de busca por telefone e CPF).
  2. **Pagamento na Hora com Tabelas de Desconto por Convênio (Sem Faturamento):** Os convênios das Clínicas Próprias são **acordos de desconto para clientes/públicos de locais específicos** (ex.: *Associado*, *Parceiro*, *Prefeitura*), sem faturamento pós-pago — o cliente **continua pagando na hora do atendimento**, apenas com um valor diferenciado do Particular, motivo pelo qual cada convênio possui sua tabela própria de preços e repasses. O sistema preserva o snapshot de valor de tabela, valor cobrado, economia do associado e cálculo automático de **Repasse Médico × Repasse Clínica** (em `%` ou `R\$`) integrado ao fechamento do caixa diário.
  3. **Controle de Salas / Consultórios e Grade Médica:** Cadastro de salas com etiquetas de capacidade/equipamentos (`tags_capacidade`) cruzando com os requisitos dos procedimentos (`catalogo_procedimentos.tags_requisito`), além de **grade de disponibilidade médica com alocação de sala** e **Mapa de Salas** — essencial para evitar choques e agendar corretamente a próxima vinda do profissional (respeitando também feriados/recessos de `unidades_dias_nao_uteis`).
  4. **Agendamentos Multi-Procedimento e Histórico de Reajustes:** Permitir lançar vários procedimentos no mesmo agendamento (congelando duração estimada e repasses daquele dia) e manter **Relatório de Histórico de Reajustes de Preços** (consultável por profissional, procedimento, convênio e período, exportável em PDF e XLSX).
  5. **Gestão de Prontuário Físico (Fase Transitória até o Prontuário Eletrônico Digital):** Enquanto os prontuários não forem 100% digitais, manter controle completo do número do prontuário, marcação de **óbito**, **arquivo morto**, **posição física na estante/caixa**, reaproveitamento automático de vagas liberadas e **log de transferências** de prontuário.
  6. **Impressão Clínica Calibrável por Computador/Impressora (Transitória):** Enquanto o modelo físico pré-impresso da gráfica for utilizado, oferecer: (a) **etiquetas de prontuário** (8 por folha, com modo sequencial automático a partir do 1º número) e (b) **evolução clínica** com **perfis de calibração em milímetros** (margem superior, esquerda e espaçamento entre linhas) vinculados a cada estação/computador (ex.: PC 1 usa perfil HP M1132, PC 2 usa perfil HP M127).

---

## 11. Geração de Documentos em PDF, Loop de Conferência, Carteirinha Provisória, Digitalização e Fluxo Online (WhatsApp)

* **Como é hoje:** Os documentos contratuais (Ficha de Adesão e Contrato) são gerados fora do sistema (em Excel), impressos para assinatura e digitalizados avulsamente junto com CPF/CNH.
* **Como deve funcionar no novo sistema:**
  1. **Geração Direta em PDF (Sem Word):** O sistema gera automaticamente todos os documentos oficiais em PDF estilizado (Ficha, Contrato, Declaração, Alteração de Dependentes, Exclusão pelo Próprio Dependente, Cancelamento Comum e por Óbito, Autorização e RPA) com os dados do associado, plano e benefícios contratados.
  2. **Loop de Conferência Presencial (Cadastro):** No atendimento presencial, imprime primeiro **1 via da Ficha** para o colaborador pedir conferência ao cliente; havendo erro, volta e corrige no mesmo registro sem duplicar (repetindo o loop até ficar 100% correto). Somente após confirmação imprime o pacote final (**2ª via da Ficha + 2 vias do Contrato + 2 vias da Declaração**; na **Atualização Cadastral**, a impressão da Ficha é em **2 vias**).
  3. **Atendimento Online (WhatsApp) com Trava de Assinatura:** Para associados de cidades sem filial, o operador seleciona o canal **Online / WhatsApp** (`documentos_emitidos.canal_atendimento = 'ONLINE_WHATSAPP'`). O sistema pergunta explicitamente se deseja imprimir ou manter apenas digital e envia o documento para a **Fila de Pendências de Assinatura**, **bloqueando a conclusão definitiva** até que o arquivo assinado seja digitalizado ou anexado no dossiê do associado.
  4. **Carteirinha Provisória Digital (Sob Demanda — `90` / `30` dias):** Pode ser gerada **a qualquer momento em tempo real (em memória)** direto a partir dos dados cadastrais atuais do associado/dependente — **sem gravar registro em `documentos_emitidos` nem arquivo no Storage**! Sai em **1 PDF individual por pessoa** (Titular e Dependentes), no tamanho original da arte (somente digital, nunca para impressão em grade), usando **`Sexo = X`** para opções fora de `M`/`F` (`NB`, `O`, `NI`). **Regra de Validade Automática:** **`90` dias** (`validade_carteirinha_provisoria_mes_carne_dias`) quando o mês/ano de geração for **igual** ao mês/ano de geração do carnê atual; **`30` dias** (`validade_carteirinha_provisoria_outros_dias`) em qualquer outro mês/momento.
  5. **Digitalização Multi-Página Compactada e Dossiê por Pessoa:** Tanto no ato do cadastro quanto posteriormente (aba **"Documentos"**), o atendente pode digitalizar várias páginas ou anexar arquivos do computador, convertidos automaticamente em **1 único PDF compactado** e vinculados ao `num_adesao` — identificando opcionalmente se o documento pertence ao **Titular** ou a um **Dependente específico** (`dependente_pf_id` / `dependente_func_pj_id`).
  6. **Cancelamento por Óbito:** Separa claramente na ficha, no histórico e no PDF os quadros e dados do **Solicitante** (nome e CPF) e do **Associado Falecido**.

---

## 12. Impressão Direta em PDF (Fim da Dependência da Gráfica no `.TXT`)

* **Como é hoje:** O sistema legado gera um `.TXT` posicional de 350 colunas (`REMESSA*.TXT`) que é enviado a uma gráfica específica, a qual converte esse arquivo em 3 PDFs para impressão e montagem dos kits de envio pelos Correios.
* **Como deve funcionar no novo sistema (geração direta em PDF, sem depender do `.TXT`):**
  1. **PDF de Carnês com Imposição de Guilhotina (*Cut-and-Stack*, 3 boletos por página):**
     * Em vez de imprimir um carnê atrás do outro, o sistema agrupa os carnês **em blocos fixos de 3 carnês por 13 páginas**:
       * **Páginas 1 a 13 (Bloco 1):** 1º carnê **sempre na Posição 1 (topo)**, 2º carnê **sempre na Posição 2 (meio)** e 3º carnê **sempre na Posição 3 (base)** — contendo todas as 13 lâminas (`ÚNICA` + `01/12`..`12/12`);
       * **Páginas 14 a 26 (Bloco 2):** 4º carnê na Posição 1, 5º carnê na Posição 2 e 6º carnê na Posição 3 — e assim sucessivamente de 13 em 13 páginas.
     * Ao passar as 13 páginas na guilhotina, os 3 carnês já saem montados e ordenados, sem necessidade de intercalar páginas manualmente.
     * **Pendência a definir na etapa de implementação:** Como tratar o lote quando a quantidade de carnês **não for múltipla de 3** (para evitar desperdício de folhas/espaços em branco — ex.: alerta na prévia, ajuste manual de lote ou layout alternativo para o resto).
  2. **PDF de Etiquetas de Correios:** Geração direta da folha de etiquetas adesivas de endereçamento (padrão do arquivo de referência `Etiquetas ABBAC.pdf`), seguindo a mesma ordenação dos carnês para postagem.
  3. **PDF de Dados Variáveis das Carteirinhas:** Geração direta do PDF de dados variáveis para impressão sobre as carteirinhas pré-impressas coloridas (padrão do arquivo de referência `OS157100_ABBAC_Cartão_Rem 351.pdf`), contendo titular e dependentes na mesma ordem dos carnês para montagem rápida do kit *Carnê + Carteirinhas* no envelope.
  * **Arquivos de Referência Locais (`documentos_auxiliares/`):** Os arquivos reais de exemplo (`REMESSA0000351_&SICOOB.TXT`, `Etiquetas ABBAC.pdf`, `OS157100_ABBAC_Cartão_Rem 351.pdf`) ficam na pasta local `documentos_auxiliares/` (protegida no `.gitignore` por conter dados reais de clientes). Caso não estejam presentes no momento da implementação dos geradores de PDF, solicitar ao usuário.

---

## 13. Gestão de Múltiplos Contatos PJ e Envio de Fatura Mensal

* **Necessidade Real:** Empresas clientes (`clientes_pj`) frequentemente possuem interlocutores distintos (ex.: um contato no **RH** que envia a relação mensal de funcionários ativos/desligados e um ou mais contatos no **Financeiro** que recebem os boletos/faturas mensais).
* **Como deve funcionar no novo sistema:** Cadastro dinâmico de contatos vinculados à empresa PJ (`clientes_pj_contatos`), com marcação booleana **`responsavel_financeiro`** (podendo haver 1 ou N responsáveis), utilizada pelo faturamento mensal PJ para saber exatamente para quais e-mails enviar a fatura/boleto da empresa.

---

## 14. Protocolo Unificado de Movimentações (PF, Dependentes, PJ e Futuro App)

* **Planos por Cargo/Setor (PJ):** Permitir que uma empresa cliente (`clientes_pj`) tenha planos padrão configurados por **setor** ou **cargo**, com liberdade para ajustar o plano ou adicionar benefícios extras individualmente por funcionário (`funcionarios_pj`).
* **Protocolo Único de Solicitações e Formulários (`solicitacoes_movimentacao`):**
  * Mapeia dentro do sistema todas as solicitações formais de **PJ**, **Titulares PF** e **Dependentes PF** (incluindo alteração/inclusão/exclusão de dependentes, cancelamento de plano e **formulário específico para o próprio dependente solicitar sua exclusão do vínculo com um titular**);
  * Cada solicitação gera um **protocolo** com geração/impressão de formulário em PDF quando presencial, anexo de comprovante (formulário assinado, e-mail ou print de WhatsApp), identificação de quem pediu e canal de origem;
  * **Preparado para o Futuro Aplicativo do Associado:** Quando o aplicativo for lançado, o próprio associado/dependente abrirá solicitações diretamente nessa mesma estrutura (entrando com status pendente para validação/execução ou aprovação automática conforme a regra).

---

## 15. Gestão da Rede Credenciada, Clínicas Próprias e Guia PDF (Módulo 1 — Primeira Entrega em Produção)

* **Estratégia Modular de Implantação:** O novo sistema será desenvolvido e colocado em produção **por módulos independentes**, todos compartilhando o mesmo banco de dados oficial PostgreSQL. O **Módulo 1** a entrar no ar será o de **Rede Credenciada / Parceiros** (substituindo as planilhas atuais de listagem e listagem resumida), sendo integrado posteriormente aos módulos de Associados, Financeiro, Autorizações, Clínicas Próprias/Agenda Médica e Portal/App.
* **Abrangência e Clínicas Próprias:**
  * Qualquer associado de qualquer unidade pode utilizar qualquer parceiro da rede (não há restrição geográfica por unidade do associado); apenas no futuro poderá haver restrição por **plano ou benefício adicional** contratado.
  * As **Unidades Próprias da Associação** que possuem clínica médica/odontológica/exames também aparecem na rede credenciada (vinculadas a `unidades`), utilizando a tabela extensível **`convenios`** (nascendo com *Particular*, *Associado*, *Parceiros* e *Encaminhamento Prefeitura*, podendo crescer para N convênios no futuro) — lembrando que convênios são **acordos de desconto para clientes/públicos de locais específicos**, sempre com **pagamento na hora** pelo valor diferenciado do Particular (sem faturamento pós-pago).
* **Flexibilidade Total de Modelos de Benefício (4 Cenários):**
  1. **Valor Fixo** (por convênio em `convenios`: Particular $\times$ Associado, além de Parceiro e Prefeitura quando aplicável);
  2. **Percentual de Desconto Geral (%)** sobre todo o estabelecimento;
  3. **Percentual de Desconto Variável (%)** por subcategoria/grupo de produtos ou serviços;
  4. **Sob Consulta / Tabela Variável** (sem valor ou % fixo, exibindo orientação clara ao associado).
* **Modelo de Precificação em Funil e Escada Anti-Empate (`parceiros_precos_beneficios`):**
  * **Fluxo em Funil (6 Passos):** Na tela de preços do parceiro, os comboboxes filtram em cascata (1. Parceiro $\to$ 2. Local [Todos da Rede ou 1 Filial] $\to$ 3. Especialidade ativa naquele parceiro/local $\to$ 4. Profissional ativo naquele local/especialidade $\to$ 5. Procedimento do catálogo ou descrição livre $\to$ 6. Convênio e preço), sem exigir cadastro prévio de procedimentos por filial e sem precisar duplicar nomes genéricos no catálogo (um único `CONSULTA` é reutilizado com qualquer especialidade: médica, odontológica, jurídica, etc.).
  * **Escada Anti-Empate de 3 Degraus (Zero Empates):** Preço específico de profissional **sempre exige um local definido** (`profissional_id IS NULL OR local_id IS NOT NULL`), garantindo hierarquia estrita sem empates: **3º Profissional na Filial** $\to$ **2º Padrão da Filial** $\to$ **1º Padrão da Rede** *(com atalho na UI para replicar o preço de um profissional em todas as filiais onde ele atende, gravando 1 linha por filial)*.
  * **Zero Duplicidade e Zero Linha Vazia:** O banco impede duas regras ativas duplicadas para a mesma combinação e exige pelo menos Especialidade, Procedimento ou Descrição preenchidos.
* **Conformidade Legal (CRM e LGPD):**
  * **Regra Crítica do CRM (Proibição de Divulgação Pública de Preços):** O servidor/API **jamais** envia valores (R\$) ou percentuais (%) em rotas públicas ou no Guia PDF enviado ao associado quando o cadeado `bloqueio_divulgacao_valores` estiver ativo (padrão `TRUE` para todo cadastro, destravável **exclusivamente por `ADMINISTRADOR`**). A tabela resumida com menores preços é **estritamente interna**.
  * **Separação LGPD (`LGPD.pdf`):** Dados particulares/pessoais do profissional e contatos internos (`parceiros_contatos`) ficam isolados do guia público; redes sociais (Instagram, Facebook e WhatsApp) possuem permissão individual (`SIM`/`NÃO`) de divulgação, e o sistema deve gerar o **Termo LGPD em PDF** para assinatura e arquivamento em `parceiros_documentos`.
* **Governança, Pré-Cadastro e Manutenção da Rede:**
  * **Fluxo de Pré-Cadastro até Assinatura (`PRE_CADASTRO` $\to$ `ATIVO`):** Como parceiros geralmente não estão presencialmente no balcão, todo novo parceiro nasce como **`PRE_CADASTRO`** (**invisível** no Guia PDF, no guia online e nas buscas de atendimento) para gerar e imprimir o **Contrato de Credenciamento** e o **Termo LGPD** (`documentos_emitidos`). Somente quando a equipe confirmar no sistema que o parceiro assinou o contrato/LGPD (e anexar os documentos assinados) é que o cadastro passa a **`ATIVO`** e fica visível;
  * Controle de **duas datas independentes** (`cadastro_atualizado_em` e `precos_atualizados_em`) com alertas automáticos de revisão semestral (6 meses) e botão de confirmação quando não houver alteração;
  * Permissão interna segregada para alteração de tabelas de preços (todos os colaboradores autorizados visualizam valores internos, mas apenas perfis com permissão podem alterar);
  * **Histórico dedicado de reajustes** (`parceiros_precos_historico`) além da auditoria geral;
  * **Destaques:** Separação entre **Destaque Editorial Interno** (menores preços / mais procurados) e **Destaque Patrocinado** (propaganda paga com escopo geral ou por cidade/categoria e data de validade automática);
  * **Guia PDF (estilo Guia Unimed para WhatsApp):** Geração limpa e legível no celular com filtros combinados, sem divulgação monetária no guia público, exibindo data de geração e filtros aplicados no cabeçalho/rodapé;
  * **Preparação para Mapa por Proximidade (Futuro):** `parceiros_locais` já prevê `latitude`, `longitude` (preenchidos de forma automática/opcional a partir do endereço ou link do Google Maps, jamais digitados manualmente), `google_maps_url` e horário de funcionamento estruturado para futuro mapa próprio estilo Google Maps.

---

## 16. Regra Arquitetural Obrigatória: Identidade Única (`CPF`), Troca de Área/Conta, Perfis Dinâmicos, RBAC por Unidade e 2FA Obrigatório

* **Diretriz Inegociável de Identidade Única e Segurança:**
  * **1 Pessoa Humana = 1 Único Login (`usuarios.cpf` Único):** Cada pessoa física possui um único cadastro de acesso no sistema, podendo fazer login digitando **CPF**, **Apelido** ou **E-mail** + Senha + **2FA (Verificação em 2 Etapas) Obrigatório para TODOS** (equipe interna e todos os portais externos), com códigos temporários de 8 dígitos protegidos por hash e validade curta (`usuarios_tokens_seguranca`).
  * **Códigos de Emergência 2FA Estilo GitHub (Exibidos UMA ÚNICA VEZ):** Os códigos de recuperação 2FA são armazenados **apenas como hash irreversível** (`codigos_recuperacao_hash`) e mostrados na tela **uma única vez** na ativação, sob responsabilidade do usuário guardá-los — nunca podem ser consultados depois (nem pelo Master nem no banco!). A área de segurança mostra apenas quantos códigos ainda restam e permite gerar novo lote (exigindo Senha + 2FA), invalidando os antigos imediatamente.
  * **Dispositivos Confiáveis, Logout Automático por Inatividade e Gestão de Sessões (`usuarios_sessoes_dispositivos`):**
    * Qualquer **dispositivo novo exige 2FA obrigatório** + alerta imediato por e-mail; após validar 2FA, o dispositivo pode ser marcado como confiável por prazo limitado (`dias_validade_dispositivo_confiavel`, padrão `30` dias — jamais eterno);
    * **Logout Automático por Inatividade (nunca deixar sessão aberta eternamente):** `20` minutos padrão para Equipe Interna (sincronizado ao fechamento automático de turno de caixa!) e `30` minutos para Portais Externos, com aviso regressivo 2 minutos antes e teto máximo absoluto de sessão (`12h`/`24h`);
    * **Troca de Senha = 2FA Obrigatório + Logout Global:** exige 2FA ativo e derruba instantaneamente (via incremento de `usuarios.token_version`) **todas** as sessões e **todos** os dispositivos confiáveis;
    * **Tela "Meus Dispositivos Conectados":** permite a todo usuário ver os aparelhos ativos, encerrar um a um, remover confiança ou **"Sair de TODOS os dispositivos"**.
  * **Defesa Anti-Ataque em 4 Camadas + Bloqueio de Senhas Vazadas (HIBP `k-Anonymity`):** bloqueio progressivo por conta (*Força Bruta*), limite/bloqueio por IP + desafio anti-robô invisível (*Credential Stuffing*), detecção de **mesma senha tentada em várias contas/IPs diferentes (*Password Spraying*)** via assinatura `HMAC-SHA256` temporária no Redis disparando `ATAQUE_CREDENCIAIS_DETECTADO` ao Master, e verificação automática contra senhas vazadas na internet via API **Have I Been Pwned** usando protocolo `k-Anonymity` (enviando apenas os 5 primeiros caracteres do `SHA-1` — nunca a senha real!).
  * **Múltiplos Papéis e Troca de Área/Conta (`usuario_vinculos_acesso` — Estilo "Mercado Livre"):** Uma mesma pessoa pode exercer mais de um papel no ecossistema (ex.: ser funcionário da Associação, associado PF e/ou representante de uma clínica parceira). Se possuir apenas 1 vínculo ativo, entra direto na sua área; se possuir 2 ou mais, escolhe logo após o login **"Em qual área deseja entrar?"** e pode alternar a qualquer momento pelo botão **"Trocar Área / Conta"** no menu do perfil.
  * **Gestão Individual de Representantes para Parceiros e Empresas PJ (Fim da Senha Compartilhada):** Em `PARCEIRO_PF`, `PARCEIRO_PJ` e `EMPRESA_PJ`, o vínculo distingue **`ADMIN_CONTA`** (dono/administrador) e **`OPERADOR_CONTA`** (recepcionista/representante), permitindo que o próprio parceiro ou empresa dê e revogue acessos nominais para sua equipe com **auditoria individualizada por pessoa física**.
  * **Rastreabilidade Total de Vínculos e Revogações:** Toda concessão e revogação de papel em `usuario_vinculos_acesso` guarda exatamente **quando e por quem** foi criada (`created_at`, `created_by`), alterada (`updated_at`, `updated_by`) e revogada (`ativo = FALSE`, `revogado_em`, `revogado_por_usuario_id`), espelhada também em `auditoria_eventos` (`VINCULO_ACESSO_CRIADO`, `VINCULO_ACESSO_REVOGADO` e `vinculo_acesso_id` em cada ação executada).
  * **Equipe Interna (Perfis-Modelo Dinâmicos + Matriz por Unidade):** Área de Segurança gerenciada pelo **`ADMINISTRADOR_MASTER`** permitindo criar, ativar/desativar e alterar as permissões padrão dos perfis-modelo (nascendo com `ADMINISTRADOR_MASTER` [protegido], `ADMINISTRADOR`, `GERENTE` e `OPERADOR`), com catálogo de **64 permissões** hierárquicas (`permissao_pai_id` impedindo combinações absurdas como editar sem visualizar — incluindo `dependentes.cadastrar_sem_cpf`* e `financeiro.liquidar_cota_unica_atrasada`*), selo **`(Alterado)`** quando personalizado, reconhecimento automático quando coincidir 100% com outro perfil ativo, e chave **"Replicar para todas as unidades"** nascendo **ligada** por padrão (podendo ser desligada para configurar cada filial independentemente).
  * **7 Portais Externos 100% Isolados (SEM acesso à matriz interna):** `ASSOCIADO_PF`, `DEPENDENTE_PF`, `EMPRESA_PJ`, `FUNCIONARIO_PJ`, `DEPENDENTE_PJ`, **`PARCEIRO_PF`** e **`PARCEIRO_PJ`**, com separação estrita pelo vínculo ativo (`vinculo_acesso_id`) aplicada no **backend** e reforçada no banco PostgreSQL (**RLS — *Row-Level Security***):
    * Cada sessão enxerga e opera **exclusivamente** os registros vinculados ao papel/contexto selecionado naquele momento (nunca mistura dados da equipe interna com dados da área de associado ou parceiro);
    * Perfis externos nunca têm acesso a dados internos (contatos particulares, observações internas, tabelas de preço bloqueadas pelo CRM ou registros de terceiros);
    * No futuro módulo de **Autorizações**, a área do `PARCEIRO_PF` / `PARCEIRO_PJ` exibirá apenas os atendimentos/autorizações emitidos especificamente para aquele parceiro.

---

## 17. Regras de Unicidade Cruzada de CPF e Exclusão Lógica de Dependentes (*Soft Delete*)

* **Exclusão Lógica (*Soft Delete*) e CPF Obrigatório para Novos Dependentes (PF e PJ):**
  * Ao remover um dependente, o sistema **nunca apaga o registro fisicamente** (como ocorria no legado). Ele marca **`ativo = FALSE`**, registra **`data_exclusao`** (com auditoria forense em **`deleted_at`/`deleted_by`** e motivo opcional), preserva todo o histórico (inclusive futuro histórico de utilização/economia) e **libera imediatamente o CPF** para outro vínculo.
  * **Obrigatoriedade de CPF em Novos Cadastros:** O CPF do **Titular PF (e Funcionário PJ)** é **sempre obrigatório**. Para **novos Dependentes (PF e PJ)**, o CPF é **obrigatório por padrão**, permitindo cadastro com `cpf = NULL` **exclusivamente mediante autorização de Gerente/Administrador** (`dependentes.cadastrar_sem_cpf`* / Modal de Superior `CADASTRO_DEPENDENTE_SEM_CPF`) — exceto quando o dependente possuir benefício que exija dados completos (ex.: Seguro Funeral), caso em que CPF, estado civil, sexo e nascimento seguem obrigatórios sem exceção.
  * A data de inclusão passa a ser registrada por **`created_at`** (no ETL do legado, preencher com a data de inscrição do titular ou data da migração).
* **Bloqueio Cruzado de CPF Ativo dentro do PF (Válido para Novos Cadastros/Inclusões):**
  * Antes de cadastrar um Titular PF, incluir um Dependente PF ou reativar um cadastro, o backend verifica se o CPF já está **Ativo (`situacao = 'A'`)** em outro vínculo PF (como Titular PF Ativo ou como Dependente PF Ativo de um Titular Ativo);
  * Se estiver ativo em outro lugar, **bloqueia** a operação e orienta que o interessado solicite primeiro sua exclusão/cancelamento no vínculo atual;
  * Se o vínculo anterior já estiver **Cancelado (`'C'`)** ou **Inativo (`'I'`)**, o CPF está **livre** (não trava por eventuais parcelas antigas de carnê interrompido).
* **Cruzamento PF $\times$ PJ (Alerta Forte com Confirmação):**
  * Quando uma empresa PJ incluir um funcionário (ou dependente) cujo CPF já está ativo no PF — ou vice-versa — o sistema **não bloqueia** nem cancela o plano particular automaticamente, mas exibe um **alerta destacado na tela exigindo confirmação** do operador para orientar o associado e evitar cobrança dupla por descuido.
* **Migração do Legado (`ABAC.FDB`):**
  * Contratos antigos já assinados que eventualmente possuam CPF cruzado não serão excluídos na migração; entrarão preservados após o **Relatório Prévio de Saneamento** e serão sinalizados para regularização gradual, aplicando-se a trava rígida a partir dos novos cadastros.

---

## 18. Alçada e Liberação de Desconto / Perdão de Dívida (Presencial ou Remota)

* **Regra Geral:** Atendentes comuns não podem conceder descontos em acordos nem perdoar dívidas antigas em reativações por conta própria. Apenas usuários com a permissão **`renegociacao.autorizar_desconto_perdao`** (e demais alçadas marcadas com `*` no catálogo RBAC de **64 permissões**, padrão em Administradores e Gerentes de unidade) têm essa alçada.
* **Os 2 Fluxos de Liberação na Hora da Operação:**
  1. **Liberação Presencial na Unidade ("Estilo Caixa de Supermercado"):**
     * Nas unidades que possuem Gerente local, o gerente aproxima-se da tela da atendente e digita seu próprio login/senha na janela de autorização para liberar imediatamente aquela operação específica.
  2. **Liberação Remota pelo Administrador (Unidades sem Gerente):**
     * Nas unidades sem gerente presencial, o sistema gera uma solicitação vinculada àquela operação e oferece ao Administrador duas vias rápidas:
       * **Painel de Aprovações:** Notificação no painel do Administrador para aprovar ou rejeitar diretamente no sistema; **ou**
       * **Código Aleatório Único por E-mail:** O sistema envia um código numérico/alfanumérico aleatório para o e-mail do Administrador, que repassa o código à colaboradora para validar na tela.
     * **Segurança do Código:** Cada operação gera um **código novo e exclusivo** (nunca reutilizável), com prazo curto de validade (ex.: 15 minutos), que morre imediatamente após ser usado.
* **Auditoria Obrigatória:** Todas as liberações registram quem solicitou, quem autorizou, o modo de liberação, o valor original, o valor perdoado/descontado e o motivo.

---

## 19. Regras Completas de Elegibilidade na Geração/Renovação de Carnês (`CARNE_PF`)

* **Parâmetros Administrativos:** A tolerância máxima de parcelas vencidas (`max_parcelas_aberto_renovacao`) e a janela de antecipação (`janela_renovacao_carne_dias`, padrão **`70` dias** igual ao legado) são configuradas exclusivamente pelo **Administrador** em área administrativa (`configuracoes_sistema`), sem edição livre na tela de geração de carnês.
* **Critérios Obrigatórios para Renovação Automática (`CARNE_PF` `12+1`):**
  1. Cliente Ativo (`situacao = 'A'`) e sem carnê `CARNE_PF` futuro já emitido para o próximo período;
  2. **Quitação até a 10ª Parcela *(ou Quitação Anual no futuro modo `ANUAL_UNICA`)*:** Nos carnês com parcelas mensais (`CARNE_12_MAIS_UNICA` ou futuro `MENSAL_12X`), as parcelas `01/12` até `10/12` do último carnê `CARNE_PF` devem estar quitadas (manualmente, via banco ou por cascata da `'ÚNICA'`), impedindo geração infinita de carnês para quem parou de pagar; no futuro modo `ANUAL_UNICA` (apenas 1 boleto anual), exige-se que a parcela única esteja paga (`PAGA`) e que falte $\le \text{janela\_renovacao\_carne\_dias}$ (`70` dias) para `carnes.vigencia_fim`;
  3. **Janela Máxima Configurável (`70` Dias à Frente por Padrão):** O vencimento previsto da `01/12` do próximo carnê deve ser $\le \text{Hoje} + \text{janela\_renovacao\_carne\_dias}$ — garantindo que clientes que quitam a `'ÚNICA'` ou adiantam o carnê não recebam o próximo carnê com meses/ano de antecedência;
  4. **Tolerância de Parcelas Comuns Vencidas:** Quantidade de parcelas comuns vencidas em aberto $\le$ tolerância configurada pelo Administrador;
  5. **Bloqueio por Débito em Renegociação (`RENEGOCIACAO`):** Se o cliente possuir qualquer parcela vencida em aberto de acordo/renegociação, a geração automática do carnê é **bloqueada**.
* **Prévia Obrigatória de Carnês Bloqueados (Parcelas Puladas) + Relatório para Cobrança e Reavaliação Contínua:**
  * Antes de confirmar a geração da remessa de carnês, o sistema faz uma **varredura prévia** e gera um **Relatório de Carnês Bloqueados na Geração (exportável em PDF / XLSX para envio imediato à equipe de Cobrança)**, destacando especialmente associados que já pagaram a `10/12`, porém ficaram impedidos por possuírem **parcelas anteriores puladas em aberto** (ou débito em acordo / inadimplência acima da tolerância), já com telefones/WhatsApp e meses exatos pendentes;
  * Esses clientes **permanecem elegíveis/pendentes** para a próxima geração: assim que regularizarem a pendência, a varredura seguinte os inclui normalmente, sem precisar de intervenção manual.

---

## 20. Remoção de Dependente com Carnê em Andamento (Abatimento via CNAB `'04'`)

* **Contexto Real:** Quando um associado exclui um dependente (por falecimento ou outro motivo) enquanto já possui um carnê anual em andamento com parcelas futuras em aberto e já registradas no banco, o valor mensal daquele dependente precisa deixar de ser cobrado nas parcelas restantes.
* **Comportamento Esperado no Sistema Novo:**
  1. Ao confirmar a exclusão do dependente, o sistema detecta automaticamente as parcelas futuras em aberto (`ABERTA` e não vencidas) do carnê `CARNE_PF` vigente e calcula o valor total a abater (ex.: $7 \text{ parcelas} \times \text{valor do dependente}$).
  2. O atendente escolhe entre duas opções na tela:
     * **Abatimento distribuído nas parcelas futuras (Padrão Ideal):** Aplica `valor_abatimento` igual ao valor do dependente em cada parcela futura em aberto (e proporcionalmente na `'UNICA'`, se ainda em aberto, aplicando o desconto de 20% sobre o valor mensal abatido).
     * **Abatimento concentrado na próxima parcela:** Soma o total a abater em uma única parcela (a próxima em aberto), mantendo as demais no valor cheio.
  3. **Envio Automático ao Sicoob (CNAB 240 — Movimento `'04'`):** Para todas as parcelas afetadas que já estavam registradas no banco (`registrado = 'S'`), o sistema marca-as para envio na próxima remessa CNAB 240 com **Código de Movimento `'04'` (Concessão de Abatimento)** — gerando o par obrigatório **`P` + `Q` ambos com código `'04'`** (sem Segmento `R`, conforme regra validada no Validador Sicoob em `04_regras_negocio_financeiro_cnab_arquivos.md`) e preenchendo o campo `Valor do Abatimento` (posições `181..195` do Segmento `P`), permitindo que o associado pague com o valor corrigido diretamente no banco/lotérica/Pix usando o boleto original, reimpresso ou enviado por WhatsApp.

---

## 21. Visão Futura: Integração Direta via API Sicoob Cobrança Bancária v3 (Tempo Real + Boleto Híbrido Pix)

> **Status:** Planejado como **evolução futura** (pós-estabilização do sistema com CNAB 240). Mantido documentado para implementação segura quando a cooperativa liberar o acesso e houver validação completa em ambiente de homologação.

* **Base URL Oficial:** `https://api.sicoob.com.br/cobranca-bancaria/v3`
* **Pré-Requisitos de Produção:**
  * Habilitação do serviço de API de Cobrança junto à cooperativa do Sicoob;
  * Cadastro da aplicação no Portal Sicoob Developers (`client_id`) + certificado digital da Associação (**e-CNPJ A1** / certificado mTLS) armazenado com segurança fora do código-fonte (em cofre de segredos / variáveis de ambiente).
* **Ganho Operacional no Balcão ("Cadastro $\to$ Carnê com Pix na Hora"):**
  * O associado chega na unidade, realiza o cadastro e quita a Taxa de Adesão;
  * O sistema registra imediatamente as **13 parcelas** (`UNICA` + `01/12`..`12/12`) via `POST /boletos` com **`codigoCadastrarPIX`** ativado;
  * O Sicoob retorna na hora o código de barras, linha digitável e o **QR Code Pix (Pix Copia e Cola)** de cada parcela;
  * O sistema gera o **PDF do carnê completo na mesma hora** já com o QR Code Pix impresso em cada lâmina, permitindo que o associado saia do balcão com o carnê pronto para pagamento imediato.
* **Mapeamento Completo dos Endpoints da API v3:**
  1. **Inclusão / Registro Instantâneo (`POST /boletos`):** Registra boletos individuais ou de novos carnês em tempo real, com suporte a `codigoCadastrarPIX` (boleto híbrido Pix) e opção `gerarPdf`.
  2. **Alteração e Abatimento em Tempo Real (`PATCH /boletos/{nossoNumero}`, modelo `BoletoAlteracao`):** Aplica instantaneamente **abatimentos** (ex.: remoção de dependente no meio do carnê), prorrogação de vencimento (`prorrogacaoVencimento`), alteração de valor nominal (`valorNominal`), desconto, multa, juros de mora e Pix — sem aguardar remessa do dia seguinte.
  3. **Baixa / Cancelamento Imediato (`POST /boletos/{nossoNumero}/baixar`):** Ao receber pagamento no balcão (dinheiro/cartão/maquininha) ou cancelar contrato, comanda a baixa imediata no Sicoob para evitar pagamento em duplicidade.
  4. **Consultas e 2ª Via (`GET /boletos`, `GET /boletos/segunda-via`, `GET /pagadores/{numeroCpfCnpj}/boletos`, `GET /boletos/faixas-nosso-numero`):** Consulta situação real do título no banco, faixas de nosso número e emissão de 2ª via.
  5. **Atualização de Pagador (`PUT /pagadores`):** Sincroniza alterações de endereço/e-mail do associado com o banco.
  6. **Liquidação Automática em Tempo Real (`POST /webhooks` + `GET /boletos/movimentacoes`):**
     * **Webhook:** O Sicoob notifica nosso servidor automaticamente assim que qualquer boleto/Pix é liquidado, disparando a liquidação automática (inclusive cascata da `'UNICA'`);
     * **Movimentações (`POST /boletos/movimentacoes` / `/download`):** Rotina agendada diária de conferência ("rede de segurança") para garantir que nenhuma liquidação deixou de ser conciliada caso algum webhook falhe.
  7. **Negativação e Protesto (Opcional Futuro):** Endpoints `/boletos/{nossoNumero}/negativacoes` e `/protestos` disponíveis caso a associação adote essa régua no futuro.
* **Cuidados Arquiteturais Obrigatórios:**
  * **Fila Assíncrona para Lotes Grandes:** Na geração em massa de renovações (centenas/milhares de boletos), enfileirar os envios em segundo plano (*worker*/fila) com controle de taxa (*rate limit*) e retentativas idempotentes para não travar a interface nem sofrer bloqueio da API;
  * **Convivência Híbrida com CNAB 240:** Manter `CNAB_240` como modo padrão inicial e contingência em `contas_bancarias` (`modo_integracao`), permitindo ativar `API_SICOOB_V3` por conta quando estiver 100% homologado.

---

## 22. Pagamentos Antecipados ("Fim do Caderninho") e Protocolo de Envio de Carnês por Unidade

* **Problema Real no Legado:** Devido à trava que impede gerar carnês muito adiantados (janela de `70` dias, configurável), quando um cliente paga mensalidades futuras que ainda não existem no sistema, a equipe precisa anotar manualmente num caderninho e repetir tentativas de liquidação a cada nova geração de carnês.
* **Solução Nativa no Sistema Novo (`pagamentos_antecipados`):**
  1. A atendente registra o recebimento antecipado da competência futura (`anomes`, valor pago, forma de pagamento, unidade e usuário), entrando imediatamente no **Resumo de Recebimentos** da data real e emitindo recibo ao associado;
  2. **Compensação Automática na Geração de Carnês + Cota Única Paga Antecipadamente (Só Carteirinhas):** Toda geração de carnês PF verifica automaticamente os pagamentos antecipados pendentes daquele cliente e já quita as parcelas recém-nascidas correspondentes — **garantindo quitação integral pelo valor pago na época mesmo que o plano tenha sofrido reajuste posterior**, sem duplicar no caixa e sem enviar para remessa CNAB `'01'`. **Caso a Cota Única (`'YY99'`) do novo ciclo já esteja quitada antecipadamente**, o sistema cria o carnê contábil no banco já 100% liquidado em cascata (`QUITADA_POR_UNICA`), **não imprime folhas de carnê em `PDF_CARNES_PF`** e **emite somente as Carteirinhas (`PDF_CARTEIRINHAS`)** (e etiqueta de envio se aplicável);
  3. **Montagem de Carnês, Tela de Controle de Entrega e Alertas de Retirada:** Os PDFs/documentos de montagem destacam claramente as lâminas já pagas antecipadamente para serem retiradas antes do envio ao cliente. Em substituição à antiga planilha manual enviada às unidades (ex.: *"Remessa X — Bom Jardim de Minas.xlsx"*), o sistema oferece uma **Tela de Controle de Entrega de Carnês** filtrável por **Remessa e Unidade** (apenas unidades ativas), exibindo telefones/WhatsApp, selo de parcelas já pagas antecipadamente, opção de imprimir lista de assinatura e baixa da entrega (combobox com Titular + Dependentes ou digitação livre de Terceiro com CPF opcional, ou registro de postagem/devolução dos Correios). Cada contato de aviso feito pela equipe fica registrado em **`carnes_entrega_contatos`**, alimentando **4 alertas com prazos customizáveis** (`7` dias na unidade, `7` dias após aviso sem retirada, `30` dias sugerindo envio pelos Correios/WhatsApp e `5` dias antes do vencimento de boleto com carnê não entregue já com atalho/rotina de envio da 2ª via pelo WhatsApp).

---

## 23. Documentos Emitidos pelo Sistema, Pré-Cadastro, Cortesia Oficial e Liquidação por Código de Barras

* **Terminologia Oficial (`Liquidação` vs. `Baixa`):** Em todo o sistema, **Liquidação** significa exclusivamente o **pagamento/quitação** da parcela (balcão, Pix, cartão, planilha ou retorno `'06'`), enquanto **Baixa** significa exclusivamente a **retirada/cancelamento do registro do boleto no banco** (CNAB `'02'`/`'09'`). *(Retirada de arquivo da nuvem chama-se **Download**.)*
* **Documentos Emitidos (`documentos_emitidos`) vs. Anexos Digitalizados (`documentos_adesao`):** Todo documento oficial gerado pelo sistema (Ficha de Adesão, Contrato, Formulário de Alteração de Dependente, Termo de Cancelamento/Reativação, Contrato de Renegociação, Termo LGPD) recebe numeração sequencial própria, foto congelada dos dados e elo opcional com o documento assinado escaneado depois — permitindo listar pendências de assinatura e exibir tudo na ficha 360º e no futuro portal do cliente. Na substituição de anexos (ex.: novo documento de identificação após casamento), o anexo anterior é preservado por exclusão lógica (**`deleted_at`**, **`deleted_by`** e **`motivo_exclusao`**).
* **Armazenamento Particionado de Arquivos, Compressão Automática, Acesso Exclusivo pelo Backend e `SHA-256` Universal:** Avaliar na codificação a separação imediata dos arquivos em Object Storage dedicado (S3-compatível, fora do disco do banco) particionado em cofres isolados por sensibilidade (**`PUBLIC_MEDIA`** p/ vitrine pública; **`PRIVATE_DOCS`** p/ contratos/CNH/carnês/CNAB/espelhos; **`PRIVATE_BACKUPS`** p/ backups do banco; e futuro **`PRIVATE_SAUDE`** segregado p/ exames e prontuários sob CFM/LGPD Art. 11). Buckets privados têm acesso público 100% bloqueado e credenciais independentes: **apenas o backend** conversa com os cofres (via APIs dedicadas com proxy autenticado, `Magic Bytes`, **compressão automática de fotos/PDFs + remoção de metadados `EXIF`/GPS no upload**, `SHA-256` obrigatório em 100% dos arquivos, conferência de integridade com alerta crítico `INTEGRIDADE_ARQUIVO_FALHA` e registro obrigatório de `UPLOAD_DOCUMENTO` / `DOWNLOAD_DOCUMENTO` em `auditoria_eventos`).
* **Pré-Cadastro $\to$ Confirmado (PF, PJ e Parceiros):** Em PF e PJ, o operador imprime a ficha em pré-cadastro (`cadastro_confirmado = FALSE`, **trava universal** impedindo gerar carnê ou carteirinha em qualquer canal — balcão, WhatsApp ou futuro site — antes da **liquidação da Taxa de Inscrição `ADESAO` no caixa**) podendo corrigir qualquer dado livremente; após confirmado, alterar CPF/CNPJ ou Nome/Razão Social exige justificativa + aprovação de superior. Em Parceiros, o cadastro nasce como `PRE_CADASTRO` (invisível) até confirmação da assinatura do contrato/LGPD.
* **Cortesia / Isenção Oficial (Fim do `11/11/1111`):** Substitui o truque manual da data `11/11/1111` por uma ação oficial (`situacao_parcela = 'ISENTA_CORTESIA'`) com motivo obrigatório e alçada de superior, travando ainda o sistema para **nunca aceitar data de pagamento futura**.
* **Liquidação Manual por Leitor de Código de Barras, Atalho Amigável `'98'` $\to$ `'99'`, Trava de Cota Única Atrasada e Estorno Seguro Pós-Banco:** Suporte direto a leitor óptico (44 dígitos do código de barras), busca por nome/CPF/adesão e **reconhecimento inteligente de hábito operacional**: como os carnês novos voltam ao padrão `AA + '99'` para a Cota Única, se uma colaboradora digitar por costume `Adesão + AA98` (ex.: `251232698`) e não houver parcela `'2698'` daquela adesão, o sistema localiza automaticamente a `COTA_UNICA_ANUAL` `'2699'` correspondente e exibe um aviso educativo amigável antes de confirmar a liquidação (listando todas para escolha caso exista mais de uma no mesmo ano). **Trava de Cota Única Atrasada:** liquidar manualmente a `COTA_UNICA_ANUAL` após o vencimento é **bloqueado para operador comum**, exigindo permissão **`financeiro.liquidar_cota_unica_atrasada`*** (Gerente/Admin) ou **Modal de Autorização de Superior**. **Relatório Obrigatório de Importação de Retorno (`.RET`):** toda importação gera na tela e em **PDF/XLSX** o resumo completo (nº de liquidações `'06'`, bruto/tarifas/líquido, cascatas `'UNICA'`, entradas `'02'`, baixas `'09'`, abatimentos `'12'`/`'13'`, rejeições e qualquer inconsistência — incluindo Cota Única paga após vencimento, títulos não localizados e pagamentos duplicados). Em caso de estorno de liquidação errada cuja baixa bancária `'02'` já foi confirmada no Sicoob, arquivamento da parcela antiga (preservando o Nosso Número histórico) com geração automática de **parcela substituta** com novo Nosso Número.
* **Travas da Atualização Cadastral, Troca de Nome e Correção de Erro de Digitação:**
  * Na **Atualização Cadastral comum**, alteram-se livremente **dados mutáveis** (endereço, telefones, e-mail) e também **`Estado Civil` e `Sexo/Gênero`** (estes vinculados à regra de troca de nome abaixo); campos fixos (`CPF`, `Data de Nascimento`, `Nome da Mãe`) e a lista de **dependentes** ficam bloqueados (dependentes vão sempre pela rotina própria de *Alteração de Dependentes*);
  * **Troca de Nome legítima:** liberada **somente** quando acompanhada de alteração de **Estado Civil OU mudança de Sexo/Gênero**, **exigindo obrigatoriamente a atualização/digitalização do documento de identificação** antes de concluir;
  * **Correção de erro de digitação pós-cadastro:** erros em campos fixos (`CPF`, `Data de Nascimento`, `Nome da Mãe` e `Nome`) não percebidos na conferência inicial só podem ser corrigidos por **Gerente ou Administrador** (ou via Modal de Autorização de Superior), mediante **justificativa obrigatória** e registro completo em `auditoria_eventos`.
* **Pagamento Parcial no Balcão (Manejo de Troco — `parcelas_pagamentos`):**
  * Permite receber **parte do valor de uma parcela** no balcão (facilitando manejo de troco), mediante **justificativa obrigatória**, mantendo o saldo restante em aberto (`situacao_parcela = 'PARCIALMENTE_PAGA'`). O valor entra no caixa da data real; na próxima liquidação o sistema sugere automaticamente apenas o saldo restante; bloqueia valor negativo ou acima do saldo; e somente marca a parcela como `'PAGA'` (liberando baixa CNAB `'02'`) quando completar 100% do valor líquido.
* **Regras de Cota Única e *Gap Check* na Liquidação (Descobertas no `Caixa Diário 2027`):**
  1. **Cota Única paga com mensalidades já pagas no mesmo carnê:** o sistema soma todas as mensalidades já quitadas daquele carnê, lista cada uma (competência, data e valor pago), **cobra apenas a diferença** (`Valor Única - Total Já Pago`) e bloqueia se já atingiu ou superou o valor da Única. Na direção inversa, se a `'ÚNICA'` já estiver paga, **bloqueia absolutamente** receber qualquer mensalidade daquele carnê.
  2. **Aviso Inteligente de Meses Anteriores em Aberto (*Gap Check*):** ao liquidar uma mensalidade, alerta automaticamente se há mensalidades anteriores em aberto (incluindo `PARCIALMENTE_PAGA`), sem confundir parcelas do mesmo carnê quando a liquidação for da `'ÚNICA'`.
* **E-mails Transacionais Imediatos com Confirmação de Entrega/Bounce (Sem Fila Noturna de Outlook):**
  * No sistema web oficial **não existe** fila noturna de envio como no Excel (que foi criada apenas para reduzir erros do Outlook local). Os e-mails são disparados **imediatamente** via provedor transacional com webhook de confirmação (`seguranca.notificacoes_email_log`), registrando se o e-mail foi enviado/entregue ou se retornou como inexistente (**bounce permanente**). Quando um e-mail retorna como inválido, a ficha recebe alerta visual para correção e reenvio em 1 clique — mantendo mensagens específicas por tipo (sem *"boas-vindas"* em cancelamento/óbito) e anexando os **3 PDFs do Auxílio Funeral** exclusivamente para associados enquadrados na idade configurada.

---

## 24. Módulo Financeiro e Caixa Diário Completo (Regras Reais Consolidadas no `Caixa Diário 2027`)

> **Status:** Planejado como **módulo futuro independente**, compartilhando o mesmo banco PostgreSQL.

* No escopo inicial, o sistema oferece o **Relatório de Resumo de Recebimentos** (puxado diretamente de `parcelas` + `parcelas_pagamentos` + `pagamentos_antecipados`, filtrado por data, unidade, operador e meio de pagamento).
* Quando o **Módulo Financeiro / Caixa Diário Completo** for construído, deverá implementar nativamente todas as regras operacionais já validadas no `Caixa Diário 2027` (aproveitando `contas_bancarias` e `unidades_dias_nao_uteis`):
  1. **Livro-Razão Imutável (`caixa_lancamentos`):** `data_evento` (dia real do dinheiro) separada de `data_lancamento` (hora da digitação), módulos (`DIARIO`, `RM`, `AP`), tipos (`PG`, `RG`, `CM`, `AD`, `RA`, `RM`), categorias financeiras, **rateio entre unidades (`RATEIO`)** e estornos sempre sem apagar linhas (*soft delete* com referência ao registro original).
  2. **Controle de Turnos e Conferência Cega de Gaveta (`caixa_conferencias`):** contagem de cédulas e moedas (`R\$ 200` a `R\$ 0,05`) sem exibir o saldo do sistema antes, radar de sobra/falta, **Abertura Expressa** (mesmo usuário reabrindo), **Tomada de Caixa** (quando outro operador assume um turno esquecido aberto) e **Fechamento Automático de turno por inatividade (20 minutos)**.
  3. **Dupla Proteção de Saldo Físico e Regra de Datas/Feriados:** o saldo do dia pode ficar negativo, mas o **saldo físico em espécie da gaveta nunca pode ficar negativo** (validado tanto no saldo global de hoje quanto na data retroativa). Liberação retroativa inteligente até o **último dia útil com movimento real** (usando o cadastro **`unidades_dias_nao_uteis` — exclusivo do `ADMINISTRADOR_MASTER`!** — separando **feriados fixos**, cadastrados 1 única vez com `recorrente_anual = TRUE`, de **dias/períodos de recesso e feriados móveis**, que devem ser **cadastrados anualmente** com `recorrente_anual = FALSE` e alerta anual opcional lembrando o cadastro dos recessos do próximo ano); datas mais antigas exigem alçada de superior; datas futuras são sempre bloqueadas.
  4. **Fechamento Diário, Reserva Automática (Cofre) e Radar "Dever de Casa":**
     * Calcula automaticamente a **Reserva Diária de 10% arredondada para cima em múltiplos de `R\$ 5,00` (`CEILING(..., 5)`)**, calculada **separadamente** sobre entradas em **DINHEIRO** de Mensalidades/Adesões (`RM`/`RA`/`AD`) e de Consultas Médicas (`CM`);
     * Extrato imutável do Cofre/Reserva (`caixa_reserva`) com Resgate e Reposição restritos a `GERENTE`/`ADMIN` (exigindo motivo e saldo), estorno compensatório que bloqueia negativar o cofre e **Saldo Inicial** protegido apenas para `ADMIN`;
     * **Radar "Dever de Casa":** impede operar um novo dia se o dia anterior com movimento não foi fechado (opção de fechamento zerado auditado apenas para `GERENTE`/`ADMIN`); reabertura de caixa fechado estorna automaticamente a reserva do dia.
  5. **Contas a Pagar e Fornecedores:** cadastro de fornecedores com consulta automática de CNPJ (BrasilAPI), lançamentos avulsos ou **em lote recorrente** (`Única`, `Semanal`, `Quinzenal`, `Mensal` sem desvio de datas e ajuste de centavos na última parcela), baixa com **juros ou desconto**, cancelamento com motivo obrigatório e **estorno pela Auditoria reabrindo a conta automaticamente para `PENDENTE`**.
  6. **Evoluções Complementares:** Importação de Extratos Bancários e Fluxo de Caixa consolidado.

---

## 25. Visão Futura: Escolha de Modalidade de Cobrança PF pelo Cliente (Anual vs. Mensal)

> **Status:** **Banco de dados já nasce 100% preparado** (sem alterar o funcionamento atual); **interface e ativação planejadas para versão futura** (junto à Área do Cliente / Portal do Associado).

* **Como funciona hoje (Padrão Obrigatório Atual — `CARNE_12_MAIS_UNICA`):**
  * Todo carnê PF gerado emite **obrigatoriamente 13 lâminas**: as 12 parcelas mensais (`'01/12'`..`'12/12'`) **+** a lâmina **`'UNICA'`** (`COTA_UNICA_ANUAL`, com 20% de desconto sobre as 12 mensalidades).
  * A **emissão** da lâmina `'UNICA'` **não** é opcional — opcional é apenas a decisão do associado de pagá-la em vez das 12 mensais. Por esse motivo, neste formato a `'UNICA'` nunca entra em *Contas a Receber* nem gera *Inadimplência*.
* **Por que criamos a configuração no banco agora (Memória para Versões Futuras):**
  * No futuro, o associado poderá escolher na **Área do Cliente** (e mudar de ideia ao longo dos anos, sempre que desejar) se prefere receber cobrança **Anual** ou **Mensal** — evitando emitir e registrar no banco boletos que ele não pretende usar.
  * Para não esquecermos que essa estrutura já existe pronta no banco e para que serve cada campo:
    1. **`core.configuracoes_sistema.permitir_escolha_modalidade_pf` (`BOOLEAN DEFAULT FALSE`):** Chavinha mestre na área administrativa. Enquanto ficar **`FALSE`**, o sistema trabalha 100% no modelo atual (`CARNE_12_MAIS_UNICA`) e oculta a troca para o cliente. Quando for ligada (**`TRUE`**) em uma versão futura, libera a escolha na ficha cadastral e na Área do Cliente.
    2. **`associados.clientes_pf.modalidade_cobranca` (`CARNE_12_MAIS_UNICA`, `MENSAL_12X`, `ANUAL_UNICA` — padrão `CARNE_12_MAIS_UNICA`):** Guarda a preferência vigente do cliente. Qualquer alteração feita pelo cliente ou atendente durante o ano **não destrói o carnê em andamento** — passa a valer automaticamente na **próxima renovação/geração de carnê** (com registro em `auditoria_eventos`).
    3. **`financeiro.carnes.modalidade_cobranca`, `vigencia_inicio` e `vigencia_fim`:** "Foto congelada" do formato e do período de 12 meses com que aquele carnê foi emitido:
       * **`CARNE_12_MAIS_UNICA` (`13` parcelas):** `'UNICA'` (pagamento opcional — **não** conta em Inadimplência/Contas a Receber) + `'01/12'`..`'12/12'`.
       * **`MENSAL_12X` (`12` parcelas):** Gera apenas `'01/12'`..`'12/12'`, **sem** emitir `'UNICA'`.
       * **`ANUAL_UNICA` (`1` parcela):** Gera **apenas 1 boleto anual (`'UNICA'`)** com desconto anual (+ taxa de manutenção na renovação), **sem** gerar as 12 mensais. **Regra crítica de proteção:** como não existem parcelas mensais neste modo, essa parcela única **CONTA normalmente em Contas a Receber e gera Inadimplência** caso atrase, e a renovação automática do ciclo seguinte é disparada quando ela estiver paga (`PAGA`) e faltarem $\le \text{janela\_renovacao\_carne\_dias}$ (`70` dias) para `carnes.vigencia_fim`.

---

## 26. Faturamento Pós-Pago PJ Completo (Holerite), Curta Permanência (`< 30 dias`), Desconto Negocial e Reconciliação com Fornecedores

* **Modelo Comercial PJ Fechado (Entrada + Pós-Pago por Mês Calendário `01..31`):**
  1. **Abertura / Reativação do Contrato PJ (Uso Imediato):** Gera Fatura de Entrada cobrindo a **1ª mensalidade** dos funcionários iniciais **+** eventual **Taxa de Adesão/Reativação PJ** na modalidade do contrato (`ISENTO` [padrão hoje], `FIXO_POR_EMPRESA`, `POR_FUNCIONARIO` ou `POR_VIDA`). Assinando até `dia_corte_inclusao_pj` (padrão `20`), quita o mês corrente (`ultimo_anomes_faturado = AAMM`); assinando após o corte, quita o mês seguinte (evitando cobrança duplicada no fechamento).
  2. **Fechamento Mensal Pós-Pago (alinhado ao Holerite / eSocial):** Na virada de cada mês, consolida a competência `01..31` para boleto vencendo no mês seguinte *(recomendando dias `10, 15, 20` ou `25`)*.
  3. **Inclusões e Exclusões (Colaboradores e Dependentes PJ):**
     * Inclusão **até o dia de corte (`dia_corte_inclusao_pj`)**: entra na fatura da competência atual (`1× mensalidade + eventual taxa de adesão/PVC`);
     * Inclusão **após o dia de corte**: se continuar ativa na virada do mês, ganha os dias finais de cortesia e entra na competência seguinte; se for desligada **antes de virar o mês**, paga ao menos **1 mensalidade** (+ eventual taxa do contrato), pois recebeu carteirinha provisória e pôde usufruir;
     * Exclusão em qualquer dia do mês (de quem já era ativo): entra pela última vez na competência atual e sai automaticamente no mês seguinte *(única exceção de isenção: `cancelado_por_erro_cadastro = TRUE`)*.
  4. **Alerta de Curta Permanência (`< 30 dias`) e Desconto Negocial (`faturamento_pj.aplicar_desconto*`):**
     * No fechamento mensal PJ, o sistema exibe **alerta destacado** para qualquer colaborador ou dependente que entrou e saiu com menos de 30 dias de permanência;
     * Permite ao Administrador (ou operador mediante Modal de Autorização de Superior) aplicar **Desconto Negocial na Fatura PJ** (`valor_desconto_comercial` + `motivo_desconto_comercial`), não limitado aos casos de 30 dias, deixando o desconto documentado no Demonstrativo PDF e nos relatórios futuros do cliente.
  5. **Demonstrativo Auxiliar Obrigatório da Fatura PJ (PDF anexo ao boleto):**
     * Lista **todas as movimentações do mês** (entradas e saídas de colaboradores e dependentes, destacando permanência `< 30 dias`), a **lista completa de pagantes** discriminando o plano efetivamente cobrado (**`PLANO BASE + ADICIONAL X`** para elegíveis vs. **`PLANO BASE` + observação explicativa** para colaboradores fora dos critérios de idade/elegibilidade do adicional, nunca cobrando adicional de quem não se enquadra!), taxas de adesão/manutenção e o **Resumo Financeiro** (Bruto $-$ Desconto Negocial $=$ Líquido do Boleto).
  6. **Benefícios Terceirizados, Tolerância Auditada e Espelho Congelado Mensal (`beneficios_envios_mensais` — Fim do FlameRobin e da Cópia Manual do Banco):**
     * Cada benefício extra tem seu próprio `dia_corte_envio_fornecedor`, `regra_inicio_vigencia`, **`exige_termo_lgpd`** (`lgpd_aceito_em IS NOT NULL`, separado de `updated_at`), **`tolerancia_parcelas_atraso`** *(**Tolerância de Parcelas em Atraso**, distinta de Carência — toda alteração auditada em `REGRA_BENEFICIO_ALTERADA` para linha do tempo histórica por período, além de congelada em `tolerancia_parcelas_aplicada` em cada remessa!)* e faixa etária exata em **meses** (**sempre configurável por benefício, jamais fixa em código** — ex.: `69 anos e 9 meses` = `837` meses no Funeral);
     * Todo PDF de contrato (PF ou PJ) gerado pelo backend **deve imprimir obrigatoriamente** a **Tabela de Carências** (`carencias_regras JSONB`), os **Limites de Idade**, as **Regras de Corte/Vigência** e o **Bloco de Regras Particulares** (`regras_contrato_texto`), deixando explícito que **carência vale apenas para direito de uso, nunca para pagamento**;
     * O envio ao parceiro funerário (atualmente **Porto Seguro — Layout 3**) é **mensal completo** (não incremental): todo mês gera-se a relação completa das vidas que cumprem termo LGPD + pagamento dentro da tolerância, diferenciando inclusive casos de **parcela pulada (`SO_PP`)** para apoiar a decisão humana, e exibindo antes o **Painel de Alerta de Perda Irreversível** apenas para quem atingiu/ultrapassou a `idade_maxima_adesao_meses` configurada naquele benefício, **ainda não marcado como inapto definitivo**, e não cumpre os requisitos (com **contador automático de há quantos meses está nessa situação/cortesia** e decisão individual entre manter por cortesia ou excluir definitivamente — após excluído uma vez, não alerta mais!).
     * **Análise Nativa de Parcelas Puladas (`PP` / `SO_PP`) e Relatório de Cobrança (Fim da Tabela Manual `TESTE` e do FlameRobin):** O sistema calcula automaticamente — sem precisar carregar tabela manual `TESTE`, pois já conhece quem tem `lgpd_aceito_em` e vínculo ativo no benefício — todas as métricas usadas hoje no script de cobrança e remessa: `qtd_parcelas_vencidas`, `qtd_parcelas_puladas` (parcela vencida em aberto `p1` com parcela mensal posterior `p2` já paga, garantindo `p1.data_vencimento < data_referencia`), **`apenas_parcela_pulada` (`SO_PP`)**, `valor_total_vencido`, `data_mais_antiga_vencida`, `tempo_debito_meses` (meses inteiros exatos) e `ultima_parcela_paga_vencimento`. Além de apoiar o fechamento mensal do benefício, essa rotina gera um **Relatório Nativo de Priorização de Cobrança (Parcelas Vencidas e Puladas)** filtrável por unidade, cidade, faixa etária e `PP` / `SO_PP`.
     * **Backup Automático do Banco Pré-Remessa + Download Exclusivo Master + Limpeza Automática da Nuvem:** Complementando o backup diário automático do servidor de banco, antes de gerar/fechar cada remessa mensal de benefício terceirizado (e também sob demanda pelo `ADMINISTRADOR_MASTER`), o sistema executa em segundo plano um **backup lógico compactado completo (`pg_dump -Fc`)** via papel somente-leitura `sgc_backup`, calcula o selo **`SHA-256`**, salva em cofre privado criptografado na nuvem e cataloga em `lotes_arquivos` (`BACKUP_BANCO_PRE_REMESSA`, evento `BACKUP_BANCO_GERADO`). O **`ADMINISTRADOR_MASTER`** (com 2FA ativo e link temporário assinado, auditado em `DOWNLOAD_DOCUMENTO`) baixa o arquivo `.dump` para seu acervo local eterno. Para nunca encher o servidor, uma rotina diária apaga da nuvem os backups vencidos respeitando 3 travas configuráveis em `configuracoes_sistema`: (i) prazo `dias_retencao_backup_nuvem` (padrão `90` dias); (ii) preservar sempre os últimos `manter_minimo_backups_nuvem` (padrão `3`); e (iii) **`bloquear_expurgo_backup_nao_baixado = TRUE`** (alerta no painel/e-mail do Master **7 dias antes** de vencer e **nunca apaga da nuvem um backup que ainda não foi baixado pelo Master**!). Mesmo após a remoção do arquivo da nuvem (`excluido_storage_em` + `BACKUP_BANCO_EXPURGADO_NUVEM`), o registro histórico e o `hash_sha256` ficam salvos para sempre no banco para validar a autenticidade da cópia local anos depois.
     * **Garantia Jurídica / Cofre de Prova Imutável (substitui Planilha Provisória + cópia `.zip` manual do `ABAC.FDB`):** Ao fechar cada remessa mensal, o sistema: (a) grava todos os enviados e não enviados em `beneficios_envios_mensais` com motivo exato e **espelho financeiro congelado (`snapshot_situacao_json`)** contendo todos os indicadores acima e a lista exata das parcelas abertas naquele dia; (b) arquiva **permanentemente** no Storage (`lotes_arquivos` com assinatura `SHA-256` imutável e `expira_em = NULL`) o **Espelho Congelado da Remessa (XLSX/PDF)** com Enviados, Não Enviados/Retirados e Espelho Financeiro completo do dia + a **Planilha de Envio no Layout do Fornecedor** (ex.: Porto Seguro Layout 3 pré-validada e com **bloqueio rígido contra qualquer CPF duplicado ou inválido**); (c) atualiza os atalhos `ultimo_envio_*` (leitura instantânea na ficha e na futura **Área Logada do Associado**) e, quando houver exclusão irreversível acima da idade limite, grava também **`PERDA_BENEFICIO_POR_IDADE`** na linha do tempo de `historico_contratos`; (d) aceita **importação de retorno oficial da seguradora — prioritariamente o arquivo `*_ATL.xls` (texto delimitado por TAB `Latin-1` com `Item`, `Segurado`, `CPF` normalizado para 11 dígitos e `Prêmio V.G.+APC`, salvando o `Item` em `codigo_externo_fornecedor`)**, além de `*_ATL.pdf` e `.xlsx`, disparando **Alerta Crítico Automático de "Fatura Repetida"** caso a fatura venha idêntica à do mês anterior e **alerta destacado para toda e qualquer inconsistência encontrada** *(mesmo 1 vida faltante/excedente, CPF duplicado, valor unitário/total do prêmio diferente, competência divergente ou grafia diferente — zero divergência silenciosa!)*, gerando na hora o **Painel + Relatório `.xlsx` de Conferência da Fatura** pronto para contestação junto à seguradora; e (e) emite **relatório gerencial interno** comparando entradas e saídas mês contra mês.
     * *Referência obrigatória para a fase de geração dos PDFs de Contrato:* consultar e revisar os 3 documentos de orientação salvos em `documentos_auxiliares/` (`Funeral_01_Cobertura_Servico_Assistencia_Funeral.pdf`, `Funeral_02_Orientacao_Modelo_Boleto_Vencimento.pdf`, `Funeral_03_Regras_Especiais_Coberturas.pdf`).

---

## 27. Migração Limpa, Arquivo Morto Congelado (`legado_arquivo`) e Resgate Automático na Reativação *(A Definir Regras de Corte na Migração)*

* **Objetivo Operacional:** Evitar poluir o banco novo com milhares de cadastros antigos inativos/cancelados e **"ativos fantasmas"** (marcados como ativos no Firebird mas sem pagamento há anos), economizando o saneamento manual na virada sem perder o histórico de ex-clientes que retornarem futuramente.
* **Estrutura sem Firebird em Produção:** No momento da migração definitiva, será gerado um `.sql` dedicado para carregar fielmente os dados históricos de clientes, dependentes, carnês e parcelas do `ABAC.FDB` em um **6º schema congelado dentro do próprio PostgreSQL (`legado_arquivo`)**, com acesso somente leitura aos dados históricos e controle de `resgatado_para_novo` + `anonimizado_lgpd_em`. A linha de corte (quem sobe limpo para o banco operacional vs. quem fica no arquivo morto) será definida somente no momento da migração, mantendo as sequências de `adesoes.numero`, `carnes.numero` e `nosso_numero` iniciando estritamente acima do maior número global do legado (zero colisão futura).
* **Rotina de Comunicação entre o Banco Novo e o `legado_arquivo`:**
  1. Ao cadastrar um novo Titular PF por CPF, o backend procura primeiro em `associados.clientes_pf`; não encontrando, consulta automaticamente `legado_arquivo.legado_clientes` (além de oferecer busca auxiliar por Nome/Número antigo caso o CPF legado esteja inválido);
  2. Encontrando o ex-titular no arquivo morto, o sistema oferece **"Importar Histórico e Iniciar Reativação"** (em vez de criar adesão nova);
  3. Ao confirmar, importa em transação atômica ("tudo ou nada") o titular (com `adesoes.numero` original), dependentes antigos (inativos para escolha do operador), carnês e toda a ficha financeira histórica — **perdoando automaticamente quaisquer dívidas/parcelas abertas vindas do arquivo morto** (`situacao_parcela = 'PERDOADA'`, `valor_pago = 0,00`, sem exigir autorização de superior!) — marca o registro no `legado_arquivo` como `resgatado_para_novo = TRUE` e abre o fluxo normal de **Reativação**;
  4. **LGPD:** Mantém opção exclusiva do `ADMINISTRADOR_MASTER` (auditada) para anonimizar dados pessoais de um ex-cliente específico no `legado_arquivo` em caso de solicitação formal de exclusão pela LGPD.

---

## 28. Autorizações da Rede Credenciada (`autorizacoes_atendimento`)

* **Objetivo Operacional:** Padronizar a emissão de guias de autorização para atendimento nos parceiros credenciados que exigem encaminhamento prévio (`parceiros.exige_autorizacao = TRUE`).
* **Regras Consolidadas (do `ABBAC Cadastro 2027`):**
  1. **Validade Configurável:** prazo padrão de **`30` dias** a partir da emissão (`configuracoes_sistema.validade_autorizacao_dias`);
  2. **Checagem ao Vivo de Situação e Débitos:** no ato da emissão, o sistema verifica automaticamente se o associado/dependente está ativo e sem parcelas vencidas em aberto, congelando essa situação na guia;
  3. **Alerta de Divergência Cadastral:** qualquer divergência (ex.: endereço, telefone, situação ou débito) é registrada automaticamente e comunicada à Matriz (via e-mail transacional com registro em `notificacoes_email_log`);
  4. **Integração com Economia Anual do Associado:** guarda valor de tabela, valor com desconto e economia gerada para compor o futuro relatório anual de vantagens entregues ao associado;
  5. **Fluxo Sem Atrito:** ao cadastrar um novo parceiro durante a emissão de uma guia, o sistema deve recarregar a lista e já selecionar o novo parceiro imediatamente sem perder os dados preenchidos.

---

## 29. Solicitação de RPA — Recibo de Pagamento Autônomo (`prestadores_rpa` e `solicitacoes_rpa`)

* **Objetivo Operacional:** Substituir os formulários manuais em Word/Excel de pedido de pagamento para profissionais/prestadores autônomos sem vínculo empregatício.
* **Regras Consolidadas (do `ABBAC Cadastro 2027`):**
  1. **Cadastro de Prestador Autônomo (`prestadores_rpa`):** dados pessoais, endereço (com busca ViaCEP), **CPF validado (Módulo 11)** e **PIS/CNIS validado (Módulo 11)** — **sem campo RG**, mantendo a padronização CPF-único;
  2. **Regra Contábil Obrigatória:** não permite salvar prestador sem informar **PIS/CNIS OU Nome da Mãe** (exigência contábil para emissão fiscal do RPA);
  3. **Modalidades `VALOR LÍQUIDO` vs. `VALOR BRUTO`:** a solicitação destaca visualmente se o valor combinado com o prestador é líquido (já descontados impostos) ou bruto (a descontar), acompanhado de orientação contábil sobre retenção de INSS/tributos;
  4. **Integração Futura com Contas a Pagar:** toda solicitação emitida gera documento PDF oficial (`documentos_emitidos`) e fica pronta para se integrar automaticamente ao módulo futuro de `contas_pagar` (Seção 24).

---

## 30. Conformidade Obrigatória LGPD (Cookies, Termos Versionados, Retenção Mínima, DPO e Direitos do Titular)

* **Banner de Cookies Padrão ANPD:** Cookies estritamente necessários (login/segurança/dispositivo confiável) ficam ativos e explicados na Política de Cookies; eventuais cookies opcionais no site público nascem desligados por padrão (*opt-in* real) com botões **"Aceitar"** e **"Rejeitar opcionais"** no mesmo destaque e link permanente *"Preferências de Cookies"* no rodapé.
* **Políticas e Termos Versionados (`documentos_legais_versoes` + `lgpd_aceites_registros`):** Controle de versões da Política de Privacidade, Política de Cookies e Termos LGPD com `SHA-256` do texto e registro forense de cada aceite (usuário/cliente/parceiro, versão exata, data/hora e IP), solicitando novo aceite sempre que houver nova versão.
* **Retenção Mínima Necessária e Prazos Legais:** Coleta mínima (sem RG, limpeza de metadados `EXIF`/GPS de fotos); logs de acesso/IPs retidos pelo mínimo legal de 6 meses (*Marco Civil da Internet*) com expurgo/compactação de IPs antigos; tokens expirados removidos em 30 dias; dados contratuais/financeiros/espelhos do funeral retidos por mínimo de 5 anos após encerramento/quitação; futuros prontuários clínicos retidos por 20 anos (CFM) em banco e cofre isolados (`PRIVATE_SAUDE`).
* **Canal do DPO e Direitos do Titular (Art. 18 e 41):** Página pública com canal oficial do Encarregado de Dados (DPO), exportação **"Exportar Meus Dados" (PDF/JSON)** para atendimento de acesso/portabilidade, e rotina auditada exclusiva do `ADMINISTRADOR_MASTER` para **anonimização irreversível** de cadastros sem pendência legal/fiscal (preservando intactos os totais históricos do caixa).
