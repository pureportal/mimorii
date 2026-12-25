import type { ReactNode } from "react";
import type { TrafficReport } from "../../api/client";
import { countryFlag, countryName, languageName } from "../../lib/traffic";
import { BreakdownList } from "./breakdown-list";

const audienceLists = [
  { key: "countries", title: "Countries", label: countryLabel },
  { key: "devices", title: "Devices", label: deviceLabel },
  { key: "browsers", title: "Browsers", label: String },
  { key: "operatingSystems", title: "Operating systems", label: String },
  { key: "languages", title: "Languages", label: languageName },
] as const satisfies ReadonlyArray<{
  key: keyof TrafficReport;
  title: string;
  label: (value: string) => ReactNode;
}>;

type AudienceKey = (typeof audienceLists)[number]["key"];

export function AudienceBreakdowns<Row extends { value: string }>({
  lists,
  countOf,
  valueLabel,
}: {
  lists: Record<AudienceKey, Row[]>;
  countOf: (row: Row) => number;
  valueLabel: string;
}) {
  return audienceLists.map(({ key, title, label }) => (
    <BreakdownList
      key={key}
      title={title}
      valueLabel={valueLabel}
      items={lists[key].map((row) => ({
        key: row.value,
        label: label(row.value),
        value: countOf(row),
      }))}
    />
  ));
}

function countryLabel(code: string): string {
  return `${countryFlag(code)} ${countryName(code)}`.trim();
}

function deviceLabel(device: string): ReactNode {
  return <span className="capitalize">{device}</span>;
}
