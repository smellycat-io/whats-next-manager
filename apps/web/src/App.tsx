import { useEffect, useState, type ReactNode } from "react";
import { api, authSession } from "./api";
import { turnOffDesktopNotifications } from "./notifications/desktop";
import { emailLinkFromHash } from "./auth/email-link";
import { SetPasswordForm } from "./auth/SetPasswordForm";
import { ForgotPasswordForm } from "./auth/ForgotPasswordForm";
import { SessionEnded } from "./auth/SessionEnded";
import { SignInForm } from "./auth/SignInForm";
import { SignUpForm } from "./auth/SignUpForm";
import { VerifyAccount } from "./auth/VerifyAccount";
import { useCurrentUserId } from "./auth/useCurrentUserId";
import { AppShell } from "./layout/AppShell";
import { CONNECTIONS_HASH, connectRequestFromHash } from "./connect/connect-link";
import { ConnectionsPage } from "./connect/ConnectionsPage";
import { AccountPage } from "./account/AccountPage";
import { settingsTabOf } from "./account/settings-tabs";
import { HOME_HASH, HomePage } from "./home/HomePage";
import { BudgetPage, budgetScopeFromHash } from "./budget/BudgetPage";
import { BudgetComingSoon } from "./budget/ComingSoon";
import { PREVIEWS_HASH, PreviewsPage, PreviewsProvider, usePreview } from "./previews/Previews";
import { useSpaceVisits } from "./dashboard/useSpaceVisits";
import { LADDER_HASH, LadderPage } from "./ladder/LadderPage";
import { ConnectPage } from "./connect/ConnectPage";
import { forgetJoinToken, joinTokenFromHash, pendingJoinToken, rememberJoinToken } from "./projects/join-link";
import { JoinPage } from "./projects/JoinPage";
import { filterKey, type TaskFilter } from "life-dashboard-task-rules";
import { deskFromHash, epicFromHash, hashFor } from "./tasks/filter";
import { TodosPage } from "./tasks/TodosPage";
import { useTasks } from "./tasks/useTasks";
import { ChatPage } from "./chat/ChatPage";
import { chatTargetFromHash } from "./chat/chat-hash";
import { useWorkspaceChats } from "./chat/useWorkspaceChats";
import { TeamChatsProvider } from "./chat/TeamChatsContext";
import { useTaskFilter } from "./tasks/useTaskFilter";

/**
 * Shows the screen an emailed link opens (set a password, verify an
 * account), sign-in or sign-up until there's a valid session, then the app.
 */
export function App() {
  // null while the stored session is still being checked, so the sign-in
  // form doesn't flash for someone who's already signed in.
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [passwordLink, setPasswordLink] = useState(() => emailLinkFromHash(window.location.hash, "set-password"));
  const [verifyLink, setVerifyLink] = useState(() => emailLinkFromHash(window.location.hash, "verify"));
  // The account just verified, to fill in on the sign-in form.
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  // Kept across signing in, and signing up in another tab, so an invite opened while signed out still lands.
  const [joinToken, setJoinToken] = useState(() => {
    const opened = joinTokenFromHash(window.location.hash);
    if (opened) rememberJoinToken(opened);
    return opened ?? pendingJoinToken();
  });
  // Likewise a connecting app's request, which waits for sign-in.
  const [connectRequest, setConnectRequest] = useState(() => connectRequestFromHash(window.location.hash));
  const [signingUp, setSigningUp] = useState(false);
  // The Forgot password screen, open with the email typed on sign-in; null while closed.
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState<string | null>(null);

  // Set when a call finds the sign-in can't be renewed; signing in again clears it.
  const [sessionEnded, setSessionEnded] = useState(false);

  useEffect(() => {
    void authSession.isSignedIn().then(setSignedIn);
    return api.onSessionEnded(() => setSessionEnded(true));
  }, []);

  async function signOut() {
    // This browser stops notifying the person signing out, while they're still signed in to say so. A failure doesn't stop signing out.
    await turnOffDesktopNotifications().catch(() => undefined);
    authSession.signOut();
    setSignedIn(false);
    setSessionEnded(false);
  }

  // Drops an emailed link's email and code from the address bar and history.
  const clearLinkFromAddress = () => window.history.replaceState(null, "", window.location.pathname);

  // A new password was set on an account with two-step sign-in: the sign-in form takes it from there.
  const [signedInAfterCode, setSignedInAfterCode] = useState(false);

  function finishPasswordLink() {
    clearLinkFromAddress();
    setPasswordLink(null);
    setSignedIn(!signedInAfterCode);
  }

  function leaveVerifyLink(verified: boolean) {
    clearLinkFromAddress();
    if (verified) setVerifiedEmail(verifyLink?.email ?? null);
    setVerifyLink(null);
  }

  if (passwordLink) {
    const { email, code } = passwordLink;
    return (
      <SetPasswordForm
        email={email}
        save={async (password) => {
          await authSession.setPassword(email, code, password);
          // With two-step sign-in on, the sign-in form asks for the code next.
          if ((await authSession.signIn(email, password)) === "code-needed") setSignedInAfterCode(true);
        }}
        onSignedIn={finishPasswordLink}
        sendNewLink={() => authSession.sendPasswordLink(email)}
      />
    );
  }
  if (verifyLink) return <VerifyAccount link={verifyLink} onVerified={() => leaveVerifyLink(true)} onCancel={() => leaveVerifyLink(false)} />;
  if (signedIn === null) return null;
  if (signedIn && sessionEnded) return <SessionEnded onSignIn={() => void signOut()} />;
  if (!signedIn) {
    if (signingUp) return <SignUpForm invited={joinToken !== null} onCancel={() => setSigningUp(false)} />;
    if (forgotPasswordEmail !== null) return <ForgotPasswordForm initialEmail={forgotPasswordEmail} onBack={() => setForgotPasswordEmail(null)} />;
    return (
      <SignInForm
        onSignedIn={() => setSignedIn(true)}
        onSignUp={() => setSigningUp(true)}
        onForgotPassword={setForgotPasswordEmail}
        invited={joinToken !== null}
        initialEmail={verifiedEmail ?? undefined}
        initialNotice={verifiedEmail ? "Your account is verified. Sign in to start." : signedInAfterCode ? "Password set. Sign in with it and your authenticator code." : undefined}
      />
    );
  }
  if (connectRequest) {
    return (
      <ConnectPage
        request={connectRequest}
        onCancel={() => {
          clearLinkFromAddress();
          setConnectRequest(null);
        }}
      />
    );
  }
  return (
    <PreviewsProvider>
      <SignedInApp onSignOut={signOut} joinToken={joinToken} onJoinDone={() => {
          forgetJoinToken();
          setJoinToken(null);
        }} />
    </PreviewsProvider>
  );
}

