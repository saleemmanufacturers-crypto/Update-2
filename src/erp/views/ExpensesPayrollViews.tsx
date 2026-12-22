import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Droplets,
  Info,
  Lock,
  Pencil,
  Plus,
  PlusCircle,
  Receipt,
  RotateCcw,
  Sliders,
  Trash2,
  Users,
  X,
  Zap
} from 'lucide-react';
import { EmptySetupBanner, ExportButtons, FilterBar, NumericInput } from '../components/SharedUI';
import {
  allocateExpenseToProduction,
  approveCollectivePendingPayroll,
  deleteExpenseEntry,
  dismissCollectivePendingPayroll,
  dismissPendingPayroll,
  postExpenseEntry,
  postManualPayroll,
  updateExpenseEntry,
  updatePayrollEntry
} from '../actions';
import {
  computeExpenseAllocations,
  computeFinancials,
  getBatchMachineHours,
  getDefaultStandard,
  groupPendingPayrollsByOperator,
  isConsumablePool,
  isExpenseAllocatedToProduction,
  isWastageReplacementPool,
  resolveExpenseType,
  type PendingPayrollOperatorGroup
} from '../engine';
import type {
  ConfigSubTab,
  ERPState,
  ExpenseNature,
  ExpenseRecord,
  PayrollRecord,
  RouteId,
  ToastType
} from '../types';
import {
  computePrevMonthSameDay,
  downloadSpreadsheet,
  fmtCurr,
  fmtNum,
  fmtRate,
  matchesDateRange,
  matchesSearch,
  nextId
} from '../utils';

interface ExpensesViewProps {
  state: ERPState;
  setState: React.Dispatch<React.SetStateAction<ERPState>>;
  onNavigate: (route: RouteId, subTab?: ConfigSubTab) => void;
  onNotify: (msg: string, type?: ToastType) => void;
  initialSubTab?: 'general' | 'consumables' | 'wastage' | 'record' | 'allocate';
  preselectedConsumablePoolId?: string;
  preselectedTargetPartyPoolId?: string;
  onConsumeNavigationHandled?: () => void;
  onConfirmAction?: (opts: { title: string; message: string; okLabel?: string; onConfirm: () => void }) => void;
}

