package com.flyingangels.backend.notification;

import jakarta.persistence.*;
import lombok.*;
import java.time.Instant;

@Entity @Table(name="notifications", uniqueConstraints=@UniqueConstraint(columnNames={"recipient_id", "delivery_key"}))
@Getter @NoArgsConstructor(access=AccessLevel.PROTECTED)
public class Notification {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @Column(nullable=false) private Long recipientId;
    @Column(nullable=false, length=180) private String deliveryKey;
    @Column(nullable=false, length=40) private String type;
    @Column(nullable=false, length=200) private String title;
    @Column(nullable=false, length=2000) private String message;
    @Column(nullable=false, length=300) private String destination;
    @Column(nullable=false) private Instant createdAt;
    private Instant readAt;
    private Instant deletedAt;
    private Instant undoUntil;
    public Notification(Long recipient, String key, String type, String title, String message, String destination, Instant now) {
        this.recipientId=recipient; this.deliveryKey=key; this.type=type; this.title=title;
        this.message=message; this.destination=destination; this.createdAt=now;
    }
    public void mark(boolean read, Instant now) { if (!read) readAt=null; else if (readAt==null) readAt=now; }
    public void delete(Instant now) { if (deletedAt==null) { deletedAt=now; undoUntil=now.plusSeconds(5); } }
    public boolean restore(Instant now) {
        if (deletedAt==null || undoUntil==null || !now.isBefore(undoUntil)) return false;
        deletedAt=null; undoUntil=null; return true;
    }
}
