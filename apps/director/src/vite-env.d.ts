/// <reference types="vite/client" />

interface SanctumDesktopUser {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
}

interface SanctumDesktopAPI {
  isElectron: boolean;
  auth: {
    getSession: () => Promise<{ ok: boolean; hasUsers: boolean; user: SanctumDesktopUser | null }>;
    listUsersCount: () => Promise<{ ok: boolean; count: number }>;
    register: (payload: { name: string; email: string; password: string }) => Promise<{ ok: boolean; user?: SanctumDesktopUser; error?: string }>;
    login: (payload: { email: string; password: string }) => Promise<{ ok: boolean; user?: SanctumDesktopUser; error?: string }>;
    logout: () => Promise<{ ok: boolean }>;
  };
  link: {
    getStatus: () => Promise<{ ok: boolean; port?: number; apps?: string[]; addresses?: string[]; director?: any; lyrics?: any; stream?: any }>;
    updateDirector: (patch: Record<string, any>) => Promise<{ ok: boolean; director?: any }>;
  };
  app: {
    getInfo: () => Promise<{ version: string; isPackaged: boolean; userData: string; logPath: string; linkPort: number }>;
    toggleDevTools: () => Promise<{ ok: boolean }>;
    openLogsFolder: () => Promise<{ ok: boolean }>;
    openExternal: (url: string) => Promise<{ ok: boolean }>;
  };
}

interface Window {
  sanctumDesktop?: SanctumDesktopAPI;
}