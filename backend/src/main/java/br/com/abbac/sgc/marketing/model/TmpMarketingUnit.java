package br.com.abbac.sgc.marketing.model;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "tmp_marketing_units")
public class TmpMarketingUnit {

    @Id
    private UUID id;

    @Column(name = "legacy_unit_code")
    private Integer legacyUnitCode;

    @Column(nullable = false, length = 120)
    private String name;

    @Column(name = "short_name", nullable = false, length = 80)
    private String shortName;

    @Column(length = 18)
    private String cnpj;

    @Column(name = "display_address", nullable = false, length = 220)
    private String displayAddress;

    @Column(name = "google_maps_url", columnDefinition = "TEXT")
    private String googleMapsUrl;

    @Column(name = "contacts_json", nullable = false, columnDefinition = "TEXT")
    private String contactsJson = "[]";

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "default_template_id")
    private TmpMarketingTemplate defaultTemplate;

    @Column(name = "instagram_business_account_id", length = 100)
    private String instagramBusinessAccountId;

    @Column(nullable = false)
    private boolean active = true;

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
    public Integer getLegacyUnitCode() { return legacyUnitCode; }
    public void setLegacyUnitCode(Integer legacyUnitCode) { this.legacyUnitCode = legacyUnitCode; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getShortName() { return shortName; }
    public void setShortName(String shortName) { this.shortName = shortName; }
    public String getCnpj() { return cnpj; }
    public void setCnpj(String cnpj) { this.cnpj = cnpj; }
    public String getDisplayAddress() { return displayAddress; }
    public void setDisplayAddress(String displayAddress) { this.displayAddress = displayAddress; }
    public String getGoogleMapsUrl() { return googleMapsUrl; }
    public void setGoogleMapsUrl(String googleMapsUrl) { this.googleMapsUrl = googleMapsUrl; }
    public String getContactsJson() { return contactsJson; }
    public void setContactsJson(String contactsJson) { this.contactsJson = contactsJson; }
    public TmpMarketingTemplate getDefaultTemplate() { return defaultTemplate; }
    public void setDefaultTemplate(TmpMarketingTemplate defaultTemplate) { this.defaultTemplate = defaultTemplate; }
    public String getInstagramBusinessAccountId() { return instagramBusinessAccountId; }
    public void setInstagramBusinessAccountId(String instagramBusinessAccountId) { this.instagramBusinessAccountId = instagramBusinessAccountId; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
}
