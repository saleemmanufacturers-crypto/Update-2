import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Plus,
  RefreshCw,
  Search,
  Unlink,
  UploadCloud
} from 'lucide-react';
import type { ERPState, ToastType } from '../types';
import { matchesSearch } from '../utils';
import {
  createERPBackupSpreadsheet,
  extractSpreadsheetId,
  fetchSheetValues,
  fetchSpreadsheetMeta,
  safeSpreadsheetUrl,
  SheetsAuthError,
  type SpreadsheetMeta,
  updateERPBackupSpreadsheet
} from '../../lib/googleSheets';

export interface SheetsMetaState {
  spreadsheetId: string | null;
  lastBackupAt: string | null;
}

interface GoogleSheetsBackupViewProps {
  state: ERPState;
  userEmail: string;
  googleAccessToken: string | null;
  sheetsMeta: SheetsMetaState;
  onConnectGoogleSheets: () => Promise<string | null>;
  onClearGoogleToken: () => void;
  onSaveSheetsMeta: (nextMeta: SheetsMetaState) => Promise<void>;
  onNotify: (msg: string, type?: ToastType) => void;
  onConfirmAction: (opts: { title: string; message: string; okLabel?: string; onConfirm: () => void }) => void;
}

export const GoogleSignInButton: React.FC<{
  label?: string;
  onClick: () => void;
  disabled?: boolean;
}> = ({ label = 'Sign in with Google', onClick, disabled }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="inline-flex items-center justify-center gap-3 px-4 py-2.5 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg text-sm font-medium shadow-xs transition disabled:opacity-60"
  >
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
    <span>{label}</span>
  </button>
);

