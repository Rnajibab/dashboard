import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Upload,
  Camera,
  Sparkles,
  RefreshCw,
  AlertCircle,
  Plus,
  Layers,
  LogIn,
} from 'lucide-react';
import { ExpenseItem, formatNumber } from '../types/operations';
import { getAuthBearerHeader } from '../lib/firebase';

export interface ScannedReceiptResult {
  category: string;
  amount: number;
  date: string | null;
  merchantOrNote: string;
  confidence: 'High' | 'Medium' | 'Low';
}

interface ReceiptScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingExpenses: ExpenseItem[];
  requiresSignIn: boolean;
  onSignIn: () => void;
  onAddToExistingCategory: (targetId: string, amountToAdd: number, noteToAppend: string) => void;
  onAddAsNewLineItem: (categoryName: string, amount: number, noteToAppend: string) => void;
}

const MAX_FILE_BYTES = 6 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read receipt image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read receipt image file.'));
    reader.readAsDataURL(file);
  });
}

export const ReceiptScannerModal: React.FC<ReceiptScannerModalProps> = ({
  isOpen,
  onClose,
  existingExpenses,
  requiresSignIn,
  onSignIn,
  onAddToExistingCategory,
  onAddAsNewLineItem,
}) => {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);

  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  // Editable extracted fields
  const [extracted, setExtracted] = useState<ScannedReceiptResult | null>(null);
  const [categoryInput, setCategoryInput] = useState('');
  const [amountInput, setAmountInput] = useState('0');
  const [dateInput, setDateInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [selectedExistingId, setSelectedExistingId] = useState<string>('');

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const resetModalState = () => {
    setPreviewUrl(null);
    setImageBase64(null);
    setMimeType(null);
    setFileName('');
    setIsScanning(false);
    setScanError(null);
    setExtracted(null);
    setCategoryInput('');
    setAmountInput('0');
    setDateInput('');
    setNoteInput('');
    setSelectedExistingId('');
  };

  const handleClose = () => {
    resetModalState();
    onClose();
  };

  const handleFileSelected = async (file: File) => {
    setScanError(null);
    setExtracted(null);

    if (!ALLOWED_TYPES.includes(file.type)) {
      setScanError('Unsupported file format. Please upload a JPEG, PNG, or WebP receipt image.');
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setScanError('Image exceeds the 6 MB limit. Please upload a smaller or compressed photo.');
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      const base64Part = dataUrl.split(',')[1] ?? '';
      setPreviewUrl(dataUrl);
      setImageBase64(base64Part);
      setMimeType(file.type);
      setFileName(file.name);
    } catch (err: unknown) {
      setScanError(err instanceof Error ? err.message : 'Unable to load image preview.');
    }
  };

  const handleScanReceipt = async () => {
    if (!imageBase64 || !mimeType) return;

    if (requiresSignIn) {
      setScanError('Please sign in with Google first to use AI receipt scanning.');
      return;
    }

    setIsScanning(true);
    setScanError(null);

    try {
      const authHeaders = await getAuthBearerHeader();
      const response = await fetch('/api/scan-receipt', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          imageBase64,
          mimeType,
          existingCategories: existingExpenses.map((e) => e.name).filter(Boolean),
        }),
      });

      const payload = (await response.json()) as {
        extraction?: ScannedReceiptResult;
        error?: string;
      };

      if (!response.ok || !payload.extraction) {
        throw new Error(payload.error || `Receipt scan failed (${response.status}).`);
      }

      const ext = payload.extraction;
      setExtracted(ext);
      setCategoryInput(ext.category);
      setAmountInput(String(ext.amount));
      setDateInput(ext.date ?? '');
      setNoteInput(ext.merchantOrNote);

      const exactMatch = existingExpenses.find(
        (e) => e.name.trim().toLowerCase() === ext.category.trim().toLowerCase(),
      );
      setSelectedExistingId(exactMatch?.id ?? existingExpenses[0]?.id ?? '');
    } catch (err: unknown) {
      setScanError(
        err instanceof Error ? err.message : 'Failed to extract receipt details.',
      );
    } finally {
      setIsScanning(false);
    }
  };

  if (!isOpen) return null;

  const parsedAmount = Math.max(
    0,
    Math.round(Number(amountInput.replace(/,/g, '').trim()) || 0),
  );

  const buildNoteSummary = () => {
    const cleanNote = noteInput.trim();
    const cleanDate = dateInput.trim();
    if (!cleanNote && !cleanDate) return '';
    if (cleanDate && cleanNote) return `[${cleanDate}] ${cleanNote}`;
    return cleanNote || `[${cleanDate}] Scanned receipt`;
  };

  const matchedExistingExpense = existingExpenses.find((e) => e.id === selectedExistingId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-scanner-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 id="receipt-scanner-title" className="text-base font-semibold text-slate-900">
              AI Receipt &amp; Invoice Scanner
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload or photograph a receipt to extract Naira totals and review before saving
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close receipt scanner"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {requiresSignIn && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs sm:text-sm text-amber-900">
                <p className="font-semibold">Google Sign-In required</p>
                <p className="text-amber-800 mt-0.5">
                  Sign in with Google to scan receipts with Gemini AI and sync reports to the cloud.
                </p>
              </div>
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign in with Google</span>
              </button>
            </div>
          )}

          {/* Hidden file inputs */}
          <input
            ref={uploadInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFileSelected(file);
              e.target.value = '';
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFileSelected(file);
              e.target.value = '';
            }}
          />

          {/* Dropzone / Preview */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void handleFileSelected(file);
            }}
            className={`border-2 border-dashed rounded-xl p-4 transition-colors ${
              isDragging
                ? 'border-emerald-500 bg-emerald-50/40'
                : 'border-slate-200 bg-slate-50/60'
            }`}
          >
            {previewUrl ? (
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div className="w-32 h-32 rounded-lg border border-slate-200 bg-white overflow-hidden shrink-0 flex items-center justify-center">
                  <img
                    src={previewUrl}
                    alt="Uploaded receipt preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
                  <div className="text-sm font-medium text-slate-900 truncate">{fileName}</div>
                  <div className="text-xs text-slate-500">
                    Ready for Gemini multimodal extraction ({mimeType})
                  </div>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => uploadInputRef.current?.click()}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
                    >
                      Change Image
                    </button>
                    <button
                      type="button"
                      onClick={handleScanReceipt}
                      disabled={isScanning || requiresSignIn}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 disabled:cursor-not-allowed rounded-lg transition-colors"
                    >
                      {isScanning ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{isScanning ? 'Extracting Receipt...' : 'Extract Details'}</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-5 text-center space-y-3">
                <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 mx-auto flex items-center justify-center text-slate-600">
                  <Upload className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-medium text-slate-800">
                    Drop a receipt photo here, or choose an upload option
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Supports JPEG, PNG, or WebP up to 6 MB
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => uploadInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span>Choose Receipt File</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Take Photo</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {scanError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-800"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{scanError}</span>
            </div>
          )}

          {/* Review & Edit Extracted Fields */}
          {extracted && (
            <div className="border border-slate-200 rounded-xl p-4 space-y-4 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Review Extracted Receipt Data
                  </h3>
                  <p className="text-xs text-slate-500">
                    Verify or adjust any field before adding to this week&apos;s expenses
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md border ${
                    extracted.confidence === 'High'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : extracted.confidence === 'Medium'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-red-50 text-red-800 border-red-200'
                  }`}
                >
                  {extracted.confidence} Confidence
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="scan-category"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Proposed Category
                  </label>
                  <input
                    id="scan-category"
                    type="text"
                    value={categoryInput}
                    onChange={(e) => setCategoryInput(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 focus:bg-white border border-slate-200 focus:border-emerald-600 rounded-lg focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="scan-amount"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Amount (₦)
                  </label>
                  <div className="flex items-center bg-slate-50 focus-within:bg-white border border-slate-200 focus-within:border-emerald-600 rounded-lg">
                    <span className="pl-3 pr-1 text-xs font-mono text-slate-400">₦</span>
                    <input
                      id="scan-amount"
                      type="text"
                      inputMode="numeric"
                      value={amountInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (/^[0-9,]*$/.test(raw)) setAmountInput(raw);
                      }}
                      className="w-full pr-3 py-2 text-right text-sm font-mono tabular-nums text-slate-900 bg-transparent focus:outline-none"
                    />
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1 text-right">
                    Formatted: ₦{formatNumber(parsedAmount)}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="scan-date"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Receipt Date (optional)
                  </label>
                  <input
                    id="scan-date"
                    type="text"
                    value={dateInput}
                    onChange={(e) => setDateInput(e.target.value)}
                    placeholder="YYYY-MM-DD"
                    className="w-full px-3 py-2 text-sm font-mono text-slate-900 bg-slate-50 focus:bg-white border border-slate-200 focus:border-emerald-600 rounded-lg focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="scan-existing-select"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Target Existing Category
                  </label>
                  <select
                    id="scan-existing-select"
                    value={selectedExistingId}
                    onChange={(e) => setSelectedExistingId(e.target.value)}
                    disabled={existingExpenses.length === 0}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 focus:bg-white border border-slate-200 focus:border-emerald-600 rounded-lg focus:outline-none disabled:opacity-50"
                  >
                    {existingExpenses.length === 0 ? (
                      <option value="">No existing categories</option>
                    ) : (
                      existingExpenses.map((exp) => (
                        <option key={exp.id} value={exp.id}>
                          {exp.name || 'Unnamed'} (Current: ₦{formatNumber(exp.current)})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="scan-note"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Vendor / Item Summary (appends to Operational Notes)
                  </label>
                  <input
                    id="scan-note"
                    type="text"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 focus:bg-white border border-slate-200 focus:border-emerald-600 rounded-lg focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={!matchedExistingExpense || parsedAmount <= 0}
                  onClick={() => {
                    if (!matchedExistingExpense) return;
                    onAddToExistingCategory(
                      matchedExistingExpense.id,
                      parsedAmount,
                      buildNoteSummary(),
                    );
                    handleClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 disabled:cursor-not-allowed border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Layers className="w-4 h-4 text-slate-600 shrink-0" aria-hidden="true" />
                  <span>
                    Add to Existing Category
                    {matchedExistingExpense ? ` (${matchedExistingExpense.name})` : ''}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!categoryInput.trim() || parsedAmount <= 0}
                  onClick={() => {
                    onAddAsNewLineItem(
                      categoryInput.trim(),
                      parsedAmount,
                      buildNoteSummary(),
                    );
                    handleClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Add as New Line Item</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
