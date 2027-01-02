import {
  AuthenticationDetails,
  CognitoUser,
  CognitoUserAttribute,
  CognitoRefreshToken,
  CognitoUserPool,
  CognitoUserSession,
  type ICognitoStorage,
} from "amazon-cognito-identity-js";
import { cognitoCode } from "./cognito-errors";

/** Where the tokens are kept. amazon-cognito-identity-js reads and writes it synchronously. */
export type TokenStorage = ICognitoStorage;

/** Which user pool and app client to sign in against, and where to keep the tokens. */
export interface AuthSessionOptions {
  userPoolId: string;
  /** The platform's own public app client (ARCHITECTURE.md, Backend). */
  clientId: string;
  /** Leave out in a browser, where the tokens go to localStorage. */
  storage?: TokenStorage;
}

export class NotSignedInError extends Error {
  constructor() {
    super("Not signed in");
  }
}

/**
 * The signed-in user's Cognito session, over SRP against the app's client.
 * amazon-cognito-identity-js keeps the tokens in the given storage and
 * refreshes the access token from the refresh token inside getSession, so
 * callers just ask for a token each time.
 */
/** What signing in needs next: nothing, or the code from the person's authenticator app. */
export type SignInResult = "signed-in" | "code-needed";

/** What an authenticator app needs to set up two-step sign-in: a key to type, or an otpauth:// link. */
export interface MfaSetup {
  secret: string;
  uri: string;
}

export class AuthSession {
  private readonly pool: CognitoUserPool;
  /** The user part way through signing in, waiting for their authenticator code. */
  private awaitingCode: CognitoUser | null = null;

  constructor({ userPoolId, clientId, storage }: AuthSessionOptions) {
    this.pool = new CognitoUserPool({ UserPoolId: userPoolId, ClientId: clientId, Storage: storage });
  }

  /**
   * Signs in with email and password. With two-step sign-in on, answers
   * "code-needed", and confirmSignInCode finishes with the app's code.
   */
  signIn(email: string, password: string): Promise<SignInResult> {
    const user = new CognitoUser({ Username: email, Pool: this.pool });
    const details = new AuthenticationDetails({ Username: email, Password: password });
    this.awaitingCode = null;
    return new Promise((resolve, reject) => {
      user.authenticateUser(details, {
        onSuccess: () => resolve("signed-in"),
        onFailure: (error: Error) => reject(error),
        totpRequired: () => {
          this.awaitingCode = user;
          resolve("code-needed");
        },
        // Accounts are never given temporary passwords (ARCHITECTURE.md,
        // Inviting a user), so only a mistake in setting one up lands here.
        newPasswordRequired: () => reject(new Error("This account wasn't set up right. Ask for a set-password link.")),
      });
    });
  }

  /** Finishes signing in with the 6-digit code from the person's authenticator app. */
  confirmSignInCode(code: string): Promise<void> {
    const user = this.awaitingCode;
    if (!user) return Promise.reject(new Error("Sign in with your password first."));
    return new Promise((resolve, reject) => {
      user.sendMFACode(
        code.trim(),
        {
          onSuccess: () => {
            this.awaitingCode = null;
            resolve();
          },
          onFailure: (error: Error) => reject(error),
        },
        "SOFTWARE_TOKEN_MFA",
      );
    });
  }

  /** Whether the signed-in person has two-step sign-in on. */
  async mfaEnabled(): Promise<boolean> {
    const user = await this.signedInUser();
    return new Promise((resolve, reject) => {
      user.getUserData((error, data) => (error ? reject(error) : resolve((data?.UserMFASettingList ?? []).includes("SOFTWARE_TOKEN_MFA"))), { bypassCache: true });
    });
  }

  /** Starts setting up an authenticator app; finishMfaSetup checks its first code and turns it on. */
  async startMfaSetup(issuer: string): Promise<MfaSetup> {
    const user = await this.signedInUser();
    const secret = await new Promise<string>((resolve, reject) => {
      user.associateSoftwareToken({ associateSecretCode: resolve, onFailure: reject });
    });
    const account = encodeURIComponent(`${issuer}:${user.getUsername()}`);
    return { secret, uri: `otpauth://totp/${account}?secret=${secret}&issuer=${encodeURIComponent(issuer)}` };
  }

