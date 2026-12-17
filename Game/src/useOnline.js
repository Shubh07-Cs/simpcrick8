import { useSyncExternalStore } from "react";
import { online } from "./game/online";

/** Re-render when the online room state changes. */
export const useOnline = () => useSyncExternalStore(online.subscribe, online.get);
