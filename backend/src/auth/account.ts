import { CognitoIdentityProviderClient, GetUserCommand } from "@aws-sdk/client-cognito-identity-provider";
import { Request } from "express";
import { unauthorized } from "../http/errors";

const cognito = new CognitoIdentityProviderClient({});

export interface Account {
  email: string;
  displayName: string | null;
  /** Whether Cognito has confirmed they own the email; email invites need it. */
  emailVerified?: boolean;
}

/**
 * The caller's email and name, for their entry on a Project's member
 * list. API Gateway passes on an access token, which has no email claim,
 * so this asks Cognito with the caller's own token. GetUser is authorized
 * by that token rather than IAM, so the Lambda needs no extra permission.
 */
export async function callerAccount(req: Request): Promise<Account> {
  const accessToken = req.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!accessToken) throw unauthorized();
  const { UserAttributes = [] } = await cognito.send(new GetUserCommand({ AccessToken: accessToken }));
  const attribute = (name: string) => UserAttributes.find((entry) => entry.Name === name)?.Value;
  return { email: attribute("email") ?? "", displayName: attribute("name") ?? null, emailVerified: attribute("email_verified") === "true" };
}
