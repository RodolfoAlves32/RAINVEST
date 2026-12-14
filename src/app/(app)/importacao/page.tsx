"use client";

import * as React from "react";
import Papa from "papaparse";
import { toast } from "sonner";
import { Download, FileUp, History, Landmark, RotateCcw, ShieldCheck, Upload } from "lucide-react";
import { useFinance } from "@/components/providers";
import { PageHeader, Card, CardHeader, Field, Select, Button, Badge, Money, EmptyState, Tabs, useConfirm, cn } from "@/components/ui";
import { downloadBackup } from "@/lib/client/export";
import { api, errorMessage } from "@/lib/client/api";
import { applyMapping, autoCategorize, findDuplicate, guessMapping, parseOFX, type ColumnMapping, type ImportRow } from "@/lib/importers";
import { formatDate } from "@/lib/dates";
import type { Transaction } from "@/lib/types";

type Format = "csv" | "xlsx" | "ofx";
interface Parsed { filename: string; format: Format; headers: string[]; records: Record<string, string>[]; ofxRows?: ImportRow[] }
interface ReviewRow extends ImportRow { include: boolean; category_id: string | null; duplicateOf?: string; problem?: string }

const MAX_BYTES = 10 * 1024 * 1024;

async function readFile(file: File): Promise<Parsed> {
  if (file.size > MAX_BYTES) throw new Error("Arquivo maior que 10 MB");
  const name = file.name.toLowerCase();
  if (name.endsWith(".ofx") || name.endsWith(".qfx")) {
    const text = await file.text();
    const rows = parseOFX(text);
    if (!rows.length) throw new Error("Nenhuma transação encontrada no OFX");
    return { filename: file.name, format: "ofx", headers: [], records: [], ofxRows: rows };
  }
  if (name.endsWith(".xlsx")) {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const ws = wb.worksheets[0];
    if (!ws) throw new Error("Planilha vazia");
    const matrix: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        const v = cell.value;
        let s = "";
        if (v instanceof Date) s = `${String(v.getUTCDate()).padStart(2, "0")}/${String(v.getUTCMonth() + 1).padStart(2, "0")}/${v.getUTCFullYear()}`;
        else if (typeof v === "number") s = String(v).replace(".", ",");
        else if (v && typeof v === "object" && "result" in v) s = String((v as { result: unknown }).result ?? "");
        else if (v && typeof v === "object" && "text" in v) s = String((v as { text: unknown }).text ?? "");
        else s = v == null ? "" : String(v);
        vals[col - 1] = s.trim();
      });
      matrix.push(vals);
    });
    return fromMatrix(file.name, "xlsx", matrix);
  }
  if (name.endsWith(".csv") || name.endsWith(".txt")) {
    const text = await file.text();
    const res = Papa.parse<string[]>(text.replace(/^﻿/, ""), { skipEmptyLines: true, delimiter: "" });
    return fromMatrix(file.name, "csv", res.data);
  }
  throw new Error("Formato não suportado. Use CSV, XLSX ou OFX.");
}

function fromMatrix(filename: string, format: Format, matrix: string[][]): Parsed {
  // cabeçalho = primeira linha com ao menos 2 células preenchidas
  const hi = matrix.findIndex((r) => r.filter((c) => c && c.trim()).length >= 2);
  if (hi < 0 || matrix.length - hi < 2) throw new Error("Não encontramos cabeçalho e linhas de dados no arquivo");
  const headers = matrix[hi].map((h, i) => (h?.trim() || `Coluna ${i + 1}`));
  const records = matrix.slice(hi + 1).filter((r) => r.some((c) => c && c.trim())).map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? "").trim()])));
  return { filename, format, headers, records };
}

export default function ImportPage() {
  const [tab, setTab] = React.useState<"import" | "history" | "backup">("import");
  const { data } = useFinance();
  return (
    <>
      <PageHeader title="Importação e backup" description="Importe extratos e faturas (CSV, Excel, OFX), revise antes de gravar e mantenha cópias de segurança." />
      <Tabs className="mb-5" value={tab} onChange={setTab} items={[{ value: "import", label: "Importar arquivo" }, { value: "history", label: "Histórico", count: data.imports.length }, { value: "backup", label: "Backup e Open Finance" }]} />
      <div key={tab} className="page-enter">
        {tab === "import" && <Importer onDone={() => setTab("history")} />}
        {tab === "history" && <ImportHistory />}
        {tab === "backup" && <BackupPanel />}
      </div>
    </>
  );
}

