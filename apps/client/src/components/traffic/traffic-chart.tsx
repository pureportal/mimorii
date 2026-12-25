import { useId } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TrafficReport } from "../../api/client";
import { chartColors, chartTooltipStyle } from "../../lib/chart-theme";
import { Card, CardContent, CardHeader } from "../ui/card";

export interface TrafficChartPoint {
  bucket: string;
  people: number;
  pageviews: number;
}

const axisTick = { fill: chartColors.muted, fontSize: 11 };

export function TrafficChart({
  peopleLabel,
  points,
  granularity,
}: {
  peopleLabel: string;
  points: TrafficChartPoint[];
  granularity: TrafficReport["granularity"];
}) {
  const gradientId = `traffic-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const hourly = granularity === "hour";
  const data = points.map((point) => {
    const date = new Date(point.bucket);
    return {
      ...point,
      label: hourly
        ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        : date.toLocaleDateString([], { month: "short", day: "numeric" }),
      detail: hourly
        ? date.toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })
        : date.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }),
    };
  });
  return (
    <Card>
      <CardHeader>
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm font-semibold">
          <li className="flex items-center gap-2">
            <span aria-hidden className="h-0.5 w-4 rounded-full bg-lavender" />
            {peopleLabel}
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden className="w-4 border-t-2 border-dashed border-coral" />
            Pageviews
          </li>
        </ul>
      </CardHeader>
      <CardContent className="h-72 pl-1 sm:pl-3">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={chartColors.lavender} stopOpacity={0.38} />
                <stop offset="1" stopColor={chartColors.lavender} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={chartColors.grid} strokeDasharray="4 6" vertical={false} />
            <XAxis
              dataKey="label"
              tick={axisTick}
              axisLine={false}
              tickLine={false}
              minTickGap={24}
            />
            <YAxis
              tick={axisTick}
              axisLine={false}
              tickLine={false}
              width={40}
              allowDecimals={false}
            />
            <Tooltip
              contentStyle={chartTooltipStyle}
              labelFormatter={(_, payload) => payload[0]?.payload.detail ?? ""}
              formatter={(value, name) => [
                typeof value === "number" ? value.toLocaleString() : "0",
                name === "people" ? peopleLabel : "Pageviews",
              ]}
            />
            <Area
              type="monotone"
              dataKey="pageviews"
              stroke={chartColors.coral}
              strokeWidth={2}
              strokeDasharray="4 4"
              fill="none"
              isAnimationActive={false}
            />
            <Area
              type="monotone"
              dataKey="people"
              stroke={chartColors.lavender}
              strokeWidth={2}
              fill={`url(#${gradientId})`}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
