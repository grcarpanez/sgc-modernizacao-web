package br.com.abbac.sgc.marketing.model;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "tmp_marketing_templates")
public class TmpMarketingTemplate {

    @Id
    private UUID id;

    @Column(nullable = false, unique = true, length = 60)
    private String code;

    @Column(nullable = false, length = 120)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(name = "post_type", nullable = false, length = 30)
    private PostType postType = PostType.AGENDA_SEMANAL;

    @Column(name = "primary_color", nullable = false, length = 20)
    private String primaryColor = "#3B438D";

    @Column(name = "secondary_color", nullable = false, length = 20)
    private String secondaryColor = "#238B1E";

    @Column(name = "whatsapp_color", nullable = false, length = 20)
    private String whatsappColor = "#65CF72";

    @Column(name = "title_shadow_color", nullable = false, length = 20)
    private String titleShadowColor = "#B4B4B4";

    @Column(name = "text_color", nullable = false, length = 20)
    private String textColor = "#000000";

    @Column(name = "background_color", nullable = false, length = 20)
    private String backgroundColor = "#FFFFFF";

    @Column(name = "title_line1", nullable = false, length = 80)
    private String titleLine1 = "AGENDA MÉDICA";

    @Column(name = "title_line2", nullable = false, length = 80)
    private String titleLine2 = "DA SEMANA";

    @Column(name = "footer_cta_text", nullable = false, length = 80)
    private String footerCtaText = "Agende sua consulta";

    @Column(name = "background_image_feed_url", columnDefinition = "TEXT")
    private String backgroundImageFeedUrl;

    @Column(name = "background_image_story_url", columnDefinition = "TEXT")
    private String backgroundImageStoryUrl;

    @Column(name = "feed_layout_json", columnDefinition = "TEXT")
    private String feedLayoutJson;

    @Column(name = "story_layout_json", columnDefinition = "TEXT")
    private String storyLayoutJson;

    @Column(name = "is_default", nullable = false)
    private boolean isDefault = false;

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
    public String getCode() { return code; }
    public void setCode(String code) { this.code = code; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public PostType getPostType() { return postType; }
    public void setPostType(PostType postType) { this.postType = postType; }
    public String getPrimaryColor() { return primaryColor; }
    public void setPrimaryColor(String primaryColor) { this.primaryColor = primaryColor; }
    public String getSecondaryColor() { return secondaryColor; }
    public void setSecondaryColor(String secondaryColor) { this.secondaryColor = secondaryColor; }
    public String getWhatsappColor() { return whatsappColor; }
    public void setWhatsappColor(String whatsappColor) { this.whatsappColor = whatsappColor; }
    public String getTitleShadowColor() { return titleShadowColor; }
    public void setTitleShadowColor(String titleShadowColor) { this.titleShadowColor = titleShadowColor; }
    public String getTextColor() { return textColor; }
    public void setTextColor(String textColor) { this.textColor = textColor; }
    public String getBackgroundColor() { return backgroundColor; }
    public void setBackgroundColor(String backgroundColor) { this.backgroundColor = backgroundColor; }
    public String getTitleLine1() { return titleLine1; }
    public void setTitleLine1(String titleLine1) { this.titleLine1 = titleLine1; }
    public String getTitleLine2() { return titleLine2; }
    public void setTitleLine2(String titleLine2) { this.titleLine2 = titleLine2; }
    public String getFooterCtaText() { return footerCtaText; }
    public void setFooterCtaText(String footerCtaText) { this.footerCtaText = footerCtaText; }
    public String getBackgroundImageFeedUrl() { return backgroundImageFeedUrl; }
    public void setBackgroundImageFeedUrl(String backgroundImageFeedUrl) { this.backgroundImageFeedUrl = backgroundImageFeedUrl; }
    public String getBackgroundImageStoryUrl() { return backgroundImageStoryUrl; }
    public void setBackgroundImageStoryUrl(String backgroundImageStoryUrl) { this.backgroundImageStoryUrl = backgroundImageStoryUrl; }
    public String getFeedLayoutJson() { return feedLayoutJson; }
    public void setFeedLayoutJson(String feedLayoutJson) { this.feedLayoutJson = feedLayoutJson; }
    public String getStoryLayoutJson() { return storyLayoutJson; }
    public void setStoryLayoutJson(String storyLayoutJson) { this.storyLayoutJson = storyLayoutJson; }
    public boolean isDefault() { return isDefault; }
    public void setDefault(boolean aDefault) { isDefault = aDefault; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
}
