import { type TableItem, createItem, getItem, updateItem } from "../db/client";
import { conflict } from "../http/errors";

/** Tries before giving up when others keep changing the same order. */
const ORDER_TRIES = 5;

/**
 * Rewrites a shared order (an epic's tasks, a Project place's tasks) from
 * the one saved now. The write holds only if nobody changed the item since
 * it was read (its updatedAt), and is tried again otherwise, so overlapping
 * changes don't drop anything. With `create`, a missing item is made from
 * it; without, a missing one gives undefined.
 */
export async function changeSavedOrder(
  key: { pk: string; sk: string },
  field: string,
  next: (ids: string[]) => string[],
  create?: Record<string, unknown>,
): Promise<TableItem | undefined> {
  for (let attempt = 0; attempt < ORDER_TRIES; attempt += 1) {
    const item = await getItem(key.pk, key.sk);
    const updatedAt = new Date().toISOString();
    if (!item) {
      if (!create) return undefined;
      const made = { ...key, ...create, [field]: next([]), updatedAt };
      if (await createItem(made)) return made;
      continue;
    }
    const saved = await updateItem(key.pk, key.sk, { [field]: next((item[field] as string[] | undefined) ?? []), updatedAt }, { updatedAt: item.updatedAt });
    if (saved) return saved;
  }
  throw conflict("Others are changing this order right now; try again");
}
