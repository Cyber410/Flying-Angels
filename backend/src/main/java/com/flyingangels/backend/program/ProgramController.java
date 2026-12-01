package com.flyingangels.backend.program;

import com.flyingangels.backend.auth.AthleteSessionService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import static com.flyingangels.backend.program.ProgramDtos.*;

@RestController @RequiredArgsConstructor
public class ProgramController {
    private final ProgramService programs;
    private final AthleteSessionService sessions;
    @GetMapping("/api/meets/{id}/program/draft")
    public View draft(@PathVariable Long id) { return programs.draft(id); }
    @PutMapping("/api/meets/{id}/program/draft")
    public View save(@PathVariable Long id, @Valid @RequestBody Save body) { return programs.save(id, body); }
    @PostMapping("/api/meets/{id}/program/publish")
    public View publish(@PathVariable Long id, @Valid @RequestBody Publish body) { return programs.publish(id, body.revision()); }
    @GetMapping("/api/portal/meets/{id}/program")
    public View published(@PathVariable Long id, @AuthenticationPrincipal Object identity) {
        return programs.published(id, sessions.require(identity).athleteId(), false);
    }
    @GetMapping("/api/portal/meets/{id}/schedule")
    public View personal(@PathVariable Long id, @AuthenticationPrincipal Object identity) {
        return programs.published(id, sessions.require(identity).athleteId(), true);
    }
}