const EXPENSE_BASIS_INFO: Array<{ value: string; label: string; hint: string }> = [
  {
    value: 'By Finished Weight (kg)',
    label: 'By Finished Weight (kg)',
    hint: 'Distributes cost proportionally by finished casting weight (standard for utilities & melting overheads).'
  },
  {
    value: 'By Piece Count (pcs)',
    label: 'By Piece Count (pcs)',
    hint: 'Distributes cost equally per piece produced (standard for piece handling & finishing overheads).'
  },
  {
    value: 'By Raw Melted Weight (kg)',
    label: 'By Raw Melted Weight (kg)',
    hint: 'Distributes cost by gross furnace charge weight (standard for furnace consumables & crucibles).'
  },
  {
    value: 'By Machine Hours (Shifts)',
    label: 'By Machine Hours / Shifts',
    hint: ''
  },
  {
    value: 'By Wastage Weight (kg)',
    label: 'By Wastage Weight (kg)',
    hint: 'Distributes wastage expense proportionally by each batch’s actual melting wastage weight (kg) — intended for Party Material batches only.'
  },
  {
    value: 'Equal Per Batch',
    label: 'Equal Per Batch',
    hint: 'Splits cost evenly across every matching production batch (standard for fixed setup overheads).'
  }
];

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  state,
  setState,
  onNavigate,
  onNotify,
  initialSubTab,
  preselectedConsumablePoolId,
  preselectedTargetPartyPoolId,
  onConsumeNavigationHandled,
  onConfirmAction
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const expenseCategories = state.expenseCategories || [];
  const consumablePools = useMemo(
    () => (state.rawMaterials || []).filter(r => isConsumablePool(state, r)),
    [state]
  );
  const wastagePools = useMemo(
    () => (state.rawMaterials || []).filter(r => isWastageReplacementPool(r)),
    [state.rawMaterials]
  );
  const partyRawPools = useMemo(
    () =>
      (state.rawMaterials || []).filter(
        r =>
          r.ownershipType === 'Party Material' &&
          (r.unit || 'KG').toUpperCase() === 'KG' &&
          !isConsumablePool(state, r) &&
          !isWastageReplacementPool(r)
      ),
    [state]
  );
  const mfgItems = useMemo(
    () => (state.items || []).filter(i => i.category !== 'Trading Item'),
    [state.items]
  );
  const defaultStdId = getDefaultStandard(state).id;

  const [showRecordModal, setShowRecordModal] = useState<boolean>(
    Boolean(
      preselectedConsumablePoolId ||
        preselectedTargetPartyPoolId ||
        initialSubTab === 'consumables' ||
        initialSubTab === 'wastage'
    )
  );
  const [showAllocateModal, setShowAllocateModal] = useState<boolean>(
    initialSubTab === 'allocate'
  );

  // Stage 1: Standardized Expense Voucher Form State
  const [expenseType, setExpenseType] = useState<ExpenseNature>(
    initialSubTab === 'wastage' || preselectedTargetPartyPoolId
      ? 'Wastage Expense'
      : preselectedConsumablePoolId || initialSubTab === 'consumables'
        ? 'Consumable Consumption'
        : 'General'
  );
  const firstGeneralCat =
    expenseCategories.find(c => (c.expenseType || 'General') === 'General') || expenseCategories[0];
  const firstUtilityCat =
    expenseCategories.find(c => c.expenseType === 'Utilities') || expenseCategories[0];

  const [date, setDate] = useState(today);
  const [periodFrom, setPeriodFrom] = useState('');
  const [periodTo, setPeriodTo] = useState('');
  const [category, setCategory] = useState(firstGeneralCat?.name || 'Repairs & Maintenance');
  const [useCustomCategory, setUseCustomCategory] = useState(false);
  const [customCategoryName, setCustomCategoryName] = useState('');
  const [machineSection, setMachineSection] = useState(firstGeneralCat?.defaultCostCenter || 'Factory Floor');
  const [useCustomCostCenter, setUseCustomCostCenter] = useState(false);
  const [customCostCenterName, setCustomCostCenterName] = useState('');
  const [accountId, setAccountId] = useState(state.accounts[0]?.id || '');
  const [amount, setAmount] = useState(0);
  const [description, setDescription] = useState('');
  const [nonProdAllocType, setNonProdAllocType] = useState<
    'General Admin (Non-Production)' | 'Direct Selling / Dispatch'
  >('General Admin (Non-Production)');

  // Consumable / Wastage Replacement Issue fields
  const isPoolIssue = expenseType === 'Consumable Consumption' || expenseType === 'Wastage Expense';
  const activePools = expenseType === 'Wastage Expense' ? wastagePools : consumablePools;
  const firstPoolId =
    initialSubTab === 'wastage' ? wastagePools[0]?.id || '' : consumablePools[0]?.id || '';
  const [consumablePoolId, setConsumablePoolId] = useState(preselectedConsumablePoolId || firstPoolId);
  const [targetPartyPoolId, setTargetPartyPoolId] = useState(preselectedTargetPartyPoolId || '');
  const [consumableQty, setConsumableQty] = useState(0);
  const [utilityUnits, setUtilityUnits] = useState(0);

  // Register Filters
  const [filters, setFilters] = useState<Record<string, string>>({
    dateFrom: '',
    dateTo: '',
    expenseType: 'All',
    allocationStatus: 'All',
    category: 'All',
    search: ''
  });

  // Stage 2: Cost Allocation Workbench State
  const [selectedAllocIds, setSelectedAllocIds] = useState<string[]>([]);
  const [allocTypeFilter, setAllocTypeFilter] = useState<'All' | ExpenseNature>('All');
  const [allocFormFrom, setAllocFormFrom] = useState<string>(() => computePrevMonthSameDay(today));
  const [allocFormTo, setAllocFormTo] = useState<string>(today);
  const [allocFormBasis, setAllocFormBasis] = useState<string>('By Finished Weight (kg)');
  const [allocFormStdFilter, setAllocFormStdFilter] = useState<string>('All');
  const [showPreviewBatches, setShowPreviewBatches] = useState(false);
  const [expandedBatchExpId, setExpandedBatchExpId] = useState<string | null>(null);

  // In-place Add / Remove Expense Categories Modal
  const [showManageCategoriesModal, setShowManageCategoriesModal] = useState(false);
  const [manageCatTarget, setManageCatTarget] = useState<'record' | 'edit'>('record');
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<'General' | 'Utilities'>('General');
  const [confirmRemoveCatId, setConfirmRemoveCatId] = useState<string | null>(null);

  // Edit Expense Modal Draft
  const [editExpenseDraft, setEditExpenseDraft] = useState<{
    id: string;
    expenseType: ExpenseNature;
    isAllocatedToProduction: boolean;
    date: string;
    periodFrom: string;
    periodTo: string;
    category: string;
    useCustomCategory: boolean;
    customCategoryName: string;
    allocationType: string;
    allocationBasis: string;
    standardIdFilter: string;
    machineSection: string;
    amount: number;
    accountId: string;
    consumablePoolId: string;
    targetPartyPoolId: string;
    consumableQty: number;
    utilityUnits: number;
    description: string;
  } | null>(null);

  useEffect(() => {
    if (!accountId && state.accounts[0]) setAccountId(state.accounts[0].id);
  }, [state.accounts, accountId]);

  useEffect(() => {
    if (!isPoolIssue) return;
    if (!activePools.some(p => p.id === consumablePoolId)) {
      setConsumablePoolId(activePools[0]?.id || '');
    }
  }, [isPoolIssue, activePools, consumablePoolId]);

  useEffect(() => {
    if (initialSubTab === 'allocate') {
      openAllocationModal();
      onConsumeNavigationHandled?.();
    } else if (initialSubTab === 'wastage' || preselectedTargetPartyPoolId) {
      setShowRecordModal(true);
      setExpenseType('Wastage Expense');
      setConsumablePoolId(preselectedConsumablePoolId || wastagePools[0]?.id || '');
      setTargetPartyPoolId(preselectedTargetPartyPoolId || '');
      setCategory('Wastage Expense');
      setUseCustomCategory(false);
      if (!useCustomCostCenter) setMachineSection('Melting & Die-Casting');
      onConsumeNavigationHandled?.();
    } else if (preselectedConsumablePoolId) {
      setShowRecordModal(true);
      setExpenseType('Consumable Consumption');
      setConsumablePoolId(preselectedConsumablePoolId);
      setCategory('Consumable');
      setUseCustomCategory(false);
      onConsumeNavigationHandled?.();
    } else if (initialSubTab === 'consumables') {
      setShowRecordModal(true);
      setExpenseType('Consumable Consumption');
      setCategory('Consumable');
      setUseCustomCategory(false);
      onConsumeNavigationHandled?.();
    } else if (initialSubTab) {
      onConsumeNavigationHandled?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSubTab, preselectedConsumablePoolId, preselectedTargetPartyPoolId]);

  const costCenterOptions = useMemo(() => {
    return Array.from(
      new Set(
        [
          'Melting & Die-Casting',
          'Factory Floor',
          'Die Casting KDK-150',
          'Tool Room',
          'Factory Premises',
          'Dispatch Logistics',
          'Admin Office',
          'General',
          ...expenseCategories.map(c => c.defaultCostCenter),
          ...state.expenses.map(e => e.machineSection)
        ].filter(Boolean)
      )
    );
  }, [expenseCategories, state.expenses]);

  const allCategoryOptions = useMemo(() => {
    return Array.from(
      new Set(
        [
          ...expenseCategories.filter(c => (c.expenseType || 'General') === expenseType).map(c => c.name),
          ...expenseCategories.map(c => c.name),
          'Consumable',
          category
        ]
          .map(name => (name === 'Consumable Consumption' ? 'Consumable' : name))
          .filter(Boolean)
      )
    );
  }, [expenseCategories, expenseType, category]);

  const openManageCategoriesModal = (target: 'record' | 'edit', currentNature?: ExpenseNature) => {
    setManageCatTarget(target);
    setNewCatName('');
    setNewCatType(currentNature === 'Utilities' ? 'Utilities' : 'General');
    setConfirmRemoveCatId(null);
    setShowManageCategoriesModal(true);
  };

  const handleAddExpenseCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newCatName.trim();
    if (!cleanName) {
      onNotify('Please enter a category name.', 'error');
      return;
    }
    const lower = cleanName.toLowerCase();
    const existsInMaster = expenseCategories.some(c => c.name.trim().toLowerCase() === lower);
    if (
      existsInMaster ||
      lower === 'consumable' ||
      lower === 'consumable consumption' ||
      lower === 'wastage expense'
    ) {
      onNotify(`Category "${cleanName}" already exists.`, 'error');
      return;
    }
    const id = nextId('EXH', expenseCategories);
    const defaultCostCenter = newCatType === 'Utilities' ? 'Melting & Die-Casting' : 'Factory Floor';
    setState(prev => ({
      ...prev,
      expenseCategories: [
        ...(prev.expenseCategories || []),
        {
          id,
          name: cleanName,
          expenseType: newCatType,
          defaultAllocationType: 'General Admin (Non-Production)',
          defaultCostCenter,
          notes: ''
        }
      ]
    }));
    if (manageCatTarget === 'edit') {
      setEditExpenseDraft(prev => (prev ? { ...prev, category: cleanName, useCustomCategory: false } : prev));
    } else {
      setCategory(cleanName);
      setUseCustomCategory(false);
      if (!useCustomCostCenter) setMachineSection(defaultCostCenter);
      if (expenseType !== 'Consumable Consumption' && expenseType !== 'Wastage Expense') {
        setExpenseType(newCatType);
      }
    }
    setNewCatName('');
    onNotify(`Category "${cleanName}" added.`, 'success');
  };

  const handleRemoveExpenseCategory = (cat: (typeof expenseCategories)[number]) => {
    const usedCount = state.expenses.filter(ex => ex.category.toLowerCase() === cat.name.toLowerCase()).length;
    if (usedCount > 0) {
      onNotify(`Cannot remove "${cat.name}" — used in ${usedCount} posted voucher(s).`, 'error');
      setConfirmRemoveCatId(null);
      return;
    }
    const remaining = expenseCategories.filter(c => c.id !== cat.id);
    setState(prev => ({
      ...prev,
      expenseCategories: (prev.expenseCategories || []).filter(c => c.id !== cat.id)
    }));
    const fallbackName = remaining[0]?.name || 'Consumable';
    if (category.toLowerCase() === cat.name.toLowerCase()) {
      setCategory(fallbackName);
    }
    setEditExpenseDraft(prev =>
      prev && prev.category.toLowerCase() === cat.name.toLowerCase() ? { ...prev, category: fallbackName } : prev
    );
    setConfirmRemoveCatId(null);
    onNotify(`Category "${cat.name}" removed.`, 'info');
  };

  const fin = useMemo(() => computeFinancials(state), [state]);
  const allocations = useMemo(() => computeExpenseAllocations(state), [state]);

  const unallocatedExpenses = useMemo(
    () => state.expenses.filter(e => !isExpenseAllocatedToProduction(e)),
    [state.expenses]
  );
  const allocatedExpenses = useMemo(
    () => state.expenses.filter(e => isExpenseAllocatedToProduction(e)),
    [state.expenses]
  );

  // Sync valid selection when unallocated list shrinks
  useEffect(() => {
    const unallocSet = new Set(unallocatedExpenses.map(e => e.id));
    setSelectedAllocIds(prev => prev.filter(id => unallocSet.has(id)));
  }, [unallocatedExpenses]);

  const handleOpenRecordModal = () => {
    setDate(today);
    setPeriodFrom('');
    setPeriodTo('');
    setExpenseType('General');
    setCategory(firstGeneralCat?.name || 'Repairs & Maintenance');
    setUseCustomCategory(false);
    setCustomCategoryName('');
    setMachineSection(firstGeneralCat?.defaultCostCenter || 'Factory Floor');
    setUseCustomCostCenter(false);
    setCustomCostCenterName('');
    setAmount(0);
    setConsumableQty(0);
    setTargetPartyPoolId('');
    setDescription('');
    setNonProdAllocType(
      firstGeneralCat?.defaultAllocationType === 'Direct Selling / Dispatch'
        ? 'Direct Selling / Dispatch'
        : 'General Admin (Non-Production)'
    );
    setShowRecordModal(true);
  };

  const handleSelectExpenseType = (nextType: ExpenseNature) => {
    setExpenseType(nextType);
    if (useCustomCategory) return;
    if (nextType === 'Wastage Expense') {
      setCategory('Wastage Expense');
      if (!useCustomCostCenter) setMachineSection('Melting & Die-Casting');
      if (!wastagePools.some(p => p.id === consumablePoolId)) {
        setConsumablePoolId(wastagePools[0]?.id || '');
      }
      return;
    }
    if (nextType === 'Consumable Consumption') {
      setCategory('Consumable');
      if (!useCustomCostCenter) setMachineSection('Melting & Die-Casting');
      if (!consumablePools.some(p => p.id === consumablePoolId)) {
        setConsumablePoolId(consumablePools[0]?.id || '');
      }
      return;
    }
    if (nextType === 'Utilities') {
      const cat = firstUtilityCat || expenseCategories[0];
      if (cat) {
        setCategory(cat.name);
        if (!useCustomCostCenter) setMachineSection(cat.defaultCostCenter || 'Melting & Die-Casting');
      }
      return;
    }
    const cat = firstGeneralCat || expenseCategories[0];
    if (cat) {
      setCategory(cat.name);
      if (!useCustomCostCenter) setMachineSection(cat.defaultCostCenter || 'Factory Floor');
      setNonProdAllocType(
        cat.defaultAllocationType === 'Direct Selling / Dispatch'
          ? 'Direct Selling / Dispatch'
          : 'General Admin (Non-Production)'
      );
    }
  };

  const selectedConsumablePool = useMemo(
    () => activePools.find(p => p.id === consumablePoolId) || null,
    [activePools, consumablePoolId]
  );

  const computedConsumableAmount = useMemo(() => {
    if (!selectedConsumablePool) return 0;
    const rate = Number(selectedConsumablePool.avgRate) || 0;
    return Number(((Number(consumableQty) || 0) * rate).toFixed(2));
  }, [selectedConsumablePool, consumableQty]);

  const computeBatchPreview = (from: string, to: string, stdFilter: string, basis: string, expAmount: number) => {
    const batches = (state.productions || [])
      .filter(p => matchesDateRange(p.date, from, to))
      .filter(p => {
        if (!stdFilter || stdFilter === 'All') return true;
        return p.itemCode === stdFilter || (p.standardId || defaultStdId) === stdFilter;
      });
    const wtKg = batches.reduce((s, p) => s + (Number(p.finishedWeightKg) || 0), 0);
    const rawKg = batches.reduce((s, p) => s + (Number(p.rawUsedKg) || 0), 0);
    const wasteKg = batches.reduce((s, p) => s + Math.max(0, Number(p.wastageKg) || 0), 0);
    const machineHrs = batches.reduce((s, p) => s + getBatchMachineHours(state, p), 0);
    const missingShiftSet = new Set<string>();
    batches.forEach(p => {
      if (getBatchMachineHours(state, p) <= 0) missingShiftSet.add(p.itemName || p.itemCode);
    });
    const missingShiftItems = Array.from(missingShiftSet);
    const pcs = batches.reduce((s, p) => s + (Number(p.qtyProduced) || 0), 0);
    const denom =
      basis === 'By Wastage Weight (kg)'
        ? wasteKg
        : basis === 'By Machine Hours (Shifts)'
          ? machineHrs
          : basis === 'By Piece Count (pcs)'
            ? pcs
            : basis === 'Equal Per Batch'
              ? batches.length
              : basis === 'By Raw Melted Weight (kg)'
                ? rawKg
                : wtKg;
    const shares =
      denom > 0
        ? batches.map(p => {
            const mHrs = getBatchMachineHours(state, p);
            const metric =
              basis === 'By Wastage Weight (kg)'
                ? Math.max(0, Number(p.wastageKg) || 0)
                : basis === 'By Machine Hours (Shifts)'
                  ? mHrs
                  : basis === 'By Piece Count (pcs)'
                    ? Number(p.qtyProduced) || 0
                    : basis === 'Equal Per Batch'
                      ? 1
                      : basis === 'By Raw Melted Weight (kg)'
                        ? Number(p.rawUsedKg) || 0
                        : Number(p.finishedWeightKg) || 0;
            const share = metric / denom;
            const allocatedRs = expAmount * share;
            const qty = Number(p.qtyProduced) || 0;
            return {
              batchId: p.id,
              date: p.date,
              itemName: p.itemName,
              qtyProduced: qty,
              finishedWeightKg: Number(p.finishedWeightKg) || 0,
              wastageKg: Math.max(0, Number(p.wastageKg) || 0),
              machineHours: mHrs,
              sharePct: share * 100,
              allocatedRs,
              perPc: qty > 0 ? allocatedRs / qty : 0
            };
          })
        : [];
    const basisKg =
      basis === 'By Wastage Weight (kg)'
        ? wasteKg
        : basis === 'By Raw Melted Weight (kg)'
          ? rawKg
          : wtKg;
    return {
      batches,
      wtKg,
      rawKg,
      wasteKg,
      machineHrs,
      missingShiftItems,
      pcs,
      denom,
      ratePerKg: basisKg > 0 ? expAmount / basisKg : 0,
      ratePerPc: pcs > 0 ? expAmount / pcs : 0,
      ratePerMachineHr: machineHrs > 0 ? expAmount / machineHrs : 0,
      ratePerBatch: batches.length > 0 ? expAmount / batches.length : 0,
      shares
    };
  };

  const applyPeriodPreset = (preset: 'last30' | 'thisMonth' | 'lastMonth' | 'allBatches') => {
    const refDate = today;
    if (preset === 'last30') {
      setAllocFormFrom(computePrevMonthSameDay(refDate));
      setAllocFormTo(refDate);
      return;
    }
    if (preset === 'thisMonth') {
      setAllocFormFrom(`${refDate.slice(0, 7)}-01`);
      setAllocFormTo(refDate);
      return;
    }
    if (preset === 'lastMonth') {
      const [y, m] = refDate.split('-').map(Number);
      const prevMonthEnd = new Date(y, m - 1, 0);
      const pmY = prevMonthEnd.getFullYear();
      const pmM = String(prevMonthEnd.getMonth() + 1).padStart(2, '0');
      const pmD = String(prevMonthEnd.getDate()).padStart(2, '0');
      setAllocFormFrom(`${pmY}-${pmM}-01`);
      setAllocFormTo(`${pmY}-${pmM}-${pmD}`);
      return;
    }
    const dates = (state.productions || []).map(p => p.date).filter(Boolean).sort();
    if (dates.length > 0) {
      setAllocFormFrom(dates[0]);
      setAllocFormTo(dates[dates.length - 1]);
    } else {
      setAllocFormFrom(computePrevMonthSameDay(refDate));
      setAllocFormTo(refDate);
    }
  };

  const openAllocationModal = (focusExpense?: ExpenseRecord) => {
    const prodDates = (state.productions || []).map(p => p.date).filter(Boolean).sort();
    const resolveSmartPeriod = (preferredFrom: string, preferredTo: string, stdFilter: string) => {
      const hasMatches = (from: string, to: string) =>
        (state.productions || [])
          .filter(p => matchesDateRange(p.date, from, to))
          .some(p => !stdFilter || stdFilter === 'All' || p.itemCode === stdFilter || (p.standardId || defaultStdId) === stdFilter);
      if (hasMatches(preferredFrom, preferredTo) || prodDates.length === 0) {
        return { from: preferredFrom, to: preferredTo };
      }
      return { from: prodDates[0], to: prodDates[prodDates.length - 1] };
    };

    if (focusExpense && !isExpenseAllocatedToProduction(focusExpense)) {
      const stdFilter = focusExpense.standardIdFilter || 'All';
      const smart = resolveSmartPeriod(
        focusExpense.periodFrom || computePrevMonthSameDay(focusExpense.date),
        focusExpense.periodTo || focusExpense.date,
        stdFilter
      );
      setSelectedAllocIds([focusExpense.id]);
      setAllocFormFrom(smart.from);
      setAllocFormTo(smart.to);
      setAllocFormBasis(
        focusExpense.allocationBasis && focusExpense.allocationBasis !== 'Direct P&L Charge'
          ? focusExpense.allocationBasis
          : resolveExpenseType(focusExpense) === 'Wastage Expense'
            ? 'By Wastage Weight (kg)'
            : resolveExpenseType(focusExpense) === 'Utilities'
              ? 'By Machine Hours (Shifts)'
              : 'By Finished Weight (kg)'
      );
      setAllocFormStdFilter(stdFilter);
    } else if (focusExpense && isExpenseAllocatedToProduction(focusExpense)) {
      openEditModal(focusExpense);
      return;
    } else {
      const defaultProductionIds = unallocatedExpenses
        .filter(e => {
          const t = resolveExpenseType(e);
          const isSellingOrOffice =
            e.allocationType === 'Direct Selling / Dispatch' ||
            (e.category || '').toLowerCase().includes('office') ||
            (e.category || '').toLowerCase().includes('admin');
          return (
            t === 'Utilities' ||
            t === 'Consumable Consumption' ||
            t === 'Wastage Expense' ||
            !isSellingOrOffice
          );
        })
        .map(e => e.id);
      setSelectedAllocIds(
        defaultProductionIds.length > 0 ? defaultProductionIds : unallocatedExpenses.map(e => e.id)
      );
      const anchorDate = unallocatedExpenses[0]?.date || today;
      const smart = resolveSmartPeriod(computePrevMonthSameDay(anchorDate), anchorDate, 'All');
      setAllocFormFrom(smart.from);
      setAllocFormTo(smart.to);
      setAllocFormBasis('By Finished Weight (kg)');
      setAllocFormStdFilter('All');
    }
    setAllocTypeFilter('All');
    setShowPreviewBatches(false);
    setShowAllocateModal(true);
  };

  const visibleUnallocatedQueue = useMemo(() => {
    if (allocTypeFilter === 'All') return unallocatedExpenses;
    return unallocatedExpenses.filter(e => resolveExpenseType(e) === allocTypeFilter);
  }, [unallocatedExpenses, allocTypeFilter]);

  const selectedUnallocPoolAmount = useMemo(() => {
    const selectedSet = new Set(selectedAllocIds);
    return unallocatedExpenses
      .filter(e => selectedSet.has(e.id))
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  }, [unallocatedExpenses, selectedAllocIds]);

  const absorptionPreview = useMemo(
    () =>
      computeBatchPreview(
        allocFormFrom,
        allocFormTo,
        allocFormStdFilter,
        allocFormBasis,
        selectedUnallocPoolAmount
      ),
    [allocFormFrom, allocFormTo, allocFormStdFilter, allocFormBasis, selectedUnallocPoolAmount, state.productions, state.items]
  );

  const handleSaveNewExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedCategory = (useCustomCategory ? customCategoryName : category).trim();
    if (!resolvedCategory) {
      onNotify('Please select or enter an Expense Category.', 'error');
      return;
    }
    const resolvedCostCenter = (useCustomCostCenter ? customCostCenterName : machineSection).trim() || 'Factory Floor';

    let errMsg = '';
    let createdExpId = '';
    let postedAmt = 0;

    setState(prev => {
      const res = postExpenseEntry(prev, {
        date,
        periodFrom,
        periodTo,
        expenseType,
        isAllocatedToProduction: false,
        category: resolvedCategory,
        description,
        allocationType: nonProdAllocType,
        allocationBasis: 'Direct P&L Charge',
        standardIdFilter: 'All',
        machineSection: resolvedCostCenter,
        amount: isPoolIssue ? computedConsumableAmount : amount,
        accountId: isPoolIssue ? '' : accountId,
        consumablePoolId: isPoolIssue ? consumablePoolId : undefined,
        consumableQty: isPoolIssue ? consumableQty : undefined,
        targetPartyPoolId: expenseType === 'Wastage Expense' && targetPartyPoolId ? targetPartyPoolId : undefined,
        utilityUnits: expenseType === 'Utilities' && utilityUnits > 0 ? utilityUnits : undefined,
        utilityUnitLabel: expenseType === 'Utilities' && utilityUnits > 0 ? 'kWh' : undefined
      });
      if (!res.ok) {
        errMsg = res.error;
        return prev;
      }
      createdExpId = res.expId;
      postedAmt = res.amount;
      return res.state;
    });

    if (errMsg) {
      onNotify(errMsg, 'error');
      return;
    }

    onNotify(
      `Voucher ${createdExpId} saved (${resolvedCategory} · ${fmtCurr(postedAmt)}). Recorded in Net Profit as Unallocated.`,
      'success'
    );
    setShowRecordModal(false);
    setPeriodFrom('');
    setPeriodTo('');
    setDescription('');
    setAmount(0);
    setConsumableQty(0);
    setTargetPartyPoolId('');
    setUtilityUnits(0);
    setUseCustomCategory(false);
    setCustomCategoryName('');
    setUseCustomCostCenter(false);
    setCustomCostCenterName('');
  };

  const handleExecuteAllocationRun = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedAllocIds.length === 0) {
      onNotify('Please select at least one unallocated expense voucher to allocate.', 'error');
      return;
    }
    if (!allocFormFrom || !allocFormTo || allocFormFrom > allocFormTo) {
      onNotify('Please select a valid Production Period Start and End date.', 'error');
      return;
    }
    if (absorptionPreview.batches.length === 0 || absorptionPreview.denom <= 0) {
      onNotify(
        'No matching production batches found in this period and scope. Adjust Period Start/End or click "All Batches".',
        'error'
      );
      return;
    }

    let errMsg = '';
    const count = selectedAllocIds.length;
    const totalAmt = selectedUnallocPoolAmount;
    const selectedSet = new Set(selectedAllocIds);

    setState(prev => {
      let current = prev;
      for (const ex of prev.expenses) {
        if (!selectedSet.has(ex.id)) continue;
        const res = allocateExpenseToProduction(current, {
          id: ex.id,
          isAllocatedToProduction: true,
          periodFrom: allocFormFrom,
          periodTo: allocFormTo,
          allocationBasis: allocFormBasis,
          standardIdFilter: allocFormStdFilter
        });
        if (!res.ok) {
          errMsg = res.error;
          return prev;
        }
        current = res.state;
      }
      return current;
    });

    if (errMsg) {
      onNotify(errMsg, 'error');
      return;
    }

    setSelectedAllocIds([]);
    setShowAllocateModal(false);
    onNotify(
      `Allocated ${count} voucher(s) totaling ${fmtCurr(totalAmt)} across ${absorptionPreview.batches.length} batch(es). Net Profit remains unchanged.`,
      'success'
    );
  };

  const handleUnallocateExpense = (ex: ExpenseRecord) => {
    let errMsg = '';
    setState(prev => {
      const res = allocateExpenseToProduction(prev, {
        id: ex.id,
        isAllocatedToProduction: false,
        nonProdAllocationType: 'General Admin (Non-Production)'
      });
      if (!res.ok) {
        errMsg = res.error;
        return prev;
      }
      return res.state;
    });
    if (errMsg) {
      onNotify(errMsg, 'error');
      return;
    }
    onNotify(`Reversed allocation for ${ex.id}. Voucher moved back to Unallocated (Net Profit unchanged).`, 'info');
  };

  const handleDeleteExpense = (ex: ExpenseRecord) => {
    const runDelete = () => {
      let errMsg = '';
      setState(prev => {
        const res = deleteExpenseEntry(prev, ex.id, {
          reason: 'Deleted from Expense Voucher Register',
          deletedBy: 'Operator'
        });
        if (!res.ok) {
          errMsg = res.error;
          return prev;
        }
        return res.state;
      });
      if (errMsg) {
        onNotify(errMsg, 'error');
        return;
      }
      onNotify(`Deleted expense voucher ${ex.id} (${fmtCurr(ex.amount)}).`, 'info');
    };

    if (onConfirmAction) {
      onConfirmAction({
        title: `Delete Expense Voucher ${ex.id}?`,
        message: `Remove ${ex.id} (${ex.category} · ${fmtCurr(ex.amount)})?${
          (resolveExpenseType(ex) === 'Consumable Consumption' ||
            resolveExpenseType(ex) === 'Wastage Expense') &&
          ex.consumablePoolName
            ? ` This will also restore +${fmtNum(ex.consumableQty || 0, 2)} ${ex.consumableUnit || 'Units'} back to ${ex.consumablePoolName}${
                resolveExpenseType(ex) === 'Wastage Expense' && ex.targetPartyPoolName
                  ? ` and subtract ${fmtNum(ex.consumableQty || 0, 2)} ${ex.consumableUnit || 'KG'} from ${ex.targetPartyPoolName}`
                  : ''
              }.`
            : ''
        }`,
        okLabel: 'Delete Voucher',
        onConfirm: runDelete
      });
    } else {
      runDelete();
    }
  };

  const filteredExpenses = useMemo(() => {
    return state.expenses.filter(ex => {
      const type = resolveExpenseType(ex);
      const isAllocated = isExpenseAllocatedToProduction(ex);
      if (!matchesDateRange(ex.date, filters.dateFrom, filters.dateTo)) return false;
      if (
        filters.expenseType !== 'All' &&
        (filters.expenseType === 'Consumable'
          ? type !== 'Consumable Consumption'
          : type !== filters.expenseType)
      ) {
        return false;
      }
      if (filters.allocationStatus === 'Allocated' && !isAllocated) return false;
      if (filters.allocationStatus === 'Unallocated' && isAllocated) return false;
      if (
        filters.category !== 'All' &&
        (filters.category === 'Consumable'
          ? ex.category !== 'Consumable' && ex.category !== 'Consumable Consumption'
          : ex.category !== filters.category)
      ) {
        return false;
      }
      return matchesSearch(filters.search, [
        ex.id,
        type,
        ex.category,
        ex.description,
        ex.machineSection,
        ex.consumablePoolName || '',
        ex.targetPartyPoolName || ''
      ]);
    });
  }, [state.expenses, filters]);

  const accountNameById = useMemo(
    () => new Map(state.accounts.map(a => [a.id, a.name])),
    [state.accounts]
  );

  const handleExport = (format: 'xls' | 'csv') => {
    downloadSpreadsheet(
      'FoundryCast_Expenses_Register',
      'Expense Voucher Register',
      [
        'Voucher ID',
        'Date',
        'Expense Nature',
        'Category',
        'Cost Center',
        'Source Account / Pool',
        'Consumable Qty',
        'Unit',
        'Amount (Rs.)',
        'Costing Status',
        'Period From',
        'Period To',
        'Driver',
        'Batches',
        'Description'
      ],
      filteredExpenses.map(ex => {
        const type = resolveExpenseType(ex);
        const allocated = isExpenseAllocatedToProduction(ex);
        const info = allocations.byExpenseId[ex.id];
        const sourceName =
          type === 'Wastage Expense'
            ? `${ex.consumablePoolName || 'Wastage Replacement Pool'}${
                ex.targetPartyPoolName ? ` → ${ex.targetPartyPoolName}` : ''
              }`
            : type === 'Consumable Consumption'
              ? ex.consumablePoolName || 'Consumable Inventory'
              : accountNameById.get(ex.accountId) || ex.accountId || 'Cash/Bank';
        return [
          ex.id,
          ex.date,
          type === 'Consumable Consumption' ? 'Consumable' : type,
          ex.category === 'Consumable Consumption' ? 'Consumable' : ex.category,
          ex.machineSection,
          sourceName,
          ex.consumableQty || ex.utilityUnits || '',
          ex.consumableUnit || ex.utilityUnitLabel || '',
          ex.amount,
          allocated ? 'Allocated to Production' : 'Unallocated',
          allocated ? ex.periodFrom || ex.date : '',
          allocated ? ex.periodTo || ex.date : '',
          allocated ? ex.allocationBasis || 'By Finished Weight (kg)' : '',
          info?.batchCount || 0,
          ex.description
        ];
      }),
      format,
      msg => onNotify(msg, 'success')
    );
  };

  const renderTypeBadge = (type: ExpenseNature) => {
    if (type === 'Utilities') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200">
          <Zap className="w-3 h-3" />
          Utilities
        </span>
      );
    }
    if (type === 'Wastage Expense') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-800 border border-rose-200">
          <RotateCcw className="w-3 h-3" />
          Wastage Expense
        </span>
      );
    }
    if (type === 'Consumable Consumption') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
          <Droplets className="w-3 h-3" />
          Consumable
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
        <Receipt className="w-3 h-3" />
        General
      </span>
    );
  };

  const openEditModal = (ex: ExpenseRecord) => {
    const expType = resolveExpenseType(ex);
    const allocated = isExpenseAllocatedToProduction(ex);
    setEditExpenseDraft({
      id: ex.id,
      expenseType: expType,
      isAllocatedToProduction: allocated,
      date: ex.date,
      periodFrom: ex.periodFrom || '',
      periodTo: ex.periodTo || '',
      category:
        expType === 'Wastage Expense'
          ? 'Wastage Expense'
          : ex.category === 'Consumable Consumption'
            ? 'Consumable'
            : ex.category,
      useCustomCategory: false,
      customCategoryName:
        expType === 'Wastage Expense'
          ? 'Wastage Expense'
          : ex.category === 'Consumable Consumption'
            ? 'Consumable'
            : ex.category,
      allocationType: ex.allocationType,
      allocationBasis:
        ex.allocationBasis && ex.allocationBasis !== 'Direct P&L Charge'
          ? ex.allocationBasis
          : expType === 'Wastage Expense'
            ? 'By Wastage Weight (kg)'
            : 'By Finished Weight (kg)',
      standardIdFilter: ex.standardIdFilter || 'All',
      machineSection: ex.machineSection || 'Factory Floor',
      amount: Number(ex.amount) || 0,
      accountId: ex.accountId || state.accounts[0]?.id || '',
      consumablePoolId:
        ex.consumablePoolId ||
        (expType === 'Wastage Expense' ? wastagePools[0]?.id : consumablePools[0]?.id) ||
        '',
      targetPartyPoolId: ex.targetPartyPoolId || '',
      consumableQty: Number(ex.consumableQty) || 0,
      utilityUnits: Number(ex.utilityUnits) || 0,
      description: ex.description || ''
    });
  };

  const toggleSelectedAllocId = (id: string) => {
    setSelectedAllocIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const activeDriverHint =
    EXPENSE_BASIS_INFO.find(b => b.value === allocFormBasis)?.hint || '';

  return (
    <div className="space-y-6">
      {/* DEFAULT VIEW: CLEAN ENTERPRISE VOUCHER REGISTER */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Recorded Expense Voucher Register</h2>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mt-0.5">
              <span>
                <strong className="text-slate-800">{state.expenses.length}</strong> voucher
                {state.expenses.length === 1 ? '' : 's'} ({fmtCurr(fin.totalRecordedExpenses)})
              </span>
              <span>·</span>
              <span className={unallocatedExpenses.length > 0 ? 'font-semibold text-amber-700' : 'font-semibold text-emerald-700'}>
                {unallocatedExpenses.length} unallocated ({fmtCurr(fin.unallocatedExpensesTotal)})
              </span>
              <span>·</span>
              <span>
                <strong className="text-emerald-700">{allocatedExpenses.length}</strong> allocated ({fmtCurr(fin.allocatedExpensesTotal)})
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenRecordModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Record Expense</span>
            </button>
            <button
              type="button"
              onClick={() => openAllocationModal()}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg shadow-xs transition whitespace-nowrap ${
                unallocatedExpenses.length > 0
                  ? 'text-white bg-emerald-700 hover:bg-emerald-800'
                  : 'text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>
                Allocate Unallocated Expenses
                {unallocatedExpenses.length > 0 ? ` (${unallocatedExpenses.length})` : ''}
              </span>
            </button>
            <ExportButtons onExport={handleExport} />
          </div>
        </div>

        <FilterBar
          filterState={filters}
          onChange={(f, v) => setFilters(prev => ({ ...prev, [f]: v }))}
          onReset={() =>
            setFilters({
              dateFrom: '',
              dateTo: '',
              expenseType: 'All',
              allocationStatus: 'All',
              category: 'All',
              search: ''
            })
          }
          selects={[
            {
              field: 'expenseType',
              label: 'Nature',
              options: ['All', 'General', 'Utilities', 'Consumable', 'Wastage Expense']
            },
            {
              field: 'allocationStatus',
              label: 'Costing Status',
              options: ['All', 'Unallocated', 'Allocated']
            },
            {
              field: 'category',
              label: 'Category',
              options: [
                'All',
                ...Array.from(
                  new Set(
                    [...expenseCategories.map(c => c.name), ...state.expenses.map(e => e.category)].map(name =>
                      name === 'Consumable Consumption' ? 'Consumable' : name
                    )
                  )
                )
              ]
            }
          ]}
          searchPlaceholder="Search voucher ID, category, cost center, account, ref..."
          totalCount={state.expenses.length}
          filteredCount={filteredExpenses.length}
        />

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Voucher &amp; Date</th>
                <th className="px-4 py-3 font-semibold">Nature &amp; Credit Source</th>
                <th className="px-4 py-3 font-semibold">Expense Category &amp; Cost Center</th>
                <th className="px-4 py-3 font-semibold">Costing Status</th>
                <th className="px-4 py-3 font-semibold text-right">Amount</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    {state.expenses.length === 0
                      ? 'No expense vouchers recorded yet. Click "Record Expense" to record your first voucher.'
                      : 'No expense vouchers match your filters.'}
                  </td>
                </tr>
              ) : (
                filteredExpenses.map(ex => {
                  const type = resolveExpenseType(ex);
                  const isAllocated = isExpenseAllocatedToProduction(ex);
                  const info = allocations.byExpenseId[ex.id];
                  const isExp = expandedBatchExpId === ex.id;
                  const sourceLabel =
                    type === 'Wastage Expense'
                      ? ex.consumablePoolName || 'Wastage Replacement Pool'
                      : type === 'Consumable Consumption'
                        ? ex.consumablePoolName || 'Consumable Inventory'
                        : accountNameById.get(ex.accountId) || ex.accountId || 'Cash / Bank';
                  return (
                    <React.Fragment key={ex.id}>
                      <tr className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-mono font-bold text-slatebrand-700">{ex.id}</div>
                          <div className="text-[11px] text-slate-500">{ex.date}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div>{renderTypeBadge(type)}</div>
                          <div className="text-[11px] text-slate-500 mt-1">
                            {type === 'Wastage Expense' ? (
                              <>
                                {sourceLabel}: {fmtNum(ex.consumableQty || 0, 2)} {ex.consumableUnit || 'KG'}
                                {ex.targetPartyPoolName && (
                                  <span className="block text-emerald-700 font-medium">
                                    → Topped up: {ex.targetPartyPoolName}
                                  </span>
                                )}
                              </>
                            ) : type === 'Consumable Consumption'
                              ? `${sourceLabel}: ${fmtNum(ex.consumableQty || 0, 2)} ${ex.consumableUnit || 'Ltr'}`
                              : type === 'Utilities' && Number(ex.utilityUnits) > 0
                                ? `${fmtNum(ex.utilityUnits || 0, 1)} ${ex.utilityUnitLabel || 'kWh'} · Rs. ${fmtNum(ex.amount / (Number(ex.utilityUnits) || 1), 2)}/${ex.utilityUnitLabel || 'kWh'}`
                                : `Paid: ${sourceLabel}`}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">
                            {ex.category === 'Consumable Consumption' ? 'Consumable' : ex.category}
                          </div>
                          <div className="text-[11px] text-slate-600">{ex.description}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">Cost Center: {ex.machineSection}</div>
                        </td>
                        <td className="px-4 py-3">
                          {isAllocated ? (
                            <div>
                              <button
                                type="button"
                                onClick={() => setExpandedBatchExpId(isExp ? null : ex.id)}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold transition ${
                                  info?.status === 'Allocated'
                                    ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                    : 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                                }`}
                                title="Click to inspect batch allocation breakdown"
                              >
                                <span>
                                  {info?.status === 'Allocated'
                                    ? `Allocated (${info.batchCount} batch${info.batchCount === 1 ? '' : 'es'})`
                                    : info?.status || 'Pending Batches'}
                                </span>
                                {info && info.batchShares.length > 0 && (
                                  <span>{isExp ? '▲' : '▼'}</span>
                                )}
                              </button>
                              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                                {info?.periodFrom} → {info?.periodTo} · {info?.basis}
                              </div>
                            </div>
                          ) : (
                            <div>
                              <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                Unallocated
                              </span>
                              {ex.periodFrom && ex.periodTo ? (
                                <div className="text-[11px] font-mono text-indigo-700 mt-0.5">
                                  {ex.periodFrom} → {ex.periodTo} · Prorates in P&amp;L
                                </div>
                              ) : (
                                <div className="text-[11px] text-slate-400 mt-0.5">In P&amp;L · Ready for costing</div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                          {fmtCurr(ex.amount)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                          {isAllocated ? (
                            <button
                              type="button"
                              onClick={() => handleUnallocateExpense(ex)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md"
                              title="Reverse allocation back to Unallocated"
                            >
                              Reverse
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openAllocationModal(ex)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md"
                            >
                              <Sliders className="w-3 h-3" />
                              <span>Allocate</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(ex)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slatebrand-700 bg-slatebrand-50 hover:bg-slatebrand-100 border border-slatebrand-200 rounded-md"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(ex)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md"
                            title="Delete Voucher"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>

                      {isExp && info && info.batchShares.length > 0 && (() => {
                        const hasQty = Boolean(info.totalConsumableQty && info.totalConsumableQty > 0);
                        const qtyUnit = info.consumableUnit || ex.consumableUnit || 'Ltr';
                        const hasUtilityUnits = Boolean(info.totalUtilityUnits && info.totalUtilityUnits > 0);
                        const utilUnit = info.utilityUnitLabel || ex.utilityUnitLabel || 'kWh';
                        const isRawBasis = info.basis === 'By Raw Melted Weight (kg)';
                        const isWastageBasis = info.basis === 'By Wastage Weight (kg)';
                        const isMachineHrBasis = info.basis === 'By Machine Hours (Shifts)';
                        const formatAllocQty = (val: number | undefined, unit: string) => {
                          if (val === undefined || !Number.isFinite(val)) return '—';
                          const abs = Math.abs(val);
                          const isPiece = unit.toLowerCase() === 'pcs' || unit.toLowerCase() === 'pc';
                          const decimals = abs > 0 && abs < 0.01 ? 4 : isPiece || abs < 1 ? 3 : 2;
                          return `${fmtNum(val, decimals)} ${unit}`;
                        };
                        const sumAllocatedRs = info.batchShares.reduce((s, b) => s + (Number(b.allocatedRs) || 0), 0);
                        const sumAllocatedQty = hasQty
                          ? info.batchShares.reduce((s, b) => s + (Number(b.allocatedQty) || 0), 0)
                          : 0;
                        const sumAllocatedUtilUnits = hasUtilityUnits
                          ? info.batchShares.reduce((s, b) => s + (Number(b.allocatedUtilityUnits) || 0), 0)
                          : 0;
                        return (
                          <tr className="bg-slate-50/80">
                            <td colSpan={6} className="px-6 py-3">
                              <div className="space-y-2 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="font-semibold text-slate-800">
                                    Batch Distribution for {ex.id}
                                    {hasQty && (
                                      <span className="text-amber-800">
                                        {' '}· {info.consumablePoolName || ex.consumablePoolName}:{' '}
                                        {formatAllocQty(info.totalConsumableQty, qtyUnit)}
                                      </span>
                                    )}
                                    {hasUtilityUnits && (
                                      <span className="text-indigo-800">
                                        {' '}· {fmtNum(info.totalUtilityUnits || 0, 1)} {utilUnit}
                                        {info.utilityRatePerUnit !== undefined && (
                                          <> (Rs. {fmtNum(info.utilityRatePerUnit, 2)}/{utilUnit})</>
                                        )}
                                      </span>
                                    )}{' '}
                                    ({info.basis} ·{' '}
                                    {info.basis === 'Equal Per Batch'
                                      ? `${fmtCurr(info.batchCount > 0 ? ex.amount / info.batchCount : 0)}/batch`
                                      : isMachineHrBasis
                                        ? `${fmtCurr(info.ratePerMachineHr)}/mach. hr (${fmtNum(info.totalMachineHours, 1)} hrs)`
                                        : `${fmtCurr(info.ratePerKg)}/${isWastageBasis ? 'waste kg' : isRawBasis ? 'raw kg' : 'kg'}`}{' '}
                                    · Rs. {fmtNum(info.ratePerPc, 2)}/pc
                                    {hasQty && info.qtyPerKg !== undefined && info.basis !== 'Equal Per Batch' && !isMachineHrBasis && (
                                      <> · {fmtNum(info.qtyPerKg, info.qtyPerKg < 0.01 ? 4 : 3)} {qtyUnit}/{isWastageBasis ? 'waste kg' : isRawBasis ? 'raw kg' : 'kg'}</>
                                    )}
                                    {hasUtilityUnits && info.utilityUnitsPerHr !== undefined && isMachineHrBasis && (
                                      <> · {fmtNum(info.utilityUnitsPerHr, 2)} {utilUnit}/hr</>
                                    )}
                                    )
                                  </div>
                                </div>
                                <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                                  <table className="w-full text-xs text-left">
                                    <thead className="bg-slate-100 text-slate-600 border-b border-slate-200">
                                      <tr>
                                        <th className="px-3 py-2 font-semibold">Batch Ref</th>
                                        <th className="px-3 py-2 font-semibold">Date</th>
                                        <th className="px-3 py-2 font-semibold">Item</th>
                                        <th className="px-3 py-2 font-semibold text-right">Qty (Pcs)</th>
                                        <th className="px-3 py-2 font-semibold text-right">
                                          {isMachineHrBasis
                                            ? 'Machine Hrs'
                                            : isWastageBasis
                                              ? 'Wastage Wt (kg)'
                                              : isRawBasis
                                                ? 'Raw Wt (kg)'
                                                : 'Finished Wt (kg)'}
                                        </th>
                                        <th className="px-3 py-2 font-semibold text-right">Share %</th>
                                        {(hasQty || hasUtilityUnits) && (
                                          <th className="px-3 py-2 font-semibold text-right">
                                            {hasQty ? `Qty Used (${qtyUnit})` : `Units (${utilUnit})`}
                                          </th>
                                        )}
                                        <th className="px-3 py-2 font-semibold text-right">Allocated (Rs.)</th>
                                        <th className="px-3 py-2 font-semibold text-right">Cost / Pc</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {info.batchShares.map(b => (
                                        <tr key={b.batchId} className="hover:bg-slate-50">
                                          <td className="px-3 py-2 font-mono font-bold text-slatebrand-700">{b.batchId}</td>
                                          <td className="px-3 py-2 font-mono tabular-nums text-slate-600">{b.batchDate}</td>
                                          <td className="px-3 py-2 text-slate-800">{b.itemName}</td>
                                          <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtNum(b.qtyProduced)}</td>
                                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                                            {isMachineHrBasis
                                              ? `${fmtNum(b.machineHours || 0, 2)} hrs`
                                              : `${fmtNum(isWastageBasis ? b.wastageKg || 0 : isRawBasis ? b.rawWeightKg || 0 : b.finishedWeightKg, 1)} kg`}
                                          </td>
                                          <td className="px-3 py-2 text-right font-mono tabular-nums">{b.sharePct.toFixed(1)}%</td>
                                          {(hasQty || hasUtilityUnits) && (
                                            <td className={`px-3 py-2 text-right font-mono tabular-nums font-semibold ${hasQty ? 'text-amber-800' : 'text-indigo-800'}`}>
                                              {hasQty
                                                ? formatAllocQty(b.allocatedQty, b.qtyUnit || qtyUnit)
                                                : `${fmtNum(b.allocatedUtilityUnits || 0, 2)} ${utilUnit}`}
                                            </td>
                                          )}
                                          <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-emerald-800">
                                            {fmtCurr(b.allocatedRs)}
                                          </td>
                                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                                            Rs. {fmtNum(b.ohPerPc, 2)}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                    <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                                      <tr>
                                        <td colSpan={3} className="px-3 py-2 text-left">
                                          Total ({info.batchCount} batch{info.batchCount === 1 ? '' : 'es'})
                                        </td>
                                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                                          {fmtNum(info.totalQtyPcs)}
                                        </td>
                                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                                          {isMachineHrBasis
                                            ? `${fmtNum(info.totalMachineHours, 1)} hrs`
                                            : `${fmtNum(isWastageBasis ? info.totalWastageWeightKg || 0 : isRawBasis ? info.totalRawWeightKg : info.totalWeightKg, 1)} kg`}
                                        </td>
                                        <td className="px-3 py-2 text-right font-mono tabular-nums">100.0%</td>
                                        {(hasQty || hasUtilityUnits) && (
                                          <td className={`px-3 py-2 text-right font-mono tabular-nums ${hasQty ? 'text-amber-900' : 'text-indigo-900'}`}>
                                            {hasQty
                                              ? formatAllocQty(sumAllocatedQty, qtyUnit)
                                              : `${fmtNum(sumAllocatedUtilUnits, 1)} ${utilUnit}`}
                                          </td>
                                        )}
                                        <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-900">
                                          {fmtCurr(sumAllocatedRs)}
                                        </td>
                                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                                          Rs. {fmtNum(info.ratePerPc, 2)}
                                        </td>
                                      </tr>
                                    </tfoot>
                                  </table>
                                </div>
                              </div>
                            </td>
                          </tr>
                        );
                      })()}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ALLOCATE EXPENSES TO PRODUCTION MODAL FORM */}
      {showAllocateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-3xl overflow-hidden my-auto">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-lg bg-emerald-700 text-white">
                  <ArrowRightLeft className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Allocate Expenses to Production</h4>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAllocateModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleExecuteAllocationRun} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              {/* 1. Select Unallocated Expense Vouchers */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    1. Select Unallocated Expense Vouchers ({unallocatedExpenses.length}) *
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {(['All', 'General', 'Utilities', 'Consumable Consumption', 'Wastage Expense'] as const).map(t => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setAllocTypeFilter(t)}
                        className={`px-2 py-0.5 rounded-md font-semibold transition ${
                          allocTypeFilter === t
                            ? 'bg-slate-800 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {t === 'Consumable Consumption'
                          ? 'Consumable'
                          : t === 'Wastage Expense'
                            ? 'Wastage'
                            : t}
                      </button>
                    ))}
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setSelectedAllocIds(visibleUnallocatedQueue.map(e => e.id))}
                      className="px-2 py-0.5 rounded-md font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200"
                    >
                      Select Visible ({visibleUnallocatedQueue.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedAllocIds([])}
                      className="px-2 py-0.5 rounded-md font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {unallocatedExpenses.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
                    All recorded expenses are already allocated to production. Reverse an allocated voucher in the register if you need to re-allocate it.
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-48 border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                        <tr>
                          <th className="px-3 py-2 w-9">
                            <input
                              type="checkbox"
                              checked={
                                visibleUnallocatedQueue.length > 0 &&
                                visibleUnallocatedQueue.every(e => selectedAllocIds.includes(e.id))
                              }
                              onChange={e => {
                                if (e.target.checked) {
                                  setSelectedAllocIds(prev =>
                                    Array.from(new Set([...prev, ...visibleUnallocatedQueue.map(v => v.id)]))
                                  );
                                } else {
                                  const visSet = new Set(visibleUnallocatedQueue.map(v => v.id));
                                  setSelectedAllocIds(prev => prev.filter(id => !visSet.has(id)));
                                }
                              }}
                              className="rounded border-slate-300 text-emerald-700"
                            />
                          </th>
                          <th className="px-3 py-2 font-semibold">Voucher &amp; Date</th>
                          <th className="px-3 py-2 font-semibold">Nature</th>
                          <th className="px-3 py-2 font-semibold">Category &amp; Cost Center</th>
                          <th className="px-3 py-2 font-semibold text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleUnallocatedQueue.map(ex => {
                          const checked = selectedAllocIds.includes(ex.id);
                          const type = resolveExpenseType(ex);
                          return (
                            <tr
                              key={ex.id}
                              onClick={() => toggleSelectedAllocId(ex.id)}
                              className={`cursor-pointer transition ${
                                checked ? 'bg-emerald-50/60 hover:bg-emerald-50' : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="px-3 py-2" onClick={e => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleSelectedAllocId(ex.id)}
                                  className="rounded border-slate-300 text-emerald-700"
                                />
                              </td>
                              <td className="px-3 py-2">
                                <span className="font-mono font-bold text-slatebrand-700">{ex.id}</span>
                                <span className="text-slate-500 ml-2">{ex.date}</span>
                              </td>
                              <td className="px-3 py-2">{renderTypeBadge(type)}</td>
                              <td className="px-3 py-2">
                                <span className="font-semibold text-slate-900">
                                  {ex.category === 'Consumable Consumption' ? 'Consumable' : ex.category}
                                </span>
                                <span className="text-slate-400 mx-1">·</span>
                                <span className="text-slate-500">{ex.machineSection}</span>
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-slate-900">
                                {fmtCurr(ex.amount)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* 2. Production Period & Allocation Driver */}
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    2. Production Period &amp; Allocation Driver *
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => applyPeriodPreset('last30')}
                      className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 font-semibold text-slate-700"
                    >
                      Last 30 Days
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPeriodPreset('thisMonth')}
                      className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 font-semibold text-slate-700"
                    >
                      This Month
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPeriodPreset('lastMonth')}
                      className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 font-semibold text-slate-700"
                    >
                      Last Month
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPeriodPreset('allBatches')}
                      className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 font-semibold text-slate-700"
                    >
                      All Batches
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Period Start *</label>
                    <input
                      type="date"
                      value={allocFormFrom}
                      onChange={e => setAllocFormFrom(e.target.value)}
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Period End *</label>
                    <input
                      type="date"
                      value={allocFormTo}
                      onChange={e => setAllocFormTo(e.target.value)}
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Allocation Driver (Basis)</label>
                    <select
                      value={allocFormBasis}
                      onChange={e => setAllocFormBasis(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-semibold"
                    >
                      {EXPENSE_BASIS_INFO.map(opt => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Production Batch Scope</label>
                    <select
                      value={allocFormStdFilter}
                      onChange={e => setAllocFormStdFilter(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="All">All Production Batches</option>
                      {state.standards.length > 0 && (
                        <optgroup label="Material Standards">
                          {state.standards.map(std => (
                            <option key={std.id} value={std.id}>
                              {std.material} ({std.id})
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {mfgItems.length > 0 && (
                        <optgroup label="Manufactured Items">
                          {mfgItems.map(item => (
                            <option key={item.code} value={item.code}>
                              {item.name} ({item.code})
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>
                </div>
              </div>

              {/* 3. Live Absorption Preview */}
              <div
                className={`px-3.5 py-3 rounded-lg border space-y-2.5 ${
                  absorptionPreview.batches.length === 0
                    ? 'bg-amber-50/80 border-amber-200'
                    : 'bg-emerald-50/70 border-emerald-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div
                    className={`flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums ${
                      absorptionPreview.batches.length === 0 ? 'text-amber-950' : 'text-emerald-950'
                    }`}
                  >
                    <span>
                      Selected Pool: <strong>{fmtCurr(selectedUnallocPoolAmount)}</strong> ({selectedAllocIds.length})
                    </span>
                    <span>
                      Batches: <strong>{absorptionPreview.batches.length}</strong>
                    </span>
                    <span>
                      {allocFormBasis === 'By Machine Hours (Shifts)' ? (
                        <>
                          Machine Time: <strong>{fmtNum(absorptionPreview.machineHrs, 1)} hrs</strong> ({fmtNum(absorptionPreview.machineHrs / 8, 1)} shifts · {fmtNum(absorptionPreview.pcs)} pcs)
                        </>
                      ) : allocFormBasis === 'By Wastage Weight (kg)' ? (
                        <>
                          Wastage Weight: <strong>{fmtNum(absorptionPreview.wasteKg, 2)} kg</strong> ({fmtNum(absorptionPreview.pcs)} pcs)
                        </>
                      ) : allocFormBasis === 'By Raw Melted Weight (kg)' ? (
                        <>
                          Raw Melted: <strong>{fmtNum(absorptionPreview.rawKg, 1)} kg</strong> ({fmtNum(absorptionPreview.pcs)} pcs)
                        </>
                      ) : (
                        <>
                          Output: <strong>{fmtNum(absorptionPreview.wtKg, 1)} kg</strong> ({fmtNum(absorptionPreview.pcs)} pcs)
                        </>
                      )}
                    </span>
                    {absorptionPreview.batches.length > 0 && absorptionPreview.denom > 0 && (
                      <span>
                        Rate:{' '}
                        <strong>
                          {allocFormBasis === 'Equal Per Batch'
                            ? `+${fmtCurr(absorptionPreview.ratePerBatch)}/batch`
                            : allocFormBasis === 'By Machine Hours (Shifts)'
                              ? `+${fmtCurr(absorptionPreview.ratePerMachineHr)}/mach. hr`
                              : `+${fmtCurr(absorptionPreview.ratePerKg)}/${allocFormBasis === 'By Wastage Weight (kg)' ? 'waste kg' : allocFormBasis === 'By Raw Melted Weight (kg)' ? 'raw kg' : 'kg'}`}{' '}
                          · +Rs. {fmtNum(absorptionPreview.ratePerPc, 2)}/pc
                        </strong>
                      </span>
                    )}
                  </div>
                  {absorptionPreview.shares.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowPreviewBatches(p => !p)}
                      className="text-[11px] font-semibold text-emerald-900 hover:underline"
                    >
                      {showPreviewBatches
                        ? 'Hide Batch Preview ▲'
                        : `Preview ${absorptionPreview.shares.length} Batches ▼`}
                    </button>
                  )}
                </div>

                {allocFormBasis === 'By Machine Hours (Shifts)' && absorptionPreview.missingShiftItems.length > 0 && (
                  <div className="text-[11px] text-amber-900 bg-amber-100/70 border border-amber-300 rounded-md px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong>Shift output missing:</strong> Set Avg Output / 8-hr Shift for{' '}
                      <strong>{absorptionPreview.missingShiftItems.join(', ')}</strong>.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAllocateModal(false);
                        onNavigate('finished_goods');
                      }}
                      className="px-2.5 py-1 rounded bg-white border border-amber-400 font-semibold text-amber-900 hover:bg-amber-50 shrink-0"
                    >
                      Open Item Master
                    </button>
                  </div>
                )}

                {absorptionPreview.batches.length === 0 && (
                  <div className="text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-amber-200/70">
                    <span>
                      No production batches match this date range ({allocFormFrom} → {allocFormTo}) and batch scope.
                    </span>
                    {state.productions.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          applyPeriodPreset('allBatches');
                          setAllocFormStdFilter('All');
                        }}
                        className="px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-950 font-semibold"
                      >
                        Match All Batches
                      </button>
                    )}
                  </div>
                )}

                {showPreviewBatches && absorptionPreview.shares.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-emerald-200 bg-white max-h-40">
                    <table className="w-full text-[11px] text-left">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                        <tr>
                          <th className="px-2.5 py-1.5 font-semibold">Batch</th>
                          <th className="px-2.5 py-1.5 font-semibold">Date</th>
                          <th className="px-2.5 py-1.5 font-semibold">Item</th>
                          <th className="px-2.5 py-1.5 font-semibold text-right">Share %</th>
                          <th className="px-2.5 py-1.5 font-semibold text-right">Absorbed</th>
                          <th className="px-2.5 py-1.5 font-semibold text-right">+Cost/Pc</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {absorptionPreview.shares.map(b => (
                          <tr key={b.batchId}>
                            <td className="px-2.5 py-1.5 font-mono font-bold text-slatebrand-700">{b.batchId}</td>
                            <td className="px-2.5 py-1.5 font-mono text-slate-600">{b.date}</td>
                            <td className="px-2.5 py-1.5 text-slate-800">{b.itemName}</td>
                            <td className="px-2.5 py-1.5 text-right font-mono">{b.sharePct.toFixed(1)}%</td>
                            <td className="px-2.5 py-1.5 text-right font-mono font-bold text-emerald-800">
                              {fmtCurr(b.allocatedRs)}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-mono text-slate-700">
                              +Rs. {fmtNum(b.perPc, 2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>Managerial Costing Only:</strong> Allocates costs to batch Unit Cost without changing Net Profit.
                </span>
                <span className="font-mono font-semibold text-slate-800">Net Profit: {fmtCurr(fin.netProfit)}</span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAllocateModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={selectedAllocIds.length === 0 || absorptionPreview.batches.length === 0 || absorptionPreview.denom <= 0}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 rounded-lg shadow-xs transition"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Allocate {selectedAllocIds.length} Voucher{selectedAllocIds.length === 1 ? '' : 's'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STANDARDIZED EXPENSE VOUCHER ENTRY MODAL */}
      {showRecordModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden my-auto">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-lg bg-slatebrand-700 text-white">
                  <Receipt className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Record Expense Voucher</h4>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRecordModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewExpense} className="p-5 space-y-4">
              {/* Step 1: Expense Nature */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">1. Expense Nature *</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSelectExpenseType('General')}
                    className={`text-left p-2.5 rounded-xl border transition ${
                      expenseType === 'General'
                        ? 'border-slatebrand-700 bg-slatebrand-50/70 ring-1 ring-slatebrand-700'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs text-slate-900">
                      <Receipt className="w-3.5 h-3.5 text-slatebrand-700" />
                      <span>General Expense</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Repairs, rent, admin · Cash/Bank</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectExpenseType('Utilities')}
                    className={`text-left p-2.5 rounded-xl border transition ${
                      expenseType === 'Utilities'
                        ? 'border-indigo-700 bg-indigo-50/70 ring-1 ring-indigo-700'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs text-slate-900">
                      <Zap className="w-3.5 h-3.5 text-indigo-700" />
                      <span>Utilities</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Power, gas, diesel · Cash/Bank</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectExpenseType('Consumable Consumption')}
                    className={`text-left p-2.5 rounded-xl border transition ${
                      expenseType === 'Consumable Consumption'
                        ? 'border-amber-700 bg-amber-50/80 ring-1 ring-amber-700'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs text-slate-900">
                      <Droplets className="w-3.5 h-3.5 text-amber-700" />
                      <span>Consumable</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Store issue · Deducts stock pool</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectExpenseType('Wastage Expense')}
                    className={`text-left p-2.5 rounded-xl border transition ${
                      expenseType === 'Wastage Expense'
                        ? 'border-rose-700 bg-rose-50/80 ring-1 ring-rose-700'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs text-slate-900">
                      <RotateCcw className="w-3.5 h-3.5 text-rose-700" />
                      <span>Wastage Expense</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Replacement issue · Hits Net Profit</div>
                  </button>
                </div>
              </div>

              {!isPoolIssue && state.accounts.length === 0 && (
                <EmptySetupBanner
                  title="Add a Cash or Bank Account First"
                  description="Configure at least one Cash Till or Bank Account so General & Utilities expense payments update your balances."
                  buttonLabel="Configure Accounts"
                  onNavigate={onNavigate}
                  targetRoute="configurations"
                  targetSubTab="accounts"
                />
              )}

              {expenseType === 'Consumable Consumption' && consumablePools.length === 0 && (
                <EmptySetupBanner
                  title="No Consumable Pools Found"
                  description="Add a Consumable Raw Material Pool first (e.g. Furnace Oil, Lube Oil, Crucible) to record consumption expenses."
                  buttonLabel="Configure Materials & Consumables"
                  onNavigate={onNavigate}
                  targetRoute="configurations"
                  targetSubTab="materials"
                />
              )}

              {expenseType === 'Wastage Expense' && wastagePools.length === 0 && (
                <EmptySetupBanner
                  title="No Wastage Replacement Inventory Pools Found"
                  description="Purchase replacement metal into the Wastage Replacement inventory (or create a pool there) before charging Wastage Expense."
                  buttonLabel="Open Wastage Replacement"
                  onNavigate={onNavigate}
                  targetRoute="wastage_replacement"
                />
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Voucher Date *</label>
                  <input
                    type="date"
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-semibold text-slate-700">Expense Category *</label>
                    {useCustomCategory ? (
                      <button
                        type="button"
                        onClick={() => setUseCustomCategory(false)}
                        className="text-[11px] font-semibold text-slatebrand-700 hover:underline"
                      >
                        Use List
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openManageCategoriesModal('record', expenseType)}
                        className="text-[11px] font-semibold text-slatebrand-700 hover:underline"
                      >
                        Add / Remove →
                      </button>
                    )}
                  </div>
                  {useCustomCategory ? (
                    <input
                      type="text"
                      value={customCategoryName}
                      onChange={e => setCustomCategoryName(e.target.value)}
                      placeholder="Enter custom expense category..."
                      required
                      autoFocus
                      className="w-full px-3 py-2 text-sm border border-slatebrand-400 rounded-lg bg-white"
                    />
                  ) : (
                    <select
                      value={category}
                      onChange={e => {
                        const val = e.target.value;
                        if (val === '__MANAGE__') {
                          openManageCategoriesModal('record', expenseType);
                          return;
                        }
                        setCategory(val);
                        const matched = expenseCategories.find(c => c.name === val);
                        if (matched) {
                          if (!useCustomCostCenter) {
                            setMachineSection(matched.defaultCostCenter || 'Factory Floor');
                          }
                          if (!isPoolIssue && matched.expenseType) {
                            setExpenseType(matched.expenseType);
                          }
                          setNonProdAllocType(
                            matched.defaultAllocationType === 'Direct Selling / Dispatch'
                              ? 'Direct Selling / Dispatch'
                              : 'General Admin (Non-Production)'
                          );
                        }
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      disabled={expenseType === 'Wastage Expense'}
                    >
                      {expenseType === 'Wastage Expense' ? (
                        <option value="Wastage Expense">Wastage Expense</option>
                      ) : (
                        <>
                          {allCategoryOptions.map(catName => (
                            <option key={catName} value={catName}>
                              {catName}
                            </option>
                          ))}
                          <option value="__MANAGE__">Add / Remove Category...</option>
                        </>
                      )}
                    </select>
                  )}
                </div>

                {isPoolIssue ? (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {expenseType === 'Wastage Expense'
                          ? 'Wastage Replacement Asset Pool *'
                          : 'Consumable Inventory Pool *'}
                      </label>
                      <select
                        value={consumablePoolId}
                        onChange={e => setConsumablePoolId(e.target.value)}
                        required
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {activePools.map(pool => (
                          <option key={pool.id} value={pool.id}>
                            {pool.name} ({fmtNum(pool.qty, 2)} {pool.unit})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Quantity Issued ({selectedConsumablePool?.unit || (expenseType === 'Wastage Expense' ? 'KG' : 'Ltr')}) *
                      </label>
                      <NumericInput
                        min={0.01}
                        max={selectedConsumablePool?.qty || undefined}
                        step="any"
                        value={consumableQty}
                        onValueChange={setConsumableQty}
                        required
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                      />
                      {selectedConsumablePool && (
                        <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
                          <span>
                            Avail: {fmtNum(selectedConsumablePool.qty, 2)} {selectedConsumablePool.unit} @{' '}
                            {fmtCurr(selectedConsumablePool.avgRate)}
                          </span>
                          <strong
                            className={`font-mono ${
                              expenseType === 'Wastage Expense' ? 'text-rose-900' : 'text-amber-900'
                            }`}
                          >
                            Value: {fmtCurr(computedConsumableAmount)}
                          </strong>
                        </div>
                      )}
                    </div>

                    {expenseType === 'Wastage Expense' && (
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Top Up Party Material Pool (Optional)
                        </label>
                        <select
                          value={targetPartyPoolId}
                          onChange={e => setTargetPartyPoolId(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-rose-200 rounded-lg bg-rose-50/30"
                        >
                          <option value="">None — Charge Wastage Expense Only</option>
                          {partyRawPools.map(pool => (
                            <option key={pool.id} value={pool.id}>
                              {pool.name} · {pool.partyName} (Book: {fmtNum(pool.qty, 2)} {pool.unit})
                            </option>
                          ))}
                        </select>
                        <div className="text-[11px] text-slate-500 mt-1">
                          When selected, the issued replacement weight is added back to the party’s raw material stock pool to fill the wastage gap while charging Wastage Expense to Net Profit.
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (Rs.) *</label>
                      <NumericInput
                        min={1}
                        step="0.01"
                        value={amount}
                        onValueChange={setAmount}
                        placeholder="0.00"
                        required
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                      />
                    </div>

                    {expenseType === 'Utilities' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Units Consumed (kWh)
                        </label>
                        <NumericInput
                          min={0}
                          step="any"
                          value={utilityUnits}
                          onValueChange={setUtilityUnits}
                          placeholder="Optional bill units"
                          className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-indigo-300 rounded-lg bg-indigo-50/20"
                        />
                        {utilityUnits > 0 && amount > 0 && (
                          <div className="text-[10px] text-indigo-700 font-mono mt-0.5">
                            Tariff: Rs. {fmtNum(amount / utilityUnits, 2)} / kWh
                          </div>
                        )}
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Paid From Account (Cr.) *</label>
                      <select
                        value={accountId}
                        onChange={e => setAccountId(e.target.value)}
                        required
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {state.accounts.map(a => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">Cost Center / Department</label>
                    {useCustomCostCenter && (
                      <button
                        type="button"
                        onClick={() => setUseCustomCostCenter(false)}
                        className="text-[11px] font-semibold text-slatebrand-700 hover:underline"
                      >
                        Use List
                      </button>
                    )}
                  </div>
                  {useCustomCostCenter ? (
                    <input
                      type="text"
                      value={customCostCenterName}
                      onChange={e => setCustomCostCenterName(e.target.value)}
                      placeholder="Enter custom cost center..."
                      required
                      className="w-full px-3 py-2 text-sm border border-slatebrand-400 rounded-lg bg-white"
                    />
                  ) : (
                    <select
                      value={machineSection}
                      onChange={e => {
                        if (e.target.value === '__CUSTOM__') {
                          setCustomCostCenterName('');
                          setUseCustomCostCenter(true);
                          return;
                        }
                        setMachineSection(e.target.value);
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {costCenterOptions.map(cc => (
                        <option key={cc} value={cc}>
                          {cc}
                        </option>
                      ))}
                      <option value="__CUSTOM__">+ Custom Cost Center...</option>
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Bill Ref / Narration</label>
                  <input
                    type="text"
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                    placeholder={
                      expenseType === 'Wastage Expense'
                        ? 'Wastage replacement issue slip or audit note...'
                        : expenseType === 'Consumable Consumption'
                          ? 'Store slip, shift, or dip-stick note...'
                          : 'Invoice #, meter ref, or notes...'
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div className="sm:col-span-2 p-3 rounded-lg bg-indigo-50/40 border border-indigo-100">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Expense Period (Optional — for P&amp;L Proration &amp; Allocation)
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Leave blank for voucher date, or set e.g. Jan 1 – Jun 30 to spread across months
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Period Start Date</label>
                      <input
                        type="date"
                        value={periodFrom}
                        onChange={e => setPeriodFrom(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Period End Date</label>
                      <input
                        type="date"
                        value={periodTo}
                        onChange={e => setPeriodTo(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Standardized Accounting Entry Preview */}
              <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>Ledger Entry:</strong> Dr.{' '}
                  <span className="text-slate-900 font-semibold">
                    {expenseType === 'Wastage Expense'
                      ? 'Wastage Expense'
                      : (useCustomCategory ? customCategoryName : category) || 'Expense'}
                  </span>{' '}
                  ({(useCustomCostCenter ? customCostCenterName : machineSection) || 'Factory Floor'}) → Cr.{' '}
                  <span className="text-slate-900 font-semibold">
                    {isPoolIssue
                      ? `${selectedConsumablePool?.name || (expenseType === 'Wastage Expense' ? 'Wastage Replacement Pool' : 'Consumable Pool')} Stock`
                      : accountNameById.get(accountId) || 'Cash/Bank'}
                  </span>
                  {expenseType === 'Wastage Expense' && targetPartyPoolId && (
                    <span className="text-emerald-700 font-semibold">
                      {' '}· Top-Up: {partyRawPools.find(p => p.id === targetPartyPoolId)?.name || 'Party Pool'}
                    </span>
                  )}
                </span>
                <span className="text-slate-500">Status: Unallocated (Allocate later for Unit Cost)</span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowRecordModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    isPoolIssue
                      ? activePools.length === 0 || consumableQty <= 0
                      : state.accounts.length === 0 || amount <= 0
                  }
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 disabled:bg-slate-300 rounded-lg shadow-xs transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Save Expense</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Expense Modal */}
      {editExpenseDraft && (() => {
        const d = editExpenseDraft;
        const draftIsPoolIssue =
          d.expenseType === 'Consumable Consumption' || d.expenseType === 'Wastage Expense';
        const draftPools = d.expenseType === 'Wastage Expense' ? wastagePools : consumablePools;
        const draftPool = draftPools.find(p => p.id === d.consumablePoolId) || null;
        const draftComputedAmt =
          draftIsPoolIssue && draftPool
            ? Number(((Number(d.consumableQty) || 0) * (Number(draftPool.avgRate) || 0)).toFixed(2))
            : d.amount;

        const handleSaveExpenseEdit = (e: React.FormEvent) => {
          e.preventDefault();
          const finalCat =
            d.expenseType === 'Wastage Expense'
              ? 'Wastage Expense'
              : (d.useCustomCategory ? d.customCategoryName : d.category).trim();
          if (!finalCat) {
            onNotify('Please enter an expense category.', 'error');
            return;
          }
          let errMsg = '';
          setState(prev => {
            const res = updateExpenseEntry(prev, {
              id: d.id,
              date: d.date,
              periodFrom: d.periodFrom,
              periodTo: d.periodTo,
              expenseType: d.expenseType,
              isAllocatedToProduction: d.isAllocatedToProduction,
              category: finalCat,
              description: d.description,
              allocationType: d.isAllocatedToProduction ? 'Factory Overhead (Allocatable)' : d.allocationType,
              allocationBasis: d.isAllocatedToProduction ? d.allocationBasis : 'Direct P&L Charge',
              standardIdFilter: d.isAllocatedToProduction ? d.standardIdFilter : 'All',
              machineSection: d.machineSection,
              amount: draftComputedAmt,
              accountId: draftIsPoolIssue ? '' : d.accountId,
              consumablePoolId: draftIsPoolIssue ? d.consumablePoolId : undefined,
              consumableQty: draftIsPoolIssue ? d.consumableQty : undefined,
              targetPartyPoolId:
                d.expenseType === 'Wastage Expense' && d.targetPartyPoolId ? d.targetPartyPoolId : undefined,
              utilityUnits: d.expenseType === 'Utilities' && d.utilityUnits > 0 ? d.utilityUnits : undefined,
              utilityUnitLabel: d.expenseType === 'Utilities' && d.utilityUnits > 0 ? 'kWh' : undefined
            });
            if (!res.ok) {
              errMsg = res.error;
              return prev;
            }
            return res.state;
          });
          if (errMsg) {
            onNotify(errMsg, 'error');
            return;
          }
          onNotify(`Updated expense voucher ${d.id} (${d.date} · ${fmtCurr(draftComputedAmt)}).`, 'success');
          setEditExpenseDraft(null);
        };

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden my-auto">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900">Edit Expense Voucher — {d.id}</h4>
                <button
                  type="button"
                  onClick={() => setEditExpenseDraft(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveExpenseEdit} className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Expense Nature</label>
                    <select
                      value={d.expenseType}
                      onChange={e =>
                        setEditExpenseDraft(prev => {
                          if (!prev) return prev;
                          const nextType = e.target.value as ExpenseNature;
                          const nextPools = nextType === 'Wastage Expense' ? wastagePools : consumablePools;
                          return {
                            ...prev,
                            expenseType: nextType,
                            category:
                              nextType === 'Wastage Expense'
                                ? 'Wastage Expense'
                                : prev.category === 'Wastage Expense'
                                  ? 'Consumable'
                                  : prev.category,
                            consumablePoolId:
                              nextType === 'Consumable Consumption' || nextType === 'Wastage Expense'
                                ? nextPools.some(p => p.id === prev.consumablePoolId)
                                  ? prev.consumablePoolId
                                  : nextPools[0]?.id || ''
                                : prev.consumablePoolId,
                            allocationBasis:
                              nextType === 'Wastage Expense' ? 'By Wastage Weight (kg)' : prev.allocationBasis
                          };
                        })
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
                    >
                      <option value="General">General Expense</option>
                      <option value="Utilities">Utilities</option>
                      <option value="Consumable Consumption">Consumable</option>
                      <option value="Wastage Expense">Wastage Expense</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Voucher Date</label>
                    <input
                      type="date"
                      value={d.date}
                      onChange={e => setEditExpenseDraft(prev => (prev ? { ...prev, date: e.target.value } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700">Category</label>
                      {d.useCustomCategory && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditExpenseDraft(prev => (prev ? { ...prev, useCustomCategory: false } : prev))
                          }
                          className="text-[11px] font-semibold text-slatebrand-700 hover:underline"
                        >
                          Use List
                        </button>
                      )}
                    </div>
                    {d.useCustomCategory ? (
                      <input
                        type="text"
                        value={d.customCategoryName}
                        onChange={e =>
                          setEditExpenseDraft(prev =>
                            prev ? { ...prev, customCategoryName: e.target.value } : prev
                          )
                        }
                        required
                        className="w-full px-3 py-2 text-xs border border-slatebrand-400 rounded-lg bg-white"
                      />
                    ) : (
                      <select
                        value={d.category}
                        onChange={e => {
                          const val = e.target.value;
                          if (val === '__MANAGE__') {
                            openManageCategoriesModal('edit', d.expenseType);
                            return;
                          }
                          setEditExpenseDraft(prev => (prev ? { ...prev, category: val } : prev));
                        }}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        {Array.from(
                          new Set(
                            [
                              ...expenseCategories.map(c => c.name),
                              'Consumable',
                              d.category
                            ]
                              .map(name => (name === 'Consumable Consumption' ? 'Consumable' : name))
                              .filter(Boolean)
                          )
                        ).map(catName => (
                          <option key={catName} value={catName}>
                            {catName}
                          </option>
                        ))}
                        <option value="__MANAGE__">Add / Remove Category...</option>
                      </select>
                    )}
                  </div>

                  {draftIsPoolIssue ? (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {d.expenseType === 'Wastage Expense' ? 'Replacement Asset Pool' : 'Consumable Pool'}
                        </label>
                        <select
                          value={d.consumablePoolId}
                          onChange={e =>
                            setEditExpenseDraft(prev => (prev ? { ...prev, consumablePoolId: e.target.value } : prev))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          {draftPools.map(pool => (
                            <option key={pool.id} value={pool.id}>
                              {pool.name} ({fmtNum(pool.qty, 2)} {pool.unit})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Quantity ({draftPool?.unit || (d.expenseType === 'Wastage Expense' ? 'KG' : 'Units')})
                        </label>
                        <NumericInput
                          min={0.01}
                          step="any"
                          value={d.consumableQty}
                          onValueChange={val => setEditExpenseDraft(prev => (prev ? { ...prev, consumableQty: val } : prev))}
                          required
                          className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Valuation</label>
                        <div
                          className={`px-3 py-2 text-xs font-mono font-bold border rounded-lg ${
                            d.expenseType === 'Wastage Expense'
                              ? 'text-rose-900 bg-rose-50 border-rose-200'
                              : 'text-amber-900 bg-amber-50 border-amber-200'
                          }`}
                        >
                          {fmtCurr(draftComputedAmt)}
                        </div>
                      </div>
                      {d.expenseType === 'Wastage Expense' && (
                        <div className="sm:col-span-2 lg:col-span-3">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Top Up Party Material Pool (Optional)
                          </label>
                          <select
                            value={d.targetPartyPoolId}
                            onChange={e =>
                              setEditExpenseDraft(prev =>
                                prev ? { ...prev, targetPartyPoolId: e.target.value } : prev
                              )
                            }
                            className="w-full px-3 py-2 text-xs border border-rose-200 rounded-lg bg-rose-50/30"
                          >
                            <option value="">None — Charge Wastage Expense Only</option>
                            {partyRawPools.map(pool => (
                              <option key={pool.id} value={pool.id}>
                                {pool.name} · {pool.partyName} ({fmtNum(pool.qty, 2)} {pool.unit})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (Rs.)</label>
                        <NumericInput
                          min={1}
                          step="0.01"
                          value={d.amount}
                          onValueChange={val => setEditExpenseDraft(prev => (prev ? { ...prev, amount: val } : prev))}
                          required
                          className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      {d.expenseType === 'Utilities' && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Units (kWh)
                          </label>
                          <NumericInput
                            min={0}
                            step="any"
                            value={d.utilityUnits}
                            onValueChange={val => setEditExpenseDraft(prev => (prev ? { ...prev, utilityUnits: val } : prev))}
                            placeholder="Optional bill units"
                            className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-indigo-300 rounded-lg bg-indigo-50/20"
                          />
                          {d.utilityUnits > 0 && d.amount > 0 && (
                            <div className="text-[10px] text-indigo-700 font-mono mt-0.5">
                              Rs. {fmtNum(d.amount / d.utilityUnits, 2)} / kWh
                            </div>
                          )}
                        </div>
                      )}
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Paid From Account</label>
                        <select
                          value={d.accountId}
                          onChange={e =>
                            setEditExpenseDraft(prev => (prev ? { ...prev, accountId: e.target.value } : prev))
                          }
                          required
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          {state.accounts.map(a => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Costing Status</label>
                    <select
                      value={d.isAllocatedToProduction ? 'allocated' : 'unallocated'}
                      onChange={e =>
                        setEditExpenseDraft(prev =>
                          prev ? { ...prev, isAllocatedToProduction: e.target.value === 'allocated' } : prev
                        )
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
                    >
                      <option value="unallocated">Unallocated (Period Expense)</option>
                      <option value="allocated">Allocated to Production (Unit Cost)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Cost Center</label>
                    <input
                      type="text"
                      value={d.machineSection}
                      onChange={e =>
                        setEditExpenseDraft(prev => (prev ? { ...prev, machineSection: e.target.value } : prev))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Description / Narration</label>
                    <input
                      type="text"
                      value={d.description}
                      onChange={e =>
                        setEditExpenseDraft(prev => (prev ? { ...prev, description: e.target.value } : prev))
                      }
                      required={!draftIsPoolIssue}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Period Start (Optional)</label>
                    <input
                      type="date"
                      value={d.periodFrom}
                      onChange={e =>
                        setEditExpenseDraft(prev => (prev ? { ...prev, periodFrom: e.target.value } : prev))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Period End (Optional)</label>
                    <input
                      type="date"
                      value={d.periodTo}
                      onChange={e =>
                        setEditExpenseDraft(prev => (prev ? { ...prev, periodTo: e.target.value } : prev))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  {d.isAllocatedToProduction && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Allocation Driver</label>
                        <select
                          value={d.allocationBasis}
                          onChange={e =>
                            setEditExpenseDraft(prev => (prev ? { ...prev, allocationBasis: e.target.value } : prev))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          {EXPENSE_BASIS_INFO.map(opt => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Scope</label>
                        <select
                          value={d.standardIdFilter}
                          onChange={e =>
                            setEditExpenseDraft(prev => (prev ? { ...prev, standardIdFilter: e.target.value } : prev))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="All">All Production Batches</option>
                          {state.standards.length > 0 && (
                            <optgroup label="Material Standards">
                              {state.standards.map(std => (
                                <option key={std.id} value={std.id}>
                                  {std.material} ({std.id})
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {mfgItems.length > 0 && (
                            <optgroup label="Manufactured Items">
                              {mfgItems.map(item => (
                                <option key={item.code} value={item.code}>
                                  {item.name} ({item.code})
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      </div>
                    </>
                  )}
                  {!d.isAllocatedToProduction && (
                    <div className="sm:col-span-2 flex items-center text-[11px] text-slate-500">
                      Setting Start &amp; End dates spreads this expense proportionally across matching months in RPT-01 Profit &amp; Loss.
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditExpenseDraft(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {showManageCategoriesModal && (
        <div
          className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => {
            setConfirmRemoveCatId(null);
            setShowManageCategoriesModal(false);
          }}
        >
          <div
            className="w-full max-w-lg bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">Add / Remove Expense Category</h3>
                <p className="text-[11px] text-slate-300">
                  Changes update the Expense Category dropdown list immediately.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfirmRemoveCatId(null);
                  setShowManageCategoriesModal(false);
                }}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <form onSubmit={handleAddExpenseCategory} className="space-y-2.5">
                <label className="block text-xs font-semibold text-slate-700">Add New Category</label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newCatName}
                    onChange={e => setNewCatName(e.target.value)}
                    placeholder="e.g., Die Polishing, Generator Diesel..."
                    autoFocus
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slatebrand-500/30 focus:border-slatebrand-600"
                  />
                  <select
                    value={newCatType}
                    onChange={e => setNewCatType(e.target.value as 'General' | 'Utilities')}
                    className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white font-medium text-slate-700"
                  >
                    <option value="General">General</option>
                    <option value="Utilities">Utilities</option>
                  </select>
                  <button
                    type="submit"
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg inline-flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
              </form>

              <div className="border-t border-slate-200 pt-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Categories ({expenseCategories.length})
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Built-in &ldquo;Consumable&rdquo; is always available
                  </span>
                </div>

                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {expenseCategories.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500">
                      No custom categories yet. Add one above.
                    </div>
                  ) : (
                    expenseCategories.map(cat => {
                      const usedCount = state.expenses.filter(
                        ex => ex.category.toLowerCase() === cat.name.toLowerCase()
                      ).length;
                      const isConfirming = confirmRemoveCatId === cat.id;
                      return (
                        <div
                          key={cat.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50"
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="text-xs font-medium text-slate-800 truncate">{cat.name}</span>
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                cat.expenseType === 'Utilities'
                                  ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                  : 'bg-slate-100 text-slate-600 border border-slate-200'
                              }`}
                            >
                              {cat.expenseType === 'Utilities' ? 'Utilities' : 'General'}
                            </span>
                            {usedCount > 0 && (
                              <span className="text-[10px] text-slate-500 shrink-0">
                                {usedCount} voucher{usedCount === 1 ? '' : 's'}
                              </span>
                            )}
                          </div>

                          <div className="shrink-0 flex items-center gap-1.5">
                            {isConfirming ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveExpenseCategory(cat)}
                                  className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded"
                                >
                                  Remove
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmRemoveCatId(null)}
                                  className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  if (usedCount > 0) {
                                    onNotify(
                                      `Cannot remove "${cat.name}" — used in ${usedCount} posted voucher(s).`,
                                      'error'
                                    );
                                    return;
                                  }
                                  setConfirmRemoveCatId(cat.id);
                                }}
                                title={
                                  usedCount > 0
                                    ? `Used in ${usedCount} posted voucher(s) — cannot remove`
                                    : `Remove "${cat.name}"`
                                }
                                className={`p-1.5 rounded-lg transition-colors ${
                                  usedCount > 0
                                    ? 'text-slate-300 cursor-not-allowed hover:bg-slate-100'
                                    : 'text-slate-500 hover:text-rose-600 hover:bg-rose-50'
                                }`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmRemoveCatId(null);
                    setShowManageCategoriesModal(false);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const PayrollView: React.FC<{
  state: ERPState;
  setState: React.Dispatch<React.SetStateAction<ERPState>>;
  onNotify: (msg: string, type?: ToastType) => void;
  pendingOnly?: boolean;
  hidePending?: boolean;
  onClosePending?: () => void;
}> = ({ state, setState, onNotify, pendingOnly = false, hidePending = false, onClosePending }) => {
  const today = new Date().toISOString().slice(0, 10);

  const [showPayrollForm, setShowPayrollForm] = useState(false);
  const [date, setDate] = useState(today);
  const [employeeId, setEmployeeId] = useState('');
  const [batchRef, setBatchRef] = useState('');
  const [qtyOrDays, setQtyOrDays] = useState('');
  const [rate, setRate] = useState('');
  const [advanceDeduction, setAdvanceDeduction] = useState('');
  const [accountId, setAccountId] = useState('');

  // Draft overrides for Collective Pending Operator Payables
  const [groupDrafts, setGroupDrafts] = useState<
    Record<
      string,
      {
        paymentDate: string;
        assignEmployeeId: string;
        advanceDeduction: number;
        accountId: string;
        batchRates: Record<string, number>;
      }
    >
  >({});
  const [expandedPendingGroups, setExpandedPendingGroups] = useState<Record<string, boolean>>({});
  const [editPayrollDraft, setEditPayrollDraft] = useState<{
    id: string;
    date: string;
    employeeId: string;
    employeeName: string;
    isProductionDerived: boolean;
    batchRef: string;
    qtyOrDays: number;
    rate: number;
    advanceDeduction: number;
    accountId: string;
  } | null>(null);

  const [filters, setFilters] = useState<Record<string, string>>({
    dateFrom: '',
    dateTo: '',
    wageType: 'All',
    employee: 'All',
    search: ''
  });

  const selectedEmp = state.employees.find(e => e.id === employeeId);
  const pendingApprovals = useMemo(
    () => state.payrolls.filter(p => p.paymentStatus === 'Pending Approval'),
    [state.payrolls]
  );
  const pendingGroups = useMemo(() => groupPendingPayrollsByOperator(state), [state]);
  const postedPayrolls = useMemo(() => state.payrolls.filter(p => p.paymentStatus === 'Paid'), [state.payrolls]);

  const [pieceItemCode, setPieceItemCode] = useState('');

  const handleEmpChange = (id: string) => {
    setEmployeeId(id);
    const emp = state.employees.find(e => e.id === id);
    if (!emp) {
      setRate('');
      return;
    }
    if (emp.wageType === 'Piece-Rate') {
      const mfgItems = state.items.filter(i => i.category !== 'Trading Item');
      const assignedItem =
        mfgItems.find(i => i.assignedEmployeeId === emp.id || i.assignedEmployeeName === emp.name) ||
        mfgItems[0];
      if (assignedItem) {
        setPieceItemCode(assignedItem.code);
        setRate(Number(assignedItem.pieceRate) > 0 ? String(assignedItem.pieceRate) : '');
      } else {
        setPieceItemCode('');
        setRate(emp.defaultRate > 0 ? String(emp.defaultRate) : '');
      }
    } else {
      setPieceItemCode('');
      setRate(emp.defaultRate > 0 ? String(emp.defaultRate) : '');
    }
  };

  const qtyNum = Number(qtyOrDays) || 0;
  const rateNum = Number(rate) || 0;
  const advInputNum = Number(advanceDeduction) || 0;
  const grossWages = qtyNum * rateNum;
  const netPayable = Math.max(0, grossWages - advInputNum);

  const handlePostManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (rate === '' || rateNum < 0) {
      onNotify('Please enter a valid wage rate.', 'error');
      return;
    }
    let errMsg = '';
    let createdPayId = '';
    let finalNet = 0;

    setState(prev => {
      const res = postManualPayroll(prev, {
        date,
        employeeId,
        batchRef,
        qtyOrDays: qtyNum,
        rate: rateNum,
        advanceDeduction: advInputNum,
        accountId
      });
      if (!res.ok) {
        errMsg = res.error;
        return prev;
      }
      createdPayId = res.payId;
      finalNet = res.netPayable;
      return res.state;
    });

    if (errMsg) {
      onNotify(errMsg, 'error');
      return;
    }

    onNotify(`Payroll ${createdPayId} paid to ${selectedEmp?.name || 'Employee'} (${fmtCurr(finalNet)}).`, 'success');
    setEmployeeId('');
    setQtyOrDays('');
    setRate('');
    setAdvanceDeduction('');
    setBatchRef('');
    setAccountId('');
    setShowPayrollForm(false);
  };

  const getGroupDraft = (grp: PendingPayrollOperatorGroup) => {
    const existing = groupDrafts[grp.groupKey];
    const defaultAccount = state.accounts[0]?.id || '';
    if (existing) {
      return {
        ...existing,
        accountId: existing.accountId || defaultAccount
      };
    }
    const batchRates: Record<string, number> = {};
    grp.items.forEach(item => {
      batchRates[item.payroll.id] = item.resolvedRate;
    });
    return {
      paymentDate: grp.dateTo || today,
      assignEmployeeId: grp.employeeId || '',
      advanceDeduction: 0,
      accountId: grp.items[0]?.payroll.accountId || defaultAccount,
      batchRates
    };
  };

  const handleApproveCollectiveGroup = (grp: PendingPayrollOperatorGroup) => {
    const d = getGroupDraft(grp);
    const targetEmpId = grp.isOperatorRecorded ? grp.employeeId : d.assignEmployeeId;
    let errMsg = '';
    let empName = grp.employeeName;
    let finalNet = 0;
    let batchCount = grp.items.length;

    setState(prev => {
      const res = approveCollectivePendingPayroll(prev, {
        payIds: grp.payIds,
        paymentDate: d.paymentDate || grp.dateTo || today,
        employeeId: targetEmpId,
        batchRates: d.batchRates,
        advanceDeduction: Number(d.advanceDeduction) || 0,
        accountId: d.accountId
      });
      if (!res.ok) {
        errMsg = res.error;
        return prev;
      }
      empName = res.employeeName;
      finalNet = res.netPayable;
      batchCount = res.batchCount;
      return res.state;
    });

    if (errMsg) {
      onNotify(errMsg, 'error');
      return;
    }

    setGroupDrafts(prev => {
      const copy = { ...prev };
      delete copy[grp.groupKey];
      return copy;
    });
    onNotify(
      `Collective wage payment posted for ${empName} (${batchCount} batch${batchCount === 1 ? '' : 'es'}, Net Paid: ${fmtCurr(finalNet)}).`,
      'success'
    );
  };

  const handleDismissPendingLine = (payId: string) => {
    setState(prev => dismissPendingPayroll(prev, payId));
    onNotify(`Dismissed pending wage referral ${payId}.`, 'info');
  };

  const handleDismissPendingGroup = (grp: PendingPayrollOperatorGroup) => {
    setState(prev => dismissCollectivePendingPayroll(prev, grp.payIds));
    onNotify(`Dismissed ${grp.payIds.length} pending batch referral(s) for ${grp.employeeName}.`, 'info');
  };

  const filteredPayrolls = useMemo(() => {
    return postedPayrolls.filter(
      p =>
        matchesDateRange(p.date, filters.dateFrom, filters.dateTo) &&
        (filters.wageType === 'All' || p.wageType === filters.wageType) &&
        (filters.employee === 'All' || p.employeeName === filters.employee) &&
        matchesSearch(filters.search, [p.id, p.employeeName, p.machine, p.batchRef])
    );
  }, [postedPayrolls, filters]);

  const handleExport = (format: 'xls' | 'csv') => {
    downloadSpreadsheet(
      'FoundryCast_Payroll_Register',
      'Payroll Register',
      ['Pay ID', 'Date', 'Employee', 'Machine', 'Wage Type', 'Batch Ref', 'Qty/Days', 'Rate', 'Gross', 'Adv Ded', 'Net Paid'],
      filteredPayrolls.map(p => [
        p.id,
        p.date,
        p.employeeName,
        p.machine,
        p.wageType,
        p.batchRef || '',
        p.qtyOrDays,
        p.rate,
        p.grossWages,
        p.advanceDeduction,
        p.netPayable
      ]),
      format,
      msg => onNotify(msg, 'success')
    );
  };

  return (
    <div className="space-y-6">
      {!hidePending && pendingGroups.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <BellRing className="w-4 h-4 text-amber-700 shrink-0" />
              <div>
                <h3 className="text-sm font-bold text-amber-950">
                  Pending Operator Payables ({pendingGroups.length} Operator{pendingGroups.length === 1 ? '' : 's'} · {pendingApprovals.length} Production Batch{pendingApprovals.length === 1 ? '' : 'es'})
                </h3>
              </div>
            </div>
            {onClosePending && (
              <button
                type="button"
                onClick={onClosePending}
                className="p-1.5 rounded-lg text-amber-800 hover:bg-amber-200/70 transition"
                title="Close Pending Wages"
                aria-label="Close Pending Wages"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="divide-y divide-amber-200 bg-white">
            {pendingGroups.map(grp => {
              const d = getGroupDraft(grp);
              const effectiveEmp = grp.isOperatorRecorded
                ? grp.employee
                : state.employees.find(e => e.id === d.assignEmployeeId) || null;
              const liveLoanBalance = effectiveEmp ? Number(effectiveEmp.loanBalance) || 0 : 0;

              const collectiveGross = Number(
                grp.items
                  .reduce((sum, item) => {
                    const r =
                      d.batchRates[item.payroll.id] !== undefined
                        ? Number(d.batchRates[item.payroll.id]) || 0
                        : item.resolvedRate;
                    return sum + (Number(item.payroll.qtyOrDays) || 0) * r;
                  }, 0)
                  .toFixed(2)
              );

              const maxDeductible = Number(Math.min(liveLoanBalance, collectiveGross).toFixed(2));
              const enteredAdvDed = Math.max(0, Number(d.advanceDeduction) || 0);
              const clampedAdvDed = Number(Math.min(enteredAdvDed, maxDeductible).toFixed(2));
              const netPayablePreview = Number(Math.max(0, collectiveGross - clampedAdvDed).toFixed(2));
              const remainingLoanAfter = Number(Math.max(0, liveLoanBalance - clampedAdvDed).toFixed(2));
              const isExpanded = Boolean(expandedPendingGroups[grp.groupKey]);

              return (
                <div key={grp.groupKey} className="p-4 sm:p-5 space-y-4 text-xs">
                  {/* Collective Operator Header & Summary */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-slate-900">
                          {grp.employeeName}
                        </span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="font-medium text-slate-700">
                          {effectiveEmp?.wageType || grp.wageType}
                        </span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="text-slate-600">{grp.machine}</span>
                        {grp.isOperatorRecorded && (
                          <>
                            <span className="text-slate-400" aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                              <Lock className="w-3 h-3" />
                              <span>Recorded in Production</span>
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-slate-600 tabular-nums">
                        <span>
                          Batches: <strong className="text-slate-900">{grp.items.length}</strong> (
                          <span className="font-mono text-slatebrand-700">
                            {grp.batchRefs.slice(0, 5).join(', ')}
                            {grp.batchRefs.length > 5 ? ` +${grp.batchRefs.length - 5} more` : ''}
                          </span>
                          )
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Dates:{' '}
                          <span className="font-mono">
                            {grp.dateFrom === grp.dateTo ? grp.dateFrom : `${grp.dateFrom} → ${grp.dateTo}`}
                          </span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Total Qty:{' '}
                          <strong className="font-mono text-slate-900">
                            {fmtNum(grp.totalQtyOrDays)} {effectiveEmp?.wageType === 'Piece-Rate' ? 'pcs' : 'units'}
                          </strong>
                        </span>
                      </div>

                      {grp.uniqueItemNames.length > 0 && (
                        <div className="text-[11px] text-slate-500">
                          Items: {grp.uniqueItemNames.join(', ')}
                        </div>
                      )}
                    </div>

                    {/* Loan & Collective Gross Summary */}
                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <div
                        className={`px-3 py-2 rounded-lg border tabular-nums ${
                          liveLoanBalance > 0
                            ? 'bg-amber-50 border-amber-200 text-amber-950'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <div className="text-[11px] text-slate-500">Operator Loan Balance</div>
                        <div className="text-sm font-mono font-bold">
                          {fmtCurr(liveLoanBalance)}
                        </div>
                      </div>

                      <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 tabular-nums">
                        <div className="text-[11px] text-slate-500">Collective Gross ({grp.items.length} batches)</div>
                        <div className="text-sm font-mono font-bold text-slate-900">
                          {fmtCurr(collectiveGross)}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPendingGroups(prev => ({ ...prev, [grp.groupKey]: !isExpanded }))
                        }
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        <span>{isExpanded ? 'Hide Batches' : `View ${grp.items.length} Batches`}</span>
                      </button>
                    </div>
                  </div>

                  {/* Settlement Action Row */}
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-end justify-between gap-3">
                    <div className="flex flex-wrap items-end gap-3">
                      {!grp.isOperatorRecorded && (
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Assign Operator
                          </label>
                          <select
                            value={d.assignEmployeeId}
                            onChange={e =>
                              setGroupDrafts(prev => ({
                                ...prev,
                                [grp.groupKey]: { ...d, assignEmployeeId: e.target.value, advanceDeduction: 0 }
                              }))
                            }
                            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            <option value="">-- Assign Operator --</option>
                            {state.employees.map(emp => (
                              <option key={emp.id} value={emp.id}>
                                {emp.name} (Loan: {fmtCurr(emp.loanBalance)})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">Payment Date</label>
                        <input
                          type="date"
                          value={d.paymentDate}
                          onChange={e =>
                            setGroupDrafts(prev => ({
                              ...prev,
                              [grp.groupKey]: { ...d, paymentDate: e.target.value }
                            }))
                          }
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="block text-[11px] font-semibold text-slate-700">
                            Loan Deduction (Rs.)
                          </label>
                          {liveLoanBalance > 0 && maxDeductible > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setGroupDrafts(prev => ({
                                  ...prev,
                                  [grp.groupKey]: {
                                    ...d,
                                    advanceDeduction: clampedAdvDed > 0 && clampedAdvDed === maxDeductible ? 0 : maxDeductible
                                  }
                                }))
                              }
                              className="text-[11px] font-semibold text-slatebrand-700 hover:underline"
                            >
                              {clampedAdvDed > 0 && clampedAdvDed === maxDeductible
                                ? 'Clear'
                                : `Deduct Max (${fmtCurr(maxDeductible)})`}
                            </button>
                          )}
                        </div>
                        <NumericInput
                          min={0}
                          max={maxDeductible}
                          step="50"
                          disabled={liveLoanBalance <= 0}
                          value={d.advanceDeduction}
                          onValueChange={v =>
                            setGroupDrafts(prev => ({
                              ...prev,
                              [grp.groupKey]: { ...d, advanceDeduction: Math.min(Math.max(0, v), maxDeductible) }
                            }))
                          }
                          placeholder={liveLoanBalance > 0 ? '0' : 'No Loan'}
                          className="w-36 px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-400"
                        />
                        {liveLoanBalance > 0 && (
                          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                            Remaining Loan: <strong className="font-mono text-slate-800">{fmtCurr(remainingLoanAfter)}</strong>
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">Pay From Account</label>
                        <select
                          value={d.accountId}
                          onChange={e =>
                            setGroupDrafts(prev => ({
                              ...prev,
                              [grp.groupKey]: { ...d, accountId: e.target.value }
                            }))
                          }
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          {state.accounts.map(a => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="px-3 py-1.5 bg-white rounded-lg border border-slate-200 font-mono tabular-nums">
                        <span className="text-slate-500 mr-1.5 font-sans">Collective Net:</span>
                        <strong className="text-sm text-emerald-700">{fmtCurr(netPayablePreview)}</strong>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleApproveCollectiveGroup(grp)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {grp.items.length > 1
                            ? `Post Collective Wages (${grp.items.length} Batches)`
                            : 'Post Wages'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDismissPendingGroup(grp)}
                        className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg border border-rose-200 bg-white"
                        title={`Dismiss ${grp.items.length} pending referral(s)`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Expandable Batch Breakdown */}
                  {isExpanded && (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2 font-semibold">Batch Ref</th>
                            <th className="px-3 py-2 font-semibold">Date</th>
                            <th className="px-3 py-2 font-semibold">Item</th>
                            <th className="px-3 py-2 font-semibold text-right">Qty / Days</th>
                            <th className="px-3 py-2 font-semibold text-right">Rate (Rs.)</th>
                            <th className="px-3 py-2 font-semibold text-right">Batch Gross</th>
                            <th className="px-3 py-2 font-semibold text-right">Remove</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {grp.items.map(item => {
                            const p = item.payroll;
                            const lineRate =
                              d.batchRates[p.id] !== undefined ? Number(d.batchRates[p.id]) || 0 : item.resolvedRate;
                            const lineGross = Number(((Number(p.qtyOrDays) || 0) * lineRate).toFixed(2));
                            return (
                              <tr key={p.id} className="hover:bg-slate-50">
                                <td className="px-3 py-2 font-mono font-bold text-slatebrand-700">
                                  {p.batchRef || p.id}
                                </td>
                                <td className="px-3 py-2 font-mono tabular-nums text-slate-600">{p.date}</td>
                                <td className="px-3 py-2 text-slate-800">{p.itemName || p.machine}</td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums">
                                  {fmtNum(p.qtyOrDays)}
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <NumericInput
                                    min={0}
                                    step="any"
                                    value={lineRate}
                                    onValueChange={v =>
                                      setGroupDrafts(prev => ({
                                        ...prev,
                                        [grp.groupKey]: {
                                          ...d,
                                          batchRates: { ...d.batchRates, [p.id]: v }
                                        }
                                      }))
                                    }
                                    className="w-24 px-2 py-1 text-right font-mono tabular-nums border border-slate-300 rounded-md bg-white"
                                  />
                                </td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                                  {fmtCurr(lineGross)}
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleDismissPendingLine(p.id)}
                                    className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                                    title={`Remove batch ${p.batchRef || p.id} from pending queue`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!pendingOnly && (
        <>
      {showPayrollForm && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-slatebrand-700 text-white">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Record Worker Wages &amp; Salary Payment</h3>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPayrollForm(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition"
              aria-label="Close payroll form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handlePostManual} className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={e => setDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Employee / Operator</label>
                <select
                  value={employeeId}
                  onChange={e => handleEmpChange(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Select Employee --</option>
                  {state.employees.map(emp => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.wageType})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {selectedEmp?.wageType === 'Piece-Rate' ? 'Pieces Produced' : selectedEmp?.wageType === 'Monthly Salary' ? 'Months' : 'Days Worked'}
                </label>
                <NumericInput
                  min={0.5}
                  step="0.5"
                  value={qtyOrDays}
                  onValueChange={v => setQtyOrDays(v > 0 ? String(v) : '')}
                  placeholder="Enter qty / days"
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>

              {selectedEmp?.wageType === 'Piece-Rate' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Item (For Piece Rate)</label>
                  <select
                    value={pieceItemCode}
                    onChange={e => {
                      const code = e.target.value;
                      setPieceItemCode(code);
                      const it = state.items.find(i => i.code === code);
                      if (it && Number(it.pieceRate) > 0) setRate(String(it.pieceRate));
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Select Item Piece Rate --</option>
                    {state.items
                      .filter(i => i.category !== 'Trading Item')
                      .map(it => (
                        <option key={it.code} value={it.code}>
                          {it.name} ({fmtRate(it.pieceRate || 0)}/pc)
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Rate (Rs.)</label>
                <NumericInput
                  min={0}
                  step="any"
                  value={rate}
                  onValueChange={v => setRate(v > 0 ? String(v) : '')}
                  placeholder="Enter rate"
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Advance Recovery (Loan Bal: {fmtCurr(selectedEmp?.loanBalance || 0)})
                </label>
                <NumericInput
                  min={0}
                  max={selectedEmp?.loanBalance || undefined}
                  step="50"
                  value={advanceDeduction}
                  onValueChange={v => setAdvanceDeduction(v > 0 ? String(v) : '')}
                  placeholder="Optional"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Ref (Optional)</label>
                <input
                  type="text"
                  value={batchRef}
                  onChange={e => setBatchRef(e.target.value)}
                  placeholder="e.g. PRD-002"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Paid From Account</label>
                <select
                  value={accountId}
                  onChange={e => setAccountId(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Select Account --</option>
                  {state.accounts.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end">
                <div className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs flex justify-between items-center">
                  <span className="text-slate-500">Net Payable:</span>
                  <strong className="font-mono tabular-nums text-sm text-emerald-700">{fmtCurr(netPayable)}</strong>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPayrollForm(false)}
                className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Post &amp; Pay Wages</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">Posted Payroll &amp; Operator Wages Register</h3>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPayrollForm(prev => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Record Payroll &amp; Wages</span>
            </button>
            <ExportButtons onExport={handleExport} />
          </div>
        </div>

        <FilterBar
          filterState={filters}
          onChange={(f, v) => setFilters(prev => ({ ...prev, [f]: v }))}
          onReset={() => setFilters({ dateFrom: '', dateTo: '', wageType: 'All', employee: 'All', search: '' })}
          selects={[
            { field: 'wageType', label: 'Wage Type', options: ['All', 'Piece-Rate', 'Daily Wage', 'Monthly Salary'] },
            { field: 'employee', label: 'Employee', options: ['All', ...state.employees.map(e => e.name)] }
          ]}
          searchPlaceholder="Search Pay ID, employee, batch ref..."
          totalCount={postedPayrolls.length}
          filteredCount={filteredPayrolls.length}
        />

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Pay ID / Date</th>
                <th className="px-4 py-3 font-semibold">Employee &amp; Machine</th>
                <th className="px-4 py-3 font-semibold">Wage Basis</th>
                <th className="px-4 py-3 font-semibold text-right">Qty / Days</th>
                <th className="px-4 py-3 font-semibold text-right">Rate</th>
                <th className="px-4 py-3 font-semibold text-right">Gross</th>
                <th className="px-4 py-3 font-semibold text-right">Adv. Ded</th>
                <th className="px-4 py-3 font-semibold text-right">Net Paid</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPayrolls.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    No posted payroll entries match your filters.
                  </td>
                </tr>
              ) : (
                filteredPayrolls.map(p => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-slatebrand-700">{p.id}</div>
                      <div className="text-[11px] text-slate-500">{p.date}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{p.employeeName}</div>
                      <div className="text-[11px] text-slate-500">
                        {p.machine} {p.batchRef ? `· ${p.batchRef}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{p.wageType}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{fmtNum(p.qtyOrDays)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{fmtRate(p.rate)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">{fmtCurr(p.grossWages)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700">
                      {p.advanceDeduction > 0 ? `-${fmtCurr(p.advanceDeduction)}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-emerald-700">
                      {fmtCurr(p.netPayable)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          setEditPayrollDraft({
                            id: p.id,
                            date: p.date,
                            employeeId:
                              p.employeeId ||
                              state.employees.find(em => em.name === p.employeeName)?.id ||
                              state.employees[0]?.id ||
                              '',
                            employeeName: p.employeeName,
                            isProductionDerived: Boolean(p.sourceModule === 'Production' || p.batchRef),
                            batchRef: p.batchRef || '',
                            qtyOrDays: Number(p.qtyOrDays) || 0,
                            rate: Number(p.rate) || 0,
                            advanceDeduction: Number(p.advanceDeduction) || 0,
                            accountId: p.accountId || state.accounts[0]?.id || ''
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slatebrand-700 bg-slatebrand-50 hover:bg-slatebrand-100 border border-slatebrand-200 rounded-md"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editPayrollDraft && (() => {
        const d = editPayrollDraft;
        const editEmp = state.employees.find(e => e.id === d.employeeId);
        const editGross = (Number(d.qtyOrDays) || 0) * (Number(d.rate) || 0);
        const editNet = Math.max(0, editGross - (Number(d.advanceDeduction) || 0));

        const handleSavePayrollEdit = (e: React.FormEvent) => {
          e.preventDefault();
          let errMsg = '';
          let finalNet = editNet;
          setState(prev => {
            const res = updatePayrollEntry(prev, {
              id: d.id,
              date: d.date,
              employeeId: d.employeeId,
              batchRef: d.batchRef,
              qtyOrDays: d.qtyOrDays,
              rate: d.rate,
              advanceDeduction: d.advanceDeduction,
              accountId: d.accountId
            });
            if (!res.ok) {
              errMsg = res.error;
              return prev;
            }
            finalNet = res.netPayable;
            return res.state;
          });
          if (errMsg) {
            onNotify(errMsg, 'error');
            return;
          }
          onNotify(`Updated payroll ${d.id} (${d.date} · ${fmtCurr(finalNet)}).`, 'success');
          setEditPayrollDraft(null);
        };

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-xl overflow-hidden my-auto">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900">Edit Payroll Entry — {d.id}</h4>
                <button
                  type="button"
                  onClick={() => setEditPayrollDraft(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSavePayrollEdit} className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                    <input
                      type="date"
                      value={d.date}
                      onChange={e => setEditPayrollDraft(prev => (prev ? { ...prev, date: e.target.value } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Employee / Operator</label>
                    {d.isProductionDerived && d.employeeId ? (
                      <div className="px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                        <span>{editEmp?.name || d.employeeName}</span>
                        <span className="text-[11px] font-normal text-slate-500">Recorded in Production</span>
                      </div>
                    ) : (
                      <select
                        value={d.employeeId}
                        onChange={e =>
                          setEditPayrollDraft(prev => (prev ? { ...prev, employeeId: e.target.value } : prev))
                        }
                        required
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        {state.employees.map(emp => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name} ({emp.wageType})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {editEmp?.wageType === 'Piece-Rate'
                        ? 'Pieces Produced'
                        : editEmp?.wageType === 'Monthly Salary'
                          ? 'Months'
                          : 'Days Worked'}
                    </label>
                    <NumericInput
                      min={0.5}
                      step="0.5"
                      value={d.qtyOrDays}
                      onValueChange={val => setEditPayrollDraft(prev => (prev ? { ...prev, qtyOrDays: val } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Rate (Rs.)</label>
                    <NumericInput
                      min={0}
                      step="any"
                      value={d.rate}
                      onValueChange={val => setEditPayrollDraft(prev => (prev ? { ...prev, rate: val } : prev))}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Advance Deduction (Rs.)</label>
                    <NumericInput
                      min={0}
                      step="50"
                      value={d.advanceDeduction}
                      onValueChange={val =>
                        setEditPayrollDraft(prev => (prev ? { ...prev, advanceDeduction: val } : prev))
                      }
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Paid From Account</label>
                    <select
                      value={d.accountId}
                      onChange={e => setEditPayrollDraft(prev => (prev ? { ...prev, accountId: e.target.value } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {state.accounts.map(a => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Ref (Optional)</label>
                    <input
                      type="text"
                      value={d.batchRef}
                      onChange={e => setEditPayrollDraft(prev => (prev ? { ...prev, batchRef: e.target.value } : prev))}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <span>Gross: <strong className="font-mono">{fmtCurr(editGross)}</strong></span>
                  <span>Net Payable: <strong className="font-mono text-emerald-700">{fmtCurr(editNet)}</strong></span>
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditPayrollDraft(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
        </>
      )}
    </div>
  );
};
