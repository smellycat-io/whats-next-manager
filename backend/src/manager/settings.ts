import { getItem, queryByPk, updateItem } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest, notFound } from "../http/errors";
import type { Space } from "../lib/spaces";

/**
 * Which model answers a space's manager chats (AI-MANAGER.md, Choosing the
 * model): Ollama on its owner's Mac, through the agent worker, or Claude in AWS.
 */
export type ManagerEngine = "ollama" | "claude";
export const MANAGER_ENGINES: readonly ManagerEngine[] = ["claude", "ollama"];
/** Answers anyone, any time, in seconds; Ollama is for an owner who wants a space kept on their own Mac. */
export const DEFAULT_ENGINE: ManagerEngine = "claude";

export interface ManagerSettings {
  engine: ManagerEngine;
  /** Whose Mac answers when the engine is Ollama: a personal space's owner, or the shared space's owner who chose it. */
  answeredBy: string | null;
}

/** Who answers a shared space until an owner chooses the model: its creator while they're an owner, or else any owner. */
async function defaultAnswerer(space: Space, creator: unknown): Promise<string | null> {
  const owners = (await queryByPk(space.pk, sortKeys.member.prefix)).filter((member) => member.role === "owner").map((member) => sortKeys.member.idOf(member));
  return owners.find((owner) => owner === creator) ?? owners[0] ?? null;
}

export async function managerSettings(space: Space): Promise<ManagerSettings> {
  const record = await getItem(space.pk, space.recordSk);
  return {
    engine: (record?.managerEngine as ManagerEngine | undefined) ?? DEFAULT_ENGINE,
    answeredBy: space.ownerId ?? (record?.managerAnsweredBy as string | undefined) ?? (await defaultAnswerer(space, record?.createdBy)),
  };
}

/** Chooses the space's model; on a shared space, Ollama means the chooser's Mac answers everyone. */
export async function setManagerEngine(space: Space, engine: unknown, userId: string): Promise<ManagerSettings> {
  if (!MANAGER_ENGINES.includes(engine as ManagerEngine)) throw badRequest(`engine must be one of: ${MANAGER_ENGINES.join(", ")}`);
  const updated = await updateItem(space.pk, space.recordSk, { managerEngine: engine, managerAnsweredBy: space.ownerId ? null : userId });
  if (!updated) throw notFound("Space");
  return managerSettings(space);
}
