package com.flyingangels.backend.meet;

import com.flyingangels.backend.event.Event;
import com.flyingangels.backend.meet.dto.MeetRequest;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "meets")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Meet {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	private String name;
	private LocalDate meetDate;
    private LocalDate startDate;
    private LocalDate endDate;
    private java.time.LocalTime startTime;
    public java.time.LocalTime getStartTime() { return startTime == null ? java.time.LocalTime.MIDNIGHT : startTime; }
	private String location;
    private java.time.Instant cancelledAt;
    public boolean isCancelled() { return cancelledAt != null; }
    public void cancel(java.time.Instant now) { if (cancelledAt == null) cancelledAt = now; }
	@jakarta.persistence.Column(length=500) private String externalUrl;

	@OneToMany(mappedBy = "meet", cascade = CascadeType.ALL, orphanRemoval = true)
	private List<Event> events = new ArrayList<>();

    public LocalDate getStartDate() { return startDate==null?meetDate:startDate; }
    public LocalDate getEndDate() { return endDate==null?getStartDate():endDate; }
	public Meet(MeetRequest request) {
		updateFrom(request);
	}

	public void updateFrom(MeetRequest request) {
        if (!request.isDateRangeValid()) throw new IllegalArgumentException("Invalid meet date range");
        if (events.stream().anyMatch(e->e.getEventDate().isBefore(request.effectiveStartDate()) || e.getEventDate().isAfter(request.effectiveEndDate())))
            throw new IllegalArgumentException("The meet date range must include all existing event dates");
		this.name = request.name().trim();
        this.startDate = request.effectiveStartDate();
        this.endDate = request.effectiveEndDate();
        this.startTime = request.startTime();
        this.meetDate = this.startDate;
		this.location = request.location();
		this.externalUrl = request.externalUrl();
	}
}
