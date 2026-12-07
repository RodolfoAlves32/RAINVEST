"use client";

import * as React from "react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, AreaChart, Area, LineChart, Line, ReferenceLine } from "recharts";
import { Table2, BarChart3 } from "lucide-react";
import { Card, CardHeader, cn, EmptyState } from "@/components/ui";
import { usePrivacy } from "@/components/providers";
import { formatMoney, formatMoneyCompact } from "@/lib/money";

export interface Series { key: string; label: string; color: string; dashed?: boolean }

type Row = Record<string, string | number | boolean | null | undefined>;

/** Cartão de gráfico com alternância para tabela (os dados também ficam acessíveis sem cor). */
export function ChartCard({ title, description, children, table, action, className, empty }: { title: string; description?: React.ReactNode; children: React.ReactNode; table?: { columns: string[]; rows: (string | number)[][] }; action?: React.ReactNode; className?: string; empty?: boolean }) {
  const [asTable, setAsTable] = React.useState(false);
  return (
    <Card className={cn("flex flex-col min-w-0", className)}>
      <CardHeader title={title} description={description} action={
        <div className="flex items-center gap-1">
          {action}
          {table && !empty && (
            <button onClick={() => setAsTable((v) => !v)} className="p-1.5 rounded-md text-fg-3 hover:text-fg hover:bg-surface-2" aria-label={asTable ? "Ver gráfico" : "Ver tabela"} title={asTable ? "Ver gráfico" : "Ver tabela"}>
              {asTable ? <BarChart3 className="size-4" /> : <Table2 className="size-4" />}
            </button>
          )}
        </div>
      } />
      <div className="px-3 pb-4 flex-1 min-h-0">
        {empty ? <EmptyState title="Sem dados para exibir" description="Os gráficos são gerados a partir dos seus lançamentos." className="py-10" />
          : asTable && table ? <DataTable columns={table.columns} rows={table.rows} /> : children}
      </div>
    </Card>
  );
}

function DataTable({ columns, rows }: { columns: string[]; rows: (string | number)[][] }) {
  return (
    <div className="overflow-auto max-h-80 scroll-thin px-2">
      <table className="w-full text-sm">
        <thead><tr>{columns.map((c, i) => <th key={c} className={cn("py-2 text-xs font-medium text-fg-3 border-b border-border", i ? "text-right" : "text-left")}>{c}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-border/60">{r.map((v, j) => <td key={j} className={cn("py-1.5", j ? "text-right num money-value" : "text-fg-2")}>{v}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function ChartTooltip({ active, payload, label, fmt }: { active?: boolean; payload?: { dataKey?: unknown; color?: string; name?: unknown; value?: unknown }[]; label?: unknown; fmt?: (v: number) => string }) {
  const { hidden } = usePrivacy();
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 shadow-xl text-xs min-w-40">
      <p className="font-medium text-fg mb-1.5">{String(label ?? "")}</p>
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-fg-2"><span className="size-2 rounded-sm" style={{ background: p.color }} />{String(p.name ?? "")}</span>
          <span className={cn("num text-fg font-medium", hidden && "blur-[6px]")}>{fmt ? fmt(Number(p.value)) : formatMoney(Number(p.value))}</span>
        </div>
      ))}
    </div>
  );
}

function Legend({ series }: { series: Series[] }) {
  if (series.length < 2) return null;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 px-2 pb-2 text-xs text-fg-2">
      {series.map((s) => <span key={s.key} className="flex items-center gap-1.5"><span className={cn("h-2 w-3 rounded-sm", s.dashed && "h-0.5")} style={{ background: s.color }} />{s.label}</span>)}
    </div>
  );
}

const axisProps = { stroke: "var(--chart-axis)", fontSize: 11, tickLine: false, axisLine: false } as const;

function useYAxis(formatter?: (v: number) => string) {
  const { hidden } = usePrivacy();
  return { ...axisProps, width: 64, tickFormatter: (v: number) => (hidden ? "•••" : formatter ? formatter(v) : formatMoneyCompact(v)) };
}

