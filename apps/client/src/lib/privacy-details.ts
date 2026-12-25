import type { Locale } from "./locale";

export const privacyDetails: Record<Locale, string> = {
  en: "We store the systems you monitor, their measurements, check results, logs and incidents, your teams, status pages and notification settings, and an activity log. Members of your team can see this data depending on their role. Anyone with the link can see status pages and shared dashboards. Checks send this server's IP address to the target. If you turn on push notifications, your browser's push service or Google delivers them.",
  de: "Wir speichern die Systeme, die du überwachst, ihre Messwerte, Prüfergebnisse, Logs und Vorfälle, deine Teams, Statusseiten und Benachrichtigungseinstellungen sowie ein Aktivitätsprotokoll. Mitglieder deines Teams sehen diese Daten je nach Rolle. Statusseiten und geteilte Dashboards sieht jeder, der den Link kennt. Prüfungen senden die IP-Adresse dieses Servers an das Ziel. Wenn du Push-Benachrichtigungen einschaltest, stellt der Push-Dienst deines Browsers oder Google sie zu.",
};
