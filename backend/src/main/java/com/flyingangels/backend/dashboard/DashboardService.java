package com.flyingangels.backend.dashboard;

import com.flyingangels.backend.athlete.AthleteRepository;
import com.flyingangels.backend.availability.*;
import com.flyingangels.backend.meet.*;
import com.flyingangels.backend.program.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;

@Service @RequiredArgsConstructor
public class DashboardService {
    private final MeetRepository meets;
    private final AthleteRepository athletes;
    private final AvailabilityRequestRepository nominations;
    private final AvailabilityService availability;
    private final MeetProgramRepository programs;
    private final ProgramService programService;
    private final Clock clock;

    public record MeetCard(Long id, String name, LocalDate startDate, LocalDate endDate, String location, long nominatedAthletes, long pendingResponses, String availabilityStatus, Long availabilityId) {}
    public record Action(String title, String destination) {}
    public record NextEvent(Long meetId, String meetName, LocalDate date, ProgramDtos.Session session) {}
    public record Summary(Map<String,Long> statistics, List<MeetCard> meets, List<Action> actions, NextEvent nextEvent, boolean allCaughtUp) {}

    @Transactional(readOnly=true)
    public Summary staff(boolean admin) {
        var upcoming=meets.findRankingChoices().stream().filter(m -> MeetView.isUpcoming(m,LocalDate.now(clock)))
                .sorted(Comparator.comparing(Meet::getStartDate).thenComparing(Meet::getId)).toList();
        long pending=0, nominated=0;
        var cards=new ArrayList<MeetCard>();
        var actions=new ArrayList<Action>();
        for (var meet:upcoming) {
            var requests=nominations.findByMeetIdAndAssignmentCountGreaterThanOrderByAthleteLastNameAscAthleteFirstNameAscIdAsc(meet.getId(),0);
            long count=requests.stream().filter(r -> r.status()==AvailabilityDtos.Status.PENDING).count();
            pending+=count; nominated+=requests.size();
            cards.add(new MeetCard(meet.getId(),meet.getName(),meet.getStartDate(),meet.getEndDate(),meet.getLocation(),requests.size(),count,null,null));
            if (count>0) actions.add(new Action("Review "+count+" Pending responses for "+meet.getName(),"/availability?meetId="+meet.getId()));
            programs.findById(meet.getId()).filter(p -> p.getDraftRevision()>p.getPublishedRevision()).ifPresent(p ->
                actions.add(new Action("Publish program changes for "+meet.getName(),"/meets/"+meet.getId()+"?tab=program")));
        }
        var stats=new LinkedHashMap<String,Long>();
        if (admin) stats.put("Total athletes",athletes.count());
        stats.put("Upcoming meets",(long)upcoming.size());
        if (!admin) stats.put("Meet nominations",nominated);
        stats.put("Pending responses",pending);
        if (admin) stats.put("Unpublished programs",programs.countUnpublished());
        return new Summary(stats,cards,actions,null,actions.isEmpty());
    }

    @Transactional(readOnly=true)
    public Summary athlete(Long athleteId) {
        var requests=availability.upcomingForAthlete(athleteId);
        var actions=requests.stream().filter(r -> r.status()==AvailabilityDtos.Status.PENDING)
                .map(r -> new Action("Respond to availability for "+r.meetName(),"/portal?respond="+r.id())).toList();
        var cards=requests.stream().map(r -> new MeetCard(r.meetId(),r.meetName(),r.startDate(),r.endDate(),r.location(),0,0,r.status().name(),r.id())).toList();
        var next=new ArrayList<NextEvent>();
        for (var request:requests) {
            if (programs.findById(request.meetId()).filter(p -> p.getPublishedJson()!=null).isEmpty()) continue;
            var schedule=programService.published(request.meetId(),athleteId,true);
            for (var day:schedule.content().days()) for (var session:day.sessions()) {
                boolean future=day.date().isAfter(LocalDate.now(clock)) || day.date().equals(LocalDate.now(clock))
                        && (session.startTbc() || !session.startTime().isBefore(LocalTime.now(clock)));
                if (future) next.add(new NextEvent(request.meetId(),request.meetName(),day.date(),session));
            }
        }
        next.sort(Comparator.comparing(NextEvent::date).thenComparing(e -> e.session().startTime(),Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(NextEvent::meetId).thenComparing(e -> e.session().id()));
        return new Summary(Map.of("Nominated meets",(long)cards.size(),"Pending responses",(long)actions.size()),cards,actions,next.isEmpty()?null:next.get(0),actions.isEmpty());
    }
}
