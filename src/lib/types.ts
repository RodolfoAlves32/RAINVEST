import type { Cents } from "./money";
import type { ISODate, MonthKey } from "./dates";

export type AccountType = "checking" | "savings" | "digital" | "wallet" | "investment" | "international" | "business" | "other";
export type TxKind = "income" | "expense" | "transfer" | "card_payment" | "invest_contribution" | "invest_withdrawal" | "invest_income" | "debt_payment";
export type TxStatus = "pending" | "paid" | "partial" | "scheduled" | "cancelled";
export type Frequency = "weekly" | "monthly" | "quarterly" | "semiannual" | "annual" | "custom";
export type InvestmentType = "treasury" | "cdb" | "lci_lca" | "stock" | "fii" | "etf" | "fund" | "crypto" | "international" | "pension" | "other";
export type DebtType = "loan" | "financing" | "personal" | "bank" | "installment" | "other";
export type AmortizationSystem = "price" | "sac" | "none";
export type AssetType = "real_estate" | "vehicle" | "equipment" | "other";

export interface Account {
  id: string; name: string; institution: string; type: AccountType; initial_balance: Cents;
  color: string; icon: string; active: boolean; include_in_total: boolean; created_at: string;
}

export interface Category {
  id: string; name: string; kind: "income" | "expense"; color: string; icon: string; archived: boolean; is_system: boolean;
}

export interface Transaction {
  id: string; kind: TxKind; description: string; amount: Cents; paid_amount: Cents; status: TxStatus;
  date: ISODate; due_date: ISODate | null; paid_date: ISODate | null;
  account_id: string | null; to_account_id: string | null; card_id: string | null; invoice_month: MonthKey | null;
  category_id: string | null; subcategory: string; payment_method: string; fixed: boolean; essential: boolean; notes: string;
  recurrence_id: string | null; debt_id: string | null; installment_number: number | null; installment_total: number | null;
  principal: Cents | null; interest: Cents | null; investment_movement_id: string | null; import_id: string | null;
  external_id: string | null; created_at: string; attachments_count?: number;
}

export interface Card {
  id: string; name: string; institution: string; brand: string; limit_amount: Cents; closing_day: number; due_day: number;
  account_id: string | null; color: string; active: boolean;
}

export interface CardPurchase {
  id: string; card_id: string; description: string; amount: Cents; installments: number; purchase_date: ISODate;
  category_id: string | null; subcategory: string; fixed: boolean; essential: boolean; status: "active" | "refunded";
  refunded_at: ISODate | null; recurrence_id: string | null; import_id: string | null; notes: string; created_at: string;
}

export interface CardInstallment {
  id: string; purchase_id: string; card_id: string; number: number; total: number; amount: Cents; invoice_month: MonthKey;
  kind: "installment" | "refund_credit" | "discount"; status: "active" | "refunded"; anticipated: boolean; original_invoice_month: MonthKey | null;
}

export interface Recurrence {
  id: string; kind: "income" | "expense"; description: string; amount: Cents; category_id: string | null; subcategory: string;
  account_id: string | null; card_id: string | null; payment_method: string; frequency: Frequency; interval_days: number | null;
  start_date: ISODate; next_date: ISODate; end_date: ISODate | null; status: "active" | "paused" | "cancelled";
  is_subscription: boolean; renewal_date: ISODate | null; cancelled_at: ISODate | null; fixed: boolean; essential: boolean; notes: string;
}

export interface PriceChange { id: string; recurrence_id: string; old_amount: Cents; new_amount: Cents; changed_at: ISODate }

export interface Budget { id: string; category_id: string; month: MonthKey; amount: Cents }

export interface Investment {
  id: string; name: string; ticker: string; type: InvestmentType; institution: string; liquidity: string;
  acquisition_date: ISODate | null; maturity_date: ISODate | null; valuation_mode: "quantity" | "manual";
  current_price: number | null; current_value: Cents | null; value_updated_at: ISODate | null; price_source: string;
  active: boolean; notes: string;
}

export interface InvestmentMovement {
  id: string; investment_id: string; kind: "buy" | "sell" | "income"; date: ISODate; quantity: number; amount: Cents;
  account_id: string | null; notes: string;
}

export interface Debt {
  id: string; name: string; type: DebtType; creditor: string; original_amount: Cents; interest_rate: number;
  system: AmortizationSystem; installments: number; first_due_date: ISODate; account_id: string | null;
  category_id: string | null; status: "active" | "settled" | "cancelled"; notes: string;
}

export interface Goal {
  id: string; name: string; type: string; target_amount: Cents; deadline: ISODate | null;
  linked_type: "manual" | "account" | "investment"; linked_id: string | null; color: string;
  status: "active" | "completed" | "archived"; notes: string; created_at: string;
}

export interface GoalContribution { id: string; goal_id: string; date: ISODate; amount: Cents; notes: string }

export interface Asset {
  id: string; name: string; type: AssetType; acquisition_date: ISODate | null; purchase_value: Cents; current_value: Cents;
  active: boolean; notes: string;
}

export interface Valuation { id: string; entity: "investment" | "asset"; entity_id: string; date: ISODate; value: Cents }
export interface Snapshot { month: MonthKey; assets: Cents; liabilities: Cents; net: Cents }
export interface ImportRecord { id: string; filename: string; format: string; account_id: string | null; imported_count: number; skipped_count: number; created_at: string }
export interface NotificationState { key: string; state: "read" | "dismissed" }

export interface NotificationPrefs {
  [key: string]: { enabled: boolean; days: number };
}

export interface UserSettings {
  currency: string;
  theme: "dark" | "light";
  emergencyMonths: number;
  notifications: NotificationPrefs;
}

export interface UserInfo { id: string; email: string; name: string; settings: UserSettings; created_at: string }

/** Conjunto completo dos dados do usuário carregado pelo cliente. */
export interface FinanceData {
  user: UserInfo;
  today: ISODate;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  cards: Card[];
  cardPurchases: CardPurchase[];
  cardInstallments: CardInstallment[];
  recurrences: Recurrence[];
  priceChanges: PriceChange[];
  budgets: Budget[];
  investments: Investment[];
  investmentMovements: InvestmentMovement[];
  debts: Debt[];
  goals: Goal[];
  goalContributions: GoalContribution[];
  assets: Asset[];
  valuations: Valuation[];
  snapshots: Snapshot[];
  imports: ImportRecord[];
  notificationStates: NotificationState[];
}
