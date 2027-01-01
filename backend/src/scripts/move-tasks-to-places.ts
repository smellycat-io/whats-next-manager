// TEMPORARY: the one-time move of existing Workspace Project tasks into
// places (LIST.md, Existing tasks). Delete this file once it has run on
// stage and prod.
//
// Each open task with no place yet gets the first rule that fits, on the
// given day: In Progress in this sprint; with a deadline, its deadline's
// sprint (one due after the next sprint reads as the Backlog); To Do in
// this sprint; anything else in the Backlog. Deadline, Lead, epic and
// priority stay. Only `place` and `status` are written, and only on a task
// that still has no place. Dry run unless --apply.
//
//   npx esbuild src/scripts/move-tasks-to-places.ts --bundle --platform=node --outfile=<scratch>/move.cjs
//   node <scratch>/move.cjs --table life-dashboard-stage --today 2026-12-31 [--apply]

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, UpdateCommand, paginateScan } from "@aws-sdk/lib-dynamodb";
import type { TaskStatus } from "life-dashboard-shared-types";
import { placeForNew, placeKey, placeNow, sprintAnchorOf } from "life-dashboard-task-rules";

type Item = Record<string, unknown> & { pk: string; sk: string };

const args = process.argv.slice(2);
const argument = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const table = argument("--table");
const today = argument("--today");
const apply = args.includes("--apply");
if (!table || !today || !/^\d{4}-\d{2}-\d{2}$/.test(today)) {
  console.error("Usage: node move.cjs --table <name> --today YYYY-MM-DD [--apply]");
  process.exit(1);
}

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));

async function scanAll(): Promise<Item[]> {
  const items: Item[] = [];
  for await (const page of paginateScan({ client }, { TableName: table })) items.push(...((page.Items ?? []) as Item[]));
  return items;
}

async function main() {
  const items = await scanAll();
  const byKey = new Map(items.map((item) => [`${item.pk}|${item.sk}`, item]));
  const projects = items.filter((item) => item.pk.startsWith("PROJECT#") && item.sk === "METADATA" && typeof item.workspaceId === "string");
  const report: Record<string, Record<string, number>> = {};
  const toDoSentBack: string[] = [];
  let written = 0;

  for (const project of projects) {
    const workspace = byKey.get(`WORKSPACE#${project.workspaceId as string}|METADATA`);
    const days = { anchor: sprintAnchorOf(workspace as { sprintAnchor?: string | null } | undefined), today: today as string };
    const name = `${(workspace?.name as string | undefined) ?? "?"} / ${(project.name as string | undefined) ?? project.pk}`;
    const counts: Record<string, number> = {};
    const tasks = items.filter((item) => item.pk === project.pk && item.sk.startsWith("TASK#") && item.completed !== true && item.place === undefined);
    for (const task of tasks) {
      const status = (task.status as TaskStatus | undefined) ?? "Backlog";
      const fields = { status, deadline: (task.deadline as string | undefined) ?? null, completed: false };
      const moved = placeForNew(fields, days);
      const shown = placeKey(placeNow({ ...fields, place: moved.place }, days));
      counts[shown] = (counts[shown] ?? 0) + 1;
      if (status === "To Do" && shown === "backlog") toDoSentBack.push(`${name}: ${task.name as string} (due ${fields.deadline})`);
      if (!apply) continue;
      await client.send(
        new UpdateCommand({
          TableName: table,
          Key: { pk: task.pk, sk: task.sk },
          UpdateExpression: "SET #place = :place, #status = :status",
          ConditionExpression: "attribute_exists(pk) AND attribute_not_exists(#place)",
          ExpressionAttributeNames: { "#place": "place", "#status": "status" },
          ExpressionAttributeValues: { ":place": moved.place, ":status": moved.status },
        }),
      );
      written += 1;
    }
    if (tasks.length) report[name] = counts;
  }

  console.log(JSON.stringify({ table, today, apply, written, placesByProject: report, toDoSentToBacklog: toDoSentBack }, null, 2));
}

void main();
