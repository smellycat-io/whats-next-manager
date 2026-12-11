/** Cognito's error code for a failed call, such as "UserNotConfirmedException". */
export function cognitoCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error ? String(error.code) : undefined;
}

/** A sign-in with the right password, before the emailed verify link was opened. */
export const isUnconfirmed = (error: unknown) => cognitoCode(error) === "UserNotConfirmedException";

/**
 * A password-link request for an account still holding a temporary password,
 * which Cognito refuses ("cannot be reset in the current state").
 */
export const hasTemporaryPassword = (error: unknown) =>
  cognitoCode(error) === "InvalidParameterException" && /current state/.test(String((error as Error).message));
