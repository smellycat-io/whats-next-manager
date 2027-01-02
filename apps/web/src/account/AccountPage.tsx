import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import QRCode from "qrcode";
import { AUTHENTICATOR_CODE_ERRORS, NotSignedInError, authErrorText, cognitoCode, type MfaSetup } from "life-dashboard-auth";
import { ARCHIVE_PERIODS, type ArchivePeriod } from "life-dashboard-shared-types";
import { ARCHIVE_PERIOD_LABELS, type TaskDirectory, WORDS } from "life-dashboard-task-rules";
import { SESSION_ENDED_MESSAGE, messageOf } from "life-dashboard-api-client";
import { api, authSession } from "../api";
import { ArchivedAreas } from "../projects/ArchivedAreas";
import { ConfirmButton } from "../projects/ConfirmButton";
import { DesktopNotifications } from "./DesktopNotifications";
import { OwnKeySetting } from "./OwnKeySetting";
import { ProfileSpaces } from "./ProfileSpaces";
import { SETTINGS_TABS, settingsHash, type SettingsTab } from "./settings-tabs";
import { Heading } from "../layout/Heading";
import { ViewSwitch } from "../layout/ViewSwitch";

/**
 * A failure on the person's own account in plain words: Cognito's (an
 * expired sign-in reads as the session ending) never in its own, the
 * API's as it says.
 */
function accountErrorText(error: unknown, overrides: Record<string, string> = {}): string {
  if (error instanceof NotSignedInError) return SESSION_ENDED_MESSAGE;
  return cognitoCode(error) ? authErrorText(error, { NotAuthorizedException: SESSION_ENDED_MESSAGE, ...overrides }) : messageOf(error);
}

interface AccountPageProps {
  tab: SettingsTab;
  directory: TaskDirectory;
  onDeleted: () => void;
  onAreasChanged: () => Promise<void>;
}

/**
 * Your settings (wireframes, Account / Settings), one tab at a time, each
 * setting a card. Profile: what you can do in each shared space, two-step
 * sign-in, and your data to download or delete (SECURITY.md, Your data).
 * Tasks: how long the archive keeps things, and archived Areas. Notifications:
 * this browser's. Plan: the person's own Anthropic key.
 */
export function AccountPage({ tab, directory, onDeleted, onAreasChanged }: AccountPageProps) {
  return (
    <section className="account" aria-label="Your settings">
      <header className="space-header">
        <p className="breadcrumb">Account / Settings</p>
        <Heading level={1}>Your settings</Heading>
        <ViewSwitch label="Settings" views={[...SETTINGS_TABS]} current={tab} onChange={(next) => (window.location.hash = settingsHash(next))} />
      </header>
      {tab === "profile" && (
        <>
          <ProfileSpaces directory={directory} />
          <SettingsCard>
            <TwoStepSignIn />
          </SettingsCard>
          <SettingsCard>
            <YourData onDeleted={onDeleted} />
          </SettingsCard>
        </>
      )}
      {tab === "tasks" && (
        <>
          <SettingsCard>
            <TaskArchiveSetting />
          </SettingsCard>
          <SettingsCard>
            <ArchivedAreas onRestored={onAreasChanged} />
          </SettingsCard>
        </>
      )}
      {tab === "notifications" && (
        <SettingsCard>
          <DesktopNotifications />
        </SettingsCard>
      )}
      {tab === "plan" && (
        <SettingsCard>
          <OwnKeySetting />
        </SettingsCard>
      )}
    </section>
  );
}

/** One setting on its own card. */
function SettingsCard({ children }: { children: ReactNode }) {
  return <section className="dash-card settings-card">{children}</section>;
}

/** The person's data: download it all, or delete the account. */
function YourData({ onDeleted }: { onDeleted: () => void }) {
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
      setError(`Couldn't delete your account: ${accountErrorText(deleteError)}`);
    }
  }

  return (
    <>
      <Heading level={2}>Your data</Heading>
      <p>Download everything in your own Areas and projects as a file.</p>
      <button type="button" className="outline-button" onClick={() => void download()}>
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
    </>
  );
}

/** Tasks: how long the person's archive keeps finished tasks, in every space they're in. */
function TaskArchiveSetting() {
  const [keeps, setKeeps] = useState<ArchivePeriod | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  useEffect(() => {
    api.getSettings().then(
      (settings) => setKeeps(settings.archiveKeeps),
      (loadError) => setStatus(`Couldn't load it: ${messageOf(loadError)}`),
    );
  }, []);

  async function choose(period: ArchivePeriod) {
    const previous = keeps;
    setKeeps(period);
    try {
      setKeeps((await api.setArchiveKeeps(period)).archiveKeeps);
      setStatus("Saved.");
    } catch (saveError) {
      setKeeps(previous);
      setStatus(`Couldn't save: ${messageOf(saveError)}`);
    }
  }

  return (
    <>
      <Heading level={2}>Finished tasks</Heading>
      <p>Your Done columns show tasks finished in the last 2 weeks. Older ones move to your archive. This setting covers every Workspace and Project you're in.</p>
      <label className="field">
        Keep my archived tasks for
        <select value={keeps ?? ""} disabled={keeps === null} onChange={(event) => void choose(event.target.value as ArchivePeriod)}>
          {ARCHIVE_PERIODS.map((period) => (
            <option key={period} value={period}>
              {ARCHIVE_PERIOD_LABELS[period]}
            </option>
          ))}
        </select>
      </label>
      <p className="hint">
        Tasks past your period are set apart in the archive. Nothing is deleted on its own; you can delete a finished task by hand from the archive. Open the archive from a
        the {WORDS.board}&apos;s Done column.
      </p>
      {status && <p className="status">{status}</p>}
    </>
  );
}

/** Turns on sign-in codes from an authenticator app, or off. */
function TwoStepSignIn() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [setup, setSetup] = useState<(MfaSetup & { qr: string }) | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authSession.mfaEnabled().then(setEnabled, (loadError) => setError(accountErrorText(loadError)));
  }, []);

  async function start() {
    setError(null);
    try {
      const started = await authSession.startMfaSetup("What's Next");
      setSetup({ ...started, qr: await QRCode.toDataURL(started.uri) });
    } catch (startError) {
      setError(accountErrorText(startError));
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
      setError(accountErrorText(finishError, AUTHENTICATOR_CODE_ERRORS));
    }
  }

  async function turnOff() {
    setError(null);
    try {
      await authSession.turnOffMfa();
      setEnabled(false);
    } catch (offError) {
      setError(accountErrorText(offError));
    }
  }

  return (
    <>
      <Heading level={2}>Two-step sign-in</Heading>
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
          <button type="button" className="outline-button" onClick={() => void start()}>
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
