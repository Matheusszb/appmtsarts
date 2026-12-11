import { useState } from "react";
import {
  Sparkles,
  ArrowUp,
  BarChart3,
  Wallet,
  FolderKanban,
  MessageSquare,
  LoaderCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { db } from "@/lib/supabase";
import { toast } from "sonner";
import { useWorkspace } from "@/hooks/use-workspace";
export function AssistantPage() {
  const { membership } = useWorkspace(),
    [prompt, setPrompt] = useState(""),
    [messages, setMessages] = useState<
      { role: "user" | "assistant"; text: string }[]
    >([]),
    [busy, setBusy] = useState(false);
  async function send(text: string) {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      if (!membership)
        throw new Error(
          "Conecte o Supabase e entre para consultar os dados autorizados da empresa.",
        );
      const { data, error } = await db().functions.invoke("mts-ai", {
        body: { prompt: text, organization_id: membership.organization_id },
      });
      if (error)
        throw new Error(
          "MTS AI indisponível. Verifique a publicação da Edge Function e o secret Gemini no backend.",
        );
      if (data.error) throw new Error(data.error);
      setMessages([
        ...messages,
        { role: "user", text },
        { role: "assistant", text: data.text },
      ]);
      setPrompt("");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="assistant-page">
      <div className="assistant-header">
        <span>
          <Sparkles /> MTS AI
        </span>
        <small>Assistente da sua operação</small>
      </div>
      {!messages.length ? (
        <div className="assistant-welcome">
          <div className="assistant-symbol">
            <Sparkles />
          </div>
          <h1>
            Uma nova perspectiva
            <br />
            para o seu negócio.
          </h1>
          <p>
            Transforme seus dados em clareza.
            <br />
            Pergunte, analise e planeje seu próximo passo.
          </p>
          <div className="assistant-suggestions">
            {[
              ["Quanto recebi este mês?", BarChart3],
              ["Quais clientes têm cobranças em aberto?", Wallet],
              ["Quais projetos estão atrasados?", FolderKanban],
              ["Me ajude a escrever uma cobrança.", MessageSquare],
            ].map(([label, Icon]) => (
              <button
                key={String(label)}
                onClick={() => setPrompt(String(label))}
              >
                {typeof Icon !== "string" && <Icon />}
                {String(label)}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="assistant-messages" aria-live="polite">
          {messages.map((m, i) => (
            <article className={`message-${m.role}`} key={i}>
              <strong>{m.role === "user" ? "Você" : "MTS AI"}</strong>
              <p>{m.text}</p>
            </article>
          ))}
        </div>
      )}
      <form
        className="assistant-composer"
        onSubmit={(e) => {
          e.preventDefault();
          void send(prompt);
        }}
      >
        <Textarea
          aria-label="Mensagem para MTS AI"
          placeholder="O que você quer entender sobre sua empresa?"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          maxLength={4000}
          required
        />
        <div>
          <span>
            <Sparkles /> Seus dados, dentro das suas permissões.
          </span>
          <Button
            size="icon"
            aria-label="Enviar mensagem"
            disabled={busy || !prompt.trim()}
          >
            {busy ? <LoaderCircle className="animate-spin" /> : <ArrowUp />}
          </Button>
        </div>
      </form>
      <p className="assistant-note">
        O MTS AI consulta informações autorizadas. Alterações e envios exigem
        sua ação. Respostas podem conter erros; confira os registros.
      </p>
    </div>
  );
}
