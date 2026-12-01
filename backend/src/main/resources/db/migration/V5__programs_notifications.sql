ALTER TABLE meets ADD COLUMN cancelled_at datetime(6) NULL;

CREATE TABLE meet_programs (
    meet_id bigint NOT NULL PRIMARY KEY,
    draft_revision bigint NOT NULL,
    published_revision bigint NOT NULL,
    draft_json longtext NOT NULL,
    published_json longtext,
    published_at datetime(6),
    CONSTRAINT fk_program_meet FOREIGN KEY (meet_id) REFERENCES meets(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE notifications (
    id bigint NOT NULL AUTO_INCREMENT PRIMARY KEY,
    recipient_id bigint NOT NULL,
    delivery_key varchar(180) NOT NULL,
    type varchar(40) NOT NULL,
    title varchar(200) NOT NULL,
    message varchar(2000) NOT NULL,
    destination varchar(300) NOT NULL,
    created_at datetime(6) NOT NULL,
    read_at datetime(6),
    deleted_at datetime(6),
    undo_until datetime(6),
    CONSTRAINT fk_notification_recipient FOREIGN KEY (recipient_id) REFERENCES staff_users(id) ON DELETE CASCADE,
    CONSTRAINT uk_notification_delivery UNIQUE (recipient_id, delivery_key),
    KEY idx_notification_inbox (recipient_id, deleted_at, created_at, id),
    KEY idx_notification_unread (recipient_id, deleted_at, read_at)
) ENGINE=InnoDB;
