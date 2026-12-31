import { type ProjectMember, type Task, can } from "life-dashboard-shared-types";
import type { TaskDirectory } from "./directory";
import { memberName } from "./members";

/**
 * A shared task's people (COLLABORATION.md, Task people): one Lead who
 * sees it through (`assignedToUserId`) and a list of others Involved
 * (`involvedUserIds`). Someone invited who hasn't joined yet takes part as
 * `invite:<email>` until they join.
 */

const INVITED = "invite:";

/** How a task names someone invited by email who hasn't joined yet. */
export function invitedPersonId(email: string): string {
  return `${INVITED}${email.toLowerCase()}`;
}

/** How everyone sees someone invited who hasn't joined yet, in pickers and chips: their email, tagged Invited. */
export function invitedLabel(email: string): string {
  return `${email} · Invited`;
}

/** A Project's person as the pickers list them: by name, or someone invited by their email, tagged Invited. */
export function personLabel(person: ProjectMember): string {
  return person.pending && person.email ? invitedLabel(person.email) : memberName(person);
}

/** The email of someone invited who hasn't joined yet, or null for anyone else. */
export function invitedEmail(personId: string): string | null {
  return personId.startsWith(INVITED) ? personId.slice(INVITED.length) : null;
}

/** Whether this person is the task's Lead; a personal task, and an unassigned shared one, have none. */
export function isLead(task: Pick<Task, "assignedToUserId">, userId: string | null): boolean {
  return userId !== null && task.assignedToUserId === userId;
}

/** Whether this person is Involved in the task, besides its Lead. */
export function isInvolved(task: Pick<Task, "involvedUserIds">, userId: string | null): boolean {
  return userId !== null && (task.involvedUserIds ?? []).includes(userId);
}

/** Everyone who hears about a task: its Lead, then those Involved. */
export function taskPeopleIds(task: Pick<Task, "assignedToUserId" | "involvedUserIds">): string[] {
  return [...(task.assignedToUserId ? [task.assignedToUserId] : []), ...(task.involvedUserIds ?? [])];
}

/**
 * What's wrong with a Lead and Involved list together, or null: someone
 * can't be both, or Involved twice.
 */
export function taskPeopleProblem(leadId: string | null, involvedIds: string[]): string | null {
  if (leadId !== null && involvedIds.includes(leadId)) return "Someone can't be both the Lead and Involved";
  if (new Set(involvedIds).size !== involvedIds.length) return "Someone is Involved twice";
  return null;
}

/** Whether someone can lead tasks on a Project, or be its backup person: they can edit its tasks. */
export function canLead(person: Pick<ProjectMember, "role">): boolean {
  return person.role !== "none" && can(person.role, "tasks", "edit");
}

/** Who can lead a task: someone on its Project who can take tasks, and isn't already Involved. */
export function leadChoices(people: ProjectMember[], involvedIds: string[]): ProjectMember[] {
  return people.filter((person) => canLead(person) && !involvedIds.includes(person.userId));
}

/** The open tasks someone is Involved in but doesn't lead: My tasks' own section (COLLABORATION.md, Task people). */
export function involvedTasks(tasks: Task[], userId: string | null): Task[] {
  return tasks.filter((task) => !task.completed && isInvolved(task, userId));
}

/** Who can be added as Involved: anyone with access to its Project who isn't its Lead or Involved already. */
export function involvedChoices(people: ProjectMember[], leadId: string | null, involvedIds: string[]): ProjectMember[] {
  return people.filter((person) => person.role !== "none" && person.userId !== leadId && !involvedIds.includes(person.userId));
}

/** One of a task's people, as the apps show them in its chips. */
export interface TaskPerson {
  userId: string;
  name: string;
  initial: string;
  lead: boolean;
  /** Invited and not joined yet. */
  pending: boolean;
}

/** A person by name, as the chips show them: an invited one by email, marked invited. */
function personOf(userId: string, people: ProjectMember[], lead: boolean): TaskPerson {
  const email = invitedEmail(userId);
  const member = people.find((person) => person.userId === userId);
  const name = email ? invitedLabel(email) : member ? memberName(member) : "Someone";
  return { userId, name, initial: name.charAt(0).toUpperCase(), lead, pending: email !== null };
}

/** The chip a shared task with no Lead shows in the Lead's place. */
export const NO_LEAD: TaskPerson = { userId: "", name: "No Lead yet", initial: "–", lead: true, pending: false };

/**
 * A shared task's people as chips, the Lead first, or NO_LEAD in its
 * place; null on a personal task, which has none.
 */
export function taskPeople(task: Task, directory: TaskDirectory): TaskPerson[] | null {
  const project = directory.sharedProjectOf(task);
  if (!project) return null;
  const people = directory.membersOf(project.id);
  return [
    task.assignedToUserId ? personOf(task.assignedToUserId, people, true) : NO_LEAD,
    ...(task.involvedUserIds ?? []).map((userId) => personOf(userId, people, false)),
  ];
}
