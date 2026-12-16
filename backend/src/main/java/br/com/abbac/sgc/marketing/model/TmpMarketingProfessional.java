package br.com.abbac.sgc.marketing.model;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

@Entity
@Table(name = "tmp_marketing_professionals")
public class TmpMarketingProfessional {

    @Id
    private UUID id;

    @Enumerated(EnumType.STRING)
    @Column(name = "item_type", nullable = false, length = 20)
    private ServiceItemType itemType = ServiceItemType.CONSULTA;

    @Column(name = "display_name", length = 120)
    private String displayName = "";

    @Column(name = "default_specialty", nullable = false, length = 160)
    private String defaultSpecialty;

    @Column(name = "crm", length = 60)
    private String crm;

    @Column(name = "photo_url", columnDefinition = "TEXT")
    private String photoUrl;

    @Column(nullable = false)
    private boolean active = true;

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(
            name = "tmp_marketing_professional_units",
            joinColumns = @JoinColumn(name = "professional_id"),
            inverseJoinColumns = @JoinColumn(name = "unit_id")
    )
    private Set<TmpMarketingUnit> units = new HashSet<>();

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    @PrePersist
    void onCreate() {
        if (id == null) id = UUID.randomUUID();
        OffsetDateTime now = OffsetDateTime.now();
        createdAt = now;
        updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public ServiceItemType getItemType() { return itemType; }
    public void setItemType(ServiceItemType itemType) { this.itemType = itemType != null ? itemType : ServiceItemType.CONSULTA; }
    public String getDisplayName() { return displayName != null ? displayName : ""; }
    public void setDisplayName(String displayName) { this.displayName = displayName != null ? displayName : ""; }
    public String getDefaultSpecialty() { return defaultSpecialty; }
    public void setDefaultSpecialty(String defaultSpecialty) { this.defaultSpecialty = defaultSpecialty; }
    public String getCrm() { return crm; }
    public void setCrm(String crm) { this.crm = crm; }
    public String getPhotoUrl() { return photoUrl; }
    public void setPhotoUrl(String photoUrl) { this.photoUrl = photoUrl; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public Set<TmpMarketingUnit> getUnits() { return units; }
    public void setUnits(Set<TmpMarketingUnit> units) { this.units = units; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
}
