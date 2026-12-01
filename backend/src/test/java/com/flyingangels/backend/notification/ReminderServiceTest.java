package com.flyingangels.backend.notification;

import com.flyingangels.backend.program.ProgramDtos.*;
import org.junit.jupiter.api.Test;
import java.time.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class ReminderServiceTest {
    @Test void pendingReminderUsesLocalCalendarDayAndNineAmAcrossDaylightSaving() {
        var zone=ZoneId.of("America/Toronto");
        var start=LocalDate.of(2026,11,3);
        assertFalse(ReminderService.availabilityDue(start,ZonedDateTime.of(2026,11,1,8,59,59,0,zone)));
        assertTrue(ReminderService.availabilityDue(start,ZonedDateTime.of(2026,11,1,9,0,0,0,zone)));
        assertTrue(ReminderService.availabilityDue(start,ZonedDateTime.of(2026,11,1,23,30,0,0,zone)));
        assertFalse(ReminderService.availabilityDue(start,ZonedDateTime.of(2026,11,2,9,0,0,0,zone)));
    }
    @Test void consolidatedParticipationExcludesUnconfirmedConditionalAndUnassignedSessions() {
        var date=LocalDate.of(2026,11,25);
        var first=new Session("one",1L,1L,"100m","100m",Round.HEAT,null,true,null,true,"Track",false);
        var conditional=new Session("two",1L,1L,"100m","100m",Round.FINAL,null,true,null,true,"Track",true);
        var unrelated=new Session("three",2L,2L,"Jump","Jump",Round.FINAL,null,true,null,true,"Field",false);
        var content=new Content("",List.of(new Day("day",date,"",List.of(first,conditional,unrelated))));
        assertEquals(List.of(first),ReminderService.confirmedSessions(content,date,Set.of(1L)));
        assertTrue(ReminderService.confirmedSessions(content,date.plusDays(1),Set.of(1L)).isEmpty());
    }
}