  async finishMfaSetup(code: string): Promise<void> {
    const user = await this.signedInUser();
    await new Promise<void>((resolve, reject) => {
      user.verifySoftwareToken(code.trim(), "Authenticator app", { onSuccess: () => resolve(), onFailure: reject });
    });
    await this.setMfa(user, true);
  }

  async turnOffMfa(): Promise<void> {
    await this.setMfa(await this.signedInUser(), false);
  }

  /** Deletes the signed-in person's Cognito user, once the API has deleted their data. */
  async deleteAccount(): Promise<void> {
    const user = await this.signedInUser();
    await new Promise<void>((resolve, reject) => user.deleteUser((error) => (error ? reject(error) : resolve())));
  }

  private setMfa(user: CognitoUser, enabled: boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      user.setUserMfaPreference(null, { PreferredMfa: enabled, Enabled: enabled }, (error) => (error ? reject(error) : resolve()));
    });
  }

  /** The signed-in user, with their session loaded, for changes to their own account. */
  private async signedInUser(): Promise<CognitoUser> {
    return (await this.loadSession()).user;
  }

  /**
   * Creates an account. Cognito then emails a verify link
   * (backend/src/auth/email-links.ts) whose code confirmSignUp takes.
   */
  signUp(email: string, password: string): Promise<void> {
    const attributes = [new CognitoUserAttribute({ Name: "email", Value: email })];
    return new Promise((resolve, reject) => {
      this.pool.signUp(email, password, attributes, [], (error) => (error ? reject(error) : resolve()));
    });
  }

  /** Confirms a new account with the code from its verify link. */
  confirmSignUp(email: string, code: string): Promise<void> {
    const user = new CognitoUser({ Username: email, Pool: this.pool });
    return new Promise((resolve, reject) => {
      user.confirmRegistration(code, true, (error) => (error ? reject(error) : resolve()));
    });
  }

  /** Emails a new verify link. */
  resendSignUpCode(email: string): Promise<void> {
    const user = new CognitoUser({ Username: email, Pool: this.pool });
    return new Promise((resolve, reject) => {
      user.resendConfirmationCode((error) => (error ? reject(error) : resolve()));
    });
  }

  /** Has Cognito email a link that sets a new password (see backend/src/auth/email-links.ts). */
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

  /**
   * A new access token from the refresh token, whatever the stored one's
   * expiry says. amazon-cognito-identity-js judges expiry by the clock
   * drift it measured when the token arrived; an answer that lands late (a
   * laptop asleep mid-refresh) or a clock corrected since leaves it sending
   * an expired token. Refreshing measures the drift again. Null when the
   * session can't be renewed (signed out, refresh token expired or
   * revoked); a network failure rejects.
   */
  async refreshAccessToken(): Promise<string | null> {
    const user = this.pool.getCurrentUser();
    if (!user) return null;
    const ended = (error: unknown) => cognitoCode(error) === "NotAuthorizedException" || error instanceof NotSignedInError;
    const settle = <T>(resolve: (value: T | null) => void, reject: (error: unknown) => void) => (error: unknown) => (ended(error) ? resolve(null) : reject(error));
    const refreshToken = await new Promise<CognitoRefreshToken | null>((resolve, reject) =>
      user.getSession((error: Error | null, session: CognitoUserSession | null) => (error ? settle(resolve, reject)(error) : resolve(session?.getRefreshToken() ?? null))),
    );
    if (!refreshToken?.getToken()) return null;
    return new Promise((resolve, reject) =>
      user.refreshSession(refreshToken, (error: Error | null, session: CognitoUserSession | null) => (error ? settle(resolve, reject)(error) : resolve(session?.getAccessToken().getJwtToken() ?? null))),
    );
  }

  /** The signed-in user's id (their Cognito `sub`), as the API knows them. */
  async getUserId(): Promise<string> {
    return (await this.currentSession()).getAccessToken().payload.sub as string;
  }

  private async currentSession(): Promise<CognitoUserSession> {
    return (await this.loadSession()).session;
  }

  /** The current user and their session; getSession leaves the session on that same user object. */
  private loadSession(): Promise<{ user: CognitoUser; session: CognitoUserSession }> {
    const user = this.pool.getCurrentUser();
    if (!user) return Promise.reject(new NotSignedInError());
    return new Promise((resolve, reject) => {
      user.getSession((error: Error | null, session: CognitoUserSession | null) => {
        if (error || !session?.isValid()) reject(error ?? new NotSignedInError());
        else resolve({ user, session });
      });
    });
  }
}
