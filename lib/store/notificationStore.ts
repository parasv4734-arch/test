import { create } from "zustand";

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  time: string;
  type: "EMAIL" | "EVENT" | "BILLING" | "ALERT";
  read: boolean;
  link: string;
}

interface NotificationState {
  notifications: NotificationItem[];
  addNotification: (item: Omit<NotificationItem, "id" | "read" | "time">) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  clearAll: () => void;
  initialize: () => void;
}

export const useNotificationStore = create<NotificationState>((set) => ({
  notifications: [
    {
      id: "n1",
      title: "Overdue Invoice INV-2023-098",
      description: "INV-2023-098 for client Lexington Cap is 15 days overdue",
      time: "2 hours ago",
      type: "BILLING",
      read: false,
      link: "/billing"
    },
    {
      id: "n2",
      title: "Court Hearing Tomorrow",
      description: "Matter #118 - trial hearing set for next Friday",
      time: "5 hours ago",
      type: "EVENT",
      read: false,
      link: "/calendar"
    }
  ],
  initialize: () => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("lexdocx_notifications");
      if (stored) {
        set({ notifications: JSON.parse(stored) });
      } else {
        // Seed default notifications in localStorage on first initialize
        const defaults = [
          {
            id: "n1",
            title: "Overdue Invoice INV-2023-098",
            description: "INV-2023-098 for client Lexington Cap is 15 days overdue",
            time: "2 hours ago",
            type: "BILLING" as const,
            read: false,
            link: "/billing"
          },
          {
            id: "n2",
            title: "Court Hearing Tomorrow",
            description: "Matter #118 - trial hearing set for next Friday",
            time: "5 hours ago",
            type: "EVENT" as const,
            read: false,
            link: "/calendar"
          }
        ];
        localStorage.setItem("lexdocx_notifications", JSON.stringify(defaults));
        set({ notifications: defaults });
      }
    }
  },
  addNotification: (item) => {
    const timeStr = new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
    const newNotif: NotificationItem = {
      ...item,
      id: Math.random().toString(36).substring(7),
      read: false,
      time: `Today at ${timeStr}`
    };
    set((state) => {
      const updated = [newNotif, ...state.notifications];
      if (typeof window !== "undefined") {
        localStorage.setItem("lexdocx_notifications", JSON.stringify(updated));
      }
      return { notifications: updated };
    });
  },
  markAsRead: (id) => {
    set((state) => {
      const updated = state.notifications.map((n) => n.id === id ? { ...n, read: true } : n);
      if (typeof window !== "undefined") {
        localStorage.setItem("lexdocx_notifications", JSON.stringify(updated));
      }
      return { notifications: updated };
    });
  },
  markAllAsRead: () => {
    set((state) => {
      const updated = state.notifications.map((n) => ({ ...n, read: true }));
      if (typeof window !== "undefined") {
        localStorage.setItem("lexdocx_notifications", JSON.stringify(updated));
      }
      return { notifications: updated };
    });
  },
  clearAll: () => {
    if (typeof window !== "undefined") {
      localStorage.setItem("lexdocx_notifications", JSON.stringify([]));
    }
    set({ notifications: [] });
  }
}));

export default useNotificationStore;
