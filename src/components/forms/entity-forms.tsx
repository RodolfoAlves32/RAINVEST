"use client";

import { isNativeApp, saveFileNative } from "@/lib/client/native";
import * as React from "react";
import { useForm, useWatch, type DefaultValues, type FieldValues, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { z } from "zod";
import { Paperclip, Trash2, Download } from "lucide-react";
import * as S from "@/lib/validation/schemas";
import { api, request, refreshData, errorMessage } from "@/lib/client/api";
import { useFinance } from "@/components/providers";
import { Button, Badge, Money, Field, Input, cn } from "@/components/ui";
import { MoneyField, TextField, DateField, SelectField, SwitchField, TextareaField, ColorField, Grid, handleServerError, type Option } from "./fields";
import { ACCOUNT_TYPE_LABEL, PAYMENT_METHOD_LABEL, DEBT_TYPE_LABEL, ASSET_TYPE_LABEL, GOAL_TYPE_LABEL, BRAND_LABEL, LIQUIDITY_LABEL, options } from "@/lib/labels";
import { INVESTMENT_TYPE_LABEL } from "@/lib/finance/investments";
import { FREQUENCY_LABEL } from "@/lib/finance/recurrence";
import { SYSTEM_LABEL, buildSchedule } from "@/lib/finance/debts";
import { planInstallments, invoiceDates } from "@/lib/finance/cards";
import { formatMoney } from "@/lib/money";
import { formatDate, monthLabel, type MonthKey } from "@/lib/dates";
import type { Account, Asset, Budget, Card, CardPurchase, Category, Debt, Goal, Investment, Recurrence, Transaction } from "@/lib/types";

type Done = () => void;

function useZodForm<S extends z.ZodType<FieldValues, FieldValues>>(schema: S, defaults: DefaultValues<z.input<S>>) {
  return useForm<z.input<S>, unknown, z.output<S>>({ resolver: zodResolver(schema as never) as unknown as Resolver<z.input<S>, unknown, z.output<S>>, defaultValues: defaults, mode: "onTouched" });
}

function Footer({ onCancel, loading, label = "Salvar", extra }: { onCancel: Done; loading?: boolean; label?: string; extra?: React.ReactNode }) {
  return (
    <div className="sticky -bottom-4 -mx-5 -mb-4 mt-6 flex items-center justify-between gap-2 border-t border-border bg-surface px-5 py-3">
      <div>{extra}</div>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={onCancel}>Cancelar</Button>
        <Button type="submit" loading={loading}>{label}</Button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- opções comuns */

function useOptions() {
  const { data } = useFinance();
  const accounts: Option[] = data.accounts.filter((a) => a.active).map((a) => ({ value: a.id, label: a.institution ? `${a.name} · ${a.institution}` : a.name }));
  const cards: Option[] = data.cards.filter((c) => c.active).map((c) => ({ value: c.id, label: c.name }));
  const cats = (kind: "income" | "expense", keep?: string | null): Option[] => data.categories.filter((c) => c.kind === kind && (!c.archived || c.id === keep)).map((c) => ({ value: c.id, label: c.name }));
  const subcats = [...new Set(data.transactions.map((t) => t.subcategory).concat(data.cardPurchases.map((p) => p.subcategory)).filter(Boolean))];
  return { accounts, cards, cats, subcats, data };
}

const SUBCAT_LIST = "ra-subcategories";
function SubcategoryList({ items }: { items: string[] }) {
  return <datalist id={SUBCAT_LIST}>{items.map((s) => <option key={s} value={s} />)}</datalist>;
}

/* ================================================================ Conta */

export function AccountForm({ account, onDone }: { account?: Account; onDone: Done }) {
  const f = useZodForm(S.accountSchema, account ?? { name: "", institution: "", type: "checking", initial_balance: 0, color: "#10b981", icon: "landmark", active: true, include_in_total: true });
  return (
    <form noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        if (account) await api.update("accounts", account.id, v); else await api.create("accounts", v);
        toast.success(account ? "Conta atualizada" : "Conta criada");
        onDone();
      } catch (e) { handleServerError(e, f.setError); }
    })}>
      <div className="space-y-4">
        <Grid>
          <TextField control={f.control} name="name" label="Nome personalizado" placeholder="Ex.: Conta principal" autoFocus />
          <TextField control={f.control} name="institution" label="Instituição" placeholder="Ex.: Banco do Brasil" />
          <SelectField control={f.control} name="type" label="Tipo" options={options(ACCOUNT_TYPE_LABEL)} />
          <MoneyField control={f.control} name="initial_balance" label="Saldo inicial" allowNegative hint="Use a tecla − para saldo negativo" />
        </Grid>
        <ColorField control={f.control} name="color" label="Cor" />
        <SwitchField control={f.control} name="include_in_total" label="Incluir no saldo total" hint="Desative para contas que não devem compor o saldo disponível" />
        <SwitchField control={f.control} name="active" label="Conta ativa" />
      </div>
      <Footer onCancel={onDone} loading={f.formState.isSubmitting} />
    </form>
  );
}

/* ================================================================ Categoria */

export function CategoryForm({ category, kind = "expense", onDone }: { category?: Category; kind?: "income" | "expense"; onDone: Done }) {
  const f = useZodForm(S.categorySchema, category ?? { name: "", kind, color: "#10b981", icon: "tag", archived: false });
  return (
    <form noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        if (category) await api.update("categories", category.id, v); else await api.create("categories", v);
        toast.success("Categoria salva");
        onDone();
      } catch (e) { handleServerError(e, f.setError); }
    })}>
      <div className="space-y-4">
        <Grid>
          <TextField control={f.control} name="name" label="Nome" autoFocus />
          <SelectField control={f.control} name="kind" label="Tipo" options={[{ value: "expense", label: "Despesa" }, { value: "income", label: "Receita" }]} disabled={!!category} />
        </Grid>
        <ColorField control={f.control} name="color" label="Cor" />
        {category && <SwitchField control={f.control} name="archived" label="Arquivada" hint="Categorias arquivadas não aparecem em novos lançamentos" />}
      </div>
      <Footer onCancel={onDone} loading={f.formState.isSubmitting} />
    </form>
  );
}

/* ================================================================ Receita / despesa */

const REPEAT_OPTIONS = [{ value: "", label: "Não repete" }, ...options(FREQUENCY_LABEL)];

