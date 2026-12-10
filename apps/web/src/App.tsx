import { useEffect, useState } from "react";
import { authSession } from "./api";
import { passwordLinkFromHash } from "./auth/password-link";
import { SetPasswordForm } from "./auth/SetPasswordForm";
import { SignInForm } from "./auth/SignInForm";
import { SignUpForm } from "./auth/SignUpForm";
import { useCurrentUserId } from "./auth/useCurrentUserId";
import { AppShell } from "./layout/AppShell";
import { joinTokenFromHash } from "./projects/join-link";
import { JoinPage } from "./projects/JoinPage";
import { hashFor } from "./tasks/filter";
import { TodosPage } from "./tasks/TodosPage";
import { useTasks } from "./tasks/useTasks";
import { useTaskFilter } from "./tasks/useTaskFilter";

/** Shows the set-password screen when opened from a password link, sign-in until there's a valid session, then the app. */
export function App() {
  // null while the stored session is still being checked, so the sign-in
  // form doesn't flash for someone who's already signed in.
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [passwordLink, setPasswordLink] = useState(() => passwordLinkFromHash(window.location.hash));
  // Kept across signing in, so an invite opened while signed out still lands.
  const [joinToken, setJoinToken] = useState(() => joinTokenFromHash(window.location.hash));
  const [signingUp, setSigningUp] = useState(false);

  useEffect(() => {
    void authSession.isSignedIn().then(setSignedIn);
  }, []);

  function signOut() {
    authSession.signOut();
    setSignedIn(false);
  }

  function finishPasswordLink() {
    // Drops the email and code from the address bar and history.
    window.history.replaceState(null, "", window.location.pathname);
    setPasswordLink(null);
    setSignedIn(true);
  }

  if (passwordLink) {
    const { email, code } = passwordLink;
    return (
      <SetPasswordForm
        email={email}
        save={async (password) => {
          await authSession.setPassword(email, code, password);
          await authSession.signIn(email, password);
        }}
        onSignedIn={finishPasswordLink}
        sendNewLink={() => authSession.sendPasswordLink(email)}
      />
    );
  }
  if (signedIn === null) return null;
  if (!signedIn) {
    // Only someone holding an invite link can make an account (COLLABORATION.md, Signing up).
    if (joinToken && signingUp) {
      return <SignUpForm inviteToken={joinToken} onSignedIn={() => setSignedIn(true)} onCancel={() => setSigningUp(false)} />;
    }
    return <SignInForm onSignedIn={() => setSignedIn(true)} onSignUp={joinToken ? () => setSigningUp(true) : undefined} />;
  }
  return <SignedInApp onSignOut={signOut} joinToken={joinToken} onJoinDone={() => setJoinToken(null)} />;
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
    <AppShell tasksState={tasksState} filter={filter} onSignOut={onSignOut}>
      <TodosPage tasksState={tasksState} filter={filter} currentUserId={currentUserId} />
    </AppShell>
  );
}
