import React, { useEffect, useMemo, useState } from 'react';
import { BellRing, BookOpen, CalendarRange, ChevronDown, ChevronUp, Droplets, Pencil, Plus, Scale, Trash2, X } from 'lucide-react';
import { EmptySetupBanner, ExportButtons, FilterBar, NumericInput } from '../components/SharedUI';
import { ProductionScheduleModal } from '../components/ProductionScheduleModal';
import {
  deleteConsumableAllocation,
  deleteProductionEntry,
  postConsumableAllocation,
  postProductionBatch,
  updateConsumableAllocation,
  updateProductionEntry
} from '../actions';
import {
  computeConsumableAllocations,
  computeExpenseAllocations,
  getDefaultStandard,
  getPoolSuggestedPeriodStart,
  getStandardById,
  getStandardForItem,
  getStandardProcessLabels,
  groupPendingPayrollsByOperator,
  isConsumablePool,
  isWastageReplacementPool,
  matchesBatchRef,
  previewConsumableAllocation
} from '../engine';
import type {
  ConfigSubTab,
  ConsumableAllocationBasis,
  ConsumableAllocationRecord,
  ERPState,
  RouteId,
  ToastType
} from '../types';
import { downloadSpreadsheet, fmtCurr, fmtNum, fmtRate, matchesDateRange, matchesSearch } from '../utils';

interface ProductionViewProps {
  state: ERPState;
  updateState: (updater: (prev: ERPState) => ERPState) => void;
  onNavigate: (route: RouteId, subTab?: ConfigSubTab) => void;
  onOpenMaterialLedger?: (poolId: string) => void;
  onConfirmAction?: (opts: { title: string; message: string; okLabel?: string; onConfirm: () => void }) => void;
  initialSubTab?: 'batches' | 'consumables';
  preselectedConsumablePoolId?: string;
  onConsumeNavigationHandled?: () => void;
  showToast: (msg: string, type?: ToastType) => void;
}

