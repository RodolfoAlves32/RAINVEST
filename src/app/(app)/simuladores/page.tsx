"use client";

import * as React from "react";
import { useFinance } from "@/components/providers";
import { PageHeader, Card, Field, Input, Select, Money, Stat, Badge, cn } from "@/components/ui";
import { MoneyInput } from "@/components/forms/fields";
import { ChartCard, TrendChart, C } from "@/components/charts";
import { annualToMonthly, compoundGrowth, effectiveMonthlyRate, financialIndependence, fixedIncome, inflationImpact, monthlyToAnnual, monthsToTarget, netWorthProjection, requiredMonthly } from "@/lib/finance/simulators";
import { buildSchedule, simulateExtraAmortization, SYSTEM_LABEL } from "@/lib/finance/debts";
import { formatMoney, formatPercent } from "@/lib/money";
import { addMonths, addMonthsToKey } from "@/lib/dates";

const SIMS = {
  compound: "Juros compostos",
  contributions: "Aportes mensais e objetivo",
  emergency: "Reserva de emergência",
  financing: "Financiamento (Price × SAC)",
  loan: "Empréstimo e custo efetivo",
  fi: "Independência financeira",
  fixed: "Renda fixa",
  prepay: "Antecipação de dívidas",
  networth: "Projeção patrimonial",
  inflation: "Inflação e poder de compra",
} as const;
type SimId = keyof typeof SIMS;

