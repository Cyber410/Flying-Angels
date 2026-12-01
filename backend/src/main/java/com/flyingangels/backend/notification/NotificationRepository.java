package com.flyingangels.backend.notification;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.repository.*;
import java.time.Instant;
import java.util.Optional;

public interface NotificationRepository extends JpaRepository<Notification, Long> {
    Page<Notification> findByRecipientIdAndDeletedAtIsNullOrderByCreatedAtDescIdDesc(Long recipient, Pageable page);
    Page<Notification> findByRecipientIdAndDeletedAtIsNullAndReadAtIsNullOrderByCreatedAtDescIdDesc(Long recipient, Pageable page);
    long countByRecipientIdAndDeletedAtIsNullAndReadAtIsNull(Long recipient);
    boolean existsByRecipientIdAndDeliveryKey(Long recipient, String key);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select n from Notification n where n.id=:id and n.recipientId=:recipient")
    Optional<Notification> owned(Long id, Long recipient);
    @Modifying
    @Query("update Notification n set n.readAt=:now where n.recipientId=:recipient and n.deletedAt is null and n.readAt is null")
    void markAllRead(Long recipient, Instant now);
}
