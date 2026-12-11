type SessionStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const rememberKey = "mts-remember";

export function getRememberPreference(store: SessionStore = localStorage) {
  return store.getItem(rememberKey) !== "false";
}

export function setRememberPreference(
  remember: boolean,
  store: SessionStore = localStorage,
) {
  store.setItem(rememberKey, String(remember));
}

export function createSessionStorage(
  persistent: SessionStore,
  currentTab: SessionStore,
) {
  return {
    getItem: (key: string) =>
      persistent.getItem(key) ?? currentTab.getItem(key),
    setItem: (key: string, value: string) => {
      const remember = getRememberPreference(persistent);
      (remember ? currentTab : persistent).removeItem(key);
      (remember ? persistent : currentTab).setItem(key, value);
    },
    removeItem: (key: string) => {
      persistent.removeItem(key);
      currentTab.removeItem(key);
    },
  };
}
