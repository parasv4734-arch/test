/**
 * Formats numbers as Indian Rupee currency (e.g. ₹1,00,00,000)
 */
export const formatCurrency = (amount: number | string | null | undefined): string => {
  if (amount === null || amount === undefined || isNaN(Number(amount))) {
    return "₹0";
  }
  const numericAmount = Number(amount);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(numericAmount);
};

/**
 * Masks bank account number (e.g. show only last 4 digits: •••• 5678)
 */
export const maskBankAccount = (accNum: string | null | undefined): string => {
  if (!accNum) return "•••• ••••";
  const clean = String(accNum).trim();
  if (clean.length <= 4) return clean;
  const lastFour = clean.slice(-4);
  return `•••• ${lastFour}`;
};

/**
 * Masks PAN number (e.g. ABCPX****X format)
 */
export const maskPAN = (pan: string | null | undefined): string => {
  if (!pan) return "••••••••••";
  const clean = String(pan).trim().toUpperCase();
  if (clean.length !== 10) return clean;
  return `${clean.slice(0, 5)}****${clean.slice(9)}`;
};

/**
 * Formats date strings safely for display
 */
export const formatDate = (dateStr: string | Date | null | undefined): string => {
  if (!dateStr) return "N/A";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return String(dateStr);
    return new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(d);
  } catch {
    return String(dateStr);
  }
};
