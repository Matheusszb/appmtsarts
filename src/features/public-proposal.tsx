import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Check, LoaderCircle, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, EmptyState } from "@/components/shared";
import { db, configured } from "@/lib/supabase";
import { brl, dateLabel, splitPayment } from "@/lib/utils";
type PublicProposal = {
  name: string;
  description: string;
  amount_cents: number;
  due_date: string;
  status: string;
  service: string;
  deposit_percent: number;
  items?: {
    name: string;
    amount_cents: number;
    quantity: number;
    unit_cents: number;
  }[];
};
export function PublicProposalPage() {
  const { token } = useParams(),
    [proposal, setProposal] = useState<PublicProposal>(),
    [error, setError] = useState(
      configured ? "" : "Este ambiente ainda aguarda configuração do Supabase.",
    ),
    [approved, setApproved] = useState(false),
    [agree, setAgree] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!configured) {
      return;
    }
    db()
      .functions.invoke("proposal-share", { body: { action: "view", token } })
      .then(({ data, error }) => {
        if (error || data?.error)
          setError(data?.error ?? "Proposta indisponível ou expirada.");
        else {
          setProposal(data.proposal);
          setApproved(data.approved);
        }
      });
  }, [token]);
  const amounts = proposal
    ? splitPayment(proposal.amount_cents, proposal.deposit_percent ?? 40)
    : null;
  return (
    <main className="public-proposal">
      <header>
        <img src="/mts-arts.png" alt="MTS ARTS" width="90" height="90" />
        <span>PROPOSTA COMERCIAL</span>
      </header>
      {error ? (
        <EmptyState
          title="Não foi possível abrir a proposta."
          description={error}
        />
      ) : !proposal ? (
        <LoadingIcon />
      ) : (
        <Panel
          title={proposal.name}
          description="Uma nova parceria começa por aqui."
        >
          <h1>{proposal.service ?? proposal.name}</h1>
          <p className="proposal-description">{proposal.description}</p>
          {!!proposal.items?.length && (
            <div className="proposal-public-items">
              {proposal.items.map((item, i) => (
                <div key={i}>
                  <span>
                    <strong>{item.name}</strong>
                    <small>
                      {item.quantity} × {brl(item.unit_cents)}
                    </small>
                  </span>
                  <b>{brl(item.amount_cents)}</b>
                </div>
              ))}
            </div>
          )}
          <div className="proposal-values">
            <div>
              <small>Investimento</small>
              <strong>{brl(proposal.amount_cents)}</strong>
            </div>
            <div>
              <small>Entrada ({proposal.deposit_percent ?? 40}%)</small>
              <strong>{brl(amounts!.deposit)}</strong>
            </div>
            <div>
              <small>Na conclusão</small>
              <strong>{brl(amounts!.remaining)}</strong>
            </div>
          </div>
          <p>Prazo / validade: {dateLabel(proposal.due_date)}</p>
          {approved ? (
            <div className="approved-message">
              <Check />
              <span>
                Proposta aprovada. Obrigado pela confiança na MTS ARTS!
              </span>
            </div>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  const { data, error } = await db().functions.invoke(
                    "proposal-share",
                    { body: { action: "approve", token } },
                  );
                  if (error || data?.error)
                    throw new Error(
                      data?.error ?? "Não foi possível confirmar.",
                    );
                  setApproved(true);
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label className="proposal-agree">
                <input
                  type="checkbox"
                  checked={agree}
                  onChange={(e) => setAgree(e.target.checked)}
                  required
                />
                Li a proposta e aprovo os serviços e condições apresentados.
              </label>
              <Button disabled={!agree || busy}>
                {busy ? <LoaderCircle className="animate-spin" /> : <Check />}
                Aprovar proposta
              </Button>
            </form>
          )}
          <p className="proposal-legal">
            <ShieldCheck />
            Esta é uma aprovação comercial. Não equivale a assinatura eletrônica
            certificada.
          </p>
        </Panel>
      )}
      <footer>MTS ARTS · Criatividade e tecnologia.</footer>
    </main>
  );
}
function LoadingIcon() {
  return (
    <div className="boot-loading">
      <LoaderCircle className="animate-spin" />
      <p>Carregando proposta…</p>
    </div>
  );
}
