import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  BellRing,
  BookOpen,
  Boxes,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  Droplets,
  Eraser,
  Eye,
  EyeOff,
  Factory,
  FileSpreadsheet,
  Hammer,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Package,
  Pencil,
  Pin,
  Plus,
  Receipt,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Truck,
  Upload,
  UploadCloud,
  Users,
  X
} from 'lucide-react';
import {
  ConfirmModal,
  ItemQuickPopup,
  StandardEditorPopup,
  StandardEditorPayload,
  ToastContainer
} from './erp/components/SharedUI';
import { SetupWizard } from './erp/components/SetupWizard';
import { WorkflowGuideBanner } from './erp/components/WorkflowGuideBanner';
import {
  APP_UPDATES,
  LATEST_APP_UPDATE_ID,
  loadUpdatesPrefs,
  saveUpdatesPrefs,
  type AppUpdateEntry,
  type UpdateGuideStep,
  type UpdatesUiPrefs
} from './erp/updatesRegistry';
import {
  clearBusinessLocalCache,
  countStateRecords,
  getBlankState,
  getDefaultState,
  getPendingUploadMeta,
  getUserStorageKey,
  loadActiveBusinessId,
  loadERPState,
  loadOriginalState,
  normalizeState,
  saveActiveBusinessId,
  saveERPState,
  saveOriginalState,
  setPendingUploadMeta,
  STORAGE_KEY
} from './erp/seed';
import { groupPendingPayrollsByOperator } from './erp/engine';
import type {
  BusinessProfile,
  ConfigSubTab,
  ERPState,
  MaterialStandard,
  RouteId,
  ToastMessage,
  ToastType
} from './erp/types';
import { isSystemBlank, nextId } from './erp/utils';
import {
  auth,
  authFetch,
  clearGoogleAccessToken,
  connectGoogleSheets,
  getGoogleAccessToken,
  logOut,
  signInWithGoogle
} from './lib/firebase';
import { ConfigurationsView } from './erp/views/ConfigurationsView';
import { DashboardView } from './erp/views/DashboardView';
import { ExpensesView, PayrollView } from './erp/views/ExpensesPayrollViews';
import {
  GoogleSheetsBackupView,
  GoogleSignInButton,
  type SheetsMetaState
} from './erp/views/GoogleSheetsBackupView';
import {
  AuditView,
  ConsumablesInventoryView,
  FinishedGoodsView,
  RawMaterialsView,
  TradingItemsView
} from './erp/views/InventoryViews';
import {
  CashBanksView,
  CustomersLedgerView,
  FinishedGoodsLedgerView,
  MaterialsLedgerView,
  PaymentsView,
  ReceiptsView,
  ReportsView,
  VendorsLedgerView
} from './erp/views/LedgersReportsViews';
import { ProductionView } from './erp/views/ProductionView';
import { PurchasesView, SalesView } from './erp/views/SalesPurchasesViews';
import { UpdatesView } from './erp/views/UpdatesView';
import { AdjustmentsView } from './erp/views/AdjustmentsView';

interface NavItem {
  id: RouteId;
  label: string;
  section: string;
  subtitle: string;
  icon: React.FC<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    section: 'Operations',
    subtitle: 'Executive KPIs, metal custody balances, yield efficiency & pending audit queue',
    icon: LayoutDashboard
  },
  {
    id: 'production',
    label: 'Production',
    section: 'Operations',
    subtitle: 'Daily casting/drawing batches & physical consumable consumption weight allocations',
    icon: Hammer
  },
  {
    id: 'raw_materials',
    label: 'Raw Material Inventory',
    section: 'Operations',
    subtitle: 'Party-supplied alloys & own ingots tracked by ownership and weight',
    icon: Layers
  },
  {
    id: 'consumable_inventory',
    label: 'Consumable Items Inventory',
    section: 'Operations',
    subtitle: 'Furnace oils, lube oils, crucibles & tooling pools allocated by production weight',
    icon: Droplets
  },
  {
    id: 'finished_goods',
    label: 'Finished Goods Inventory',
    section: 'Operations',
    subtitle: 'Segregated Party Custody vs Own Material finished stock pools',
    icon: Package
  },
  {
    id: 'trading_items',
    label: 'Trading Items Inventory',
    section: 'Operations',
    subtitle: 'Ready-made resale items, opening balances & trading stock movements',
    icon: ShoppingBag
  },
  {
    id: 'audit',
    label: 'Audit & Reconciliation',
    section: 'Operations',
    subtitle: 'Physical tank dip-stick checks & Dual-Scale anti-theft dispatch gate',
    icon: ShieldAlert
  },
  {
    id: 'adjustments',
    label: 'Adjustments & Deletions',
    section: 'Operations',
    subtitle: 'Remove duplicate/mistake entries safely & record manual stock/balance adjustments',
    icon: SlidersHorizontal
  },
  {
    id: 'sales',
    label: 'Sales & Job-Work',
    section: 'Financials',
    subtitle: 'Job-work labor invoices, own-material sales & sales returns with dual-scale audit',
    icon: Receipt
  },
  {
    id: 'purchases',
    label: 'Purchases & Inward',
    section: 'Financials',
    subtitle: 'Own-material vendor bills and zero-payable party metal inward gate passes',
    icon: ShoppingCart
  },
  {
    id: 'expenses',
    label: 'Expenses & Overheads',
    section: 'Financials',
    subtitle: 'Factory power/maintenance overheads allocated by billing period to production batches',
    icon: Boxes
  },
  {
    id: 'payroll',
    label: 'Payroll & Wages',
    section: 'Financials',
    subtitle: 'Batch wage referral approvals, daily wages, monthly salaries & loan advance deductions',
    icon: Users
  },
  {
    id: 'cash_banks',
    label: 'Cash & Banks',
    section: 'Ledgers & Cash',
    subtitle: 'Consolidated cash till & bank account balances and transaction stream',
    icon: Landmark
  },
  {
    id: 'customers_ledger',
    label: 'Customers Ledger',
    section: 'Ledgers & Cash',
    subtitle: 'Customer receivable summaries & running-balance account statements',
    icon: Users
  },
  {
    id: 'vendors_ledger',
    label: 'Vendors Ledger',
    section: 'Ledgers & Cash',
    subtitle: 'Supplier payable balances & vendor purchase/payment statements',
    icon: Truck
  },
  {
    id: 'materials_ledger',
    label: 'Materials Ledger',
    section: 'Ledgers & Cash',
    subtitle: 'Running-balance stock ledgers for Raw Materials, Consumables, Production & Audit Adjustments',
    icon: BookOpen
  },
  {
    id: 'finished_goods_ledger',
    label: 'Finished Goods Ledger',
    section: 'Ledgers & Cash',
    subtitle: 'Running-balance stock ledgers for Finished Goods & Trading Items across Production, Sales & Returns',
    icon: BookOpen
  },
  {
    id: 'receipts',
    label: 'Receipts',
    section: 'Ledgers & Cash',
    subtitle: 'Record customer cash, cheque & bank transfer collections',
    icon: ArrowDownLeft
  },
  {
    id: 'payments',
    label: 'Payments',
    section: 'Ledgers & Cash',
    subtitle: 'Record vendor bill settlements & outward remittances',
    icon: ArrowUpRight
  },
  {
    id: 'reports',
    label: 'Reports',
    section: 'Analytics & Masters',
    subtitle: '',
    icon: BarChart3
  },
  {
    id: 'configurations',
    label: 'Configurations',
    section: 'Analytics & Masters',
    subtitle: 'Materials, Process Standards, Item Masters, Customers, Vendors, Accounts & Staff',
    icon: Sliders
  },
  {
    id: 'sheets_backup',
    label: 'Google Sheets Backup',
    section: 'Analytics & Masters',
    subtitle: 'Dual backup to Google Sheets with live spreadsheet data reader',
    icon: FileSpreadsheet
  },
  {
    id: 'updates',
    label: "What's New & Guides",
    section: 'Analytics & Masters',
    subtitle: 'Recent app updates, change highlights & closable step-by-step workflow guides',
    icon: Sparkles
  }
];

const INVENTORY_ROUTES: RouteId[] = ['raw_materials', 'consumable_inventory', 'finished_goods', 'trading_items'];

