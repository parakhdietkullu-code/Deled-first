import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CloudUpload,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  HardDrive,
  LogOut,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { PortalState } from '../types.ts';
import {
  deleteDriveFile,
  downloadDriveFileText,
  DriveAuthExpiredError,
  ensurePortalDriveFolder,
  initDriveAuth,
  listPortalDriveFiles,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  uploadBlobToDrive,
  type DriveFileItem,
} from '../utils/googleDriveService.ts';
import { apiRestoreState } from '../utils/portalApi.ts';

interface GoogleDriveSyncPanelProps {
  state: PortalState;
  onRefreshState?: (next: PortalState) => void;
  buildExcelReport: () => { fileName: string; blob: Blob; mimeType: string };
  buildPdfReport: () => { fileName: string; blob: Blob; mimeType: string };
}

function formatBytes(raw?: string): string {
  const n = Number(raw);
  if (!raw || Number.isNaN(n) || n <= 0) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export const GoogleDriveSyncPanel: React.FC<GoogleDriveSyncPanelProps> = ({
  state,
  onRefreshState,
  buildExcelReport,
  buildPdfReport,
}) => {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [folder, setFolder] = useState<DriveFileItem | null>(null);
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [uploadingKind, setUploadingKind] = useState<'XLSX' | 'PDF' | 'BACKUP' | null>(null);
  const [driveNotice, setDriveNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Mandatory explicit confirmation modal state for destructive / mutating Drive actions
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'DELETE_FILE'; file: DriveFileItem }
    | { kind: 'RESTORE_BACKUP'; file: DriveFileItem }
    | null
  >(null);
  const [processingConfirm, setProcessingConfirm] = useState(false);

  const loadDriveContents = useCallback(async (accessToken: string) => {
    setLoadingFiles(true);
    try {
      const targetFolder = await ensurePortalDriveFolder(accessToken);
      setFolder(targetFolder);
      const list = await listPortalDriveFiles(accessToken, targetFolder.id);
      setFiles(list);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        setToken(null);
        setNeedsAuth(true);
        setDriveNotice({ type: 'error', text: err.message });
      } else {
        setDriveNotice({
          type: 'error',
          text: err instanceof Error ? err.message : 'Unable to read Google Drive folder.',
        });
      }
    } finally {
      setLoadingFiles(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = initDriveAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
        void loadDriveContents(accessToken);
      },
      () => {
        setUser(null);
        setToken(null);
        setFolder(null);
        setFiles([]);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, [loadDriveContents]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setDriveNotice(null);
    try {
      const res = await signInWithGoogleDrive();
      setUser(res.user);
      setToken(res.accessToken);
      setNeedsAuth(false);
      await loadDriveContents(res.accessToken);
    } catch (err) {
      setDriveNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Google sign-in was cancelled or blocked. Allow pop-ups and try again.',
      });
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutGoogleDrive();
    setUser(null);
    setToken(null);
    setFolder(null);
    setFiles([]);
    setNeedsAuth(true);
    setDriveNotice(null);
  };

  const handleUpload = async (kind: 'XLSX' | 'PDF' | 'BACKUP') => {
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setUploadingKind(kind);
    setDriveNotice(null);
    try {
      const targetFolder = folder || (await ensurePortalDriveFolder(token));
      setFolder(targetFolder);

      let payload: { fileName: string; blob: Blob; mimeType: string };
      if (kind === 'XLSX') {
        payload = buildExcelReport();
      } else if (kind === 'PDF') {
        payload = buildPdfReport();
      } else {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
        payload = {
          fileName: `DIET_Kullu_Portal_Backup_${stamp}.json`,
          mimeType: 'application/json',
          blob: new Blob([JSON.stringify(state, null, 2)], {
            type: 'application/json',
          }),
        };
      }

      const uploaded = await uploadBlobToDrive(token, {
        ...payload,
        folderId: targetFolder.id,
      });

      setFiles((prev) => [uploaded, ...prev.filter((f) => f.id !== uploaded.id)]);
      setDriveNotice({
        type: 'success',
        text: `Saved "${uploaded.name}" to Google Drive (${targetFolder.name}).`,
      });
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        setToken(null);
        setNeedsAuth(true);
      }
      setDriveNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Upload to Google Drive failed.',
      });
    } finally {
      setUploadingKind(null);
    }
  };

  const handleConfirmProceed = async () => {
    if (!confirmAction || !token) return;
    setProcessingConfirm(true);
    setDriveNotice(null);
    try {
      if (confirmAction.kind === 'DELETE_FILE') {
        await deleteDriveFile(token, confirmAction.file.id);
        setFiles((prev) => prev.filter((f) => f.id !== confirmAction.file.id));
        setDriveNotice({
          type: 'success',
          text: `Removed "${confirmAction.file.name}" from Google Drive.`,
        });
      } else if (confirmAction.kind === 'RESTORE_BACKUP') {
        const raw = await downloadDriveFileText(token, confirmAction.file.id);
        const parsed = JSON.parse(raw) as PortalState;
        const result = await apiRestoreState(parsed);
        if (!result.ok) {
          throw new Error(result.error || 'Failed to restore portal backup.');
        }
        onRefreshState?.(result.state);
        setDriveNotice({
          type: 'success',
          text: `Restored DIET Kullu portal data from "${confirmAction.file.name}".`,
        });
      }
      setConfirmAction(null);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        setToken(null);
        setNeedsAuth(true);
        setConfirmAction(null);
      }
      setDriveNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Action could not be completed.',
      });
    } finally {
      setProcessingConfirm(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
            <HardDrive className="w-4 h-4" />
            Google Drive Reports & Portal Backup
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Save official attendance muster rolls, internal assessment sheets, and full portal snapshots to your Google Drive
          </p>
        </div>

        {!isCheckingAuth && !needsAuth && user && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-600 font-medium">
              {user.email || user.displayName}
            </span>
            <button
              type="button"
              onClick={() => token && loadDriveContents(token)}
              disabled={loadingFiles}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Disconnect
            </button>
          </div>
        )}
      </div>

      {driveNotice && (
        <div
          className={`p-3 rounded-lg text-xs font-medium border flex items-start gap-2 ${
            driveNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {driveNotice.type === 'error' && (
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{driveNotice.text}</span>
        </div>
      )}

      {isCheckingAuth ? (
        <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
          Checking Google Drive connection status...
        </div>
      ) : needsAuth ? (
        <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1 max-w-xl">
            <p className="text-sm font-semibold text-slate-900">
              Connect Google Drive for Institutional Archiving
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              Sign in with Google to create a dedicated{' '}
              <span className="font-semibold text-[#1B365D]">DIET Kullu Reports & Backups</span>{' '}
              folder in your Drive, save generated Excel/PDF muster rolls directly to the cloud, and archive full portal backups. Only files created by this portal are accessed.
            </p>
          </div>

          <button
            type="button"
            disabled={isSigningIn}
            onClick={handleSignIn}
            className="inline-flex items-center gap-3 px-4 py-2.5 rounded-md border border-[#747775] bg-white text-[#1f1f1f] text-sm font-medium shadow-sm hover:bg-slate-50 disabled:opacity-60 transition-colors shrink-0 cursor-pointer"
          >
            <svg
              version="1.1"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 48 48"
              className="w-5 h-5 shrink-0"
              aria-hidden="true"
            >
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
            </svg>
            <span>{isSigningIn ? 'Connecting...' : 'Sign in with Google'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Save Actions Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <FolderOpen className="w-4 h-4 text-[#1B365D]" />
              <span>
                Target Folder:{' '}
                <span className="font-semibold text-[#1B365D]">
                  {folder?.name || 'DIET Kullu Reports & Backups'}
                </span>
              </span>
              {folder?.webViewLink && (
                <a
                  href={folder.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#1B365D] font-semibold hover:underline ml-1"
                >
                  Open Folder
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={uploadingKind !== null}
                onClick={() => handleUpload('XLSX')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-700 bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {uploadingKind === 'XLSX' ? 'Saving...' : 'Save Excel (.xlsx) to Drive'}
              </button>
              <button
                type="button"
                disabled={uploadingKind !== null}
                onClick={() => handleUpload('PDF')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] disabled:opacity-50 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                {uploadingKind === 'PDF' ? 'Saving...' : 'Save PDF to Drive'}
              </button>
              <button
                type="button"
                disabled={uploadingKind !== null}
                onClick={() => handleUpload('BACKUP')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
              >
                <CloudUpload className="w-3.5 h-3.5 text-[#1B365D]" />
                {uploadingKind === 'BACKUP' ? 'Saving...' : 'Save Full Backup (.json)'}
              </button>
            </div>
          </div>

          {/* Saved Google Drive Files Table */}
          {loadingFiles ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-11 rounded-lg bg-slate-100 animate-pulse border border-slate-200"
                />
              ))}
            </div>
          ) : files.length === 0 ? (
            <div className="p-6 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-500">
              No reports or backups saved in your Google Drive folder yet. Use the buttons above to save the current Excel/PDF report or a full portal snapshot.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="py-2.5 px-3">Saved File Name</th>
                    <th className="py-2.5 px-3">Size</th>
                    <th className="py-2.5 px-3">Last Modified</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {files.map((file) => {
                    const isJsonBackup =
                      file.name.endsWith('.json') || file.mimeType === 'application/json';
                    return (
                      <tr key={file.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-medium text-slate-900">
                          {file.name}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600">
                          {formatBytes(file.size)}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600">
                          {file.modifiedTime
                            ? file.modifiedTime.replace('T', ' ').slice(0, 16)
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-3">
                            {file.webViewLink && (
                              <a
                                href={file.webViewLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-[#1B365D] hover:underline"
                              >
                                Open
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                            {isJsonBackup && (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmAction({ kind: 'RESTORE_BACKUP', file })
                                }
                                className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Restore
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmAction({ kind: 'DELETE_FILE', file })
                              }
                              className="inline-flex items-center gap-1 font-semibold text-red-700 hover:underline cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Mandatory Confirmation Dialog for Destructive / Mutating Operations */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-slate-900">
                  {confirmAction.kind === 'DELETE_FILE'
                    ? 'Delete File from Google Drive?'
                    : 'Restore Portal Data from Backup?'}
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {confirmAction.kind === 'DELETE_FILE'
                    ? `Are you sure you want to permanently delete "${confirmAction.file.name}" from Google Drive? This action cannot be undone.`
                    : `Restoring from "${confirmAction.file.name}" will replace the current trainee roster, attendance logs, leaves, and calendar data in this portal.`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={processingConfirm}
                onClick={() => setConfirmAction(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={processingConfirm}
                onClick={handleConfirmProceed}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-60 ${
                  confirmAction.kind === 'DELETE_FILE'
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-[#1B365D] hover:bg-[#122542]'
                }`}
              >
                {processingConfirm
                  ? 'Processing...'
                  : confirmAction.kind === 'DELETE_FILE'
                  ? 'Confirm Delete'
                  : 'Confirm Restore'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
