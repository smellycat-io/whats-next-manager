/**
 * What to save when the person leaves a task's name or description box:
 * the trimmed text when it changed, undefined when there's nothing to save.
 * A name can't be blank; a blank description clears it (null).
 */
export function changedText(draft: string, current: string | null, required: boolean): string | null | undefined {
  const trimmed = draft.trim();
  if (!trimmed) return required || current === null ? undefined : null;
  return trimmed === (current ?? "") ? undefined : trimmed;
}
