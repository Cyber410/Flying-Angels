package com.flyingangels.backend;

import com.flyingangels.backend.athlete.Athlete;
import com.flyingangels.backend.auth.*;
import com.flyingangels.backend.availability.*;
import com.flyingangels.backend.dashboard.DashboardService;
import com.flyingangels.backend.event.*;
import com.flyingangels.backend.event.dto.*;
import com.flyingangels.backend.meet.*;
import com.flyingangels.backend.meet.dto.MeetRequest;
import com.flyingangels.backend.notification.*;
import com.flyingangels.backend.program.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import static com.flyingangels.backend.program.ProgramDtos.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@TestPropertySource(properties={"app.notifications.reminders-enabled=false", "logging.level.root=WARN", "debug=false"})
class Sprint4IntegrationTest extends DatabaseIntegrationTest {
    @Autowired ProgramService programs;
    @Autowired MeetService meets;
    @Autowired EventService events;
    @Autowired NotificationService notifications;
    @Autowired NotificationRepository notificationRows;
    @Autowired StaffUserRepository users;
    @Autowired ReminderService reminders;
    @Autowired DashboardService dashboards;
    @Autowired AvailabilityService availability;
    @Autowired ObjectMapper json;
    @MockitoBean Clock clock;
    private Meet meet;
    private Event event;
    private Athlete athlete;
    private StaffUser athleteUser, unrelatedUser, admin, coach;

    @BeforeEach void fixture() {
        when(clock.instant()).thenReturn(Instant.parse("2026-11-23T14:00:00Z"));
        when(clock.getZone()).thenReturn(ZoneId.of("America/Toronto"));
        notificationRows.deleteAllInBatch(); users.deleteAll();
        admin=users.save(new StaffUser("admin@sprint4.test","Admin","hash",StaffRole.ADMIN));
        coach=users.save(new StaffUser("coach@sprint4.test","Coach","hash",StaffRole.COACH));
        athlete=athleteRepository.save(new Athlete("Ada","Runner",null,"","",LocalDate.of(2010,1,1),"Female"));
        var other=athleteRepository.save(new Athlete("Other","Runner",null,"","",LocalDate.of(2011,1,1),"Male"));
        var account=new StaffUser("athlete@sprint4.test","Ada","hash",StaffRole.ATHLETE); account.linkAthlete(athlete.getId()); athleteUser=users.save(account);
        var unrelated=new StaffUser("other@sprint4.test","Other","hash",StaffRole.ATHLETE); unrelated.linkAthlete(other.getId()); unrelatedUser=users.save(unrelated);
        meet=meets.create(new MeetRequest("Winter Meet",LocalDate.of(2026,11,25),"Track",null,LocalDate.of(2026,11,25),LocalDate.of(2026,11,27)));
        event=events.create(new EventRequest("100m",meet.getStartDate(),"Track",null,null,RankingOrder.ASC,meet.getId(),null,"100M"));
        events.assignParticipant(event.getId(),new EventParticipantRequest(athlete.getId()));
    }
    private Session session(String id, boolean conditional) {
        return new Session(id,event.getId(),event.getCategory().getId(),"client name ignored","ignored",Round.FINAL,null,true,LocalTime.of(10,30),false,"Track A",conditional);
    }
    private Content content(String instructions) { return new Content(instructions,List.of(new Day("day",meet.getStartDate(),"Arrive early",List.of(session("session",false))))); }
    private View save(String text) { return programs.save(meet.getId(),new Save(programs.draft(meet.getId()).revision(),content(text))); }

    @Test void publishedSnapshotIsIsolatedAndMyScheduleIsOwned() {
        var first=save("Published instructions");
        programs.publish(meet.getId(),first.revision());
        save("Private draft instructions");
        assertEquals("Published instructions",programs.published(meet.getId(),athlete.getId(),false).content().instructions());
        assertEquals("Private draft instructions",programs.draft(meet.getId()).content().instructions());
        var schedule=programs.published(meet.getId(),athlete.getId(),true);
        assertEquals(1,schedule.content().days().get(0).sessions().size());
        assertEquals("100m",schedule.content().days().get(0).sessions().get(0).eventName());
        assertTrue(schedule.content().days().get(0).sessions().get(0).reportingTbc());
        assertEquals(404,assertThrows(ResponseStatusException.class,() -> programs.published(meet.getId(),unrelatedUser.getAthleteId(),false)).getStatusCode().value());
        var next=programs.draft(meet.getId()); programs.publish(meet.getId(),next.revision());
        assertEquals("Private draft instructions",programs.published(meet.getId(),athlete.getId(),true).content().instructions());
    }

    @Test void publishingRequiresSessionsAndStaleAutosavesCannotOverwriteNewerDrafts() {
        assertEquals(409,assertThrows(ResponseStatusException.class,() -> programs.publish(meet.getId(),0)).getStatusCode().value());
        var initial=save("Keep this");
        assertThrows(ResponseStatusException.class,() -> programs.save(meet.getId(),new Save(0L,content("Stale"))));
        assertEquals("Keep this",programs.draft(meet.getId()).content().instructions());
        var empty=programs.save(meet.getId(),new Save(initial.revision(),new Content("",List.of(new Day("day",meet.getStartDate(),"",List.of())))));
        assertThrows(ResponseStatusException.class,() -> programs.publish(meet.getId(),empty.revision()));
        var invalid=new Content("",List.of(new Day("day",meet.getStartDate().minusDays(1),"",List.of(session("s",false)))));
        assertThrows(IllegalArgumentException.class,() -> programs.save(meet.getId(),new Save(empty.revision(),invalid)));
    }

