import React, { useState, useRef, useEffect } from 'react';
import {
  Calendar,
  ChevronDown,
  Download,
  RotateCcw,
  Check,
  Upload,
  BookmarkPlus,
  Plus,
  History,
  Cloud,
  CloudUpload,
  LogIn,
  LogOut,
  HardDrive,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  PRESET_PERIODS,
  SavedWeekSnapshot,
  computeMetrics,
  formatSignedCurrency,
  normalizePeriodKey,
  sortWeeksChronologically,
} from '../types/operations';

interface TopHeaderProps {
  period: string;
  savedWeeks: SavedWeekSnapshot[];
  activeWeekId: string | null;
  user: User | null;
  authReady: boolean;
  isFirebaseConfigured: boolean;
  isCloudSyncing: boolean;
  hasZeroCloudWeeks: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onImportSampleWeeksToCloud: () => void;
  onPeriodChange: (period: string) => void;
  onSelectSavedWeek: (weekId: string) => void;
  onSaveCurrentWeek: () => void;
  onCreateNewWeek: () => void;
  onResetSampleData: () => void;
  onExportMarkdown: () => void;
  onUploadCsvFile: (file: File) => void;
  onDownloadSampleCsv: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  period,
  savedWeeks,
  activeWeekId,
  user,
  authReady,
  isFirebaseConfigured,
  isCloudSyncing,
  hasZeroCloudWeeks,
  onSignIn,
  onSignOut,
  onImportSampleWeeksToCloud,
  onPeriodChange,
  onSelectSavedWeek,
  onSaveCurrentWeek,
  onCreateNewWeek,
  onResetSampleData,
  onExportMarkdown,
  onUploadCsvFile,
  onDownloadSampleCsv,
}) => {
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false);
  const [savedMenuOpen, setSavedMenuOpen] = useState(false);
  const [customPeriod, setCustomPeriod] = useState(period);
  const [justReset, setJustReset] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const periodDropdownRef = useRef<HTMLDivElement>(null);
  const savedDropdownRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCustomPeriod(period);
  }, [period]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        periodDropdownRef.current &&
        !periodDropdownRef.current.contains(event.target as Node)
      ) {
        setPeriodMenuOpen(false);
      }
      if (
        savedDropdownRef.current &&
        !savedDropdownRef.current.contains(event.target as Node)
      ) {
        setSavedMenuOpen(false);
      }
    }
    if (periodMenuOpen || savedMenuOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [periodMenuOpen, savedMenuOpen]);

  const handleResetClick = () => {
    onResetSampleData();
    setJustReset(true);
    window.setTimeout(() => setJustReset(false), 1800);
  };

  const handleSaveClick = () => {
    onSaveCurrentWeek();
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1800);
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customPeriod.trim();
    if (trimmed) {
      onPeriodChange(trimmed);
    }
    setPeriodMenuOpen(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadCsvFile(file);
    }
    e.target.value = '';
  };

  const orderedWeeks = sortWeeksChronologically(savedWeeks);
  const activeSavedWeek =
    orderedWeeks.find((w) => w.id === activeWeekId) ??
    orderedWeeks.find((w) => normalizePeriodKey(w.period) === normalizePeriodKey(period)) ??
    null;

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
      {/* Row 1: App Title, Active Reporting Period, Actions & Google Account */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-w-0">
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 whitespace-nowrap">
            Weekly Operations &amp; Expense Dashboard
          </h1>
          <span className="hidden sm:inline text-slate-300 select-none" aria-hidden="true">
            /
          </span>
          <div className="relative" ref={periodDropdownRef}>
            <button
              type="button"
              onClick={() => setPeriodMenuOpen((prev) => !prev)}
              aria-expanded={periodMenuOpen}
              aria-haspopup="true"
              className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
            >
              <Calendar className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">{period}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                  periodMenuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {periodMenuOpen && (
              <div className="absolute left-0 mt-2 w-72 bg-white border border-slate-200 rounded-xl shadow-lg p-2 z-40">
                <div className="px-2.5 py-1.5 text-xs font-medium text-slate-500">
                  Reporting Period Label
                </div>
                <div className="space-y-0.5 mb-2">
                  {PRESET_PERIODS.map((preset) => {
                    const active = preset === period;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          onPeriodChange(preset);
                          setPeriodMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-2 text-sm rounded-lg text-left transition-colors ${
                          active
                            ? 'bg-emerald-50 text-emerald-800 font-medium'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="tabular-nums">{preset}</span>
                        {active && <Check className="w-4 h-4 text-emerald-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                <form
                  onSubmit={handleCustomSubmit}
                  className="pt-2 border-t border-slate-100 px-1 pb-1"
                >
                  <label
                    htmlFor="custom-period-input"
                    className="block text-xs font-medium text-slate-500 mb-1.5 px-1"
                  >
                    Custom date range
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="custom-period-input"
                      type="text"
                      value={customPeriod}
                      onChange={(e) => setCustomPeriod(e.target.value)}
                      placeholder="e.g. Dec 15 – Dec 21, 2026"
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
                    />
                    <button
                      type="submit"
                      className="px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      Apply
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Upload CSV file"
          />

          <button
            type="button"
            onClick={onDownloadSampleCsv}
            className="px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4 decoration-slate-300 hover:decoration-slate-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 rounded"
          >
            Download Sample CSV
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            <Upload className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
            <span>Upload CSV</span>
          </button>

          <button
            type="button"
            onClick={handleResetClick}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            {justReset ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
            )}
            <span>{justReset ? 'Restored' : 'Reset to Sample Data'}</span>
          </button>

          <button
            type="button"
            onClick={onExportMarkdown}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs sm:text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Export Briefing (.md)</span>
          </button>

          {/* Firebase Auth Control */}
          {!isFirebaseConfigured ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg whitespace-nowrap shrink-0">
              <HardDrive className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
              <span>Demo / Local Mode — Configure Firebase to Sync</span>
            </span>
          ) : !authReady ? (
            <span className="px-3 py-1.5 text-xs text-slate-400 whitespace-nowrap shrink-0">
              Checking session...
            </span>
          ) : user ? (
            <div className="flex items-center gap-2.5 pl-2 border-l border-slate-200 shrink-0">
              <div className="flex items-center gap-2">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Account avatar'}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full border border-slate-200 object-cover shrink-0"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold flex items-center justify-center shrink-0">
                    {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="hidden md:block leading-tight">
                  <div className="text-xs font-semibold text-slate-900 max-w-[140px] truncate">
                    {user.displayName || user.email}
                  </div>
                  <div className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                    <Cloud className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>{isCloudSyncing ? 'Syncing...' : 'Cloud Synced'}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Sign in with Google</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Saved Weeks History Bar */}
      <div className="border-t border-slate-100 bg-slate-50/70">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative" ref={savedDropdownRef}>
              <button
                type="button"
                onClick={() => setSavedMenuOpen((prev) => !prev)}
                aria-expanded={savedMenuOpen}
                aria-haspopup="true"
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
              >
                <History className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                <span>Saved Weeks:</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {activeSavedWeek ? activeSavedWeek.period : period}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                    savedMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {savedMenuOpen && (
                <div className="absolute left-0 mt-1.5 w-80 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 z-40">
                  <div className="px-2.5 py-1.5 text-xs font-medium text-slate-500 flex items-center justify-between">
                    <span>{user ? 'Cloud Saved Reports' : 'Saved Weekly Snapshots'}</span>
                    <span className="font-mono tabular-nums">{orderedWeeks.length}</span>
                  </div>
                  {orderedWeeks.length === 0 ? (
                    <div className="px-3 py-4 text-xs text-slate-500 text-center">
                      No saved weeks in cloud yet. Click &ldquo;Import Sample Weeks to Cloud&rdquo; or &ldquo;Save Current Week&rdquo;.
                    </div>
                  ) : (
                    <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                      {orderedWeeks.map((week) => {
                        const m = computeMetrics(week);
                        const isSelected = week.id === activeSavedWeek?.id;
                        return (
                          <button
                            key={week.id}
                            type="button"
                            onClick={() => {
                              onSelectSavedWeek(week.id);
                              setSavedMenuOpen(false);
                            }}
                            className={`w-full px-2.5 py-2 text-left rounded-lg transition-colors flex items-center justify-between gap-2 ${
                              isSelected ? 'bg-emerald-50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="min-w-0">
                              <div
                                className={`text-xs sm:text-sm truncate tabular-nums ${
                                  isSelected
                                    ? 'font-semibold text-emerald-900'
                                    : 'font-medium text-slate-800'
                                }`}
                              >
                                {week.period}
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                                Net: {formatSignedCurrency(m.netProfit)}
                                {week.aiBriefing ? ' · AI Briefing saved' : ''}
                              </div>
                            </div>
                            {isSelected && (
                              <Check
                                className="w-4 h-4 text-emerald-600 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleSaveClick}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
            >
              {justSaved ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
              ) : (
                <BookmarkPlus className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              )}
              <span>{justSaved ? 'Week Saved' : 'Save Current Week'}</span>
            </button>

            <button
              type="button"
              onClick={onCreateNewWeek}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>+ New Week</span>
            </button>

            {user && hasZeroCloudWeeks && (
              <button
                type="button"
                onClick={onImportSampleWeeksToCloud}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <CloudUpload className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                <span>Import Sample Weeks to Cloud</span>
              </button>
            )}
          </div>

          <div className="text-xs text-slate-500 flex items-center gap-2 whitespace-nowrap">
            <span className="font-mono tabular-nums font-medium text-slate-700">
              {orderedWeeks.length} {orderedWeeks.length === 1 ? 'week' : 'weeks'} tracked
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {user
                ? 'Synced to Cloud Firestore'
                : isFirebaseConfigured
                  ? 'Local mode (sign in optional for cloud sync)'
                  : 'Local mode'}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
};