const txFormSchema = z.object({
  kind: z.enum(["income", "expense"]),
  description: z.string().trim().min(1, "Informe a descrição").max(200),
  amount: S.cents,
  category_id: z.string().nullable().optional(),
  subcategory: z.string().max(80).default(""),
  date: S.isoDate,
  due_date: S.optDate.default(null),
  status: z.enum(S.TX_STATUSES),
  paid_date: S.optDate.default(null),
  paid_amount: z.number().int().nullable().optional(),
  account_id: z.string().nullable().optional(),
  payment_method: z.string().default("pix"),
  card_id: z.string().nullable().optional(),
  installments: z.number().int().min(1).max(72).default(1),
  fixed: z.boolean().default(false),
  essential: z.boolean().default(false),
  notes: z.string().max(2000).default(""),
  repeat: z.string().default(""),
  interval_days: z.number().int().nullable().optional(),
}).superRefine((v, ctx) => {
  if (v.payment_method === "credit_card" && v.kind === "expense") {
    if (!v.card_id) ctx.addIssue({ code: "custom", path: ["card_id"], message: "Selecione o cartão" });
    return;
  }
  if ((v.status === "paid" || v.status === "partial") && !v.account_id) ctx.addIssue({ code: "custom", path: ["account_id"], message: "Selecione a conta" });
  if (v.status === "partial" && (!v.paid_amount || v.paid_amount >= v.amount)) ctx.addIssue({ code: "custom", path: ["paid_amount"], message: "Informe um valor menor que o total" });
  if (v.repeat === "custom" && !v.interval_days) ctx.addIssue({ code: "custom", path: ["interval_days"], message: "Informe o intervalo" });
});

export function TransactionForm({ tx, kind = "expense", defaults, onDone }: { tx?: Transaction; kind?: "income" | "expense"; defaults?: Partial<Transaction>; onDone: Done }) {
  const { accounts, cards, cats, subcats, data } = useOptions();
  const today = data.today;
  const base = tx ?? defaults;
  const f = useZodForm(txFormSchema, {
    kind: (base?.kind as "income" | "expense") ?? kind,
    description: base?.description ?? "",
    amount: base?.amount,
    category_id: base?.category_id ?? "",
    subcategory: base?.subcategory ?? "",
    date: tx?.date ?? today,
    due_date: tx?.due_date ?? "",
    status: tx?.status ?? "paid",
    paid_date: tx?.paid_date ?? "",
    paid_amount: tx?.status === "partial" ? tx.paid_amount : null,
    account_id: base?.account_id ?? accounts[0]?.value ?? "",
    payment_method: base?.payment_method || (kind === "income" ? "transfer" : "pix"),
    card_id: cards[0]?.value ?? "",
    installments: 1,
    fixed: base?.fixed ?? false,
    essential: base?.essential ?? false,
    notes: base?.notes ?? "",
    repeat: "",
  });
  const [file, setFile] = React.useState<File | null>(null);
  const w = useWatch({ control: f.control });
  const isCard = w.kind === "expense" && w.payment_method === "credit_card" && !tx;
  const card = data.cards.find((c) => c.id === w.card_id);
  const preview = isCard && card && w.amount && w.date ? planInstallments(w.amount, w.installments || 1, w.date, card) : [];
  const isIncome = w.kind === "income";
  const linked = !!tx?.debt_id || !!tx?.recurrence_id;

  return (
    <form noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        if (isCard) {
          await api.create("card_purchases", { card_id: v.card_id, description: v.description, amount: v.amount, installments: v.installments, purchase_date: v.date, category_id: v.category_id || null, subcategory: v.subcategory, fixed: v.fixed, essential: v.essential, notes: v.notes });
          toast.success(v.installments > 1 ? `Compra lançada em ${v.installments} parcelas` : "Compra lançada no cartão");
          return onDone();
        }
        if (v.repeat && !tx) {
          await api.create("recurrences", { kind: v.kind, description: v.description, amount: v.amount, category_id: v.category_id || null, subcategory: v.subcategory, account_id: v.account_id || null, payment_method: v.payment_method, frequency: v.repeat, interval_days: v.interval_days ?? null, start_date: v.due_date || v.date, fixed: v.fixed, essential: v.essential, notes: v.notes });
          toast.success("Lançamento recorrente criado. As próximas ocorrências serão geradas automaticamente.");
          return onDone();
        }
        const body = { kind: v.kind, description: v.description, amount: v.amount, status: v.status, date: v.date, due_date: v.due_date, paid_date: v.paid_date, paid_amount: v.status === "partial" ? v.paid_amount : undefined, account_id: v.account_id || null, category_id: v.category_id || null, subcategory: v.subcategory, payment_method: v.payment_method, fixed: v.fixed, essential: v.essential, notes: v.notes };
        const saved = tx ? await api.update<Transaction>("transactions", tx.id, { ...body, kind: tx.kind }) : await api.create<Transaction>("transactions", body);
        if (file) {
          const fd = new FormData();
          fd.append("file", file);
          fd.append("transaction_id", saved.id);
          await request("POST", "/api/attachments", fd);
          await refreshData();
        }
        toast.success(tx ? "Lançamento atualizado" : isIncome ? "Receita registrada" : "Despesa registrada");
        onDone();
      } catch (e) { handleServerError(e, f.setError); }
    })}>
      <SubcategoryList items={subcats} />
      <div className="space-y-4">
        {!tx && (
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface-2 p-1 border border-border">
            {(["expense", "income"] as const).map((k) => (
              <button key={k} type="button" onClick={() => { f.setValue("kind", k); f.setValue("category_id", ""); f.setValue("payment_method", k === "income" ? "transfer" : "pix"); }}
                className={cn("h-9 rounded-md text-sm font-medium", w.kind === k ? "bg-surface shadow-sm text-fg" : "text-fg-3")}>{k === "expense" ? "Despesa" : "Receita"}</button>
            ))}
          </div>
        )}
        {linked && <p className="text-xs text-fg-3 rounded-lg bg-surface-2 p-2.5">Este lançamento foi gerado {tx?.debt_id ? "pelo cronograma de uma dívida" : "por uma recorrência/assinatura"}. Alterações aqui valem apenas para esta ocorrência.</p>}
        <Grid>
          <TextField control={f.control} name="description" label="Descrição" autoFocus={!tx} />
          <MoneyField control={f.control} name="amount" label="Valor" />
          <SelectField control={f.control} name="category_id" label="Categoria" placeholder="Sem categoria" options={cats(w.kind ?? "expense", tx?.category_id)} />
          <TextField control={f.control} name="subcategory" label="Subcategoria" list={SUBCAT_LIST} placeholder="Opcional" />
          {!isIncome && <SelectField control={f.control} name="payment_method" label="Forma de pagamento" options={options(PAYMENT_METHOD_LABEL).filter((o) => !tx || o.value !== "credit_card")} />}
          <DateField control={f.control} name="date" label={isIncome ? "Data prevista" : isCard ? "Data da compra" : "Data da compra / competência"} />
        </Grid>

        {isCard ? (
          <>
            <Grid>
              <SelectField control={f.control} name="card_id" label="Cartão" placeholder={cards.length ? undefined : "Cadastre um cartão primeiro"} options={cards} />
              <SelectField control={f.control} name="installments" label="Parcelas" numeric options={Array.from({ length: 24 }, (_, i) => ({ value: String(i + 1), label: i === 0 ? "À vista" : `${i + 1}x` }))} />
            </Grid>
            {preview.length > 0 && card && (
              <div className="rounded-lg border border-border bg-surface-2/60 p-3 text-xs text-fg-2 space-y-1 max-h-36 overflow-y-auto scroll-thin">
                {preview.map((p) => <div key={p.number} className="flex justify-between"><span>{p.total > 1 ? `Parcela ${p.number}/${p.total}` : "À vista"} · fatura {monthLabel(p.invoice_month)} (vence {formatDate(invoiceDates(p.invoice_month, card).due)})</span><Money value={p.amount} /></div>)}
              </div>
            )}
          </>
        ) : (
          <>
            <Grid>
              <DateField control={f.control} name="due_date" label="Vencimento" hint="Opcional" />
              <SelectField control={f.control} name="status" label="Status" options={[
                { value: "paid", label: isIncome ? "Recebido" : "Pago" }, { value: "pending", label: "Pendente" }, { value: "scheduled", label: "Agendado" },
                { value: "partial", label: isIncome ? "Parcialmente recebido" : "Parcialmente pago" }, { value: "cancelled", label: "Cancelado" },
              ]} />
              <SelectField control={f.control} name="account_id" label={isIncome ? "Conta de destino" : "Conta de pagamento"} placeholder="Selecione" options={accounts} />
              {(w.status === "paid" || w.status === "partial") && <DateField control={f.control} name="paid_date" label={isIncome ? "Data de recebimento" : "Data de pagamento"} hint="Se vazio, usa o vencimento ou a data" />}
              {w.status === "partial" && <MoneyField control={f.control} name="paid_amount" label="Valor já pago" />}
            </Grid>
            {!tx && (
              <Grid>
                <SelectField control={f.control} name="repeat" label="Recorrência" options={REPEAT_OPTIONS} hint={w.repeat ? "Gera lançamentos pendentes automaticamente a cada período" : undefined} />
                {w.repeat === "custom" && <TextField control={f.control} name="interval_days" label="Intervalo (dias)" type="number" numeric />}
              </Grid>
            )}
          </>
        )}
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          {!isIncome && <SwitchField control={f.control} name="fixed" label="Despesa fixa" />}
          {!isIncome && <SwitchField control={f.control} name="essential" label="Essencial" />}
        </div>
        <TextareaField control={f.control} name="notes" label="Observações" />
        {!isCard && !w.repeat && (
          <Field label="Comprovante" hint="PDF ou imagem até 5 MB">
            {tx ? <Attachments txId={tx.id} /> : <Input type="file" accept="application/pdf,image/*,text/plain" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="pt-2" />}
          </Field>
        )}
      </div>
      <Footer onCancel={onDone} loading={f.formState.isSubmitting} />
    </form>
  );
}

