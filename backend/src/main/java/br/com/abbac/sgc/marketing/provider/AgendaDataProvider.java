package br.com.abbac.sgc.marketing.provider;

import br.com.abbac.sgc.marketing.dto.WeeklyScheduleArtData;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Interface adaptadora (Repository / Adapter Pattern) que isola o gerador de artes
 * da origem real dos dados.
 *
 * Hoje: implementada por {@link TmpDatabaseAgendaDataProvider} lendo as tabelas temporárias
 * {@code tmp_marketing_*}.
 * Futuro: bastará substituir pela implementação que lê {@code core.unidades},
 * {@code rede.profissionais} e {@code rede.subcategorias} sem reescrever o gerador.
 */
public interface AgendaDataProvider {

    WeeklyScheduleArtData getWeeklyScheduleArtData(UUID unitId, LocalDate weekStartDate);

    List<WeeklyScheduleArtData> getAllActiveUnitsWeeklyScheduleArtData(LocalDate weekStartDate);
}
