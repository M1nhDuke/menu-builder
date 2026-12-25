"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Row = { name: string; scans: number };

export function ScanCharts({
  locale,
  labels,
  perDay,
  perTable,
  perLanguage,
}: {
  locale: string;
  labels: { perDay: string; perTable: string; perLanguage: string; scans: string };
  perDay: { day: string; scans: number }[];
  perTable: Row[];
  perLanguage: Row[];
}) {
  const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <div className="flex flex-col gap-8">
      <Chart title={labels.perDay} height={240}>
        <LineChart data={perDay} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" vertical={false} />
          <XAxis dataKey="day" tickFormatter={dayLabel} tick={{ fontSize: 12 }} minTickGap={24} />
          <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
          <Tooltip labelFormatter={(d) => dayLabel(String(d))} formatter={(v) => [v, labels.scans]} />
          <Line type="monotone" dataKey="scans" stroke="#18181b" strokeWidth={2} dot={perDay.length <= 31} />
        </LineChart>
      </Chart>
      <div className="grid gap-8 sm:grid-cols-2">
        <Bars title={labels.perTable} rows={perTable} scansLabel={labels.scans} />
        <Bars title={labels.perLanguage} rows={perLanguage} scansLabel={labels.scans} />
      </div>
    </div>
  );
}

function Bars({ title, rows, scansLabel }: { title: string; rows: Row[]; scansLabel: string }) {
  return (
    <Chart title={title} height={Math.max(120, rows.length * 36 + 24)}>
      <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 8 }}>
        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
        <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 12 }} />
        <Tooltip formatter={(v) => [v, scansLabel]} cursor={{ fill: "#f4f4f5" }} />
        <Bar dataKey="scans" fill="#18181b" radius={[0, 4, 4, 0]} barSize={20} />
      </BarChart>
    </Chart>
  );
}

function Chart({ title, height, children }: { title: string; height: number; children: React.ReactElement }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">{title}</h2>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
    </section>
  );
}
