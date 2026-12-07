import type { AccountType, AssetType, DebtType, TxKind, TxStatus } from "./types";

export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  checking: "Conta corrente", savings: "Conta poupança", digital: "Conta digital", wallet: "Carteira física",
  investment: "Conta de investimentos", international: "Conta internacional", business: "Conta empresarial", other: "Outras",
};

export const TX_KIND_LABEL: Record<TxKind, string> = {
  income: "Receita", expense: "Despesa", transfer: "Transferência", card_payment: "Pagamento de fatura",
  invest_contribution: "Aporte", invest_withdrawal: "Resgate", invest_income: "Proventos", debt_payment: "Parcela de dívida",
};

export const TX_STATUS_LABEL: Record<TxStatus, string> = {
  pending: "Pendente", paid: "Pago", partial: "Parcial", scheduled: "Agendado", cancelled: "Cancelado",
};
export const statusLabel = (s: TxStatus, kind: TxKind) => (kind === "income" && s === "paid" ? "Recebido" : TX_STATUS_LABEL[s]);
export const statusTone = (s: TxStatus) => (s === "paid" ? "positive" : s === "partial" ? "info" : s === "scheduled" ? "brand" : s === "cancelled" ? "neutral" : "warning") as "positive" | "info" | "brand" | "neutral" | "warning";

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  pix: "Pix", debit_card: "Cartão de débito", credit_card: "Cartão de crédito", cash: "Dinheiro", bank_slip: "Boleto",
  transfer: "Transferência", auto_debit: "Débito automático", other: "Outro",
};

export const DEBT_TYPE_LABEL: Record<DebtType, string> = {
  loan: "Empréstimo", financing: "Financiamento", personal: "Dívida pessoal", bank: "Dívida bancária", installment: "Compra parcelada", other: "Outra obrigação",
};

export const ASSET_TYPE_LABEL: Record<AssetType, string> = { real_estate: "Imóvel", vehicle: "Veículo", equipment: "Equipamento", other: "Outro bem" };

export const GOAL_TYPE_LABEL: Record<string, string> = {
  emergency: "Reserva de emergência", vehicle: "Compra de veículo", property: "Compra de imóvel", travel: "Viagem",
  retirement: "Aposentadoria", equipment: "Equipamentos", independence: "Independência financeira", other: "Outro objetivo",
};

export const BRAND_LABEL: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", elo: "Elo", amex: "American Express", hipercard: "Hipercard", other: "Outra" };

export const LIQUIDITY_LABEL: Record<string, string> = { daily: "Diária", d0: "D+0", d1: "D+1", d2: "D+2", d30: "D+30", maturity: "No vencimento", other: "Outra" };

export const options = (rec: Record<string, string>) => Object.entries(rec).map(([value, label]) => ({ value, label }));
