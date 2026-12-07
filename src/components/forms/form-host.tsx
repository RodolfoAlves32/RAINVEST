"use client";

import * as React from "react";
import { Modal } from "@/components/ui";
import * as F from "./entity-forms";
import type { Account, Asset, Budget, Card, CardPurchase, Category, Debt, Goal, Investment, Recurrence, Transaction } from "@/lib/types";
import type { MonthKey } from "@/lib/dates";

export type FormRequest =
  | { type: "transaction"; kind?: "income" | "expense"; tx?: Transaction; defaults?: Partial<Transaction> }
  | { type: "transfer"; tx?: Transaction }
  | { type: "pay"; tx: Transaction }
  | { type: "account"; account?: Account }
  | { type: "category"; category?: Category; kind?: "income" | "expense" }
  | { type: "card"; card?: Card }
  | { type: "cardPurchase"; purchase?: CardPurchase; cardId?: string }
  | { type: "invoicePayment"; cardId: string; invoiceKey: MonthKey; remaining: number }
  | { type: "recurrence"; rec?: Recurrence; subscription?: boolean }
  | { type: "budget"; budget?: Budget; month: MonthKey }
  | { type: "investment"; inv?: Investment }
  | { type: "movement"; investmentId: string; kind?: "buy" | "sell" | "income" }
  | { type: "valuation"; entity: "investment" | "asset"; id: string }
  | { type: "debt"; debt?: Debt }
  | { type: "goal"; goal?: Goal }
  | { type: "contribution"; goalId: string }
  | { type: "asset"; asset?: Asset };

const Ctx = React.createContext<{ open: (r: FormRequest) => void }>({ open: () => {} });
export const useForms = () => React.useContext(Ctx);

function titleOf(r: FormRequest): { title: string; size?: "md" | "lg" } {
  switch (r.type) {
    case "transaction": return { title: r.tx ? "Editar lançamento" : r.defaults ? "Duplicar lançamento" : r.kind === "income" ? "Nova receita" : "Nova despesa", size: "lg" };
    case "transfer": return { title: r.tx ? "Editar transferência" : "Transferência entre contas" };
    case "pay": return { title: r.tx.kind === "income" ? "Confirmar recebimento" : "Registrar pagamento" };
    case "account": return { title: r.account ? "Editar conta" : "Nova conta" };
    case "category": return { title: r.category ? "Editar categoria" : "Nova categoria" };
    case "card": return { title: r.card ? "Editar cartão" : "Novo cartão de crédito", size: "lg" };
    case "cardPurchase": return { title: r.purchase ? "Editar compra" : "Nova compra no cartão", size: "lg" };
    case "invoicePayment": return { title: "Pagar fatura" };
    case "recurrence": return { title: r.rec ? (r.rec.is_subscription ? "Editar assinatura" : "Editar recorrência") : r.subscription ? "Nova assinatura" : "Nova recorrência", size: "lg" };
    case "budget": return { title: r.budget ? "Editar orçamento" : "Novo orçamento" };
    case "investment": return { title: r.inv ? "Editar investimento" : "Novo investimento", size: "lg" };
    case "movement": return { title: "Movimentação do investimento" };
    case "valuation": return { title: "Atualizar valor" };
    case "debt": return { title: r.debt ? "Editar dívida" : "Nova dívida ou financiamento", size: "lg" };
    case "goal": return { title: r.goal ? "Editar meta" : "Nova meta", size: "lg" };
    case "contribution": return { title: "Registrar aporte na meta" };
    case "asset": return { title: r.asset ? "Editar bem" : "Novo bem" };
  }
}

export function FormHost({ children }: { children: React.ReactNode }) {
  const [req, setReq] = React.useState<FormRequest | null>(null);
  const [open, setOpen] = React.useState(false);
  const [seq, setSeq] = React.useState(0);
  const show = React.useCallback((r: FormRequest) => { setReq(r); setSeq((n) => n + 1); setOpen(true); }, []);
  const done = () => setOpen(false);
  const body = () => {
    if (!req) return null;
    switch (req.type) {
      case "transaction": return <F.TransactionForm tx={req.tx} kind={req.kind} defaults={req.defaults} onDone={done} />;
      case "transfer": return <F.TransferForm tx={req.tx} onDone={done} />;
      case "pay": return <F.PayForm tx={req.tx} onDone={done} />;
      case "account": return <F.AccountForm account={req.account} onDone={done} />;
      case "category": return <F.CategoryForm category={req.category} kind={req.kind} onDone={done} />;
      case "card": return <F.CardForm card={req.card} onDone={done} />;
      case "cardPurchase": return <F.CardPurchaseForm purchase={req.purchase} cardId={req.cardId} onDone={done} />;
      case "invoicePayment": return <F.InvoicePaymentForm cardId={req.cardId} invoiceKey={req.invoiceKey} remaining={req.remaining} onDone={done} />;
      case "recurrence": return <F.RecurrenceForm rec={req.rec} subscription={req.subscription} onDone={done} />;
      case "budget": return <F.BudgetForm budget={req.budget} month={req.month} onDone={done} />;
      case "investment": return <F.InvestmentForm inv={req.inv} onDone={done} />;
      case "movement": return <F.MovementForm investmentId={req.investmentId} kind={req.kind} onDone={done} />;
      case "valuation": return <F.ValuationForm entity={req.entity} id={req.id} onDone={done} />;
      case "debt": return <F.DebtForm debt={req.debt} onDone={done} />;
      case "goal": return <F.GoalForm goal={req.goal} onDone={done} />;
      case "contribution": return <F.ContributionForm goalId={req.goalId} onDone={done} />;
      case "asset": return <F.AssetForm asset={req.asset} onDone={done} />;
    }
  };
  const meta = req ? titleOf(req) : { title: "" };
  return (
    <Ctx.Provider value={{ open: show }}>
      {children}
      <Modal open={open} onOpenChange={setOpen} title={meta.title} size={meta.size}>
        {/* a chave força um formulário novo a cada abertura */}
        {req && <React.Fragment key={seq}>{body()}</React.Fragment>}
      </Modal>
    </Ctx.Provider>
  );
}
