import { secondTick } from "@t3tools/client-runtime/clock";
import { useSyncExternalStore } from "react";

import { localTodayIsoDate } from "./status";

function readLocalToday(): string {
  return localTodayIsoDate(new Date(secondTick.getSnapshot()));
}

export function useLocalTodayIso(): string {
  return useSyncExternalStore(secondTick.subscribe, readLocalToday, readLocalToday);
}
