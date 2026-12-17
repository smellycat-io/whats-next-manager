import type { Express } from "express";
import serverlessHttp from "serverless-http";
import { ToolInputError } from "../manager/actions";

type Handler = ReturnType<typeof serverlessHttp>;
const handlers = new WeakMap<Express, Handler>();

/**
 * Calls the app's own API in-process as `userId`, so the connector's tools
 * run through the same routes, checks and roles as the web app. The call
 * is the event API Gateway would send once its authorizer had verified
 * the person, made here after the connector verified their token. A
 * refusal (4xx) comes back as a ToolInputError for Claude to read and fix.
 */
export async function callAs<T>(app: Express, userId: string, method: "GET" | "POST" | "PUT", url: string, body?: unknown): Promise<T> {
  if (!handlers.has(app)) handlers.set(app, serverlessHttp(app));
  const { pathname, searchParams } = new URL(url, "http://self");
  const event = {
    httpMethod: method,
    path: pathname,
    queryStringParameters: searchParams.size ? Object.fromEntries(searchParams) : null,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? null : JSON.stringify(body),
    isBase64Encoded: false,
    requestContext: { authorizer: { claims: { sub: userId } } },
  };
  const response = (await handlers.get(app)!(event, {})) as { statusCode: number; body?: string };
  const parsed = response.body ? (JSON.parse(response.body) as unknown) : undefined;
  if (response.statusCode >= 400) {
    const message = (parsed as { message?: string } | undefined)?.message ?? `The app answered ${response.statusCode}`;
    if (response.statusCode < 500) throw new ToolInputError(message);
    throw new Error(message);
  }
  return parsed as T;
}
