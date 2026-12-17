import { NextFunction, Request, Response } from "express";

/**
 * Stand-in for auth/current-user.ts in route tests, so they exercise
 * routing and data handling without building API Gateway events. Swap
 * it in with:
 *   vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
 * Send TEST_ACTOR_HEADER to simulate an agent acting on the test user's data,
 * or TEST_USER_HEADER to be a different signed-in user.
 */
export const TEST_USER_ID = "test-user";
export const TEST_ACTOR_HEADER = "x-test-actor";
export const TEST_USER_HEADER = "x-test-user";

/** The verified user of an in-process call (connector/self-call.ts), as the real module reads it. */
function claimedUserId(req: Request): string | undefined {
  return (req as Request & { apiGateway?: { event?: { requestContext?: { authorizer?: { claims?: { sub?: string } } } } } }).apiGateway?.event?.requestContext?.authorizer?.claims?.sub;
}

export function requireUserId(req: Request, _res: Response, next: NextFunction) {
  req.userId = req.get(TEST_USER_HEADER) ?? claimedUserId(req) ?? TEST_USER_ID;
  req.actorUserId = req.get(TEST_ACTOR_HEADER) ?? req.userId;
  next();
}

