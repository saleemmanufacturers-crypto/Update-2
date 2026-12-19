import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ClipboardEdit,
  PlusCircle,
  SlidersHorizontal,
  Trash2,
  X
} from 'lucide-react';
import {
  deleteConsumableAllocationWithLog,
  deleteExpenseEntry,
  deletePaymentEntry,
  deletePayrollEntry,
  deleteProductionEntry,
  deletePurchaseEntry,
  deleteReceiptEntry,
  deleteSaleEntry,
  postManualAdjustment
} from '../actions';
import { ExportButtons, FilterBar, NumericInput } from '../components/SharedUI';
import { computeFinancials, isConsumablePool } from '../engine';
import type {
  AdjustmentEntryKind,
  ConfigSubTab,
  ERPState,
  OwnershipType,
  RouteId,
  ToastType
} from '../types';
import { downloadSpreadsheet, fmtCurr, fmtNum, matchesDateRange, matchesSearch } from '../utils';

interface AdjustmentsViewProps {
  state: ERPState;
  setState: React.Dispatch<React.SetStateAction<ERPState>>;
  onNavigate?: (route: RouteId, subTab?: ConfigSubTab) => void;
  onNotify: (msg: string, type?: ToastType) => void;
  userEmail?: string;
}

type DeletionModule =
  | 'Production'
  | 'Sales'
  | 'Purchases'
  | 'Consumable Allocation'
  | 'Expenses'
  | 'Payroll'
  | 'Receipts'
  | 'Payments';

type ManualEntryKind = Exclude<AdjustmentEntryKind, 'Entry Deletion'>;

interface DeletionCandidate {
  id: string;
  date: string;
  title: string;
  subtitle: string;
  impactSummary: string;
  metricLabel: string;
  reversalPreview: string;
  isLikelyDuplicate?: boolean;
  searchBlob: string;
}

const MANUAL_KINDS: Array<{ kind: ManualEntryKind; label: string; unitLabel: string; helper: string }> = [
  {
    kind: 'Raw Material Adjustment',
    label: 'Raw Material / Consumable Stock',
    unitLabel: 'Qty (KG / Ltr / Pcs)',
    helper: 'Adjusts raw alloy or consumable pool balance directly and posts a Stock Adjustment entry to Materials Ledger.'
  },
  {
    kind: 'Finished Goods Adjustment',
    label: 'Finished Goods Inventory',
    unitLabel: 'Quantity (Pcs)',
    helper: 'Adjusts finished casting pieces in Own or Party Custody inventory.'
  },
  {
    kind: 'Customer Balance Adjustment',
    label: 'Customer Receivable Ledger',
    unitLabel: 'Amount (Rs.)',
    helper: 'Increase (+) adds debit receivable; Decrease (-) posts a credit adjustment on the customer statement.'
  },
  {
    kind: 'Vendor Balance Adjustment',
    label: 'Vendor Payable Ledger',
    unitLabel: 'Amount (Rs.)',
    helper: 'Increase (+) adds credit payable; Decrease (-) reduces vendor payable balance.'
  },
  {
    kind: 'Employee Loan Adjustment',
    label: 'Employee Loan / Advance Balance',
    unitLabel: 'Amount (Rs.)',
    helper: 'Increase (+) adds an advance loan to the operator; Decrease (-) writes off or reduces loan balance.'
  },
  {
    kind: 'Cash / Bank Adjustment',
    label: 'Cash & Bank Opening / Reconciliation',
    unitLabel: 'Amount (Rs.)',
    helper: 'Adjusts Cash or Bank account balance and records a Cash / Bank Adjustment row in Cash & Banks.'
  }
];

const DELETION_MODULES: Array<{ id: DeletionModule; label: string }> = [
  { id: 'Production', label: 'Production Batches' },
  { id: 'Sales', label: 'Sales & Job-Work' },
  { id: 'Purchases', label: 'Purchases & Inward' },
  { id: 'Consumable Allocation', label: 'Consumable Allocations' },
  { id: 'Expenses', label: 'Expenses' },
  { id: 'Payroll', label: 'Payroll & Wages' },
  { id: 'Receipts', label: 'Customer Receipts' },
  { id: 'Payments', label: 'Vendor Payments' }
];

const REASON_PRESETS = ['Duplicate entry', 'Wrong date / qty posted', 'Test / accidental entry', 'Reconciliation correction'];

