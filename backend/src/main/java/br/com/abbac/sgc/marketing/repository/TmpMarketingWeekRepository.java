package br.com.abbac.sgc.marketing.repository;

import br.com.abbac.sgc.marketing.model.TmpMarketingWeek;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TmpMarketingWeekRepository extends JpaRepository<TmpMarketingWeek, UUID> {

    @EntityGraph(attributePaths = {"unit", "template", "entries"})
    Optional<TmpMarketingWeek> findByUnitIdAndWeekStartDate(UUID unitId, LocalDate weekStartDate);

    @EntityGraph(attributePaths = {"unit", "template", "entries"})
    Optional<TmpMarketingWeek> findFirstByUnitIdAndWeekStartDateBeforeOrderByWeekStartDateDesc(UUID unitId, LocalDate weekStartDate);

    @EntityGraph(attributePaths = {"unit", "template", "entries"})
    List<TmpMarketingWeek> findByWeekStartDateOrderByUnitNameAsc(LocalDate weekStartDate);

    List<TmpMarketingWeek> findByUnitIdOrderByWeekStartDateDesc(UUID unitId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE TmpMarketingWeek w SET w.template = null WHERE w.template.id = :templateId")
    int clearTemplate(@Param("templateId") UUID templateId);
}
