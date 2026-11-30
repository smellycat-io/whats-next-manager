import { useEffect, useState } from "react";
import { authSession } from "./api";
import { SignInForm } from "./auth/SignInForm";
import { AppShell } from "./layout/AppShell";
import { TodosPage } from "./tasks/TodosPage";

/** Shows sign-in until there's a valid session, then the app. */
export function App() {
  // null while the stored session is still being checked, so the sign-in
  // form doesn't flash for someone who's already signed in.
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    void authSession.isSignedIn().then(setSignedIn);
  }, []);

  function signOut() {
    authSession.signOut();
    setSignedIn(false);
  }

  if (signedIn === null) return null;
  if (!signedIn) return <SignInForm onSignedIn={() => setSignedIn(true)} />;
  return (
    <AppShell onSignOut={signOut}>
      <TodosPage />
    </AppShell>
  );
}
