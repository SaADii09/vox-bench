"use client";

import { useCallback, useState } from "react";
import { createSession, type SessionCreated } from "@/lib/api";
import type { ChaosConfig } from "@/lib/types";

export interface SessionInfo {
  /** Server-assigned session id (empty until `create` succeeds). */
  sessionId: string;
  /** Open a relay session; resolves with the created record or null on failure. */
  create: (chaos?: ChaosConfig) => Promise<SessionCreated | null>;
}

/**
 * Thin helper that opens a relay session and remembers its id.
 *
 * The streaming lifecycle (socket, frames, hop records) lives in `useRelay`;
 * this hook only covers the `POST /v1/sessions` step.
 */
export function useSession(): SessionInfo {
  const [sessionId, setSessionId] = useState("");

  const create = useCallback(
    async (chaos?: ChaosConfig): Promise<SessionCreated | null> => {
      try {
        const created = await createSession(chaos);
        setSessionId(created.id);
        return created;
      } catch {
        return null;
      }
    },
    [],
  );

  return { sessionId, create };
}