export const AdjustmentsView: React.FC<AdjustmentsViewProps> = ({
  state,
  setState,
  onNavigate,
  onNotify,
  userEmail
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const postedBy = userEmail ? userEmail.split('@')[0] : 'Operator';

  const [subTab, setSubTab] = useState<'delete' | 'manual'>('delete');
  const [deleteModule, setDeleteModule] = useState<DeletionModule>('Production');
  const [candidateSearch, setCandidateSearch] = useState('');
  const [candidateDateFrom, setCandidateDateFrom] = useState('');
  const [candidateDateTo, setCandidateDateTo] = useState('');

  // Modal state for confirming deletion + reason
  const [pendingDelete, setPendingDelete] = useState<{
    module: DeletionModule;
    candidate: DeletionCandidate;
  } | null>(null);
  const [deleteReason, setDeleteReason] = useState('Duplicate entry');

  // Manual Adjustment Form state
  const [adjDate, setAdjDate] = useState(today);
  const [adjKind, setAdjKind] = useState<ManualEntryKind>('Raw Material Adjustment');
  const [adjDirection, setAdjDirection] = useState<'Increase (+)' | 'Decrease (-)'>('Increase (+)');
  const [adjTargetId, setAdjTargetId] = useState<string>(state.rawMaterials[0]?.id || '');
  const [adjOwnership, setAdjOwnership] = useState<OwnershipType>('Own Material');
  const [adjPartyName, setAdjPartyName] = useState<string>(state.customers[0]?.name || '');
  const [adjValue, setAdjValue] = useState<number>(0);
  const [adjReason, setAdjReason] = useState<string>('');

  // History register filters
  const [logFilters, setLogFilters] = useState<Record<string, string>>({
    dateFrom: '',
    dateTo: '',
    entryKind: 'All',
    targetModule: 'All',
    search: ''
  });

  const fin = useMemo(() => computeFinancials(state), [state]);

  // Duplicate signature detection for Production Batches
  const prodSignatureCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of state.productions || []) {
      const sig = `${p.date}|${p.itemCode}|${Number(p.qtyProduced)}|${Number(p.rawUsedKg)}|${p.rawMaterialId}|${p.operatorName}`;
      counts.set(sig, (counts.get(sig) || 0) + 1);
    }
    return counts;
  }, [state.productions]);

  const moduleCounts = useMemo<Record<DeletionModule, number>>(
    () => ({
      Production: (state.productions || []).length,
      Sales: (state.sales || []).length,
      Purchases: (state.purchases || []).length,
      'Consumable Allocation': (state.consumableAllocations || []).length,
      Expenses: (state.expenses || []).length,
      Payroll: (state.payrolls || []).length,
      Receipts: (state.receipts || []).length,
      Payments: (state.payments || []).length
    }),
    [state]
  );

  const deletionCandidates = useMemo<DeletionCandidate[]>(() => {
    if (deleteModule === 'Production') {
      return (state.productions || []).map(p => {
        const sig = `${p.date}|${p.itemCode}|${Number(p.qtyProduced)}|${Number(p.rawUsedKg)}|${p.rawMaterialId}|${p.operatorName}`;
        const isDup = (prodSignatureCounts.get(sig) || 0) > 1;
        return {
          id: p.id,
          date: p.date,
          title: `${p.itemName} (${p.itemCode})`,
          subtitle: `${p.ownershipType}${p.ownershipType === 'Party Material' ? ` · ${p.partyName}` : ''} · Operator: ${p.operatorName}`,
          impactSummary: `Used ${fmtNum(p.rawUsedKg, 2)} kg (${p.rawMaterialName}) · Wastage ${fmtNum(p.wastagePct, 2)}%`,
          metricLabel: `${fmtNum(p.qtyProduced)} pcs`,
          reversalPreview: `Restores +${fmtNum(p.rawUsedKg, 2)} kg to ${p.rawMaterialName}, deducts -${fmtNum(p.qtyProduced)} pcs from Finished Goods, and removes unapproved pending wage entries for ${p.id}.`,
          isLikelyDuplicate: isDup,
          searchBlob: `${p.id} ${p.date} ${p.itemName} ${p.itemCode} ${p.rawMaterialName} ${p.operatorName} ${p.partyName} ${p.notes}`
        };
      });
    }
    if (deleteModule === 'Sales') {
      return (state.sales || []).map(s => ({
        id: s.id,
        date: s.date,
        title: `${s.customerName} — ${s.itemName}`,
        subtitle: `${s.entryType} · ${s.saleMode} · ${s.paymentMode}`,
        impactSummary: `Scale Wt: ${fmtNum(s.ourScaleWeightKg, 2)} kg (Book: ${fmtNum(s.bookWeightKg, 2)} kg)`,
        metricLabel: `${fmtNum(s.qty)} pcs · ${fmtCurr(s.totalAmount)}`,
        reversalPreview:
          s.entryType === 'Return'
            ? `Deducts -${fmtNum(s.qty)} pcs returned goods from Finished Goods, reverses ${fmtCurr(s.totalAmount)}, and removes open audit flag if any.`
            : `Restores +${fmtNum(s.qty)} pcs to Finished Goods, reverses ${fmtCurr(s.totalAmount)} customer/cash impact, and clears open dispatch audit if unposted.`,
        searchBlob: `${s.id} ${s.date} ${s.customerName} ${s.itemName} ${s.itemCode} ${s.saleMode} ${s.entryType} ${s.notes}`
      }));
    }
    if (deleteModule === 'Purchases') {
      return (state.purchases || []).map(p => ({
        id: p.id,
        date: p.date,
        title: `${p.vendorOrParty} — ${p.materialName}`,
        subtitle: `${p.ownershipType} · ${p.category} · ${p.paymentStatus}`,
        impactSummary: `Rate: ${fmtCurr(p.rate)}/${p.unit}${p.notes ? ` · ${p.notes}` : ''}`,
        metricLabel: `${fmtNum(p.qty, 2)} ${p.unit} · ${fmtCurr(p.totalAmount)}`,
        reversalPreview: `Deducts -${fmtNum(p.qty, 2)} ${p.unit} from ${p.materialName} pool and reverses ${fmtCurr(p.totalAmount)} payable/cash bill.`,
        searchBlob: `${p.id} ${p.date} ${p.vendorOrParty} ${p.materialName} ${p.category} ${p.notes}`
      }));
    }
    if (deleteModule === 'Consumable Allocation') {
      return (state.consumableAllocations || []).map(a => ({
        id: a.id,
        date: a.entryDate,
        title: `${a.poolName}`,
        subtitle: `Period ${a.periodFrom} → ${a.periodTo} · ${(a.batchAllocations || []).length} batch(es)`,
        impactSummary: `Basis: ${a.allocationBasis} (${fmtNum(a.totalBasisWeightKg, 1)} kg)`,
        metricLabel: `${fmtNum(a.qtyConsumed, 2)} ${a.unit} · ${fmtCurr(a.totalCost)}`,
        reversalPreview: `Restores +${fmtNum(a.qtyConsumed, 2)} ${a.unit} back into ${a.poolName} stock and removes batch cost split.`,
        searchBlob: `${a.id} ${a.entryDate} ${a.poolName} ${a.periodFrom} ${a.periodTo} ${a.notes}`
      }));
    }
    if (deleteModule === 'Expenses') {
      return (state.expenses || []).map(e => ({
        id: e.id,
        date: e.date,
        title: `${e.category} — ${e.description}`,
        subtitle: `${e.allocationType} · ${e.machineSection}`,
        impactSummary: e.periodFrom ? `Billing window: ${e.periodFrom} → ${e.periodTo}` : 'Direct P&L Charge',
        metricLabel: fmtCurr(e.amount),
        reversalPreview: `Removes expense ${e.id} and restores +${fmtCurr(e.amount)} to account ${e.accountId}.`,
        searchBlob: `${e.id} ${e.date} ${e.category} ${e.description} ${e.machineSection}`
      }));
    }
    if (deleteModule === 'Payroll') {
      return (state.payrolls || []).map(p => ({
        id: p.id,
        date: p.date,
        title: `${p.employeeName} (${p.paymentStatus})`,
        subtitle: `${p.wageType}${p.batchRef ? ` · Batches: ${p.batchRef}` : ''}`,
        impactSummary: `Gross ${fmtCurr(p.grossWages)} · Loan Ded ${fmtCurr(p.advanceDeduction)}`,
        metricLabel: `Net ${fmtCurr(p.netPayable)}`,
        reversalPreview:
          p.paymentStatus === 'Paid'
            ? `Deletes wage payment ${p.id}, restores +${fmtCurr(p.netPayable)} to account ${p.accountId}, and restores +${fmtCurr(p.advanceDeduction)} to ${p.employeeName}'s loan balance (if deducted).`
            : `Removes pending wage entry ${p.id} from Payroll queue.`,
        searchBlob: `${p.id} ${p.date} ${p.employeeName} ${p.batchRef} ${p.itemName} ${p.paymentStatus}`
      }));
    }
    if (deleteModule === 'Receipts') {
      return (state.receipts || []).map(r => ({
        id: r.id,
        date: r.date,
        title: r.customerName,
        subtitle: `${r.mode}${r.reference ? ` · Ref: ${r.reference}` : ''}`,
        impactSummary: r.notes || `Account: ${r.accountId}`,
        metricLabel: fmtCurr(r.amount),
        reversalPreview: `Removes receipt ${r.id}, reduces account ${r.accountId} by -${fmtCurr(r.amount)}, and restores +${fmtCurr(r.amount)} to ${r.customerName} receivable.`,
        searchBlob: `${r.id} ${r.date} ${r.customerName} ${r.mode} ${r.reference} ${r.notes}`
      }));
    }
    return (state.payments || []).map(p => ({
      id: p.id,
      date: p.date,
      title: p.vendorName,
      subtitle: `${p.mode}${p.reference ? ` · Ref: ${p.reference}` : ''}`,
      impactSummary: p.notes || `Account: ${p.accountId}`,
      metricLabel: fmtCurr(p.amount),
      reversalPreview: `Removes payment ${p.id}, restores +${fmtCurr(p.amount)} to account ${p.accountId}, and restores +${fmtCurr(p.amount)} to ${p.vendorName} payable.`,
      searchBlob: `${p.id} ${p.date} ${p.vendorName} ${p.mode} ${p.reference} ${p.notes}`
    }));
  }, [deleteModule, state, prodSignatureCounts]);

  const filteredCandidates = useMemo(
    () =>
      deletionCandidates.filter(
        c =>
          matchesDateRange(c.date, candidateDateFrom, candidateDateTo) &&
          matchesSearch(candidateSearch, [c.id, c.title, c.subtitle, c.impactSummary, c.searchBlob])
      ),
    [deletionCandidates, candidateDateFrom, candidateDateTo, candidateSearch]
  );

  // Switch default targetId cleanly whenever manual adjustment kind changes
  const handleChangeAdjKind = (nextKind: ManualEntryKind) => {
    setAdjKind(nextKind);
    setAdjValue(0);
    if (nextKind === 'Raw Material Adjustment') {
      setAdjTargetId(state.rawMaterials[0]?.id || '');
    } else if (nextKind === 'Finished Goods Adjustment') {
      setAdjTargetId(state.finishedGoods[0]?.id || state.items[0]?.code || '');
    } else if (nextKind === 'Customer Balance Adjustment') {
      setAdjTargetId(state.customers[0]?.id || '');
    } else if (nextKind === 'Vendor Balance Adjustment') {
      setAdjTargetId(state.vendors[0]?.id || '');
    } else if (nextKind === 'Employee Loan Adjustment') {
      setAdjTargetId(state.employees[0]?.id || '');
    } else if (nextKind === 'Cash / Bank Adjustment') {
      setAdjTargetId(state.accounts[0]?.id || '');
    }
  };

  // Current Before -> After Preview for Manual Adjustment
  const adjustmentPreview = useMemo(() => {
    const sign = adjDirection === 'Decrease (-)' ? -1 : 1;
    const delta = Number(adjValue) || 0;
    if (adjKind === 'Raw Material Adjustment') {
      const rm = state.rawMaterials.find(r => r.id === adjTargetId);
      if (!rm) return null;
      const before = Number(rm.qty) || 0;
      const after = Number((before + sign * delta).toFixed(3));
      const isCons = isConsumablePool(state, rm);
      return {
        label: `${rm.name} (${isCons ? 'Consumable' : rm.ownershipType})`,
        unit: rm.unit,
        beforeText: `${fmtNum(before, 2)} ${rm.unit}`,
        afterText: `${fmtNum(after, 2)} ${rm.unit}`,
        invalid: after < -0.0001
      };
    }
    if (adjKind === 'Finished Goods Adjustment') {
      const fg = state.finishedGoods.find(f => f.id === adjTargetId);
      const item = state.items.find(i => i.code === adjTargetId);
      if (!fg && !item) return null;
      const before = fg ? Number(fg.qty) || 0 : 0;
      const after = Number((before + sign * delta).toFixed(2));
      return {
        label: fg
          ? `${fg.itemName} (${fg.ownershipType === 'Party Material' ? fg.partyName : 'Own'})`
          : `${item!.name} (New ${adjOwnership === 'Party Material' ? adjPartyName : 'Own'} Pool)`,
        unit: 'Pcs',
        beforeText: `${fmtNum(before)} pcs`,
        afterText: `${fmtNum(after)} pcs`,
        invalid: after < -0.0001
      };
    }
    if (adjKind === 'Customer Balance Adjustment') {
      const cust = fin.customerBalances.find(c => c.id === adjTargetId || c.name === adjTargetId);
      if (!cust) return null;
      const before = cust.closing;
      const after = Number((before + sign * delta).toFixed(2));
      return {
        label: `${cust.name} Receivable`,
        unit: 'Rs.',
        beforeText: fmtCurr(before),
        afterText: fmtCurr(after),
        invalid: false
      };
    }
    if (adjKind === 'Vendor Balance Adjustment') {
      const vend = fin.vendorBalances.find(v => v.id === adjTargetId || v.name === adjTargetId);
      if (!vend) return null;
      const before = vend.closing;
      const after = Number((before + sign * delta).toFixed(2));
      return {
        label: `${vend.name} Payable`,
        unit: 'Rs.',
        beforeText: fmtCurr(before),
        afterText: fmtCurr(after),
        invalid: false
      };
    }
    if (adjKind === 'Employee Loan Adjustment') {
      const emp = state.employees.find(e => e.id === adjTargetId);
      if (!emp) return null;
      const before = Number(emp.loanBalance) || 0;
      const after = Number((before + sign * delta).toFixed(2));
      return {
        label: `${emp.name} Loan Balance`,
        unit: 'Rs.',
        beforeText: fmtCurr(before),
        afterText: fmtCurr(after),
        invalid: after < -0.0001
      };
    }
    if (adjKind === 'Cash / Bank Adjustment') {
      const acc = fin.accountBalances.find(a => a.id === adjTargetId);
      if (!acc) return null;
      const before = acc.balance;
      const after = Number((before + sign * delta).toFixed(2));
      return {
        label: acc.name,
        unit: 'Rs.',
        beforeText: fmtCurr(before),
        afterText: fmtCurr(after),
        invalid: false
      };
    }
    return null;
  }, [adjKind, adjDirection, adjTargetId, adjValue, adjOwnership, adjPartyName, state, fin]);

  const handleConfirmDelete = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingDelete) return;
    const reason = deleteReason.trim();
    if (!reason) {
      onNotify('Please enter a reason for deleting this entry.', 'error');
      return;
    }

    const { module, candidate } = pendingDelete;
    let errMsg = '';
    let adjId = '';

    setState(prev => {
      const meta = { reason, deletedBy: postedBy };
      const res =
        module === 'Production'
          ? deleteProductionEntry(prev, candidate.id, meta)
          : module === 'Sales'
            ? deleteSaleEntry(prev, candidate.id, meta)
            : module === 'Purchases'
              ? deletePurchaseEntry(prev, candidate.id, meta)
              : module === 'Consumable Allocation'
                ? deleteConsumableAllocationWithLog(prev, candidate.id, meta)
                : module === 'Expenses'
                  ? deleteExpenseEntry(prev, candidate.id, meta)
                  : module === 'Payroll'
                    ? deletePayrollEntry(prev, candidate.id, meta)
                    : module === 'Receipts'
                      ? deleteReceiptEntry(prev, candidate.id, meta)
                      : deletePaymentEntry(prev, candidate.id, meta);

      if (!res.ok) {
        errMsg = res.error;
        return prev;
      }
      adjId = res.adjId;
      return res.state;
    });

    if (errMsg) {
      onNotify(errMsg, 'error');
      return;
    }

    onNotify(`Deleted ${candidate.id} (${module}) and logged reversal ${adjId}.`, 'success');
    setPendingDelete(null);
    setDeleteReason('Duplicate entry');
  };

  const handlePostManualAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    let errMsg = '';
    let createdId = '';

    setState(prev => {
      const res = postManualAdjustment(prev, {
        date: adjDate,
        entryKind: adjKind,
        direction: adjDirection,
        targetId: adjTargetId,
        ownershipType: adjOwnership,
        partyName: adjOwnership === 'Party Material' ? adjPartyName : 'Internal',
        qtyOrAmount: adjValue,
        reason: adjReason,
        postedBy
      });
      if (!res.ok) {
        errMsg = res.error;
        return prev;
      }
      createdId = res.adjId;
      return res.state;
    });

    if (errMsg) {
      onNotify(errMsg, 'error');
      return;
    }

    onNotify(`Posted adjustment ${createdId} (${adjKind}).`, 'success');
    setAdjValue(0);
    setAdjReason('');
  };

  const filteredAdjustments = useMemo(() => {
    return (state.adjustments || []).filter(
      a =>
        matchesDateRange(a.date, logFilters.dateFrom, logFilters.dateTo) &&
        (logFilters.entryKind === 'All' || a.entryKind === logFilters.entryKind) &&
        (logFilters.targetModule === 'All' || a.targetModule === logFilters.targetModule) &&
        matchesSearch(logFilters.search, [
          a.id,
          a.targetRef,
          a.targetLabel,
          a.targetModule,
          a.entryKind,
          a.reason,
          a.snapshotSummary,
          a.postedBy
        ])
    );
  }, [state.adjustments, logFilters]);

  const activeKindMeta = MANUAL_KINDS.find(k => k.kind === adjKind) || MANUAL_KINDS[0];
  const isFgSelectedExisting =
    adjKind === 'Finished Goods Adjustment' && state.finishedGoods.some(f => f.id === adjTargetId);

  return (
    <div className="space-y-6">
      {/* Mode Switcher */}
      <div className="bg-white p-2 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('delete')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition ${
              subTab === 'delete'
                ? 'bg-slatebrand-700 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete / Reverse Entry</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('manual')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition ${
              subTab === 'manual'
                ? 'bg-slatebrand-700 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Record Adjustment Entry</span>
          </button>
        </div>

        <div className="flex items-center gap-2 px-2 text-xs text-slate-500 font-mono tabular-nums">
          <span>Logged Adjustments &amp; Deletions:</span>
          <strong className="text-slate-900">{(state.adjustments || []).length}</strong>
        </div>
      </div>

      {subTab === 'delete' ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Delete / Reverse Recorded Entry
              </h2>
            </div>
            {onNavigate && deleteModule === 'Production' && (
              <button
                type="button"
                onClick={() => onNavigate('production')}
                className="px-3 py-1.5 text-xs font-semibold text-slatebrand-700 bg-white hover:bg-slatebrand-50 border border-slate-200 rounded-lg"
              >
                Open Production →
              </button>
            )}
          </div>

          {/* Module Selector Tabs */}
          <div className="px-5 py-3 border-b border-slate-200 bg-white flex flex-wrap gap-1.5">
            {DELETION_MODULES.map(mod => {
              const active = deleteModule === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    setDeleteModule(mod.id);
                    setCandidateSearch('');
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition ${
                    active
                      ? 'bg-slatebrand-700 text-white border-slatebrand-700'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {mod.label}{' '}
                  <span className={`font-mono ml-1 ${active ? 'text-slatebrand-100' : 'text-slate-400'}`}>
                    ({moduleCounts[mod.id]})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Inline Search & Date Filter */}
          <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px]">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Search {deleteModule} Entries
              </label>
              <input
                type="text"
                value={candidateSearch}
                onChange={e => setCandidateSearch(e.target.value)}
                placeholder={`Search ${deleteModule} ID, item, party, operator...`}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">From Date</label>
              <input
                type="date"
                value={candidateDateFrom}
                onChange={e => setCandidateDateFrom(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">To Date</label>
              <input
                type="date"
                value={candidateDateTo}
                onChange={e => setCandidateDateTo(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
            {(candidateSearch || candidateDateFrom || candidateDateTo) && (
              <button
                type="button"
                onClick={() => {
                  setCandidateSearch('');
                  setCandidateDateFrom('');
                  setCandidateDateTo('');
                }}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
              >
                Reset
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Ref / Date</th>
                  <th className="px-4 py-3 font-semibold">Entry Details</th>
                  <th className="px-4 py-3 font-semibold">Stock / Cost Context</th>
                  <th className="px-4 py-3 font-semibold text-right">Qty / Amount</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCandidates.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      No {deleteModule} entries match your filters.
                    </td>
                  </tr>
                ) : (
                  filteredCandidates.map(c => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-slatebrand-700">{c.id}</span>
                          {c.isLikelyDuplicate && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-300 rounded">
                              Possible Duplicate
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{c.date}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{c.title}</div>
                        <div className="text-[11px] text-slate-500">{c.subtitle}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{c.impactSummary}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                        {c.metricLabel}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteReason('Duplicate entry');
                            setPendingDelete({ module: deleteModule, candidate: c });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md transition"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove &amp; Log</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* TAB 2: RECORD MANUAL ADJUSTMENT ENTRY */
        <form onSubmit={handlePostManualAdjustment} className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-slatebrand-700 text-white">
              <ClipboardEdit className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Record Manual Adjustment Entry</h2>
              <p className="text-xs text-slate-500">{activeKindMeta.helper}</p>
            </div>
          </div>

          <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Adjustment Type</label>
              <select
                value={adjKind}
                onChange={e => handleChangeAdjKind(e.target.value as ManualEntryKind)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-medium"
              >
                {MANUAL_KINDS.map(k => (
                  <option key={k.kind} value={k.kind}>
                    {k.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Adjustment Date</label>
              <input
                type="date"
                value={adjDate}
                onChange={e => setAdjDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Direction</label>
              <select
                value={adjDirection}
                onChange={e => setAdjDirection(e.target.value as 'Increase (+)' | 'Decrease (-)')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="Increase (+)">Increase (+)</option>
                <option value="Decrease (-)">Decrease (-)</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {adjKind === 'Raw Material Adjustment'
                  ? 'Raw Material / Consumable Pool'
                  : adjKind === 'Finished Goods Adjustment'
                    ? 'Finished Goods Pool (or Item Master)'
                    : adjKind === 'Customer Balance Adjustment'
                      ? 'Customer'
                      : adjKind === 'Vendor Balance Adjustment'
                        ? 'Vendor'
                        : adjKind === 'Employee Loan Adjustment'
                          ? 'Employee / Operator'
                          : 'Cash / Bank Account'}
              </label>
              <select
                value={adjTargetId}
                onChange={e => setAdjTargetId(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {adjKind === 'Raw Material Adjustment' &&
                  state.rawMaterials.map(r => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.id} · {r.ownershipType === 'Party Material' ? r.partyName : r.category}) — Bal:{' '}
                      {fmtNum(r.qty, 2)} {r.unit}
                    </option>
                  ))}

                {adjKind === 'Finished Goods Adjustment' && (
                  <>
                    {state.finishedGoods.length > 0 && (
                      <optgroup label="Existing Finished Goods Pools">
                        {state.finishedGoods.map(f => (
                          <option key={f.id} value={f.id}>
                            {f.itemName} ({f.id} · {f.ownershipType === 'Party Material' ? f.partyName : 'Own'}) — Bal:{' '}
                            {fmtNum(f.qty)} pcs
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {state.items.length > 0 && (
                      <optgroup label="Create / Adjust by Item Master">
                        {state.items.map(i => (
                          <option key={i.code} value={i.code}>
                            {i.name} ({i.code} · {i.unitWeightKg} kg/pc)
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </>
                )}

                {adjKind === 'Customer Balance Adjustment' &&
                  fin.customerBalances.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} (Current Receivable: {fmtCurr(c.closing)})
                    </option>
                  ))}

                {adjKind === 'Vendor Balance Adjustment' &&
                  fin.vendorBalances.map(v => (
                    <option key={v.id} value={v.id}>
                      {v.name} (Current Payable: {fmtCurr(v.closing)})
                    </option>
                  ))}

                {adjKind === 'Employee Loan Adjustment' &&
                  state.employees.map(emp => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.role} · Current Loan: {fmtCurr(emp.loanBalance)})
                    </option>
                  ))}

                {adjKind === 'Cash / Bank Adjustment' &&
                  fin.accountBalances.map(acc => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.type} · Balance: {fmtCurr(acc.balance)})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{activeKindMeta.unitLabel}</label>
              <NumericInput
                min={0.001}
                step="0.001"
                value={adjValue}
                onValueChange={setAdjValue}
                required
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>

            {adjKind === 'Finished Goods Adjustment' && !isFgSelectedExisting && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Pool Ownership</label>
                  <select
                    value={adjOwnership}
                    onChange={e => setAdjOwnership(e.target.value as OwnershipType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Own Material">Own Material</option>
                    <option value="Party Material">Party Material</option>
                  </select>
                </div>
                {adjOwnership === 'Party Material' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Customer / Party Custody</label>
                    <select
                      value={adjPartyName}
                      onChange={e => setAdjPartyName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {state.customers.map(c => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            <div className="md:col-span-2 lg:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Adjustment Reason / Audit Note <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={adjReason}
                onChange={e => setAdjReason(e.target.value)}
                required
                placeholder="e.g. Physical count shortage, Opening balance correction, Customer debit/credit note..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {adjustmentPreview && (
            <div className="mx-5 mb-4 p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Live Impact Preview — {adjustmentPreview.label}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-sm font-mono tabular-nums">
                  <span className="text-slate-600">Current: {adjustmentPreview.beforeText}</span>
                  <span className="text-slate-400">→</span>
                  <span
                    className={`font-bold ${
                      adjustmentPreview.invalid
                        ? 'text-rose-700'
                        : adjDirection === 'Increase (+)'
                          ? 'text-emerald-700'
                          : 'text-amber-800'
                    }`}
                  >
                    New: {adjustmentPreview.afterText}
                  </span>
                </div>
                {adjustmentPreview.invalid && (
                  <p className="text-xs text-rose-700 mt-1">
                    Adjustment exceeds available stock or loan balance and cannot drop below zero.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={adjustmentPreview.invalid || adjValue <= 0 || !adjReason.trim()}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 disabled:opacity-50 rounded-lg shadow-xs transition"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Post Adjustment Entry</span>
              </button>
            </div>
          )}
        </form>
      )}

      {/* Permanent Adjustments & Deletions History Register */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Adjustments &amp; Entry Deletions Register</h3>
            <p className="text-xs text-slate-500">
              Every manual adjustment and deleted/reversed transaction is logged permanently for full audit traceability.
            </p>
          </div>
          <ExportButtons
            onExport={fmt =>
              downloadSpreadsheet(
                'FoundryCast_Adjustments_Register',
                'Adjustments & Deletions',
                ['Adj ID', 'Date', 'Kind', 'Module', 'Ref', 'Target', 'Direction', 'Qty Delta', 'Unit', 'Amount Delta (Rs.)', 'Reason', 'Impact Summary', 'Posted By'],
                filteredAdjustments.map(a => [
                  a.id,
                  a.date,
                  a.entryKind,
                  a.targetModule,
                  a.targetRef,
                  a.targetLabel,
                  a.direction,
                  a.qtyDelta,
                  a.unit,
                  a.amountDelta,
                  a.reason,
                  a.snapshotSummary,
                  a.postedBy
                ]),
                fmt,
                msg => onNotify(msg, 'success')
              )
            }
          />
        </div>

        <FilterBar
          filterState={logFilters}
          onChange={(f, v) => setLogFilters(prev => ({ ...prev, [f]: v }))}
          onReset={() => setLogFilters({ dateFrom: '', dateTo: '', entryKind: 'All', targetModule: 'All', search: '' })}
          selects={[
            {
              field: 'entryKind',
              label: 'Entry Type',
              options: [
                'All',
                'Entry Deletion',
                'Raw Material Adjustment',
                'Finished Goods Adjustment',
                'Customer Balance Adjustment',
                'Vendor Balance Adjustment',
                'Employee Loan Adjustment',
                'Cash / Bank Adjustment'
              ]
            },
            {
              field: 'targetModule',
              label: 'Module',
              options: [
                'All',
                'Production',
                'Sales',
                'Purchases',
                'Consumable Allocation',
                'Expenses',
                'Payroll',
                'Receipts',
                'Payments',
                'Raw Materials',
                'Finished Goods',
                'Customers',
                'Vendors',
                'Employees',
                'Cash & Banks'
              ]
            }
          ]}
          searchPlaceholder="Search ADJ ID, deleted ref, reason, target, snapshot..."
          totalCount={(state.adjustments || []).length}
          filteredCount={filteredAdjustments.length}
        />

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Ref / Date</th>
                <th className="px-4 py-3 font-semibold">Kind &amp; Module</th>
                <th className="px-4 py-3 font-semibold">Target</th>
                <th className="px-4 py-3 font-semibold text-right">Qty / Amount Impact</th>
                <th className="px-4 py-3 font-semibold">Reason &amp; Reversal Snapshot</th>
                <th className="px-4 py-3 font-semibold">By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAdjustments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    No adjustment or deletion entries recorded yet.
                  </td>
                </tr>
              ) : (
                filteredAdjustments.map(a => {
                  const isDeletion = a.entryKind === 'Entry Deletion';
                  return (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-slatebrand-700">{a.id}</div>
                        <div className="text-[11px] text-slate-500">{a.date}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded border ${
                            isDeletion
                              ? 'bg-rose-50 text-rose-800 border-rose-200'
                              : 'bg-slatebrand-50 text-slatebrand-800 border-slatebrand-200'
                          }`}
                        >
                          {a.entryKind}
                        </span>
                        <div className="text-[11px] text-slate-500 mt-1">{a.targetModule}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{a.targetLabel}</div>
                        <div className="text-[11px] font-mono text-slate-500">Ref: {a.targetRef}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {Math.abs(a.qtyDelta) > 0.0001 && (
                          <div className={a.qtyDelta >= 0 ? 'font-bold text-emerald-700' : 'font-bold text-rose-700'}>
                            {a.qtyDelta >= 0 ? '+' : ''}
                            {fmtNum(a.qtyDelta, 2)} {a.unit}
                          </div>
                        )}
                        {Math.abs(a.amountDelta) > 0.001 && (
                          <div className={a.amountDelta >= 0 ? 'font-bold text-emerald-700' : 'font-bold text-rose-700'}>
                            {a.amountDelta >= 0 ? '+' : ''}
                            {fmtCurr(a.amountDelta)}
                          </div>
                        )}
                        {Math.abs(a.qtyDelta) <= 0.0001 && Math.abs(a.amountDelta) <= 0.001 && (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{a.reason}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{a.snapshotSummary}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{a.postedBy}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal for Entry Deletion */}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden my-auto">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-rose-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-700" />
                <h4 className="text-sm font-bold text-rose-950">
                  Remove {pendingDelete.module} Entry — {pendingDelete.candidate.id}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmDelete} className="p-5 space-y-4">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="font-bold text-slate-900">
                  {pendingDelete.candidate.id} · {pendingDelete.candidate.title}
                </div>
                <div className="text-slate-600">{pendingDelete.candidate.subtitle}</div>
                <div className="text-slate-700 pt-1.5 border-t border-slate-200 mt-1.5">
                  <strong className="text-slate-900">Reversal Effect:</strong> {pendingDelete.candidate.reversalPreview}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Reason for Removal <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={deleteReason}
                  onChange={e => setDeleteReason(e.target.value)}
                  required
                  placeholder="Why is this entry being removed?"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {REASON_PRESETS.map(preset => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDeleteReason(preset)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition ${
                        deleteReason === preset
                          ? 'bg-slatebrand-700 text-white border-slatebrand-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPendingDelete(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Confirm Delete &amp; Log</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
