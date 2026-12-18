import { useEffect, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import type { MfaSetup } from "life-dashboard-auth";
import { api, authSession } from "../api";
import { messageOf } from "../errors";
import { ArchivedAreas } from "../projects/ArchivedAreas";
import { ConfirmButton } from "../projects/ConfirmButton";
import { OwnKeySetting } from "./OwnKeySetting";

export const ACCOUNT_HASH = "#account";

/** Two-step sign-in, the person's own Anthropic key, archived Areas to restore, and the person's data to download or delete (SECURITY.md, Your data). */
export function AccountPage({ onDeleted, onAreasChanged }: { onDeleted: () => void; onAreasChanged: () => Promise<void> }) {
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setError(null);
    try {
      const blob = new Blob([JSON.stringify(await api.exportAccount(), null, 2)], { type: "application/json" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "whats-next-export.json";
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (exportError) {
      setError(`Couldn't download your data: ${messageOf(exportError)}`);
    }
  }

  async function deleteEverything() {
    setError(null);
    try {
      await api.deleteAccount();
      await authSession.deleteAccount();
      onDeleted();
    } catch (deleteError) {
      setError(`Couldn't delete your account: ${messageOf(deleteError)}`);
    }
  }

  return (
    <section className="account" aria-label="Account">
      <h1>Account</h1>
      <TwoStepSignIn />
      <OwnKeySetting />
      <ArchivedAreas onRestored={onAreasChanged} />
      <h2>Your data</h2>
      <p>Download everything in your own Areas and projects as a file.</p>
      <button type="button" className="quiet" onClick={() => void download()}>
        Download my data
      </button>
      <p>
        Deleting your account removes your Areas, projects, tasks, notes and files, and takes you off shared Projects and Workspaces. If you're the only owner of one, make someone else an
        owner or delete it first.
      </p>
      <ConfirmButton confirmLabel="Delete forever" onConfirm={() => void deleteEverything()}>
        Delete my account
      </ConfirmButton>
      {error && <p className="status error">{error}</p>}
    </section>
  );
}

/** Turns on sign-in codes from an authenticator app, or off. */
function TwoStepSignIn() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [setup, setSetup] = useState<(MfaSetup & { qr: string }) | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authSession.mfaEnabled().then(setEnabled, (loadError) => setError(messageOf(loadError)));
  }, []);

  async function start() {
    setError(null);
    try {
      const started = await authSession.startMfaSetup("What's Next");
      setSetup({ ...started, qr: await QRCode.toDataURL(started.uri) });
    } catch (startError) {
      setError(messageOf(startError));
    }
  }

  async function finish(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await authSession.finishMfaSetup(code);
      setSetup(null);
      setCode("");
      setEnabled(true);
    } catch (finishError) {
      setError(`That code didn't work: ${messageOf(finishError)}`);
    }
  }

  async function turnOff() {
    setError(null);
    try {
      await authSession.turnOffMfa();
      setEnabled(false);
    } catch (offError) {
      setError(messageOf(offError));
    }
  }

  return (
    <>
      <h2>Two-step sign-in</h2>
      {enabled === null && !error && <p className="empty">Loading…</p>}
      {enabled === true && (
        <>
          <p>On: signing in asks for a code from your authenticator app.</p>
          <ConfirmButton confirmLabel="Turn off" onConfirm={() => void turnOff()}>
            Turn off two-step sign-in
          </ConfirmButton>
        </>
      )}
      {enabled === false && !setup && (
        <>
          <p>Ask for a code from an authenticator app (like Google Authenticator or 1Password) as well as your password.</p>
          <button type="button" onClick={() => void start()}>
            Set up two-step sign-in
          </button>
        </>
      )}
      {setup && (
        <form onSubmit={finish} className="mfa-setup">
          <p>Scan this with your authenticator app, or enter the key by hand.</p>
          <img src={setup.qr} alt="QR code for your authenticator app" width={180} height={180} />
          <code>{setup.secret}</code>
          <label>
            Then enter the 6-digit code it shows
            <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" value={code} onChange={(event) => setCode(event.target.value)} required />
          </label>
          <button type="submit" disabled={code.trim().length !== 6}>
            Turn on
          </button>
        </form>
      )}
      {error && <p className="status error">{error}</p>}
    </>
  );
}