export const GoogleSheetsBackupView: React.FC<GoogleSheetsBackupViewProps> = ({
  state,
  userEmail,
  googleAccessToken,
  sheetsMeta,
  onConnectGoogleSheets,
  onClearGoogleToken,
  onSaveSheetsMeta,
  onNotify,
  onConfirmAction
}) => {
  const [linkInput, setLinkInput] = useState(sheetsMeta.spreadsheetId || '');
  const [meta, setMeta] = useState<SpreadsheetMeta | null>(null);
  const [selectedTab, setSelectedTab] = useState<string>('');
  const [rows, setRows] = useState<string[][]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [loadingRows, setLoadingRows] = useState(false);
  const [syncingBackup, setSyncingBackup] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [sheetsError, setSheetsError] = useState<string | null>(null);

  useEffect(() => {
    setLinkInput(sheetsMeta.spreadsheetId || '');
  }, [sheetsMeta.spreadsheetId]);

  const loadSpreadsheet = async (token: string, spreadsheetId: string) => {
    setLoadingMeta(true);
    setSheetsError(null);
    try {
      const loadedMeta = await fetchSpreadsheetMeta(token, spreadsheetId);
      setMeta(loadedMeta);
      const firstTab = loadedMeta.sheets[0]?.title || '';
      const nextTab = loadedMeta.sheets.some(s => s.title === selectedTab) ? selectedTab : firstTab;
      setSelectedTab(nextTab);
      if (nextTab) {
        await loadTabRows(token, loadedMeta.spreadsheetId, nextTab);
      } else {
        setRows([]);
      }
      return loadedMeta;
    } catch (err: unknown) {
      if (err instanceof SheetsAuthError) {
        onClearGoogleToken();
      }
      const msg = err instanceof Error ? err.message : 'Unable to read Google Sheet details.';
      setSheetsError(msg);
      return null;
    } finally {
      setLoadingMeta(false);
    }
  };

  const loadTabRows = async (token: string, spreadsheetId: string, tabTitle: string) => {
    if (!tabTitle) {
      setRows([]);
      return;
    }
    setLoadingRows(true);
    setSheetsError(null);
    try {
      const values = await fetchSheetValues(token, spreadsheetId, tabTitle);
      setRows(values);
    } catch (err: unknown) {
      if (err instanceof SheetsAuthError) {
        onClearGoogleToken();
      }
      const msg = err instanceof Error ? err.message : 'Unable to read spreadsheet rows.';
      setSheetsError(msg);
      setRows([]);
    } finally {
      setLoadingRows(false);
    }
  };

  useEffect(() => {
    if (googleAccessToken && sheetsMeta.spreadsheetId) {
      void loadSpreadsheet(googleAccessToken, sheetsMeta.spreadsheetId);
    } else if (!sheetsMeta.spreadsheetId) {
      setMeta(null);
      setSelectedTab('');
      setRows([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleAccessToken, sheetsMeta.spreadsheetId]);

  const handleConnect = async () => {
    setConnecting(true);
    setSheetsError(null);
    try {
      await onConnectGoogleSheets();
      onNotify('Google Sheets connected.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not connect Google Sheets.';
      setSheetsError(msg);
    } finally {
      setConnecting(false);
    }
  };

  const handleLinkSpreadsheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleAccessToken) {
      setSheetsError('Please connect Google Sheets first.');
      return;
    }
    const extracted = extractSpreadsheetId(linkInput);
    if (!extracted) {
      onNotify('Please paste a valid Google Sheets URL or Spreadsheet ID.', 'error');
      return;
    }
    const loaded = await loadSpreadsheet(googleAccessToken, extracted);
    if (loaded) {
      await onSaveSheetsMeta({
        spreadsheetId: loaded.spreadsheetId,
        lastBackupAt: sheetsMeta.lastBackupAt
      });
      onNotify(`Linked Google Sheet "${loaded.title}".`, 'success');
    }
  };

  const executeCreateBackup = async () => {
    if (!googleAccessToken) return;
    setSyncingBackup(true);
    setSheetsError(null);
    try {
      const createdMeta = await createERPBackupSpreadsheet(googleAccessToken, state, userEmail);
      const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
      await onSaveSheetsMeta({
        spreadsheetId: createdMeta.spreadsheetId,
        lastBackupAt: timestamp
      });
      setMeta(createdMeta);
      const firstTab = createdMeta.sheets[0]?.title || '';
      setSelectedTab(firstTab);
      if (firstTab) {
        await loadTabRows(googleAccessToken, createdMeta.spreadsheetId, firstTab);
      }
      onNotify(`Created Google Sheets backup "${createdMeta.title}" with ${createdMeta.sheets.length} tabs.`, 'success');
    } catch (err: unknown) {
      if (err instanceof SheetsAuthError) {
        onClearGoogleToken();
      }
      const msg = err instanceof Error ? err.message : 'Failed to create Google Sheet backup.';
      setSheetsError(msg);
      onNotify(msg, 'error');
    } finally {
      setSyncingBackup(false);
    }
  };

  const executeUpdateBackup = async () => {
    if (!googleAccessToken || !sheetsMeta.spreadsheetId) return;
    setSyncingBackup(true);
    setSheetsError(null);
    try {
      const updatedMeta = await updateERPBackupSpreadsheet(
        googleAccessToken,
        sheetsMeta.spreadsheetId,
        state,
        userEmail
      );
      const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
      await onSaveSheetsMeta({
        spreadsheetId: updatedMeta.spreadsheetId,
        lastBackupAt: timestamp
      });
      setMeta(updatedMeta);
      const tabToRead = updatedMeta.sheets.some(s => s.title === selectedTab)
        ? selectedTab
        : updatedMeta.sheets[0]?.title || '';
      setSelectedTab(tabToRead);
      if (tabToRead) {
        await loadTabRows(googleAccessToken, updatedMeta.spreadsheetId, tabToRead);
      }
      onNotify(`Updated Google Sheet "${updatedMeta.title}" with your latest ERP backup.`, 'success');
    } catch (err: unknown) {
      if (err instanceof SheetsAuthError) {
        onClearGoogleToken();
      }
      const msg = err instanceof Error ? err.message : 'Failed to update Google Sheet backup.';
      setSheetsError(msg);
      onNotify(msg, 'error');
    } finally {
      setSyncingBackup(false);
    }
  };

  const handleRequestCreate = () => {
    if (!googleAccessToken) return;
    onConfirmAction({
      title: 'Create New Google Sheets Backup?',
      message:
        'This will create a new spreadsheet in your Google account containing 19 organized tabs (Summary, Production, Sales, Purchases, Raw Materials, Finished Goods, Expenses, Payroll, Receipts, Payments, Audit Cases, Reconciliations, Customers, Vendors, Accounts, Items, Employees, Assets, and Standards).',
      okLabel: 'Create Backup Sheet',
      onConfirm: () => {
        void executeCreateBackup();
      }
    });
  };

  const handleRequestUpdate = () => {
    if (!googleAccessToken || !sheetsMeta.spreadsheetId) return;
    const sheetTitle = meta?.title || sheetsMeta.spreadsheetId;
    onConfirmAction({
      title: 'Overwrite Google Sheet Backup?',
      message: `This will replace the 19 ERP backup tabs (Summary, Production, Sales, Purchases, Raw Materials, Finished Goods, Expenses, Payroll, Ledgers, and Masters) inside "${sheetTitle}" (${sheetsMeta.spreadsheetId}) with your current data.`,
      okLabel: 'Update Google Sheet',
      onConfirm: () => {
        void executeUpdateBackup();
      }
    });
  };

  const handleRequestUnlink = () => {
    if (!sheetsMeta.spreadsheetId) return;
    const sheetTitle = meta?.title || sheetsMeta.spreadsheetId;
    onConfirmAction({
      title: 'Unlink Google Sheet?',
      message: `Unlink "${sheetTitle}" from FoundryCast ERP? Your spreadsheet in Google Drive will not be deleted.`,
      okLabel: 'Unlink Sheet',
      onConfirm: () => {
        void onSaveSheetsMeta({ spreadsheetId: null, lastBackupAt: null }).then(() => {
          setMeta(null);
          setSelectedTab('');
          setRows([]);
          setLinkInput('');
          onNotify('Google Sheet unlinked.', 'info');
        });
      }
    });
  };

  const headers = rows[0] || [];
  const dataRows = rows.slice(1);
  const filteredRows = useMemo(() => {
    if (!searchQuery.trim()) return dataRows;
    return dataRows.filter(r => matchesSearch(searchQuery, r));
  }, [dataRows, searchQuery]);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Dual Backup: Cloud Workspace + Google Sheets</h2>
              <p className="text-xs text-slate-500">
                Your records save automatically to your account workspace, and you can sync a readable copy to Google Sheets and inspect it below.
              </p>
            </div>
          </div>

          {sheetsMeta.lastBackupAt && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Last Sheet Backup: {sheetsMeta.lastBackupAt}</span>
            </div>
          )}
        </div>

        <div className="p-5 space-y-5">
          {!googleAccessToken ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Connect Google Sheets to Back Up &amp; Read Data</h3>
                <p className="text-xs text-slate-600 mt-1 max-w-2xl">
                  Sign in with your Google account to grant temporary access to create, update, and read your Google Sheets backup spreadsheets directly from this page.
                </p>
                {sheetsMeta.spreadsheetId && (
                  <p className="text-xs text-slate-500 mt-2">
                    Linked Spreadsheet ID: <span className="font-mono text-slate-700">{sheetsMeta.spreadsheetId}</span>
                  </p>
                )}
              </div>
              <div className="shrink-0">
                <GoogleSignInButton
                  label={connecting ? 'Connecting...' : 'Sign in with Google'}
                  onClick={handleConnect}
                  disabled={connecting}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRequestCreate}
                    disabled={syncingBackup || loadingMeta}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 disabled:opacity-50 rounded-lg shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{syncingBackup ? 'Syncing Backup...' : 'Create New Backup Sheet'}</span>
                  </button>

                  {sheetsMeta.spreadsheetId && (
                    <button
                      type="button"
                      onClick={handleRequestUpdate}
                      disabled={syncingBackup || loadingMeta}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg shadow-xs"
                    >
                      <UploadCloud className="w-4 h-4" />
                      <span>{syncingBackup ? 'Updating Sheet...' : 'Update Linked Google Sheet'}</span>
                    </button>
                  )}

                  {sheetsMeta.spreadsheetId && (
                    <a
                      href={safeSpreadsheetUrl(sheetsMeta.spreadsheetId)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open in Google Sheets</span>
                    </a>
                  )}
                </div>

                {sheetsMeta.spreadsheetId && (
                  <button
                    type="button"
                    onClick={handleRequestUnlink}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    <span>Unlink Sheet</span>
                  </button>
                )}
              </div>

              <form onSubmit={handleLinkSpreadsheet} className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end pt-2 border-t border-slate-100">
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Or Link / Read an Existing Google Sheet (Paste URL or Spreadsheet ID)
                  </label>
                  <input
                    type="text"
                    value={linkInput}
                    onChange={e => setLinkInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loadingMeta || syncingBackup}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Load Spreadsheet</span>
                </button>
              </form>
            </div>
          )}

          {sheetsError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-800">
              <span>{sheetsError}</span>
              <button
                type="button"
                onClick={handleConnect}
                className="px-3 py-1 font-semibold bg-white border border-rose-300 text-rose-800 hover:bg-rose-100 rounded-lg"
              >
                Reconnect Google
              </button>
            </div>
          )}
        </div>
      </div>

      {/* LIVE GOOGLE SHEETS READER */}
      {googleAccessToken && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {meta ? `Google Sheet Reader: ${meta.title}` : 'Google Sheet Reader'}
              </h3>
              <p className="text-xs text-slate-500">
                {meta
                  ? `Viewing live data from ${meta.sheets.length} sheet tab(s)`
                  : 'Create a new backup sheet or link an existing Google Sheet above to read data here.'}
              </p>
            </div>

            {meta && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedTab}
                  onChange={e => {
                    const nextTab = e.target.value;
                    setSelectedTab(nextTab);
                    setSearchQuery('');
                    void loadTabRows(googleAccessToken, meta.spreadsheetId, nextTab);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                >
                  {meta.sheets.map(s => (
                    <option key={s.sheetId} value={s.title}>
                      {s.title}
                    </option>
                  ))}
                </select>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Filter rows..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => void loadTabRows(googleAccessToken, meta.spreadsheetId, selectedTab)}
                  disabled={loadingRows || loadingMeta}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRows ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            )}
          </div>

          {loadingMeta || loadingRows ? (
            <div className="p-6 space-y-2">
              <div className="h-4 bg-slate-100 rounded w-1/3 animate-pulse" />
              <div className="h-8 bg-slate-100 rounded w-full animate-pulse" />
              <div className="h-8 bg-slate-100 rounded w-full animate-pulse" />
              <div className="h-8 bg-slate-100 rounded w-4/5 animate-pulse" />
            </div>
          ) : !meta ? (
            <div className="px-5 py-12 text-center text-xs text-slate-500">
              No Google Sheet loaded yet. Click <strong>Create New Backup Sheet</strong> or paste a Google Sheet URL above.
            </div>
          ) : rows.length === 0 ? (
            <div className="px-5 py-12 text-center text-xs text-slate-500">
              The selected tab <strong>{selectedTab}</strong> has no rows yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                  <tr>
                    {headers.map((h, idx) => (
                      <th key={idx} className="px-4 py-2.5 font-semibold whitespace-nowrap">
                        {h || `Column ${idx + 1}`}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={Math.max(1, headers.length)} className="px-4 py-8 text-center text-slate-400">
                        No rows match your search filter.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50">
                        {headers.map((_, cIdx) => (
                          <td key={cIdx} className="px-4 py-2 text-slate-700 whitespace-nowrap">
                            {row[cIdx] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
