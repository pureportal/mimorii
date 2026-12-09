import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "./view.css";

export function mount(view: ReactNode): void {
  const root = document.getElementById("root");
  if (!root) throw new Error("The view root element is missing");
  createRoot(root).render(view);
}