export function BarsChart({ data, series, xKey, stacked, height = 260, formatter }: { data: Row[]; series: Series[]; xKey: string; stacked?: boolean; height?: number; formatter?: (v: number) => string }) {
  const y = useYAxis(formatter);
  return (
    <>
      <Legend series={series} />
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey={xKey} {...axisProps} interval="preserveStartEnd" />
          <YAxis {...y} />
          <ReferenceLine y={0} stroke="var(--border-strong)" />
          <Tooltip content={(p: object) => <ChartTooltip {...(p as object)} fmt={formatter} />} cursor={{ fill: "var(--surface-2)" }} />
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} stackId={stacked ? "a" : undefined} maxBarSize={28}
              radius={stacked ? (i === series.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]) : [4, 4, 0, 0]}
              stroke={stacked ? "var(--surface)" : undefined} strokeWidth={stacked ? 2 : 0} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </>
  );
}

export function TrendChart({ data, series, xKey, area = true, height = 260, formatter }: { data: Row[]; series: Series[]; xKey: string; area?: boolean; height?: number; formatter?: (v: number) => string }) {
  const y = useYAxis(formatter);
  const id = React.useId().replace(/:/g, "");
  if (area) {
    return (
      <>
        <Legend series={series} />
        <ResponsiveContainer width="100%" height={height}>
          <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              {series.map((s) => (
                <linearGradient key={s.key} id={`${id}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey={xKey} {...axisProps} interval="preserveStartEnd" minTickGap={16} />
            <YAxis {...y} />
            <Tooltip content={(p: object) => <ChartTooltip {...(p as object)} fmt={formatter} />} cursor={{ stroke: "var(--border-strong)" }} />
            {series.map((s) => (
              <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2} fill={`url(#${id}-${s.key})`} strokeDasharray={s.dashed ? "5 4" : undefined}
                dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)" }} />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </>
    );
  }
  return (
    <>
      <Legend series={series} />
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey={xKey} {...axisProps} interval="preserveStartEnd" minTickGap={16} />
          <YAxis {...y} />
          <ReferenceLine y={0} stroke="var(--border-strong)" />
          <Tooltip content={(p: object) => <ChartTooltip {...(p as object)} fmt={formatter} />} cursor={{ stroke: "var(--border-strong)" }} />
          {series.map((s) => (
            <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? "5 4" : undefined} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)" }} connectNulls />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </>
  );
}

/** Barras horizontais ranqueadas (magnitude por categoria), com rótulos diretos. */
export function RankBars({ items, total, max = 8, color = "var(--chart-1)" }: { items: { label: string; value: number; color?: string; sub?: string }[]; total?: number; max?: number; color?: string }) {
  const sorted = [...items].sort((a, b) => b.value - a.value);
  const shown = sorted.slice(0, max);
  const rest = sorted.slice(max).reduce((s, i) => s + i.value, 0);
  if (rest > 0) shown.push({ label: "Outros", value: rest });
  const top = Math.max(...shown.map((i) => i.value), 1);
  const sum = total ?? sorted.reduce((s, i) => s + i.value, 0);
  return (
    <ul className="space-y-3 px-2 pt-1">
      {shown.map((i) => (
        <li key={i.label} className="group" title={`${i.label}: ${formatMoney(i.value)}`}>
          <div className="flex items-baseline justify-between gap-3 text-[13px] mb-1">
            <span className="flex items-center gap-2 text-fg-2 truncate">{i.color && <span className="size-2 rounded-full shrink-0" style={{ background: i.color }} />}{i.label}</span>
            <span className="flex items-baseline gap-2 shrink-0"><span className="num money-value text-fg font-medium">{formatMoney(i.value)}</span><span className="text-[11px] text-fg-3 num w-10 text-right">{sum ? ((i.value / sum) * 100).toFixed(0) : 0}%</span></span>
          </div>
          <div className="h-1.5 rounded-full bg-surface-3 overflow-hidden">
            <div className="h-full rounded-full transition-[width] duration-500 group-hover:opacity-80" style={{ width: `${(i.value / top) * 100}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export const C = { income: "var(--chart-1)", expense: "var(--chart-2)", third: "var(--chart-3)", fourth: "var(--chart-4)" };
