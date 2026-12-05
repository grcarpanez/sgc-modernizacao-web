package br.com.abbac.sgc.marketing.repository;

import br.com.abbac.sgc.marketing.model.TmpMarketingProfessional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TmpMarketingProfessionalRepository extends JpaRepository<TmpMarketingProfessional, UUID> {

    @EntityGraph(attributePaths = "units")
    List<TmpMarketingProfessional> findAllByOrderByActiveDescDisplayNameAsc();

    @EntityGraph(attributePaths = "units")
    List<TmpMarketingProfessional> findByActiveTrueOrderByDisplayNameAsc();

    @EntityGraph(attributePaths = "units")
    @Query("SELECT DISTINCT p FROM TmpMarketingProfessional p LEFT JOIN p.units u WHERE p.active = true AND (u.id = :unitId OR p.units IS EMPTY) ORDER BY p.displayName ASC")
    List<TmpMarketingProfessional> findActiveForUnitOrGlobal(@Param("unitId") UUID unitId);

    @EntityGraph(attributePaths = "units")
    Optional<TmpMarketingProfessional> findWithUnitsById(UUID id);
}
