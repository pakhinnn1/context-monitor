import { createRoot } from "react-dom/client";
import "./styles.css";
import { App } from "./App.tsx";
import { TooltipProvider } from "./components/ui/tooltip.tsx";

const rootEl = document.getElementById("app");
if (rootEl) {
  createRoot(rootEl).render(
    <TooltipProvider delay={200} closeDelay={100}>
      <App />
    </TooltipProvider>,
  );
}