interface SignedInAppProps {
  onSignOut: () => void;
  /** An invite link's token, while its join screen is showing. */
  joinToken: string | null;
  onJoinDone: () => void;
}

/** The app once signed in. Loads tasks here so the sidebar and the page share them. */
function SignedInApp({ onSignOut, joinToken, onJoinDone }: SignedInAppProps) {
  const tasksState = useTasks();
  const filter = useTaskFilter();
  const currentUserId = useCurrentUserId();
  const hash = useHash();
  const budgetScope = budgetScopeFromHash(hash);
  const budgetOn = usePreview("budget");
  const settingsTab = settingsTabOf(hash);
  useVisitCounting(filter);
  const workspaces = tasksState.directory.workspacesByName();
  const teamChats = useWorkspaceChats(workspaces.map((workspace) => workspace.id));
  const chatTarget = chatTargetFromHash(hash);
  const chatWorkspace = chatTarget && tasksState.directory.workspace(chatTarget.workspaceId);

  if (joinToken) {
    return (
      <JoinPage
        token={joinToken}
        onDone={(joined) => {
          onJoinDone();
          // Leaves the token out of the address bar either way, opening what was joined.
          window.location.hash = hashFor(
            !joined
              ? { kind: "all" }
              : joined.kind === "project"
                ? { kind: "project", id: joined.project.id }
                : { kind: "workspace", id: joined.workspace.id },
          );
          if (joined) void tasksState.refresh();
        }}
      />
    );
  }
  return (
    <TeamChatsProvider value={teamChats}>
      <AppShell tasksState={tasksState} filter={filter} onSignOut={onSignOut}>
        {chatTarget ? (
          chatWorkspace ? (
            <ChatPage
              workspace={chatWorkspace}
              chatId={chatTarget.chatId}
              chats={teamChats.chats.get(chatWorkspace.id)}
              onChatsChanged={teamChats.reload}
              currentUserId={currentUserId}
            />
          ) : (
            <PlainPage>
              <p className="empty">Loading…</p>
            </PlainPage>
          )
        ) : hash === HOME_HASH ? (
          <HomePage tasksState={tasksState} currentUserId={currentUserId} />
        ) : budgetScope !== undefined ? (
          budgetOn ? (
            <BudgetPage scope={budgetScope} tasksState={tasksState} />
          ) : (
            <BudgetComingSoon />
          )
        ) : hash === LADDER_HASH ? (
          <LadderPage tasksState={tasksState} />
        ) : hash === CONNECTIONS_HASH ? (
          <PlainPage>
            <ConnectionsPage />
          </PlainPage>
        ) : hash === PREVIEWS_HASH ? (
          <PlainPage>
            <PreviewsPage />
          </PlainPage>
        ) : settingsTab ? (
          <PlainPage>
            <AccountPage tab={settingsTab} directory={tasksState.directory} onDeleted={onSignOut} onAreasChanged={tasksState.refresh} />
          </PlainPage>
        ) : (
          <TodosPage tasksState={tasksState} filter={filter} deskId={deskFromHash(hash)} epicId={epicFromHash(hash)} currentUserId={currentUserId} />
        )}
      </AppShell>
    </TeamChatsProvider>
  );
}

/** A page with no lists or panels, padded and scrolling like the rest. */
function PlainPage({ children }: { children: ReactNode }) {
  return (
    <div className="todos">
      <div className="todos-main">{children}</div>
    </div>
  );
}

/** Counts each visit to an Area's, Workspace's or project's page, for the spaces menu's Most used. */
function useVisitCounting(filter: TaskFilter) {
  const { recordVisit } = useSpaceVisits();
  const key = filter.kind === "area" || filter.kind === "project" || filter.kind === "workspace" ? filterKey(filter) : null;
  useEffect(() => {
    if (key) recordVisit(key);
  }, [key, recordVisit]);
}

/** The address's fragment, kept current as it changes. */
function useHash(): string {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return hash;
}