    @Test void fullProgramIncludesOtherEventsWhileMyScheduleFiltersAssignments() {
        var other=events.create(new EventRequest("Long jump",meet.getStartDate(),"Field",null,null,RankingOrder.DESC,meet.getId(),null,"LONG JUMP"));
        var additional=new Session("other",other.getId(),other.getCategory().getId(),null,null,Round.FINAL,null,true,null,true,"Field",false);
        var draft=programs.save(meet.getId(),new Save(0L,new Content("",List.of(new Day("day",meet.getStartDate(),"",List.of(session("mine",false),additional))))));
        programs.publish(meet.getId(),draft.revision());
        assertEquals(2,programs.published(meet.getId(),athlete.getId(),false).content().days().get(0).sessions().size());
        assertEquals(1,programs.published(meet.getId(),athlete.getId(),true).content().days().get(0).sessions().size());
    }

    @Test void broadcastsReachEveryStaffMemberAndOnlyAffectedAthletesAndRepublishIsIdempotent() {
        var draft=save("Program");
        programs.publish(meet.getId(),draft.revision()); programs.publish(meet.getId(),draft.revision());
        for (var user:List.of(admin,coach,athleteUser)) {
            assertEquals(1,notifications.list(user.getId(),false,0,20).content().stream().filter(n -> n.type().equals("PROGRAM_PUBLISHED")).count());
        }
        assertEquals(0,notifications.count(unrelatedUser.getId()));
    }

    @Test void deleteUndoPreservesReadStateAndEnforcesOwnershipAndServerDeadline() {
        var item=notifications.list(athleteUser.getId(),false,0,20).content().get(0);
        notifications.mark(athleteUser.getId(),item.id(),true);
        notifications.delete(athleteUser.getId(),item.id());
        assertEquals(0,notifications.list(athleteUser.getId(),false,0,20).totalElements());
        assertNotNull(notifications.restore(athleteUser.getId(),item.id()).readAt());
        assertEquals(404,assertThrows(ResponseStatusException.class,() -> notifications.mark(unrelatedUser.getId(),item.id(),true)).getStatusCode().value());
        notifications.mark(athleteUser.getId(),item.id(),false);
        notifications.delete(athleteUser.getId(),item.id());
        when(clock.instant()).thenReturn(Instant.parse("2026-11-23T14:00:05Z"));
        assertThrows(ResponseStatusException.class,() -> notifications.restore(athleteUser.getId(),item.id()));
        assertEquals(0,notifications.count(athleteUser.getId()));
    }

    @Test void reminderIsOncePerMeetAndConsolidatesConfirmedSessionsExcludingConditional() {
        reminders.sendDue(meet.getId()); reminders.sendDue(meet.getId());
        assertEquals(1,notifications.list(athleteUser.getId(),false,0,100).content().stream().filter(n -> n.type().equals("AVAILABILITY_REMINDER")).count());
        var request=availability.upcomingForAthlete(athlete.getId()).get(0);
        availability.replyFromPortal(request.id(),StaffPrincipal.from(athleteUser),new AvailabilityDtos.PortalReply(AvailabilityDtos.Answer.AVAILABLE,request.version(),request.assignmentRevision()));
        var draft=programs.save(meet.getId(),new Save(0L,new Content("",List.of(new Day("day",meet.getStartDate(),"",List.of(session("one",false),session("two",false),session("conditional",true)))))));
        programs.publish(meet.getId(),draft.revision());
        when(clock.instant()).thenReturn(Instant.parse("2026-11-24T14:00:00Z"));
        reminders.sendDue(meet.getId()); reminders.sendDue(meet.getId());
        var participation=notifications.list(athleteUser.getId(),false,0,100).content().stream().filter(n -> n.type().equals("PARTICIPATION_REMINDER")).toList();
        assertEquals(1,participation.size());
        assertEquals(2,participation.get(0).message().split("100m",-1).length-1);
    }

    @Test void cancellationStopsRemindersAndAvailabilityAndDashboardUsesRealCounts() {
        assertEquals(1L,dashboards.staff(false).statistics().get("Pending responses"));
        assertEquals(1,dashboards.athlete(athlete.getId()).meets().size());
        assertTrue(dashboards.athlete(unrelatedUser.getAthleteId()).meets().isEmpty());
        meets.cancel(meet.getId()); reminders.sendDue(meet.getId());
        assertEquals(0,notifications.list(athleteUser.getId(),false,0,100).content().stream().filter(n -> n.type().endsWith("REMINDER")).count());
        assertFalse(availability.forAthlete(athlete.getId(),MeetView.ALL).get(0).canRespond());
        assertTrue(dashboards.athlete(athlete.getId()).meets().isEmpty());
        assertThrows(ResponseStatusException.class,() -> save("Cannot change cancelled meet"));
    }

    @Test void apiValidatesMissingSessionFieldsBeforeSaving() throws Exception {
        String invalid="{\"revision\":0,\"content\":{\"instructions\":\"\",\"days\":[{\"id\":\"day\",\"date\":\"2026-11-25\",\"instructions\":\"\",\"sessions\":[{\"id\":\"session\",\"eventId\":"+event.getId()+",\"reportingTbc\":true,\"startTbc\":true}]}]}}";
        mockMvc.perform(put("/api/meets/"+meet.getId()+"/program/draft").contentType("application/json").content(invalid)).andExpect(status().isBadRequest());
        assertEquals(0,programs.draft(meet.getId()).revision());
    }
}
