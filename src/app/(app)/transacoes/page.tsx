"use client";

import { Plus, ArrowLeftRight } from "lucide-react";
import { PageHeader, Button } from "@/components/ui";
import { LedgerList } from "@/components/ledger-list";
import { useForms } from "@/components/forms/form-host";

export default function TransactionsPage() {
  const { open } = useForms();
  return (
    <>
      <PageHeader title="Transações" description="Extrato unificado: receitas, despesas, compras no cartão, transferências, faturas, aportes e parcelas."
        actions={<><Button variant="secondary" onClick={() => open({ type: "transfer" })}><ArrowLeftRight className="size-4" /> Transferência</Button><Button onClick={() => open({ type: "transaction", kind: "expense" })}><Plus className="size-4" /> Lançamento</Button></>} />
      <LedgerList scope="all" />
    </>
  );
}
