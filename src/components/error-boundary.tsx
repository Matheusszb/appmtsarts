import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main className="setup-screen">
        <div className="mfa-card">
          <h1>Vamos reconectar seu workspace.</h1>
          <p>
            Não foi possível carregar esta tela. Seus registros salvos continuam
            no banco.
          </p>
          <Button className="mt-5" onClick={() => window.location.reload()}>
            Recarregar aplicação
          </Button>
        </div>
      </main>
    ) : (
      this.props.children
    );
  }
}
