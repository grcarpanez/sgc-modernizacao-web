package br.com.abbac.sgc.marketing.repository;

import br.com.abbac.sgc.marketing.model.TmpMarketingUnit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface TmpMarketingUnitRepository extends JpaRepository<TmpMarketingUnit, UUID> {
    List<TmpMarketingUnit> findByActiveTrueOrderByNameAsc();
    List<TmpMarketingUnit> findAllByOrderByActiveDescNameAsc();

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE TmpMarketingUnit u SET u.defaultTemplate = null WHERE u.defaultTemplate.id = :templateId")
    int clearDefaultTemplate(@Param("templateId") UUID templateId);
}