function Attachments({ txId }: { txId: string }) {
  const [list, setList] = React.useState<{ id: string; filename: string; size: number }[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(() => request<{ id: string; filename: string; size: number }[]>("GET", `/api/attachments?transaction_id=${txId}`).then(setList).catch(() => setList([])), [txId]);
  React.useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-2">
      {list?.map((a) => (
        <div key={a.id} className="flex items-center gap-2 text-sm rounded-lg border border-border px-3 py-2">
          <Paperclip className="size-4 text-fg-3" />
          <span className="flex-1 truncate">{a.filename}</span>
          <span className="text-xs text-fg-3">{(a.size / 1024).toFixed(0)} KB</span>
          <a href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer" className="p-1 text-fg-3 hover:text-fg" aria-label="Abrir" onClick={async (e) => {
            if (!isNativeApp()) return;
            e.preventDefault();
            try { const r = await fetch(`/api/attachments/${a.id}`); if (!r.ok) throw new Error("Não foi possível abrir o anexo"); await saveFileNative(await r.blob(), a.filename); } catch (err) { toast.error(errorMessage(err)); }
          }}><Download className="size-4" /></a>
          <button type="button" className="p-1 text-fg-3 hover:text-critical" aria-label="Remover anexo" onClick={async () => { await request("DELETE", `/api/attachments/${a.id}`); load(); refreshData(); }}><Trash2 className="size-4" /></button>
        </div>
      ))}
      <label className={cn("flex items-center justify-center gap-2 h-10 rounded-lg border border-dashed border-border-strong text-sm text-fg-3 cursor-pointer hover:text-fg", busy && "opacity-50")}>
        <Paperclip className="size-4" /> Anexar arquivo
        <input type="file" className="sr-only" accept="application/pdf,image/*,text/plain" onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setBusy(true);
          try {
            const fd = new FormData(); fd.append("file", file); fd.append("transaction_id", txId);
            await request("POST", "/api/attachments", fd);
            toast.success("Comprovante anexado");
            load(); refreshData();
          } catch (err) { handleServerError(err); } finally { setBusy(false); e.target.value = ""; }
        }} />
      </label>
    </div>
  );
}

/* ================================================================ Transferência */

const transferSchema = z.object({
  description: z.string().trim().min(1, "Informe a descrição").max(200),
  amount: S.cents,
  account_id: z.string().uuid("Selecione a conta de origem"),
  to_account_id: z.string().uuid("Selecione a conta de destino"),
  date: S.isoDate,
  status: z.enum(["paid", "scheduled"]),
  notes: z.string().max(2000).default(""),
}).refine((v) => v.account_id !== v.to_account_id, { path: ["to_account_id"], message: "Origem e destino devem ser diferentes" });

