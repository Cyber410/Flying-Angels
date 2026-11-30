package com.flyingangels.backend.notification;

import com.flyingangels.backend.auth.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.time.*;
import java.util.*;

@Service @RequiredArgsConstructor
public class NotificationService {
    private final NotificationRepository notifications;
    private final StaffUserRepository users;
    private final Clock clock;
    public record Item(Long id, String type, String title, String message, String destination,
                       Instant createdAt, Instant readAt) {
        static Item from(Notification n) { return new Item(n.getId(), n.getType(), n.getTitle(), n.getMessage(), n.getDestination(), n.getCreatedAt(), n.getReadAt()); }
    }
    public record Inbox(List<Item> content, long unreadCount, long totalElements, int totalPages, int page) {}
    public record Deleted(Instant undoUntil) {}

    @Transactional(readOnly=true)
    public Inbox list(Long userId, boolean unread, int page, int size) {
        if (page < 0 || size < 1 || size > 100) throw new IllegalArgumentException("Choose a page >= 0 and size between 1 and 100");
        var pageable = PageRequest.of(page, size);
        var result = unread ? notifications.findByRecipientIdAndDeletedAtIsNullAndReadAtIsNullOrderByCreatedAtDescIdDesc(userId, pageable)
                : notifications.findByRecipientIdAndDeletedAtIsNullOrderByCreatedAtDescIdDesc(userId, pageable);
        return new Inbox(result.map(Item::from).getContent(), count(userId), result.getTotalElements(), result.getTotalPages(), page);
    }
    @Transactional(readOnly=true)
    public long count(Long id) { return notifications.countByRecipientIdAndDeletedAtIsNullAndReadAtIsNull(id); }
    @Transactional
    public Item mark(Long userId, Long id, boolean read) {
        var item = owned(userId, id);
        if (item.getDeletedAt()!=null) throw missing();
        item.mark(read, clock.instant()); return Item.from(item);
    }
    @Transactional public void markAll(Long userId) { notifications.markAllRead(userId, clock.instant()); }
    @Transactional
    public Deleted delete(Long userId, Long id) { var item=owned(userId,id); item.delete(clock.instant()); return new Deleted(item.getUndoUntil()); }
    @Transactional
    public Item restore(Long userId, Long id) {
        var item=owned(userId,id);
        if (!item.restore(clock.instant())) throw new ResponseStatusException(HttpStatus.CONFLICT, "The 5-second Undo period has expired");
        return Item.from(item);
    }

    /** Called within the source transaction: source action and delivery rows commit atomically. */
    @Transactional
    public void meetAction(String type, String key, Long meetId, String meetName, String message,
                           Collection<Long> affectedAthletes, boolean staffBroadcast) {
        Set<Long> affected = new HashSet<>(affectedAthletes);
        for (var user : users.findAllByOrderByNameAscIdAsc()) {
            boolean staff = user.getRole()==StaffRole.ADMIN || user.getRole()==StaffRole.COACH;
            if (!user.isActive() || !(staff && staffBroadcast || user.getRole()==StaffRole.ATHLETE && affected.contains(user.getAthleteId()))) continue;
            String destination = staff ? "/meets/"+meetId : "/portal/meets/"+meetId+"/program";
            if (!staff && (type.equals("NOMINATION") || type.equals("AVAILABILITY_REMINDER") || type.equals("ASSIGNMENT_CHANGED") || type.equals("MEET_CANCELLED"))) destination="/portal";
            if (!staff && type.equals("PARTICIPATION_REMINDER")) destination="/portal/meets/"+meetId+"/program?view=schedule";
            if (staff && type.equals("AVAILABILITY_RESPONSE")) destination="/availability?meetId="+meetId;
            deliver(user.getId(), key, type, meetName, message, destination);
        }
    }

    private void deliver(Long recipient, String key, String type, String title, String message, String destination) {
        // Source actions and scheduler hold the meet lock, serializing duplicate checks for that meet.
        if (!notifications.existsByRecipientIdAndDeliveryKey(recipient, key))
            notifications.save(new Notification(recipient,key,type,title.length()>200?title.substring(0,200):title,message,destination,clock.instant()));
    }
    private Notification owned(Long userId, Long id) { return notifications.owned(id,userId).orElseThrow(NotificationService::missing); }
    private static ResponseStatusException missing() { return new ResponseStatusException(HttpStatus.NOT_FOUND,"Notification not found"); }
}
