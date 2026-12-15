import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

// Single-series charts: one hue (categorical slot 1), recessive grid and axes, hover tooltip.
const SERIES = "#257de0";
const GRID = "#e5e7eb";
const AXIS = { fontSize: 11, fill: "#64748b" };

const dayTick = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export function TrendArea({ data, dataKey, format, height = 220 }:
  { data: Record<string, unknown>[]; dataKey: string; format: (v: number) => string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={`g-${dataKey}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={SERIES} stopOpacity={0.18} />
            <stop offset="100%" stopColor={SERIES} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="day" tickFormatter={dayTick} tick={AXIS} tickLine={false} axisLine={false} minTickGap={24} />
        <YAxis tickFormatter={(v) => format(Number(v))} tick={AXIS} tickLine={false} axisLine={false} width={64} />
        <Tooltip formatter={(v) => [format(Number(v)), ""]} labelFormatter={(d) => dayTick(String(d))} separator="" />
        <Area type="monotone" dataKey={dataKey} stroke={SERIES} strokeWidth={2} fill={`url(#g-${dataKey})`}
          activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function DailyBars({ data, dataKey, name, height = 180 }: { data: Record<string, unknown>[]; dataKey: string; name: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap={2}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="day" tickFormatter={dayTick} tick={AXIS} tickLine={false} axisLine={false} minTickGap={24} />
        <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} width={32} />
        <Tooltip cursor={{ fill: "#f1f5f9" }} formatter={(v) => [String(v), name]} labelFormatter={(d) => dayTick(String(d))} />
        <Bar dataKey={dataKey} fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={14} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function HorizontalBars({ data, dataKey, nameKey, name }: { data: Record<string, unknown>[]; dataKey: string; nameKey: string; name: string }) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(120, data.length * 30 + 20)}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 24, left: 0, bottom: 0 }} barCategoryGap={4}>
        <CartesianGrid stroke={GRID} horizontal={false} />
        <XAxis type="number" allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} />
        <YAxis type="category" dataKey={nameKey} tick={AXIS} tickLine={false} axisLine={false} width={120} />
        <Tooltip cursor={{ fill: "#f1f5f9" }} formatter={(v) => [String(v), name]} />
        <Bar dataKey={dataKey} fill={SERIES} radius={[0, 4, 4, 0]} maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  );
}
