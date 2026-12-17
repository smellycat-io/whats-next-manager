import { useState, type FormEvent } from "react";
import type { ProjectRole } from "life-dashboard-shared-types";
import { ConfirmButton } from "./ConfirmButton";
import { ROLE_LABELS } from "./members";
import type { People } from "./usePeople";

const ROLES: ProjectRole[] = ["member", "viewer", "owner"];

/**
 * An owner adds people by email: the app emails them, and whenever they
 * sign in with that email, now or after making an account, they're on.
 */
export function InviteByEmail({ people }: { people: People }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ProjectRole>("member");
  const [notice, setNotice] = useState<string | null>(null);

  async function send(event: FormEvent) {
    event.preventDefault();
    setNotice(null);
    const made = await people.invite(email.trim(), role);
    if (!made) return;
    setEmail("");
    setNotice(
      made.emailed
        ? `Emailed ${made.email}. They're on as soon as they sign in with that email.`
        : `Saved, but the email couldn't be sent. ${made.email} is on as soon as they sign in with that email, so tell them yourself.`,
    );
  }

  return (
    <section className="panel-section" aria-label="Add people by email">
      <h3>Add people</h3>
      <p className="hint">They get an email, and join when they sign in or make an account with that address.</p>
      <form className="invite-link-form" onSubmit={(event) => void send(event)}>
        <input type="email" required aria-label="Email" placeholder="name@example.com" value={email} onChange={(event) => setEmail(event.target.value)} />
        <select aria-label="Role" value={role} onChange={(event) => setRole(event.target.value as ProjectRole)}>
          {ROLES.map((option) => (
            <option key={option} value={option}>
              {ROLE_LABELS[option]}
            </option>
          ))}
        </select>
        <button type="submit" disabled={!email.trim()}>
          Invite
        </button>
      </form>
      {notice && <p className="hint">{notice}</p>}
      {people.invites.length > 0 && (
        <ul className="invite-links">
          {people.invites.map((invite) => (
            <li key={invite.email}>
              <span>
                {invite.email}
                <span className="hint">
                  {" "}
                  · {ROLE_LABELS[invite.role]} · invited {new Date(invite.invitedAt).toLocaleDateString()}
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