function Importer({ onDone }: { onDone: () => void }) {
  const { data, engine } = useFinance();
  const [parsed, setParsed] = React.useState<Parsed | null>(null);
  const [map, setMap] = React.useState<ColumnMapping | null>(null);
  const [target, setTarget] = React.useState<"account" | "card">("account");
  const [accountId, setAccountId] = React.useState(engine.activeAccounts[0]?.id ?? "");
  const [cardId, setCardId] = React.useState(data.cards.find((c) => c.active)?.id ?? "");
  const [rows, setRows] = React.useState<ReviewRow[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [dragging, setDragging] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const base = React.useMemo<ImportRow[]>(() => {
    if (!parsed) return [];
    if (parsed.ofxRows) return map?.invertSign ? parsed.ofxRows.map((r) => ({ ...r, amount: r.amount === null ? null : -r.amount })) : parsed.ofxRows;
    if (!map) return [];
    return applyMapping(parsed.records, map);
  }, [parsed, map]);

  // revisão: duplicidades e categorias sugeridas, recalculada quando o destino ou o mapeamento muda
  React.useEffect(() => {
    if (!parsed) return;
    const existing: Transaction[] = target === "account"
      ? data.transactions.filter((t) => t.account_id === accountId)
      : data.cardPurchases.filter((p) => p.card_id === cardId).map((p) => ({ ...(p as unknown as Transaction), amount: p.amount, date: p.purchase_date, due_date: null, paid_date: null, external_id: null }));
    setRows(base.map((r) => {
      let problem: string | undefined;
      if (!r.date) problem = "Data inválida";
      else if (r.amount === null || r.amount === 0) problem = "Valor inválido";
      else if (!r.description) problem = "Sem descrição";
      else if (target === "card" && r.amount > 0) problem = "Crédito/pagamento na fatura — ignorado";
      const dup = problem ? undefined : findDuplicate(r, existing);
      const kind = (r.amount ?? 0) > 0 ? "income" : "expense";
      return { ...r, include: !problem && !dup, duplicateOf: dup?.description, problem, category_id: r.description ? autoCategorize(r.description, kind, data.categories.filter((c) => !c.archived), data.transactions) : null };
    }));
  }, [base, target, accountId, cardId, data, parsed]);

  async function onFile(file?: File | null) {
    if (!file) return;
    try {
      const p = await readFile(file);
      setParsed(p);
      setMap(p.ofxRows ? { date: "", description: "", invertSign: false } : guessMapping(p.headers));
    } catch (e) { toast.error(errorMessage(e)); }
  }

  const selected = rows.filter((r) => r.include);
  const total = selected.reduce((s, r) => s + (r.amount ?? 0), 0);
  const counts = { ok: rows.filter((r) => !r.problem && !r.duplicateOf).length, dup: rows.filter((r) => r.duplicateOf).length, bad: rows.filter((r) => r.problem).length };

  async function commit() {
    if (!parsed) return;
    if (target === "account" && !accountId) return toast.error("Selecione a conta de destino");
    if (target === "card" && !cardId) return toast.error("Selecione o cartão de destino");
    if (!selected.length) return toast.error("Nenhuma linha selecionada");
    setBusy(true);
    try {
      await api.action("import", {
        filename: parsed.filename, format: target === "card" ? "card" : parsed.format, target,
        account_id: target === "account" ? accountId : null, card_id: target === "card" ? cardId : null,
        skipped: rows.length - selected.length,
        rows: selected.map((r) => ({ date: r.date, description: r.description, amount: r.amount, category_id: r.category_id, external_id: r.externalId ?? null })),
      });
      toast.success(`${selected.length} lançamento(s) importado(s)`);
      setParsed(null); setRows([]); onDone();
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }

  if (!parsed) {
    return (
      <Card
        className={cn("border-dashed p-10 grid place-items-center text-center transition-colors", dragging && "border-brand bg-brand-soft")}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); onFile(e.dataTransfer.files?.[0]); }}
      >
        <div className="size-12 rounded-xl bg-surface-2 border border-border grid place-items-center mb-3"><FileUp className="size-5 text-fg-3" /></div>
        <p className="font-medium">Arraste um arquivo ou selecione</p>
        <p className="text-sm text-fg-3 mt-1 max-w-md">CSV, Excel (.xlsx) ou OFX de extrato bancário ou fatura de cartão. Nada é gravado antes da sua revisão.</p>
        <input ref={inputRef} type="file" accept=".csv,.txt,.xlsx,.ofx,.qfx" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
        <Button className="mt-4" onClick={() => inputRef.current?.click()}><Upload className="size-4" /> Selecionar arquivo</Button>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div><p className="font-medium">{parsed.filename}</p><p className="text-xs text-fg-3">{parsed.format.toUpperCase()} · {base.length} linha(s) lidas</p></div>
          <Button variant="ghost" size="sm" onClick={() => { setParsed(null); setRows([]); }}>Trocar arquivo</Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Destino"><Select value={target} onChange={(e) => setTarget(e.target.value as never)}><option value="account">Conta bancária (extrato)</option><option value="card">Cartão de crédito (fatura)</option></Select></Field>
          {target === "account"
            ? <Field label="Conta"><Select value={accountId} onChange={(e) => setAccountId(e.target.value)}><option value="">Selecione…</option>{engine.activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
            : <Field label="Cartão"><Select value={cardId} onChange={(e) => setCardId(e.target.value)}><option value="">Selecione…</option>{data.cards.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>}
          {!parsed.ofxRows && map && <>
            <Field label="Coluna de data"><Select value={map.date} onChange={(e) => setMap({ ...map, date: e.target.value })}><option value="">—</option>{parsed.headers.map((h) => <option key={h}>{h}</option>)}</Select></Field>
            <Field label="Coluna de descrição"><Select value={map.description} onChange={(e) => setMap({ ...map, description: e.target.value })}><option value="">—</option>{parsed.headers.map((h) => <option key={h}>{h}</option>)}</Select></Field>
            <Field label="Coluna de valor (com sinal)"><Select value={map.amount ?? ""} onChange={(e) => setMap({ ...map, amount: e.target.value || undefined })}><option value="">— usar crédito/débito —</option>{parsed.headers.map((h) => <option key={h}>{h}</option>)}</Select></Field>
            {!map.amount && <>
              <Field label="Coluna de crédito"><Select value={map.credit ?? ""} onChange={(e) => setMap({ ...map, credit: e.target.value || undefined })}><option value="">—</option>{parsed.headers.map((h) => <option key={h}>{h}</option>)}</Select></Field>
              <Field label="Coluna de débito"><Select value={map.debit ?? ""} onChange={(e) => setMap({ ...map, debit: e.target.value || undefined })}><option value="">—</option>{parsed.headers.map((h) => <option key={h}>{h}</option>)}</Select></Field>
            </>}
          </>}
        </div>
        <label className="flex items-center gap-2 text-sm mt-3"><input type="checkbox" className="accent-[var(--brand)]" checked={!!map?.invertSign} onChange={(e) => setMap({ ...(map as ColumnMapping), invertSign: e.target.checked })} /> Inverter sinal dos valores {target === "card" && <span className="text-fg-3">(faturas costumam trazer compras positivas — marque para tratá-las como saídas)</span>}</label>
      </Card>

      <div className="flex flex-wrap gap-2 text-xs">
        <Badge tone="positive">{counts.ok} novas</Badge>
        <Badge tone="warning">{counts.dup} possíveis duplicadas</Badge>
        <Badge tone="critical">{counts.bad} com problema</Badge>
        <span className="text-fg-3 ml-auto">Selecionadas: {selected.length} · saldo <Money value={total} signed tone="auto" /></span>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-auto max-h-[480px] scroll-thin">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface z-10"><tr className="border-b border-border text-xs text-fg-3">
              <th className="p-2 w-8"><input type="checkbox" aria-label="Selecionar todas" className="accent-[var(--brand)]" checked={rows.length > 0 && rows.filter((r) => !r.problem).every((r) => r.include)} onChange={(e) => setRows(rows.map((r) => ({ ...r, include: !r.problem && e.target.checked })))} /></th>
              <th className="p-2 text-left font-medium">Data</th><th className="p-2 text-left font-medium">Descrição</th><th className="p-2 text-left font-medium">Categoria</th><th className="p-2 text-right font-medium">Valor</th><th className="p-2 text-left font-medium">Situação</th>
            </tr></thead>
            <tbody>
              {rows.map((r, i) => {
                const kind = (r.amount ?? 0) > 0 ? "income" : "expense";
                return (
                  <tr key={i} className={cn("border-b border-border/60", !r.include && "opacity-60")}>
                    <td className="p-2"><input type="checkbox" aria-label={`Incluir linha ${r.line}`} className="accent-[var(--brand)]" disabled={!!r.problem} checked={r.include} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, include: e.target.checked } : x)))} /></td>
                    <td className="p-2 num whitespace-nowrap">{r.date ? formatDate(r.date) : "—"}</td>
                    <td className="p-2 max-w-[280px] truncate" title={r.description}>{r.description || "—"}</td>
                    <td className="p-2"><select className="h-8 rounded-md border border-border bg-surface px-2 text-[13px] max-w-[170px]" value={r.category_id ?? ""} disabled={!!r.problem} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, category_id: e.target.value || null } : x)))}>
                      <option value="">Sem categoria</option>{data.categories.filter((c) => !c.archived && c.kind === kind).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select></td>
                    <td className="p-2 text-right whitespace-nowrap">{r.amount !== null ? <Money value={r.amount} signed tone="auto" /> : "—"}</td>
                    <td className="p-2 text-xs">{r.problem ? <Badge tone="critical">{r.problem}</Badge> : r.duplicateOf ? <Badge tone="warning">Parece duplicada: {r.duplicateOf}</Badge> : <Badge tone="positive">Nova</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && <EmptyState title="Nenhuma linha reconhecida" description="Ajuste o mapeamento de colunas acima." />}
        </div>
      </Card>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => { setParsed(null); setRows([]); }}>Cancelar</Button>
        <Button loading={busy} onClick={commit} disabled={!selected.length}>Importar {selected.length} lançamento(s)</Button>
      </div>
      <p className="text-xs text-fg-3">Em conta, entradas viram receitas e saídas viram despesas já pagas. Em cartão, cada saída vira uma compra à vista na fatura correspondente ao ciclo de fechamento. Transferências entre suas contas importadas aparecem como receita/despesa — revise e ajuste depois, se necessário.</p>
    </div>
  );
}

