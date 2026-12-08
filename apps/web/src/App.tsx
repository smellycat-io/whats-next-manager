import { useEffect, useState } from "react";
import { authSession } from "./api";
import { passwordLinkFromHash } from "./auth/password-link";
import { SetPasswordForm } from "./auth/SetPasswordForm";
import { SignInForm } from "./auth/SignInForm";
import { AppShell } from "./layout/AppShell";
import { TodosPage } from "./tasks/TodosPage";
import { useTasks } from "./tasks/useTasks";
import { useTaskFilter } from "./tasks/useTaskFilter";

/** Shows the set-password screen when opened from a password link, sign-in until there's a valid session, then the app. */
export function App() {
  // null while the stored session is still being checked, so the sign-in
  // form doesn't flash for someone who's already signed in.
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [passwordLink, setPasswordLink] = useState(() => passwordLinkFromHash(window.location.hash));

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

  if (passwordLink) return <SetPasswordForm link={passwordLink} onSignedIn={finishPasswordLink} />;
  if (signedIn === null) return null;
  if (!signedIn) return <SignInForm onSignedIn={() => setSignedIn(true)} />;
  return <SignedInApp onSignOut={signOut} />;
}

/** The app once signed in. Loads tasks here so the sidebar and the page share them. */
function SignedInApp({ onSignOut }: { onSignOut: () => void }) {
  const tasksState = useTasks();
  const filter = useTaskFilter();
  return (
    <AppShell directory={tasksState.directory} filter={filter} onSignOut={onSignOut}>
      <TodosPage tasksState={tasksState} filter={filter} />
    </AppShell>
  );
}
