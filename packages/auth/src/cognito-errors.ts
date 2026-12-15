/** Cognito's error code for a failed call, such as "UserNotConfirmedException". */
export function cognitoCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error ? String(error.code) : undefined;
}

/** A sign-in with the right password, before the emailed verify link was opened. */
export const isUnconfirmed = (error: unknown) => cognitoCode(error) === "UserNotConfirmedException";

