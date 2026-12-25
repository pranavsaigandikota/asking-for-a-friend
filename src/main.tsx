import "@fontsource-variable/gabarito";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { startReports } from "./report";
import { Safe } from "./Safe";
import "./styles.css";

startReports();
const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL);

createRoot(document.getElementById("root")!).render(
  <Safe
    part="app"
    instead={
      <main className="page narrow">
        <h1>This page broke.</h1>
        <p>
          <a href="/">Start again</a>
        </p>
      </main>
    }
  >
    <ConvexProvider client={convex}>
      <App />
    </ConvexProvider>
  </Safe>,
);