export function TransferForm({ tx, onDone }: { tx?: Transaction; onDone: Done }) {
  const { accounts, data } = useOptions();
  const f = useZodForm(transferSchema, { description: tx?.description ?? "Transferência entre contas", amount: tx?.amount, account_id: tx?.account_id ?? accounts[0]?.value ?? "", to_account_id: tx?.to_account_id ?? accounts[1]?.value ?? "", date: tx?.date ?? data.today, status: tx?.status === "scheduled" ? "scheduled" : "paid", notes: tx?.notes ?? "" });
  return (
    <form noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        const body = { kind: "transfer", ...v, paid_date: v.status === "paid" ? v.date : null, due_date: v.date };
        if (tx) await api.update("transactions", tx.id, body); else await api.create("transactions", body);
        toast.success("Transferência registrada");
        onDone();
      } catch (e) { handleServerError(e, f.setError); }
    })}>
      <p className="text-xs text-fg-3 mb-4">Transferências movimentam o saldo entre contas sem contar como receita ou despesa.</p>
      <div className="space-y-4">
        <Grid>
          <SelectField control={f.control} name="account_id" label="De" placeholder="Selecione" options={accounts} />
          <SelectField control={f.control} name="to_account_id" label="Para" placeholder="Selecione" options={accounts} />
          <MoneyField control={f.control} name="amount" label="Valor" autoFocus />
          <DateField control={f.control} name="date" label="Data" />
          <TextField control={f.control} name="description" label="Descrição" />
          <SelectField control={f.control} name="status" label="Status" options={[{ value: "paid", label: "Realizada" }, { value: "scheduled", label: "Agendada" }]} />
        </Grid>
        <TextareaField control={f.control} name="notes" label="Observações" />
      </div>
      <Footer onCancel={onDone} loading={f.formState.isSubmitting} />
    </form>
  );
}

/* ================================================================ Baixa de pagamento */

export function PayForm({ tx, onDone }: { tx: Transaction; onDone: Done }) {
  const { accounts, data } = useOptions();
  const remaining = tx.amount - (tx.status === "partial" ? tx.paid_amount : 0);
  const schema = S.payActionSchema.extend({ amount: S.cents.max(remaining, `Máximo de ${formatMoney(remaining)}`) });
  const f = useZodForm(schema, { id: tx.id, amount: remaining, account_id: tx.account_id ?? accounts[0]?.value ?? "", paid_date: data.today });
  const income = tx.kind === "income";
  return (
    <form noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        await api.action("pay", v);
        toast.success(v.amount < remaining ? "Pagamento parcial registrado" : income ? "Recebimento confirmado" : "Pagamento registrado");
        onDone();
      } catch (e) { handleServerError(e, f.setError); }
    })}>
      <div className="rounded-lg bg-surface-2 border border-border p-3 mb-4 text-sm flex justify-between">
        <span className="text-fg-2 truncate">{tx.description}</span>
        <span>Em aberto: <Money value={remaining} className="font-semibold" /></span>
      </div>
      <div className="space-y-4">
        <Grid>
          <MoneyField control={f.control} name="amount" label={income ? "Valor recebido" : "Valor pago"} hint="Informe um valor menor para pagamento parcial" autoFocus />
          <DateField control={f.control} name="paid_date" label="Data" />
        </Grid>
        <SelectField control={f.control} name="account_id" label={income ? "Conta de destino" : "Conta de pagamento"} placeholder="Selecione" options={accounts} hint="O saldo desta conta será atualizado" />
      </div>
      <Footer onCancel={onDone} loading={f.formState.isSubmitting} label={income ? "Confirmar recebimento" : "Confirmar pagamento"} />
    </form>
  );
}

/* ================================================================ Cartão */

export function CardForm({ card, onDone }: { card?: Card; onDone: Done }) {
  const { accounts } = useOptions();
  const f = useZodForm(S.cardSchema, card ? { ...card, brand: card.brand as (typeof S.BRANDS)[number] } : { name: "", institution: "", brand: "mastercard", limit_amount: undefined as unknown as number, closing_day: 1, due_day: 10, account_id: accounts[0]?.value ?? "", color: "#10b981", active: true });
  return (
    <form noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        if (card) await api.update("cards", card.id, v); else await api.create("cards", v);
        toast.success("Cartão salvo");
        onDone();
      } catch (e) { handleServerError(e, f.setError); }
    })}>
      <div className="space-y-4">
        <Grid>
          <TextField control={f.control} name="name" label="Nome" placeholder="Ex.: Nubank Ultravioleta" autoFocus />
          <TextField control={f.control} name="institution" label="Instituição financeira" />
          <SelectField control={f.control} name="brand" label="Bandeira" options={options(BRAND_LABEL)} />
          <MoneyField control={f.control} name="limit_amount" label="Limite total" />
          <TextField control={f.control} name="closing_day" label="Dia de fechamento" type="number" numeric hint="Compras a partir deste dia entram na fatura seguinte" />
          <TextField control={f.control} name="due_day" label="Dia de vencimento" type="number" numeric />
          <SelectField control={f.control} name="account_id" label="Conta para pagamento" placeholder="Nenhuma" options={accounts} />
        </Grid>
        <ColorField control={f.control} name="color" label="Cor" />
        <SwitchField control={f.control} name="active" label="Cartão ativo" />
      </div>
      <Footer onCancel={onDone} loading={f.formState.isSubmitting} />
    </form>
  );
}

