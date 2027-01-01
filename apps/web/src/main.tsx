import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { messageOf } from "life-dashboard-api-client";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);

// App is imported only once config.json has loaded (config.ts awaits it), so
// a missing or broken config shows a message instead of a blank page.
try {
  const { App } = await import("./App");
  const { startServiceWorker } = await import("./notifications/desktop");
  startServiceWorker();
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
} catch (error) {
  root.render(<p className="status error">The app couldn't start: {messageOf(error)}</p>);
}
