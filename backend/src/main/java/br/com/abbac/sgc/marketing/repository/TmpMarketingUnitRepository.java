package br.com.abbac.sgc.marketing.repository;

import br.com.abbac.sgc.marketing.model.TmpMarketingUnit;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface TmpMarketingUnitRepository extends JpaRepository<TmpMarketingUnit, UUID> {
    List<TmpMarketingUnit> findByActiveTrueOrderByNameAsc();
    List<TmpMarketingUnit> findAllByOrderByActiveDescNameAsc();
}
