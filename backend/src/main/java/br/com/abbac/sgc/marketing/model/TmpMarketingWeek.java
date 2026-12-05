package br.com.abbac.sgc.marketing.model;

import jakarta.persistence.*;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(
        name = "tmp_marketing_weeks",
        uniqueConstraints = @UniqueConstraint(name = "uq_tmp_marketing_weeks_unit_date", columnNames = {"unit_id", "week_start_date"})
)
public class TmpMarketingWeek {

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "unit_id", nullable = false)
    private TmpMarketingUnit unit;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "template_id")
    private TmpMarketingTemplate template;

    @Column(name = "week_start_date", nullable = false)
    private LocalDate weekStartDate;

    @Column(name = "hide_empty_days", nullable = false)
    private boolean hideEmptyDays = true;

    @Enumerated(EnumType.STRING)
    @Column(name = "feed_aspect", nullable = false, length = 20)
    private FeedAspect feedAspect = FeedAspect.PORTRAIT_3_4;

    @Enumerated(EnumType.STRING)
    @Column(name = "split_mode", nullable = false, length = 20)
    private SplitMode splitMode = SplitMode.AUTO;

    @Enumerated(EnumType.STRING)
    @Column(name = "story_layout_mode", nullable = false, length = 20)
    private StoryLayoutMode storyLayoutMode = StoryLayoutMode.AUTO;

    @Column(columnDefinition = "TEXT")
    private String caption;

    @Column(name = "scheduled_at")
    private OffsetDateTime scheduledAt;

    @Column(name = "published_image_url", columnDefinition = "TEXT")
    private String publishedImageUrl;

    @Enumerated(EnumType.STRING)
    @Column(name = "publish_status", nullable = false, length = 20)
    private PublishStatus publishStatus = PublishStatus.DRAFT;

    @OneToMany(mappedBy = "week", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("dayOfWeek ASC, sortOrder ASC")
    private List<TmpMarketingEntry> entries = new ArrayList<>();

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
    public TmpMarketingUnit getUnit() { return unit; }
    public void setUnit(TmpMarketingUnit unit) { this.unit = unit; }
    public TmpMarketingTemplate getTemplate() { return template; }
    public void setTemplate(TmpMarketingTemplate template) { this.template = template; }
    public LocalDate getWeekStartDate() { return weekStartDate; }
    public void setWeekStartDate(LocalDate weekStartDate) { this.weekStartDate = weekStartDate; }
    public boolean isHideEmptyDays() { return hideEmptyDays; }
    public void setHideEmptyDays(boolean hideEmptyDays) { this.hideEmptyDays = hideEmptyDays; }
    public FeedAspect getFeedAspect() { return feedAspect; }
    public void setFeedAspect(FeedAspect feedAspect) { this.feedAspect = feedAspect; }
    public SplitMode getSplitMode() { return splitMode; }
    public void setSplitMode(SplitMode splitMode) { this.splitMode = splitMode; }
    public StoryLayoutMode getStoryLayoutMode() { return storyLayoutMode; }
    public void setStoryLayoutMode(StoryLayoutMode storyLayoutMode) { this.storyLayoutMode = storyLayoutMode; }
    public String getCaption() { return caption; }
    public void setCaption(String caption) { this.caption = caption; }
    public OffsetDateTime getScheduledAt() { return scheduledAt; }
    public void setScheduledAt(OffsetDateTime scheduledAt) { this.scheduledAt = scheduledAt; }
    public String getPublishedImageUrl() { return publishedImageUrl; }
    public void setPublishedImageUrl(String publishedImageUrl) { this.publishedImageUrl = publishedImageUrl; }
    public PublishStatus getPublishStatus() { return publishStatus; }
    public void setPublishStatus(PublishStatus publishStatus) { this.publishStatus = publishStatus; }
    public List<TmpMarketingEntry> getEntries() { return entries; }
    public void setEntries(List<TmpMarketingEntry> entries) { this.entries = entries; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
}