function ImportHistory() {
  const { data, engine } = useFinance();
  const confirm = useConfirm();
  if (!data.imports.length) return <Card><EmptyState icon={History} title="Nenhuma importação ainda" description="Importações realizadas aparecem aqui e podem ser desfeitas." /></Card>;
  return (
    <Card className="divide-y divide-border">
      {data.imports.map((i) => (
        <div key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="font-medium truncate">{i.filename}</p>
            <p className="text-xs text-fg-3">{formatDate(i.created_at.slice(0, 10))} · {i.format.toUpperCase()} · {i.account_id ? engine.accountName(i.account_id) : "Cartão de crédito"} · {i.imported_count} importado(s), {i.skipped_count} ignorado(s)</p>
          </div>
          <Button variant="danger" size="sm" onClick={async () => {
            if (!(await confirm({ title: "Desfazer importação?", description: `Os ${i.imported_count} lançamento(s) criados por este arquivo serão excluídos e os saldos recalculados.`, danger: true, confirmLabel: "Desfazer" }))) return;
            try { await api.action("undo-import", { id: i.id }); toast.success("Importação desfeita"); } catch (e) { toast.error(errorMessage(e)); }
          }}><RotateCcw className="size-3.5" /> Desfazer</Button>
        </div>
      ))}
    </Card>
  );
}

