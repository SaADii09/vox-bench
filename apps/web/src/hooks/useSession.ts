"use client";

import { useCallback, useEffect, useState } from "react";
import { createSession } from "@/lib/api";

export interface SessionInfo {
  /** Server-assigned session ID. */
  sessionId: string;
  /** WS URL including ?session=<id> (from createSession response). */
  wsUrl: string;
  /** Create the session (call on mount or after user input). */
  create: (label?: string) => Promise<{ session_id: string; ws_url: string } | null>;
}

/** React hook that creates a relay session and returns the session info. */
export function useSession(): SessionInfo {
  const [sessionId, setSessionId] = useState<string>("");
  const [wsUrl, setWsUrl] = useState<string>("");

  const create = useCallback(
    async (label?: string): Promise<{ session_id: string; ws_url: string } | null> => {
      try {
        const result = await createSession({ label });
        if (result?.session_id) {
          setSessionId(result.session_id);
          setWsUrl(result.ws_url);
        }
        return result ? { session_id: result.session_id, ws_url: result.ws_url } : null;
      } catch (err) {
        console.error("voxbench: createSession error", err);
        return null;
      }
    },
    [],
  );

  useEffect(() => {
    // create is called explicitly by the caller, not automatically
  }, [create]);

  return { sessionId, wsUrl, create };
}