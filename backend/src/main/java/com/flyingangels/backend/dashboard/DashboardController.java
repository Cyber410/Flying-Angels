package com.flyingangels.backend.dashboard;

import com.flyingangels.backend.auth.AthleteSessionService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController @RequiredArgsConstructor
public class DashboardController {
    private final DashboardService dashboards;
    private final AthleteSessionService sessions;
    @GetMapping("/api/dashboard/admin") public DashboardService.Summary admin() { return dashboards.staff(true); }
    @GetMapping("/api/dashboard/coach") public DashboardService.Summary coach() { return dashboards.staff(false); }
    @GetMapping("/api/portal/dashboard") public DashboardService.Summary athlete(@AuthenticationPrincipal Object identity) {
        return dashboards.athlete(sessions.require(identity).athleteId());
    }
}
