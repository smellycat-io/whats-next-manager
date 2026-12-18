import { useState, type FormEvent } from "react";
import type { InviteLink, InviteLinkRole } from "life-dashboard-shared-types";
import { ConfirmButton } from "./ConfirmButton";
import { joinLinkFor } from "./join-link";
import { ROLE_LABELS } from "./members";
import type { People } from "./usePeople";
import { Heading } from "../layout/Heading";

/** A link never makes an owner or Manager (PERMISSIONS.md). */
const LINK_ROLES: InviteLinkRole[] = ["staff", "partner", "finance", "viewer"];

/** The end of a local calendar day, as the API's ISO time, so a link works through the date picked. */
function endOfDay(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day, 23, 59, 59).toISOString();
}

/** Invite links, for Owners and Managers: make one, copy it to send, turn it off. */
export function InviteLinks({ people }: { people: People }) {
  const [role, setRole] = useState<InviteLinkRole>("staff");
  const [expiresOn, setExpiresOn] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function create(event: FormEvent) {
    event.preventDefault();
    await people.createLink(role, expiresOn ? endOfDay(expiresOn) : undefined);
    setExpiresOn("");
  }

  async function copy(link: InviteLink) {
    await navigator.clipboard.writeText(joinLinkFor(link.token));
    setCopiedId(link.id);
  }

  return (
    <section className="panel-section" aria-label="Invite links">
      <Heading level={3}>Invite links</Heading>
      <p className="hint">Anyone signed in who opens a link joins with its role.</p>
      <form className="invite-link-form" onSubmit={create}>
        <select aria-label="Joins as" value={role} onChange={(event) => setRole(event.target.value as InviteLinkRole)}>
          {LINK_ROLES.map((linkRole) => (
            <option key={linkRole} value={linkRole}>
              Joins as {ROLE_LABELS[linkRole].toLowerCase()}
            </option>
          ))}
        </select>
        <label className="field inline">
          Expires
          <input type="date" value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} />
        </label>
        <button type="submit">Make link</button>
      </form>
      <ul className="invite-links">
        {people.links.map((link) => (
          <li key={link.id} className={link.expired ? "expired" : undefined}>
            <span>
              {ROLE_LABELS[link.role]}
              {link.expiresAt && (
                <span className="hint">
                  {" "}
                  · {link.expired ? "expired" : "until"} {new Date(link.expiresAt).toLocaleDateString()}
                </span>
              )}
            </span>
            {!link.expired && (
              <button type="button" className="quiet" onClick={() => void copy(link)}>
                {copiedId === link.id ? "Copied" : "Copy link"}
              </button>
            )}
            <ConfirmButton confirmLabel="Turn off" onConfirm={() => void people.revokeLink(link.id)}>
              Turn off
            </ConfirmButton>
          </li>
        ))}
      </ul>
    </section>
  );
}
