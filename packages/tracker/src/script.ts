import {
  openPrivacySettings,
  setAnalyticsConsent,
  startAnalytics,
  track,
} from "@pureportal/analytics";
import { showHeatmap } from "./heatmap";

const heatmapToken = /(?:^#|&)mimorii-heatmap=([^&]+)/;

declare global {
  interface Window {
    mimorii: {
      track: typeof track;
      consent: typeof setAnalyticsConsent;
      settings: typeof openPrivacySettings;
    };
  }
}

const script = document.currentScript;

if (script instanceof HTMLScriptElement && script.dataset.site) {
  const { site, name, privacy, consent } = script.dataset;
  const url = script.src.replace(/\/script\.js(?:[?#].*)?$/, "");
  const token = heatmapToken.exec(location.hash)?.[1];
  window.mimorii = { track, consent: setAnalyticsConsent, settings: openPrivacySettings };
  whenParsed(() => {
    if (token) {
      showHeatmap(url, decodeURIComponent(token));
      return;
    }
    startAnalytics(
      { provider: "mimorii", url, site: site! },
      {
        name: name || location.hostname.replace(/^www\./, ""),
        privacyUrl: privacy,
        notice: consent === "ask",
        anonymous: consent === undefined,
      }
    );
  });
}

function whenParsed(run: () => void): void {
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", run, { once: true });
  else run();
}
