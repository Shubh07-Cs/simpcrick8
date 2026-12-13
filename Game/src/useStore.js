import { useSyncExternalStore } from "react";
import { store } from "./game/storage";

export function useStore() {
  return useSyncExternalStore(store.subscribe, store.get);
}
