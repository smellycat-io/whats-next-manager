import express, { Express } from "express";
import { healthRouter } from "./routes/health";
import { invitesRouter } from "./routes/invites";
import { priorityLevelsRouter } from "./routes/priority-levels";
import { areasRouter } from "./routes/areas";
import { clientsRouter } from "./routes/clients";
import { contractsRouter } from "./routes/contracts";
import { projectsRouter } from "./routes/projects";
import { workspacesRouter } from "./routes/workspaces";
import { tasksRouter } from "./routes/tasks";
import { taskOrdersRouter } from "./routes/task-orders";
import { accountRouter } from "./routes/account";
import { homesRouter } from "./routes/home";
import { settingsRouter } from "./routes/settings";
import { timeEntriesRouter } from "./routes/time-entries";
import { usageRouter } from "./routes/usage";
import { managerJobsRouter } from "./routes/manager-jobs";
import { ownKeyRouter } from "./routes/own-key";
import { pushRouter } from "./routes/push";
import { privateChatsRouter } from "./routes/team-chat";
import { allowedOriginsFromEnv, cors } from "./http/cors";
import { errorHandler } from "./http/errors";
import { parseLambdaJsonBody } from "./http/lambda-json-body";
import { useLocalDay } from "./http/local-day";
import { managerWorkerRouter } from "./routes/manager-worker";
import { connectionsRouter, mcpRouter, oauthRouter } from "./connector/routes";

/**
 * Builds the Express app. Kept separate from lambda.ts so the app itself
 * is testable without spinning up API Gateway/Lambda machinery.
 *
 * Route modules are one file per resource (see routes/), matching the
 * endpoint list in DATA-MODEL.md. Resources not built yet get their own
 * router in the same shape when they are.
 */
export function createApp(): Express {
  const app = express();

  // First, so preflight requests are answered before any route or body parsing.
  app.use(cors(allowedOriginsFromEnv()));
  // Room for a Drive note at its cap (lib/drive.ts).
  app.use(express.json({ limit: "1mb" }));
  app.use(parseLambdaJsonBody);
  app.use(useLocalDay);

  app.use("/health", healthRouter);
  app.use("/priority-levels", priorityLevelsRouter);
  app.use("/areas", areasRouter);
  app.use("/homes", homesRouter);
  app.use("/projects", projectsRouter);
  app.use("/invites", invitesRouter);
  app.use("/workspaces", workspacesRouter);
  app.use("/tasks", tasksRouter);
  app.use("/task-orders", taskOrdersRouter);
  app.use("/private-chats", privateChatsRouter);
  app.use("/push", pushRouter);
  app.use("/clients", clientsRouter);
  app.use("/contracts", contractsRouter);
  app.use("/time-entries", timeEntriesRouter);
  app.use("/usage", usageRouter);
  app.use("/settings/anthropic-key", ownKeyRouter);
  app.use("/settings", settingsRouter);
  app.use("/account", accountRouter);
  app.use("/manager/jobs", managerJobsRouter);
  app.use("/manager", managerWorkerRouter);
  app.use(oauthRouter);
  app.use("/mcp", mcpRouter(app));
  app.use("/connections", connectionsRouter);

  // Registered last so it catches errors from every router above.
  app.use(errorHandler);

  return app;
}
