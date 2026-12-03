import { describe, expect, it } from "vitest";
import { PASSWORD_LINK_SUBJECT, withPasswordLink, type CustomMessageEvent } from "./password-link";

const WEB_ORIGIN = "https://app.example.test";

function eventFor(triggerSource: string): CustomMessageEvent {
  return {
    triggerSource,
    request: { userAttributes: { email: "sam+tasks@example.test" }, codeParameter: "{####}" },
    response: { emailSubject: null, emailMessage: null, smsMessage: null },
  };
}

describe("withPasswordLink", () => {
  it("turns the forgot-password code into a set-password link", () => {
    const { response } = withPasswordLink(eventFor("CustomMessage_ForgotPassword"), WEB_ORIGIN);
    expect(response.emailSubject).toBe(PASSWORD_LINK_SUBJECT);
    expect(response.emailMessage).toContain(
      'href="https://app.example.test/#set-password?email=sam%2Btasks%40example.test&code={####}"',
    );
  });

  it("leaves every other message as Cognito's default", () => {
    const { response } = withPasswordLink(eventFor("CustomMessage_SignUp"), WEB_ORIGIN);
    expect(response).toEqual({ emailSubject: null, emailMessage: null, smsMessage: null });
  });
});
