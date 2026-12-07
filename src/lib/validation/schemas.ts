import { z } from "zod";
import { isValidISO } from "../dates";

/* Validações compartilhadas entre formulários (cliente) e API (servidor). */

const emptyToNull = (v: unknown) => (v === "" || v === undefined ? null : v);

export const isoDate = z.string({ error: "Informe a data" }).refine(isValidISO, "Data inválida");
export const optDate = z.preprocess(emptyToNull, isoDate.nullable());
export const optId = z.preprocess(emptyToNull, z.string().uuid("Seleção inválida").nullable());
export const reqId = (msg = "Selecione uma opção") => z.string({ error: msg }).uuid(msg);
export const cents = z.number({ error: "Informe o valor" }).int("Valor inválido").positive("O valor deve ser maior que zero").max(1_000_000_000_000, "Valor muito alto");
export const centsAny = z.number({ error: "Informe o valor" }).int("Valor inválido").min(-1_000_000_000_000).max(1_000_000_000_000);
export const centsZero = z.number({ error: "Informe o valor" }).int("Valor inválido").min(0, "O valor não pode ser negativo").max(1_000_000_000_000);
const text = (max = 200) => z.string().trim().max(max, `Máximo de ${max} caracteres`);
const reqText = (msg: string, max = 120) => z.string({ error: msg }).trim().min(1, msg).max(max, `Máximo de ${max} caracteres`);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida");

export const ACCOUNT_TYPES = ["checking", "savings", "digital", "wallet", "investment", "international", "business", "other"] as const;
export const accountSchema = z.object({
  name: reqText("Informe o nome da conta"),
  institution: text(120).default(""),
  type: z.enum(ACCOUNT_TYPES, { error: "Selecione o tipo" }),
  initial_balance: centsAny.default(0),
  color: color.default("#10b981"),
  icon: text(40).default("landmark"),
  active: z.boolean().default(true),
  include_in_total: z.boolean().default(true),
});

export const categorySchema = z.object({
  name: reqText("Informe o nome da categoria", 60),
  kind: z.enum(["income", "expense"]),
  color: color.default("#10b981"),
  icon: text(40).default("tag"),
  archived: z.boolean().default(false),
});

export const TX_KINDS = ["income", "expense", "transfer", "card_payment", "invest_contribution", "invest_withdrawal", "invest_income", "debt_payment"] as const;
export const TX_STATUSES = ["pending", "paid", "partial", "scheduled", "cancelled"] as const;
export const PAYMENT_METHODS = ["pix", "debit_card", "credit_card", "cash", "bank_slip", "transfer", "auto_debit", "other"] as const;

export const transactionSchema = z
  .object({
    kind: z.enum(TX_KINDS),
    description: reqText("Informe a descrição", 200),
    amount: cents,
    paid_amount: centsZero.optional(),
    status: z.enum(TX_STATUSES),
    date: isoDate,
    due_date: optDate.default(null),
    paid_date: optDate.default(null),
    account_id: optId.default(null),
    to_account_id: optId.default(null),
    card_id: optId.default(null),
    invoice_month: z.preprocess(emptyToNull, z.string().regex(/^\d{4}-\d{2}$/).nullable()).default(null),
    category_id: optId.default(null),
    subcategory: text(80).default(""),
    payment_method: text(30).default(""),
    fixed: z.boolean().default(false),
    essential: z.boolean().default(false),
    notes: text(2000).default(""),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "transfer") {
      if (!v.account_id) ctx.addIssue({ code: "custom", path: ["account_id"], message: "Selecione a conta de origem" });
      if (!v.to_account_id) ctx.addIssue({ code: "custom", path: ["to_account_id"], message: "Selecione a conta de destino" });
      if (v.account_id && v.account_id === v.to_account_id) ctx.addIssue({ code: "custom", path: ["to_account_id"], message: "Origem e destino devem ser diferentes" });
    }
    if (v.kind === "card_payment" && (!v.card_id || !v.invoice_month)) ctx.addIssue({ code: "custom", path: ["card_id"], message: "Informe o cartão e a fatura" });
    if ((v.status === "paid" || v.status === "partial") && !v.account_id && v.kind !== "transfer")
      ctx.addIssue({ code: "custom", path: ["account_id"], message: "Selecione a conta para registrar o pagamento" });
    if (v.status === "partial") {
      if (!v.paid_amount || v.paid_amount >= v.amount) ctx.addIssue({ code: "custom", path: ["paid_amount"], message: "Valor parcial deve ser menor que o total" });
    }
  });

export type TransactionInput = z.infer<typeof transactionSchema>;