export const ProductionView: React.FC<ProductionViewProps> = ({
  state,
  updateState,
  onNavigate,
  onOpenMaterialLedger,
  onConfirmAction,
  initialSubTab,
  preselectedConsumablePoolId,
  onConsumeNavigationHandled,
  showToast
}) => {
  const [showBatchForm, setShowBatchForm] = useState(true);
  const [showScheduleModal, setShowScheduleModal] = useState(false);

  const kgRawMaterials = state.rawMaterials.filter(
    r => r.unit === 'KG' && !isConsumablePool(state, r) && !isWastageReplacementPool(r)
  );
  const consumablePools = useMemo(
    () => (state.rawMaterials || []).filter(r => isConsumablePool(state, r)),
    [state]
  );
  const defaultStd = getDefaultStandard(state);
  const manufacturedItems = state.items.filter(i => i.category !== 'Trading Item');
  const firstItem = manufacturedItems[0];
  const todayStr = new Date().toISOString().slice(0, 10);

  const resolveItemOperatorName = (it?: (typeof state.items)[number] | null) => {
    if (!it) return '';
    if (it.assignedEmployeeId) {
      const emp = state.employees.find(e => e.id === it.assignedEmployeeId);
      if (emp) return emp.name;
    }
    return it.assignedEmployeeName || '';
  };

  const firstMatchedRm = firstItem
    ? kgRawMaterials.find(
        r => r.id === firstItem.linkedRawMaterialId || r.name === firstItem.linkedRawMaterial
      ) || null
    : null;
  const firstResolvedStd = firstItem
    ? getStandardForItem(state, firstItem, firstMatchedRm)
    : defaultStd;

  // Daily Production Batch Form state
  const [date, setDate] = useState(todayStr);
  const [stdId, setStdId] = useState(firstResolvedStd.id);
  const [rawId, setRawId] = useState(firstMatchedRm?.id || kgRawMaterials[0]?.id || '');
  const [itemCode, setItemCode] = useState(firstItem?.code || '');
  const [operatorName, setOperatorName] = useState(() => resolveItemOperatorName(firstItem));
  const [qtyProduced, setQtyProduced] = useState(500);
  const [rawUsedKg, setRawUsedKg] = useState(265);
  const [notes, setNotes] = useState('');
  const [editBatchDraft, setEditBatchDraft] = useState<{
    id: string;
    date: string;
    stdId: string;
    rawId: string;
    itemCode: string;
    operatorName: string;
    qtyProduced: number;
    rawUsedKg: number;
    notes: string;
  } | null>(null);
  const [deleteBatchDraft, setDeleteBatchDraft] = useState<{
    id: string;
    date: string;
    itemName: string;
    qtyProduced: number;
    rawUsedKg: number;
    rawMaterialName: string;
    operatorName: string;
    reason: string;
  } | null>(null);

  const [filters, setFilters] = useState<Record<string, string>>({
    dateFrom: '',
    dateTo: '',
    ownership: 'All',
    standardId: 'All',
    operator: 'All',
    search: ''
  });

  // Consumable Consumption & Weight Allocation Form state
  const firstPoolId = consumablePools[0]?.id || '';
  const [allocPoolId, setAllocPoolId] = useState(firstPoolId);
  const [allocQty, setAllocQty] = useState(0);
  const [allocEntryDate, setAllocEntryDate] = useState(todayStr);
  const [allocPeriodFrom, setAllocPeriodFrom] = useState(() =>
    firstPoolId ? getPoolSuggestedPeriodStart(state, firstPoolId) || todayStr : todayStr
  );
  const [allocPeriodTo, setAllocPeriodTo] = useState(todayStr);
  const [allocStdFilter, setAllocStdFilter] = useState('All');
  const [allocBasis, setAllocBasis] = useState<ConsumableAllocationBasis>('Finished Weight (kg)');
  const [allocNotes, setAllocNotes] = useState('');
  const [expandedAllocId, setExpandedAllocId] = useState<string | null>(null);
  const [allocFilters, setAllocFilters] = useState<Record<string, string>>({
    dateFrom: '',
    dateTo: '',
    poolId: 'All',
    basis: 'All',
    search: ''
  });
  const [editAllocDraft, setEditAllocDraft] = useState<{
    id: string;
    entryDate: string;
    periodFrom: string;
    periodTo: string;
    poolId: string;
    qtyConsumed: number;
    standardIdFilter: string;
    allocationBasis: ConsumableAllocationBasis;
    notes: string;
    oldPoolId: string;
    oldQtyConsumed: number;
  } | null>(null);

  const applySuggestedRawForBatch = (nextQty: number, nextItemCode: string, nextStdId: string) => {
    const it = state.items.find(i => i.code === nextItemCode);
    const std = getStandardById(state, nextStdId);
    if (!it) return;
    const finWt = nextQty * Number(it.unitWeightKg);
    const denom = Math.max(0.01, 1 - Number(std.wastagePct) / 100);
    setRawUsedKg(Number((finWt / denom).toFixed(2)));
  };

  useEffect(() => {
    const targetItem = manufacturedItems.find(i => i.code === itemCode) || firstItem;
    if (!targetItem) return;
    if (!itemCode) {
      setItemCode(targetItem.code);
      const matchedRm = kgRawMaterials.find(
        r => r.id === targetItem.linkedRawMaterialId || r.name === targetItem.linkedRawMaterial
      );
      if (matchedRm) setRawId(matchedRm.id);
      const resolvedStd = getStandardForItem(state, targetItem, matchedRm || null);
      setStdId(resolvedStd.id);
      setOperatorName(resolveItemOperatorName(targetItem));
      applySuggestedRawForBatch(qtyProduced, targetItem.code, resolvedStd.id);
      return;
    }
    const assignedOp = resolveItemOperatorName(targetItem);
    if (assignedOp && !operatorName) {
      setOperatorName(assignedOp);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.items.length, state.rawMaterials.length, firstItem?.code, firstItem?.assignedEmployeeId, firstItem?.assignedEmployeeName]);

  useEffect(() => {
    if (firstItem) {
      applySuggestedRawForBatch(qtyProduced, firstItem.code, firstResolvedStd.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!allocPoolId && consumablePools[0]?.id) {
      const pid = consumablePools[0].id;
      setAllocPoolId(pid);
      const suggestedFrom = getPoolSuggestedPeriodStart(state, pid);
      if (suggestedFrom) setAllocPeriodFrom(suggestedFrom);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consumablePools.length]);

  useEffect(() => {
    if (initialSubTab || preselectedConsumablePoolId) {
      onConsumeNavigationHandled?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSubTab, preselectedConsumablePoolId]);

  const handleItemChange = (nextCode: string) => {
    setItemCode(nextCode);
    const it = state.items.find(i => i.code === nextCode);
    let matchedRm = null;
    if (it) {
      matchedRm = kgRawMaterials.find(
        r => r.id === it.linkedRawMaterialId || r.name === it.linkedRawMaterial
      );
      if (matchedRm) setRawId(matchedRm.id);
      setOperatorName(resolveItemOperatorName(it));
    } else {
      setOperatorName('');
    }
    const resolvedStd = getStandardForItem(state, it || null, matchedRm || null);
    setStdId(resolvedStd.id);
    applySuggestedRawForBatch(qtyProduced, nextCode, resolvedStd.id);
  };

  const handleRawChange = (nextRawId: string) => {
    setRawId(nextRawId);
    const rm = state.rawMaterials.find(r => r.id === nextRawId);
    const it = state.items.find(i => i.code === itemCode);
    const resolvedStd = getStandardForItem(state, it || null, rm || null);
    setStdId(resolvedStd.id);
    applySuggestedRawForBatch(qtyProduced, itemCode, resolvedStd.id);
  };

  const handleQtyChange = (nextQty: number) => {
    setQtyProduced(nextQty);
    applySuggestedRawForBatch(nextQty, itemCode, stdId);
  };

  const handleAllocPoolChange = (nextPoolId: string) => {
    setAllocPoolId(nextPoolId);
    const suggestedFrom = getPoolSuggestedPeriodStart(state, nextPoolId);
    if (suggestedFrom) {
      setAllocPeriodFrom(suggestedFrom);
    }
  };

  const activeStd = getStandardById(state, stdId);
  const labels = getStandardProcessLabels(activeStd);
  const activeItem = state.items.find(i => i.code === itemCode);
  const finWt = activeItem ? qtyProduced * Number(activeItem.unitWeightKg) : 0;
  const wastageKg = rawUsedKg - finWt;
  const wastagePct = rawUsedKg > 0 ? (wastageKg / rawUsedKg) * 100 : 0;
  const invalidMass = wastageKg < 0;
  const highWastage = wastagePct > Number(activeStd.wastagePct) + 0.05;

  const missingPrereqs = kgRawMaterials.length === 0 || manufacturedItems.length === 0;

  const handleAddProduction = (e: React.FormEvent) => {
    e.preventDefault();
    const rawMat = state.rawMaterials.find(r => r.id === rawId);
    const item = state.items.find(i => i.code === itemCode);
    const std = getStandardById(state, stdId);

    let errMsg = '';
    let createdBatchId = '';
    let wageFlagMsg = '';

    updateState(prev => {
      const res = postProductionBatch(prev, {
        date,
        stdId,
        rawId,
        itemCode,
        operatorName,
        qtyProduced,
        rawUsedKg,
        notes
      });
      if (!res.ok) {
        errMsg = res.error;
        return prev;
      }
      createdBatchId = res.batchId;
      wageFlagMsg = res.wageFlagMsg;
      return res.state;
    });

    if (errMsg) {
      showToast(errMsg, 'error');
      return;
    }

    setNotes('');
    showToast(
      `Batch ${createdBatchId} (${std.material}) posted: +${qtyProduced} pcs ${item?.name || itemCode}, -${rawUsedKg} kg ${rawMat?.name || ''}.${wageFlagMsg}`,
      'success'
    );
  };

  const handlePostAllocation = (e: React.FormEvent) => {
    e.preventDefault();
    let errMsg = '';
    let allocId = '';
    let batchCount = 0;
    let totalCost = 0;

    updateState(prev => {
      const res = postConsumableAllocation(prev, {
        entryDate: allocEntryDate,
        periodFrom: allocPeriodFrom,
        periodTo: allocPeriodTo,
        poolId: allocPoolId,
        qtyConsumed: allocQty,
        standardIdFilter: allocStdFilter,
        allocationBasis: allocBasis,
        notes: allocNotes
      });
      if (!res.ok) {
        errMsg = res.error;
        return prev;
      }
      allocId = res.allocId;
      batchCount = res.batchCount;
      totalCost = res.totalCost;
      return res.state;
    });

    if (errMsg) {
      showToast(errMsg, 'error');
      return;
    }

    const poolObj = state.rawMaterials.find(r => r.id === allocPoolId);
    setAllocQty(0);
    setAllocNotes('');
    showToast(
      `Posted ${allocId}: ${fmtNum(allocQty, 2)} ${poolObj?.unit || ''} ${poolObj?.name || ''} allocated across ${batchCount} batch(es) (${fmtCurr(totalCost)}).`,
      'success'
    );
  };

  const handleDeleteAllocation = (rec: ConsumableAllocationRecord) => {
    const runDelete = () => {
      let errMsg = '';
      let msg = '';
      updateState(prev => {
        const res = deleteConsumableAllocation(prev, rec.id);
        if (!res.ok) {
          errMsg = res.error;
          return prev;
        }
        msg = `Reversed ${res.allocId}: restored +${fmtNum(res.restoredQty, 2)} ${res.unit} to ${res.poolName}.`;
        return res.state;
      });
      if (errMsg) {
        showToast(errMsg, 'error');
      } else if (msg) {
        showToast(msg, 'info');
      }
    };

    if (onConfirmAction) {
      onConfirmAction({
        title: `Reverse Allocation ${rec.id}?`,
        message: `Reverse ${rec.id} (${fmtNum(rec.qtyConsumed, 2)} ${rec.unit} ${rec.poolName})? This will restore +${fmtNum(rec.qtyConsumed, 2)} ${rec.unit} back into ${rec.poolName} stock and remove the batch allocations.`,
        okLabel: 'Reverse & Restore Stock',
        onConfirm: runDelete
      });
    } else {
      runDelete();
    }
  };

  const filteredProductions = (state.productions || []).filter(p => {
    if (!matchesDateRange(p.date, filters.dateFrom, filters.dateTo)) return false;
    if (filters.ownership !== 'All' && p.ownershipType !== filters.ownership) return false;
    if (filters.standardId !== 'All' && (p.standardId || '') !== filters.standardId) return false;
    if (filters.operator !== 'All' && (p.operatorName || '') !== filters.operator) return false;
    return matchesSearch(filters.search, [
      p.id,
      p.date,
      p.itemCode,
      p.itemName,
      p.rawMaterialName,
      p.partyName,
      p.operatorName,
      p.machine,
      p.standardId,
      p.standardMaterial,
      p.notes
    ]);
  });

  const consAllocMap = useMemo(() => computeConsumableAllocations(state), [state]);
  const expAlloc = useMemo(() => computeExpenseAllocations(state), [state]);

  const liveAllocPreview = useMemo(
    () =>
      previewConsumableAllocation(state, {
        poolId: allocPoolId,
        qtyConsumed: allocQty,
        periodFrom: allocPeriodFrom,
        periodTo: allocPeriodTo,
        standardIdFilter: allocStdFilter,
        allocationBasis: allocBasis
      }),
    [state, allocPoolId, allocQty, allocPeriodFrom, allocPeriodTo, allocStdFilter, allocBasis]
  );

  const selectedAllocPool = consumablePools.find(p => p.id === allocPoolId) || null;

  const filteredAllocations = (state.consumableAllocations || []).filter(a => {
    if (!matchesDateRange(a.entryDate || a.periodTo, allocFilters.dateFrom, allocFilters.dateTo)) return false;
    if (allocFilters.poolId !== 'All' && a.poolId !== allocFilters.poolId) return false;
    if (allocFilters.basis !== 'All' && a.allocationBasis !== allocFilters.basis) return false;
    return matchesSearch(allocFilters.search, [
      a.id,
      a.entryDate,
      a.periodFrom,
      a.periodTo,
      a.poolId,
      a.poolName,
      a.standardIdFilter,
      a.notes,
      ...(a.batchAllocations || []).map(b => `${b.batchId} ${b.itemName}`)
    ]);
  });

  const handleExport = (format: 'xls' | 'csv') => {
    downloadSpreadsheet(
      'Production_Batches',
      'Production Batches',
      [
        'Batch ID',
        'Date',
        'Standard',
        'Ownership',
        'Party',
        'Raw Material',
        'Item Code',
        'Item Name',
        'Operator',
        'Qty Pcs',
        'Unit Wt kg',
        'Raw Used kg',
        'Finished kg',
        'Wastage kg',
        'Wastage %',
        'Allocated Period OH (Rs.)',
        'Allocated OH / Pc (Rs.)',
        'Payroll Ref',
        'Notes'
      ],
      filteredProductions.map(p => {
        const payRef = (state.payrolls || []).find(pay => matchesBatchRef(pay.batchRef, p.id));
        const batchExpAlloc = expAlloc.byBatchId[p.id]?.totalAllocatedRs || 0;
        const ohPc = (Number(p.qtyProduced) || 0) > 0 ? batchExpAlloc / Number(p.qtyProduced) : 0;

        return [
          p.id,
          p.date,
          p.standardId || '',
          p.ownershipType,
          p.partyName,
          p.rawMaterialName,
          p.itemCode || '',
          p.itemName,
          p.operatorName || '',
          Number(p.qtyProduced),
          Number(p.unitWeightKg),
          Number(p.rawUsedKg),
          Number(p.finishedWeightKg),
          Number(p.wastageKg),
          Number((p.wastagePct || 0).toFixed(2)),
          Number(batchExpAlloc.toFixed(2)),
          Number(ohPc.toFixed(2)),
          payRef ? `${payRef.id} (${payRef.paymentStatus})` : 'None',
          p.notes || ''
        ];
      }),
      format,
      msg => showToast(msg, 'success')
    );
  };

  const handleExportAllocations = (format: 'xls' | 'csv') => {
    downloadSpreadsheet(
      'Consumable_Weight_Allocations',
      'Consumable Allocations',
      [
        'Alloc ID',
        'Entry Date',
        'Period From',
        'Period To',
        'Consumable Pool',
        'Qty Consumed',
        'Unit',
        'Unit Rate (Rs.)',
        'Total Cost (Rs.)',
        'Standard Filter',
        'Allocation Basis',
        'Total Weight (kg)',
        'Actual Rate (/kg)',
        'Std Target (/kg)',
        'Efficiency Variance (%)',
        'Batches Count',
        'Notes'
      ],
      filteredAllocations.map(a => [
        a.id,
        a.entryDate,
        a.periodFrom,
        a.periodTo,
        a.poolName,
        Number(a.qtyConsumed),
        a.unit,
        Number(a.unitRate),
        Number(a.totalCost),
        a.standardIdFilter,
        a.allocationBasis,
        Number(a.totalBasisWeightKg),
        Number(a.actualRatePerKg),
        a.stdTargetPerKg ?? '',
        a.efficiencyVariancePct ?? '',
        (a.batchAllocations || []).length,
        a.notes || ''
      ]),
      format,
      msg => showToast(msg, 'success')
    );
  };

  const pendingWageReferrals = useMemo(
    () => (state.payrolls || []).filter(p => p.paymentStatus === 'Pending Approval'),
    [state.payrolls]
  );
  const pendingOperatorGroups = useMemo(() => groupPendingPayrollsByOperator(state), [state]);
  const totalAllocatedConsumableCost = useMemo(
    () => (state.consumableAllocations || []).reduce((s, a) => s + (Number(a.totalCost) || 0), 0),
    [state.consumableAllocations]
  );
  const totalAllocatedWeightKg = useMemo(
    () => (state.consumableAllocations || []).reduce((s, a) => s + (Number(a.totalBasisWeightKg) || 0), 0),
    [state.consumableAllocations]
  );

  const totalFilteredPcs = useMemo(
    () => filteredProductions.reduce((s, p) => s + (Number(p.qtyProduced) || 0), 0),
    [filteredProductions]
  );
  const totalFilteredFinishedKg = useMemo(
    () => filteredProductions.reduce((s, p) => s + (Number(p.finishedWeightKg) || 0), 0),
    [filteredProductions]
  );
  const totalFilteredRawKg = useMemo(
    () => filteredProductions.reduce((s, p) => s + (Number(p.rawUsedKg) || 0), 0),
    [filteredProductions]
  );
  const totalFilteredWastageKg = useMemo(
    () => filteredProductions.reduce((s, p) => s + (Number(p.wastageKg) || 0), 0),
    [filteredProductions]
  );
  const avgWastagePct = totalFilteredRawKg > 0 ? (totalFilteredWastageKg / totalFilteredRawKg) * 100 : 0;

  return (
    <div className="space-y-6">
      {/* Top Summary & KPI Card */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Daily Production Batches
          </h2>
          <p className="text-[11px] text-slate-500">
            {state.productions.length} batch{state.productions.length === 1 ? '' : 'es'} recorded
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <div className="text-right">
            <div className="text-[11px] font-semibold text-slate-500">Total Output</div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
              {fmtNum(totalFilteredPcs)} pcs
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] font-semibold text-slate-500">Finished Weight</div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
              {fmtNum(totalFilteredFinishedKg, 1)} kg
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] font-semibold text-slate-500">Avg Wastage</div>
            <div
              className={`text-lg font-bold font-mono tabular-nums ${
                avgWastagePct > Number(activeStd.wastagePct) ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {avgWastagePct.toFixed(2)}%
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowScheduleModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition"
            >
              <CalendarRange className="w-3.5 h-3.5" />
              <span>30-Day Schedule</span>
            </button>
            <button
              type="button"
              onClick={() => setShowBatchForm(v => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
            >
              {showBatchForm ? <ChevronUp className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{showBatchForm ? 'Hide Form' : 'New Batch'}</span>
            </button>
          </div>
        </div>
      </div>

      <>
          {kgRawMaterials.length === 0 && (
            <EmptySetupBanner
              title="No Base Raw Material Pools (KG) Found"
              description="Before recording production, create at least one KG Raw Material pool (e.g. Own Silver Stock, Party Silver, or Steel Sheets) in Raw Material Inventory."
              buttonLabel="Add Raw Material Pools"
              onNavigate={onNavigate}
              targetRoute="raw_materials"
            />
          )}
          {manufacturedItems.length === 0 && (
            <EmptySetupBanner
              title="No Finished Production Items Configured"
              description="Define your finished items (unit weight in kg, piece rate, default rates, and linked raw material) in Finished Goods Inventory first."
              buttonLabel="Add Production Items"
              onNavigate={onNavigate}
              targetRoute="finished_goods"
            />
          )}

          {/* Collapsible Record Batch Form */}
          {showBatchForm && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Record Production Batch</h3>
                  <p className="text-xs text-slate-500">
                    Enforced mass-balance: Raw Used = Finished Weight + Wastage. Linked Material: <span className="font-medium text-slate-700">{activeItem?.name ? `${activeItem.name} → ` : ''}{kgRawMaterials.find(r => r.id === rawId)?.name || 'Raw Material'}</span> (Material Wastage Norm: <span className="font-mono font-semibold text-emerald-700">{activeStd.wastagePct}%</span>).
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowBatchForm(false)}
                    className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/60 transition"
                    title="Minimize Form"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <form onSubmit={handleAddProduction} className="p-5 space-y-4">
                {/* Row 1: Production Context & Setup */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Date *</label>
                    <input
                      type="date"
                      value={date}
                      onChange={e => setDate(e.target.value)}
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Finished Production Item *</label>
                    <select
                      value={itemCode}
                      onChange={e => handleItemChange(e.target.value)}
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {manufacturedItems.length === 0 ? (
                        <option value="">— Add Manufactured Items First —</option>
                      ) : (
                        manufacturedItems.map(it => (
                          <option key={it.code} value={it.code}>
                            {it.name} ({it.unitWeightKg} kg/pc)
                          </option>
                        ))
                      )}
                    </select>
                    {activeItem && Number(activeItem.pieceRate) > 0 && (
                      <p className="text-[11px] text-slate-500 mt-1">
                        Piece Rate: <span className="font-mono font-semibold text-slate-800">{fmtRate(activeItem.pieceRate)}/pc</span>
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Source Raw Material Pool *</label>
                    <select
                      value={rawId}
                      onChange={e => handleRawChange(e.target.value)}
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {kgRawMaterials.length === 0 ? (
                        <option value="">— Add KG Raw Material Pool First —</option>
                      ) : (
                        kgRawMaterials.map(rm => (
                          <option key={rm.id} value={rm.id}>
                            {rm.name} ({rm.ownershipType === 'Party Material' ? rm.partyName : 'Own'} — Avail: {fmtNum(rm.qty, 1)} kg)
                          </option>
                        ))
                      )}
                    </select>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Material Wastage Norm: <span className="font-semibold text-emerald-700 font-mono">{activeStd.wastagePct}%</span>
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Machine / Operator</label>
                    <select
                      value={operatorName}
                      onChange={e => setOperatorName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">— Unassigned / General Floor —</option>
                      {state.employees.map(emp => (
                        <option key={emp.id} value={emp.name}>
                          {emp.name} — {emp.machine}
                        </option>
                      ))}
                    </select>
                    {activeItem?.assignedMachine && (
                      <p className="text-[11px] text-slate-500 mt-1">
                        Assigned Machine: <span className="font-semibold text-slate-700">{activeItem.assignedMachine}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Row 2: Production Quantities & Mass Balance */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Qty Produced (Pcs) *</label>
                    <NumericInput
                      min={1}
                      step="1"
                      value={qtyProduced}
                      onValueChange={handleQtyChange}
                      required
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Finished Weight (kg)</label>
                    <input
                      type="text"
                      value={finWt.toFixed(3)}
                      readOnly
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 text-slate-700 border border-slate-300 rounded-lg"
                    />
                    <p className="text-[11px] text-slate-500 mt-1 font-mono">
                      {activeItem ? `${activeItem.unitWeightKg} kg/pc` : '0 kg/pc'}
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Raw Material Used (kg) *</label>
                    <NumericInput
                      min={0.1}
                      step="0.01"
                      value={rawUsedKg}
                      onValueChange={setRawUsedKg}
                      required
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Norm Basis: <span className="font-mono text-slate-700">{Number(activeStd.wastagePct)}%</span> auto-suggest
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Calculated Wastage / Scrap</label>
                    <input
                      type="text"
                      value={`${wastageKg.toFixed(2)} kg (${wastagePct.toFixed(2)}%)`}
                      readOnly
                      className={`w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-slate-50 font-semibold ${
                        invalidMass ? 'text-rose-600' : highWastage ? 'text-amber-700' : 'text-slate-800'
                      }`}
                    />
                    <p
                      className={`text-[11px] mt-1 font-medium ${
                        invalidMass ? 'text-rose-600' : highWastage ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {invalidMass
                        ? 'Raw Used < Finished Weight'
                        : highWastage
                          ? `Exceeds norm (${activeStd.wastagePct}%)`
                          : `Within norm (≤ ${activeStd.wastagePct}%)`}
                    </p>
                  </div>
                </div>

                {/* Mass-Balance Live Preview Bar */}
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs">
                  <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                    <div>
                      <span className="text-slate-500">Mass Balance: </span>
                      <strong className={`font-mono tabular-nums ${invalidMass ? 'text-rose-600' : 'text-slate-900'}`}>
                        {rawUsedKg.toFixed(2)} kg Raw = {finWt.toFixed(2)} kg Finished + {wastageKg.toFixed(2)} kg {labels.wastageShort}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Wastage Rate: </span>
                      <strong className={`font-mono tabular-nums ${highWastage ? 'text-rose-600' : 'text-emerald-700'}`}>
                        {wastagePct.toFixed(2)}%
                      </strong>{' '}
                      <span className="text-slate-500">(Material Norm ≤ {activeStd.wastagePct}%)</span>
                    </div>
                  </div>

                  <span
                    className={`font-semibold ${
                      invalidMass
                        ? 'text-rose-600'
                        : highWastage
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    {invalidMass
                      ? 'Error: Finished Weight > Raw Used'
                      : highWastage
                        ? `Warning: ${labels.wastageShort} Exceeds Material Norm`
                        : 'Mass Balance Valid'}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <input
                    type="text"
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                    placeholder="Shift remarks / tooling, die & press or furnace observations..."
                    className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                  <button
                    type="submit"
                    disabled={missingPrereqs}
                    className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 disabled:bg-slate-300 rounded-lg shadow-xs transition shrink-0 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Post Production Batch</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {pendingWageReferrals.length > 0 && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-2.5 text-xs text-amber-950">
                <span className="p-1.5 rounded-lg bg-amber-600 text-white shrink-0">
                  <BellRing className="w-4 h-4" />
                </span>
                <div>
                  <div className="font-bold">
                    Payroll Notification: {pendingOperatorGroups.length} Operator Collective Payable{pendingOperatorGroups.length === 1 ? '' : 's'} ({pendingWageReferrals.length} Batch{pendingWageReferrals.length === 1 ? '' : 'es'})
                  </div>
                  <div className="text-amber-800 mt-0.5">
                    Pending operators:{' '}
                    {pendingOperatorGroups.slice(0, 4).map((grp, i) => (
                      <span key={grp.groupKey}>
                        {i > 0 && ', '}
                        <span className="font-semibold">{grp.employeeName}</span> ({grp.items.length} batch
                        {grp.items.length === 1 ? '' : 'es'})
                      </span>
                    ))}
                    {pendingOperatorGroups.length > 4 && ` +${pendingOperatorGroups.length - 4} more`}.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('payroll')}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-xs shrink-0"
              >
                Review in Payroll →
              </button>
            </div>
          )}

          {/* Production Batch Ledger */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Production Batch Ledger ({filteredProductions.length})
              </h3>
              <ExportButtons onExport={handleExport} />
            </div>
            <FilterBar
              filterState={filters}
              onChange={(f, v) => setFilters(prev => ({ ...prev, [f]: v }))}
              onReset={() =>
                setFilters({ dateFrom: '', dateTo: '', ownership: 'All', standardId: 'All', operator: 'All', search: '' })
              }
              showDates
              selects={[
                { field: 'ownership', label: 'Ownership', options: ['All', 'Own Material', 'Party Material'] },
                {
                  field: 'standardId',
                  label: 'Material Standard',
                  options: [
                    { value: 'All', label: 'All Standards' },
                    ...(state.standards || []).map(s => ({ value: s.id, label: `${s.id}: ${s.material}` }))
                  ]
                },
                {
                  field: 'operator',
                  label: 'Operator',
                  options: ['All', ...Array.from(new Set((state.productions || []).map(p => p.operatorName).filter(Boolean)))]
                }
              ]}
              searchPlaceholder="Search batch ID, item, material, operator, notes..."
              totalCount={state.productions.length}
              filteredCount={filteredProductions.length}
            />

            {state.productions.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">No production batches posted yet.</div>
            ) : filteredProductions.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No production batches match the selected date range or filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-3.5 py-2.5 font-semibold">Batch ID</th>
                      <th className="px-3.5 py-2.5 font-semibold">Date</th>
                      <th className="px-3.5 py-2.5 font-semibold">Finished Item</th>
                      <th className="px-3.5 py-2.5 font-semibold">Material Pool</th>
                      <th className="px-3.5 py-2.5 font-semibold">Operator</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Qty (Pcs)</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Raw Used (kg)</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Finished (kg)</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Wastage / Scrap</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Period OH</th>
                      <th className="px-3.5 py-2.5 font-semibold">Norm Check</th>
                      <th className="px-3.5 py-2.5 font-semibold">Payroll</th>
                      <th className="px-3.5 py-2.5 font-semibold text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredProductions.map(p => {
                      const overWastage = p.wastagePct > p.stdWastagePct + 0.05;
                      const batchStdLabel = p.standardMaterial ? `${p.standardId || ''} · ${p.standardMaterial}` : '';
                      const payRef = (state.payrolls || []).find(pay => matchesBatchRef(pay.batchRef, p.id));
                      const batchExpAlloc = expAlloc.byBatchId[p.id]?.totalAllocatedRs || 0;
                      const batchOhPc = (Number(p.qtyProduced) || 0) > 0 ? batchExpAlloc / Number(p.qtyProduced) : 0;
                      const batchCons = consAllocMap.byBatchId[p.id];
                      const hasLegacyLinked = Array.isArray(p.linkedConsumablesUsed) && p.linkedConsumablesUsed.length > 0;
                      const hasLegacyNumbers =
                        Number(p.furnaceOilUsed) > 0 || Number(p.lubeOilUsed) > 0 || Number(p.crucibleUsedPcs) > 0;

                      return (
                        <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-3.5 py-2.5 font-mono font-semibold text-slatebrand-700 whitespace-nowrap">
                            {p.id}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-600 whitespace-nowrap">{p.date}</td>
                          <td className="px-3.5 py-2.5">
                            <div className="font-semibold text-slate-900">{p.itemName}</div>
                            <div className="text-[11px] text-slate-500 font-mono">{p.unitWeightKg} kg/pc</div>
                          </td>
                          <td className="px-3.5 py-2.5">
                            <div className="font-medium text-slate-800">
                              {p.ownershipType === 'Party Material' ? `Party · ${p.partyName}` : 'Own Stock'}
                            </div>
                            <div className="text-[11px] text-slate-500">{p.rawMaterialName}</div>
                            {batchStdLabel && <div className="text-[10px] font-mono text-slatebrand-700">{batchStdLabel}</div>}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <div className="font-medium text-slate-800">{p.operatorName || 'General Floor'}</div>
                            {p.machine && <div className="text-[11px] text-slate-500">{p.machine}</div>}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {fmtNum(p.qtyProduced)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">{fmtNum(p.rawUsedKg, 2)}</td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                            {fmtNum(p.finishedWeightKg, 2)}
                          </td>
                          <td
                            className={`px-3.5 py-2.5 text-right font-mono tabular-nums ${
                              overWastage ? 'text-rose-600 font-bold' : 'text-slate-700'
                            }`}
                          >
                            {fmtNum(p.wastageKg, 2)} kg ({p.wastagePct.toFixed(2)}%)
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                            {batchExpAlloc > 0 ? (
                              <div>
                                <div className="font-semibold text-slatebrand-700">{fmtCurr(Math.round(batchExpAlloc))}</div>
                                <div className="text-[10px] text-slate-500">Rs. {batchOhPc.toFixed(2)}/pc</div>
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <span
                              className={`font-semibold ${
                                overWastage ? 'text-rose-700' : 'text-emerald-700'
                              }`}
                            >
                              {overWastage ? 'High Wastage' : 'Within Std'}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            {!payRef ? (
                              <span className="text-[11px] text-slate-500">No Wage Ref</span>
                            ) : payRef.paymentStatus === 'Pending Approval' ? (
                              <button
                                type="button"
                                onClick={() => onNavigate('payroll')}
                                className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 whitespace-nowrap"
                              >
                                Review ({payRef.id}) →
                              </button>
                            ) : (
                              <span className="text-[11px] font-semibold text-emerald-700">Posted ({payRef.id})</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                            <div className="inline-flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditBatchDraft({
                                    id: p.id,
                                    date: p.date,
                                    stdId: p.standardId || getDefaultStandard(state).id,
                                    rawId:
                                      p.rawMaterialId ||
                                      kgRawMaterials.find(r => r.name === p.rawMaterialName)?.id ||
                                      '',
                                    itemCode: p.itemCode || '',
                                    operatorName: p.operatorName === 'Floor Operator' ? '' : p.operatorName || '',
                                    qtyProduced: Number(p.qtyProduced) || 0,
                                    rawUsedKg: Number(p.rawUsedKg) || 0,
                                    notes: p.notes || ''
                                  })
                                }
                                className="p-1 text-slate-600 hover:text-slatebrand-700 hover:bg-slate-100 rounded transition"
                                title="Edit batch"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteBatchDraft({
                                    id: p.id,
                                    date: p.date,
                                    itemName: p.itemName,
                                    qtyProduced: Number(p.qtyProduced) || 0,
                                    rawUsedKg: Number(p.rawUsedKg) || 0,
                                    rawMaterialName: p.rawMaterialName,
                                    operatorName: p.operatorName || 'Floor Operator',
                                    reason: 'Duplicate entry'
                                  })
                                }
                                className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                                title="Remove batch & log reversal in Adjustments"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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
      </>

      {/* Edit Production Batch Modal */}
      {editBatchDraft && (() => {
        const d = editBatchDraft;
        const editStd = getStandardById(state, d.stdId);
        const editLabels = getStandardProcessLabels(editStd);
        const editItem = state.items.find(i => i.code === d.itemCode);
        const editFinWt = editItem ? (Number(d.qtyProduced) || 0) * Number(editItem.unitWeightKg) : 0;
        const editWastageKg = (Number(d.rawUsedKg) || 0) - editFinWt;
        const editWastagePct = d.rawUsedKg > 0 ? (editWastageKg / d.rawUsedKg) * 100 : 0;
        const editInvalidMass = editWastageKg < 0;

        const handleSaveBatchEdit = (e: React.FormEvent) => {
          e.preventDefault();
          let errMsg = '';
          updateState(prev => {
            const res = updateProductionEntry(prev, {
              id: d.id,
              date: d.date,
              stdId: d.stdId,
              rawId: d.rawId,
              itemCode: d.itemCode,
              operatorName: d.operatorName,
              qtyProduced: d.qtyProduced,
              rawUsedKg: d.rawUsedKg,
              notes: d.notes
            });
            if (!res.ok) {
              errMsg = res.error;
              return prev;
            }
            return res.state;
          });
          if (errMsg) {
            showToast(errMsg, 'error');
            return;
          }
          showToast(`Updated batch ${d.id} (${d.date}).`, 'success');
          setEditBatchDraft(null);
        };

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden my-auto">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900">Edit Production Batch — {d.id}</h4>
                <button
                  type="button"
                  onClick={() => setEditBatchDraft(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveBatchEdit} className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Date</label>
                    <input
                      type="date"
                      value={d.date}
                      onChange={e => setEditBatchDraft(prev => (prev ? { ...prev, date: e.target.value } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Finished Item</label>
                    <select
                      value={d.itemCode}
                      onChange={e => {
                        const nextCode = e.target.value;
                        const it = state.items.find(i => i.code === nextCode);
                        const matchedRm = kgRawMaterials.find(
                          r => r.id === it?.linkedRawMaterialId || r.name === it?.linkedRawMaterial
                        );
                        const nextRawId = matchedRm ? matchedRm.id : d.rawId;
                        const resolved = getStandardForItem(state, it || null, matchedRm || null);
                        setEditBatchDraft(prev =>
                          prev ? { ...prev, itemCode: nextCode, rawId: nextRawId, stdId: resolved.id } : prev
                        );
                      }}
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {manufacturedItems.map(it => (
                        <option key={it.code} value={it.code}>
                          {it.name} ({it.unitWeightKg} kg/pc)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Qty Produced (Pcs)</label>
                    <NumericInput
                      min={1}
                      step="1"
                      value={d.qtyProduced}
                      onValueChange={val => setEditBatchDraft(prev => (prev ? { ...prev, qtyProduced: val } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Material Wastage Norm</label>
                    <div className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-slate-50 text-slate-700 flex items-center justify-between">
                      <span className="font-medium text-slate-800">{editStd.material || 'Material'}</span>
                      <span className="font-semibold text-emerald-700">Norm ≤ {editStd.wastagePct}%</span>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Source Raw Material</label>
                    <select
                      value={d.rawId}
                      onChange={e => {
                        const nextRawId = e.target.value;
                        const rm = state.rawMaterials.find(r => r.id === nextRawId);
                        const it = state.items.find(i => i.code === d.itemCode);
                        const resolved = getStandardForItem(state, it || null, rm || null);
                        setEditBatchDraft(prev => (prev ? { ...prev, rawId: nextRawId, stdId: resolved.id } : prev));
                      }}
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {kgRawMaterials.map(rm => (
                        <option key={rm.id} value={rm.id}>
                          {rm.name} ({rm.ownershipType === 'Party Material' ? rm.partyName : 'Own'})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Operator</label>
                    <select
                      value={d.operatorName}
                      onChange={e => setEditBatchDraft(prev => (prev ? { ...prev, operatorName: e.target.value } : prev))}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">— Unassigned / General Floor —</option>
                      {state.employees.map(emp => (
                        <option key={emp.id} value={emp.name}>
                          {emp.name} — {emp.machine}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Raw Material Used (kg)</label>
                    <NumericInput
                      min={0.1}
                      step="0.01"
                      value={d.rawUsedKg}
                      onValueChange={val => setEditBatchDraft(prev => (prev ? { ...prev, rawUsedKg: val } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Finished Weight (kg)</label>
                    <input
                      type="text"
                      value={editFinWt.toFixed(3)}
                      readOnly
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-100 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">{editLabels.wastageShort} (kg)</label>
                    <input
                      type="text"
                      value={`${editWastageKg.toFixed(3)} (${editWastagePct.toFixed(2)}%)`}
                      readOnly
                      className={`w-full px-3 py-2 text-xs font-mono tabular-nums border rounded-lg ${
                        editInvalidMass ? 'bg-rose-50 text-rose-700 border-rose-300' : 'bg-slate-100 border-slate-300'
                      }`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                  <input
                    type="text"
                    value={d.notes}
                    onChange={e => setEditBatchDraft(prev => (prev ? { ...prev, notes: e.target.value } : prev))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditBatchDraft(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={editInvalidMass}
                    className="px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 disabled:bg-slate-400 rounded-lg"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}


      {deleteBatchDraft && (() => {
        const d = deleteBatchDraft;
        const handleConfirmBatchDelete = (e: React.FormEvent) => {
          e.preventDefault();
          const reason = d.reason.trim();
          if (!reason) {
            showToast('Please enter a reason before removing this batch.', 'error');
            return;
          }
          let errMsg = '';
          let adjId = '';
          updateState(prev => {
            const res = deleteProductionEntry(prev, d.id, { reason, deletedBy: 'Production' });
            if (!res.ok) {
              errMsg = res.error;
              return prev;
            }
            adjId = res.adjId;
            return res.state;
          });
          if (errMsg) {
            showToast(errMsg, 'error');
            return;
          }
          showToast(
            `Removed batch ${d.id} (+${fmtNum(d.rawUsedKg, 2)} kg restored to ${d.rawMaterialName}) and logged ${adjId}.`,
            'success'
          );
          setDeleteBatchDraft(null);
        };

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden my-auto">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-rose-50 flex items-center justify-between">
                <h4 className="text-sm font-bold text-rose-950">Remove Production Batch — {d.id}</h4>
                <button
                  type="button"
                  onClick={() => setDeleteBatchDraft(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleConfirmBatchDelete} className="p-5 space-y-4">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                  <div className="font-bold text-slate-900">
                    {d.itemName} · {fmtNum(d.qtyProduced)} pcs ({d.date})
                  </div>
                  <div className="text-slate-600">
                    Operator: {d.operatorName} · Raw Melted: {fmtNum(d.rawUsedKg, 2)} kg ({d.rawMaterialName})
                  </div>
                  <div className="text-slate-700 pt-1.5 border-t border-slate-200 mt-1.5">
                    Restores <strong>+{fmtNum(d.rawUsedKg, 2)} kg</strong> to {d.rawMaterialName}, deducts{' '}
                    <strong>-{fmtNum(d.qtyProduced)} pcs</strong> Finished Goods, removes unapproved pending wage referrals, and records the deletion permanently under Adjustments &amp; Deletions.
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Reason for Deletion <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={d.reason}
                    onChange={e => setDeleteBatchDraft(prev => (prev ? { ...prev, reason: e.target.value } : prev))}
                    required
                    placeholder="e.g. Duplicate entry"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setDeleteBatchDraft(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Confirm Remove</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
      {showScheduleModal && (
        <ProductionScheduleModal
          state={state}
          updateState={updateState}
          onClose={() => setShowScheduleModal(false)}
          showToast={showToast}
        />
      )}
    </div>
  );
};
