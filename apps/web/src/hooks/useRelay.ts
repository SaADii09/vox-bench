"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RelayClient } from "@/lib/relay-client";
import type { AudioFrame, RelayStatus } from "@/lib/types";

export interface RelaySession {
  /** Live relay socket status. */
  status: RelayStatus;
  /** Most recent decoded audio frame, or null before the first one. */
  lastFrame: AudioFrame | null;
  /** Open the relay WebSocket. */
  connect: () => void;
  /** Close the relay WebSocket. */
  disconnect: () => void;
}

/**
 * React binding for {@link RelayClient}. Frames arrive only after the relay
 * and voice pipeline wire formats land in Steps 2–3, so `lastFrame`/`lastHops`
 * stay null until real data flows — nothing here fabricates measurements.
 */
export function useRelay(): RelaySession {
  const client = useMemo(() => new RelayClient(), []);
  const [status, setStatus] = useState<RelayStatus>(client.status);
  const [lastFrame, setLastFrame] = useState<AudioFrame | null>(null);

  useEffect(() => {
    const offFrame = client.onFrame((frame) => {
      setLastFrame(frame);
    });
    const offStatus = client.onStatus((next) => setStatus(next));
    return () => {
      offFrame();
      offStatus();
      client.disconnect();
    };
  }, [client]);

  const connect = useCallback(() => client.connect(), [client]);
  const disconnect = useCallback(() => client.disconnect(), [client]);

  return { status, lastFrame, connect, disconnect };
}