/** Normaliza campos derivados do status: pago => paid_amount = valor e data de pagamento. */
export function normalizeTransaction<T extends TransactionInput>(v: T, today: string): T {
  const out = { ...v };
  if (out.status === "paid") {
    out.paid_amount = out.amount;
    out.paid_date = out.paid_date ?? out.due_date ?? out.date;
  } else if (out.status === "partial") {
    out.paid_date = out.paid_date ?? today;
  } else {
    out.paid_amount = 0;
    out.paid_date = null;
  }
  if (out.kind !== "transfer") out.to_account_id = null;
  if (out.kind !== "card_payment") { out.card_id = null; out.invoice_month = null; }
  return out;
}

export const BRANDS = ["visa", "mastercard", "elo", "amex", "hipercard", "other"] as const;
export const cardSchema = z.object({
  name: reqText("Informe o nome do cartão"),
  institution: text(120).default(""),
  brand: z.enum(BRANDS).default("other"),
  limit_amount: centsZero,
  closing_day: z.number({ error: "Informe o dia" }).int().min(1, "Dia entre 1 e 31").max(31, "Dia entre 1 e 31"),
  due_day: z.number({ error: "Informe o dia" }).int().min(1, "Dia entre 1 e 31").max(31, "Dia entre 1 e 31"),
  account_id: optId.default(null),
  color: color.default("#10b981"),
  active: z.boolean().default(true),
});

export const cardPurchaseSchema = z.object({
  card_id: reqId("Selecione o cartão"),
  description: reqText("Informe a descrição", 200),
  amount: cents,
  installments: z.number().int().min(1, "Mínimo de 1 parcela").max(72, "Máximo de 72 parcelas"),
  purchase_date: isoDate,
  category_id: optId.default(null),
  subcategory: text(80).default(""),
  fixed: z.boolean().default(false),
  essential: z.boolean().default(false),
  notes: text(2000).default(""),
});

export const FREQUENCIES = ["weekly", "monthly", "quarterly", "semiannual", "annual", "custom"] as const;
export const recurrenceSchema = z
  .object({
    kind: z.enum(["income", "expense"]),
    description: reqText("Informe a descrição", 200),
    amount: cents,
    category_id: optId.default(null),
    subcategory: text(80).default(""),
    account_id: optId.default(null),
    card_id: optId.default(null),
    payment_method: text(30).default("pix"),
    frequency: z.enum(FREQUENCIES),
    interval_days: z.preprocess(emptyToNull, z.number().int().min(1).max(3650).nullable()).default(null),
    start_date: isoDate,
    next_date: optDate.default(null),
    end_date: optDate.default(null),
    status: z.enum(["active", "paused", "cancelled"]).default("active"),
    is_subscription: z.boolean().default(false),
    renewal_date: optDate.default(null),
    cancelled_at: optDate.default(null),
    fixed: z.boolean().default(true),
    essential: z.boolean().default(true),
    notes: text(2000).default(""),
  })
  .superRefine((v, ctx) => {
    if (v.frequency === "custom" && !v.interval_days) ctx.addIssue({ code: "custom", path: ["interval_days"], message: "Informe o intervalo em dias" });
    if (v.end_date && v.end_date < v.start_date) ctx.addIssue({ code: "custom", path: ["end_date"], message: "O término deve ser após o início" });
    if (v.kind === "income" && v.card_id) ctx.addIssue({ code: "custom", path: ["card_id"], message: "Receitas não podem usar cartão" });
  });

export const budgetSchema = z.object({
  category_id: reqId("Selecione a categoria"),
  month: z.string().regex(/^\d{4}-\d{2}$/, "Mês inválido"),
  amount: cents,
});

export const INVESTMENT_TYPES = ["treasury", "cdb", "lci_lca", "stock", "fii", "etf", "fund", "crypto", "international", "pension", "other"] as const;
export const investmentSchema = z.object({
  name: reqText("Informe o nome do ativo"),
  ticker: text(20).default(""),
  type: z.enum(INVESTMENT_TYPES),
  institution: text(120).default(""),
  liquidity: text(30).default("daily"),
  acquisition_date: optDate.default(null),
  maturity_date: optDate.default(null),
  valuation_mode: z.enum(["quantity", "manual"]).default("manual"),
  current_price: z.preprocess(emptyToNull, z.number().min(0).nullable()).default(null),
  current_value: z.preprocess(emptyToNull, centsZero.nullable()).default(null),
  value_updated_at: optDate.default(null),
  active: z.boolean().default(true),
  notes: text(2000).default(""),
});

export const investmentMovementSchema = z
  .object({
    investment_id: reqId("Selecione o investimento"),
    kind: z.enum(["buy", "sell", "income"]),
    date: isoDate,
    quantity: z.number().min(0, "Quantidade inválida").default(0),
    amount: cents,
    account_id: optId.default(null),
    notes: text(500).default(""),
  });

export const valuationSchema = z.object({
  entity: z.enum(["investment", "asset"]),
  entity_id: reqId(),
  date: isoDate,
  value: centsZero,
  unit_price: z.number().min(0).optional(),
});

