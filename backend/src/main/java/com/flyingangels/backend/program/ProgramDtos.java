package com.flyingangels.backend.program;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.*;
import java.util.List;

public final class ProgramDtos {
    private ProgramDtos() {}
    public enum Round { HEAT, QUARTER_FINAL, SEMI_FINAL, FINAL, QUALIFICATION, TIMED_FINAL }
    public record Session(@NotBlank @Size(max=36) String id, @NotNull @Positive Long eventId,
            Long categoryId, String eventName, String categoryName, @NotNull Round round,
            LocalTime reportingTime, boolean reportingTbc, LocalTime startTime, boolean startTbc,
            @NotBlank @Size(max=300) String location, boolean conditional) {}
    public record Day(@NotBlank @Size(max=36) String id, @NotNull LocalDate date,
            @Size(max=10000) String instructions, @NotNull @Size(max=500) List<@NotNull @Valid Session> sessions) {}
    public record Content(@Size(max=10000) String instructions,
            @NotNull @Size(max=100) List<@NotNull @Valid Day> days) {
        public static Content empty() { return new Content("", List.of()); }
    }
    public record Save(@NotNull @PositiveOrZero Long revision, @NotNull @Valid Content content) {}
    public record Publish(@NotNull @PositiveOrZero Long revision) {}
    public record View(long revision, long publishedRevision, Instant publishedAt, Content content, boolean cancelled) {}
}
