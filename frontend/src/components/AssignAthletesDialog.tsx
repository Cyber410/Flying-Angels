// Selects active athletes and persists shared assignments before results are recorded.
import { useEffect, useState } from "react";
import { getAthletes } from "../services/athleteService";
import { sprintRequest } from "../services/sprint4Service";
import type { AgeConfiguration } from "../services/rankingsService";
import { assignEventAthletes } from "../services/eventService";
import type { Athlete } from "../types/athlete";
import type { EventParticipant, MeetEvent } from "../types/event";
import MeetDialog from "./MeetDialog";

type Props = {
  event: MeetEvent;
  assignedIds: number[];
  onAssigned: (results: EventParticipant[]) => void;
  onClose: () => void;
};

// Use completed age on the event date, matching the backend's birthday rule.
function ageOnEvent(birth: string | null, date: string): number | null {
  if (!birth || !date || birth > date) return null;
  const [year, month, day] = birth.split("-").map(Number);
  const [eventYear, eventMonth, eventDay] = date.split("-").map(Number);
  if (![year, month, day, eventYear, eventMonth, eventDay].every(Number.isFinite)) return null;
  return eventYear - year - (eventMonth < month || eventMonth === month && eventDay < day ? 1 : 0);
}

// Show eligible athletes and save the selected event assignments.
export default function AssignAthletesDialog({ event, assignedIds, onAssigned, onClose }: Props) {
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [search, setSearch] = useState("");
  const [gender, setGender] = useState("");
  const [ageGroup, setAgeGroup] = useState("");
  const [minAge, setMinAge] = useState("");
  const [maxAge, setMaxAge] = useState("");
  const [ageConfig, setAgeConfig] = useState<AgeConfiguration | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [revision, setRevision] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  // Load club bands independently so unavailable configuration never blocks assignments.
  useEffect(() => {
    const controller = new AbortController();
    sprintRequest<AgeConfiguration>("/api/age-groups", "GET", undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) setAgeConfig(data); })
      .catch(() => { /* Numeric age filters remain available. */ });
    return () => controller.abort();
  }, []);

  // Only active athletes are offered for new assignments.
  useEffect(/* Synchronize this view with its dependencies and clean up pending work. */ () => {
    let ignore = false;
    getAthletes().then(/* Apply the successful request result to the current operation. */ (data) => {
      if (!ignore) setAthletes(data);
    }).catch(/* Report the request failure without discarding the current view. */ (error: unknown) => {
      if (!ignore) setLoadError(error instanceof Error ? error.message : "Unable to load athletes.");
    }).finally(/* Clear the busy state after the request completes. */ () => {
      if (!ignore) setIsLoading(false);
    });
    return /* Stop pending work and release this effect when it is cleaned up. */ () => { ignore = true; };
  }, [revision]);

  const available = athletes.filter(/* Offer active athletes who are not already assigned to this event. */ (athlete) => !athlete.archived && !assignedIds.includes(athlete.id));
  const genders = [...new Map(available.filter(athlete => athlete.gender?.trim()).map(athlete => [athlete.gender!.trim().toLowerCase(), athlete.gender!.trim().replace(/^./, letter => letter.toUpperCase())])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const invalidRange = Boolean(minAge && maxAge && Number(minAge) > Number(maxAge));
  const band = ageConfig?.bands.find(item => item.label === ageGroup);
  const visible = available.filter(athlete => {
    const age = ageOnEvent(athlete.dateOfBirth, event.eventDate);
    const matchesGroup = !ageGroup || (ageGroup === "unknown" ? age === null : !band || age !== null && age >= band.minAge && age <= band.maxAge);
    return `${athlete.firstName} ${athlete.lastName}`.toLowerCase().includes(search.trim().toLowerCase())
      && (!gender || (athlete.gender?.trim().toLowerCase() || "unknown") === gender)
      && matchesGroup
      && !invalidRange && (!minAge || age !== null && age >= Number(minAge)) && (!maxAge || age !== null && age <= Number(maxAge));
  });
  // Clearing filters never clears selections, including athletes hidden by another filter.
  function clearFilters() { setSearch(""); setGender(""); setAgeGroup(""); setMinAge(""); setMaxAge(""); }
  const selectedAthletes = available.filter(/* Keep the records included in the current selection. */ (athlete) => selected.includes(athlete.id));

  // Persist the entire selection atomically before closing the dialog.
  async function saveSelected() {
    if (isSaving || selectedAthletes.length === 0) return;
    setIsSaving(true); setSaveError("");
    try {
      const assigned = await assignEventAthletes(event.id, selectedAthletes.map(/* Extract each athlete ID for lookup or selection. */ athlete => athlete.id));
      onAssigned(assigned.map(/* Convert each participant into the required display or request data. */ participant => ({ ...participant, resultId: null, result: null, score: null, attempts: [] })));
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Unable to assign athletes.");
    } finally { setIsSaving(false); }
  }

  return (
    <MeetDialog title={`Assign Athletes to ${event.name}`} busy={isSaving} onClose={onClose}>
      <div className="meet-form">
        <p className="meet-dialog-message">Select athletes to add. Athletes already assigned to this event are excluded.</p>
        <p className="meet-form-help">Assignments are saved to the academy database immediately. Results can be added later.</p>
        <label className="meet-form-field">
          Search athletes
          <input type="search" placeholder="Search athletes..." value={search} disabled={isSaving} onChange={/* Update the search value from this control. */ (change) => setSearch(change.target.value)} />
        </label>
        <div className="assign-athlete-filters">
          <label className="meet-form-field">Gender<select value={gender} disabled={isSaving} onChange={change => setGender(change.target.value)}><option value="">All genders</option>{genders.map(([value, label]) => <option value={value} key={value}>{label}</option>)}<option value="unknown">Not provided</option></select></label>
          {ageConfig?.configured ? <label className="meet-form-field">Age group<select value={ageGroup} disabled={isSaving} onChange={change => setAgeGroup(change.target.value)}><option value="">All age groups</option>{ageConfig.bands.map(band => <option key={band.label} value={band.label}>{band.label}</option>)}<option value="unknown">DOB not provided</option></select></label> : <><label className="meet-form-field">Minimum age<input type="number" min={0} max={150} value={minAge} disabled={isSaving} onChange={change => setMinAge(change.target.value)} placeholder="Any" /></label><label className="meet-form-field">Maximum age<input type="number" min={0} max={150} value={maxAge} disabled={isSaving} onChange={change => setMaxAge(change.target.value)} placeholder="Any" /></label></>}
          <button type="button" className="meets-button" disabled={isSaving} onClick={clearFilters}>Clear filters</button>
        </div>
        <p className="meet-form-help">Age is calculated on the event date ({event.eventDate}).</p>
        {invalidRange && <p className="meet-dialog-error" role="alert">Minimum age must not exceed maximum age.</p>}
        {!isLoading && !loadError && <p className="meet-form-help" role="status">{visible.length} matching athletes | {selectedAthletes.length} selected{selectedAthletes.some(athlete => !visible.some(item => item.id === athlete.id)) ? " (includes selections hidden by filters)" : ""}</p>}
        {isLoading ? <p role="status">Loading athletes...</p> : loadError ? (
          <div>
            <p className="meet-dialog-error" role="alert">{loadError}</p>
            <button className="meets-button" type="button" onClick={/* Retry loading the data for this view. */ () => { setLoadError(""); setIsLoading(true); setRevision(/* Derive the next revision value from its current state. */ (value) => value + 1); }}>Try again</button>
          </div>
        ) : (
          <fieldset className="meet-choice-list" disabled={isSaving}>
            <legend className="meets-sr-only">Available athletes</legend>
            {visible.map(/* Render each athlete in the list. */ (athlete) => (
              <label className="meet-choice" key={athlete.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(athlete.id)}
                  onChange={/* Update the selected value from this control. */ (change) => setSelected(/* Derive the next selected value from its current state. */ (current) => change.target.checked ? [...current, athlete.id] : current.filter(/* Exclude entries that do not belong in this result or selection. */ (id) => id !== athlete.id))}
                />
                <span>
                  {athlete.firstName} {athlete.lastName}
                  <small>Athlete #{athlete.id}{athlete.gender ? ` · ${athlete.gender}` : ""}</small>
                </span>
              </label>
            ))}
            {visible.length === 0 && <p className="meet-choice-empty">{available.length ? "No athletes match these filters. Clear filters to see all eligible athletes." : "No unassigned athletes are available. Add athletes in the Athlete Directory."}</p>}
          </fieldset>
        )}
        {saveError && <p className="meet-dialog-error" role="alert">{saveError}</p>}
        <div className="meet-dialog-actions">
          <button className="meets-button" type="button" disabled={isSaving} onClick={onClose}>Cancel</button>
          <button className="meets-button meets-button-primary" type="button" disabled={isSaving || isLoading || Boolean(loadError) || selectedAthletes.length === 0} onClick={saveSelected}>
            {isSaving ? "Assigning..." : `Assign Selected (${selectedAthletes.length})`}
          </button>
        </div>
      </div>
    </MeetDialog>
  );
}