export const DEBT_TYPES = ["loan", "financing", "personal", "bank", "installment", "other"] as const;
export const debtSchema = z.object({
  name: reqText("Informe o nome da dívida"),
  type: z.enum(DEBT_TYPES),
  creditor: text(120).default(""),
  original_amount: cents,
  interest_rate: z.number().min(0, "Taxa inválida").max(100, "Taxa inválida").default(0),
  system: z.enum(["price", "sac", "none"]),
  installments: z.number().int().min(1, "Mínimo de 1 parcela").max(600, "Máximo de 600 parcelas"),
  first_due_date: isoDate,
  account_id: optId.default(null),
  category_id: optId.default(null),
  paid_installments: z.number().int().min(0).default(0),
  notes: text(2000).default(""),
});

export const debtUpdateSchema = z.object({
  name: reqText("Informe o nome da dívida"),
  creditor: text(120).default(""),
  account_id: optId.default(null),
  category_id: optId.default(null),
  status: z.enum(["active", "settled", "cancelled"]).default("active"),
  notes: text(2000).default(""),
});

export const goalSchema = z.object({
  name: reqText("Informe o nome da meta"),
  type: text(40).default("other"),
  target_amount: cents,
  deadline: optDate.default(null),
  linked_type: z.enum(["manual", "account", "investment"]).default("manual"),
  linked_id: optId.default(null),
  color: color.default("#10b981"),
  status: z.enum(["active", "completed", "archived"]).default("active"),
  notes: text(2000).default(""),
}).superRefine((v, ctx) => {
  if (v.linked_type !== "manual" && !v.linked_id) ctx.addIssue({ code: "custom", path: ["linked_id"], message: "Selecione o vínculo" });
});

export const goalContributionSchema = z.object({
  goal_id: reqId(),
  date: isoDate,
  amount: centsAny.refine((v) => v !== 0, "O valor não pode ser zero"),
  notes: text(500).default(""),
});

export const ASSET_TYPES = ["real_estate", "vehicle", "equipment", "other"] as const;
export const assetSchema = z.object({
  name: reqText("Informe o nome do bem"),
  type: z.enum(ASSET_TYPES),
  acquisition_date: optDate.default(null),
  purchase_value: centsZero.default(0),
  current_value: centsZero,
  active: z.boolean().default(true),
  notes: text(2000).default(""),
});

/* ---------------------------------------------------------------- Ações */

export const payActionSchema = z.object({
  id: reqId(),
  amount: cents,
  account_id: reqId("Selecione a conta"),
  paid_date: isoDate,
});

export const invoicePaymentSchema = z.object({
  card_id: reqId(),
  invoice_month: z.string().regex(/^\d{4}-\d{2}$/),
  amount: cents,
  account_id: reqId("Selecione a conta"),
  paid_date: isoDate,
});

export const refundSchema = z.object({ purchase_id: reqId() });
export const anticipateSchema = z.object({ installment_ids: z.array(z.string().uuid()).min(1, "Selecione as parcelas"), discount: centsZero.default(0) });
export const debtAnticipateSchema = z.object({ debt_id: reqId(), installment_ids: z.array(z.string().uuid()).min(1, "Selecione as parcelas"), account_id: reqId("Selecione a conta"), paid_date: isoDate, use_discount: z.boolean().default(true) });
export const priceChangeSchema = z.object({ recurrence_id: reqId(), new_amount: cents, changed_at: isoDate });

export const settingsSchema = z.object({
  name: reqText("Informe seu nome", 80).optional(),
  currency: z.enum(["BRL", "USD", "EUR"]).optional(),
  theme: z.enum(["dark", "light"]).optional(),
  emergencyMonths: z.number().int().min(1).max(36).optional(),
  notifications: z.record(z.string(), z.object({ enabled: z.boolean(), days: z.number().int().min(0).max(60) })).optional(),
});

/* ---------------------------------------------------------------- Autenticação */

export const passwordSchema = z
  .string({ error: "Informe a senha" })
  .min(8, "A senha deve ter ao menos 8 caracteres")
  .max(128, "Senha muito longa")
  .regex(/[A-Za-z]/, "Inclua ao menos uma letra")
  .regex(/\d/, "Inclua ao menos um número");

export const registerSchema = z.object({
  name: reqText("Informe seu nome", 80),
  email: z.string().trim().toLowerCase().email("E-mail inválido").max(160),
  password: passwordSchema,
});
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("E-mail inválido"),
  password: z.string().min(1, "Informe a senha").max(128),
});
export const forgotSchema = z.object({ email: z.string().trim().toLowerCase().email("E-mail inválido") });
export const resetSchema = z.object({ token: z.string().min(20).max(200), password: passwordSchema });
export const changePasswordSchema = z.object({ current: z.string().min(1, "Informe a senha atual"), password: passwordSchema });
export const deleteAccountSchema = z.object({ password: z.string().min(1, "Informe sua senha"), confirm: z.literal("EXCLUIR", { error: 'Digite "EXCLUIR" para confirmar' }) });
