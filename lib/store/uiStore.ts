import { create } from "zustand";

interface UIState {
  sidebarCollapsed: boolean;
  inboxColumnSize: "comfortable" | "compact";
  initialized: boolean;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setInboxColumnSize: (size: "comfortable" | "compact") => void;
  initialize: () => void;
}

export const useUIStore = create<UIState>((set) => ({
  sidebarCollapsed: false,
  inboxColumnSize: "comfortable",
  initialized: false,
  toggleSidebar: () => {
    set((state) => {
      const next = !state.sidebarCollapsed;
      if (typeof window !== "undefined") {
        localStorage.setItem("lexdocx_sidebar_collapsed", String(next));
      }
      return { sidebarCollapsed: next };
    });
  },
  setSidebarCollapsed: (collapsed) => {
    if (typeof window !== "undefined") {
      localStorage.setItem("lexdocx_sidebar_collapsed", String(collapsed));
    }
    set({ sidebarCollapsed: collapsed });
  },
  setInboxColumnSize: (size) => {
    if (typeof window !== "undefined") {
      localStorage.setItem("lexdocx_inbox_column_size", size);
    }
    set({ inboxColumnSize: size });
  },
  initialize: () => {
    if (typeof window !== "undefined") {
      const collapsed = localStorage.getItem("lexdocx_sidebar_collapsed") === "true";
      const size = (localStorage.getItem("lexdocx_inbox_column_size") as "comfortable" | "compact") || "comfortable";
      set({ sidebarCollapsed: collapsed, inboxColumnSize: size, initialized: true });
    } else {
      set({ initialized: true });
    }
  }
}));

export default useUIStore;
