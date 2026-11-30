package com.flyingangels.backend.program;

import jakarta.persistence.*;
import lombok.*;
import java.time.Instant;

/** One aggregate per meet. Published content is copied, never read from the mutable draft. */
@Entity @Table(name="meet_programs") @Getter @NoArgsConstructor(access=AccessLevel.PROTECTED)
public class MeetProgram {
    @Id private Long meetId;
    private long draftRevision;
    private long publishedRevision;
    @Column(nullable=false, columnDefinition="longtext") private String draftJson;
    @Column(columnDefinition="longtext") private String publishedJson;
    private Instant publishedAt;
    public MeetProgram(Long meetId, String emptyJson) { this.meetId = meetId; this.draftJson = emptyJson; }
    public void saveDraft(String json) { draftJson = json; draftRevision++; }
    public void publish(Instant now) { publishedJson = draftJson; publishedRevision = draftRevision; publishedAt = now; }
}
