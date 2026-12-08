import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetTable } from "../test-support/fake-table";
import { INVITE_NEEDED, requireInviteToSignUp } from "./invite-sign-up";

vi.mock("../db/client", () => import("../test-support/fake-table"));

const signUp = (inviteToken?: string, triggerSource = "PreSignUp_SignUp") => ({
  triggerSource,
  request: { clientMetadata: inviteToken ? { inviteToken } : undefined },
});

describe("requireInviteToSignUp", () => {
  beforeEach(() =>
    resetTable([
      { pk: "PROJECT#p1", sk: "METADATA", name: "MAF" },
      { pk: "PROJECT#p1", sk: "INVITE_LINK#ok", role: "member" },
      { pk: "PROJECT#p1", sk: "INVITE_LINK#old", role: "member", expiresAt: "2020-01-01T00:00:00.000Z" },
    ]),
  );

  it("lets someone with a working invite link sign up", async () => {
    await expect(requireInviteToSignUp(signUp("project:p1:ok"))).resolves.toBeDefined();
  });

  it("refuses a sign-up with no link, a bad link or an expired one", async () => {
    for (const token of [undefined, "project:p1:nope", "nonsense", "project:p1:old"]) {
      await expect(requireInviteToSignUp(signUp(token))).rejects.toThrow(INVITE_NEEDED);
    }
  });

  it("refuses other ways in, like a federated sign-in", async () => {
    await expect(requireInviteToSignUp(signUp(undefined, "PreSignUp_ExternalProvider"))).rejects.toThrow(INVITE_NEEDED);
  });

  it("leaves accounts an admin creates alone", async () => {
    await expect(requireInviteToSignUp(signUp(undefined, "PreSignUp_AdminCreateUser"))).resolves.toBeDefined();
  });
});
