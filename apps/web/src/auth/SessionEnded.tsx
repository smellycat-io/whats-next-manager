import { SESSION_ENDED_MESSAGE } from "life-dashboard-api-client";
import { Heading } from "../layout/Heading";

/** Shown in place of the app once a call finds the person's sign-in can't be renewed. */
export function SessionEnded({ onSignIn }: { onSignIn: () => void }) {
  return (
    <main className="sign-in">
      <div>
        <Heading level={1}>{SESSION_ENDED_MESSAGE}</Heading>
        <button type="button" onClick={onSignIn}>
          Sign in
        </button>
      </div>
    </main>
  );
}
