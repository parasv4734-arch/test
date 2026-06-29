"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import Modal from "@/components/Modal";
import { jsPDF } from "jspdf";
import { useGlobalTimer, TimeLogEntry } from "@/components/TimerContext";
import HeaderStopwatch from "@/components/HeaderStopwatch";
import { useCases } from "@/lib/hooks/useDatabase";
import { useAuthStore } from "@/lib/store/authStore";
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
import SearchOverlay from "@/components/SearchOverlay";
import { useUIStore } from "@/lib/store/uiStore";
import { useNotificationStore } from "@/lib/store/notificationStore";

interface LineItem {
  id: string;
  code: string;
  description: string;
  hours: string;
  rate: number;
  amount: number;
}

const chunkLineItems = (items: LineItem[]) => {
  if (items.length === 0) return [[]];
  const pages: LineItem[][] = [];
  // Page 1 capacity: 7 items due to client/metadata headers
  pages.push(items.slice(0, 7));
  let index = 7;
  while (index < items.length) {
    // Subsequent page capacity: 12 items
    pages.push(items.slice(index, index + 12));
    index += 12;
  }
  return pages;
};

export default function BillingInvoice({ initialTab }: { initialTab?: string } = {}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { timeLogData, updateTimeLogEntry, deleteTimeLogEntry } = useGlobalTimer();
  const { cases } = useCases();
  const role = useAuthStore((state) => state.role);
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized } = useUIStore();
  const [mounted, setMounted] = useState(false);
  const [showSearch, setShowSearch] = useState(false);

  useEffect(() => {
    initializeUI();
    setMounted(true);
  }, [initializeUI]);

  const isCollapsed = mounted && uiInitialized ? sidebarCollapsed : false;

  const [activeTab, setActiveTab] = useState<"invoices" | "analytics">(
    initialTab === "analytics" ? "analytics" : "invoices"
  );
  const [selectedCaseId, setSelectedCaseId] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  
  const [isSending, setIsSending] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [showAddItem, setShowAddItem] = useState(false);
  
  const [savedInvoices, setSavedInvoices] = useState<any[]>([]);
  const [selectedDraftId, setSelectedDraftId] = useState("");
  const [showEmailLogs, setShowEmailLogs] = useState(false);
  const [emailLogs, setEmailLogs] = useState<any[]>([]);

  // Stateful inputs for live sync (defaults to empty on mount/refresh)
  const [clientName, setClientName] = useState("");
  const [matterRef, setMatterRef] = useState("");
  const [billingAddress, setBillingAddress] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("Due within 30 days of receipt\nMethods: ACH, Wire Transfer, Trust Fund Draw");
  const [globalRate, setGlobalRate] = useState<number>(450);
  const [lineItems, setLineItems] = useState<LineItem[]>([]);

  // Metadata customization
  const [invoiceNumber, setInvoiceNumber] = useState("INV-2023-4208");
  const [issuedDate, setIssuedDate] = useState("");

  useEffect(() => {
    const today = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "2-digit",
      year: "numeric",
    });
    setIssuedDate(today);
  }, []);

  const fetchSavedInvoices = async () => {
    try {
      const res = await fetch("/api/invoices");
      if (res.ok) {
        const data = await res.json();
        setSavedInvoices(data);
      }
    } catch (err) {
      console.error("Failed to fetch saved invoices:", err);
    }
  };

  useEffect(() => {
    fetchSavedInvoices();
  }, []);

  const handleLoadDraft = (invoiceId: string) => {
    const inv = savedInvoices.find(i => i.id === invoiceId);
    if (inv) {
      setSelectedCaseId(inv.caseId || "");
      setInvoiceNumber(inv.invoiceNumber);
      setIssuedDate(inv.issuedDate);
      setClientName(inv.clientName);
      setMatterRef(inv.matterRef);
      setBillingAddress(inv.billingAddress);
      setPaymentTerms(inv.paymentTerms);
      setGlobalRate(inv.globalRate);
      setLineItems((inv.lineItems || []).map((item: any) => ({
        id: item.id,
        code: item.code,
        description: item.description,
        hours: item.hours,
        rate: item.rate,
        amount: item.amount
      })));
      showToast(`Draft ${inv.invoiceNumber} loaded`, "drafts", "success");
    }
  };

  const handleSaveDraft = async () => {
    try {
      const targetCase = cases.find(c => c.id === selectedCaseId);
      const clientEmail = targetCase?.client.email || "client@example.com";

      const body = {
        invoiceNumber,
        caseId: selectedCaseId || null,
        clientName,
        clientEmail,
        billingAddress,
        matterRef,
        paymentTerms,
        globalRate,
        issuedDate,
        status: "Draft",
        subtotal,
        tax,
        total,
        lineItems: lineItems.map(item => ({
          code: item.code,
          description: item.description,
          hours: item.hours,
          rate: item.rate,
          amount: item.amount,
        })),
      };

      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (res.ok) {
        showToast("Draft saved successfully in database", "save", "success");
        useNotificationStore.getState().addNotification({
          title: "Invoice Draft Saved",
          description: `Invoice draft ${invoiceNumber} for ${clientName} saved successfully.`,
          type: "BILLING",
          link: "/billing"
        });
        await fetchSavedInvoices();
      } else {
        const errorData = await res.json();
        showToast(`Failed to save draft: ${errorData.error || "Unknown error"}`, "error", "error");
      }
    } catch (err) {
      console.error("Save Draft error:", err);
      showToast("Failed to save draft", "error", "error");
    }
  };

  const previewContainerRef = useRef<HTMLDivElement>(null);

  // Mouse Wheel Pinch-to-Zoom (Ctrl + Scroll / Trackpad Pinch)
  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey) {
        e.preventDefault();
        const delta = e.deltaY;
        setZoomLevel((prev) => {
          let newZoom = prev - delta * 0.005;
          newZoom = Math.min(Math.max(newZoom, 0.4), 2.5);
          return newZoom;
        });
      }
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", handleWheel);
    };
  }, []);

  // Touch Screen Pinch-to-Zoom
  const [touchStartDist, setTouchStartDist] = useState<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      setTouchStartDist(dist);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && touchStartDist !== null) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const factor = dist / touchStartDist;
      setZoomLevel((prev) => {
        let newZoom = prev * factor;
        newZoom = Math.min(Math.max(newZoom, 0.4), 2.5);
        return newZoom;
      });
      setTouchStartDist(dist);
    }
  };

  const handleTouchEnd = () => {
    setTouchStartDist(null);
  };

  // Invoice Style Customizer States
  const [logo, setLogo] = useState("");
  const [accentColor, setAccentColor] = useState("#031635");
  const [fontFamily, setFontFamily] = useState("Inter");
  const [invoiceTitle, setInvoiceTitle] = useState("INVOICE");
  const [firmName, setFirmName] = useState("LexDocx Legal");
  const [firmAddress, setFirmAddress] = useState("1200 Avenue of the Americas\nSuite 400\nNew York, NY 10036");
  const [disclaimer, setDisclaimer] = useState("Thank you for your business. Please include invoice number with your payment. Late payments are subject to a 1.5% monthly interest charge.\nProfessional legal services provided by LexDocx Enterprise Partners LLP.");
  const [showCustomizer, setShowCustomizer] = useState(false);

  // Load style settings from localStorage on client-side mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      setLogo(localStorage.getItem("inv_logo") || "");
      setAccentColor(localStorage.getItem("inv_accentColor") || "#031635");
      setFontFamily(localStorage.getItem("inv_fontFamily") || "Inter");
      setInvoiceTitle(localStorage.getItem("inv_invoiceTitle") || "INVOICE");
      setFirmName(localStorage.getItem("inv_firmName") || "LexDocx Legal");
      setFirmAddress(localStorage.getItem("inv_firmAddress") || "1200 Avenue of the Americas\nSuite 400\nNew York, NY 10036");
      setDisclaimer(localStorage.getItem("inv_disclaimer") || "Thank you for your business. Please include invoice number with your payment. Late payments are subject to a 1.5% monthly interest charge.\nProfessional legal services provided by LexDocx Enterprise Partners LLP.");
    }
  }, []);

  // Save style settings to localStorage when changed
  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem("inv_logo", logo);
      localStorage.setItem("inv_accentColor", accentColor);
      localStorage.setItem("inv_fontFamily", fontFamily);
      localStorage.setItem("inv_invoiceTitle", invoiceTitle);
      localStorage.setItem("inv_firmName", firmName);
      localStorage.setItem("inv_firmAddress", firmAddress);
      localStorage.setItem("inv_disclaimer", disclaimer);
    }
  }, [logo, accentColor, fontFamily, invoiceTitle, firmName, firmAddress, disclaimer]);

  // Sync Invoice Builder fields when Case selection changes
  useEffect(() => {
    if (!selectedCaseId) {
      setClientName("");
      setMatterRef("");
      setBillingAddress("");
      setPaymentTerms("Due within 30 days of receipt\nMethods: ACH, Wire Transfer, Trust Fund Draw");
      setGlobalRate(450);
      setLineItems([]);
      return;
    }
    const matchingCase = cases.find((c) => c.id === selectedCaseId);
    if (matchingCase) {
      setClientName(matchingCase.client.name);
      setMatterRef(matchingCase.caseNumber);
      setBillingAddress(`Attn: Legal Department\n${matchingCase.client.address}\nEmail: ${matchingCase.client.email}\nPhone: ${matchingCase.client.phone}`);
      setPaymentTerms("Due within 30 days of receipt\nMethods: ACH, Wire Transfer, Trust Fund Draw");
      
      // Filter time logs linked to this case
      const linkedLogs = timeLogData.filter(
        (log) => 
          log.caseId === matchingCase.id || 
          log.description.toLowerCase().includes(matchingCase.name.toLowerCase())
      );
      
      const newItems: LineItem[] = linkedLogs.map((log) => ({
        id: log.id,
        code: log.code,
        description: log.description,
        hours: log.hours,
        rate: log.rate,
        amount: (parseFloat(log.hours) || 0) * log.rate,
      }));
      
      const defaultRateVal = newItems.length > 0 ? newItems[0].rate : 450;
      setGlobalRate(defaultRateVal);
      setLineItems(newItems);
      showToast(`Invoice populated with ${newItems.length} entries for ${matchingCase.name}`, "receipt_long", "success");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCaseId]);

  const handleDeleteTimeLog = async (id: string) => {
    try {
      await deleteTimeLogEntry(id);
      showToast("Time log entry deleted", "delete", "warning");
    } catch (err) {
      console.error("Failed to delete time log:", err);
    }
  };

  const totalUnbilled = timeLogData.reduce((sum, entry) => sum + (parseFloat(entry.hours) || 0) * (entry.rate || 450), 0);
  const draftInvoicesCount = cases.filter(c => c.status === "Active").length;
  const outstandingReceivables = cases.length * 4500;

  const filteredTimeLogs = timeLogData.filter((entry) => {
    return (
      !searchQuery.trim() ||
      entry.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      entry.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      entry.hours.toLowerCase().includes(searchQuery.toLowerCase()) ||
      entry.date.toLowerCase().includes(searchQuery.toLowerCase())
    );
  });

  const subtotal = lineItems.reduce((sum, item) => sum + item.amount, 0);
  const tax = subtotal * 0.05;
  const total = subtotal + tax;

  const handleApprove = async () => {
    setIsSending(true);
    try {
      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4"
      });

      const pageChunks = chunkLineItems(lineItems);
      const totalPages = pageChunks.length;

      const fontMap: Record<string, string> = {
        "Inter": "helvetica",
        "Georgia": "times",
        "Courier New": "courier"
      };
      const pdfFont = fontMap[fontFamily] || "helvetica";

      const hexToRgb = (hex: string): [number, number, number] => {
        const shorthandRegex = /^#?([a-f\d])([a-f\d])([a-f\d])$/i;
        const fullHex = hex.replace(shorthandRegex, (_, r, g, b) => r + r + g + g + b + b);
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(fullHex);
        return result ? [
          parseInt(result[1], 16),
          parseInt(result[2], 16),
          parseInt(result[3], 16)
        ] : [3, 22, 53];
      };

      const primaryColor = hexToRgb(accentColor);
      const textColor = [31, 41, 55];
      const lightGray = [107, 114, 128];

      pageChunks.forEach((chunk, index) => {
        const pageNum = index + 1;
        const isFirstPage = pageNum === 1;
        const isLastPage = pageNum === totalPages;

        if (!isFirstPage) {
          doc.addPage();
        }

        if (isFirstPage) {
          if (logo) {
            try {
              const formatMatch = logo.match(/^data:image\/(png|jpeg|jpg);base64,/);
              const format = formatMatch ? formatMatch[1].toUpperCase() : "PNG";
              doc.addImage(logo, format, 20, 20, 30, 15);
            } catch (err) {
              console.error("Failed to add image to PDF:", err);
            }
          }

          const headerY = logo ? 42 : 25;
          doc.setFont(pdfFont, "bold");
          doc.setFontSize(22);
          doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
          doc.text(firmName, 20, headerY);

          doc.setFont(pdfFont, "normal");
          doc.setFontSize(10);
          doc.setTextColor(textColor[0], textColor[1], textColor[2]);
          doc.text(firmAddress, 20, headerY + 6);

          doc.setFont(pdfFont, "bold");
          doc.setFontSize(28);
          doc.setTextColor(lightGray[0], lightGray[1], lightGray[2]);
          doc.text(invoiceTitle, 140, 25);

          doc.setFontSize(10);
          doc.setTextColor(textColor[0], textColor[1], textColor[2]);
          doc.text(`#${invoiceNumber}`, 140, 32);
          doc.text(`Issued: ${issuedDate}`, 140, 37);

          doc.setDrawColor(primaryColor[0], primaryColor[1], primaryColor[2]);
          doc.setLineWidth(0.5);
          doc.line(20, headerY + 24, 190, headerY + 24);

          doc.setFont(pdfFont, "bold");
          doc.setFontSize(10);
          doc.setTextColor(lightGray[0], lightGray[1], lightGray[2]);
          doc.text("BILLED TO", 20, headerY + 34);
          doc.text("PAYMENT TERMS", 110, headerY + 34);

          doc.setFont(pdfFont, "bold");
          doc.setTextColor(textColor[0], textColor[1], textColor[2]);
          doc.text(clientName || "N/A", 20, headerY + 40);
          doc.setFont(pdfFont, "normal");
          doc.text(billingAddress || "", 20, headerY + 46);
          doc.text(`Ref: ${matterRef || "N/A"}\n${paymentTerms || ""}`, 110, headerY + 40);
        } else {
          doc.setFont(pdfFont, "bold");
          doc.setFontSize(10);
          doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
          doc.text(`${firmName} - ${invoiceTitle} #${invoiceNumber}`, 20, 15);
          
          doc.setFont(pdfFont, "normal");
          doc.setFontSize(8);
          doc.setTextColor(lightGray[0], lightGray[1], lightGray[2]);
          doc.text(`Page ${pageNum} of ${totalPages}`, 190, 15, { align: "right" });

          doc.setDrawColor(primaryColor[0], primaryColor[1], primaryColor[2]);
          doc.setLineWidth(0.3);
          doc.line(20, 18, 190, 18);
        }

        const tableStartY = isFirstPage ? (logo ? 110 : 95) : 25;
        doc.setDrawColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.setLineWidth(0.3);
        doc.line(20, tableStartY, 190, tableStartY);

        doc.setFont(pdfFont, "bold");
        doc.setFontSize(10);
        doc.setTextColor(textColor[0], textColor[1], textColor[2]);
        doc.text("Description", 20, tableStartY + 6);
        doc.text("Hrs", 110, tableStartY + 6, { align: "right" });
        doc.text("Rate", 145, tableStartY + 6, { align: "right" });
        doc.text("Amount", 190, tableStartY + 6, { align: "right" });
        doc.line(20, tableStartY + 9, 190, tableStartY + 9);

        doc.setFont(pdfFont, "normal");
        let y = tableStartY + 16;
        chunk.forEach((item) => {
          const codeText = item.code ? `${item.code}: ` : "";
          doc.text(`${codeText}${item.description}`, 20, y);
          doc.text(item.hours, 110, y, { align: "right" });
          doc.text(`$${item.rate.toFixed(2)}`, 145, y, { align: "right" });
          doc.text(`$${item.amount.toFixed(2)}`, 190, y, { align: "right" });
          doc.line(20, y + 3, 190, y + 3);
          y += 10;
        });

        if (isLastPage) {
          y += 5;
          doc.setFont(pdfFont, "normal");
          doc.text("Subtotal", 130, y);
          doc.text(`$${subtotal.toFixed(2)}`, 190, y, { align: "right" });

          y += 7;
          doc.text("Tax (5%)", 130, y);
          doc.text(`$${tax.toFixed(2)}`, 190, y, { align: "right" });

          y += 7;
          doc.setFont(pdfFont, "bold");
          doc.text("Total Due", 130, y);
          doc.text(`$${total.toFixed(2)}`, 190, y, { align: "right" });

          doc.setDrawColor(lightGray[0], lightGray[1], lightGray[2]);
          doc.line(20, 255, 190, 255);
          doc.setFont(pdfFont, "normal");
          doc.setFontSize(8);
          doc.setTextColor(lightGray[0], lightGray[1], lightGray[2]);
          doc.text(disclaimer, 20, 261, { maxWidth: 170 });
        }

        doc.setFont(pdfFont, "normal");
        doc.setFontSize(8);
        doc.setTextColor(lightGray[0], lightGray[1], lightGray[2]);
        doc.text(`Page ${pageNum} of ${totalPages}`, 105, 290, { align: "center" });
      });

      const pdfBase64 = doc.output("datauristring");

      const targetCase = cases.find(c => c.id === selectedCaseId);
      const clientEmail = targetCase?.client.email || "client@example.com";

      const body = {
        invoiceNumber,
        clientName,
        clientEmail,
        pdfBase64,
        caseId: selectedCaseId || null,
        billingAddress,
        matterRef,
        paymentTerms,
        globalRate,
        issuedDate,
        subtotal,
        tax,
        total,
        lineItems: lineItems.map(item => ({
          code: item.code,
          description: item.description,
          hours: item.hours,
          rate: item.rate,
          amount: item.amount,
        })),
      };

      const res = await fetch("/api/invoices/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (res.ok) {
        showToast(`Invoice #${invoiceNumber} approved & emailed successfully`, "check_circle", "success");
        useNotificationStore.getState().addNotification({
          title: "Invoice Approved & Sent",
          description: `Invoice #${invoiceNumber} for ${clientName} approved and dispatched to ${clientEmail || "client"}.`,
          type: "BILLING",
          link: "/billing"
        });
        await fetchSavedInvoices();
        setShowSuccess(true);
      } else {
        const errorData = await res.json();
        showToast(`Failed to approve: ${errorData.error || "Unknown error"}`, "error", "error");
      }
    } catch (err) {
      console.error(err);
      showToast("Failed to compile or dispatch invoice", "error", "error");
    } finally {
      setIsSending(false);
    }
  };

  const handleExportCSV = () => {
    const headers = "Date,Code,Description,Hours,Rate,Amount\n";
    const rows = lineItems.map((item) => `Oct 2023,${item.code},${item.description},${item.hours},$${item.rate},$${item.amount.toFixed(2)}`).join("\n");
    const blob = new Blob([headers + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "time_log_export.csv";
    a.click();
    URL.revokeObjectURL(url);
    showToast("Time log exported as CSV", "download", "success");
  };

  const handleDeleteItem = (id: string) => {
    setLineItems((prev) => prev.filter((item) => item.id !== id));
    showToast("Line item removed", "delete", "warning");
  };

  const handlePrint = () => {
    window.print();
    showToast("Print dialog opened", "print", "info");
  };

  // Real programmatic jsPDF download!
  const handleDownloadPDF = () => {
    try {
      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4"
      });

      const pageChunks = chunkLineItems(lineItems);
      const totalPages = pageChunks.length;

      // Font mapping
      const fontMap: Record<string, string> = {
        "Inter": "helvetica",
        "Georgia": "times",
        "Courier New": "courier"
      };
      const pdfFont = fontMap[fontFamily] || "helvetica";

      // Color converter
      const hexToRgb = (hex: string): [number, number, number] => {
        const shorthandRegex = /^#?([a-f\d])([a-f\d])([a-f\d])$/i;
        const fullHex = hex.replace(shorthandRegex, (_, r, g, b) => r + r + g + g + b + b);
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(fullHex);
        return result ? [
          parseInt(result[1], 16),
          parseInt(result[2], 16),
          parseInt(result[3], 16)
        ] : [3, 22, 53];
      };

      const primaryColor = hexToRgb(accentColor);
      const textColor = [31, 41, 55];
      const lightGray = [107, 114, 128];

      pageChunks.forEach((chunk, index) => {
        const pageNum = index + 1;
        const isFirstPage = pageNum === 1;
        const isLastPage = pageNum === totalPages;

        if (!isFirstPage) {
          doc.addPage();
        }

        // Header / Brand Details
        if (isFirstPage) {
          // Logo if uploaded
          if (logo) {
            try {
              // Extract format
              const formatMatch = logo.match(/^data:image\/(png|jpeg|jpg);base64,/);
              const format = formatMatch ? formatMatch[1].toUpperCase() : "PNG";
              doc.addImage(logo, format, 20, 20, 30, 15);
            } catch (err) {
              console.error("Failed to add image to PDF:", err);
            }
          }

          const headerY = logo ? 42 : 25;
          doc.setFont(pdfFont, "bold");
          doc.setFontSize(22);
          doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
          doc.text(firmName, 20, headerY);

          doc.setFont(pdfFont, "normal");
          doc.setFontSize(10);
          doc.setTextColor(textColor[0], textColor[1], textColor[2]);
          doc.text(firmAddress, 20, headerY + 6);

          // Invoice Title
          doc.setFont(pdfFont, "bold");
          doc.setFontSize(28);
          doc.setTextColor(lightGray[0], lightGray[1], lightGray[2]);
          doc.text(invoiceTitle, 140, 25);

          doc.setFontSize(10);
          doc.setTextColor(textColor[0], textColor[1], textColor[2]);
          doc.text(`#${invoiceNumber}`, 140, 32);
          doc.text(`Issued: ${issuedDate}`, 140, 37);

          // Divider line
          doc.setDrawColor(primaryColor[0], primaryColor[1], primaryColor[2]);
          doc.setLineWidth(0.5);
          doc.line(20, headerY + 24, 190, headerY + 24);

          // Billed To / Payment Details
          doc.setFont(pdfFont, "bold");
          doc.setFontSize(10);
          doc.setTextColor(lightGray[0], lightGray[1], lightGray[2]);
          doc.text("BILLED TO", 20, headerY + 34);
          doc.text("PAYMENT TERMS", 110, headerY + 34);

          doc.setFont(pdfFont, "bold");
          doc.setTextColor(textColor[0], textColor[1], textColor[2]);
          doc.text(clientName || "N/A", 20, headerY + 40);
          doc.setFont(pdfFont, "normal");
          doc.text(billingAddress || "", 20, headerY + 46);

          doc.text(`Ref: ${matterRef || "N/A"}\n${paymentTerms || ""}`, 110, headerY + 40);
        } else {
          // Page 2+ header details
          doc.setFont(pdfFont, "bold");
          doc.setFontSize(10);
          doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
          doc.text(`${firmName} - ${invoiceTitle} #${invoiceNumber}`, 20, 15);
          
          doc.setFont(pdfFont, "normal");
          doc.setFontSize(8);
          doc.setTextColor(lightGray[0], lightGray[1], lightGray[2]);
          doc.text(`Page ${pageNum} of ${totalPages}`, 190, 15, { align: "right" });

          // Divider
          doc.setDrawColor(primaryColor[0], primaryColor[1], primaryColor[2]);
          doc.setLineWidth(0.3);
          doc.line(20, 18, 190, 18);
        }

        // Table Headers
        const tableStartY = isFirstPage ? (logo ? 110 : 95) : 25;
        doc.setDrawColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.setLineWidth(0.3);
        doc.line(20, tableStartY, 190, tableStartY);

        doc.setFont(pdfFont, "bold");
        doc.setFontSize(10);
        doc.setTextColor(textColor[0], textColor[1], textColor[2]);
        doc.text("Description", 20, tableStartY + 6);
        doc.text("Hrs", 110, tableStartY + 6, { align: "right" });
        doc.text("Rate", 145, tableStartY + 6, { align: "right" });
        doc.text("Amount", 190, tableStartY + 6, { align: "right" });

        doc.line(20, tableStartY + 9, 190, tableStartY + 9);

        // Table Body rows
        doc.setFont(pdfFont, "normal");
        let y = tableStartY + 16;
        chunk.forEach((item) => {
          const codeText = item.code ? `${item.code}: ` : "";
          doc.text(`${codeText}${item.description}`, 20, y);
          doc.text(item.hours, 110, y, { align: "right" });
          doc.text(`$${item.rate.toFixed(2)}`, 145, y, { align: "right" });
          doc.text(`$${item.amount.toFixed(2)}`, 190, y, { align: "right" });
          doc.line(20, y + 3, 190, y + 3);
          y += 10;
        });

        // Totals & Footer on Last Page
        if (isLastPage) {
          y += 5;
          doc.setFont(pdfFont, "normal");
          doc.text("Subtotal", 130, y);
          doc.text(`$${subtotal.toFixed(2)}`, 190, y, { align: "right" });

          y += 7;
          doc.text("Tax (5%)", 130, y);
          doc.text(`$${tax.toFixed(2)}`, 190, y, { align: "right" });

          y += 7;
          doc.setFont(pdfFont, "bold");
          doc.text("Total Due", 130, y);
          doc.text(`$${total.toFixed(2)}`, 190, y, { align: "right" });

          // Footer
          doc.setDrawColor(lightGray[0], lightGray[1], lightGray[2]);
          doc.line(20, 255, 190, 255);
          doc.setFont(pdfFont, "normal");
          doc.setFontSize(8);
          doc.setTextColor(lightGray[0], lightGray[1], lightGray[2]);
          doc.text(disclaimer, 20, 261, { maxWidth: 170 });
        }

        // Draw page counter at bottom center
        doc.setFont(pdfFont, "normal");
        doc.setFontSize(8);
        doc.setTextColor(lightGray[0], lightGray[1], lightGray[2]);
        doc.text(`Page ${pageNum} of ${totalPages}`, 105, 290, { align: "center" });
      });

      doc.save(`${invoiceNumber}_${clientName ? clientName.replace(/\s+/g, "_") : "Client"}.pdf`);
      showToast("PDF Invoice Downloaded", "download", "success");
    } catch (err) {
      console.error(err);
      showToast("Failed to compile PDF document", "error", "error");
    }
  };

  const handleDownloadDOCX = async () => {
    try {
      const docx = await import("docx");
      const {
        Document,
        Packer,
        Paragraph,
        TextRun,
        Table,
        TableRow,
        TableCell,
        WidthType,
        BorderStyle,
        AlignmentType
      } = docx;

      const cleanHexColor = accentColor.replace("#", "");

      // Table Header Row
      const tableRows = [
        new TableRow({
          tableHeader: true,
          children: [
            new TableCell({
              width: { size: 50, type: WidthType.PERCENTAGE },
              shading: { fill: cleanHexColor },
              children: [new Paragraph({ children: [new TextRun({ text: "Description", bold: true, color: "FFFFFF", size: 20 })] })],
            }),
            new TableCell({
              width: { size: 15, type: WidthType.PERCENTAGE },
              shading: { fill: cleanHexColor },
              children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: "Qty/Hrs", bold: true, color: "FFFFFF", size: 20 })] })],
            }),
            new TableCell({
              width: { size: 15, type: WidthType.PERCENTAGE },
              shading: { fill: cleanHexColor },
              children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: "Rate", bold: true, color: "FFFFFF", size: 20 })] })],
            }),
            new TableCell({
              width: { size: 20, type: WidthType.PERCENTAGE },
              shading: { fill: cleanHexColor },
              children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: "Amount", bold: true, color: "FFFFFF", size: 20 })] })],
            }),
          ],
        }),
        // Table Body Rows
        ...lineItems.map((item) => {
          const descText = `${item.code ? item.code + ": " : ""}${item.description}`;
          return new TableRow({
            children: [
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                children: [new Paragraph({ children: [new TextRun({ text: descText, size: 18 })] })],
              }),
              new TableCell({
                width: { size: 15, type: WidthType.PERCENTAGE },
                children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: item.hours, size: 18 })] })],
              }),
              new TableCell({
                width: { size: 15, type: WidthType.PERCENTAGE },
                children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `$${item.rate.toFixed(2)}`, size: 18 })] })],
              }),
              new TableCell({
                width: { size: 20, type: WidthType.PERCENTAGE },
                children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `$${item.amount.toFixed(2)}`, size: 18, bold: true })] })],
              }),
            ],
          });
        }),
      ];

      // Document layout
      const docChildren: any[] = [
        new Paragraph({
          children: [
            new TextRun({
              text: firmName,
              bold: true,
              size: 32,
              color: cleanHexColor,
            }),
          ],
        }),
        ...firmAddress.split("\n").map(line => new Paragraph({
          children: [
            new TextRun({
              text: line,
              size: 18,
              color: "4B5563"
            }),
          ],
        })),
        new Paragraph({ text: "" }),

        new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [
            new TextRun({
              text: invoiceTitle,
              bold: true,
              size: 48,
              color: "6B7280",
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [
            new TextRun({
              text: `#${invoiceNumber}`,
              bold: true,
              size: 20,
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [
            new TextRun({
              text: `Issued: ${issuedDate}`,
              size: 18,
              color: "6B7280",
            }),
          ],
        }),
        new Paragraph({ text: "" }),

        // Divider Line
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 100, type: WidthType.PERCENTAGE },
                  borders: {
                    top: { style: BorderStyle.NONE },
                    bottom: { style: BorderStyle.SINGLE, size: 8, color: cleanHexColor },
                    left: { style: BorderStyle.NONE },
                    right: { style: BorderStyle.NONE },
                  },
                  children: [],
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ text: "" }),

        // Client and Terms Table
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: {
            top: { style: BorderStyle.NONE },
            bottom: { style: BorderStyle.NONE },
            left: { style: BorderStyle.NONE },
            right: { style: BorderStyle.NONE },
            insideHorizontal: { style: BorderStyle.NONE },
            insideVertical: { style: BorderStyle.NONE },
          },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({ children: [new TextRun({ text: "BILLED TO", bold: true, color: "6B7280", size: 18 })] }),
                    new Paragraph({ children: [new TextRun({ text: clientName || "N/A", bold: true, size: 20 })] }),
                    ...billingAddress.split("\n").map(line => new Paragraph({ children: [new TextRun({ text: line, size: 18 })] })),
                  ],
                }),
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({ children: [new TextRun({ text: "PAYMENT TERMS & REF", bold: true, color: "6B7280", size: 18 })] }),
                    new Paragraph({ children: [new TextRun({ text: `Ref: ${matterRef || "N/A"}`, bold: true, size: 18 })] }),
                    ...paymentTerms.split("\n").map(line => new Paragraph({ children: [new TextRun({ text: line, size: 18 })] })),
                  ],
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ text: "" }),
        new Paragraph({ text: "" }),

        // Main Table
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: tableRows,
        }),
        new Paragraph({ text: "" }),
        new Paragraph({ text: "" }),

        // Totals
        new Table({
          alignment: AlignmentType.RIGHT,
          width: { size: 40, type: WidthType.PERCENTAGE },
          borders: {
            top: { style: BorderStyle.NONE },
            bottom: { style: BorderStyle.NONE },
            left: { style: BorderStyle.NONE },
            right: { style: BorderStyle.NONE },
            insideHorizontal: { style: BorderStyle.NONE },
            insideVertical: { style: BorderStyle.NONE },
          },
          rows: [
            new TableRow({
              children: [
                new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: "Subtotal", size: 18 })] })] }),
                new TableCell({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `$${subtotal.toFixed(2)}`, size: 18 })] })] }),
              ],
            }),
            new TableRow({
              children: [
                new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: "Tax (5%)", size: 18 })] })] }),
                new TableCell({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `$${tax.toFixed(2)}`, size: 18 })] })] }),
              ],
            }),
            new TableRow({
              children: [
                new TableCell({
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 8, color: cleanHexColor },
                  },
                  children: [new Paragraph({ children: [new TextRun({ text: "Total Due", bold: true, size: 20, color: cleanHexColor })] })],
                }),
                new TableCell({
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 8, color: cleanHexColor },
                  },
                  children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `$${total.toFixed(2)}`, bold: true, size: 20, color: cleanHexColor })] })],
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ text: "" }),
        new Paragraph({ text: "" }),

        // Disclaimer Note / Footer
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 100, type: WidthType.PERCENTAGE },
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 4, color: "E5E7EB" },
                  },
                  children: [
                    new Paragraph({ text: "" }),
                    ...disclaimer.split("\n").map((line) => new Paragraph({
                      children: [
                        new TextRun({
                          text: line,
                          size: 16,
                          italics: true,
                          color: "6B7280",
                        }),
                      ],
                    })),
                  ],
                }),
              ],
            }),
          ],
        }),
      ];

      const doc = new Document({
        sections: [
          {
            properties: {
              page: {
                margin: {
                  top: 1440,
                  bottom: 1440,
                  left: 1440,
                  right: 1440,
                },
              },
            },
            children: docChildren,
          },
        ],
      });

      const blob = await Packer.toBlob(doc);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${invoiceNumber}_${clientName ? clientName.replace(/\s+/g, "_") : "Client"}.docx`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("Word DOCX Invoice Downloaded", "download", "success");
    } catch (err) {
      console.error(err);
      showToast("Failed to compile DOCX document", "error", "error");
    }
  };

  // Convert Automated Log entries to invoice line items
  const handleGenerateInvoice = () => {
    if (!selectedCaseId) {
      showToast("Please select a matter in the Invoice Builder first", "warning", "error");
      return;
    }
    const matchingCase = cases.find((c) => c.id === selectedCaseId);
    if (!matchingCase) {
      showToast("Selected matter not found", "warning", "error");
      return;
    }
    // Filter time logs linked to this case
    const linkedLogs = timeLogData.filter(
      (log) => 
        log.caseId === matchingCase.id || 
        log.description.toLowerCase().includes(matchingCase.name.toLowerCase())
    );

    if (linkedLogs.length === 0) {
      showToast(`No time logs found for ${matchingCase.name}`, "info", "info");
      setLineItems([]);
      return;
    }

    const generatedItems: LineItem[] = linkedLogs.map((entry) => ({
      id: entry.id,
      code: entry.code,
      description: entry.description,
      hours: entry.hours,
      rate: entry.rate,
      amount: (parseFloat(entry.hours) || 0) * entry.rate
    }));
    const defaultRateVal = generatedItems.length > 0 ? generatedItems[0].rate : 450;
    setGlobalRate(defaultRateVal);
    setLineItems(generatedItems);
    showToast(`Invoice populated from Automated Time-Log entries for ${matchingCase.name}`, "receipt_long", "success");
  };

  const handleTimeLogEdit = async (id: string, field: keyof TimeLogEntry, value: any) => {
    try {
      await updateTimeLogEntry(id, { [field]: value });
    } catch (err) {
      console.error("Failed to persist time log edit:", err);
    }
  };

  return (
    <>
      <header className={`fixed top-0 right-0 h-16 flex justify-between items-center px-gutter bg-surface border-b border-outline-variant shadow-sm z-40 transition-all duration-300 ${isCollapsed ? 'left-[72px]' : 'left-[280px]'}`}>
        <div className="flex items-center gap-sm min-w-0">
          <button
            type="button"
            onClick={toggleSidebar}
            className="w-8 h-8 rounded-lg border border-[#e4e2e5] bg-[#f5f3f6] hover:bg-[#efedf0] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar to icons'}
          >
            <span className="material-symbols-outlined text-[18px] text-[#44474e]">{isCollapsed ? 'menu_open' : 'menu'}</span>
          </button>
          <h2 className="text-md md:text-lg font-bold text-primary truncate shrink-0 ml-xs">
            {role === "ASSOCIATE" ? "My Time-Logs" : "Billing & Invoices"}
          </h2>
          {role !== "ASSOCIATE" && (
            <nav className="hidden md:flex gap-md ml-lg">
              <button 
                className={`font-label-md text-label-md pb-1 bg-transparent border-none cursor-pointer transition-all ${activeTab === 'invoices' ? 'text-primary border-b-2 border-primary font-bold' : 'text-on-surface-variant hover:text-primary'}`}
                onClick={() => setActiveTab("invoices")}
              >
                Invoices
              </button>
              <button 
                className={`font-label-md text-label-md pb-1 bg-transparent border-none cursor-pointer transition-all ${activeTab === 'analytics' ? 'text-primary border-b-2 border-primary font-bold' : 'text-on-surface-variant hover:text-primary'}`}
                onClick={() => setActiveTab("analytics")}
              >
                Billing Analytics
              </button>
            </nav>
          )}
        </div>
        <div className="flex items-center gap-md">
          <button
            type="button"
            className="material-symbols-outlined text-secondary hover:text-primary cursor-pointer flex items-center justify-center w-8 h-8 rounded-full hover:bg-surface-container-high bg-transparent border-none"
            onClick={() => setShowSearch(true)}
            title="Search Workspace..."
          >
            search
          </button>
          <HeaderStopwatch />
          <NotificationMenu />
          <ProfileMenu />
        </div>
      </header>

      <main className={`mt-16 p-gutter h-[calc(100vh-64px)] overflow-y-auto custom-scrollbar transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
        {activeTab === "invoices" ? (
          <>
            {/* Stat Cards - Scoped by Role */}
            {role === "ASSOCIATE" ? (
              <div className="grid grid-cols-1 md:grid-cols-1 gap-md mb-gutter max-w-sm">
                <div className="bg-surface border border-outline-variant p-md rounded-lg hover:shadow-md transition-shadow cursor-pointer" onClick={() => showToast("Viewing my unbilled time details", "pending_actions", "info")}>
                  <div className="flex justify-between items-start mb-xs">
                    <span className="text-on-secondary-container font-label-md text-label-md">My Unbilled Time</span>
                    <span className="material-symbols-outlined text-on-primary-container">pending_actions</span>
                  </div>
                  <div className="font-headline-xl text-headline-xl text-primary">
                    {totalUnbilled.toLocaleString(undefined, { style: "currency", currency: "USD" })}
                  </div>
                  <div className="text-secondary text-[12px] mt-xs">Based on your logged time entries</div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-md mb-gutter">
                <div className="bg-surface border border-outline-variant p-md rounded-lg hover:shadow-md transition-shadow cursor-pointer" onClick={() => showToast("Viewing unbilled time details", "pending_actions", "info")}>
                  <div className="flex justify-between items-start mb-xs">
                    <span className="text-on-secondary-container font-label-md text-label-md">Unbilled Time</span>
                    <span className="material-symbols-outlined text-on-primary-container">pending_actions</span>
                  </div>
                  <div className="font-headline-xl text-headline-xl text-primary">
                    {totalUnbilled.toLocaleString(undefined, { style: "currency", currency: "USD" })}
                  </div>
                  <div className="text-on-tertiary-fixed-variant text-[12px] flex items-center gap-xs mt-xs">
                    <span className="material-symbols-outlined text-[14px]">trending_up</span>
                    +12% from last month
                  </div>
                </div>
                <div className="bg-surface border border-outline-variant p-md rounded-lg hover:shadow-md transition-shadow cursor-pointer" onClick={() => showToast(`${draftInvoicesCount} draft invoices awaiting review`, "description", "info")}>
                  <div className="flex justify-between items-start mb-xs">
                    <span className="text-on-secondary-container font-label-md text-label-md">Draft Invoices</span>
                    <span className="material-symbols-outlined text-on-primary-container">description</span>
                  </div>
                  <div className="font-headline-xl text-headline-xl text-primary">{draftInvoicesCount || 14}</div>
                  <div className="text-secondary text-[12px] mt-xs">Awaiting review and approval</div>
                </div>
                <div className="bg-surface border border-outline-variant p-md rounded-lg hover:shadow-md transition-shadow cursor-pointer" onClick={() => showToast("4 accounts are overdue. Follow-up emails queued.", "warning", "error")}>
                  <div className="flex justify-between items-start mb-xs">
                    <span className="text-on-secondary-container font-label-md text-label-md">Outstanding Receivables</span>
                    <span className="material-symbols-outlined text-error">warning</span>
                  </div>
                  <div className="font-headline-xl text-headline-xl text-primary">
                    {outstandingReceivables.toLocaleString(undefined, { style: "currency", currency: "USD" })}
                  </div>
                  <div className="text-error text-[12px] mt-xs font-semibold">4 Overdue accounts</div>
                </div>
                <div className="bg-surface border border-outline-variant p-md rounded-lg hover:shadow-md transition-shadow cursor-pointer" onClick={() => showToast("Trust ledger: $150,000.00 secured", "account_balance", "info")}>
                  <div className="flex justify-between items-start mb-xs">
                    <span className="text-on-secondary-container font-label-md text-label-md">Trust Ledger Balance</span>
                    <span className="material-symbols-outlined text-on-tertiary-container">account_balance</span>
                  </div>
                  <div className="font-headline-xl text-headline-xl text-primary">$150,000.00</div>
                  <div className="text-secondary text-[12px] mt-xs">Secured retainer funds</div>
                </div>
              </div>
            )}

        {/* Dynamic Table Log */}
        <div className="bg-surface border border-outline-variant rounded-lg mb-gutter overflow-hidden shadow-sm">
          <div className="px-md py-sm border-b border-outline-variant flex flex-col md:flex-row md:items-center justify-between gap-sm">
            <div className="flex flex-col md:flex-row md:items-center gap-md">
              <h3 className="font-headline-md text-headline-md text-primary font-bold">Automated Time-Log</h3>
              <div className="relative w-full md:w-60">
                <input
                  className="bg-surface border border-outline-variant rounded-lg pl-9 pr-4 py-xs text-[12px] font-bold w-full focus:ring-2 focus:ring-primary/20 outline-none transition-all shadow-sm"
                  placeholder="Search time logs..."
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[16px]">
                  search
                </span>
              </div>
            </div>
            <div className="flex gap-sm">
              {role !== "ASSOCIATE" && (
                <button
                  className="text-secondary border border-outline-variant px-sm py-xs rounded font-label-md text-label-md hover:bg-surface-container-low transition-all cursor-pointer flex items-center gap-xs"
                  onClick={async () => {
                    try {
                      const res = await fetch("/api/emails");
                      if (res.ok) {
                        const logs = await res.json();
                        setEmailLogs(logs);
                        setShowEmailLogs(true);
                      }
                    } catch (err) {
                      showToast("Failed to load email outbox", "error", "error");
                    }
                  }}
                >
                  <span className="material-symbols-outlined text-[18px]">mail_outline</span>
                  Email Outbox
                </button>
              )}
              <button
                className="text-secondary border border-outline-variant px-sm py-xs rounded font-label-md text-label-md hover:bg-surface-container-low transition-all cursor-pointer"
                onClick={handleExportCSV}
              >
                Export CSV
              </button>
              {role !== "ASSOCIATE" && (
                <button
                  className="bg-primary text-on-primary px-sm py-xs rounded font-label-md text-label-md flex items-center gap-xs hover:opacity-90 transition-all cursor-pointer"
                  onClick={handleGenerateInvoice}
                >
                  <span className="material-symbols-outlined text-[18px]">add</span>
                  Generate Invoice
                </button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container text-on-secondary-container font-label-md text-label-md border-b border-outline-variant">
                  <th className="py-sm px-sm w-32">DATE</th>
                  <th className="py-sm px-sm w-20">CODE</th>
                  <th className="py-sm px-sm">DESCRIPTION</th>
                  <th className="py-sm px-sm text-right w-24">HOURS</th>
                  <th className="py-sm px-sm text-right w-28">RATE ($/HR)</th>
                  <th className="py-sm px-sm text-right w-16">ACTION</th>
                </tr>
              </thead>
              <tbody className="font-body-sm text-body-sm text-on-surface divide-y divide-outline-variant/30">
                {filteredTimeLogs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-surface-container-low/40 transition-colors group">
                    <td className="py-xs px-sm">
                      <input
                        type="text"
                        className="w-full bg-transparent hover:bg-surface-container border-none focus:bg-surface-container focus:ring-1 focus:ring-primary rounded px-xs py-1 outline-none transition-all font-body-sm text-body-sm text-on-surface"
                        defaultValue={entry.date}
                        onBlur={(e) => {
                          if (e.target.value !== entry.date) {
                            handleTimeLogEdit(entry.id, "date", e.target.value);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.currentTarget.blur();
                          }
                        }}
                      />
                    </td>
                    <td className="py-xs px-sm">
                      <select
                        className="w-full bg-transparent hover:bg-surface-container border-none focus:bg-surface-container focus:ring-1 focus:ring-primary rounded px-xs py-1 outline-none transition-all font-mono text-xs text-on-surface cursor-pointer"
                        defaultValue={entry.code}
                        onChange={(e) => {
                          handleTimeLogEdit(entry.id, "code", e.target.value);
                        }}
                      >
                        <option value="L110">L110</option>
                        <option value="L120">L120</option>
                        <option value="L190">L190</option>
                        <option value="L240">L240</option>
                        <option value="L310">L310</option>
                        <option value="L410">L410</option>
                      </select>
                    </td>
                    <td className="py-xs px-sm">
                      <input
                        type="text"
                        className="w-full bg-transparent hover:bg-surface-container border-none focus:bg-surface-container focus:ring-1 focus:ring-primary rounded px-xs py-1 outline-none transition-all font-body-sm text-body-sm text-on-surface"
                        defaultValue={entry.description}
                        onBlur={(e) => {
                          if (e.target.value !== entry.description) {
                            handleTimeLogEdit(entry.id, "description", e.target.value);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.currentTarget.blur();
                          }
                        }}
                      />
                    </td>
                    <td className="py-xs px-sm text-right">
                      <input
                        type="number"
                        step="0.05"
                        className="w-full bg-transparent hover:bg-surface-container border-none focus:bg-surface-container focus:ring-1 focus:ring-primary rounded px-xs py-1 outline-none text-right transition-all font-semibold font-body-sm text-body-sm text-on-surface"
                        defaultValue={entry.hours}
                        onBlur={(e) => {
                          if (e.target.value !== entry.hours) {
                            handleTimeLogEdit(entry.id, "hours", e.target.value);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.currentTarget.blur();
                          }
                        }}
                      />
                    </td>
                    <td className="py-xs px-sm text-right">
                      <input
                        type="number"
                        className="w-full bg-transparent hover:bg-surface-container border-none focus:bg-surface-container focus:ring-1 focus:ring-primary rounded px-xs py-1 outline-none text-right transition-all font-semibold font-body-sm text-body-sm text-on-surface"
                        defaultValue={entry.rate}
                        onBlur={(e) => {
                          const val = parseFloat(e.target.value);
                          if (!isNaN(val) && val !== entry.rate) {
                            handleTimeLogEdit(entry.id, "rate", val);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.currentTarget.blur();
                          }
                        }}
                      />
                    </td>
                    <td className="py-xs px-sm text-right">
                      <button 
                        className="material-symbols-outlined text-[18px] text-error hover:bg-error-container/20 rounded p-1 cursor-pointer bg-transparent border-none"
                        onClick={() => handleDeleteTimeLog(entry.id)}
                        title="Delete Time Log"
                      >
                        delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {role !== "ASSOCIATE" && (
          <div className="flex gap-md h-[700px] mb-gutter">
            
            {/* Invoice Builder Panel */}
          <div className="flex-1 bg-surface border border-outline-variant rounded-lg flex flex-col shadow-sm">
            <div className="p-md border-b border-outline-variant flex justify-between items-center">
              <h3 className="font-headline-md text-headline-md text-primary">Invoice Builder</h3>
              <div className="flex gap-xs">
                <span className="px-xs py-[2px] bg-secondary-container text-on-secondary-container rounded text-[10px] font-bold uppercase">Draft {invoiceNumber}</span>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-md space-y-md custom-scrollbar">
              
              {/* Load Draft Selection */}
              {savedInvoices.filter(inv => inv.status === "Draft").length > 0 && (
                <div className="p-sm bg-surface-container-low border border-outline-variant rounded-xl flex items-center justify-between gap-md mb-xs animate-in fade-in">
                  <div className="flex items-center gap-xs shrink-0">
                    <span className="material-symbols-outlined text-primary text-[20px]">drafts</span>
                    <span className="font-bold text-xs text-primary">Edit Saved Draft:</span>
                  </div>
                  <select
                    className="flex-1 border border-outline-variant p-xs rounded focus:ring-primary-container outline-none text-xs bg-surface cursor-pointer font-semibold"
                    value={selectedDraftId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedDraftId(val);
                      if (val) handleLoadDraft(val);
                    }}
                  >
                    <option value="">-- Select Saved Draft to Load --</option>
                    {savedInvoices
                      .filter(inv => inv.status === "Draft")
                      .map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.invoiceNumber} - {inv.clientName} (Total: ${inv.total.toFixed(2)})
                        </option>
                      ))}
                  </select>
                </div>
              )}
              
              {/* Select Matter Grid - Professional 2-Row Layout */}
              <div className="space-y-md">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-md">
                  <div>
                    <label className="font-label-md text-label-md text-on-surface-variant block mb-base font-bold">Select Matter (Real-time DB)</label>
                    <select
                      className="w-full border border-outline-variant p-sm rounded focus:ring-primary-container outline-none font-body-sm text-body-sm bg-surface cursor-pointer"
                      value={selectedCaseId}
                      onChange={(e) => setSelectedCaseId(e.target.value)}
                    >
                      <option value="">-- Choose Matter --</option>
                      {cases.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.caseNumber})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-label-md text-label-md text-on-surface-variant block mb-base font-bold">Invoice Number</label>
                    <input 
                      className="w-full border border-outline-variant p-sm rounded focus:ring-primary-container outline-none font-body-sm text-body-sm bg-surface" 
                      type="text" 
                      value={invoiceNumber}
                      onChange={(e) => setInvoiceNumber(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="font-label-md text-label-md text-on-surface-variant block mb-base font-bold">Issue Date</label>
                    <input 
                      className="w-full border border-outline-variant p-sm rounded focus:ring-primary-container outline-none font-body-sm text-body-sm bg-surface" 
                      type="text" 
                      value={issuedDate}
                      onChange={(e) => setIssuedDate(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-md">
                  <div>
                    <label className="font-label-md text-label-md text-on-surface-variant block mb-base font-bold">Client Name</label>
                    <input 
                      className="w-full border border-outline-variant p-sm rounded focus:ring-primary-container outline-none font-body-sm text-body-sm bg-surface" 
                      type="text" 
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="font-label-md text-label-md text-on-surface-variant block mb-base font-bold">Matter Reference</label>
                    <input 
                      className="w-full border border-outline-variant p-sm rounded focus:ring-primary-container outline-none font-body-sm text-body-sm bg-surface" 
                      type="text" 
                      value={matterRef}
                      onChange={(e) => setMatterRef(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="font-label-md text-label-md text-on-surface-variant block mb-base font-bold">Standard Billing Rate ($/hr)</label>
                    <input 
                      className="w-full border border-outline-variant p-sm rounded focus:ring-primary-container outline-none font-body-sm text-body-sm bg-surface" 
                      type="number" 
                      value={globalRate}
                      onChange={(e) => {
                        const newRate = parseFloat(e.target.value) || 0;
                        setGlobalRate(newRate);
                        // Update all line items in the builder draft to this rate
                        setLineItems((prev) =>
                          prev.map((item) => ({
                            ...item,
                            rate: newRate,
                            amount: (parseFloat(item.hours) || 0) * newRate,
                          }))
                        );
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Template Style Customizer Accordion */}
              <div className="border border-outline-variant rounded-lg overflow-hidden bg-surface-container-lowest">
                <button
                  type="button"
                  className="w-full px-md py-sm bg-surface-container flex justify-between items-center text-left hover:bg-surface-container-high transition-colors border-none outline-none cursor-pointer"
                  onClick={() => setShowCustomizer(!showCustomizer)}
                >
                  <div className="flex items-center gap-xs font-bold text-primary font-label-md text-label-md">
                    <span className="material-symbols-outlined text-[18px]">palette</span>
                    Invoice Template &amp; Styling
                  </div>
                  <span className="material-symbols-outlined text-secondary text-[20px]">
                    {showCustomizer ? "expand_less" : "expand_more"}
                  </span>
                </button>
                {showCustomizer && (
                  <div className="p-md space-y-md border-t border-outline-variant animate-in slide-in-from-top-2 duration-150">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-md">
                      <div>
                        <label className="font-label-md text-[11px] text-on-surface-variant block mb-xs font-bold">Font Family</label>
                        <select
                          className="w-full border border-outline-variant p-xs rounded text-xs bg-surface cursor-pointer"
                          value={fontFamily}
                          onChange={(e) => setFontFamily(e.target.value)}
                        >
                          <option value="Inter">Modern Sans (Inter)</option>
                          <option value="Georgia">Traditional Serif (Georgia)</option>
                          <option value="Courier New">Technical Monospace (Courier)</option>
                        </select>
                      </div>
                      <div>
                        <label className="font-label-md text-[11px] text-on-surface-variant block mb-xs font-bold">Theme Color Picker</label>
                        <div className="flex items-center gap-xs">
                          <input
                            type="color"
                            className="w-8 h-8 rounded border border-outline-variant cursor-pointer p-0 bg-transparent"
                            value={accentColor}
                            onChange={(e) => setAccentColor(e.target.value)}
                          />
                          <input
                            type="text"
                            className="flex-1 border border-outline-variant px-xs py-1 rounded text-xs bg-surface font-mono"
                            value={accentColor}
                            onChange={(e) => setAccentColor(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-xs">
                      {[
                        { name: "Navy", hex: "#031635" },
                        { name: "Forest", hex: "#0f5132" },
                        { name: "Burgundy", hex: "#5c0617" },
                        { name: "Slate", hex: "#334155" },
                      ].map((preset) => (
                        <button
                          key={preset.hex}
                          type="button"
                          className="px-xs py-1 text-[10px] border border-outline-variant rounded hover:bg-surface-container-low transition-colors cursor-pointer text-secondary flex items-center justify-center gap-1 bg-surface font-semibold"
                          onClick={() => setAccentColor(preset.hex)}
                        >
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: preset.hex }}></span>
                          {preset.name}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-md">
                      <div>
                        <label className="font-label-md text-[11px] text-on-surface-variant block mb-xs font-bold">Invoice Title</label>
                        <input
                          type="text"
                          className="w-full border border-outline-variant p-xs rounded text-xs bg-surface"
                          value={invoiceTitle}
                          onChange={(e) => setInvoiceTitle(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="font-label-md text-[11px] text-on-surface-variant block mb-xs font-bold">Upload Logo (.png/.jpg)</label>
                        <div className="flex items-center gap-xs">
                          <input
                            type="file"
                            accept="image/*"
                            id="logo-uploader"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                const reader = new FileReader();
                                reader.onload = () => {
                                  setLogo(reader.result as string);
                                  showToast("Custom logo uploaded", "image", "success");
                                };
                                reader.readAsDataURL(file);
                              }
                            }}
                          />
                          <label
                            htmlFor="logo-uploader"
                            className="px-xs py-1 border border-outline-variant rounded hover:bg-surface-container-low transition-colors text-xs text-primary font-bold cursor-pointer bg-surface flex items-center gap-1"
                          >
                            <span className="material-symbols-outlined text-[16px]">upload_file</span>
                            Choose Logo
                          </label>
                          {logo && (
                            <button
                              type="button"
                              className="text-error hover:bg-error-container/20 rounded p-1 cursor-pointer bg-transparent border-none flex items-center"
                              onClick={() => {
                                setLogo("");
                                showToast("Logo removed", "delete", "warning");
                              }}
                              title="Remove logo"
                            >
                              <span className="material-symbols-outlined text-[16px]">close</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-md">
                      <div>
                        <label className="font-label-md text-[11px] text-on-surface-variant block mb-xs font-bold">Firm Name</label>
                        <input
                          type="text"
                          className="w-full border border-outline-variant p-xs rounded text-xs bg-surface"
                          value={firmName}
                          onChange={(e) => setFirmName(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="font-label-md text-[11px] text-on-surface-variant block mb-xs font-bold">Firm Address &amp; Info</label>
                        <textarea
                          rows={2}
                          className="w-full border border-outline-variant p-xs rounded text-xs bg-surface resize-none"
                          value={firmAddress}
                          onChange={(e) => setFirmAddress(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-md">
                      <div>
                        <label className="font-label-md text-[11px] text-on-surface-variant block mb-xs font-bold">Billed To Address</label>
                        <textarea
                          rows={3}
                          className="w-full border border-outline-variant p-xs rounded text-xs bg-surface resize-none font-body-sm text-body-sm"
                          value={billingAddress}
                          onChange={(e) => setBillingAddress(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="font-label-md text-[11px] text-on-surface-variant block mb-xs font-bold">Payment Terms &amp; Methods</label>
                        <textarea
                          rows={3}
                          className="w-full border border-outline-variant p-xs rounded text-xs bg-surface resize-none font-body-sm text-body-sm"
                          value={paymentTerms}
                          onChange={(e) => setPaymentTerms(e.target.value)}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="font-label-md text-[11px] text-on-surface-variant block mb-xs font-bold">Footer Note / Disclaimer</label>
                      <textarea
                        rows={2}
                        className="w-full border border-outline-variant p-xs rounded text-xs bg-surface resize-none"
                        value={disclaimer}
                        onChange={(e) => setDisclaimer(e.target.value)}
                      />
                    </div>
                  </div>
                )}
              </div>
              
              <div>
                <div className="flex justify-between items-center mb-xs">
                  <label className="font-label-md text-label-md text-on-surface-variant font-bold">Line Items</label>
                  <button
                    className="text-primary font-label-md text-label-md flex items-center gap-xs hover:underline"
                    onClick={() => setShowAddItem(true)}
                  >
                    <span className="material-symbols-outlined text-[16px]">add_circle</span> Add Item
                  </button>
                </div>
                <div className="space-y-xs">
                  {lineItems.map((item) => (
                    <div key={item.id} className="flex gap-xs items-center p-xs border border-outline-variant rounded bg-surface-container-lowest">
                      <div className="flex-1">
                        <div className="font-body-sm text-body-sm font-bold">{item.code}: {item.description}</div>
                        <div className="flex items-center gap-xs mt-xs text-xs text-on-surface-variant">
                          <input
                            type="number"
                            step="0.05"
                            className="w-16 border border-outline-variant rounded focus:ring-1 focus:ring-primary bg-surface px-xs py-0.5 text-xs text-center font-semibold text-on-surface"
                            value={item.hours}
                            onChange={(e) => {
                              const hrs = e.target.value;
                              setLineItems((prev) =>
                                prev.map((li) =>
                                  li.id === item.id
                                    ? { ...li, hours: hrs, amount: (parseFloat(hrs) || 0) * li.rate }
                                    : li
                                )
                              );
                            }}
                          />
                          <span>hrs @ $</span>
                          <input
                            type="number"
                            className="w-20 border border-outline-variant rounded focus:ring-1 focus:ring-primary bg-surface px-xs py-0.5 text-xs text-center font-semibold text-on-surface"
                            value={item.rate}
                            onChange={(e) => {
                              const rt = parseFloat(e.target.value) || 0;
                              setLineItems((prev) =>
                                prev.map((li) =>
                                  li.id === item.id
                                    ? { ...li, rate: rt, amount: (parseFloat(li.hours) || 0) * rt }
                                    : li
                                )
                              );
                            }}
                          />
                          <span>/hr</span>
                        </div>
                      </div>
                      <div className="font-bold text-primary">${item.amount.toFixed(2)}</div>
                      <button
                        className="text-error opacity-50 hover:opacity-100 transition-opacity bg-transparent border-none cursor-pointer"
                        onClick={() => handleDeleteItem(item.id)}
                      >
                        <span className="material-symbols-outlined">delete</span>
                      </button>
                    </div>
                  ))}
                  {lineItems.length === 0 && (
                    <div className="py-md text-center text-xs text-on-surface-variant italic border border-dashed border-outline-variant rounded">
                      No line items added. Select a Matter above to auto-populate.
                    </div>
                  )}
                </div>
              </div>
              
              <div className="pt-md border-t border-outline-variant space-y-xs">
                <div className="flex justify-between text-body-sm">
                  <span className="text-on-surface-variant">Subtotal</span>
                  <span>${subtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-body-sm">
                  <span className="text-on-surface-variant">Tax (5%)</span>
                  <span>${tax.toFixed(2)}</span>
                </div>
                <div className="flex justify-between font-headline-md text-headline-md text-primary pt-xs border-t border-outline-variant">
                  <span>TOTAL DUE</span>
                  <span>${total.toFixed(2)}</span>
                </div>
              </div>
            </div>
            
            <div className="p-md border-t border-outline-variant bg-surface-container-low flex justify-end gap-sm">
              <button
                className="text-secondary font-label-md text-label-md hover:underline bg-transparent border-none cursor-pointer"
                onClick={handleSaveDraft}
              >
                Save Draft
              </button>
              <button 
                className={`bg-primary text-on-primary px-lg py-xs rounded font-label-md text-label-md shadow-lg transition-all ${isSending ? 'opacity-50 cursor-not-allowed' : 'hover:opacity-90 active:scale-95'}`} 
                onClick={handleApprove}
                disabled={isSending}
              >
                {isSending ? 'Sending...' : 'Approve & Email Client'}
              </button>
            </div>
          </div>

          {/* Professional Preview Panel */}
          <div className="flex-1 bg-surface border border-outline-variant rounded-lg flex flex-col shadow-sm overflow-hidden">
            <div className="p-md border-b border-outline-variant flex justify-between items-center bg-white">
              <div className="flex items-center gap-xs">
                <span className="material-symbols-outlined text-on-surface-variant">visibility</span>
                <h3 className="font-headline-md text-headline-md text-primary">Professional Preview</h3>
                <span className="ml-xs text-[11px] bg-surface-container-high text-on-surface-variant px-xs py-0.5 rounded font-mono font-bold">
                  {Math.round(zoomLevel * 100)}% Zoom
                </span>
                <span className="text-[10px] text-on-surface-variant italic hidden lg:inline ml-sm">
                  (Pinch or Ctrl + Scroll to Zoom)
                </span>
              </div>
              <div className="flex gap-sm items-center">
                <button
                  className="text-on-surface-variant hover:text-primary flex items-center gap-xs text-xs font-bold bg-transparent border-none cursor-pointer"
                  onClick={handleDownloadPDF}
                  title="Download PDF"
                >
                  <span className="material-symbols-outlined text-[20px]">picture_as_pdf</span>
                  PDF
                </button>
                <button
                  className="text-on-surface-variant hover:text-primary flex items-center gap-xs text-xs font-bold bg-transparent border-none cursor-pointer"
                  onClick={handleDownloadDOCX}
                  title="Download Word Document"
                >
                  <span className="material-symbols-outlined text-[20px]">article</span>
                  DOCX
                </button>
                <button className="text-on-surface-variant hover:text-primary bg-transparent border-none cursor-pointer flex items-center" onClick={handlePrint} title="Print Invoice">
                  <span className="material-symbols-outlined text-[20px]">print</span>
                </button>
              </div>
            </div>
            <div 
              ref={previewContainerRef}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              className="flex-1 p-lg bg-surface-container-high overflow-y-auto custom-scrollbar flex flex-col items-center gap-md select-none" 
              style={{ backgroundImage: "radial-gradient(#d1d5db 0.5px, transparent 0.5px)", backgroundSize: "10px 10px" }}
            >
              {(() => {
                const chunks = chunkLineItems(lineItems);
                return chunks.map((chunk, index) => {
                  const isFirstPage = index === 0;
                  const isLastPage = index === chunks.length - 1;
                  const pageNumber = index + 1;
                  const totalPages = chunks.length;

                  return (
                    <div
                      key={index}
                      className="w-[595px] min-h-[842px] bg-white shadow-xl p-xl flex flex-col relative shrink-0 text-left"
                      style={{
                        transform: `scale(${zoomLevel})`,
                        transformOrigin: "top center",
                        transition: "transform 0.2s ease",
                        fontFamily: fontFamily === "Georgia" ? "Georgia, serif" : fontFamily === "Courier New" ? "Courier New, monospace" : "Inter, sans-serif",
                        marginBottom: `${(zoomLevel - 1) * 842}px`
                      }}
                    >
                      {/* Top Header Section */}
                      {isFirstPage ? (
                        <div className="flex justify-between items-start mb-lg">
                          <div>
                            {logo ? (
                              <img src={logo} alt="Firm Logo" className="max-h-12 max-w-[12rem] mb-xs object-contain" />
                            ) : null}
                            <h4 className="font-headline-lg text-headline-lg font-bold" style={{ color: accentColor }}>{firmName}</h4>
                            <p className="text-[10px] text-on-surface-variant leading-tight whitespace-pre-line">{firmAddress}</p>
                          </div>
                          <div className="text-right">
                            <h1 className="font-display-lg text-[36px] font-bold text-outline-variant tracking-tighter mb-base">{invoiceTitle}</h1>
                            <p className="text-sm font-bold">#{invoiceNumber}</p>
                            <p className="text-xs text-on-surface-variant">Issued: {issuedDate}</p>
                          </div>
                        </div>
                      ) : (
                        <div className="flex justify-between items-center mb-md border-b pb-xs" style={{ borderColor: accentColor }}>
                          <span className="text-[10px] font-bold" style={{ color: accentColor }}>{firmName} - {invoiceTitle} #{invoiceNumber}</span>
                          <span className="text-[10px] text-on-surface-variant">Page {pageNumber} of {totalPages}</span>
                        </div>
                      )}

                      {/* Billed To (Page 1 Only) */}
                      {isFirstPage && (
                        <div className="grid grid-cols-2 gap-xl mb-xl">
                          <div>
                            <p className="text-[10px] uppercase font-bold text-on-surface-variant mb-xs">Billed To</p>
                            <p className="text-sm font-bold">{clientName || "N/A"}</p>
                            <p className="text-[10px] text-on-surface-variant whitespace-pre-line leading-relaxed">{billingAddress}</p>
                          </div>
                          <div>
                            <p className="text-[10px] uppercase font-bold text-on-surface-variant mb-xs">Payment Terms</p>
                            <p className="text-[10px] text-on-surface-variant whitespace-pre-line leading-relaxed">{paymentTerms}</p>
                          </div>
                        </div>
                      )}

                      {/* Items Table */}
                      <div className="flex-1">
                        <table className="w-full text-left text-sm border-collapse">
                          <thead>
                            <tr className="border-b-2" style={{ borderColor: accentColor }}>
                              <th className="py-xs font-bold text-left">Description</th>
                              <th className="py-xs font-bold text-right w-16">Qty/Hrs</th>
                              <th className="py-xs font-bold text-right w-20">Rate</th>
                              <th className="py-xs font-bold text-right w-24">Amount</th>
                            </tr>
                          </thead>
                          <tbody>
                            {chunk.map((item) => (
                              <tr key={item.id} className="border-b border-outline-variant">
                                <td className="py-sm text-xs">{item.code ? `${item.code}: ` : ""}{item.description}</td>
                                <td className="py-sm text-right text-xs">{item.hours}</td>
                                <td className="py-sm text-right text-xs">${item.rate.toFixed(2)}</td>
                                <td className="py-sm text-right text-xs font-semibold">${item.amount.toFixed(2)}</td>
                              </tr>
                            ))}
                            {chunk.length === 0 && (
                              <tr>
                                <td colSpan={4} className="py-xl text-center text-xs text-on-surface-variant italic">
                                  No line items added to this invoice.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>

                      {/* Totals & Footer (Last Page Only) */}
                      {isLastPage && (
                        <>
                          <div className="mt-lg pt-lg flex justify-end">
                            <div className="w-48 space-y-xs">
                              <div className="flex justify-between text-xs">
                                <span>Subtotal</span>
                                <span>${subtotal.toFixed(2)}</span>
                              </div>
                              <div className="flex justify-between text-xs">
                                <span>Tax (5%)</span>
                                <span>${tax.toFixed(2)}</span>
                              </div>
                              <div className="flex justify-between font-bold text-lg pt-sm border-t-2" style={{ borderColor: accentColor }}>
                                <span>Total Due</span>
                                <span>${total.toFixed(2)}</span>
                              </div>
                            </div>
                          </div>

                          <div className="mt-xl text-[9px] text-on-surface-variant leading-tight border-t border-outline-variant pt-md whitespace-pre-line">
                            {disclaimer}
                          </div>
                        </>
                      )}

                      {/* Absolute Page Counter */}
                      <div className="absolute bottom-4 left-0 right-0 text-center text-[9px] text-on-surface-variant">
                        Page {pageNumber} of {totalPages}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
        )}
      </>
        ) : (
          /* Billing Analytics Tab View */
          <div className="space-y-gutter animate-in fade-in duration-200 text-left">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-md">
              <div className="bg-surface border border-outline-variant p-md rounded-xl shadow-sm">
                <p className="font-label-md text-on-surface-variant font-bold mb-xs">Dynamic Unbilled Capital</p>
                <h3 className="font-headline-xl text-headline-xl text-primary font-bold">
                  ${totalUnbilled.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </h3>
                <p className="text-xs text-on-surface-variant mt-xs">Derived from {timeLogData.length} active time log entries</p>
              </div>
              <div className="bg-surface border border-outline-variant p-md rounded-xl shadow-sm">
                <p className="font-label-md text-on-surface-variant font-bold mb-xs">Average Billable Rate</p>
                <h3 className="font-headline-xl text-headline-xl text-primary font-bold">$450.00/hr</h3>
                <p className="text-xs text-on-surface-variant mt-xs">Standardized across all associates</p>
              </div>
              <div className="bg-surface border border-outline-variant p-md rounded-xl shadow-sm">
                <p className="font-label-md text-on-surface-variant font-bold mb-xs">Active Billing Matters</p>
                <h3 className="font-headline-xl text-headline-xl text-primary font-bold">{cases.length}</h3>
                <p className="text-xs text-on-surface-variant mt-xs">Linked client accounts in DB</p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter">
              {/* Task Code Allocation */}
              <div className="bg-surface border border-outline-variant p-md rounded-xl shadow-sm">
                <h4 className="font-headline-md text-headline-md text-primary font-bold mb-md">Billing Codes Breakdown</h4>
                <div className="space-y-md">
                  {(() => {
                    const codes = ["L110", "L120", "L190", "L240", "L310", "L410"];
                    const codeLabels: Record<string, string> = {
                      L110: "Strategic Consultation",
                      L120: "Teleconference",
                      L190: "Coordination Meeting",
                      L240: "Motion Drafting",
                      L310: "Deposition Prep",
                      L410: "Trial Representation",
                    };
                    const totalHours = timeLogData.reduce((sum, entry) => sum + (parseFloat(entry.hours) || 0), 0);
                    return codes.map((code) => {
                      const hours = timeLogData
                        .filter((entry) => entry.code === code)
                        .reduce((sum, entry) => sum + (parseFloat(entry.hours) || 0), 0);
                      const percentage = totalHours > 0 ? Math.round((hours / totalHours) * 100) : 0;
                      return (
                        <div key={code} className="space-y-xs">
                          <div className="flex justify-between text-xs font-semibold">
                            <span>{code} - {codeLabels[code]}</span>
                            <span>{hours.toFixed(2)} hrs ({percentage}%)</span>
                          </div>
                          <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden">
                            <div className="bg-primary h-full" style={{ width: `${percentage}%` }}></div>
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>

              {/* Revenue share by Matter */}
              <div className="bg-surface border border-outline-variant p-md rounded-xl shadow-sm">
                <h4 className="font-headline-md text-headline-md text-primary font-bold mb-md">Unbilled Balance by Matter</h4>
                <div className="space-y-sm">
                  {cases.map((c) => {
                    const caseLogs = timeLogData.filter(
                      (log) => log.caseId === c.id || log.description.toLowerCase().includes(c.name.toLowerCase())
                    );
                    const amount = caseLogs.reduce((sum, log) => sum + (parseFloat(log.hours) || 0) * log.rate, 0);
                    const percentage = totalUnbilled > 0 ? Math.round((amount / totalUnbilled) * 100) : 0;
                    return (
                      <div key={c.id} className="flex justify-between items-center p-sm rounded border border-outline-variant bg-surface-container-low/30">
                        <div>
                          <p className="text-xs font-bold text-primary">{c.name}</p>
                          <p className="text-[10px] text-on-surface-variant">{c.caseNumber} &bull; {c.client.name}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs font-mono font-bold text-primary">${amount.toLocaleString()}</p>
                          <p className="text-[9px] text-on-surface-variant">{percentage}% of pool</p>
                        </div>
                      </div>
                    );
                  })}
                  {cases.length === 0 && (
                    <p className="text-xs text-on-surface-variant italic text-center py-md">No billing matters configured.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Success Modal Overlay */}
      {showSuccess && (
        <div className="fixed inset-0 bg-primary/40 backdrop-blur-sm z-[100] flex items-center justify-center">
          <div className="bg-surface p-xl rounded-xl shadow-2xl max-w-[28rem] w-full text-center border border-outline-variant">
            <div className="w-16 h-16 bg-on-tertiary-container rounded-full flex items-center justify-center mx-auto mb-md">
              <span className="material-symbols-outlined text-white text-[32px]">check_circle</span>
            </div>
            <h2 className="font-headline-lg text-headline-lg text-primary mb-sm">Invoice Approved &amp; Dispatched</h2>
            <p className="text-body-md text-on-surface-variant mb-lg">Invoice #{invoiceNumber} has been securely emailed to {clientName} and archived in the case records.</p>
            <div className="flex flex-col gap-xs">
              <button 
                className="bg-primary text-on-primary py-xs px-md rounded font-label-md text-label-md hover:opacity-90 transition-all"
                onClick={() => { setShowSuccess(false); router.push("/dashboard"); }}
              >
                Back to Dashboard
              </button>
              <button
                className="text-on-surface-variant font-label-md text-label-md hover:underline"
                onClick={() => { setShowSuccess(false); showToast(`Sent log: ${invoiceNumber} dispatched to client`, "history", "info"); }}
              >
                View Sent Log
              </button>
            </div>
          </div>
        </div>
      )}


      {/* Add Line Item Modal */}
      <Modal isOpen={showAddItem} onClose={() => setShowAddItem(false)} title="Add Line Item" icon="add_circle">
        <form onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          const hours = parseFloat(formData.get("hours") as string) || 0;
          const rate = parseFloat(formData.get("rate") as string) || 0;
          const newItem: LineItem = {
            id: Date.now().toString(),
            code: formData.get("code") as string || "MISC",
            description: formData.get("description") as string || "New Item",
            hours: hours.toFixed(2),
            rate,
            amount: hours * rate,
          };
          setLineItems((prev) => [...prev, newItem]);
          setShowAddItem(false);
          showToast("Line item added to invoice", "add_circle", "success");
        }}>
          <div className="space-y-md">
            <div className="grid grid-cols-2 gap-md">
              <div>
                <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Code</label>
                <input name="code" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface" placeholder="e.g., L110" required />
              </div>
              <div>
                <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Description</label>
                <input name="description" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface" placeholder="Service description" required />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-md">
              <div>
                <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Hours</label>
                <input name="hours" type="number" step="0.25" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface" placeholder="0.00" required />
              </div>
              <div>
                <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Rate ($/hr)</label>
                <input name="rate" type="number" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface" placeholder="450" defaultValue="450" required />
              </div>
            </div>
            <div className="flex justify-end gap-sm pt-sm">
              <button type="button" className="text-secondary font-label-md hover:underline px-md py-xs" onClick={() => setShowAddItem(false)}>Cancel</button>
              <button type="submit" className="bg-primary text-on-primary px-lg py-xs rounded-lg font-label-md hover:opacity-90">Add Item</button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Client Email Outbox Modal */}
      {showEmailLogs && (
        <Modal isOpen={showEmailLogs} onClose={() => setShowEmailLogs(false)} title="Client Email Outbox" icon="mail" size="lg">
          <div className="space-y-md text-left">
            <p className="text-xs text-on-surface-variant">Here is a log of all system emails dispatched to clients (and recorded in SQLite).</p>
            <div className="space-y-sm max-h-96 overflow-y-auto custom-scrollbar">
              {emailLogs.length > 0 ? (
                emailLogs.map((log) => {
                  const isFailed = log.status === "Failed";
                  const isPending = log.status === "Pending";
                  const isGmailAuthError = isFailed && (
                    log.errorMessage?.includes("535") ||
                    log.errorMessage?.toLowerCase().includes("credentials") ||
                    log.errorMessage?.toLowerCase().includes("username and password not accepted")
                  );

                  return (
                    <div key={log.id} className="p-md bg-surface-container-low border border-outline-variant rounded-xl space-y-md animate-in fade-in">
                      <div className="flex justify-between items-start flex-wrap gap-xs">
                        <div>
                          <div className="flex items-center gap-sm">
                            <span className="font-bold text-primary text-xs">TO: {log.to}</span>
                            {isFailed ? (
                              <span className="px-xs py-[2px] bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/60 rounded text-[9px] font-bold uppercase flex items-center gap-xs">
                                <span className="w-1.5 h-1.5 rounded-full bg-red-500"></span>
                                Failed
                              </span>
                            ) : isPending ? (
                              <span className="px-xs py-[2px] bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900/60 rounded text-[9px] font-bold uppercase flex items-center gap-xs">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                                Pending
                              </span>
                            ) : (
                              <span className="px-xs py-[2px] bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-300 border border-green-200 dark:border-green-900/60 rounded text-[9px] font-bold uppercase flex items-center gap-xs">
                                <span className="w-1.5 h-1.5 rounded-full bg-green-500"></span>
                                Delivered
                              </span>
                            )}
                          </div>
                          <h5 className="font-title-md text-body-sm font-bold text-on-surface mt-xs">{log.subject}</h5>
                        </div>
                        <span className="text-[10px] text-on-surface-variant font-mono">
                          {new Date(log.sentAt).toLocaleString()}
                        </span>
                      </div>

                      {/* Display error message if failed */}
                      {isFailed && log.errorMessage && (
                        <div className="p-sm bg-red-50/50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/30 rounded-lg text-xs text-red-600 dark:text-red-400 space-y-1">
                          <div className="font-bold flex items-center gap-xs">
                            <span className="material-symbols-outlined text-[16px]">error</span>
                            SMTP Error Details
                          </div>
                          <p className="font-mono text-[11px] leading-relaxed break-all bg-white dark:bg-black/20 p-xs rounded border border-red-100 dark:border-red-950/50 text-red-800 dark:text-red-300">
                            {log.errorMessage}
                          </p>
                        </div>
                      )}

                      {/* Display Gmail App Password Hint if applicable */}
                      {isGmailAuthError && (
                        <div className="p-md bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 rounded-lg text-xs text-amber-800 dark:text-amber-200 space-y-2">
                          <div className="font-bold flex items-center gap-xs text-amber-700 dark:text-amber-400">
                            <span className="material-symbols-outlined text-[18px]">lightbulb</span>
                            Gmail SMTP Configuration Troubleshooting Hint
                          </div>
                          <p className="leading-relaxed">
                            Gmail requires you to use an <strong>App Password</strong> rather than your standard account password when authenticating via third-party SMTP clients.
                          </p>
                          <div className="pl-sm border-l-2 border-amber-300 dark:border-amber-700 space-y-1 text-[11px] text-on-surface-variant">
                            <div>1. Navigate to your <a href="https://myaccount.google.com/" target="_blank" rel="noopener noreferrer" className="underline font-bold hover:text-amber-600">Google Account Settings</a>.</div>
                            <div>2. Search for <strong>App Passwords</strong> in the top search bar (Note: This requires 2-Step Verification to be enabled on your account).</div>
                            <div>3. Generate a new password under the name <strong>LexDocx</strong>.</div>
                            <div>4. Copy the generated <strong>16-character password</strong> (e.g. <code>abcd efgh ijkl mnop</code>).</div>
                            <div>5. Open the <code>.env</code> file in your project root and update: <code>SMTP_PASS=your16charpassword</code> (remove spaces).</div>
                            <div>6. Try sending the email again. The configuration will load dynamically!</div>
                          </div>
                        </div>
                      )}

                      <div className="p-xs bg-surface border border-outline-variant/50 rounded text-[11px] whitespace-pre-wrap font-mono max-h-36 overflow-y-auto text-on-surface-variant">
                        {log.body}
                      </div>

                      {log.attachmentPath && (
                        <div className="flex items-center gap-xs pt-xs">
                          <span className="material-symbols-outlined text-[16px] text-primary">picture_as_pdf</span>
                          <span className="text-[10px] font-bold text-primary">Attachment:</span>
                          <a href={log.attachmentPath} download className="text-[10px] text-primary hover:underline font-mono">
                            {log.attachmentPath.split("/").pop()}
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <p className="text-xs text-on-surface-variant italic text-center py-lg">No dispatched emails recorded yet.</p>
              )}
            </div>
          </div>
        </Modal>
      )}
      <SearchOverlay isOpen={showSearch} onClose={() => setShowSearch(false)} />
    </>
  );
}
