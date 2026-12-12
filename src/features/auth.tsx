import { useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  ShieldCheck,
  LoaderCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel, FieldGroup } from "@/components/ui/field";
import { db } from "@/lib/supabase";
import { toast } from "sonner";
import {
  getRememberPreference,
  setRememberPreference,
} from "@/lib/session-storage";
export function MfaChallenge() {
  const [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <main className="setup-screen">
      <div className="mfa-card">
        <ShieldCheck />
        <h1>Confirme que é você.</h1>
        <p>Digite o código do seu aplicativo autenticador.</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              const { data, error } = await db().auth.mfa.listFactors();
              if (error) throw error;
              const factor = data.totp.find((f) => f.status === "verified");
              if (!factor)
                throw new Error(
                  "Nenhum autenticador disponível. Solicite recuperação ao administrador.",
                );
              const { error: verify } = await db().auth.mfa.challengeAndVerify({
                factorId: factor.id,
                code,
              });
              if (verify) throw verify;
              await db().auth.refreshSession();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field>
            <FieldLabel htmlFor="mfa-challenge-code">
              Código de 6 dígitos
            </FieldLabel>
            <Input
              id="mfa-challenge-code"
              pattern="[0-9]{6}"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              autoFocus
            />
          </Field>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <Button className="auth-submit" disabled={busy}>
            {busy ? <LoaderCircle className="animate-spin" /> : <ShieldCheck />}
            Verificar código
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => void db().auth.signOut()}
          >
            Voltar e sair
          </Button>
        </form>
      </div>
    </main>
  );
}
export function Auth() {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [remember, setRemember] = useState(getRememberPreference),
    [show, setShow] = useState(false),
    [recover, setRecover] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [factor, setFactor] = useState<{ id: string; challenge: string }>(),
    [code, setCode] = useState("");
  return (
    <main className="auth-page">
      <section className="auth-brand">
        <img src="/mts-arts.png" alt="MTS ARTS" width="160" height="160" />
        <div>
          <span className="auth-wordmark">MTS CONTROL</span>
          <h1>
            Mais espaço para criar.
            <br />
            Mais controle para crescer.
          </h1>
          <p>
            Clientes, cobranças e documentos.
            <br />
            Toda a sua operação, no mesmo lugar.
          </p>
        </div>
        <small>Seu aplicativo de gestão. Seu acesso privado.</small>
      </section>
      <section className="auth-form">
        <div>
          <span className="private-label">
            <ShieldCheck /> Acesso do administrador
          </span>
          <h2>
            {factor
              ? "Verificação em duas etapas"
              : recover
                ? "Recupere seu acesso."
                : "Entre no seu painel."}
          </h2>
          <p>
            {factor
              ? "Informe o código do seu aplicativo autenticador."
              : recover
                ? "Enviaremos um link seguro para seu e-mail."
                : "Acesse seus clientes, cobranças e documentos da MTS ARTS."}
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                if (factor) {
                  const { error } = await db().auth.mfa.verify({
                    factorId: factor.id,
                    challengeId: factor.challenge,
                    code,
                  });
                  if (error) throw error;
                  return;
                }
                if (recover) {
                  const { error } = await db().auth.resetPasswordForEmail(
                    email,
                    { redirectTo: `${location.origin}/seguranca` },
                  );
                  if (error) throw error;
                  toast.success(
                    "Se o e-mail estiver cadastrado, você receberá as instruções.",
                  );
                  return;
                }
                setRememberPreference(remember);
                const { error } = await db().auth.signInWithPassword({
                  email,
                  password,
                });
                if (error) throw error;
                const { data } =
                  await db().auth.mfa.getAuthenticatorAssuranceLevel();
                if (
                  data?.nextLevel === "aal2" &&
                  data.currentLevel !== "aal2"
                ) {
                  const { data: factors } = await db().auth.mfa.listFactors();
                  const f = factors?.totp[0];
                  if (f) {
                    const { data: c, error } = await db().auth.mfa.challenge({
                      factorId: f.id,
                    });
                    if (error) throw error;
                    setFactor({ id: f.id, challenge: c.id });
                  }
                }
              } catch (e) {
                setError(
                  (e as Error).message === "Invalid login credentials"
                    ? "E-mail ou senha incorretos."
                    : (e as Error).message,
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <FieldGroup>
              {factor ? (
                <Field>
                  <FieldLabel htmlFor="mfa-code">
                    Código de verificação
                  </FieldLabel>
                  <Input
                    id="mfa-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    required
                    autoFocus
                  />
                </Field>
              ) : (
                <>
                  <Field>
                    <FieldLabel htmlFor="email">E-mail</FieldLabel>
                    <Input
                      id="email"
                      type="email"
                      autoComplete="username"
                      placeholder="seu@email.com.br"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      autoFocus
                    />
                  </Field>
                  {!recover && (
                    <Field>
                      <FieldLabel htmlFor="password">Senha</FieldLabel>
                      <div className="password-field">
                        <Input
                          id="password"
                          type={show ? "text" : "password"}
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                          minLength={8}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={show ? "Ocultar senha" : "Mostrar senha"}
                          onClick={() => setShow(!show)}
                        >
                          {show ? <EyeOff /> : <Eye />}
                        </Button>
                      </div>
                    </Field>
                  )}
                </>
              )}
            </FieldGroup>
            {!recover && !factor && (
              <div className="auth-options">
                <label>
                  <input
                    type="checkbox"
                    checked={remember}
                    aria-describedby="remember-description"
                    onChange={(e) => {
                      setRemember(e.target.checked);
                      setRememberPreference(e.target.checked);
                    }}
                  />
                  Continuar conectado
                </label>
                <button type="button" onClick={() => setRecover(true)}>
                  Esqueci minha senha
                </button>
              </div>
            )}
            {!recover && !factor && (
              <p id="remember-description" className="remember-description">
                {remember
                  ? "Mantenha o acesso neste dispositivo, mesmo depois de fechar o navegador."
                  : "O acesso ficará salvo somente nesta aba."}
              </p>
            )}
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <Button className="auth-submit" disabled={busy}>
              {busy ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <ArrowRight />
              )}
              {factor
                ? "Verificar"
                : recover
                  ? "Enviar link de recuperação"
                  : "Entrar no painel"}
            </Button>
            {recover && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => setRecover(false)}
              >
                Voltar para entrar
              </Button>
            )}
          </form>
          <div className="auth-help">
            <ShieldCheck />
            <span>
              Painel privado de administração da MTS ARTS.
              <br />
              Não há cadastro público.
            </span>
          </div>
        </div>
      </section>
    </main>
  );
}