function Num({ label, value, onChange, suffix, step = "0.01", hint }: { label: string; value: number; onChange: (v: number) => void; suffix?: string; step?: string; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      <div className="relative">
        <Input type="number" inputMode="decimal" step={step} value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))} className={cn("num", suffix && "pr-14")} />
        {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-fg-3">{suffix}</span>}
      </div>
    </Field>
  );
}
function Cash({ label, value, onChange, hint }: { label: string; value: number; onChange: (v: number) => void; hint?: string }) {
  return <Field label={label} hint={hint}><MoneyInput value={value} onChange={(v) => onChange(v ?? 0)} /></Field>;
}
function Inputs({ children }: { children: React.ReactNode }) {
  return <Card className="p-4 h-fit"><div className="space-y-4">{children}</div><p className="text-[11px] text-fg-3 mt-4">Taxas e premissas são informadas por você. Simulações não são garantia de retorno.</p></Card>;
}
function Results({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-3 grid-cols-2 xl:grid-cols-4 mb-4">{children}</div>;
}
function YearTable({ rows, cols }: { rows: (string | number)[][]; cols: string[] }) {
  return (
    <Card className="overflow-hidden mt-4">
      <div className="overflow-auto max-h-80 scroll-thin">
        <table className="w-full text-sm"><thead className="sticky top-0 bg-surface"><tr className="border-b border-border">{cols.map((c, i) => <th key={c} className={cn("py-2 px-3 text-xs font-medium text-fg-3", i ? "text-right" : "text-left")}>{c}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-border/60">{r.map((v, j) => <td key={j} className={cn("py-1.5 px-3", j ? "text-right num money-value" : "")}>{typeof v === "number" && j ? formatMoney(v) : v}</td>)}</tr>)}</tbody></table>
      </div>
    </Card>
  );
}

export default function SimulatorsPage() {
  const [sim, setSim] = React.useState<SimId>("compound");
  return (
    <>
      <PageHeader title="Simuladores financeiros" description="Cálculos com valores em centavos, distinguindo aportes, rendimentos, impostos estimados e valor final." />
      <div className="mb-4 sm:hidden"><Select value={sim} onChange={(e) => setSim(e.target.value as SimId)}>{(Object.keys(SIMS) as SimId[]).map((k) => <option key={k} value={k}>{SIMS[k]}</option>)}</Select></div>
      <div className="hidden sm:flex flex-wrap gap-1.5 mb-5">
        {(Object.keys(SIMS) as SimId[]).map((k) => <button key={k} onClick={() => setSim(k)} className={cn("h-8 px-3 rounded-lg text-[13px] border", sim === k ? "bg-brand-soft border-brand/40 text-fg font-medium" : "border-border text-fg-2 hover:bg-surface-2")}>{SIMS[k]}</button>)}
      </div>
      <div key={sim} className="page-enter">
        {sim === "compound" && <Compound />}
        {sim === "contributions" && <Contributions />}
        {sim === "emergency" && <Emergency />}
        {sim === "financing" && <Financing />}
        {sim === "loan" && <Loan />}
        {sim === "fi" && <FI />}
        {sim === "fixed" && <FixedIncomeSim />}
        {sim === "prepay" && <Prepay />}
        {sim === "networth" && <NetWorth />}
        {sim === "inflation" && <Inflation />}
      </div>
    </>
  );
}

const layout = "grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]";

function Compound() {
  const [p, setP] = React.useState(1_000_000), [m, setM] = React.useState(100_000), [r, setR] = React.useState(10), [y, setY] = React.useState(10);
  const rows = compoundGrowth(p, m, annualToMonthly(r), Math.min(y, 100) * 12);
  const last = rows[rows.length - 1];
  const yearly = rows.filter((x) => x.month % 12 === 0);
  return (
    <div className={layout}>
      <Inputs><Cash label="Valor inicial" value={p} onChange={setP} /><Cash label="Aporte mensal" value={m} onChange={setM} /><Num label="Taxa de juros anual" value={r} onChange={setR} suffix="% a.a." hint={`Equivale a ${formatPercent(annualToMonthly(r), 3)} a.m.`} /><Num label="Prazo" value={y} onChange={setY} suffix="anos" step="1" /></Inputs>
      <div className="min-w-0">
        <Results><Stat label="Total aportado" value={<Money value={last.contributed} />} /><Stat label="Rendimentos (bruto)" value={<Money value={last.interest} className="text-positive" />} /><Stat label="Valor final" value={<Money value={last.balance} />} /><Stat label="Rendimento / aporte" value={<span className="num">{formatPercent((last.interest / Math.max(last.contributed, 1)) * 100)}</span>} /></Results>
        <ChartCard title="Evolução" table={{ columns: ["Ano", "Aportado", "Rendimentos", "Saldo"], rows: yearly.map((x) => [x.month / 12, formatMoney(x.contributed), formatMoney(x.interest), formatMoney(x.balance)]) }}>
          <TrendChart data={yearly.map((x) => ({ a: `${x.month / 12}a`, aportado: x.contributed, saldo: x.balance }))} xKey="a" series={[{ key: "saldo", label: "Saldo", color: C.income }, { key: "aportado", label: "Aportado", color: C.third, dashed: true }]} />
        </ChartCard>
        <YearTable cols={["Ano", "Aportado", "Rendimentos", "Saldo"]} rows={yearly.map((x) => [`${x.month / 12}`, x.contributed, x.interest, x.balance])} />
        <p className="text-xs text-fg-3 mt-2">Valores brutos, sem impostos. Para IR estimado, use o simulador de Renda fixa.</p>
      </div>
    </div>
  );
}

function Contributions() {
  const [p, setP] = React.useState(500_000), [m, setM] = React.useState(150_000), [r, setR] = React.useState(10), [g, setG] = React.useState(0), [target, setTarget] = React.useState(50_000_000), [y, setY] = React.useState(15);
  const mr = annualToMonthly(r);
  const months = monthsToTarget(p, m, mr, target);
  const need = requiredMonthly(p, target, mr, y * 12);
  const rows = compoundGrowth(p, m, mr, Math.min(y, 100) * 12, annualToMonthly(g));
  const last = rows[rows.length - 1];
  return (
    <div className={layout}>
      <Inputs><Cash label="Valor inicial" value={p} onChange={setP} /><Cash label="Aporte mensal" value={m} onChange={setM} /><Num label="Reajuste anual dos aportes" value={g} onChange={setG} suffix="% a.a." /><Num label="Rentabilidade anual" value={r} onChange={setR} suffix="% a.a." /><Cash label="Objetivo" value={target} onChange={setTarget} /><Num label="Prazo desejado" value={y} onChange={setY} suffix="anos" step="1" /></Inputs>
      <div className="min-w-0">
        <Results>
          <Stat label="Valor no prazo" value={<Money value={last.balance} />} sub={`Aportado ${formatMoney(last.contributed)}`} />
          <Stat label="Rendimentos" value={<Money value={last.interest} className="text-positive" />} />
          <Stat label="Tempo até o objetivo" value={<span className="num">{months === null ? "> 100 anos" : `${Math.floor(months / 12)}a ${months % 12}m`}</span>} sub="Com o aporte atual (sem reajuste)" />
          <Stat label="Aporte necessário" value={<Money value={need} />} sub={`Para atingir em ${y} anos`} />
        </Results>
        <ChartCard title="Evolução até o prazo" table={{ columns: ["Ano", "Aportado", "Saldo"], rows: rows.filter((x) => x.month % 12 === 0).map((x) => [x.month / 12, formatMoney(x.contributed), formatMoney(x.balance)]) }}>
          <TrendChart data={rows.filter((x) => x.month % 12 === 0).map((x) => ({ a: `${x.month / 12}a`, saldo: x.balance, aportado: x.contributed, objetivo: target }))} xKey="a" series={[{ key: "saldo", label: "Saldo", color: C.income }, { key: "aportado", label: "Aportado", color: C.third, dashed: true }, { key: "objetivo", label: "Objetivo", color: C.fourth, dashed: true }]} area={false} />
        </ChartCard>
      </div>
    </div>
  );
}

function Emergency() {
  const { engine, data } = useFinance();
  const avgEssential = Math.round([1, 2, 3].map((i) => engine.monthStats(addMonthsToKey(engine.currentMonth, -i))).reduce((sum, x) => sum + (x.essential || x.fixed), 0) / 3);
  const [cost, setCost] = React.useState(avgEssential || 500_000), [months, setMonths] = React.useState(data.user.settings.emergencyMonths || 6), [cur, setCur] = React.useState(Math.max(engine.totalBalance, 0)), [m, setM] = React.useState(100_000), [r, setR] = React.useState(10);
  const target = cost * months;
  const t = monthsToTarget(cur, m, annualToMonthly(r), target);
  const rows = compoundGrowth(cur, m, annualToMonthly(r), Math.min(t ?? 120, 240));
  return (
    <div className={layout}>
      <Inputs><Cash label="Custo mensal essencial" value={cost} onChange={setCost} hint={avgEssential ? `Média dos últimos 3 meses: ${formatMoney(avgEssential)}` : undefined} /><Num label="Meses de cobertura" value={months} onChange={setMonths} step="1" /><Cash label="Reserva atual" value={cur} onChange={setCur} /><Cash label="Aporte mensal" value={m} onChange={setM} /><Num label="Rentabilidade anual" value={r} onChange={setR} suffix="% a.a." /></Inputs>
      <div className="min-w-0">
        <Results><Stat label="Reserva ideal" value={<Money value={target} />} /><Stat label="Falta" value={<Money value={Math.max(target - cur, 0)} />} /><Stat label="Cobertura atual" value={<span className="num">{cost ? (cur / cost).toFixed(1) : "—"} meses</span>} /><Stat label="Tempo para completar" value={<span className="num">{t === null ? "—" : t === 0 ? "Concluída" : `${t} meses`}</span>} /></Results>
        <ChartCard title="Construção da reserva" table={{ columns: ["Mês", "Saldo"], rows: rows.map((x) => [x.month, formatMoney(x.balance)]) }}>
          <TrendChart data={rows.map((x) => ({ m: String(x.month), reserva: x.balance, meta: target }))} xKey="m" series={[{ key: "reserva", label: "Reserva", color: C.income }, { key: "meta", label: "Meta", color: C.fourth, dashed: true }]} area={false} />
        </ChartCard>
      </div>
    </div>
  );
}

function Financing() {
  const { engine } = useFinance();
  const [v, setV] = React.useState(30_000_000), [down, setDown] = React.useState(6_000_000), [r, setR] = React.useState(11), [n, setN] = React.useState(360);
  const principal = Math.max(v - down, 0);
  const mr = annualToMonthly(r);
  const nn = Math.min(Math.max(Math.round(n), 1), 600);
  const price = principal ? buildSchedule(principal, mr, nn, "price", engine.today) : [];
  const sac = principal ? buildSchedule(principal, mr, nn, "sac", engine.today) : [];
  const sum = (s: typeof price, k: "amount" | "interest") => s.reduce((a, x) => a + x[k], 0);
  const step = Math.max(Math.floor(nn / 40), 1);
  return (
    <div className={layout}>
      <Inputs><Cash label="Valor do bem" value={v} onChange={setV} /><Cash label="Entrada" value={down} onChange={setDown} /><Num label="Taxa de juros anual" value={r} onChange={setR} suffix="% a.a." hint={`${formatPercent(mr, 4)} a.m.`} /><Num label="Prazo" value={n} onChange={setN} suffix="meses" step="1" /></Inputs>
      <div className="min-w-0">
        <div className="grid gap-4 md:grid-cols-2 mb-4">
          {[["price", price], ["sac", sac]].map(([k, s]) => {
            const sched = s as typeof price;
            return (
              <Card key={k as string} className="p-4">
                <p className="font-medium mb-3">{SYSTEM_LABEL[k as "price" | "sac"]}</p>
                {sched.length ? <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div><dt className="text-xs text-fg-3">1ª parcela</dt><dd><Money value={sched[0].amount} /></dd></div>
                  <div><dt className="text-xs text-fg-3">Última parcela</dt><dd><Money value={sched[sched.length - 1].amount} /></dd></div>
                  <div><dt className="text-xs text-fg-3">Juros totais</dt><dd><Money value={sum(sched, "interest")} className="text-negative" /></dd></div>
                  <div><dt className="text-xs text-fg-3">Total pago</dt><dd><Money value={sum(sched, "amount") + down} /></dd></div>
                </dl> : <p className="text-sm text-fg-3">Informe os valores.</p>}
              </Card>
            );
          })}
        </div>
        <ChartCard title="Valor da parcela ao longo do tempo" table={{ columns: ["Parcela", "Price", "SAC"], rows: price.filter((_, i) => i % step === 0).map((x, i) => [x.number, formatMoney(x.amount), formatMoney(sac[i * step]?.amount ?? 0)]) }}>
          <TrendChart data={price.filter((_, i) => i % step === 0).map((x, i) => ({ n: String(x.number), price: x.amount, sac: sac[i * step]?.amount ?? null }))} xKey="n" area={false} series={[{ key: "price", label: "Price", color: C.fourth }, { key: "sac", label: "SAC", color: C.expense }]} />
        </ChartCard>
        <p className="text-xs text-fg-3 mt-2">Não inclui seguros (MIP/DFI), taxas administrativas ou correção monetária (TR/IPCA). Fórmulas: Price PMT = P·i/(1−(1+i)^−n); SAC amortização = P/n.</p>
      </div>
    </div>
  );
}

function Loan() {
  const { engine } = useFinance();
  const [v, setV] = React.useState(1_000_000), [r, setR] = React.useState(2.5), [n, setN] = React.useState(24), [fees, setFees] = React.useState(30_000);
  const nn = Math.min(Math.max(Math.round(n), 1), 600);
  const s = v ? buildSchedule(v, r, nn, "price", engine.today) : [];
  const total = s.reduce((a, x) => a + x.amount, 0);
  const cet = s.length ? effectiveMonthlyRate(Math.max(v - fees, 1), s.map((x) => x.amount)) : 0;
  return (
    <div className={layout}>
      <Inputs><Cash label="Valor solicitado" value={v} onChange={setV} /><Num label="Taxa de juros" value={r} onChange={setR} suffix="% a.m." hint={`${formatPercent(monthlyToAnnual(r), 2)} a.a.`} /><Num label="Parcelas" value={n} onChange={setN} step="1" /><Cash label="IOF, tarifas e seguros descontados" value={fees} onChange={setFees} hint="Reduzem o valor efetivamente liberado" /></Inputs>
      <div className="min-w-0">
        <Results><Stat label="Parcela (Price)" value={<Money value={s[0]?.amount ?? 0} />} /><Stat label="Total a pagar" value={<Money value={total} />} /><Stat label="Juros" value={<Money value={total - v} className="text-negative" />} /><Stat label="Custo efetivo" value={<span className="num">{formatPercent(cet, 2)} a.m.</span>} sub={`${formatPercent(monthlyToAnnual(cet), 2)} a.a. · valor liberado ${formatMoney(v - fees)}`} /></Results>
        <YearTable cols={["Parcela", "Vencimento", "Valor", "Amortização", "Juros", "Saldo"]} rows={s.map((x) => [x.number, x.due_date.split("-").reverse().join("/"), x.amount, x.principal, x.interest, x.balance])} />
        <p className="text-xs text-fg-3 mt-2">Custo efetivo: taxa que iguala o valor liberado ao fluxo de parcelas (método de bisseção). É uma estimativa e pode diferir do CET oficial informado pela instituição.</p>
      </div>
    </div>
  );
}

function FI() {
  const { engine } = useFinance();
  const [cost, setCost] = React.useState(1_000_000), [wr, setWr] = React.useState(4), [cur, setCur] = React.useState(Math.max(engine.totalInvested, 0)), [m, setM] = React.useState(300_000), [r, setR] = React.useState(5);
  const res = financialIndependence(cost, wr, cur, m, r);
  const yearly = res.rows.filter((x) => x.month % 12 === 0);
  return (
    <div className={layout}>
      <Inputs><Cash label="Custo de vida mensal desejado" value={cost} onChange={setCost} /><Num label="Taxa de retirada anual" value={wr} onChange={setWr} suffix="% a.a." hint="Regra usual de referência: 3% a 4%" /><Cash label="Patrimônio investido atual" value={cur} onChange={setCur} /><Cash label="Aporte mensal" value={m} onChange={setM} /><Num label="Rentabilidade real (acima da inflação)" value={r} onChange={setR} suffix="% a.a." /></Inputs>
      <div className="min-w-0">
        <Results><Stat label="Patrimônio necessário" value={<Money value={res.target} />} /><Stat label="Progresso atual" value={<span className="num">{formatPercent((cur / Math.max(res.target, 1)) * 100)}</span>} /><Stat label="Tempo estimado" value={<span className="num">{res.months === null ? "> 100 anos" : `${Math.floor(res.months / 12)}a ${res.months % 12}m`}</span>} /><Stat label="Renda passiva no alvo" value={<Money value={cost} />} sub="por mês, em valores de hoje" /></Results>
        <ChartCard title="Caminho até a independência (valores reais)" table={{ columns: ["Ano", "Patrimônio"], rows: yearly.map((x) => [x.month / 12, formatMoney(x.balance)]) }}>
          <TrendChart data={yearly.map((x) => ({ a: `${x.month / 12}a`, patrimonio: x.balance, alvo: res.target }))} xKey="a" area={false} series={[{ key: "patrimonio", label: "Patrimônio", color: C.income }, { key: "alvo", label: "Alvo", color: C.fourth, dashed: true }]} />
        </ChartCard>
      </div>
    </div>
  );
}

function FixedIncomeSim() {
  const [p, setP] = React.useState(1_000_000), [m, setM] = React.useState(0), [mode, setMode] = React.useState<"cdi" | "pre" | "ipca">("cdi"), [cdi, setCdi] = React.useState(10), [pctCdi, setPctCdi] = React.useState(100), [pre, setPre] = React.useState(12), [ipca, setIpca] = React.useState(4.5), [spread, setSpread] = React.useState(6), [months, setMonths] = React.useState(24), [exempt, setExempt] = React.useState(false);
  const annual = mode === "cdi" ? (cdi * pctCdi) / 100 : mode === "pre" ? pre : ((1 + ipca / 100) * (1 + spread / 100) - 1) * 100;
  const res = fixedIncome(p, m, annual, Math.min(Math.max(Math.round(months), 1), 600), exempt);
  const poupanca = fixedIncome(p, m, monthlyToAnnual(0.5), Math.min(Math.max(Math.round(months), 1), 600), true);
  const rows = res.rows.filter((x) => x.month % Math.max(Math.floor(months / 24), 1) === 0);
  return (
    <div className={layout}>
      <Inputs>
        <Cash label="Valor inicial" value={p} onChange={setP} /><Cash label="Aporte mensal" value={m} onChange={setM} />
        <Field label="Indexador"><Select value={mode} onChange={(e) => setMode(e.target.value as never)}><option value="cdi">Pós-fixado (% do CDI)</option><option value="pre">Prefixado</option><option value="ipca">IPCA + taxa</option></Select></Field>
        {mode === "cdi" && <><Num label="CDI anual (premissa)" value={cdi} onChange={setCdi} suffix="% a.a." hint="Informe a taxa vigente; não usamos cotação automática aqui" /><Num label="Percentual do CDI" value={pctCdi} onChange={setPctCdi} suffix="%" /></>}
        {mode === "pre" && <Num label="Taxa prefixada" value={pre} onChange={setPre} suffix="% a.a." />}
        {mode === "ipca" && <><Num label="IPCA anual (premissa)" value={ipca} onChange={setIpca} suffix="% a.a." /><Num label="Taxa real" value={spread} onChange={setSpread} suffix="% a.a." /></>}
        <Num label="Prazo" value={months} onChange={setMonths} suffix="meses" step="1" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={exempt} onChange={(e) => setExempt(e.target.checked)} className="accent-[var(--brand)]" /> Isento de IR (LCI, LCA, CRI, CRA)</label>
      </Inputs>
      <div className="min-w-0">
        <Results><Stat label="Total aportado" value={<Money value={res.contributed} />} /><Stat label="Rendimento bruto" value={<Money value={res.grossInterest} className="text-positive" />} sub={`Taxa ${formatPercent(annual, 2)} a.a.`} /><Stat label={`IR estimado (${formatPercent(res.taxRate, 1)})`} value={<Money value={res.tax} className="text-negative" />} sub="Tabela regressiva" /><Stat label="Valor líquido final" value={<Money value={res.netFinal} />} sub={`Poupança (0,5% a.m.): ${formatMoney(poupanca.netFinal)}`} /></Results>
        <ChartCard title="Evolução bruta" table={{ columns: ["Mês", "Aportado", "Saldo bruto"], rows: rows.map((x) => [x.month, formatMoney(x.contributed), formatMoney(x.balance)]) }}>
          <TrendChart data={rows.map((x) => ({ m: String(x.month), bruto: x.balance, aportado: x.contributed }))} xKey="m" series={[{ key: "bruto", label: "Saldo bruto", color: C.income }, { key: "aportado", label: "Aportado", color: C.third, dashed: true }]} />
        </ChartCard>
        <p className="text-xs text-fg-3 mt-2">IR estimado sobre o rendimento total pela alíquota do prazo final (22,5% até 180 dias; 20% até 360; 17,5% até 720; 15% acima). Não considera IOF (resgates em menos de 30 dias) nem taxas de custódia. A poupança usa 0,5% a.m. como premissa.</p>
      </div>
    </div>
  );
}

function Prepay() {
  const { engine } = useFinance();
  const [bal, setBal] = React.useState(10_000_000), [r, setR] = React.useState(1), [n, setN] = React.useState(120), [sys, setSys] = React.useState<"price" | "sac">("price"), [extra, setExtra] = React.useState(1_000_000), [mode, setMode] = React.useState<"term" | "installment">("term");
  const nn = Math.min(Math.max(Math.round(n), 1), 600);
  const res = bal ? simulateExtraAmortization(bal, r, nn, sys, Math.min(extra, bal), mode, addMonths(engine.today, 1)) : null;
  return (
    <div className={layout}>
      <Inputs><Cash label="Saldo devedor atual" value={bal} onChange={setBal} /><Num label="Taxa de juros" value={r} onChange={setR} suffix="% a.m." /><Num label="Parcelas restantes" value={n} onChange={setN} step="1" />
        <Field label="Sistema"><Select value={sys} onChange={(e) => setSys(e.target.value as never)}><option value="price">Price</option><option value="sac">SAC</option></Select></Field>
        <Cash label="Valor da amortização extra" value={extra} onChange={setExtra} />
        <Field label="Após amortizar, reduzir"><Select value={mode} onChange={(e) => setMode(e.target.value as never)}><option value="term">o prazo (mantém a parcela)</option><option value="installment">a parcela (mantém o prazo)</option></Select></Field>
      </Inputs>
      <div className="min-w-0">
        {res && <Results>
          <Stat label="Juros economizados" value={<Money value={res.interestSaved} className="text-positive" />} />
          <Stat label="Parcelas" value={<span className="num">{res.before.length} → {res.after.length}</span>} />
          <Stat label="Parcela inicial" value={<span className="num text-base"><Money value={res.before[0]?.amount ?? 0} /> → <Money value={res.after[0]?.amount ?? 0} /></span>} />
          <Stat label="Retorno da antecipação" value={<span className="num">{extra ? formatPercent((res.interestSaved / extra) * 100) : "—"}</span>} sub="Juros evitados ÷ valor antecipado" />
        </Results>}
        {res && <ChartCard title="Saldo devedor: antes × depois" table={{ columns: ["Parcela", "Antes", "Depois"], rows: res.before.map((x, i) => [x.number, formatMoney(x.balance), res.after[i] ? formatMoney(res.after[i].balance) : "—"]) }}>
          <TrendChart data={res.before.map((x, i) => ({ n: String(x.number), antes: x.balance, depois: res.after[i]?.balance ?? (i < res.after.length ? null : 0) }))} xKey="n" area={false} series={[{ key: "antes", label: "Sem antecipar", color: C.expense }, { key: "depois", label: "Com antecipação", color: C.income }]} />
        </ChartCard>}
        <p className="text-xs text-fg-3 mt-2">Método: o valor extra abate o saldo devedor e um novo cronograma é calculado pelo mesmo sistema ({sys === "price" ? "Price" : "SAC"}) e taxa.</p>
      </div>
    </div>
  );
}

function NetWorth() {
  const { engine } = useFinance();
  const [cur, setCur] = React.useState(Math.max(engine.netWorth, 0)), [m, setM] = React.useState(200_000), [r, setR] = React.useState(8), [y, setY] = React.useState(20), [inf, setInf] = React.useState(4);
  const rows = netWorthProjection(cur, m, r, Math.min(y, 60));
  return (
    <div className={layout}>
      <Inputs><Cash label="Patrimônio atual" value={cur} onChange={setCur} hint={`Patrimônio líquido registrado: ${formatMoney(engine.netWorth)}`} /><Cash label="Aporte mensal" value={m} onChange={setM} /><Num label="Retorno anual nominal" value={r} onChange={setR} suffix="% a.a." /><Num label="Inflação anual (premissa)" value={inf} onChange={setInf} suffix="% a.a." /><Num label="Horizonte" value={y} onChange={setY} suffix="anos" step="1" /></Inputs>
      <div className="min-w-0">
        <Results><Stat label="Patrimônio final (nominal)" value={<Money value={rows[rows.length - 1].balance} />} /><Stat label="Em valores de hoje" value={<Money value={Math.round(rows[rows.length - 1].balance / Math.pow(1 + inf / 100, y))} />} /><Stat label="Total aportado" value={<Money value={rows[rows.length - 1].contributed} />} /><Stat label="Rendimentos" value={<Money value={rows[rows.length - 1].interest} className="text-positive" />} /></Results>
        <ChartCard title="Projeção anual" table={{ columns: ["Ano", "Aportado", "Rendimentos", "Patrimônio"], rows: rows.map((x) => [x.year, formatMoney(x.contributed), formatMoney(x.interest), formatMoney(x.balance)]) }}>
          <TrendChart data={rows.map((x) => ({ a: `${x.year}a`, patrimonio: x.balance, real: Math.round(x.balance / Math.pow(1 + inf / 100, x.year)) }))} xKey="a" area={false} series={[{ key: "patrimonio", label: "Nominal", color: C.income }, { key: "real", label: "Em valores de hoje", color: C.third, dashed: true }]} />
        </ChartCard>
      </div>
    </div>
  );
}

function Inflation() {
  const [v, setV] = React.useState(1_000_000), [i, setI] = React.useState(4.5), [y, setY] = React.useState(10);
  const rows = inflationImpact(v, i, Math.min(y, 100));
  const last = rows[rows.length - 1];
  return (
    <div className={layout}>
      <Inputs><Cash label="Valor hoje" value={v} onChange={setV} /><Num label="Inflação anual (premissa)" value={i} onChange={setI} suffix="% a.a." /><Num label="Anos" value={y} onChange={setY} step="1" /></Inputs>
      <div className="min-w-0">
        <Results><Stat label="Necessário no futuro" value={<Money value={last.nominalNeeded} />} sub="Para comprar o mesmo que hoje" /><Stat label="Poder de compra do valor parado" value={<Money value={last.purchasingPower} />} /><Stat label="Perda de poder de compra" value={<span className="num text-negative">{formatPercent((1 - last.purchasingPower / Math.max(v, 1)) * 100)}</span>} /><Stat label="Inflação acumulada" value={<span className="num">{formatPercent((last.nominalNeeded / Math.max(v, 1) - 1) * 100)}</span>} /></Results>
        <ChartCard title="Poder de compra ao longo do tempo" table={{ columns: ["Ano", "Valor necessário", "Poder de compra"], rows: rows.map((r) => [r.year, formatMoney(r.nominalNeeded), formatMoney(r.purchasingPower)]) }}>
          <TrendChart data={rows.map((r) => ({ a: `${r.year}a`, necessario: r.nominalNeeded, poder: r.purchasingPower }))} xKey="a" area={false} series={[{ key: "necessario", label: "Valor necessário", color: C.expense }, { key: "poder", label: "Poder de compra", color: C.third }]} />
        </ChartCard>
        <p className="text-xs text-fg-3 mt-2"><Badge>Fórmula</Badge> valor futuro = valor × (1 + inflação)^anos.</p>
      </div>
    </div>
  );
}

