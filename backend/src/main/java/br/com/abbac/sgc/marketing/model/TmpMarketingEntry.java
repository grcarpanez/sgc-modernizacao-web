package br.com.abbac.sgc.marketing.model;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "tmp_marketing_entries")
public class TmpMarketingEntry {

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "week_id", nullable = false)
    private TmpMarketingWeek week;

    @Column(name = "day_of_week", nullable = false)
    private short dayOfWeek; // 1 = Segunda ... 6 = Sábado

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "professional_id")
    private TmpMarketingProfessional professional;

    @Column(name = "professional_display_name", length = 120)
    private String professionalDisplayName = "";

    @Column(name = "specialty_display_name", nullable = false, length = 160)
    private String specialtyDisplayName;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder = 0;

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
    public TmpMarketingWeek getWeek() { return week; }
    public void setWeek(TmpMarketingWeek week) { this.week = week; }
    public short getDayOfWeek() { return dayOfWeek; }
    public void setDayOfWeek(short dayOfWeek) { this.dayOfWeek = dayOfWeek; }
    public TmpMarketingProfessional getProfessional() { return professional; }
    public void setProfessional(TmpMarketingProfessional professional) { this.professional = professional; }
    public String getProfessionalDisplayName() { return professionalDisplayName != null ? professionalDisplayName : ""; }
    public void setProfessionalDisplayName(String professionalDisplayName) { this.professionalDisplayName = professionalDisplayName != null ? professionalDisplayName : ""; }
    public String getSpecialtyDisplayName() { return specialtyDisplayName; }
    public void setSpecialtyDisplayName(String specialtyDisplayName) { this.specialtyDisplayName = specialtyDisplayName; }
    public int getSortOrder() { return sortOrder; }
    public void setSortOrder(int sortOrder) { this.sortOrder = sortOrder; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
}
