package br.com.abbac.sgc.marketing.model;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "tmp_marketing_elements")
public class TmpMarketingElement {

    @Id
    private UUID id;

    @Column(nullable = false, length = 120)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 40)
    private ElementCategory category = ElementCategory.DECORATIVO;

    @Enumerated(EnumType.STRING)
    @Column(name = "element_kind", nullable = false, length = 30)
    private ElementKind elementKind = ElementKind.DECORATIVO;

    @Enumerated(EnumType.STRING)
    @Column(name = "source_type", nullable = false, length = 30)
    private ElementSourceType sourceType = ElementSourceType.SVG_RECOLORABLE;

    @Column(name = "svg_content", columnDefinition = "TEXT")
    private String svgContent;

    @Column(name = "image_url", columnDefinition = "TEXT")
    private String imageUrl;

    @Column(name = "default_color", nullable = false, length = 20)
    private String defaultColor = "#3B438D";

    @Column(name = "secondary_color", length = 20)
    private String secondaryColor;

    @Column(name = "default_width", nullable = false)
    private int defaultWidth = 160;

    @Column(name = "default_height", nullable = false)
    private int defaultHeight = 160;

    @Column(name = "text_slots_json", nullable = false, columnDefinition = "TEXT")
    private String textSlotsJson = "[]";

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
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public ElementCategory getCategory() { return category; }
    public void setCategory(ElementCategory category) { this.category = category; }
    public ElementKind getElementKind() { return elementKind; }
    public void setElementKind(ElementKind elementKind) { this.elementKind = elementKind; }
    public ElementSourceType getSourceType() { return sourceType; }
    public void setSourceType(ElementSourceType sourceType) { this.sourceType = sourceType; }
    public String getSvgContent() { return svgContent; }
    public void setSvgContent(String svgContent) { this.svgContent = svgContent; }
    public String getImageUrl() { return imageUrl; }
    public void setImageUrl(String imageUrl) { this.imageUrl = imageUrl; }
    public String getDefaultColor() { return defaultColor; }
    public void setDefaultColor(String defaultColor) { this.defaultColor = defaultColor; }
    public String getSecondaryColor() { return secondaryColor; }
    public void setSecondaryColor(String secondaryColor) { this.secondaryColor = secondaryColor; }
    public int getDefaultWidth() { return defaultWidth; }
    public void setDefaultWidth(int defaultWidth) { this.defaultWidth = defaultWidth; }
    public int getDefaultHeight() { return defaultHeight; }
    public void setDefaultHeight(int defaultHeight) { this.defaultHeight = defaultHeight; }
    public String getTextSlotsJson() { return textSlotsJson; }
    public void setTextSlotsJson(String textSlotsJson) { this.textSlotsJson = textSlotsJson; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
}
