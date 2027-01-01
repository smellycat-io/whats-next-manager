import { invitedEmail, invitedLabel } from "life-dashboard-task-rules";
import { TableItem, getItem, userPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { hiddenDocuments } from "../lib/desk-access";
import { driveItems, toDriveItem } from "../lib/drive";
import { listMembers, listProjectPeople } from "../lib/members";
import { workspaceScope } from "../lib/scopes";
import type { Space } from "../lib/spaces";
import { spaceTasks, workspaceProjects } from "../lib/space-tasks";
import { areaReach, reachSection } from "./area";
import type { DeskRef } from "./desk";
import { homeContext } from "./home";

/** Enough to keep the context small however big a space gets; the manager reads documents on demand. */
const MAX_OUTLINE_ITEMS = 300;
const MAX_TASKS = 200;

export interface Person {
  userId: string;
  email: string | null;
}

/** What the manager knows about its space before it opens any document. */
export interface SpaceContext {
  name: string;
  /** The space's people, for a shared space; empty for a personal one. */
  people: Person[];
  /** A Workspace's Projects, which its tasks go into; empty otherwise. */
  projects: { id: string; name: string }[];
  /** The Markdown block given to the model. */
  text: string;
  /** In a desk's chat, its desk (DESKS.md). */
  desk?: DeskRef;
  /** Documents hidden from the chat's readers: desks' folders some of them aren't on (desk-access.ts). */
  hiddenDocuments?: ReadonlySet<string>;
}

/** Whether the manager may read or touch a document, given who reads its answers. */
export const seesDocument = (context: SpaceContext, documentId: string) => !context.hiddenDocuments?.has(documentId);

export async function nameOf(space: Space): Promise<string> {
  if (space.kind === "home") return "Home";
  if (space.ownerId) {
    const sortKey = space.kind === "area" ? sortKeys.area : sortKeys.project;
    return ((await getItem(userPk(space.ownerId), sortKey.for(space.id)))?.name as string | undefined) ?? "(deleted)";
  }
  return ((await getItem(space.pk, METADATA_SK))?.name as string | undefined) ?? "(deleted)";
}

/**
 * A task's people as the manager reads them (COLLABORATION.md, Task
 * people): "Lead sam@example.com, involved me@example.com", with someone
 * invited by email marked invited; null when it has none.
 */
export function taskPeopleWords(task: TableItem, emailOf: (userId: string) => string | undefined): string | null {
  const named = (userId: string) => {
    const invited = invitedEmail(userId);
    return invited ? invitedLabel(invited) : (emailOf(userId) ?? "someone");
  };
  const involved = (task.involvedUserIds as string[] | undefined) ?? [];
  const parts = [task.assignedToUserId && `Lead ${named(task.assignedToUserId as string)}`, involved.length && `involved ${involved.map(named).join(", ")}`].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

function taskLine({ task, project }: { task: TableItem; project?: string }, people: Person[]): string {
  const details = [
    task.status as string,
    task.deadline && `due ${task.deadline}`,
    task.importance && `priority ${task.importance} of 10`,
    taskPeopleWords(task, (userId) => people.find((person) => person.userId === userId)?.email ?? undefined),
    project && `in ${project}`,
    `id ${sortKeys.task.idOf(task)}`,
  ].filter(Boolean);
  return `- ${task.name} (${details.join(", ")})`;
}

function sizeLabel(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** The Drive as an indented outline, folders first, each with the id read_document takes. */
async function outlineOf(space: Space, hidden: ReadonlySet<string>): Promise<string[]> {
  const items = (await driveItems(space.drive))
    .map((item) => toDriveItem(space.drive, item))
    .filter((item) => item.uploadState !== "uploading" && !hidden.has(item.id));
  const lines: string[] = [];
  const walk = (parentId: string | null, depth: number) => {
    const children = items
      .filter((item) => item.parentId === parentId)
      .sort((a, b) => Number(b.kind === "folder") - Number(a.kind === "folder") || a.name.localeCompare(b.name));
    for (const item of children) {
      if (lines.length >= MAX_OUTLINE_ITEMS) return;
      const about = item.kind === "folder" ? "folder" : item.kind === "note" ? `note, edited ${item.updatedAt.slice(0, 10)}` : `${item.mimeType}, ${sizeLabel(item.size ?? 0)}, added ${item.createdAt.slice(0, 10)}`;
      lines.push(`${"  ".repeat(depth)}- ${item.name} [${about}] id: ${item.id}`);
      if (item.kind === "folder") walk(item.id, depth + 1);
    }
  };
  walk(null, 0);
  if (items.length > lines.length) lines.push(`(${items.length - lines.length} more not listed; search_documents finds them)`);
  return lines;
}

/**
 * `readers` are who'll see what the manager says: the person asking, or
 * everyone in a chat. In a Workspace it draws only on the Projects all of
 * them reach, as someone may be limited to some (COLLABORATION.md).
 */
export async function spaceContext(space: Space, today: string, readers: readonly string[]): Promise<SpaceContext> {
  const name = await nameOf(space);
  const people: Person[] =
    space.ownerId === null
      ? (space.kind === "project" ? await listProjectPeople(space.id) : await listMembers(workspaceScope(space.id))).map(({ userId, email }) => ({ userId, email: email as string | null }))
      : [];
  const projects = space.kind === "workspace" ? await workspaceProjects(space.id, readers) : [];
  const hidden = await hiddenDocuments(space, readers);

  const tasks = (await spaceTasks(space, projects, today)).filter(({ task }) => !task.completed);
  const kindLabel = { area: "life Area", project: space.ownerId ? "personal project" : "shared Project", workspace: "Workspace", home: "person's own" }[space.kind];
  const sections = [
    `Today is ${today}. This is the ${kindLabel} "${name}".`,
    "## Documents",
    ...((await outlineOf(space, hidden)).join("\n") || "None yet.").split("\n"),
    `## Open tasks (${tasks.length})`,
    ...(tasks.length ? tasks.slice(0, MAX_TASKS).map((entry) => taskLine(entry, people)) : ["None."]),
  ];
  if (people.length) sections.push("## People", ...people.map((person) => `- ${person.email ?? person.userId}`));
  if (projects.length) sections.push("## Projects (a new task goes into one of these)", ...projects.map((project) => `- ${project.name} id: ${project.id}`));
  if (space.kind === "home") return homeContext(space, { name, people, projects }, sections);
  if (space.kind === "area") sections.push(...reachSection(await areaReach(space.ownerId as string, space.id)));
  return { name, people, projects, text: sections.join("\n"), hiddenDocuments: hidden };
}