export function CardPurchaseForm({ purchase, cardId, onDone }: { purchase?: CardPurchase; cardId?: string; onDone: Done }) {
  const { cards, cats, subcats, data } = useOptions();
  const f = useZodForm(S.cardPurchaseSchema, purchase ?? { card_id: cardId ?? cards[0]?.value ?? "", description: "", amount: undefined as unknown as number, installments: 1, purchase_date: data.today, category_id: "", subcategory: "", fixed: false, essential: false, notes: "" });
  const w = useWatch({ control: f.control });
  const card = data.cards.find((c) => c.id === w.card_id);
  const preview = card && w.amount && w.purchase_date ? planInstallments(w.amount, w.installments || 1, w.purchase_date, card) : [];
  return (
    <form noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        if (purchase) await api.update("card_purchases", purchase.id, v); else await api.create("card_purchases", v);
        toast.success("Compra salva");
        onDone();
      } catch (e) { handleServerError(e, f.setError); }
    })}>
      <SubcategoryList items={subcats} />
      {purchase && <p className="text-xs text-warning mb-4">Alterar valor, parcelas, data ou cartão redistribui todas as parcelas (antecipações desta compra serão desfeitas).</p>}
      <div className="space-y-4">
        <Grid>
          <TextField control={f.control} name="description" label="Descrição" autoFocus />
          <MoneyField control={f.control} name="amount" label="Valor total" />
          <SelectField control={f.control} name="card_id" label="Cartão" options={cards} />
          <SelectField control={f.control} name="installments" label="Parcelas" numeric options={Array.from({ length: 24 }, (_, i) => ({ value: String(i + 1), label: i === 0 ? "À vista" : `${i + 1}x` }))} />
          <DateField control={f.control} name="purchase_date" label="Data da compra" />
          <SelectField control={f.control} name="category_id" label="Categoria" placeholder="Sem categoria" options={cats("expense", purchase?.category_id)} />
          <TextField control={f.control} name="subcategory" label="Subcategoria" list={SUBCAT_LIST} />
        </Grid>
        {preview.length > 0 && card && (
          <div className="rounded-lg border border-border bg-surface-2/60 p-3 text-xs text-fg-2 space-y-1 max-h-36 overflow-y-auto scroll-thin">
            {preview.map((p) => <div key={p.number} className="flex justify-between"><span>{p.total > 1 ? `${p.number}/${p.total}` : "À vista"} · fatura de {monthLabel(p.invoice_month)}</span><Money value={p.amount} /></div>)}
          </div>
        )}
        <div className="flex gap-8"><SwitchField control={f.control} name="fixed" label="Fixa" /><SwitchField control={f.control} name="essential" label="Essencial" /></div>
        <TextareaField control={f.control} name="notes" label="Observações" />
      </div>
      <Footer onCancel={onDone} loading={f.formState.isSubmitting} />
    </form>
  );
}

export function InvoicePaymentForm({ cardId, invoiceKey, remaining, onDone }: { cardId: string; invoiceKey: MonthKey; remaining: number; onDone: Done }) {
  const { accounts, data } = useOptions();
  const card = data.cards.find((c) => c.id === cardId);
  const schema = S.invoicePaymentSchema.extend({ amount: S.cents.max(remaining, `Máximo de ${formatMoney(remaining)}`) });
  const f = useZodForm(schema, { card_id: cardId, invoice_month: invoiceKey, amount: remaining, account_id: card?.account_id ?? accounts[0]?.value ?? "", paid_date: data.today });
  return (
    <form noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        await api.action("pay-invoice", v);
        toast.success(v.amount < remaining ? "Pagamento parcial da fatura registrado" : "Fatura paga");
        onDone();
      } catch (e) { handleServerError(e, f.setError); }
    })}>
      <p className="text-xs text-fg-3 mb-4">O pagamento da fatura reduz o saldo da conta, mas não é contado como despesa: as compras já foram registradas individualmente.</p>
      <div className="space-y-4">
        <Grid>
          <MoneyField control={f.control} name="amount" label="Valor do pagamento" hint={`Saldo da fatura: ${formatMoney(remaining)}`} autoFocus />
          <DateField control={f.control} name="paid_date" label="Data" />
        </Grid>
        <SelectField control={f.control} name="account_id" label="Conta debitada" placeholder="Selecione" options={accounts} />
      </div>
      <Footer onCancel={onDone} loading={f.formState.isSubmitting} label="Pagar fatura" />
    </form>
  );
}

/* ================================================================ Recorrência / assinatura */

export function RecurrenceForm({ rec, subscription, onDone }: { rec?: Recurrence; subscription?: boolean; onDone: Done }) {
  const { accounts, cards, cats, data } = useOptions();
  const f = useZodForm(S.recurrenceSchema, rec ?? {
    kind: "expense", description: "", amount: undefined as unknown as number, category_id: data.categories.find((c) => c.name === "Assinaturas" && subscription)?.id ?? "", subcategory: "",
    account_id: accounts[0]?.value ?? "", card_id: "", payment_method: "pix", frequency: "monthly", interval_days: null, start_date: data.today, next_date: null, end_date: null,
    status: "active", is_subscription: !!subscription, renewal_date: null, cancelled_at: null, fixed: true, essential: !subscription, notes: "",
  });
  const w = useWatch({ control: f.control });
  return (
    <form noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        const body = { ...v, card_id: v.payment_method === "credit_card" ? v.card_id : null };
        if (body.payment_method === "credit_card" && !body.card_id) return f.setError("card_id", { message: "Selecione o cartão" });
        if (rec) await api.update("recurrences", rec.id, body); else await api.create("recurrences", body);
        toast.success(rec ? "Recorrência atualizada" : "Recorrência criada");
        onDone();
      } catch (e) { handleServerError(e, f.setError); }
    })}>
      <div className="space-y-4">
        <Grid>
          <TextField control={f.control} name="description" label={w.is_subscription ? "Serviço" : "Descrição"} placeholder={w.is_subscription ? "Ex.: Streaming, academia, software" : ""} autoFocus />
          <MoneyField control={f.control} name="amount" label="Valor por cobrança" hint={rec ? "Alterações de valor ficam no histórico de reajustes" : undefined} />
          {!w.is_subscription && <SelectField control={f.control} name="kind" label="Tipo" options={[{ value: "expense", label: "Despesa" }, { value: "income", label: "Receita" }]} />}
          <SelectField control={f.control} name="frequency" label="Frequência" options={options(FREQUENCY_LABEL)} />
          {w.frequency === "custom" && <TextField control={f.control} name="interval_days" label="Intervalo em dias" type="number" numeric />}
          <SelectField control={f.control} name="category_id" label="Categoria" placeholder="Sem categoria" options={cats(w.kind ?? "expense", rec?.category_id)} />
          {w.kind === "expense" && <SelectField control={f.control} name="payment_method" label="Forma de pagamento" options={options(PAYMENT_METHOD_LABEL)} />}
          {w.payment_method === "credit_card" && w.kind === "expense"
            ? <SelectField control={f.control} name="card_id" label="Cartão" placeholder="Selecione" options={cards} />
            : <SelectField control={f.control} name="account_id" label="Conta" placeholder="Selecione" options={accounts} />}
          <DateField control={f.control} name="start_date" label="Primeira cobrança" />
          {rec && <DateField control={f.control} name="next_date" label="Próxima cobrança" />}
          <DateField control={f.control} name="end_date" label="Término (opcional)" />
          {w.is_subscription && <DateField control={f.control} name="renewal_date" label="Data de renovação" />}
          {rec && <SelectField control={f.control} name="status" label="Status" options={[{ value: "active", label: "Ativa" }, { value: "paused", label: "Pausada" }, { value: "cancelled", label: "Cancelada" }]} />}
          {w.status === "cancelled" && <DateField control={f.control} name="cancelled_at" label="Data de cancelamento" />}
        </Grid>
        <div className="flex flex-wrap gap-8">
          <SwitchField control={f.control} name="is_subscription" label="É uma assinatura" />
          <SwitchField control={f.control} name="essential" label="Essencial" />
        </div>
        <TextareaField control={f.control} name="notes" label="Observações" />
      </div>
      <Footer onCancel={onDone} loading={f.formState.isSubmitting} />
    </form>
  );
}

