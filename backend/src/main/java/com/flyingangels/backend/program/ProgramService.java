package com.flyingangels.backend.program;

import com.flyingangels.backend.availability.AvailabilityRequestRepository;
import com.flyingangels.backend.event.*;
import com.flyingangels.backend.meet.*;
import com.flyingangels.backend.notification.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.util.*;
import static com.flyingangels.backend.program.ProgramDtos.*;

@Service @RequiredArgsConstructor
public class ProgramService {
    private final MeetProgramRepository programs;
    private final MeetRepository meets;
    private final EventRepository events;
    private final EventParticipationRepository assignments;
    private final AvailabilityRequestRepository nominations;
    private final NotificationService notifications;
    private final ObjectMapper json;
    private final Clock clock;

    @Transactional(readOnly=true)
    public View draft(Long meetId) {
        var meet = meet(meetId);
        return programs.findById(meetId).map(p -> view(p, false, meet.isCancelled()))
                .orElseGet(() -> new View(0, 0, null, Content.empty(), meet.isCancelled()));
    }

    @Transactional
    public View save(Long meetId, Save request) {
        var meet = lock(meetId);
        if (meet.isCancelled()) throw conflict("This meet is cancelled; its program cannot be changed");
        var program = programs.findById(meetId).orElseGet(() -> new MeetProgram(meetId, json.writeValueAsString(Content.empty())));
        if (program.getDraftRevision() != request.revision()) throw conflict("The program changed. Reload before saving to avoid overwriting another editor");
        var validated = validate(meet, request.content());
        program.saveDraft(json.writeValueAsString(validated));
        programs.save(program);
        return view(program, false, false);
    }

    @Transactional
    public View publish(Long meetId, long revision) {
        var meet = lock(meetId);
        if (meet.isCancelled()) throw conflict("A cancelled meet cannot publish a program");
        var program = programs.findById(meetId).orElseThrow(() -> conflict("Add at least one day containing a session before publishing"));
        if (program.getDraftRevision() != revision) throw conflict("The draft changed. Save and preview the current version before publishing");
        var content = validate(meet, decode(program.getDraftJson()));
        if (content.days().stream().allMatch(d -> d.sessions().isEmpty()))
            throw conflict("Add at least one day containing a session before publishing");
        if (program.getPublishedRevision() != revision) {
            boolean republish = program.getPublishedAt() != null;
            program.publish(clock.instant());
            var recipients = nominations.findByMeetIdAndAssignmentCountGreaterThanOrderByAthleteLastNameAscAthleteFirstNameAscIdAsc(meetId, 0)
                    .stream().map(r -> r.getAthlete().getId()).toList();
            // Notifications and snapshot commit together; failures roll back both.
            notifications.meetAction("PROGRAM_PUBLISHED", "program:" + meetId + ":" + revision,
                    meetId, meet.getName(), republish ? "The competition program has been updated." : "The competition program is now published.", recipients, true);
        }
        return view(program, false, false);
    }

    @Transactional(readOnly=true)
    public View published(Long meetId, Long athleteId, boolean personal) {
        var meet = meet(meetId);
        if (athleteId != null && nominations.findByAthleteIdAndAssignmentCountGreaterThan(athleteId, 0).stream()
                .noneMatch(r -> r.getMeet().getId().equals(meetId)))
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This meet is not available to your account");
        var program = programs.findById(meetId).filter(p -> p.getPublishedJson() != null)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No program has been published for this meet yet"));
        var result = view(program, true, meet.isCancelled());
        if (!personal || athleteId == null) return result;
        var eventIds = new HashSet<>(assignments.findByEventMeetIdAndAthleteIdOrderByEventEventDateAscEventIdAsc(meetId, athleteId)
                .stream().map(p -> p.getEvent().getId()).toList());
        var days = result.content().days().stream().map(d -> new Day(d.id(), d.date(), d.instructions(),
                d.sessions().stream().filter(s -> eventIds.contains(s.eventId())).toList())).filter(d -> !d.sessions().isEmpty()).toList();
        return new View(result.revision(), result.publishedRevision(), result.publishedAt(), new Content(result.content().instructions(), days), result.cancelled());
    }

    public Content decode(String value) { return json.readValue(value, Content.class); }

    private View view(MeetProgram p, boolean published, boolean cancelled) {
        return new View(published ? p.getPublishedRevision() : p.getDraftRevision(), p.getPublishedRevision(),
                p.getPublishedAt(), decode(published ? p.getPublishedJson() : p.getDraftJson()), cancelled);
    }

    Content validate(Meet meet, Content content) {
        var ids = new HashSet<String>();
        var dates = new HashSet<java.time.LocalDate>();
        var days = new ArrayList<Day>();
        for (var day : content.days()) {
            if (!ids.add(day.id())) throw new IllegalArgumentException("Day and session IDs must be unique");
            if (day.date().isBefore(meet.getStartDate()) || day.date().isAfter(meet.getEndDate()))
                throw new IllegalArgumentException("Program dates must fall within the meet dates");
            if (!dates.add(day.date())) throw new IllegalArgumentException("A program day already exists for this date");
            var sessions = new ArrayList<Session>();
            for (var session : day.sessions()) {
                if (!ids.add(session.id())) throw new IllegalArgumentException("Day and session IDs must be unique");
                var event = events.findByIdAndMeetId(session.eventId(), meet.getId())
                        .orElseThrow(() -> new IllegalArgumentException("Select an event belonging to this meet"));
                if (session.categoryId() != null && !session.categoryId().equals(event.getCategory().getId()))
                    throw new IllegalArgumentException("The category must match the selected event");
                if (session.round() == null || session.location() == null || session.location().isBlank())
                    throw new IllegalArgumentException("Event, round and location are required");
                if (session.reportingTbc() == (session.reportingTime() != null) || session.startTbc() == (session.startTime() != null))
                    throw new IllegalArgumentException("Enter each time or mark it TBC");
                sessions.add(new Session(session.id(), event.getId(), event.getCategory().getId(), event.getName(),
                        event.getCategory().getName(), session.round(), session.reportingTime(), session.reportingTbc(),
                        session.startTime(), session.startTbc(), session.location().trim(), session.conditional()));
            }
            days.add(new Day(day.id(), day.date(), day.instructions(), List.copyOf(sessions)));
        }
        days.sort(Comparator.comparing(Day::date));
        return new Content(content.instructions(), List.copyOf(days));
    }
    private Meet meet(Long id) { return meets.findById(id).orElseThrow(() -> new MeetService.MeetNotFoundException(id)); }
    private Meet lock(Long id) { return meets.lockById(id).orElseThrow(() -> new MeetService.MeetNotFoundException(id)); }
    private static ResponseStatusException conflict(String message) { return new ResponseStatusException(HttpStatus.CONFLICT, message); }
}
