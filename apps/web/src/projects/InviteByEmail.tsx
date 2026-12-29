import { useState, type FormEvent } from "react";
import type { ProjectRole } from "life-dashboard-shared-types";
import { ConfirmButton } from "./ConfirmButton";
import { DESK_LIMIT, type LimitChoice, LimitPicker, PROJECT_LIMIT, limitSummary } from "./LimitPicker";
import { ROLE_HINTS, ROLE_LABELS, rolesGivenBy } from "./members";
import type { People } from "./usePeople";
import { Heading } from "../layout/Heading";

/**
 * An Owner or Manager adds people by email: the app emails them, and
 * whenever they sign in with that email, now or after making an account,
 * they're on. Managers can't make owners (PERMISSIONS.md).
 */
interface InviteByEmailProps {
  people: People;
  callerRole: ProjectRole | null;
  /** On a Workspace, its Projects and its desks (its own and its Projects'), to limit an invitee to. */
  projects?: LimitChoice[];
  desks?: LimitChoice[];
}

export function InviteByEmail({ people, callerRole, projects, desks }: InviteByEmailProps) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ProjectRole>("staff");
  // A Workspace invite can name the only Projects and desks they'll get; an owner has them all.
  const [projectIds, setProjectIds] = useState<string[] | null>(null);
  const [deskIds, setDeskIds] = useState<string[] | null>(null);
  const picksProjects = projects !== undefined && projects.length > 0 && role !== "owner";
  const picksDesks = desks !== undefined && desks.length > 0 && role !== "owner";
  const [notice, setNotice] = useState<string | null>(null);

  async function send(event: FormEvent) {
    event.preventDefault();
    setNotice(null);
    const made = await people.invite(email.trim(), role, { projectIds: picksProjects ? projectIds : null, deskIds: picksDesks ? deskIds : null });
    if (!made) return;
    setEmail("");
    setProjectIds(null);
    setDeskIds(null);
    setNotice(
      made.emailed
        ? `Emailed ${made.email}. They're on as soon as they sign in with that email.`
        : `Saved, but the email couldn't be sent. ${made.email} is on as soon as they sign in with that email, so tell them yourself.`,
    );
  }

  return (
    <section className="panel-section" aria-label="Add people by email">
      <Heading level={3}>Add people</Heading>
      <p className="hint">They get an email, and join when they sign in or make an account with that address.</p>
      <form className="invite-link-form" onSubmit={(event) => void send(event)}>
        <input type="email" required aria-label="Email" placeholder="name@example.com" value={email} onChange={(event) => setEmail(event.target.value)} />
        <select aria-label="Role" value={role} onChange={(event) => setRole(event.target.value as ProjectRole)}>
          {rolesGivenBy(callerRole).map((option) => (
            <option key={option} value={option}>
              {ROLE_LABELS[option]}
            </option>
          ))}
        </select>
        {picksProjects && <LimitPicker kind={PROJECT_LIMIT} choices={projects} value={projectIds} onChange={setProjectIds} label="Which Projects they get" />}
        {picksDesks && <LimitPicker kind={DESK_LIMIT} choices={desks} value={deskIds} onChange={setDeskIds} label="Which desks they see" />}
        <button type="submit" disabled={!email.trim()}>
          Invite
        </button>
      </form>
      <p className="hint">{ROLE_LABELS[role]}: {ROLE_HINTS[role]}.</p>
      {notice && <p className="hint">{notice}</p>}
      {people.invites.length > 0 && (
        <ul className="invite-links">
          {people.invites.map((invite) => (
            <li key={invite.email}>
              <span>
                {invite.email}
                <span className="hint">
                  {" "}
                  · {ROLE_LABELS[invite.role]}
                  {projects && invite.projectIds ? ` · ${limitSummary(PROJECT_LIMIT, projects, invite.projectIds)}` : ""}
                  {desks && invite.deskIds ? ` · ${limitSummary(DESK_LIMIT, desks, invite.deskIds)}` : ""} · invited {new Date(invite.invitedAt).toLocaleDateString()}
                  {invite.emailed ? "" : " · email not sent"}
                </span>
              </span>
              <ConfirmButton confirmLabel="Withdraw" onConfirm={() => void people.withdraw(invite.email)}>
                Withdraw
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