/* ================================================================ Orçamento */

export function BudgetForm({ budget, month, onDone }: { budget?: Budget; month: MonthKey; onDone: Done }) {
  const { cats, data } = useOptions();
  const used = new Set(data.budgets.filter((b) => b.month === month && b.id !== budget?.id).map((b) => b.category_id));
  const f = useZodForm(S.budgetSchema, budget ?? { category_id: "", month, amount: undefined as unknown as number });
  return (
    <form noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        if (budget) await api.update("budgets", budget.id, v); else await api.create("budgets", v);
        toast.success("Orçamento salvo");
        onDone();
      } catch (e) { handleServerError(e, f.setError); }
    })}>
      <div className="space-y-4">
        <Grid>
          <SelectField control={f.control} name="category_id" label="Categoria" placeholder="Selecione" options={cats("expense").filter((c) => !used.has(c.value))} />
          <MoneyField control={f.control} name="amount" label="Limite mensal" />
          <TextField control={f.control} name="month" label="Mês" type="month" />
        </Grid>
      </div>
      <Footer onCancel={onDone} loading={f.formState.isSubmitting} />
    </form>
  );
}

/* ================================================================ Investimentos */

export function InvestmentForm({ inv, onDone }: { inv?: Investment; onDone: Done }) {
  const { accounts, data } = useOptions();
  const createSchema = S.investmentSchema.extend({ initial_amount: z.number().int().nullable().optional(), initial_quantity: z.number().nullable().optional(), initial_account: z.string().nullable().optional() });
  const f = useZodForm(createSchema, inv ? { ...inv } : { name: "", ticker: "", type: "cdb", institution: "", liquidity: "daily", acquisition_date: data.today, maturity_date: null, valuation_mode: "manual", current_price: null, current_value: null, value_updated_at: null, active: true, notes: "", initial_amount: null, initial_quantity: null, initial_account: "" });
  const w = useWatch({ control: f.control });
  return (
    <form noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        const { initial_amount, initial_quantity, initial_account, ...body } = v;
        if (inv) await api.update("investments", inv.id, body);
        else {
          const created = await api.create<Investment>("investments", body);
          if (initial_amount && initial_amount > 0) {
            await api.create("investment_movements", { investment_id: created.id, kind: "buy", date: v.acquisition_date ?? data.today, quantity: initial_quantity ?? 0, amount: initial_amount, account_id: initial_account || null });
          }
        }
        toast.success("Investimento salvo");
        onDone();
      } catch (e) { handleServerError(e, f.setError); }
    })}>
      <div className="space-y-4">
        <Grid>
          <TextField control={f.control} name="name" label="Nome" placeholder="Ex.: CDB Banco X 110% CDI" autoFocus />
          <TextField control={f.control} name="ticker" label="Ticker / código" placeholder="Ex.: PETR4" />
          <SelectField control={f.control} name="type" label="Tipo de ativo" options={options(INVESTMENT_TYPE_LABEL)} />
          <TextField control={f.control} name="institution" label="Instituição / corretora" />
          <SelectField control={f.control} name="valuation_mode" label="Forma de avaliação" options={[{ value: "manual", label: "Valor total (renda fixa, fundos, previdência)" }, { value: "quantity", label: "Quantidade × preço (ações, FIIs, ETFs, cripto)" }]} />
          <SelectField control={f.control} name="liquidity" label="Liquidez" options={options(LIQUIDITY_LABEL)} />
          <DateField control={f.control} name="acquisition_date" label="Data de aquisição" />
          <DateField control={f.control} name="maturity_date" label="Vencimento (se houver)" />
        </Grid>
        {!inv && (
          <div className="rounded-lg border border-border p-3 space-y-3">
            <p className="text-xs font-medium text-fg-2">Aporte inicial (opcional)</p>
            <Grid cols={3}>
              <MoneyField control={f.control} name="initial_amount" label="Valor aplicado" />
              {w.valuation_mode === "quantity" && <TextField control={f.control} name="initial_quantity" label="Quantidade" type="number" numeric />}
              <SelectField control={f.control} name="initial_account" label="Debitar da conta" placeholder="Não debitar" options={accounts} />
            </Grid>
            <p className="text-xs text-fg-3">Aportes saem da conta escolhida sem serem contados como despesa.</p>
          </div>
        )}
        {inv && <SwitchField control={f.control} name="active" label="Posição ativa" hint="Desative quando a posição for totalmente encerrada" />}
        <TextareaField control={f.control} name="notes" label="Observações" />
      </div>
      <Footer onCancel={onDone} loading={f.formState.isSubmitting} />
    </form>
  );
}

