import {
  AuthenticationDetails,
  CognitoUser,
  CognitoUserAttribute,
  CognitoUserPool,
  CognitoUserSession,
  type ICognitoStorage,
} from "amazon-cognito-identity-js";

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
export class AuthSession {
  private readonly pool: CognitoUserPool;

  constructor({ userPoolId, clientId, storage }: AuthSessionOptions) {
    this.pool = new CognitoUserPool({ UserPoolId: userPoolId, ClientId: clientId, Storage: storage });
  }

  signIn(email: string, password: string): Promise<void> {
    const user = new CognitoUser({ Username: email, Pool: this.pool });
    const details = new AuthenticationDetails({ Username: email, Password: password });
    return new Promise((resolve, reject) => {
      user.authenticateUser(details, {
        onSuccess: () => resolve(),
        onFailure: (error: Error) => reject(error),
        // Accounts are never given temporary passwords (ARCHITECTURE.md,
        // Inviting a user), so only a mistake in setting one up lands here.
        newPasswordRequired: () => reject(new Error("This account wasn't set up right. Ask for a set-password link.")),
      });
    });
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
