package com.flyingangels.backend.program;

import org.springframework.data.jpa.repository.*;

public interface MeetProgramRepository extends JpaRepository<MeetProgram, Long> {
    @Query("select count(p) from MeetProgram p where p.draftRevision > p.publishedRevision")
    long countUnpublished();
}