export function MovementForm({ investmentId, kind = "buy", onDone }: { investmentId: string; kind?: "buy" | "sell" | "income"; onDone: Done }) {
  const { accounts, data } = useOptions();
  const inv = data.investments.find((i) => i.id === investmentId);
  const f = useZodForm(S.investmentMovementSchema, { investment_id: investmentId, kind, date: data.today, quantity: 0, amount: undefined as unknown as number, account_id: accounts[0]?.value ?? "", notes: "" });
  const w = useWatch({ control: f.control });
  return (
    <form noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        await api.create("investment_movements", { ...v, quantity: inv?.valuation_mode === "quantity" && v.kind !== "income" ? v.quantity : 0 });
        toast.success("Movimentação registrada");
        onDone();
      } catch (e) { handleServerError(e, f.setError); }
    })}>
      <p className="text-xs text-fg-3 mb-4">{inv?.name}. Aportes e resgates movimentam a conta escolhida, mas não são receitas nem despesas. Proventos entram como receita.</p>
      <div className="space-y-4">
        <Grid>
          <SelectField control={f.control} name="kind" label="Tipo" options={[{ value: "buy", label: "Aporte / compra" }, { value: "sell", label: "Resgate / venda" }, { value: "income", label: "Dividendos / rendimentos" }]} />
          <DateField control={f.control} name="date" label="Data" />
          <MoneyField control={f.control} name="amount" label="Valor total" autoFocus />
          {inv?.valuation_mode === "quantity" && w.kind !== "income" && <TextField control={f.control} name="quantity" label="Quantidade" type="number" numeric />}
          <SelectField control={f.control} name="account_id" label={w.kind === "buy" ? "Debitar da conta" : "Creditar na conta"} placeholder="Não movimentar conta" options={accounts} />
        </Grid>
        <TextareaField control={f.control} name="notes" label="Observações" />
      </div>
      <Footer onCancel={onDone} loading={f.formState.isSubmitting} />
    </form>
  );
}

const valuationForm = z.object({ date: S.isoDate, value: S.centsZero.optional(), unit_price: z.number().positive("Informe o preço").optional() });

export function ValuationForm({ entity, id, onDone }: { entity: "investment" | "asset"; id: string; onDone: Done }) {
  const { data, engine } = useFinance();
  const inv = entity === "investment" ? data.investments.find((i) => i.id === id) : undefined;
  const asset = entity === "asset" ? data.assets.find((a) => a.id === id) : undefined;
  const pos = inv ? engine.positions.find((p) => p.investment.id === id) : undefined;
  const byQty = inv?.valuation_mode === "quantity";
  const f = useZodForm(valuationForm, { date: data.today, value: asset?.current_value ?? pos?.currentValue, unit_price: inv?.current_price ? inv.current_price / 100 : undefined });
  return (
    <form noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        let value = v.value ?? 0;
        let unit: number | undefined;
        if (byQty) {
          if (!v.unit_price) return f.setError("unit_price", { message: "Informe o preço" });
          unit = Math.round(v.unit_price * 100 * 1e6) / 1e6;
          value = Math.round((pos?.quantity ?? 0) * unit);
        } else if (v.value === undefined || v.value === null) return f.setError("value", { message: "Informe o valor" });
        await api.create("valuations", { entity, entity_id: id, date: v.date, value, unit_price: unit });
        toast.success("Valor atualizado");
        onDone();
      } catch (e) { handleServerError(e, f.setError); }
    })}>
      <p className="text-xs text-fg-3 mb-4">Atualização manual. O histórico de avaliações alimenta os gráficos de evolução.</p>
      <Grid>
        {byQty ? <TextField control={f.control} name="unit_price" label={`Preço por unidade (R$) · ${pos?.quantity.toLocaleString("pt-BR")} un.`} type="number" numeric autoFocus /> : <MoneyField control={f.control} name="value" label="Valor atual" autoFocus />}
        <DateField control={f.control} name="date" label="Data de referência" />
      </Grid>
      <Footer onCancel={onDone} loading={f.formState.isSubmitting} />
    </form>
  );
}

/* ================================================================ Dívidas */

export function DebtForm({ debt, onDone }: { debt?: Debt; onDone: Done }) {
  const { accounts, cats, data } = useOptions();
  const debtCat = data.categories.find((c) => c.kind === "expense" && c.name.startsWith("Dívidas"))?.id ?? "";
  const createF = useZodForm(S.debtSchema, { name: "", type: "loan", creditor: "", original_amount: undefined as unknown as number, interest_rate: 0, system: "price", installments: 12, first_due_date: data.today, account_id: accounts[0]?.value ?? "", category_id: debtCat, paid_installments: 0, notes: "" });
  const editF = useZodForm(S.debtUpdateSchema, debt ? { name: debt.name, creditor: debt.creditor, account_id: debt.account_id ?? "", category_id: debt.category_id ?? "", status: debt.status, notes: debt.notes } : { name: "" });
  const w = useWatch({ control: createF.control });
  if (debt) {
    return (
      <form noValidate onSubmit={editF.handleSubmit(async (v) => {
        try { await api.update("debts", debt.id, v); toast.success("Dívida atualizada"); onDone(); } catch (e) { handleServerError(e, editF.setError); }
      })}>
        <p className="text-xs text-fg-3 mb-4">Valor, taxa e prazo definem o cronograma e não podem ser alterados. Para renegociações, cadastre uma nova dívida.</p>
        <div className="space-y-4">
          <Grid>
            <TextField control={editF.control} name="name" label="Nome" />
            <TextField control={editF.control} name="creditor" label="Credor" />
            <SelectField control={editF.control} name="account_id" label="Conta de pagamento" placeholder="Nenhuma" options={accounts} />
            <SelectField control={editF.control} name="category_id" label="Categoria" placeholder="Sem categoria" options={cats("expense")} />
            <SelectField control={editF.control} name="status" label="Status" options={[{ value: "active", label: "Ativa" }, { value: "settled", label: "Quitada" }, { value: "cancelled", label: "Cancelada" }]} />
          </Grid>
          <TextareaField control={editF.control} name="notes" label="Observações" />
        </div>
        <Footer onCancel={onDone} loading={editF.formState.isSubmitting} />
      </form>
    );
  }
  const preview = w.original_amount && w.installments && w.first_due_date && w.system ? buildSchedule(w.original_amount, Number(w.interest_rate) || 0, Math.min(Number(w.installments), 600), w.system, w.first_due_date) : [];
  const total = preview.reduce((s, r) => s + r.amount, 0);
  return (
    <form noValidate onSubmit={createF.handleSubmit(async (v) => {
      try { await api.create("debts", v); toast.success("Dívida cadastrada com cronograma de parcelas"); onDone(); } catch (e) { handleServerError(e, createF.setError); }
    })}>
      <div className="space-y-4">
        <Grid>
          <TextField control={createF.control} name="name" label="Nome" placeholder="Ex.: Financiamento do carro" autoFocus />
          <SelectField control={createF.control} name="type" label="Tipo" options={options(DEBT_TYPE_LABEL)} />
          <TextField control={createF.control} name="creditor" label="Credor" />
          <MoneyField control={createF.control} name="original_amount" label="Valor original (principal)" />
          <TextField control={createF.control} name="interest_rate" label="Taxa de juros (% ao mês)" type="number" numeric />
          <SelectField control={createF.control} name="system" label="Sistema de amortização" options={Object.entries(SYSTEM_LABEL).map(([value, label]) => ({ value, label }))} />
          <TextField control={createF.control} name="installments" label="Quantidade de parcelas" type="number" numeric />
          <DateField control={createF.control} name="first_due_date" label="Vencimento da 1ª parcela" />
          <TextField control={createF.control} name="paid_installments" label="Parcelas já pagas" type="number" numeric hint="Pagas antes do cadastro; não alteram saldos" />
          <SelectField control={createF.control} name="account_id" label="Conta de pagamento" placeholder="Nenhuma" options={accounts} />
          <SelectField control={createF.control} name="category_id" label="Categoria" placeholder="Sem categoria" options={cats("expense")} />
        </Grid>
        {preview.length > 0 && (
          <div className="rounded-lg border border-border bg-surface-2/60 p-3 text-sm grid grid-cols-3 gap-3">
            <div><p className="text-xs text-fg-3">1ª parcela</p><Money value={preview[0].amount} className="font-medium" /></div>
            <div><p className="text-xs text-fg-3">Custo total</p><Money value={total} className="font-medium" /></div>
            <div><p className="text-xs text-fg-3">Juros totais</p><Money value={total - (w.original_amount ?? 0)} className="font-medium" /></div>
          </div>
        )}
        <TextareaField control={createF.control} name="notes" label="Observações" />
      </div>
      <Footer onCancel={onDone} loading={createF.formState.isSubmitting} />
    </form>
  );
}

