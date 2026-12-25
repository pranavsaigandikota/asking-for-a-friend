import "@fontsource-variable/gabarito";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { Component, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { report, startReports } from "./report";
import "./styles.css";

startReports();
const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL);

class Safe extends Component<{ children: ReactNode }, { broke: boolean }> {
  override state = { broke: false };
  static getDerivedStateFromError() {
    return { broke: true };
  }
  override componentDidCatch(error: unknown) {
    report("page_broke", error);
  }
  override render() {
    if (!this.state.broke) return this.props.children;
    return (
      <main className="page narrow">
        <h1>This page broke.</h1>
        <p>
          <a href="/">Start again</a>
        </p>
      </main>
    );
  }
}

createRoot(document.getElementById("root")!).render(
  <Safe>
    <ConvexProvider client={convex}>
      <App />
    </ConvexProvider>
  </Safe>,
);
