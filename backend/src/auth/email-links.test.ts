import { describe, expect, it } from "vitest";
import { PASSWORD_LINK_SUBJECT, VERIFY_LINK_SUBJECT, withEmailLinks, type CustomMessageEvent } from "./email-links";

const WEB_ORIGIN = "https://app.example.test";

function eventFor(triggerSource: string): CustomMessageEvent {
  return {
    triggerSource,
    request: { userAttributes: { email: "sam+tasks@example.test" }, codeParameter: "{####}" },
    response: { emailSubject: null, emailMessage: null, smsMessage: null },
  };
}

describe("withEmailLinks", () => {
  it("turns the forgot-password code into a set-password link", () => {
    const { response } = withEmailLinks(eventFor("CustomMessage_ForgotPassword"), WEB_ORIGIN);
    expect(response.emailSubject).toBe(PASSWORD_LINK_SUBJECT);
    expect(response.emailMessage).toContain(
      'href="https://app.example.test/#set-password?email=sam%2Btasks%40example.test&code={####}"',
    );
  });

  it("turns the sign-up code, first sent or resent, into a verify link", () => {
    for (const source of ["CustomMessage_SignUp", "CustomMessage_ResendCode"]) {
      const { response } = withEmailLinks(eventFor(source), WEB_ORIGIN);
      expect(response.emailSubject).toBe(VERIFY_LINK_SUBJECT);
      expect(response.emailMessage).toContain('href="https://app.example.test/#verify?email=sam%2Btasks%40example.test&code={####}"');
    }
  });

  it("leaves every other message as Cognito's default", () => {
    const { response } = withEmailLinks(eventFor("CustomMessage_AdminCreateUser"), WEB_ORIGIN);
    expect(response).toEqual({ emailSubject: null, emailMessage: null, smsMessage: null });
  });
});
