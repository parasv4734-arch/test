import { create } from "zustand";

export interface UserDetails {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  corporateUsername: string;
  role: string; // "ADMIN" or "ASSOCIATE"
  title: string | null;
  practiceArea: string | null;
  avatar: string | null;
  isTemporaryPassword?: boolean;
}

interface AuthState {
  token: string | null;
  role: "ADMIN" | "ASSOCIATE" | null;
  user: UserDetails | null;
  initialized: boolean;
  setAuth: (token: string, role: "ADMIN" | "ASSOCIATE", user: UserDetails) => void;
  clearAuth: () => void;
  initialize: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  role: null,
  user: null,
  initialized: false,
  setAuth: (token, role, user) => {
    if (typeof window !== "undefined") {
      localStorage.setItem("lexdocx_token", token);
      localStorage.setItem("lexdocx_role", role);
      localStorage.setItem("lexdocx_user", JSON.stringify(user));
    }
    set({ token, role, user, initialized: true });
  },
  clearAuth: () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem("lexdocx_token");
      localStorage.removeItem("lexdocx_role");
      localStorage.removeItem("lexdocx_user");
    }
    set({ token: null, role: null, user: null, initialized: true });
  },
  initialize: () => {
    if (typeof window !== "undefined") {
      const token = localStorage.getItem("lexdocx_token");
      const role = localStorage.getItem("lexdocx_role") as "ADMIN" | "ASSOCIATE" | null;
      const userStr = localStorage.getItem("lexdocx_user");
      const user = userStr ? JSON.parse(userStr) : null;
      set({ token, role, user, initialized: true });
    } else {
      set({ initialized: true });
    }
  }
}));
export default useAuthStore;
