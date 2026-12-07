"use client";

import { Plus, Repeat } from "lucide-react";
import { PageHeader, Button } from "@/components/ui";
import { LedgerList } from "@/components/ledger-list";
import { FlowSummary } from "@/components/flow-summary";
import { useForms } from "@/components/forms/form-host";

export default function Page() {
  const { open } = useForms();
  return (
    <>
      <PageHeader title="Despesas" description="Despesas pagas, pendentes e compras no cartão por categoria."
        actions={<><Button variant="secondary" onClick={() => open({ type: "recurrence" })}><Repeat className="size-4" /> Recorrente</Button><Button onClick={() => open({ type: "transaction", kind: "expense" })}><Plus className="size-4" /> Nova</Button></>} />
      <FlowSummary kind="expense" />
      <LedgerList scope="expense" />
    </>
  );
}
