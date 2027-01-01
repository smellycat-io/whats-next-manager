import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { PREVIEWS, type Preview } from "life-dashboard-shared-types";
import { messageOf } from "life-dashboard-api-client";
import { api } from "../api";
import { Heading } from "../layout/Heading";

export const PREVIEWS_HASH = "#previews";

const PREVIEW_LABELS: Record<Preview, { name: string; about: string }> = {
  budget: { name: "Budget", about: "The Budget page, budget cards on dashboards, task costs and cost questions." },
};

interface PreviewsState {
  on: ReadonlySet<Preview>;
  set: (previews: Preview[]) => Promise<void>;
}

const PreviewsContext = createContext<PreviewsState>({ on: new Set(), set: async () => undefined });

/**
 * Which features still being built this account sees (shared-types
 * PREVIEWS). Until the settings load, and if they can't, everything in
 * preview stays off.
 */
export function PreviewsProvider({ children }: { children: ReactNode }) {
  const [on, setOn] = useState<ReadonlySet<Preview>>(new Set());
  useEffect(() => {
    api.getSettings().then((settings) => setOn(new Set(settings.previews)), () => undefined);
  }, []);
  async function set(previews: Preview[]) {
    setOn(new Set((await api.setPreviews(previews)).previews));
  }
  return <PreviewsContext.Provider value={{ on, set }}>{children}</PreviewsContext.Provider>;
}

/** Whether this account sees a feature still being built. */
export function usePreview(preview: Preview): boolean {
  return useContext(PreviewsContext).on.has(preview);
}

/** The #previews page, linked from nowhere: turns features in preview on or off for this account. */
export function PreviewsPage() {
  const { on, set } = useContext(PreviewsContext);
  const [error, setError] = useState<string | null>(null);

  async function toggle(preview: Preview, turnOn: boolean) {
    try {
      await set(PREVIEWS.filter((each) => (each === preview ? turnOn : on.has(each))));
      setError(null);
    } catch (saveError) {
      setError(`Couldn't save: ${messageOf(saveError)}`);
    }
  }

  return (
    <section className="account" aria-label="Previews">
      <Heading level={1}>Previews</Heading>
      <p className="hint">Features still being built. Only your account sees the ones you turn on, on the web and the phone.</p>
      {error && <p className="status error">{error}</p>}
      <fieldset className="choice-list">
        {PREVIEWS.map((preview) => (
          <label key={preview}>
            <input type="checkbox" checked={on.has(preview)} onChange={(event) => void toggle(preview, event.target.checked)} />
            <span>
              <strong>{PREVIEW_LABELS[preview].name}</strong> <span className="hint">{PREVIEW_LABELS[preview].about}</span>
            </span>
          </label>
        ))}
      </fieldset>
    </section>
  );
}