export default function App() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(() => getGoogleAccessToken());
  const [sheetsMeta, setSheetsMeta] = useState<SheetsMetaState>({ spreadsheetId: null, lastBackupAt: null });
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [hasLoadedWorkspace, setHasLoadedWorkspace] = useState(false);
  const [pendingUpload, setPendingUpload] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [isUploading, setIsUploading] = useState(false);

  const [businesses, setBusinesses] = useState<BusinessProfile[]>([
    { id: 'default', name: 'Saleem Industry', subtitle: 'Factory 1', createdAt: '' }
  ]);
  const [activeBizId, setActiveBizId] = useState<string>('default');
  const [bizMenuOpen, setBizMenuOpen] = useState(false);
  const [bizSecurity, setBizSecurity] = useState<{
    configured: boolean;
    source: 'env' | 'user' | 'none';
    loaded: boolean;
  }>({ configured: false, source: 'none', loaded: false });

  const [bizModal, setBizModal] = useState<{
    open: boolean;
    mode: 'create' | 'rename';
    targetId: string | null;
    name: string;
    subtitle: string;
    password: string;
    showPassword: boolean;
    launchWizard: boolean;
    saving: boolean;
    error: string;
  }>({
    open: false,
    mode: 'create',
    targetId: null,
    name: '',
    subtitle: '',
    password: '',
    showPassword: false,
    launchWizard: true,
    saving: false,
    error: ''
  });

  const [deleteBizModal, setDeleteBizModal] = useState<{
    open: boolean;
    biz: BusinessProfile | null;
    password: string;
    showPassword: boolean;
    deleting: boolean;
    error: string;
  }>({
    open: false,
    biz: null,
    password: '',
    showPassword: false,
    deleting: false,
    error: ''
  });

  const [pwModal, setPwModal] = useState<{
    open: boolean;
    mode: 'setup' | 'change';
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
    showPasswords: boolean;
    saving: boolean;
    error: string;
    pendingAction: { type: 'rename' | 'delete'; biz: BusinessProfile } | null;
  }>({
    open: false,
    mode: 'setup',
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
    showPasswords: false,
    saving: false,
    error: '',
    pendingAction: null
  });

  const [state, setState] = useState<ERPState>(() => loadERPState());
  const [hasSavedOriginal, setHasSavedOriginal] = useState<boolean>(() => Boolean(loadOriginalState()));
  const [activeRoute, setActiveRoute] = useState<RouteId>('dashboard');
  const [configSubTab, setConfigSubTab] = useState<ConfigSubTab>('materials');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [inventoryMenuOpen, setInventoryMenuOpen] = useState(false);
  const [wizardMode, setWizardMode] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    okLabel?: string;
    onConfirm: () => void;
  }>({ open: false, title: '', message: '', onConfirm: () => {} });

  const [quickPopupItemCode, setQuickPopupItemCode] = useState<string | null>(null);
  const [editingItemCode, setEditingItemCode] = useState<string | null>(null);
  const [selectedMaterialPoolId, setSelectedMaterialPoolId] = useState<string>('');
  const [selectedFinishedGoodPoolId, setSelectedFinishedGoodPoolId] = useState<string>('');
  const [prodSubTab, setProdSubTab] = useState<'batches' | 'consumables' | undefined>(undefined);
  const [prodConsumablePoolId, setProdConsumablePoolId] = useState<string>('');
  const [materialLedgerReturn, setMaterialLedgerReturn] = useState<{
    route: RouteId;
    subTab?: ConfigSubTab;
    label: string;
    scope?: 'all' | 'raw' | 'consumables';
  } | null>(null);
  const [finishedGoodsLedgerReturn, setFinishedGoodsLedgerReturn] = useState<{
    route: RouteId;
    subTab?: ConfigSubTab;
    label: string;
    scope?: 'all' | 'finished_goods' | 'trading';
  } | null>(null);
  const [updatesPrefs, setUpdatesPrefs] = useState<UpdatesUiPrefs>(() => loadUpdatesPrefs(null));
  const [activeGuideId, setActiveGuideId] = useState<string | null>(null);
  const [pendingWagesOpen, setPendingWagesOpen] = useState(false);
  const [navHistory, setNavHistory] = useState<Array<{ route: RouteId; subTab?: ConfigSubTab }>>([]);

  const [stdModal, setStdModal] = useState<{
    open: boolean;
    mode: 'edit' | 'new';
    std: MaterialStandard;
  }>({
    open: false,
    mode: 'new',
    std: {
      id: 'STD-002',
      material: '',
      processType: 'Melting & Die-Casting',
      isDefault: false,
      batchBasisKg: 1000,
      wastagePct: 6,
      furnaceOilLtr: 0,
      lubeOilLtr: 0,
      crucibleLifeKg: 0,
      notes: ''
    }
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bizMenuRef = useRef<HTMLDivElement | null>(null);
  const skipNextSaveRef = useRef(false);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const stateRef = useRef<ERPState>(state);
  const activeBizIdRef = useRef<string>(activeBizId);
  const localRevisionRef = useRef(0);
  const bizRevisionsRef = useRef<Record<string, number>>({});
  const workspaceLoadSeqRef = useRef(0);
  const businessesLoadedRef = useRef(false);
  const bizStateCacheRef = useRef<
    Record<
      string,
      {
        state: ERPState;
        rawJson?: string;
        sheetsMeta: SheetsMetaState;
        hasSavedOriginal: boolean;
        wizardMode: boolean;
      }
    >
  >({});

  const commitState: React.Dispatch<React.SetStateAction<ERPState>> = action => {
    const next = typeof action === 'function' ? action(stateRef.current) : action;
    if (next === stateRef.current) return;
    const targetBizId = activeBizIdRef.current;
    stateRef.current = next;
    localRevisionRef.current += 1;
    bizRevisionsRef.current[targetBizId] = (bizRevisionsRef.current[targetBizId] || 0) + 1;
    const prevCache = bizStateCacheRef.current[targetBizId];
    bizStateCacheRef.current[targetBizId] = {
      state: next,
      rawJson: undefined,
      sheetsMeta: prevCache?.sheetsMeta || sheetsMeta,
      hasSavedOriginal: prevCache?.hasSavedOriginal ?? hasSavedOriginal,
      wizardMode: prevCache?.wizardMode ?? wizardMode,
    };
    if (authUser && hasLoadedWorkspace) {
      saveERPState(next, authUser.uid, targetBizId);
      setPendingUploadMeta(authUser.uid, true, targetBizId);
      setPendingUpload(true);
    } else {
      saveERPState(next);
    }
    setState(next);
  };

  const uploadSnapshotOnline = (
    uid: string,
    snapshot: ERPState,
    revision: number,
    notifySuccess = false,
    bizId: string = activeBizIdRef.current
  ): Promise<boolean> => {
    const targetBizId = bizId || 'default';
    const task = saveChainRef.current
      .catch(() => undefined)
      .then(async () => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setIsOnline(false);
          return false;
        }
        const currentBizRev = bizRevisionsRef.current[targetBizId] || 0;
        const activeSnapshot =
          targetBizId === activeBizIdRef.current && currentBizRev > revision
            ? stateRef.current
            : snapshot;
        const activeRevision =
          targetBizId === activeBizIdRef.current
            ? Math.max(revision, currentBizRev)
            : revision;
        setIsUploading(true);
        try {
          const res = await authFetch('/api/erp/state', {
            method: 'PUT',
            body: JSON.stringify({ state: activeSnapshot, bizId: targetBizId }),
          });
          if (!res.ok) {
            const body = await res.json().catch(() => ({} as { error?: string }));
            if (body.error) {
              throw new Error(body.error);
            }
            if (res.status === 401) {
              throw new Error('Your sign-in session expired. Please sign out and sign in again.');
            }
            if (res.status === 413) {
              throw new Error('Workspace data is too large to upload.');
            }
            if (res.status >= 502 && res.status <= 504) {
              throw new Error('Server is temporarily unavailable. Your changes are saved locally — please retry in a moment.');
            }
            throw new Error(`Unable to upload changes online (HTTP ${res.status}).`);
          }
          if ((bizRevisionsRef.current[targetBizId] || 0) === activeRevision) {
            setPendingUploadMeta(uid, false, targetBizId);
            if (activeBizIdRef.current === targetBizId) {
              setPendingUpload(false);
            }
          }
          if (activeBizIdRef.current === targetBizId) {
            setWorkspaceError(null);
          }
          if (notifySuccess) {
            showToast('Local entries uploaded online.', 'success');
          }
          return true;
        } catch (err: unknown) {
          const msg = err instanceof Error && err.message ? err.message : 'Unable to upload changes online.';
          if (activeBizIdRef.current === targetBizId) {
            setWorkspaceError(msg);
          }
          return false;
        } finally {
          setIsUploading(false);
        }
      });

    saveChainRef.current = task.then(() => undefined);
    return task;
  };

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      const curBiz = activeBizIdRef.current;
      if (authUser && hasLoadedWorkspace && getPendingUploadMeta(authUser.uid, curBiz).pending) {
        void uploadSnapshotOnline(
          authUser.uid,
          stateRef.current,
          bizRevisionsRef.current[curBiz] || 0,
          true,
          curBiz
        );
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser, hasLoadedWorkspace]);

  useEffect(() => {
    if (!bizMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (bizMenuRef.current && !bizMenuRef.current.contains(event.target as Node)) {
        setBizMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setBizMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [bizMenuOpen]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, user => {
      setAuthUser(user);
      setAuthLoading(false);
      if (!user) {
        clearGoogleAccessToken();
        setGoogleAccessToken(null);
        setSheetsMeta({ spreadsheetId: null, lastBackupAt: null });
        setHasLoadedWorkspace(false);
        setPendingUpload(false);
        setWorkspaceError(null);
        setBizMenuOpen(false);
        setBusinesses([{ id: 'default', name: 'Saleem Industry', subtitle: 'Factory 1', createdAt: '' }]);
        setActiveBizId('default');
        activeBizIdRef.current = 'default';
        bizRevisionsRef.current = {};
        businessesLoadedRef.current = false;
        bizStateCacheRef.current = {};
        setBizSecurity({ configured: false, source: 'none', loaded: false });
        setBizModal(m => ({ ...m, open: false, password: '', error: '' }));
        setDeleteBizModal({ open: false, biz: null, password: '', showPassword: false, deleting: false, error: '' });
        setPwModal({
          open: false,
          mode: 'setup',
          currentPassword: '',
          newPassword: '',
          confirmPassword: '',
          showPasswords: false,
          saving: false,
          error: '',
          pendingAction: null
        });
        const preservedLocal = loadERPState();
        stateRef.current = preservedLocal;
        localRevisionRef.current = 0;
        skipNextSaveRef.current = true;
        setState(preservedLocal);
        setHasSavedOriginal(Boolean(loadOriginalState()));
      } else {
        setGoogleAccessToken(getGoogleAccessToken());
      }
    });
    return unsubscribe;
  }, []);

  const uploadOriginalOnline = async (snapshot: ERPState, bizId: string = activeBizIdRef.current): Promise<void> => {
    try {
      await authFetch('/api/erp/original-state', {
        method: 'PUT',
        body: JSON.stringify({ state: snapshot, bizId }),
      });
    } catch {
      // Saved locally in browser; server sync will retry on next action
    }
  };

  const handleSaveAsOriginal = () => {
    const snapshot = normalizeState(stateRef.current);
    const uid = authUser?.uid;
    const targetBizId = activeBizIdRef.current;
    saveOriginalState(snapshot, uid, targetBizId);
    if (bizStateCacheRef.current[targetBizId]) {
      bizStateCacheRef.current[targetBizId] = {
        ...bizStateCacheRef.current[targetBizId],
        hasSavedOriginal: true,
      };
    }
    setHasSavedOriginal(true);
    if (authUser) {
      void uploadOriginalOnline(snapshot, targetBizId);
    }
    showToast(
      'Current data saved as your Original / Sample dataset. Reloads and Reset Original will keep this data.',
      'success'
    );
  };

  const loadWorkspace = async (
    user: User,
    requestedBizId?: string,
    options?: { forceWizard?: boolean }
  ) => {
    const seq = ++workspaceLoadSeqRef.current;
    let targetBizId = requestedBizId || loadActiveBusinessId(user.uid) || 'default';
    const isPrimary = targetBizId === 'default';
    activeBizIdRef.current = targetBizId;
    setActiveBizId(targetBizId);
    saveActiveBusinessId(user.uid, targetBizId);
    if (!bizRevisionsRef.current[targetBizId]) {
      bizRevisionsRef.current[targetBizId] = 0;
    }

    const memCached = bizStateCacheRef.current[targetBizId];
    let parsedLocalState: ERPState | null = memCached?.state || null;
    let localRaw: string | null = null;
    let legacyLocalRaw: string | null = null;

    if (!parsedLocalState) {
      const userLocalRaw = localStorage.getItem(getUserStorageKey(user.uid, targetBizId));
      legacyLocalRaw = isPrimary && !userLocalRaw ? localStorage.getItem(STORAGE_KEY) : null;
      localRaw = userLocalRaw || legacyLocalRaw;
      if (localRaw) {
        try {
          parsedLocalState = normalizeState(JSON.parse(localRaw));
        } catch {
          parsedLocalState = null;
        }
      }
    }

    const localOriginal =
      memCached && memCached.hasSavedOriginal
        ? null
        : loadOriginalState(user.uid, targetBizId) || (isPrimary ? loadOriginalState() : null);
    const hasLocalOriginal = memCached ? memCached.hasSavedOriginal : Boolean(localOriginal);

    const hasPendingLocal = getPendingUploadMeta(user.uid, targetBizId).pending && Boolean(parsedLocalState);

    const shouldOpenWizard = (st: ERPState) =>
      Boolean(
        options?.forceWizard ||
          (st.isBlankInitialized && isSystemBlank(st) && st.materials.length === 0)
      );

    // Immediately swap UI from in-memory or localStorage cache so switching factories feels instant.
    if (parsedLocalState) {
      const nextWizard = memCached
        ? Boolean(options?.forceWizard || memCached.wizardMode)
        : shouldOpenWizard(parsedLocalState);
      stateRef.current = parsedLocalState;
      skipNextSaveRef.current = true;
      setState(parsedLocalState);
      setSheetsMeta(memCached?.sheetsMeta || { spreadsheetId: null, lastBackupAt: null });
      setHasSavedOriginal(hasLocalOriginal);
      setWizardMode(nextWizard);
      setPendingUpload(hasPendingLocal);
      setWorkspaceError(null);
      setHasLoadedWorkspace(true);
      if (!memCached) {
        bizStateCacheRef.current[targetBizId] = {
          state: parsedLocalState,
          rawJson: undefined,
          sheetsMeta: { spreadsheetId: null, lastBackupAt: null },
          hasSavedOriginal: hasLocalOriginal,
          wizardMode: nextWizard,
        };
      }
    } else {
      setWorkspaceLoading(true);
      setWorkspaceError(null);
      setHasSavedOriginal(hasLocalOriginal);
    }

    const fetchBusinessesIfNeeded = async () => {
      if (businessesLoadedRef.current) return null;
      try {
        const [bizRes, secRes] = await Promise.all([
          authFetch('/api/erp/businesses'),
          authFetch('/api/erp/business-security/status').catch(() => null),
        ]);
        if (secRes && secRes.ok) {
          const secData = (await secRes.json().catch(() => null)) as {
            configured?: boolean;
            source?: 'env' | 'user' | 'none';
          } | null;
          if (secData && seq === workspaceLoadSeqRef.current) {
            setBizSecurity({
              configured: Boolean(secData.configured),
              source: secData.source === 'env' || secData.source === 'user' ? secData.source : 'none',
              loaded: true,
            });
          }
        }
        if (!bizRes.ok) return null;
        const bizData = (await bizRes.json()) as { businesses?: BusinessProfile[] };
        if (seq !== workspaceLoadSeqRef.current) return null;
        if (Array.isArray(bizData.businesses) && bizData.businesses.length > 0) {
          businessesLoadedRef.current = true;
          setBusinesses(bizData.businesses);
          return bizData.businesses;
        }
      } catch {
        // Proceed with cached/default business id when offline
      }
      return null;
    };

    if (hasPendingLocal && parsedLocalState) {
      setWorkspaceLoading(false);
      void fetchBusinessesIfNeeded();
      if (typeof navigator === 'undefined' || navigator.onLine) {
        void uploadSnapshotOnline(
          user.uid,
          parsedLocalState,
          bizRevisionsRef.current[targetBizId] || 0,
          true,
          targetBizId
        );
      }
      return;
    }

    const startBizRev = bizRevisionsRef.current[targetBizId] || 0;

    try {
      const stateUrl = isPrimary
        ? '/api/erp/state'
        : `/api/erp/state?bizId=${encodeURIComponent(targetBizId)}`;

      // Fetch business registry and active workspace state in parallel to avoid a sequential waterfall.
      const [fetchedBusinesses, initialStateRes] = await Promise.all([
        fetchBusinessesIfNeeded(),
        authFetch(stateUrl),
      ]);
      if (seq !== workspaceLoadSeqRef.current) return;

      let res = initialStateRes;
      if (fetchedBusinesses && !fetchedBusinesses.some(b => b.id === targetBizId)) {
        targetBizId = fetchedBusinesses[0].id;
        activeBizIdRef.current = targetBizId;
        setActiveBizId(targetBizId);
        saveActiveBusinessId(user.uid, targetBizId);
        const fallbackUrl =
          targetBizId === 'default'
            ? '/api/erp/state'
            : `/api/erp/state?bizId=${encodeURIComponent(targetBizId)}`;
        res = await authFetch(fallbackUrl);
        if (seq !== workspaceLoadSeqRef.current) return;
      }

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Unable to load your business workspace.');
      }
      const data = (await res.json()) as {
        exists: boolean;
        state: ERPState | null;
        originalState?: ERPState | null;
        sheetsMeta?: SheetsMetaState;
      };
      if (seq !== workspaceLoadSeqRef.current) return;
      // Do not overwrite edits the user started making while this background refresh was in flight.
      if ((bizRevisionsRef.current[targetBizId] || 0) !== startBizRev) return;

      const nextSheetsMeta: SheetsMetaState = {
        spreadsheetId: data.sheetsMeta?.spreadsheetId || null,
        lastBackupAt: data.sheetsMeta?.lastBackupAt || null,
      };
      const prevSheetsMeta = memCached?.sheetsMeta;
      const sheetsChanged =
        !prevSheetsMeta ||
        prevSheetsMeta.spreadsheetId !== nextSheetsMeta.spreadsheetId ||
        prevSheetsMeta.lastBackupAt !== nextSheetsMeta.lastBackupAt;
      if (sheetsChanged) {
        setSheetsMeta(nextSheetsMeta);
      }

      let nextHasOriginal = hasLocalOriginal;
      if (data.originalState) {
        const normalizedOrig = normalizeState(data.originalState);
        saveOriginalState(normalizedOrig, user.uid, targetBizId);
        nextHasOriginal = true;
        if (!hasLocalOriginal) setHasSavedOriginal(true);
      } else if (localOriginal) {
        saveOriginalState(localOriginal, user.uid, targetBizId);
        nextHasOriginal = true;
        if (!hasLocalOriginal) setHasSavedOriginal(true);
        void uploadOriginalOnline(localOriginal, targetBizId);
      }

      const incomingRaw = data.exists && data.state ? JSON.stringify(data.state) : '';

      // Skip normalizing, saving to localStorage, and re-rendering if the server snapshot is identical.
      if (incomingRaw && memCached?.rawJson === incomingRaw) {
        if (sheetsChanged || nextHasOriginal !== memCached.hasSavedOriginal) {
          bizStateCacheRef.current[targetBizId] = {
            ...memCached,
            sheetsMeta: nextSheetsMeta,
            hasSavedOriginal: nextHasOriginal,
          };
        }
        setPendingUpload(false);
        return;
      }

      const serverState = data.exists && data.state ? normalizeState(data.state) : null;
      const serverCount = countStateRecords(serverState);
      const localCount = countStateRecords(parsedLocalState);

      if (serverState && !(localCount > 0 && serverCount === 0)) {
        const nextWizard = shouldOpenWizard(serverState);
        const alreadySameLocal =
          !localRaw && memCached?.state === serverState && !sheetsChanged;
        bizStateCacheRef.current[targetBizId] = {
          state: serverState,
          rawJson: incomingRaw,
          sheetsMeta: nextSheetsMeta,
          hasSavedOriginal: nextHasOriginal,
          wizardMode: nextWizard,
        };
        if (!alreadySameLocal) {
          stateRef.current = serverState;
          skipNextSaveRef.current = true;
          setState(serverState);
          setWizardMode(nextWizard);
        }
        saveERPState(serverState, user.uid, targetBizId);
        setPendingUploadMeta(user.uid, false, targetBizId);
        setPendingUpload(false);
        setHasLoadedWorkspace(true);
      } else {
        const initialState = isPrimary
          ? parsedLocalState || localOriginal || normalizeState(getDefaultState())
          : parsedLocalState || localOriginal || normalizeState(getBlankState());
        if (isPrimary && legacyLocalRaw && parsedLocalState) {
          localStorage.removeItem(STORAGE_KEY);
        }
        const nextWizard = shouldOpenWizard(initialState);
        bizStateCacheRef.current[targetBizId] = {
          state: initialState,
          rawJson: undefined,
          sheetsMeta: nextSheetsMeta,
          hasSavedOriginal: nextHasOriginal,
          wizardMode: nextWizard,
        };
        stateRef.current = initialState;
        skipNextSaveRef.current = true;
        setState(initialState);
        setWizardMode(nextWizard);
        saveERPState(initialState, user.uid, targetBizId);
        setPendingUploadMeta(user.uid, true, targetBizId);
        setPendingUpload(true);
        setHasLoadedWorkspace(true);
        void uploadSnapshotOnline(
          user.uid,
          initialState,
          bizRevisionsRef.current[targetBizId] || 0,
          false,
          targetBizId
        );
      }
    } catch (err: unknown) {
      if (seq !== workspaceLoadSeqRef.current) return;
      const cachedRaw =
        localStorage.getItem(getUserStorageKey(user.uid, targetBizId)) ||
        (isPrimary ? localStorage.getItem(STORAGE_KEY) : null);
      if (cachedRaw) {
        try {
          const cachedState = normalizeState(JSON.parse(cachedRaw));
          stateRef.current = cachedState;
          skipNextSaveRef.current = true;
          setState(cachedState);
          setHasLoadedWorkspace(true);
          const msg = err instanceof Error ? err.message : 'Working from local copy — unable to reach server.';
          setWorkspaceError(msg);
          return;
        } catch {
          // Fall through to error screen
        }
      }
      const msg = err instanceof Error ? err.message : 'Unable to load your business workspace.';
      setWorkspaceError(msg);
      console.error('Workspace load error:', err);
    } finally {
      if (seq === workspaceLoadSeqRef.current) {
        setWorkspaceLoading(false);
      }
    }
  };

  useEffect(() => {
    if (authUser) {
      void loadWorkspace(authUser);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser]);

  useEffect(() => {
    if (!authUser || !hasLoadedWorkspace) return;
    const loaded = loadUpdatesPrefs(authUser.uid);
    const latestUpdate = APP_UPDATES[0];
    if (
      latestUpdate &&
      loaded.notifiedToastId !== latestUpdate.id &&
      !loaded.acknowledgedIds.includes(latestUpdate.id)
    ) {
      const nextPrefs: UpdatesUiPrefs = {
        ...loaded,
        notifiedToastId: latestUpdate.id
      };
      saveUpdatesPrefs(nextPrefs, authUser.uid);
      setUpdatesPrefs(nextPrefs);
      showToast(
        `New update available: ${latestUpdate.title}. Open What's New & Guides to review instructions.`,
        'info'
      );
    } else {
      setUpdatesPrefs(loaded);
    }
  }, [authUser, hasLoadedWorkspace]);

  useEffect(() => {
    if (!authUser || !hasLoadedWorkspace) return;

    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }

    const snapshot = state;
    const targetBizId = activeBizIdRef.current;
    const revision = bizRevisionsRef.current[targetBizId] || 0;
    const uid = authUser.uid;
    const timer = window.setTimeout(() => {
      void uploadSnapshotOnline(uid, snapshot, revision, false, targetBizId);
    }, 250);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, authUser, hasLoadedWorkspace]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      const result = await signInWithGoogle();
      setGoogleAccessToken(result.accessToken);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign-in could not be completed. Please try again.';
      setAuthError(msg);
    }
  };

  const handleConnectGoogleSheets = async (): Promise<string | null> => {
    const token = await connectGoogleSheets();
    setGoogleAccessToken(token);
    return token;
  };

  const handleClearGoogleToken = () => {
    clearGoogleAccessToken();
    setGoogleAccessToken(null);
  };

  const handleSaveSheetsMeta = async (nextMeta: SheetsMetaState) => {
    const targetBizId = activeBizIdRef.current;
    const res = await authFetch('/api/erp/sheets-meta', {
      method: 'PATCH',
      body: JSON.stringify({ ...nextMeta, bizId: targetBizId }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || 'Unable to save Google Sheet link.');
    }
    const data = (await res.json()) as { sheetsMeta?: SheetsMetaState };
    const resolvedMeta = data.sheetsMeta || nextMeta;
    if (bizStateCacheRef.current[targetBizId]) {
      bizStateCacheRef.current[targetBizId] = {
        ...bizStateCacheRef.current[targetBizId],
        sheetsMeta: resolvedMeta,
      };
    }
    setSheetsMeta(resolvedMeta);
  };

  const handleSwitchBusiness = (nextBizId: string, options?: { forceWizard?: boolean }) => {
    setBizMenuOpen(false);
    setSidebarOpen(false);
    if (!authUser) return;
    if (nextBizId === activeBizIdRef.current && !options?.forceWizard) return;

    const prevBizId = activeBizIdRef.current;
    if (prevBizId !== nextBizId && getPendingUploadMeta(authUser.uid, prevBizId).pending) {
      void uploadSnapshotOnline(
        authUser.uid,
        stateRef.current,
        bizRevisionsRef.current[prevBizId] || 0,
        false,
        prevBizId
      );
    }

    setPendingWagesOpen(false);
    setNavHistory([]);
    setMaterialLedgerReturn(null);
    setFinishedGoodsLedgerReturn(null);
    setEditingItemCode(null);
    setQuickPopupItemCode(null);
    setActiveRoute('dashboard');
    void loadWorkspace(authUser, nextBizId, options);
  };

  const ensureBizSecurityStatus = async (): Promise<{
    configured: boolean;
    source: 'env' | 'user' | 'none';
  }> => {
    if (bizSecurity.loaded) {
      return { configured: bizSecurity.configured, source: bizSecurity.source };
    }
    try {
      const res = await authFetch('/api/erp/business-security/status');
      if (res.ok) {
        const data = (await res.json()) as { configured?: boolean; source?: 'env' | 'user' | 'none' };
        const status = {
          configured: Boolean(data.configured),
          source: (data.source === 'env' || data.source === 'user' ? data.source : 'none') as
            | 'env'
            | 'user'
            | 'none',
          loaded: true
        };
        setBizSecurity(status);
        return status;
      }
    } catch {
      // fall through
    }
    return { configured: bizSecurity.configured, source: bizSecurity.source };
  };

  const openSetupPasswordModal = (pendingAction: { type: 'rename' | 'delete'; biz: BusinessProfile } | null = null) => {
    setBizMenuOpen(false);
    setPwModal({
      open: true,
      mode: 'setup',
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
      showPasswords: false,
      saving: false,
      error: '',
      pendingAction
    });
  };

  const openChangePasswordModal = () => {
    setBizMenuOpen(false);
    setPwModal({
      open: true,
      mode: 'change',
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
      showPasswords: false,
      saving: false,
      error: '',
      pendingAction: null
    });
  };

  const handleOpenCreateBusiness = () => {
    setBizMenuOpen(false);
    setBizModal({
      open: true,
      mode: 'create',
      targetId: null,
      name: '',
      subtitle: '',
      password: '',
      showPassword: false,
      launchWizard: true,
      saving: false,
      error: ''
    });
  };

  const openRenameBusinessModalDirectly = (biz: BusinessProfile) => {
    setBizModal({
      open: true,
      mode: 'rename',
      targetId: biz.id,
      name: biz.name,
      subtitle: biz.subtitle || '',
      password: '',
      showPassword: false,
      launchWizard: false,
      saving: false,
      error: ''
    });
  };

  const openDeleteBusinessModalDirectly = (biz: BusinessProfile) => {
    setDeleteBizModal({
      open: true,
      biz,
      password: '',
      showPassword: false,
      deleting: false,
      error: ''
    });
  };

  const handleOpenRenameBusiness = (biz: BusinessProfile) => {
    setBizMenuOpen(false);
    void (async () => {
      const status = await ensureBizSecurityStatus();
      if (!status.configured) {
        openSetupPasswordModal({ type: 'rename', biz });
        return;
      }
      openRenameBusinessModalDirectly(biz);
    })();
  };

  const handleSubmitBizModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = bizModal.name.trim();
    const cleanSubtitle = bizModal.subtitle.trim();
    if (!cleanName) {
      setBizModal(m => ({ ...m, error: 'Please enter a business name.' }));
      return;
    }
    if (bizModal.mode === 'rename' && !bizModal.password) {
      setBizModal(m => ({ ...m, error: 'Please enter your Business Security Password.' }));
      return;
    }
    setBizModal(m => ({ ...m, saving: true, error: '' }));
    try {
      if (bizModal.mode === 'create') {
        const res = await authFetch('/api/erp/businesses', {
          method: 'POST',
          body: JSON.stringify({ name: cleanName, subtitle: cleanSubtitle || undefined })
        });
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          business?: BusinessProfile;
          businesses?: BusinessProfile[];
        };
        if (!res.ok || !data.business) {
          throw new Error(data.error || 'Unable to create business.');
        }
        if (Array.isArray(data.businesses)) {
          setBusinesses(data.businesses);
        }
        const launchWiz = bizModal.launchWizard;
        setBizModal(m => ({ ...m, open: false, password: '', saving: false, error: '' }));
        showToast(`Created "${data.business.name}" with separate books.`, 'success');
        handleSwitchBusiness(data.business.id, { forceWizard: launchWiz });
      } else if (bizModal.targetId) {
        const res = await authFetch(`/api/erp/businesses/${encodeURIComponent(bizModal.targetId)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: cleanName,
            subtitle: cleanSubtitle || undefined,
            password: bizModal.password
          })
        });
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          code?: string;
          business?: BusinessProfile;
          businesses?: BusinessProfile[];
        };
        if (data.code === 'PASSWORD_NOT_SET') {
          const targetBiz = businesses.find(b => b.id === bizModal.targetId);
          setBizModal(m => ({ ...m, open: false, password: '', saving: false, error: '' }));
          setBizSecurity({ configured: false, source: 'none', loaded: true });
          if (targetBiz) openSetupPasswordModal({ type: 'rename', biz: targetBiz });
          return;
        }
        if (!res.ok || !data.business) {
          throw new Error(data.error || 'Unable to update business.');
        }
        if (Array.isArray(data.businesses)) {
          setBusinesses(data.businesses);
        }
        setBizModal(m => ({ ...m, open: false, password: '', saving: false, error: '' }));
        showToast(`Updated "${data.business.name}".`, 'success');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to save business right now.';
      setBizModal(m => ({ ...m, saving: false, error: msg }));
    }
  };

  const handleRequestDeleteBusiness = (biz: BusinessProfile) => {
    if (!authUser || biz.id === 'default') return;
    setBizMenuOpen(false);
    void (async () => {
      const status = await ensureBizSecurityStatus();
      if (!status.configured) {
        openSetupPasswordModal({ type: 'delete', biz });
        return;
      }
      openDeleteBusinessModalDirectly(biz);
    })();
  };

  const handleConfirmDeleteBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    const biz = deleteBizModal.biz;
    if (!authUser || !biz || biz.id === 'default') return;
    if (!deleteBizModal.password) {
      setDeleteBizModal(m => ({ ...m, error: 'Please enter your Business Security Password.' }));
      return;
    }
    setDeleteBizModal(m => ({ ...m, deleting: true, error: '' }));
    try {
      const res = await authFetch(`/api/erp/businesses/${encodeURIComponent(biz.id)}`, {
        method: 'DELETE',
        body: JSON.stringify({ password: deleteBizModal.password })
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        businesses?: BusinessProfile[];
      };
      if (data.code === 'PASSWORD_NOT_SET') {
        setDeleteBizModal({ open: false, biz: null, password: '', showPassword: false, deleting: false, error: '' });
        setBizSecurity({ configured: false, source: 'none', loaded: true });
        openSetupPasswordModal({ type: 'delete', biz });
        return;
      }
      if (!res.ok) {
        throw new Error(data.error || 'Unable to delete business.');
      }
      clearBusinessLocalCache(authUser.uid, biz.id);
      delete bizStateCacheRef.current[biz.id];
      if (Array.isArray(data.businesses)) {
        setBusinesses(data.businesses);
      }
      setDeleteBizModal({ open: false, biz: null, password: '', showPassword: false, deleting: false, error: '' });
      showToast(`Deleted "${biz.name}".`, 'success');
      if (activeBizIdRef.current === biz.id) {
        handleSwitchBusiness('default');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to delete business.';
      setDeleteBizModal(m => ({ ...m, deleting: false, error: msg }));
    }
  };

  const handleSubmitPasswordModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwModal.mode === 'change' && !pwModal.currentPassword) {
      setPwModal(m => ({ ...m, error: 'Please enter your current password.' }));
      return;
    }
    if (pwModal.newPassword.length < 6) {
      setPwModal(m => ({ ...m, error: 'Password must be at least 6 characters long.' }));
      return;
    }
    if (pwModal.newPassword !== pwModal.confirmPassword) {
      setPwModal(m => ({ ...m, error: 'Passwords do not match.' }));
      return;
    }
    setPwModal(m => ({ ...m, saving: true, error: '' }));
    try {
      const endpoint =
        pwModal.mode === 'setup'
          ? '/api/erp/business-security/setup'
          : '/api/erp/business-security/change';
      const payload =
        pwModal.mode === 'setup'
          ? { password: pwModal.newPassword }
          : { currentPassword: pwModal.currentPassword, newPassword: pwModal.newPassword };
      const res = await authFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        source?: 'env' | 'user' | 'none';
      };
      if (!res.ok) {
        throw new Error(data.error || 'Unable to save password.');
      }
      const nextAction = pwModal.pendingAction;
      setBizSecurity({
        configured: true,
        source: data.source === 'env' ? 'env' : 'user',
        loaded: true
      });
      setPwModal({
        open: false,
        mode: 'setup',
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
        showPasswords: false,
        saving: false,
        error: '',
        pendingAction: null
      });
      showToast(
        pwModal.mode === 'setup'
          ? 'Business security password set successfully.'
          : 'Business security password updated.',
        'success'
      );
      if (nextAction) {
        if (nextAction.type === 'rename') {
          openRenameBusinessModalDirectly(nextAction.biz);
        } else {
          openDeleteBusinessModalDirectly(nextAction.biz);
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to save password.';
      setPwModal(m => ({ ...m, saving: false, error: msg }));
    }
  };

  const handleSignOut = async () => {
    try {
      clearGoogleAccessToken();
      setGoogleAccessToken(null);
      await logOut();
    } catch {
      showToast('Could not sign out right now.', 'error');
    }
  };

  const showToast = (message: string, type: ToastType = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4500);
  };

  const pushNavHistory = (nextRoute: RouteId, nextSubTab?: ConfigSubTab) => {
    const curSub = activeRoute === 'configurations' ? configSubTab : undefined;
    if (nextRoute === activeRoute && nextSubTab === curSub && !wizardMode) return;
    setNavHistory(prev => {
      const top = prev[prev.length - 1];
      if (top && top.route === activeRoute && top.subTab === curSub) return prev;
      return [...prev.slice(-29), { route: activeRoute, subTab: curSub }];
    });
  };

  const handleGoBack = () => {
    if (wizardMode) {
      setWizardMode(false);
      return;
    }
    setMaterialLedgerReturn(null);
    setFinishedGoodsLedgerReturn(null);
    setSidebarOpen(false);
    if (navHistory.length > 0) {
      const prevEntry = navHistory[navHistory.length - 1];
      setNavHistory(prev => prev.slice(0, -1));
      if (prevEntry.route !== 'finished_goods' && prevEntry.route !== 'trading_items') {
        setEditingItemCode(null);
      }
      if (INVENTORY_ROUTES.includes(prevEntry.route)) {
        setInventoryMenuOpen(true);
      }
      setActiveRoute(prevEntry.route);
      if (prevEntry.route === 'configurations' && prevEntry.subTab) {
        setConfigSubTab(prevEntry.subTab);
      }
      return;
    }
    if (activeRoute !== 'dashboard') {
      setActiveRoute('dashboard');
    }
  };

  const handleNavigate = (route: RouteId, subTab?: ConfigSubTab) => {
    pushNavHistory(route, route === 'configurations' ? subTab : undefined);
    setWizardMode(false);
    setMaterialLedgerReturn(null);
    setFinishedGoodsLedgerReturn(null);
    if (route !== 'finished_goods' && route !== 'trading_items') {
      setEditingItemCode(null);
    }
    if (INVENTORY_ROUTES.includes(route)) {
      setInventoryMenuOpen(true);
    }
    setActiveRoute(route);
    if (route === 'configurations' && subTab) {
      setConfigSubTab(subTab);
    }
    setSidebarOpen(false);
  };

  const handleOpenMaterialLedger = (
    poolId: string,
    returnTo?: { route: RouteId; subTab?: ConfigSubTab; label: string; scope?: 'all' | 'raw' | 'consumables' }
  ) => {
    pushNavHistory('materials_ledger');
    setWizardMode(false);
    setSelectedMaterialPoolId(poolId);
    setMaterialLedgerReturn(returnTo || null);
    setFinishedGoodsLedgerReturn(null);
    setActiveRoute('materials_ledger');
    setSidebarOpen(false);
  };

  const handleOpenFinishedGoodsLedger = (
    fgId: string,
    returnTo?: { route: RouteId; subTab?: ConfigSubTab; label: string; scope?: 'all' | 'finished_goods' | 'trading' }
  ) => {
    pushNavHistory('finished_goods_ledger');
    setWizardMode(false);
    setSelectedFinishedGoodPoolId(fgId);
    setFinishedGoodsLedgerReturn(returnTo || null);
    setMaterialLedgerReturn(null);
    setActiveRoute('finished_goods_ledger');
    setSidebarOpen(false);
  };

  const handleOpenConsumableAllocation = (poolId: string) => {
    setWizardMode(false);
    setProdSubTab('consumables');
    setProdConsumablePoolId(poolId);
    setActiveRoute('production');
    setSidebarOpen(false);
  };

  const commitUpdatesPrefs = (updater: (prev: UpdatesUiPrefs) => UpdatesUiPrefs) => {
    setUpdatesPrefs(prev => {
      const next = updater(prev);
      saveUpdatesPrefs(next, authUser?.uid);
      return next;
    });
  };

  const handleAcknowledgeUpdate = (updateId: string) => {
    commitUpdatesPrefs(prev => ({
      ...prev,
      acknowledgedIds: prev.acknowledgedIds.includes(updateId)
        ? prev.acknowledgedIds
        : [...prev.acknowledgedIds, updateId],
      dismissedBannerId: updateId === LATEST_APP_UPDATE_ID ? updateId : prev.dismissedBannerId
    }));
  };

  const handleAcknowledgeAllUpdates = () => {
    const allIds = APP_UPDATES.map(u => u.id);
    commitUpdatesPrefs(prev => ({
      ...prev,
      acknowledgedIds: allIds,
      dismissedBannerId: LATEST_APP_UPDATE_ID
    }));
    showToast('All updates marked as read.', 'success');
  };

  const handleDismissUpdateBanner = () => {
    commitUpdatesPrefs(prev => ({
      ...prev,
      dismissedBannerId: LATEST_APP_UPDATE_ID
    }));
  };

  const handleToggleInlineGuide = (updateId: string, open: boolean) => {
    commitUpdatesPrefs(prev => ({
      ...prev,
      closedGuideIds: open
        ? prev.closedGuideIds.filter(id => id !== updateId)
        : prev.closedGuideIds.includes(updateId)
          ? prev.closedGuideIds
          : [...prev.closedGuideIds, updateId]
    }));
  };

  const handleJumpStep = (step: UpdateGuideStep, markReadUpdateId?: string) => {
    if (markReadUpdateId) {
      handleAcknowledgeUpdate(markReadUpdateId);
    }
    if (!step.targetRoute) return;
    setWizardMode(false);
    if (step.targetRoute === 'production' && step.targetProdSubTab) {
      setProdSubTab(step.targetProdSubTab);
    }
    handleNavigate(step.targetRoute, step.targetSubTab);
  };

  const handleLaunchScreenGuide = (update: AppUpdateEntry) => {
    setWizardMode(false);
    setActiveGuideId(update.id);
    if (update.primaryRoute === 'production' && update.primaryProdSubTab) {
      setProdSubTab(update.primaryProdSubTab);
    }
    handleNavigate(update.primaryRoute, update.primarySubTab);
  };

  const openStandardEditor = (mode: 'edit' | 'new', partialStd?: Partial<MaterialStandard>) => {
    const rawMats = state.materials.filter(m => (m.kind || 'Raw Material') === 'Raw Material');
    if (mode === 'edit' && partialStd) {
      setStdModal({
        open: true,
        mode: 'edit',
        std: {
          id: partialStd.id || 'STD-001',
          materialId: partialStd.materialId || '',
          material: partialStd.material || '',
          processType: partialStd.processType || 'Melting & Die-Casting',
          isDefault: Boolean(partialStd.isDefault),
          batchBasisKg: Number(partialStd.batchBasisKg) || 1000,
          wastagePct: Number(partialStd.wastagePct) || 0,
          furnaceOilLtr: 0,
          lubeOilLtr: 0,
          crucibleLifeKg: 0,
          linkedConsumables: [],
          notes: partialStd.notes || ''
        }
      });
    } else {
      setStdModal({
        open: true,
        mode: 'new',
        std: {
          id: nextId('STD', state.standards),
          materialId: partialStd?.materialId || rawMats[0]?.id || '',
          material: partialStd?.material || rawMats[0]?.name || '',
          processType: partialStd?.processType || 'Melting & Die-Casting',
          isDefault: false,
          batchBasisKg: 1000,
          wastagePct: 6.0,
          furnaceOilLtr: 0,
          lubeOilLtr: 0,
          crucibleLifeKg: 0,
          linkedConsumables: [],
          notes: ''
        }
      });
    }
  };

  const handleSaveStandardPopup = (payload: StandardEditorPayload) => {
    const nowDate = new Date().toISOString().slice(0, 10);
    const nowTs = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const matchedMat =
      state.materials.find(
        m => (m.kind || 'Raw Material') === 'Raw Material' && m.name.toLowerCase() === payload.material.toLowerCase()
      ) || state.materials.find(m => m.name.toLowerCase() === payload.material.toLowerCase());
    if (!payload.material) {
      showToast('Please select a saved Base Raw Material first.', 'error');
      return;
    }

    const summaryStr = `${payload.processType}, Basis ${payload.batchBasisKg} kg, Wastage ${payload.wastagePct}%${
      payload.isDefault ? ' [Default]' : ''
    }`;

    commitState(prev => {
      let nextStds = [...prev.standards];
      const stdId = payload.mode === 'new' ? nextId('STD', nextStds) : payload.standardId || nextId('STD', nextStds);
      if (payload.isDefault) {
        nextStds = nextStds.map(s => ({ ...s, isDefault: false }));
      }
      if (payload.mode === 'new') {
        nextStds.push({
          id: stdId,
          materialId: matchedMat?.id || '',
          material: payload.material,
          processType: payload.processType,
          isDefault: payload.isDefault || nextStds.length === 0,
          batchBasisKg: payload.batchBasisKg,
          wastagePct: payload.wastagePct,
          furnaceOilLtr: 0,
          lubeOilLtr: 0,
          crucibleLifeKg: 0,
          linkedConsumables: [],
          notes: payload.notes
        });
      } else {
        nextStds = nextStds.map(s =>
          s.id === stdId
            ? {
                ...s,
                materialId: matchedMat?.id || s.materialId || '',
                material: payload.material,
                processType: payload.processType,
                isDefault: payload.isDefault ? true : s.isDefault,
                batchBasisKg: payload.batchBasisKg,
                wastagePct: payload.wastagePct,
                furnaceOilLtr: 0,
                lubeOilLtr: 0,
                crucibleLifeKg: 0,
                linkedConsumables: [],
                notes: payload.notes
              }
            : s
        );
        if (!nextStds.some(s => s.isDefault) && nextStds[0]) {
          nextStds[0] = { ...nextStds[0], isDefault: true };
        }
      }

      const logAction = payload.mode === 'new' ? 'Created' : 'Edited';
      const mhEvent = payload.mode === 'new' ? 'Standard Created' : 'Standard Edited';

      return {
        ...prev,
        standards: nextStds,
        standardLogs: [
          {
            id: nextId('SLOG', prev.standardLogs),
            date: nowDate,
            timestamp: nowTs,
            action: logAction,
            standardId: stdId,
            materialId: matchedMat?.id || '',
            material: payload.material,
            processType: payload.processType,
            changeSummary: summaryStr
          },
          ...prev.standardLogs
        ],
        materialHistory: [
          {
            id: nextId('MH', prev.materialHistory),
            date: nowDate,
            timestamp: nowTs,
            materialId: matchedMat?.id || '',
            materialName: payload.material,
            eventType: mhEvent,
            standardId: stdId,
            details: summaryStr
          },
          ...prev.materialHistory
        ]
      };
    });

    setStdModal(prev => ({ ...prev, open: false }));
    showToast(
      payload.mode === 'new'
        ? `Created standard for ${payload.material}.`
        : `Updated standard ${payload.standardId}.`,
      'success'
    );
  };

  const handleBackupJSON = () => {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const activeBizObj = businesses.find(b => b.id === activeBizId);
    const safeBizSlug = (activeBizObj?.name || 'FoundryCast')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 32);
    a.href = url;
    a.download = `${safeBizSlug || 'FoundryCast'}_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(`Full JSON backup downloaded for ${activeBizObj?.name || 'current business'}.`, 'success');
  };

  const handleRestoreJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || '{}'));
        commitState(normalizeState(parsed));
        showToast(`Restored backup from ${file.name}.`, 'success');
      } catch {
        showToast('Invalid JSON backup file.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const openAuditsCount = useMemo(
    () => state.audits.filter(a => a.status === 'Open Investigation').length,
    [state.audits]
  );
  const pendingPayrollCount = useMemo(
    () => groupPendingPayrollsByOperator(state).length,
    [state]
  );
  const pendingFlagsCount = useMemo(
    () => (state.consumptionFlags || []).filter(f => f.status === 'Pending').length,
    [state.consumptionFlags]
  );
  const pendingWeightFlagsCount = useMemo(
    () => (state.itemWeightFlags || []).filter(f => f.status === 'Pending').length,
    [state.itemWeightFlags]
  );
  void updatesPrefs;
  void activeGuideId;

  const activeBusiness =
    businesses.find(b => b.id === activeBizId) ||
    businesses[0] || { id: 'default', name: 'Saleem Industry', subtitle: 'Factory 1', createdAt: '' };
  const activeNav = NAV_ITEMS.find(n => n.id === activeRoute) || NAV_ITEMS[0];
  const sections = ['Operations', 'Financials', 'Ledgers & Cash', 'Analytics & Masters'];
  const quickItem = quickPopupItemCode ? state.items.find(i => i.code === quickPopupItemCode) || null : null;

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 text-slate-700">
        <div className="text-sm font-semibold">Loading FoundryCast ERP...</div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2.5 rounded-xl bg-slatebrand-700 text-white">
              <Factory className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">FoundryCast ERP</h1>
              <p className="text-xs text-slate-500">Die-Casting &amp; Job-Work Accounting Suite</p>
            </div>
          </div>

          <p className="text-sm text-slate-600 mb-6 leading-relaxed">
            Sign in with your Google account to open your factory workspace, manage stock and production, keep your business ledgers synced securely, and back up or read data in Google Sheets.
          </p>

          {authError && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {authError}
            </div>
          )}

          <div className="flex justify-center">
            <GoogleSignInButton onClick={handleSignIn} />
          </div>
        </div>
      </div>
    );
  }

  if (workspaceLoading && !hasLoadedWorkspace) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 text-slate-700">
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-5 shadow-xs text-center">
          <div className="text-sm font-bold text-slate-900">Opening your business workspace...</div>
          <div className="text-xs text-slate-500 mt-1">{authUser.email}</div>
        </div>
      </div>
    );
  }

  if (workspaceError && !hasLoadedWorkspace) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
        <div className="w-full max-w-md bg-white border border-rose-200 rounded-2xl p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Could not open workspace</h2>
          <p className="text-xs text-rose-700 mt-2">{workspaceError}</p>
          <div className="mt-5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadWorkspace(authUser, activeBizIdRef.current)}
              className="px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen overflow-hidden flex bg-slate-100 text-slate-900 print:h-auto print:overflow-visible">
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-slate-900/40 z-30 lg:hidden no-print"
        />
      )}

      {/* SIDEBAR */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 h-screen shrink-0 bg-slatebrand-950 text-slate-200 flex flex-col border-r border-slatebrand-900 transition-transform duration-200 lg:static lg:translate-x-0 no-print ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-4 py-4 border-b border-slatebrand-900 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <svg
              viewBox="0 0 40 40"
              className="w-10 h-10 shrink-0"
              role="img"
              aria-label="Saleem Industry logo"
            >
              {/* Solid chamfered industrial plate */}
              <polygon
                points="6,0 40,0 40,34 34,40 0,40 0,6"
                fill="#111827"
                stroke="#475569"
                strokeWidth="1.25"
              />
              {/* Monolithic geometric "S" slab */}
              <path
                d="M24 10H10.5L8 12.5V19.5L10.5 22H20.5V26H8V30H22.5L25 27.5V20.5L22.5 18H12.5V14H24V10Z"
                fill="#f8fafc"
              />
              {/* Structural vertical "I" pillar in brushed bronze */}
              <rect x="28" y="10" width="4.5" height="20" fill="#c28e4b" />
              {/* Precision top alignment notch */}
              <rect x="28" y="10" width="4.5" height="3" fill="#f8fafc" />
            </svg>

            <div className="min-w-0 leading-none">
              <div className="text-[15px] font-bold tracking-[0.14em] text-slate-50 uppercase truncate">
                Saleem
              </div>
              <div className="text-[9.5px] font-semibold tracking-[0.34em] text-slate-400 uppercase mt-1.5 truncate">
                Industry
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-white"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* BUSINESS SWITCHER */}
        <div ref={bizMenuRef} className="relative px-3 py-2.5 border-b border-slatebrand-900">
          <button
            type="button"
            onClick={() => setBizMenuOpen(prev => !prev)}
            aria-expanded={bizMenuOpen}
            aria-haspopup="listbox"
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-slatebrand-900/80 hover:bg-slatebrand-900 border border-slate-700/70 transition text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="w-3.5 h-3.5 text-[#c28e4b] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-100 truncate">
                  {activeBusiness.name}
                </div>
                {activeBusiness.subtitle && (
                  <div className="text-[10px] text-slate-400 truncate leading-tight mt-0.5">
                    {activeBusiness.subtitle}
                  </div>
                )}
              </div>
            </div>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                bizMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {bizMenuOpen && (
            <div
              role="listbox"
              aria-label="Switch business"
              className="absolute left-3 right-3 top-[calc(100%-2px)] z-50 rounded-lg bg-slate-900 border border-slate-700 shadow-xl py-1 overflow-hidden"
            >
              <div className="px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                Businesses ({businesses.length})
              </div>
              <div className="max-h-56 overflow-y-auto">
                {businesses.map(biz => {
                  const isActive = biz.id === activeBizId;
                  return (
                    <div
                      key={biz.id}
                      className={`group flex items-center justify-between gap-1 px-2 py-1.5 mx-1 rounded-md transition ${
                        isActive ? 'bg-slatebrand-700/90 text-white' : 'text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      <button
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onClick={() => handleSwitchBusiness(biz.id)}
                        className="flex-1 flex items-center gap-2 min-w-0 text-left"
                      >
                        <span className="w-3.5 h-3.5 shrink-0 flex items-center justify-center">
                          {isActive ? (
                            <Check className="w-3.5 h-3.5 text-[#c28e4b]" />
                          ) : (
                            <Building2 className="w-3 h-3 text-slate-500" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{biz.name}</div>
                          {biz.subtitle && (
                            <div
                              className={`text-[10px] truncate ${
                                isActive ? 'text-slate-200/80' : 'text-slate-400'
                              }`}
                            >
                              {biz.subtitle}
                            </div>
                          )}
                        </div>
                      </button>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            handleOpenRenameBusiness(biz);
                          }}
                          className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-700/80"
                          title={`Rename ${biz.name}`}
                          aria-label={`Rename ${biz.name}`}
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        {biz.id !== 'default' && (
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              handleRequestDeleteBusiness(biz);
                            }}
                            className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-700/80"
                            title={`Delete ${biz.name}`}
                            aria-label={`Delete ${biz.name}`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-1 pt-1 border-t border-slate-800 px-1 space-y-0.5">
                <button
                  type="button"
                  onClick={handleOpenCreateBusiness}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-xs font-semibold text-[#d7a461] hover:bg-slate-800 transition"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Create New Business</span>
                </button>
                {bizSecurity.source === 'env' ? (
                  <div className="flex items-center gap-2 px-2 py-1 text-[11px] text-slate-400">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                    <span>Password Protected</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      bizSecurity.configured ? openChangePasswordModal() : openSetupPasswordModal(null)
                    }
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition"
                  >
                    <KeyRound className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    <span>
                      {bizSecurity.configured ? 'Change Security Password' : 'Set Security Password'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {sections.map(sec => (
            <div key={sec}>
              <div className="px-2.5 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slatebrand-400">
                {sec}
              </div>
              <div className="space-y-0.5">
                {NAV_ITEMS.filter(n => n.section === sec && !INVENTORY_ROUTES.includes(n.id) && n.id !== 'updates').map(item => {
                  const Icon = item.icon;
                  const active = activeRoute === item.id;
                  const isInventoryActive = INVENTORY_ROUTES.includes(activeRoute);
                  const badge =
                    item.id === 'audit'
                      ? openAuditsCount
                      : item.id === 'payroll'
                        ? pendingPayrollCount
                        : item.id === 'configurations'
                          ? pendingFlagsCount
                          : 0;
                  const inventorySubItems = NAV_ITEMS.filter(n => INVENTORY_ROUTES.includes(n.id));
                  return (
                    <React.Fragment key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleNavigate(item.id)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition ${
                          active
                            ? 'bg-slatebrand-700 text-white shadow-xs'
                            : 'text-slate-300 hover:bg-slatebrand-900 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {badge > 0 && (
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                              item.id === 'audit'
                                ? 'bg-rose-500 text-white'
                                : 'bg-amber-500 text-slate-950'
                            }`}
                          >
                            {badge}
                          </span>
                        )}
                      </button>

                      {item.id === 'production' && (
                        <div>
                          <button
                            type="button"
                            onClick={() => setInventoryMenuOpen(prev => !prev)}
                            aria-expanded={inventoryMenuOpen}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition ${
                              isInventoryActive && !inventoryMenuOpen
                                ? 'bg-slatebrand-700 text-white shadow-xs'
                                : isInventoryActive
                                  ? 'bg-slatebrand-900/90 text-white'
                                  : 'text-slate-300 hover:bg-slatebrand-900 hover:text-white'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 truncate">
                              <Boxes className="w-4 h-4 shrink-0" />
                              <span className="truncate">Inventory</span>
                            </span>
                            {inventoryMenuOpen ? (
                              <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-300" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                            )}
                          </button>
                          {inventoryMenuOpen && (
                            <div className="mt-0.5 ml-3 pl-2.5 border-l border-slatebrand-800 space-y-0.5">
                              {inventorySubItems.map(sub => {
                                const SubIcon = sub.icon;
                                const subActive = activeRoute === sub.id;
                                const subBadge = sub.id === 'finished_goods' ? pendingWeightFlagsCount : 0;
                                return (
                                  <button
                                    key={sub.id}
                                    type="button"
                                    onClick={() => handleNavigate(sub.id)}
                                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition whitespace-nowrap ${
                                      subActive
                                        ? 'bg-slatebrand-700 text-white shadow-xs'
                                        : 'text-slate-300 hover:bg-slatebrand-900 hover:text-white'
                                    }`}
                                  >
                                    <span className="flex items-center gap-2 truncate">
                                      <SubIcon className="w-3.5 h-3.5 shrink-0" />
                                      <span className="truncate">{sub.label}</span>
                                    </span>
                                    {subBadge > 0 && (
                                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-slate-950">
                                        {subBadge}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="px-3 py-3 border-t border-slatebrand-900 bg-slatebrand-950/80">
          <div className="text-[11px] text-slatebrand-300 truncate px-1 mb-2" title={authUser.email || ''}>
            {authUser.email}
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-200 bg-slatebrand-900 hover:bg-slatebrand-800 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* MAIN SHELL */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden print:h-auto print:overflow-visible">
        <header className="shrink-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            {(wizardMode || navHistory.length > 0 || activeRoute !== 'dashboard') && (
              <button
                type="button"
                onClick={handleGoBack}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition shrink-0"
                title={
                  navHistory.length > 0
                    ? `Back to ${NAV_ITEMS.find(n => n.id === navHistory[navHistory.length - 1].route)?.label || 'Previous Page'}`
                    : 'Back to Dashboard'
                }
                aria-label="Go back"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Back</span>
              </button>
            )}
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slatebrand-700 uppercase tracking-wider">
                {wizardMode ? 'Business Onboarding' : activeNav.section}
              </div>
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
                {wizardMode ? 'Fresh Business Setup Wizard' : activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pendingUpload && (
              <button
                type="button"
                onClick={() =>
                  void uploadSnapshotOnline(
                    authUser.uid,
                    stateRef.current,
                    bizRevisionsRef.current[activeBizIdRef.current] || 0,
                    true,
                    activeBizIdRef.current
                  )
                }
                disabled={isUploading || !isOnline}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg transition disabled:opacity-60"
                title={
                  isOnline
                    ? 'Entries are saved locally on this device. Click to upload online now.'
                    : 'Offline: entries are saved locally and will upload when back online.'
                }
              >
                <UploadCloud className="w-3.5 h-3.5 text-amber-700" />
                <span>
                  {isUploading
                    ? 'Uploading...'
                    : !isOnline
                      ? 'Saved Locally (Offline)'
                      : 'Upload Local Changes'}
                </span>
              </button>
            )}

            {pendingPayrollCount > 0 && (
              <button
                type="button"
                onClick={() => setPendingWagesOpen(prev => !prev)}
                aria-expanded={pendingWagesOpen}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition ${
                  pendingWagesOpen
                    ? 'text-white bg-amber-600 hover:bg-amber-700 border-amber-700 shadow-xs'
                    : 'text-amber-900 bg-amber-100 hover:bg-amber-200 border-amber-300'
                }`}
              >
                <BellRing className={`w-3.5 h-3.5 ${pendingWagesOpen ? 'text-white' : 'text-amber-700'}`} />
                <span>Pending Wages ({pendingPayrollCount})</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleBackupJSON}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
              title="Download full ERP JSON snapshot"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Backup JSON</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
              title="Restore ERP state from JSON backup"
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Restore</span>
            </button>
            <input ref={fileInputRef} type="file" accept=".json" onChange={handleRestoreJSON} className="hidden" />

            <button
              type="button"
              onClick={() =>
                setConfirmState({
                  open: true,
                  title: hasSavedOriginal ? 'Update Saved Original Data?' : 'Save Current Data as Original?',
                  message:
                    'Locks your currently entered records as your Original / Sample baseline so updates, reloads, and Reset Original always keep this data.',
                  okLabel: hasSavedOriginal ? 'Update Original' : 'Save as Original',
                  onConfirm: () => {
                    handleSaveAsOriginal();
                    setConfirmState(c => ({ ...c, open: false }));
                  }
                })
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition ${
                hasSavedOriginal
                  ? 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                  : 'text-slate-700 bg-white hover:bg-slate-100 border-slate-300'
              }`}
              title="Lock your current data as the Original / Sample baseline"
            >
              <Pin className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{hasSavedOriginal ? 'Original Saved' : 'Save as Original'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const targetBizId = activeBizIdRef.current;
                const savedOriginal =
                  loadOriginalState(authUser?.uid, targetBizId) ||
                  (targetBizId === 'default' ? loadOriginalState() : null);
                setConfirmState({
                  open: true,
                  title: savedOriginal ? 'Reset to Saved Original Data?' : 'Reset to Demo Dataset?',
                  message: savedOriginal
                    ? 'Restores your pinned Original / Sample dataset and discards changes made after it was saved.'
                    : 'This replaces all current records with the FoundryCast sample dataset.',
                  okLabel: savedOriginal ? 'Reset Original' : 'Reset Demo',
                  onConfirm: () => {
                    const target = savedOriginal || normalizeState(getDefaultState());
                    commitState(normalizeState(target));
                    setWizardMode(false);
                    setConfirmState(c => ({ ...c, open: false }));
                    showToast(
                      savedOriginal ? 'Restored your saved Original / Sample data.' : 'Reset to FoundryCast demo dataset.',
                      'success'
                    );
                  }
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{hasSavedOriginal ? 'Reset Original' : 'Reset Demo'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setConfirmState({
                  open: true,
                  title: 'Erase All Data & Start Blank?',
                  message:
                    'Clears all sample and live transactions and launches the step-by-step Setup Wizard so you can configure your factory from scratch. Download a Backup JSON first if needed.',
                  okLabel: 'Erase All Data',
                  onConfirm: () => {
                    commitState(normalizeState(getBlankState()));
                    setActiveRoute('dashboard');
                    setWizardMode(true);
                    setConfirmState(c => ({ ...c, open: false }));
                    showToast('All data erased. Step-by-step Setup Wizard launched.', 'info');
                  }
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Erase All Data</span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto print:overflow-visible">
          <div className="p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {pendingWagesOpen && pendingPayrollCount > 0 && (
            <div className="mb-5">
              <PayrollView
                state={state}
                setState={commitState}
                onNotify={showToast}
                pendingOnly
                onClosePending={() => setPendingWagesOpen(false)}
              />
            </div>
          )}
          {!isOnline && (
            <div className="mb-4 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 no-print">
              <span>You are currently offline. New entries are being recorded locally on this device and will upload automatically when your connection returns.</span>
            </div>
          )}
          {workspaceError && (
            <div className="mb-4 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-800 no-print">
              <span>{workspaceError}</span>
              <div className="flex items-center gap-2">
                {pendingUpload && isOnline && (
                  <button
                    type="button"
                    onClick={() =>
                      void uploadSnapshotOnline(
                        authUser.uid,
                        stateRef.current,
                        bizRevisionsRef.current[activeBizIdRef.current] || 0,
                        true,
                        activeBizIdRef.current
                      )
                    }
                    className="px-3 py-1 font-semibold bg-amber-600 text-white hover:bg-amber-700 rounded-lg"
                  >
                    Upload Pending Changes
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void loadWorkspace(authUser, activeBizIdRef.current)}
                  className="px-3 py-1 font-semibold bg-white border border-rose-300 text-rose-800 hover:bg-rose-100 rounded-lg"
                >
                  Reload Workspace
                </button>
              </div>
            </div>
          )}
          {wizardMode ? (
            <SetupWizard
              state={state}
              setState={commitState}
              onNotify={showToast}
              onConfirmAction={opts =>
                setConfirmState({
                  open: true,
                  title: opts.title,
                  message: opts.message,
                  okLabel: opts.okLabel,
                  onConfirm: () => {
                    setConfirmState(c => ({ ...c, open: false }));
                    opts.onConfirm();
                  }
                })
              }
              onOpenStandardEditor={openStandardEditor}
              onFinish={() => {
                setWizardMode(false);
                setActiveRoute('dashboard');
              }}
            />
          ) : (
            <>
              {activeRoute === 'dashboard' && (
                <DashboardView state={state} onNavigate={handleNavigate} onOpenWizard={() => setWizardMode(true)} />
              )}
              {activeRoute === 'production' && (
                <ProductionView
                  state={state}
                  updateState={commitState}
                  onNavigate={handleNavigate}
                  onOpenMaterialLedger={poolId =>
                    handleOpenMaterialLedger(poolId, {
                      route: 'production',
                      label: 'Production',
                      scope: 'consumables'
                    })
                  }
                  onConfirmAction={opts =>
                    setConfirmState({
                      open: true,
                      title: opts.title,
                      message: opts.message,
                      okLabel: opts.okLabel,
                      onConfirm: () => {
                        setConfirmState(c => ({ ...c, open: false }));
                        opts.onConfirm();
                      }
                    })
                  }
                  initialSubTab={prodSubTab}
                  preselectedConsumablePoolId={prodConsumablePoolId}
                  onConsumeNavigationHandled={() => {
                    setProdSubTab(undefined);
                    setProdConsumablePoolId('');
                  }}
                  showToast={showToast}
                />
              )}
              {activeRoute === 'finished_goods' && (
                <FinishedGoodsView
                  state={state}
                  updateState={commitState}
                  onNavigate={handleNavigate}
                  onOpenFinishedGoodsLedger={fgId =>
                    handleOpenFinishedGoodsLedger(fgId, {
                      route: 'finished_goods',
                      label: 'Finished Goods Inventory',
                      scope: 'finished_goods'
                    })
                  }
                  onQuickItem={code => setQuickPopupItemCode(code)}
                  editingItemCode={editingItemCode}
                  setEditingItemCode={setEditingItemCode}
                  showToast={showToast}
                  onConfirmAction={opts =>
                    setConfirmState({
                      open: true,
                      title: opts.title,
                      message: opts.message,
                      okLabel: opts.okLabel,
                      onConfirm: () => {
                        setConfirmState(c => ({ ...c, open: false }));
                        opts.onConfirm();
                      }
                    })
                  }
                />
              )}
              {activeRoute === 'trading_items' && (
                <TradingItemsView
                  state={state}
                  updateState={commitState}
                  onNavigate={handleNavigate}
                  onOpenFinishedGoodsLedger={fgId =>
                    handleOpenFinishedGoodsLedger(fgId, {
                      route: 'trading_items',
                      label: 'Trading Items Inventory',
                      scope: 'trading'
                    })
                  }
                  onQuickItem={code => setQuickPopupItemCode(code)}
                  editingItemCode={editingItemCode}
                  setEditingItemCode={setEditingItemCode}
                  showToast={showToast}
                  onConfirmAction={opts =>
                    setConfirmState({
                      open: true,
                      title: opts.title,
                      message: opts.message,
                      okLabel: opts.okLabel,
                      onConfirm: () => {
                        setConfirmState(c => ({ ...c, open: false }));
                        opts.onConfirm();
                      }
                    })
                  }
                />
              )}
              {activeRoute === 'raw_materials' && (
                <RawMaterialsView
                  state={state}
                  updateState={commitState}
                  onNavigate={handleNavigate}
                  onOpenMaterialLedger={poolId =>
                    handleOpenMaterialLedger(poolId, {
                      route: 'raw_materials',
                      label: 'Raw Material Inventory',
                      scope: 'raw'
                    })
                  }
                  onOpenConsumableAllocation={handleOpenConsumableAllocation}
                  showToast={showToast}
                  mode="raw"
                  onConfirmAction={opts =>
                    setConfirmState({
                      open: true,
                      title: opts.title,
                      message: opts.message,
                      okLabel: opts.okLabel,
                      onConfirm: () => {
                        setConfirmState(c => ({ ...c, open: false }));
                        opts.onConfirm();
                      }
                    })
                  }
                />
              )}
              {activeRoute === 'consumable_inventory' && (
                <ConsumablesInventoryView
                  state={state}
                  updateState={commitState}
                  onNavigate={handleNavigate}
                  onOpenMaterialLedger={poolId =>
                    handleOpenMaterialLedger(poolId, {
                      route: 'consumable_inventory',
                      label: 'Consumable Items Inventory',
                      scope: 'consumables'
                    })
                  }
                  onOpenConsumableAllocation={handleOpenConsumableAllocation}
                  showToast={showToast}
                  onConfirmAction={opts =>
                    setConfirmState({
                      open: true,
                      title: opts.title,
                      message: opts.message,
                      okLabel: opts.okLabel,
                      onConfirm: () => {
                        setConfirmState(c => ({ ...c, open: false }));
                        opts.onConfirm();
                      }
                    })
                  }
                />
              )}
              {activeRoute === 'audit' && (
                <AuditView
                  state={state}
                  updateState={commitState}
                  onNavigate={handleNavigate}
                  onOpenMaterialLedger={poolId =>
                    handleOpenMaterialLedger(poolId, { route: 'audit', label: 'Audit & Reconciliation' })
                  }
                  showToast={showToast}
                />
              )}
              {activeRoute === 'adjustments' && (
                <AdjustmentsView
                  state={state}
                  setState={commitState}
                  onNavigate={handleNavigate}
                  onNotify={showToast}
                  userEmail={authUser?.email || ''}
                />
              )}
              {activeRoute === 'sales' && (
                <SalesView
                  state={state}
                  setState={commitState}
                  onNavigate={handleNavigate}
                  onNotify={showToast}
                  onQuickItem={code => setQuickPopupItemCode(code)}
                />
              )}
              {activeRoute === 'purchases' && (
                <PurchasesView state={state} setState={commitState} onNavigate={handleNavigate} onNotify={showToast} />
              )}
              {activeRoute === 'expenses' && (
                <ExpensesView state={state} setState={commitState} onNavigate={handleNavigate} onNotify={showToast} />
              )}
              {activeRoute === 'payroll' && (
                <PayrollView
                  state={state}
                  setState={commitState}
                  onNotify={showToast}
                  hidePending={pendingWagesOpen}
                />
              )}
              {activeRoute === 'cash_banks' && <CashBanksView state={state} onNotify={showToast} />}
              {activeRoute === 'customers_ledger' && <CustomersLedgerView state={state} onNotify={showToast} />}
              {activeRoute === 'vendors_ledger' && <VendorsLedgerView state={state} onNotify={showToast} />}
              {activeRoute === 'materials_ledger' && (
                <MaterialsLedgerView
                  state={state}
                  selectedPoolId={selectedMaterialPoolId}
                  onSelectPoolId={setSelectedMaterialPoolId}
                  poolScope={materialLedgerReturn?.scope || 'all'}
                  returnLabel={materialLedgerReturn?.label}
                  onBack={
                    materialLedgerReturn
                      ? () => {
                          const ret = materialLedgerReturn;
                          setMaterialLedgerReturn(null);
                          handleNavigate(ret.route, ret.subTab);
                        }
                      : undefined
                  }
                  onNavigate={handleNavigate}
                  onNotify={showToast}
                />
              )}
              {activeRoute === 'finished_goods_ledger' && (
                <FinishedGoodsLedgerView
                  state={state}
                  selectedPoolId={selectedFinishedGoodPoolId}
                  onSelectPoolId={setSelectedFinishedGoodPoolId}
                  poolScope={finishedGoodsLedgerReturn?.scope || 'all'}
                  returnLabel={finishedGoodsLedgerReturn?.label}
                  onBack={
                    finishedGoodsLedgerReturn
                      ? () => {
                          const ret = finishedGoodsLedgerReturn;
                          setFinishedGoodsLedgerReturn(null);
                          handleNavigate(ret.route, ret.subTab);
                        }
                      : undefined
                  }
                  onNavigate={handleNavigate}
                  onNotify={showToast}
                />
              )}
              {activeRoute === 'receipts' && <ReceiptsView state={state} setState={commitState} onNotify={showToast} />}
              {activeRoute === 'payments' && <PaymentsView state={state} setState={commitState} onNotify={showToast} />}
              {activeRoute === 'reports' && <ReportsView state={state} onNotify={showToast} />}
              {activeRoute === 'configurations' && (
                <ConfigurationsView
                  state={state}
                  setState={commitState}
                  subTab={configSubTab}
                  onChangeSubTab={setConfigSubTab}
                  onNotify={showToast}
                  onConfirmAction={opts =>
                    setConfirmState({
                      open: true,
                      title: opts.title,
                      message: opts.message,
                      okLabel: opts.okLabel,
                      onConfirm: () => {
                        setConfirmState(c => ({ ...c, open: false }));
                        opts.onConfirm();
                      }
                    })
                  }
                  onOpenStandardEditor={openStandardEditor}
                  onOpenWizard={() => setWizardMode(true)}
                  onOpenMaterialLedger={poolId => {
                    const isConsumablePool = state.rawMaterials.some(
                      r => r.id === poolId && r.category === 'Consumable'
                    );
                    handleOpenMaterialLedger(poolId, {
                      route: 'configurations',
                      subTab: 'materials',
                      label: 'Materials Config',
                      scope: isConsumablePool ? 'consumables' : 'raw'
                    });
                  }}
                />
              )}
              {activeRoute === 'sheets_backup' && (
                <GoogleSheetsBackupView
                  state={state}
                  userEmail={authUser.email || ''}
                  googleAccessToken={googleAccessToken}
                  sheetsMeta={sheetsMeta}
                  onConnectGoogleSheets={handleConnectGoogleSheets}
                  onClearGoogleToken={handleClearGoogleToken}
                  onSaveSheetsMeta={handleSaveSheetsMeta}
                  onNotify={showToast}
                  onConfirmAction={opts =>
                    setConfirmState({
                      open: true,
                      title: opts.title,
                      message: opts.message,
                      okLabel: opts.okLabel,
                      onConfirm: () => {
                        setConfirmState(c => ({ ...c, open: false }));
                        opts.onConfirm();
                      }
                    })
                  }
                />
              )}
              {activeRoute === 'updates' && (
                <UpdatesView
                  acknowledgedIds={updatesPrefs.acknowledgedIds}
                  closedGuideIds={updatesPrefs.closedGuideIds}
                  activeGuideId={activeGuideId}
                  onAcknowledgeUpdate={handleAcknowledgeUpdate}
                  onAcknowledgeAll={handleAcknowledgeAllUpdates}
                  onToggleInlineGuide={handleToggleInlineGuide}
                  onLaunchScreenGuide={handleLaunchScreenGuide}
                  onJumpToFeature={handleJumpStep}
                />
              )}
            </>
          )}
          </div>
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={id => setToasts(prev => prev.filter(t => t.id !== id))} />

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        okLabel={confirmState.okLabel}
        onConfirm={() => {
          const fn = confirmState.onConfirm;
          setConfirmState(c => ({ ...c, open: false }));
          fn();
        }}
        onCancel={() => setConfirmState(c => ({ ...c, open: false }))}
      />

      <ItemQuickPopup
        state={state}
        item={quickItem}
        onClose={() => setQuickPopupItemCode(null)}
        onEdit={code => {
          const target = state.items.find(i => i.code === code);
          setQuickPopupItemCode(null);
          if (target?.category === 'Trading Item') {
            handleNavigate('trading_items');
            setEditingItemCode(code);
          } else {
            handleNavigate('finished_goods');
            setEditingItemCode(code);
          }
        }}
      />

      <StandardEditorPopup
        open={stdModal.open}
        mode={stdModal.mode}
        initialStd={stdModal.std}
        state={state}
        onClose={() => setStdModal(s => ({ ...s, open: false }))}
        onGoToMaterials={() => {
          setStdModal(s => ({ ...s, open: false }));
          handleNavigate('configurations', 'materials');
        }}
        onSave={handleSaveStandardPopup}
      />

      {bizModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() =>
            !bizModal.saving && setBizModal(m => ({ ...m, open: false, password: '', error: '' }))
          }
        >
          <div
            className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-slate-900 flex items-center justify-center">
                  {bizModal.mode === 'rename' ? (
                    <Lock className="w-4 h-4 text-[#c28e4b]" />
                  ) : (
                    <Building2 className="w-4 h-4 text-[#c28e4b]" />
                  )}
                </div>
                <h3 className="text-sm font-bold text-slate-900">
                  {bizModal.mode === 'create' ? 'Create New Business' : 'Edit Business'}
                </h3>
              </div>
              <button
                type="button"
                disabled={bizModal.saving}
                onClick={() => setBizModal(m => ({ ...m, open: false, password: '', error: '' }))}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={e => void handleSubmitBizModal(e)} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Business Name *
                </label>
                <input
                  type="text"
                  autoFocus
                  maxLength={80}
                  value={bizModal.name}
                  onChange={e => setBizModal(m => ({ ...m, name: e.target.value, error: '' }))}
                  placeholder="e.g. Saleem Industry — Factory 2"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-slatebrand-600 focus:border-slatebrand-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Factory / Unit Label (Optional)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={bizModal.subtitle}
                  onChange={e => setBizModal(m => ({ ...m, subtitle: e.target.value }))}
                  placeholder="e.g. Factory 2, Die-Casting Unit"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-slatebrand-600 focus:border-slatebrand-600"
                />
              </div>

              {bizModal.mode === 'rename' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Security Password *
                  </label>
                  <div className="relative">
                    <input
                      type={bizModal.showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={bizModal.password}
                      onChange={e => setBizModal(m => ({ ...m, password: e.target.value, error: '' }))}
                      placeholder="Enter password to save changes"
                      className="w-full pl-3 pr-9 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-slatebrand-600 focus:border-slatebrand-600"
                    />
                    <button
                      type="button"
                      onClick={() => setBizModal(m => ({ ...m, showPassword: !m.showPassword }))}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      aria-label={bizModal.showPassword ? 'Hide password' : 'Show password'}
                    >
                      {bizModal.showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {bizModal.mode === 'create' && (
                <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bizModal.launchWizard}
                    onChange={e => setBizModal(m => ({ ...m, launchWizard: e.target.checked }))}
                    className="mt-0.5 rounded border-slate-300 text-slatebrand-700 focus:ring-slatebrand-600"
                  />
                  <span className="text-xs text-slate-700">
                    Launch Setup Wizard for the new factory (starts with completely blank, separate accounts).
                  </span>
                </label>
              )}

              {bizModal.error && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {bizModal.error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={bizModal.saving}
                  onClick={() =>
                    setBizModal(m => ({ ...m, open: false, password: '', error: '' }))
                  }
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bizModal.saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg transition disabled:opacity-60"
                >
                  {bizModal.saving
                    ? 'Saving...'
                    : bizModal.mode === 'create'
                      ? 'Create Business'
                      : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteBizModal.open && deleteBizModal.biz && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() =>
            !deleteBizModal.deleting &&
            setDeleteBizModal({
              open: false,
              biz: null,
              password: '',
              showPassword: false,
              deleting: false,
              error: ''
            })
          }
        >
          <div
            className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-600 flex items-center justify-center">
                  <Trash2 className="w-4 h-4 text-white" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">
                  Delete &ldquo;{deleteBizModal.biz.name}&rdquo;
                </h3>
              </div>
              <button
                type="button"
                disabled={deleteBizModal.deleting}
                onClick={() =>
                  setDeleteBizModal({
                    open: false,
                    biz: null,
                    password: '',
                    showPassword: false,
                    deleting: false,
                    error: ''
                  })
                }
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={e => void handleConfirmDeleteBusiness(e)} className="p-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                This permanently removes <strong>{deleteBizModal.biz.name}</strong> and all of its
                separate inventory, invoices, and ledgers. Your other businesses will not be
                affected.
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Security Password *
                </label>
                <div className="relative">
                  <input
                    type={deleteBizModal.showPassword ? 'text' : 'password'}
                    autoFocus
                    autoComplete="current-password"
                    value={deleteBizModal.password}
                    onChange={e =>
                      setDeleteBizModal(m => ({ ...m, password: e.target.value, error: '' }))
                    }
                    placeholder="Enter password to confirm deletion"
                    className="w-full pl-3 pr-9 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:border-rose-500"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteBizModal(m => ({ ...m, showPassword: !m.showPassword }))
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    aria-label={deleteBizModal.showPassword ? 'Hide password' : 'Show password'}
                  >
                    {deleteBizModal.showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {deleteBizModal.error && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {deleteBizModal.error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={deleteBizModal.deleting}
                  onClick={() =>
                    setDeleteBizModal({
                      open: false,
                      biz: null,
                      password: '',
                      showPassword: false,
                      deleting: false,
                      error: ''
                    })
                  }
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deleteBizModal.deleting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition disabled:opacity-60"
                >
                  {deleteBizModal.deleting ? 'Deleting...' : 'Delete Business'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {pwModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() =>
            !pwModal.saving &&
            setPwModal({
              open: false,
              mode: 'setup',
              currentPassword: '',
              newPassword: '',
              confirmPassword: '',
              showPasswords: false,
              saving: false,
              error: '',
              pendingAction: null
            })
          }
        >
          <div
            className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-slate-900 flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4 text-[#c28e4b]" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">
                  {pwModal.mode === 'setup'
                    ? 'Set Business Security Password'
                    : 'Change Business Security Password'}
                </h3>
              </div>
              <button
                type="button"
                disabled={pwModal.saving}
                onClick={() =>
                  setPwModal({
                    open: false,
                    mode: 'setup',
                    currentPassword: '',
                    newPassword: '',
                    confirmPassword: '',
                    showPasswords: false,
                    saving: false,
                    error: '',
                    pendingAction: null
                  })
                }
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={e => void handleSubmitPasswordModal(e)} className="p-5 space-y-4">
              {pwModal.mode === 'setup' && (
                <p className="text-xs text-slate-600 leading-relaxed">
                  Create a password (at least 6 characters). It will be required every time someone
                  edits or deletes a business.
                </p>
              )}

              {pwModal.mode === 'change' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Current Password *
                  </label>
                  <input
                    type={pwModal.showPasswords ? 'text' : 'password'}
                    autoFocus
                    autoComplete="current-password"
                    value={pwModal.currentPassword}
                    onChange={e =>
                      setPwModal(m => ({ ...m, currentPassword: e.target.value, error: '' }))
                    }
                    placeholder="Enter current password"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-slatebrand-600 focus:border-slatebrand-600"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  New Password *
                </label>
                <input
                  type={pwModal.showPasswords ? 'text' : 'password'}
                  autoFocus={pwModal.mode === 'setup'}
                  autoComplete="new-password"
                  maxLength={128}
                  value={pwModal.newPassword}
                  onChange={e =>
                    setPwModal(m => ({ ...m, newPassword: e.target.value, error: '' }))
                  }
                  placeholder="Minimum 6 characters"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-slatebrand-600 focus:border-slatebrand-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Confirm New Password *
                </label>
                <input
                  type={pwModal.showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  maxLength={128}
                  value={pwModal.confirmPassword}
                  onChange={e =>
                    setPwModal(m => ({ ...m, confirmPassword: e.target.value, error: '' }))
                  }
                  placeholder="Re-enter new password"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-slatebrand-600 focus:border-slatebrand-600"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pwModal.showPasswords}
                  onChange={e => setPwModal(m => ({ ...m, showPasswords: e.target.checked }))}
                  className="rounded border-slate-300 text-slatebrand-700 focus:ring-slatebrand-600"
                />
                <span>Show passwords</span>
              </label>

              {pwModal.error && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {pwModal.error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={pwModal.saving}
                  onClick={() =>
                    setPwModal({
                      open: false,
                      mode: 'setup',
                      currentPassword: '',
                      newPassword: '',
                      confirmPassword: '',
                      showPasswords: false,
                      saving: false,
                      error: '',
                      pendingAction: null
                    })
                  }
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pwModal.saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg transition disabled:opacity-60"
                >
                  {pwModal.saving
                    ? 'Saving...'
                    : pwModal.mode === 'setup'
                      ? 'Set Password'
                      : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