function BackupPanel() {
  const confirm = useConfirm();
  const ref = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  async function restore(file?: File | null) {
    if (!file) return;
    try {
      if (file.size > 50 * 1024 * 1024) throw new Error("Arquivo maior que 50 MB");
      const json = JSON.parse(await file.text());
      if (json?.app !== "RA Invest") throw new Error("Este arquivo não é um backup do RA Invest");
      if (!(await confirm({ title: "Restaurar backup?", description: `Todos os seus dados atuais serão substituídos pelo conteúdo de "${file.name}"${json.exported_at ? ` (gerado em ${formatDate(String(json.exported_at).slice(0, 10))})` : ""}. Recomendamos baixar um backup atual antes.`, danger: true, confirmLabel: "Substituir dados" }))) return;
      setBusy(true);
      await api.action("restore", json);
      toast.success("Backup restaurado");
    } catch (e) { toast.error(e instanceof SyntaxError ? "Arquivo JSON inválido" : errorMessage(e)); } finally { setBusy(false); }
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title="Backup completo" description="Arquivo JSON com todos os seus dados (contas, lançamentos, cartões, investimentos, anexos…). Não inclui senha nem sessões." />
        <div className="px-5 pb-5 flex flex-wrap gap-2">
          <Button onClick={() => downloadBackup().catch((e) => toast.error(errorMessage(e)))}><Download className="size-4" /> Baixar backup</Button>
          <input ref={ref} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { restore(e.target.files?.[0]); e.target.value = ""; }} />
          <Button variant="secondary" loading={busy} onClick={() => ref.current?.click()}><Upload className="size-4" /> Restaurar de arquivo</Button>
        </div>
      </Card>
      <Card>
        <CardHeader title="Open Finance" description="Conexão automática com bancos" action={<Badge>Não conectado</Badge>} />
        <div className="px-5 pb-5 text-sm text-fg-2 space-y-2">
          <p className="flex gap-2"><Landmark className="size-4 mt-0.5 shrink-0 text-fg-3" /> A integração com o Open Finance Brasil exige um provedor regulado (agregador certificado pelo Banco Central) e consentimento explícito em cada instituição.</p>
          <p className="flex gap-2"><ShieldCheck className="size-4 mt-0.5 shrink-0 text-fg-3" /> O sistema já possui a estrutura para conexões externas (tabela de conexões com status, consentimento e última sincronização), mas nenhuma conexão é simulada. Até lá, use a importação de OFX/CSV — a maioria dos bancos oferece esses arquivos no internet banking.</p>
        </div>
      </Card>
    </div>
  );
}
