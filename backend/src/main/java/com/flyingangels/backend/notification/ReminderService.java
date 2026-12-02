package com.flyingangels.backend.notification;

import com.flyingangels.backend.availability.*;
import com.flyingangels.backend.event.EventParticipationRepository;
import com.flyingangels.backend.meet.*;
import com.flyingangels.backend.program.*;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;

@Service @RequiredArgsConstructor
public class ReminderService {
    private final MeetRepository meets;
    private final AvailabilityRequestRepository nominations;
    private final EventParticipationRepository assignments;
    private final MeetProgramRepository programs;
    private final ProgramService programService;
    private final NotificationService notifications;
    private final Clock clock;
    @Value("${app.notifications.participation-time:09:00}") private LocalTime participationTime = LocalTime.of(9,0);

    /** The meet lock also protects cancellation and assignment changes across scheduler instances. */
    @Transactional
    public void sendDue(Long meetId) {
        var meet = meets.lockById(meetId).orElse(null);
        if (meet==null || meet.isCancelled()) return;
        var now=ZonedDateTime.now(clock);
        var today=now.toLocalDate();
        var requests=nominations.findByMeetIdAndAssignmentCountGreaterThanOrderByAthleteLastNameAscAthleteFirstNameAscIdAsc(meetId,0);
        if (availabilityDue(meet.getStartDate(), now)) {
            for (var request:requests) if (request.status()==AvailabilityDtos.Status.PENDING)
                notifications.meetAction("AVAILABILITY_REMINDER", "pending:"+meetId+":"+request.getAthlete().getId(), meetId,
                        meet.getName(), "Please submit your availability for this meet in two days.", List.of(request.getAthlete().getId()), false);
        }
        if (now.toLocalTime().isBefore(participationTime)) return;
        var program=programs.findById(meetId).filter(p -> p.getPublishedJson()!=null);
        if (program.isEmpty()) return;
        var tomorrow=today.plusDays(1);
        var content=programService.decode(program.get().getPublishedJson());
        for (var request:requests) {
            if (request.status()!=AvailabilityDtos.Status.AVAILABLE) continue;
            Long athleteId=request.getAthlete().getId();
            var eventIds=new HashSet<>(assignments.findByEventMeetIdAndAthleteIdOrderByEventEventDateAscEventIdAsc(meetId,athleteId)
                    .stream().map(p -> p.getEvent().getId()).toList());
            var sessions=confirmedSessions(content, tomorrow, eventIds);
            if (sessions.isEmpty()) continue;
            var details=sessions.stream().map(s -> s.eventName()+" ("+s.round().name().replace('_',' ')+", "+(s.startTbc()?"TBC":s.startTime())+", "+s.location()+")").toList();
            String message="Your confirmed participation tomorrow: "+String.join("; ",details);
            if (message.length()>2000) message=message.substring(0,1997)+"...";
            notifications.meetAction("PARTICIPATION_REMINDER", "participation:"+meetId+":"+athleteId+":"+tomorrow,
                    meetId, meet.getName(), message, List.of(athleteId), false);
        }
    }
    static boolean availabilityDue(LocalDate meetStart, ZonedDateTime now) {
        return meetStart.minusDays(2).equals(now.toLocalDate()) && !now.toLocalTime().isBefore(LocalTime.of(9,0));
    }
    static List<ProgramDtos.Session> confirmedSessions(ProgramDtos.Content content, LocalDate day, Set<Long> eventIds) {
        return content.days().stream().filter(d -> d.date().equals(day)).flatMap(d -> d.sessions().stream())
                .filter(s -> !s.conditional() && eventIds.contains(s.eventId())).toList();
    }
}
