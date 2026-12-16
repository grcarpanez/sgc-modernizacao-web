package br.com.abbac.sgc.marketing.repository;

import br.com.abbac.sgc.marketing.model.ElementCategory;
import br.com.abbac.sgc.marketing.model.ElementKind;
import br.com.abbac.sgc.marketing.model.TmpMarketingElement;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface TmpMarketingElementRepository extends JpaRepository<TmpMarketingElement, UUID> {
    List<TmpMarketingElement> findByActiveTrueOrderByElementKindDescCategoryAscNameAsc();
    List<TmpMarketingElement> findAllByOrderByActiveDescElementKindDescCategoryAscNameAsc();
    List<TmpMarketingElement> findByActiveTrueAndCategoryOrderByNameAsc(ElementCategory category);
    List<TmpMarketingElement> findByActiveTrueAndElementKindOrderByNameAsc(ElementKind kind);
}
