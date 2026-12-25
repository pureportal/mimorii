import type { TrafficDevice, TrafficHeatmapOverlay } from "@mimorii/contracts";

type Points = TrafficHeatmapOverlay["points"];

const maximumCanvasHeight = 32_000;
const canvasStyle =
  "position:absolute;left:0;top:0;pointer-events:none;z-index:2147483646;max-width:none";
const barStyle =
  "position:fixed;right:16px;bottom:16px;z-index:2147483647;background:#1e1b2e;color:#fff;font:600 13px system-ui,sans-serif;padding:10px 14px;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.25)";
const closeStyle =
  "margin-left:12px;background:none;border:0;color:inherit;font:inherit;cursor:pointer";

export function showHeatmap(url: string, token: string): void {
  const resizing = new AbortController();
  const canvas = document.createElement("canvas");
  const bar = document.createElement("div");
  const close = document.createElement("button");
  canvas.style.cssText = canvasStyle;
  bar.style.cssText = barStyle;
  close.style.cssText = closeStyle;
  close.textContent = "×";
  close.ariaLabel = "Close heatmap";
  close.addEventListener("click", () => {
    resizing.abort();
    canvas.remove();
    bar.remove();
    history.replaceState(null, "", location.pathname + location.search);
  });
  const showStatus = (text: string) => bar.replaceChildren(text, close);

  const load = async () => {
    const query = new URLSearchParams({ token, path: location.pathname, device: device() });
    try {
      const response = await fetch(`${url}/heatmap?${query}`);
      if (!response.ok) {
        showStatus("Heatmap link expired");
        return;
      }
      const { points } = (await response.json()) as TrafficHeatmapOverlay;
      const clicks = points.reduce((sum, point) => sum + point.clicks, 0);
      showStatus(`${clicks.toLocaleString()} clicks · ${device()}`);
      draw(canvas, points);
    } catch {
      showStatus("Heatmap could not be loaded");
    }
  };

  let resizeTimer = 0;
  addEventListener(
    "resize",
    () => {
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => void load(), 300);
    },
    { signal: resizing.signal }
  );
  showStatus("Loading heatmap…");
  document.body.append(canvas, bar);
  void load();
}

function device(): TrafficDevice {
  if (innerWidth < 768) return "mobile";
  return innerWidth < 1_024 ? "tablet" : "desktop";
}

function draw(canvas: HTMLCanvasElement, points: Points): void {
  canvas.width = document.documentElement.scrollWidth;
  canvas.height = Math.min(document.documentElement.scrollHeight, maximumCanvasHeight);
  const context = canvas.getContext("2d");
  if (!context) return;
  const maximum = Math.max(1, ...points.map((point) => point.clicks));
  for (const point of points) {
    const element = document.querySelector(point.selector);
    if (!element) continue;
    const rect = element.getBoundingClientRect();
    const x = rect.left + scrollX + (point.x / 1000) * rect.width;
    const y = rect.top + scrollY + (point.y / 1000) * rect.height;
    const weight = point.clicks / maximum;
    const radius = 18 + 22 * weight;
    const color = point.rageClicks ? "239,68,68" : "249,115,22";
    const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, `rgba(${color},${0.35 + 0.5 * weight})`);
    gradient.addColorStop(1, `rgba(${color},0)`);
    context.fillStyle = gradient;
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
}
