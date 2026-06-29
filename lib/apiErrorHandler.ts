import { useAuthStore } from "./store/authStore";

export interface ToastHandler {
  showToast?: (message: string, icon?: string, variant?: "info" | "success" | "warning" | "error") => void;
  error?: (message: string) => void;
}

export const handleApiError = (error: any, toast?: any): string => {
  if (typeof window !== "undefined" && !navigator.onLine) {
    const msg = "No internet connection. Please check your network.";
    if (toast?.showToast) toast.showToast(msg, "wifi_off", "error");
    else if (toast?.error) toast.error(msg);
    return msg;
  }

  let status = error?.status || error?.response?.status;
  let message = error?.data?.detail || error?.response?.data?.detail || error?.message;

  // Handle Fetch Response objects directly if passed
  if (error instanceof Response) {
    status = error.status;
  }

  let userFriendlyMessage = "Something went wrong. Please try again.";

  switch (status) {
    case 401:
      userFriendlyMessage = "Session expired or unauthenticated. Redirecting to login...";
      if (typeof window !== "undefined") {
        useAuthStore.getState().clearAuth();
        if (window.location.pathname !== "/login") {
          window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
        }
      }
      break;
    case 403:
      userFriendlyMessage = message || "Access denied. You do not have permission for this action.";
      break;
    case 404:
      userFriendlyMessage = message || "Requested resource not found.";
      break;
    case 409:
      userFriendlyMessage = message || "Conflict error. Resource already exists or state invalid.";
      break;
    case 422:
      if (Array.isArray(message)) {
        userFriendlyMessage = message.map((err: any) => `${err.loc?.join(" -> ") || "Field"}: ${err.msg}`).join("; ");
      } else {
        userFriendlyMessage = message || "Validation failed. Please check your inputs.";
      }
      break;
    case 429:
      userFriendlyMessage = "Too many requests. Please wait before trying again.";
      break;
    case 502:
    case 503:
      userFriendlyMessage = "Service temporarily unavailable. Please try again later.";
      break;
    case 500:
      userFriendlyMessage = "Server error occurred. Please contact system support.";
      break;
    default:
      if (error?.name === "AbortError" || message?.includes("timeout")) {
        userFriendlyMessage = "Request timed out. Please retry.";
      } else if (message && typeof message === "string") {
        userFriendlyMessage = message;
      }
  }

  if (toast?.showToast) {
    toast.showToast(userFriendlyMessage, "error", "error");
  } else if (toast?.error) {
    toast.error(userFriendlyMessage);
  }

  return userFriendlyMessage;
};
