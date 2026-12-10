import { AuthenticationDetails, CognitoUser, CognitoUserAttribute, CognitoUserPool, CognitoUserSession } from "amazon-cognito-identity-js";
import type { AppConfig } from "../config";

export class NotSignedInError extends Error {
  constructor() {
    super("Not signed in");
  }
}

/**
 * The signed-in user's Cognito session, over SRP against the web app client.
 * amazon-cognito-identity-js keeps the tokens in localStorage (the decision
 * in ARCHITECTURE.md) and refreshes the access token from the refresh token
 * inside getSession, so callers just ask for a token each time.
 */
export class AuthSession {
  private readonly pool: CognitoUserPool;

  constructor(config: AppConfig) {
    this.pool = new CognitoUserPool({ UserPoolId: config.userPoolId, ClientId: config.webClientId });
  }

  signIn(email: string, password: string): Promise<void> {
    const user = new CognitoUser({ Username: email, Pool: this.pool });
    const details = new AuthenticationDetails({ Username: email, Password: password });
    return new Promise((resolve, reject) => {
      user.authenticateUser(details, {
        onSuccess: () => resolve(),
        onFailure: (error: Error) => reject(error),
        // Only accounts created with a temporary password land here. Invites
        // send a set-password link instead (ARCHITECTURE.md, "Inviting a user").
        newPasswordRequired: () => reject(new Error("This account still has a temporary password. Ask for a set-password link instead.")),
      });
    });
  }

  /**
   * Creates an account. Only allowed with a working invite link's token,
   * which the pool's pre-sign-up check reads (backend/src/auth/invite-sign-up.ts).
   * Cognito then emails a code that confirmSignUp takes.
   */
  signUp(email: string, password: string, inviteToken: string): Promise<void> {
    const attributes = [new CognitoUserAttribute({ Name: "email", Value: email })];
    return new Promise((resolve, reject) => {
      this.pool.signUp(email, password, attributes, [], (error) => (error ? reject(withoutTriggerPrefix(error)) : resolve()), {
        inviteToken,
      });
    });
  }

  /** Confirms a new account with the code Cognito emailed. */
  confirmSignUp(email: string, code: string): Promise<void> {
    const user = new CognitoUser({ Username: email, Pool: this.pool });
    return new Promise((resolve, reject) => {
      user.confirmRegistration(code, true, (error) => (error ? reject(error) : resolve()));
    });
  }

  /** Emails a new sign-up code. */
  resendSignUpCode(email: string): Promise<void> {
    const user = new CognitoUser({ Username: email, Pool: this.pool });
    return new Promise((resolve, reject) => {
      user.resendConfirmationCode((error) => (error ? reject(error) : resolve()));
    });
  }

  /** Has Cognito email a link that sets a new password (see backend/src/auth/password-link.ts). */
  sendPasswordLink(email: string): Promise<void> {
    const user = new CognitoUser({ Username: email, Pool: this.pool });
    return new Promise((resolve, reject) => {
      user.forgotPassword({
        onSuccess: () => resolve(),
        onFailure: (error: Error) => reject(error),
        // Called instead of onSuccess once the email is on its way.
        inputVerificationCode: () => resolve(),
      });
    });
  }

  /** Sets a new password with the code from a password link. */
  setPassword(email: string, code: string, newPassword: string): Promise<void> {
    const user = new CognitoUser({ Username: email, Pool: this.pool });
    return new Promise((resolve, reject) => {
      user.confirmPassword(code, newPassword, {
        onSuccess: () => resolve(),
        onFailure: (error: Error) => reject(error),
      });
    });
  }

  signOut(): void {
    this.pool.getCurrentUser()?.signOut();
  }

  async isSignedIn(): Promise<boolean> {
    try {
      await this.currentSession();
      return true;
    } catch {
      return false;
    }
  }

  async getAccessToken(): Promise<string> {
    return (await this.currentSession()).getAccessToken().getJwtToken();
  }

  /** The signed-in user's id (their Cognito `sub`), as the API knows them. */
  async getUserId(): Promise<string> {
    return (await this.currentSession()).getAccessToken().payload.sub as string;
  }

  private currentSession(): Promise<CognitoUserSession> {
    const user = this.pool.getCurrentUser();
    if (!user) return Promise.reject(new NotSignedInError());
    return new Promise((resolve, reject) => {
      user.getSession((error: Error | null, session: CognitoUserSession | null) => {
        if (error || !session?.isValid()) reject(error ?? new NotSignedInError());
        else resolve(session);
      });
    });
  }
}

// Cognito reports a refusal from a Lambda trigger as "PreSignUp failed with
// error <message>."; the person only needs the message.
const TRIGGER_PREFIX = /^PreSignUp failed with error\s*/;

function withoutTriggerPrefix(error: Error): Error {
  return TRIGGER_PREFIX.test(error.message) ? new Error(error.message.replace(TRIGGER_PREFIX, "")) : error;
}
