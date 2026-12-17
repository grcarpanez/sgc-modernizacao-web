package br.com.abbac.sgc.marketing.repository;

import br.com.abbac.sgc.marketing.model.PostType;
import br.com.abbac.sgc.marketing.model.TmpMarketingTemplate;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TmpMarketingTemplateRepository extends JpaRepository<TmpMarketingTemplate, UUID> {
    List<TmpMarketingTemplate> findAllByOrderByPostTypeAscIsDefaultDescNameAsc();
    List<TmpMarketingTemplate> findByActiveTrueOrderByIsDefaultDescNameAsc();
    List<TmpMarketingTemplate> findByPostTypeAndActiveTrueOrderByIsDefaultDescNameAsc(PostType postType);
    Optional<TmpMarketingTemplate> findFirstByIsDefaultTrueAndActiveTrue();
    Optional<TmpMarketingTemplate> findFirstByPostTypeAndIsDefaultTrueAndActiveTrue(PostType postType);
    Optional<TmpMarketingTemplate> findFirstByPostTypeAndActiveTrueOrderByNameAsc(PostType postType);
    Optional<TmpMarketingTemplate> findByCode(String code);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE TmpMarketingTemplate t SET t.isDefault = false WHERE t.postType = :postType AND t.isDefault = true")
    int clearDefaultByPostType(@Param("postType") PostType postType);
}
