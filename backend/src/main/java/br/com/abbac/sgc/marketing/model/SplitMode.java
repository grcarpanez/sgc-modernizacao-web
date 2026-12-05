package br.com.abbac.sgc.marketing.model;

public enum SplitMode {
    AUTO,    // Sugere/divide automaticamente em 2 posts quando não couber com boa leitura na div-agenda
    SINGLE,  // Mantém em 1 post único (com compactação segura)
    SPLIT_2  // Sempre divide em 2 posts (Carrossel Parte 1/2 e Parte 2/2)
}
