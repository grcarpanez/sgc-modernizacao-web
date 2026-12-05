package br.com.abbac.sgc.marketing.repository;

import br.com.abbac.sgc.marketing.model.PostType;
import br.com.abbac.sgc.marketing.model.TmpMarketingTemplate;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TmpMarketingTemplateRepository extends JpaRepository<TmpMarketingTemplate, UUID> {
    List<TmpMarketingTemplate> findByActiveTrueOrderByIsDefaultDescNameAsc();
    List<TmpMarketingTemplate> findByPostTypeAndActiveTrueOrderByIsDefaultDescNameAsc(PostType postType);
    Optional<TmpMarketingTemplate> findFirstByIsDefaultTrueAndActiveTrue();
    Optional<TmpMarketingTemplate> findByCode(String code);
}
