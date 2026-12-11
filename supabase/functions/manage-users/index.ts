import {
  json,
  preflight,
  requireMember,
  admin,
  origin,
} from "../_shared/http.ts";
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  try {
    const body = await req.json();
    const { user } = await requireMember(req, body.organization_id, ["admin"]);
    if (
      typeof body.email !== "string" ||
      body.email.length > 254 ||
      !/^\S+@\S+\.\S+$/.test(body.email) ||
      ![
        "admin",
        "finance",
        "sales",
        "designer",
        "developer",
        "member",
      ].includes(body.role)
    )
      return json({ error: "E-mail ou perfil inválido" }, 400);
    const elevated = admin();
    const { data, error } = await elevated.auth.admin.inviteUserByEmail(
      body.email,
      { redirectTo: `${origin}/seguranca` },
    );
    if (error || !data.user)
      return json(
        {
          error:
            "Não foi possível convidar. Confira se o e-mail já possui conta e o serviço de envio está configurado.",
        },
        400,
      );
    const { error: insert } = await elevated
      .from("organization_members")
      .insert({
        organization_id: body.organization_id,
        user_id: data.user.id,
        role: body.role,
      });
    if (insert)
      return json(
        {
          error:
            "Convite criado, mas o vínculo falhou. O administrador deve verificar o usuário antes de repetir.",
        },
        500,
      );
    await elevated
      .from("audit_logs")
      .insert({
        organization_id: body.organization_id,
        user_id: user.id,
        action: "INVITE",
        entity: "organization_members",
        entity_id: data.user.id,
      });
    return json({ ok: true });
  } catch {
    return json({ error: "Acesso negado ou serviço indisponível." }, 403);
  }
});
