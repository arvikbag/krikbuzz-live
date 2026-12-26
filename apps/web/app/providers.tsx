"use client";

import { useEffect, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { restoreSession, apiGet } from "@/lib/api";
import { useAppStore, type AuthUser } from "@/lib/store";
import { getSocket, refreshSocketAuth } from "@/lib/socket";

/** Restores the session from the refresh cookie on load and tracks connection state. */
function SessionBootstrap() {
  const setUser = useAppStore((s) => s.setUser);
  const setAuthReady = useAppStore((s) => s.setAuthReady);
  const setConnection = useAppStore((s) => s.setConnection);

  useEffect(() => {
    let active = true;
    (async () => {
      const ok = await restoreSession();
      if (ok) {
        try {
          const me = await apiGet<AuthUser>("/auth/me");
          if (active) setUser(me);
        } catch {
          if (active) setUser(null);
        }
      }
      if (active) setAuthReady(true);
      // The socket handshake reads the access token at connect time, so connect only after
      // the session has been restored; a signed-in user must not join as a guest.
      if (active) refreshSocketAuth();
    })();
    const socket = getSocket();
    const onConnect = () => setConnection("live");
    const onDisconnect = () => setConnection(navigator.onLine ? "reconnecting" : "offline");
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    return () => {
      active = false;
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
    };
  }, [setUser, setAuthReady, setConnection]);

  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 5_000,
            retry: (count, err) => {
              const status = (err as { status?: number }).status;
              if (status && status >= 400 && status < 500) return false;
              return count < 2;
            },
            refetchOnWindowFocus: false,
          },
        },
      })
  );
  return (
    <QueryClientProvider client={client}>
      <SessionBootstrap />
      {children}
    </QueryClientProvider>
  );
}
