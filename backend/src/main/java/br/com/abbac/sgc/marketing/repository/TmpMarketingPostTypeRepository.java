package br.com.abbac.sgc.marketing.repository;

import br.com.abbac.sgc.marketing.model.TmpMarketingPostType;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface TmpMarketingPostTypeRepository extends JpaRepository<TmpMarketingPostType, String> {
    List<TmpMarketingPostType> findAllByOrderBySortOrderAscNameAsc();
    List<TmpMarketingPostType> findByActiveTrueOrderBySortOrderAscNameAsc();
}
