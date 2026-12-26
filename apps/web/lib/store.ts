import { create } from "zustand";

export type ConnectionState = "connecting" | "live" | "reconnecting" | "offline";

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  role: "USER" | "ADMIN";
  avatarUrl?: string | null;
}

interface AppState {
  connection: ConnectionState;
  setConnection: (c: ConnectionState) => void;
  user: AuthUser | null;
  authReady: boolean;
  setUser: (u: AuthUser | null) => void;
  setAuthReady: (v: boolean) => void;
}

/** Client-side UI state only. Match state is always server-authoritative. */
export const useAppStore = create<AppState>((set) => ({
  connection: "connecting",
  setConnection: (connection) => set({ connection }),
  user: null,
  authReady: false,
  setUser: (user) => set({ user }),
  setAuthReady: (authReady) => set({ authReady }),
}));
