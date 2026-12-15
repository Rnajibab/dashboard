import React, { useState } from 'react';
import { Sparkles, Copy, Check, AlertCircle, RefreshCw, LogIn } from 'lucide-react';
import { MarkdownView } from './MarkdownView';

interface AiAnalystPanelProps {
  briefing: string | null;
  isLoading: boolean;
  error: string | null;
  isStale: boolean;
  requiresSignIn: boolean;
  onSignIn: () => void;
  onGenerate: () => void;
}

export const AiAnalystPanel: React.FC<AiAnalystPanelProps> = ({
  briefing,
  isLoading,
  error,
  isStale,
  requiresSignIn,
  onSignIn,
  onGenerate,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!briefing) return;
    try {
      await navigator.clipboard.writeText(briefing);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = briefing;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <section
      aria-label="AI Operations Analyst Panel"
      className="bg-white border border-slate-200 rounded-xl flex flex-col justify-between h-full"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">AI Operations Analyst</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Executive profit review, spike diagnostics &amp; next-week actions
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {briefing && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  <span className="text-emerald-700">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                  <span>Copy Briefing</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={requiresSignIn ? onSignIn : onGenerate}
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            {isLoading ? (
              <RefreshCw className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
            ) : requiresSignIn ? (
              <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {isLoading
                ? 'Analyzing Weekly Data...'
                : requiresSignIn
                  ? 'Sign in to Generate'
                  : briefing
                    ? 'Regenerate AI Briefing'
                    : 'Generate AI Briefing'}
            </span>
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-5 flex-1 flex flex-col">
        {error && (
          <div
            role="alert"
            className="mb-4 p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-800"
          >
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="font-medium">Unable to generate briefing</div>
              <p className="text-xs text-red-700 mt-0.5">{error}</p>
            </div>
          </div>
        )}

        {isStale && briefing && !isLoading && (
          <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <span>Figures or notes changed since this briefing was generated.</span>
            <button
              type="button"
              onClick={requiresSignIn ? onSignIn : onGenerate}
              className="font-semibold text-amber-800 hover:text-amber-950 underline underline-offset-2"
            >
              {requiresSignIn ? 'Sign in to refresh' : 'Refresh analysis'}
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="space-y-4 py-2" aria-live="polite" aria-busy="true">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600" aria-hidden="true" />
              <span>Reviewing revenue mix, expense spikes, and operational notes...</span>
            </div>
            <div className="space-y-2.5 animate-pulse">
              <div className="h-4 bg-slate-100 rounded w-1/3" />
              <div className="h-3 bg-slate-100 rounded w-full" />
              <div className="h-3 bg-slate-100 rounded w-11/12" />
              <div className="h-4 bg-slate-100 rounded w-2/5 mt-4" />
              <div className="h-3 bg-slate-100 rounded w-full" />
              <div className="h-3 bg-slate-100 rounded w-5/6" />
              <div className="h-3 bg-slate-100 rounded w-4/5" />
            </div>
          </div>
        ) : briefing ? (
          <div className="flex-1">
            <MarkdownView content={briefing} />
          </div>
        ) : requiresSignIn ? (
          <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center text-center px-6 py-10 border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
            <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center mb-3 text-slate-700">
              <LogIn className="w-5 h-5" aria-hidden="true" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">
              Sign in with Google to generate AI briefings
            </h3>
            <p className="text-xs text-slate-500 max-w-sm mt-1.5 leading-relaxed">
              Sign in with Google to generate AI briefings and sync your reports to the cloud.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign in with Google</span>
            </button>
          </div>
        ) : (
          <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center text-center px-6 py-10 border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
            <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center mb-3 text-slate-700">
              <Sparkles className="w-5 h-5" aria-hidden="true" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">
              Ready to audit this week&apos;s operations
            </h3>
            <p className="text-xs text-slate-500 max-w-sm mt-1.5 leading-relaxed">
              Click <strong className="font-medium text-slate-700">Generate AI Briefing</strong> to
              evaluate net margin, pinpoint the top cost driver, explain flagged expense spikes,
              and get three practical actions for next week.
            </p>
            <button
              type="button"
              onClick={onGenerate}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Generate AI Briefing</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
