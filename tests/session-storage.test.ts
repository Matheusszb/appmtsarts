import { describe, it, expect } from "vitest";
import {
  createSessionStorage,
  getRememberPreference,
  setRememberPreference,
} from "../src/lib/session-storage";
function memoryStore() {
  const entries = new Map<string, string>();
  return {
    getItem: (k: string) => entries.get(k) ?? null,
    setItem: (k: string, v: string) => {
      entries.set(k, v);
    },
    removeItem: (k: string) => {
      entries.delete(k);
    },
  };
}
describe("Continuar conectado", () => {
  it("lembra a preferência e persiste a sessão quando marcada", () => {
    const local = memoryStore(),
      tab = memoryStore();
    expect(getRememberPreference(local)).toBe(true);
    setRememberPreference(true, local);
    createSessionStorage(local, tab).setItem("auth-token", "session");
    expect(local.getItem("auth-token")).toBe("session");
    expect(tab.getItem("auth-token")).toBeNull();
    expect(
      createSessionStorage(local, memoryStore()).getItem("auth-token"),
    ).toBe("session");
  });
  it("guarda a sessão apenas na aba quando desmarcada", () => {
    const local = memoryStore(),
      tab = memoryStore();
    setRememberPreference(false, local);
    createSessionStorage(local, tab).setItem("auth-token", "session");
    expect(getRememberPreference(local)).toBe(false);
    expect(local.getItem("auth-token")).toBeNull();
    expect(createSessionStorage(local, tab).getItem("auth-token")).toBe(
      "session",
    );
    expect(
      createSessionStorage(local, memoryStore()).getItem("auth-token"),
    ).toBeNull();
  });
  it("remove a cópia antiga ao mudar a persistência", () => {
    const local = memoryStore(),
      tab = memoryStore(),
      storage = createSessionStorage(local, tab);
    storage.setItem("auth-token", "old");
    setRememberPreference(false, local);
    storage.setItem("auth-token", "new");
    expect(local.getItem("auth-token")).toBeNull();
    expect(storage.getItem("auth-token")).toBe("new");
    setRememberPreference(true, local);
    storage.setItem("auth-token", "refreshed");
    expect(tab.getItem("auth-token")).toBeNull();
    expect(local.getItem("auth-token")).toBe("refreshed");
  });
  it("remove a sessão dos dois armazenamentos ao sair", () => {
    const local = memoryStore(),
      tab = memoryStore();
    local.setItem("auth-token", "old");
    tab.setItem("auth-token", "new");
    createSessionStorage(local, tab).removeItem("auth-token");
    expect(local.getItem("auth-token")).toBeNull();
    expect(tab.getItem("auth-token")).toBeNull();
  });
});