/* ================================================================ Metas */

export function GoalForm({ goal, onDone }: { goal?: Goal; onDone: Done }) {
  const { data } = useFinance();
  const f = useZodForm(S.goalSchema, goal ?? { name: "", type: "emergency", target_amount: undefined as unknown as number, deadline: null, linked_type: "manual", linked_id: null, color: "#10b981", status: "active", notes: "" });
  const w = useWatch({ control: f.control });
  const linkOptions = w.linked_type === "account" ? data.accounts.map((a) => ({ value: a.id, label: a.name })) : data.investments.map((i) => ({ value: i.id, label: i.name }));
  return (
    <form noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        if (goal) await api.update("goals", goal.id, v); else await api.create("goals", v);
        toast.success("Meta salva");
        onDone();
      } catch (e) { handleServerError(e, f.setError); }
    })}>
      <div className="space-y-4">
        <Grid>
          <TextField control={f.control} name="name" label="Nome da meta" autoFocus />
          <SelectField control={f.control} name="type" label="Tipo" options={options(GOAL_TYPE_LABEL)} />
          <MoneyField control={f.control} name="target_amount" label="Valor desejado" />
          <DateField control={f.control} name="deadline" label="Prazo" />
          <SelectField control={f.control} name="linked_type" label="Como acompanhar o valor acumulado" options={[{ value: "manual", label: "Aportes registrados na meta" }, { value: "account", label: "Saldo de uma conta" }, { value: "investment", label: "Valor de um investimento" }]} />
          {w.linked_type !== "manual" && <SelectField control={f.control} name="linked_id" label="Vínculo" placeholder="Selecione" options={linkOptions} />}
          {goal && <SelectField control={f.control} name="status" label="Status" options={[{ value: "active", label: "Ativa" }, { value: "completed", label: "Concluída" }, { value: "archived", label: "Arquivada" }]} />}
        </Grid>
        <p className="text-xs text-fg-3">Metas são reservas de propósito: não somam ao patrimônio, evitando contar o mesmo dinheiro duas vezes.</p>
        <ColorField control={f.control} name="color" label="Cor" />
        <TextareaField control={f.control} name="notes" label="Observações" />
      </div>
      <Footer onCancel={onDone} loading={f.formState.isSubmitting} />
    </form>
  );
}

export function ContributionForm({ goalId, onDone }: { goalId: string; onDone: Done }) {
  const { data } = useFinance();
  const f = useZodForm(S.goalContributionSchema, { goal_id: goalId, date: data.today, amount: undefined as unknown as number, notes: "" });
  return (
    <form noValidate onSubmit={f.handleSubmit(async (v) => {
      try { await api.create("goal_contributions", v); toast.success("Aporte registrado"); onDone(); } catch (e) { handleServerError(e, f.setError); }
    })}>
      <div className="space-y-4">
        <Grid>
          <MoneyField control={f.control} name="amount" label="Valor" allowNegative hint="Use − para retiradas" autoFocus />
          <DateField control={f.control} name="date" label="Data" />
        </Grid>
        <TextareaField control={f.control} name="notes" label="Observações" />
      </div>
      <Footer onCancel={onDone} loading={f.formState.isSubmitting} />
    </form>
  );
}

/* ================================================================ Patrimônio */

export function AssetForm({ asset, onDone }: { asset?: Asset; onDone: Done }) {
  const f = useZodForm(S.assetSchema, asset ?? { name: "", type: "vehicle", acquisition_date: null, purchase_value: 0, current_value: undefined as unknown as number, active: true, notes: "" });
  return (
    <form noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        if (asset) await api.update("assets", asset.id, v); else await api.create("assets", v);
        toast.success("Bem salvo");
        onDone();
      } catch (e) { handleServerError(e, f.setError); }
    })}>
      <div className="space-y-4">
        <Grid>
          <TextField control={f.control} name="name" label="Nome" autoFocus />
          <SelectField control={f.control} name="type" label="Tipo" options={options(ASSET_TYPE_LABEL)} />
          <MoneyField control={f.control} name="purchase_value" label="Valor de aquisição" />
          <MoneyField control={f.control} name="current_value" label="Valor atual estimado" />
          <DateField control={f.control} name="acquisition_date" label="Data de aquisição" />
        </Grid>
        <SwitchField control={f.control} name="active" label="Ativo no patrimônio" hint="Desative quando o bem for vendido" />
        <TextareaField control={f.control} name="notes" label="Observações" />
      </div>
      <Footer onCancel={onDone} loading={f.formState.isSubmitting} />
    </form>
  );
}

export { Badge };
