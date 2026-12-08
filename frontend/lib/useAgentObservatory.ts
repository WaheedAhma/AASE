"use client";

import { useEffect, useRef, useState } from "react";
import { api, type RunEvent } from "@/lib/api";
import {
  type ConnectionStatus,
  type ObservatoryEvent,
  isLiveRunState,
  mergeObservatoryEvents,
  observatoryEventFromRunEvent,
} from "@/lib/observatory";

export function useAgentObservatory(runId: string | undefined, initialState?: string) {
  const [runState, setRunState] = useState(initialState);
  const [events, setEvents] = useState<Map<string, ObservatoryEvent>>(() => new Map());
  const [connection, setConnection] = useState<ConnectionStatus>("idle");
  const hadError = useRef(false);
  const index = useRef(0);

  useEffect(() => {
    if (!runId) return;
    void api.getRun(runId).then((run) => setRunState(run.state)).catch(() => undefined);
    const source = new EventSource(api.eventsUrl(runId));
    setConnection("live");
    source.addEventListener("run", (raw) => {
      const payload = JSON.parse((raw as MessageEvent).data) as RunEvent;
      if (payload.state) setRunState(payload.state);
      const item = observatoryEventFromRunEvent(payload, index.current);
      index.current += 1;
      if (item) {
        setEvents((current) => mergeObservatoryEvents([item], current));
      }
      if (payload.state && !isLiveRunState(payload.state)) {
        setConnection("closed");
        source.close();
      }
    });
    source.onopen = () => {
      setConnection(hadError.current ? "restored" : "live");
      hadError.current = false;
    };
    source.onerror = () => {
      hadError.current = true;
      setConnection((current) => (current === "closed" ? current : "interrupted"));
    };
    return () => {
      source.close();
    };
  }, [runId]);

  return { runState, events, connection };
}
