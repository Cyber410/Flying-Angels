package com.flyingangels.backend.notification;

import com.flyingangels.backend.auth.StaffPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.Map;

@RestController @RequestMapping("/api/notifications") @RequiredArgsConstructor
public class NotificationController {
    private final NotificationService notifications;
    public record Read(@NotNull Boolean read) {}
    private Long owner(Object identity) {
        if (identity instanceof StaffPrincipal principal) return principal.id();
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in to view your notifications");
    }
    @GetMapping
    public NotificationService.Inbox list(@AuthenticationPrincipal Object identity, @RequestParam(defaultValue="ALL") String filter,
            @RequestParam(defaultValue="0") int page, @RequestParam(defaultValue="20") int size,
            @RequestParam(required=false) Integer limit) {
        if (!filter.equals("ALL") && !filter.equals("UNREAD")) throw new IllegalArgumentException("Choose All or Unread notifications");
        return notifications.list(owner(identity), filter.equals("UNREAD"), page, limit==null?size:limit);
    }
    @GetMapping("/unread-count") public Map<String,Long> count(@AuthenticationPrincipal Object identity) { return Map.of("unreadCount", notifications.count(owner(identity))); }
    @PatchMapping("/{id}") public NotificationService.Item mark(@AuthenticationPrincipal Object identity, @PathVariable Long id, @Valid @RequestBody Read body) { return notifications.mark(owner(identity),id,body.read()); }
    @PostMapping("/read-all") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markAll(@AuthenticationPrincipal Object identity) { notifications.markAll(owner(identity)); }
    @DeleteMapping("/{id}") public NotificationService.Deleted delete(@AuthenticationPrincipal Object identity,@PathVariable Long id) { return notifications.delete(owner(identity),id); }
    @PostMapping("/{id}/restore") public NotificationService.Item restore(@AuthenticationPrincipal Object identity,@PathVariable Long id) { return notifications.restore(owner(identity),id); }
}
