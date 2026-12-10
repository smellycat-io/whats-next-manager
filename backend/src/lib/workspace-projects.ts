import { queryByPk, workspacePk } from "../db/client";
import { sortKeys } from "../db/keys";

/** The ids of a Workspace's Projects, from its listing (COLLABORATION.md, Data model). */
export async function workspaceProjectIds(workspaceId: string): Promise<string[]> {
  const listings = await queryByPk(workspacePk(workspaceId), sortKeys.project.prefix);
  return listings.map((listing) => sortKeys.project.idOf(listing));
}
