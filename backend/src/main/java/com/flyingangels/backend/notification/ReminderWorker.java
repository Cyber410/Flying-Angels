package com.flyingangels.backend.notification;

import com.flyingangels.backend.meet.MeetRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component @RequiredArgsConstructor @Slf4j
public class ReminderWorker {
    private final MeetRepository meets;
    private final ReminderService reminders;
    @Value("${app.notifications.reminders-enabled:true}") private boolean enabled;
    @Scheduled(fixedDelayString="${app.notifications.poll-ms:60000}", initialDelayString="${app.notifications.poll-ms:60000}")
    public void poll() {
        if (!enabled) return;
        for (Long id:meets.findReminderMeetIds()) {
            try { reminders.sendDue(id); }
            catch (RuntimeException failure) { log.error("Reminder delivery failed for meet {}; will retry",id,failure); }
        }
    }
}
