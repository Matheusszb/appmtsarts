import { json, preflight, requireMember, admin } from "../_shared/http.ts";
async function hash(token: string) {
  return [
    ...new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)),
    ),
  ]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  try {
    const body = await req.json(),
      elevated = admin();
    if (body.action === "create" || body.action === "revoke") {
      const { db } = await requireMember(req, body.organization_id, [
        "admin",
        "sales",
      ]);
      const { data: p, error } = await db
        .from("proposals")
        .select("id")
        .eq("id", body.proposal_id)
        .eq("organization_id", body.organization_id)
        .is("deleted_at", null)
        .single();
      if (error || !p) return json({ error: "Proposta indisponível" }, 404);
      if (body.action === "revoke") {
        const { error } = await elevated
          .from("proposal_links")
          .update({ revoked_at: new Date().toISOString() })
          .eq("proposal_id", p.id);
        if (error) throw error;
        return json({ ok: true });
      }
      const token = [...crypto.getRandomValues(new Uint8Array(32))]
          .map((b) => b.toString(16).padStart(2, "0"))
          .join(""),
        expires = new Date(Date.now() + 7 * 86400000).toISOString();
      const { error: insert } = await elevated
        .from("proposal_links")
        .insert({
          organization_id: body.organization_id,
          proposal_id: p.id,
          token_hash: await hash(token),
          expires_at: expires,
        });
      if (insert) throw insert;
      return json({ token, expires_at: expires });
    }
    if (typeof body.token !== "string" || !/^[a-f0-9]{64}$/.test(body.token))
      return json({ error: "Link inválido" }, 404);
    const tokenHash = await hash(body.token);
    const { data: link, error } = await elevated
      .from("proposal_links")
      .select("proposal_id,expires_at,revoked_at,approved_at")
      .eq("token_hash", tokenHash)
      .single();
    if (
      error ||
      !link ||
      link.revoked_at ||
      new Date(link.expires_at) < new Date()
    )
      return json({ error: "Link indisponível ou expirado" }, 404);
    if (body.action === "approve") {
      const { error } = await elevated.rpc("approve_shared", {
        p_hash: tokenHash,
      });
      if (error) throw error;
      return json({ approved: true });
    }
    const { data: p, error: proposalError } = await elevated
      .from("proposals")
      .select("name,description,amount_cents,due_date,status,details")
      .eq("id", link.proposal_id)
      .is("deleted_at", null)
      .single();
    if (proposalError || !p || ["Recusado", "Expirado"].includes(p.status))
      return json({ error: "Proposta indisponível" }, 404);
    const { data: items, error: itemError } = await elevated
      .from("proposal_items")
      .select("name,amount_cents,details")
      .eq("source_id", link.proposal_id)
      .is("deleted_at", null);
    if (itemError) throw itemError;
    return json({
      proposal: {
        name: p.name,
        description: p.description,
        amount_cents: p.amount_cents,
        due_date: p.due_date,
        status: p.status,
        service: p.details.service,
        deposit_percent: p.details.deposit_percent,
        items: items?.map((i) => ({
          name: i.name,
          amount_cents: i.amount_cents,
          quantity: i.details.quantity,
          unit_cents: i.details.unit_cents,
        })),
      },
      expires_at: link.expires_at,
      approved: !!link.approved_at,
    });
  } catch {
    return json({ error: "Não foi possível processar esta proposta." }, 403);
  }
});
