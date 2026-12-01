package com.flyingangels.backend;

import com.flyingangels.backend.auth.*;
import com.flyingangels.backend.config.SecurityConfig;
import com.flyingangels.backend.dashboard.*;
import com.flyingangels.backend.notification.*;
import com.flyingangels.backend.program.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import java.util.List;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest({ProgramController.class, DashboardController.class, NotificationController.class})
@Import(SecurityConfig.class) @TestPropertySource(properties="app.security.require-authentication=true")
class Sprint4SecurityTest {
    @Autowired MockMvc mvc;
    @MockitoBean ProgramService programs;
    @MockitoBean DashboardService dashboards;
    @MockitoBean NotificationService notifications;
    @MockitoBean AthleteSessionService sessions;

    @Test void roleRulesKeepStaffDraftsAndAdminStatisticsOutOfAthleteAccounts() throws Exception {
        mvc.perform(get("/api/meets/1/program/draft")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/meets/1/program/draft").with(user("athlete").roles("ATHLETE"))).andExpect(status().isForbidden());
        mvc.perform(get("/api/dashboard/admin").with(user("coach").roles("COACH"))).andExpect(status().isForbidden());
        mvc.perform(get("/api/dashboard/coach").with(user("athlete").roles("ATHLETE"))).andExpect(status().isForbidden());
        mvc.perform(get("/api/portal/meets/1/program").with(user("coach").roles("COACH"))).andExpect(status().isForbidden());
        verifyNoInteractions(programs,dashboards);
        for (String role:List.of("ADMIN","COACH"))
            mvc.perform(get("/api/meets/1/program/draft").with(user(role).roles(role))).andExpect(status().isOk());
        mvc.perform(get("/api/dashboard/admin").with(user("admin").roles("ADMIN"))).andExpect(status().isOk());
        mvc.perform(get("/api/dashboard/coach").with(user("coach").roles("COACH"))).andExpect(status().isOk());
    }

    @Test void everyRoleCanReadOwnNotificationsAndMutationsRequireCsrf() throws Exception {
        for (StaffRole role:StaffRole.values()) {
            var principal=new StaffPrincipal(9L,"person@example.test",role,0,role==StaffRole.ATHLETE?3L:null);
            var token=UsernamePasswordAuthenticationToken.authenticated(principal,null,List.of(new SimpleGrantedAuthority("ROLE_"+role)));
            mvc.perform(get("/api/notifications").with(authentication(token))).andExpect(status().isOk());
            mvc.perform(patch("/api/notifications/7").with(authentication(token)).contentType("application/json").content("{\"read\":true}"))
                    .andExpect(status().isForbidden());
            mvc.perform(patch("/api/notifications/7").with(authentication(token)).with(csrf()).contentType("application/json").content("{\"read\":true}"))
                    .andExpect(status().isOk());
        }
        verify(notifications,times(3)).list(9L,false,0,20);
        verify(notifications,times(3)).mark(9L,7L,true);
    }
}
