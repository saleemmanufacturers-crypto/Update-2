import React, { useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import { computeExpenseAllocations, getBatchMachineHours, matchesBatchRef } from '../engine';
import type { ERPState } from '../types';
import { fmtCurr, fmtNum, matchesDateRange } from '../utils';

interface UnitCostReportSectionProps {
  state: ERPState;
}

type BasisMode = 'finished_kg' | 'per_pc';

interface ItemCostRow {
  itemCode: string;
  itemName: string;
  batchCount: number;
  qtyProduced: number;
  finishedKg: number;
  rawKg: number;
  wastageKg: number;
  wastagePct: number;
  avgUnitWeightKg: number;
  consumableRs: number;
  utilitiesRs: number;
  generalRs: number;
  wastageCostRs: number;
  directLaborRs: number;
  totalCostRs: number;
  costPerFinishedKg: number;
  costPerRawKg: number;
  costPerPc: number;
  defaultJobRate: number;
}

interface ExpenseContributionRow {
  expenseId: string;
  date: string;
  expenseType: string;
  category: string;
  poolName: string;
  basis: string;
  allocatedRs: number;
  allocatedQty?: number;
  qtyUnit?: string;
  qtyPerFinishedKg?: number;
  qtyPerRawKg?: number;
  costPerFinishedKg: number;
  costPerRawKg: number;
  costPerPc: number;
  sharePct: number;
}

interface ConsumableUtilityItemShare {
  itemCode: string;
  itemName: string;
  qtyProduced: number;
  finishedKg: number;
  rawKg: number;
  allocatedRs: number;
  allocatedQty?: number;
  qtyPerFinishedKg?: number;
  qtyPerRawKg?: number;
  qtyPerPc?: number;
  costPerFinishedKg: number;
  costPerRawKg: number;
  costPerPc: number;
}

interface ConsumableUtilitySummaryRow {
  key: string;
  name: string;
  expenseType: 'Consumable Consumption' | 'Utilities' | 'Wastage Expense';
  voucherCount: number;
  totalRs: number;
  totalQty?: number;
  qtyUnit?: string;
  avgQtyPerFinishedKg?: number;
  avgQtyPerRawKg?: number;
  avgQtyPerPc?: number;
  avgQtyPerMachineHr?: number;
  avgCostPerMachineHr?: number;
  allocationBases: string[];
  avgCostPerFinishedKg: number;
  avgCostPerRawKg: number;
  avgCostPerPc: number;
  itemBreakdown: ConsumableUtilityItemShare[];
}

function formatQtySmart(val: number | undefined, unit: string): string {
  if (val === undefined || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  const isPiece = unit.toLowerCase() === 'pcs' || unit.toLowerCase() === 'pc';
  const decimals = abs > 0 && abs < 0.01 ? 4 : isPiece || abs < 1 ? 3 : 2;
  return `${fmtNum(val, decimals)} ${unit}`;
}

function formatQtyPerUnit(val: number | undefined, unit: string): string {
  if (val === undefined || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (abs === 0) return `0 ${unit}`;
  const decimals = abs < 0.0001 ? 6 : abs < 0.001 ? 5 : abs < 0.1 ? 4 : 3;
  return `${fmtNum(val, decimals)} ${unit}`;
}

export function buildUnitCostReportData(
  state: ERPState,
  opts: { dateFrom: string; dateTo: string; itemFilter: string; includePendingLabor: boolean }
) {
  const { dateFrom, dateTo, itemFilter, includePendingLabor } = opts;
  const allocations = computeExpenseAllocations(state);
  const itemMetaMap = new Map((state.items || []).map(it => [it.code, it]));

  const filteredBatches = (state.productions || [])
    .filter(p => matchesDateRange(p.date, dateFrom, dateTo))
    .filter(p => !itemFilter || itemFilter === 'All' || p.itemCode === itemFilter);

  const batchIdSet = new Set(filteredBatches.map(p => p.id));

  // Paid (or optionally pending) payroll allocated to filtered batches
  const laborByBatchId: Record<string, number> = {};
  (state.payrolls || []).forEach(pay => {
    if (!includePendingLabor && pay.paymentStatus !== 'Paid') return;
    if (!pay.batchRef) return;
    const matched = filteredBatches.filter(b => matchesBatchRef(pay.batchRef, b.id));
    if (matched.length === 0) return;
    const totalW = matched.reduce((s, b) => s + (Number(b.finishedWeightKg) || 0), 0);
    const amount = Number(pay.grossWages) || 0;
    matched.forEach(b => {
      const share = totalW > 0 ? (Number(b.finishedWeightKg) || 0) / totalW : 1 / matched.length;
      laborByBatchId[b.id] = (laborByBatchId[b.id] || 0) + amount * share;
    });
  });

  // Aggregate per item
  const itemMap = new Map<string, ItemCostRow>();
  const batchRows = filteredBatches.map(b => {
    const ba = allocations.byBatchId[b.id];
    const consumableRs = ba?.consumableAllocatedRs || 0;
    const utilitiesRs = ba?.utilitiesAllocatedRs || 0;
    const generalRs = ba?.generalAllocatedRs || 0;
    const wastageCostRs = ba?.wastageAllocatedRs || 0;
    const directLaborRs = laborByBatchId[b.id] || 0;
    const totalCostRs = consumableRs + utilitiesRs + generalRs + wastageCostRs + directLaborRs;
    const qty = Number(b.qtyProduced) || 0;
    const finKg = Number(b.finishedWeightKg) || 0;
    const rawKg = Number(b.rawUsedKg) || 0;
    const wasteKg = Number(b.wastageKg) || 0;

    let row = itemMap.get(b.itemCode);
    if (!row) {
      const meta = itemMetaMap.get(b.itemCode);
      row = {
        itemCode: b.itemCode,
        itemName: b.itemName,
        batchCount: 0,
        qtyProduced: 0,
        finishedKg: 0,
        rawKg: 0,
        wastageKg: 0,
        wastagePct: 0,
        avgUnitWeightKg: Number(meta?.unitWeightKg) || Number(b.unitWeightKg) || 0,
        consumableRs: 0,
        utilitiesRs: 0,
        generalRs: 0,
        wastageCostRs: 0,
        directLaborRs: 0,
        totalCostRs: 0,
        costPerFinishedKg: 0,
        costPerRawKg: 0,
        costPerPc: 0,
        defaultJobRate: Number(meta?.defaultJobRate) || 0
      };
      itemMap.set(b.itemCode, row);
    }
    row.batchCount += 1;
    row.qtyProduced += qty;
    row.finishedKg += finKg;
    row.rawKg += rawKg;
    row.wastageKg += wasteKg;
    row.consumableRs += consumableRs;
    row.utilitiesRs += utilitiesRs;
    row.generalRs += generalRs;
    row.wastageCostRs += wastageCostRs;
    row.directLaborRs += directLaborRs;
    row.totalCostRs += totalCostRs;

    return {
      batchId: b.id,
      date: b.date,
      itemCode: b.itemCode,
      itemName: b.itemName,
      qtyProduced: qty,
      finishedKg: finKg,
      rawKg,
      wastagePct: rawKg > 0 ? (wasteKg / rawKg) * 100 : 0,
      consumableRs,
      utilitiesRs,
      generalRs,
      wastageCostRs,
      directLaborRs,
      totalCostRs,
      costPerFinishedKg: finKg > 0 ? totalCostRs / finKg : 0,
      costPerRawKg: rawKg > 0 ? totalCostRs / rawKg : 0,
      costPerPc: qty > 0 ? totalCostRs / qty : 0
    };
  });

  const itemRows = Array.from(itemMap.values())
    .map(r => ({
      ...r,
      wastagePct: r.rawKg > 0 ? (r.wastageKg / r.rawKg) * 100 : 0,
      avgUnitWeightKg: r.qtyProduced > 0 ? r.finishedKg / r.qtyProduced : r.avgUnitWeightKg,
      costPerFinishedKg: r.finishedKg > 0 ? r.totalCostRs / r.finishedKg : 0,
      costPerRawKg: r.rawKg > 0 ? r.totalCostRs / r.rawKg : 0,
      costPerPc: r.qtyProduced > 0 ? r.totalCostRs / r.qtyProduced : 0
    }))
    .sort((a, b) => b.totalCostRs - a.totalCostRs);

  const totalQty = itemRows.reduce((s, r) => s + r.qtyProduced, 0);
  const totalFinishedKg = itemRows.reduce((s, r) => s + r.finishedKg, 0);
  const totalRawKg = itemRows.reduce((s, r) => s + r.rawKg, 0);
  const totalMachineHours = filteredBatches.reduce((s, b) => s + getBatchMachineHours(state, b), 0);
  const totalWastageKg = itemRows.reduce((s, r) => s + r.wastageKg, 0);
  const totalConsumableRs = itemRows.reduce((s, r) => s + r.consumableRs, 0);
  const totalUtilitiesRs = itemRows.reduce((s, r) => s + r.utilitiesRs, 0);
  const totalGeneralRs = itemRows.reduce((s, r) => s + r.generalRs, 0);
  const totalWastageCostRs = itemRows.reduce((s, r) => s + r.wastageCostRs, 0);
  const totalLaborRs = itemRows.reduce((s, r) => s + r.directLaborRs, 0);
  const grandTotalCost =
    totalConsumableRs + totalUtilitiesRs + totalGeneralRs + totalWastageCostRs + totalLaborRs;

  // Expense & consumable contribution rows for filtered batches
  const expenseRows: ExpenseContributionRow[] = [];
  (state.expenses || []).forEach(ex => {
    const info = allocations.byExpenseId[ex.id];
    if (!info || info.status !== 'Allocated') return;
    const matchedShares = info.batchShares.filter(bs => batchIdSet.has(bs.batchId));
    if (matchedShares.length === 0) return;
    const allocatedRs = matchedShares.reduce((s, bs) => s + (Number(bs.allocatedRs) || 0), 0);
    const hasQty = Boolean(info.totalConsumableQty && info.totalConsumableQty > 0);
    const allocatedQty = hasQty
      ? matchedShares.reduce((s, bs) => s + (Number(bs.allocatedQty) || 0), 0)
      : undefined;
    const qtyUnit = hasQty ? info.consumableUnit || ex.consumableUnit || 'Ltr' : undefined;
    expenseRows.push({
      expenseId: ex.id,
      date: ex.date,
      expenseType: info.expenseType,
      category: ex.category,
      poolName: info.consumablePoolName || ex.consumablePoolName || ex.description || ex.category,
      basis: info.basis,
      allocatedRs,
      allocatedQty,
      qtyUnit,
      qtyPerFinishedKg:
        allocatedQty !== undefined && totalFinishedKg > 0 ? allocatedQty / totalFinishedKg : undefined,
      qtyPerRawKg:
        allocatedQty !== undefined && totalRawKg > 0 ? allocatedQty / totalRawKg : undefined,
      costPerFinishedKg: totalFinishedKg > 0 ? allocatedRs / totalFinishedKg : 0,
      costPerRawKg: totalRawKg > 0 ? allocatedRs / totalRawKg : 0,
      costPerPc: totalQty > 0 ? allocatedRs / totalQty : 0,
      sharePct: grandTotalCost > 0 ? (allocatedRs / grandTotalCost) * 100 : 0
    });
  });

  if (totalLaborRs > 0) {
    expenseRows.push({
      expenseId: 'PAYROLL',
      date: dateTo || '—',
      expenseType: 'Direct Labor',
      category: includePendingLabor ? 'Wages (Paid + Pending)' : 'Wages (Paid)',
      poolName: 'Operator Payroll Linked to Batches',
      basis: 'By Finished Weight (kg)',
      allocatedRs: totalLaborRs,
      costPerFinishedKg: totalFinishedKg > 0 ? totalLaborRs / totalFinishedKg : 0,
      costPerRawKg: totalRawKg > 0 ? totalLaborRs / totalRawKg : 0,
      costPerPc: totalQty > 0 ? totalLaborRs / totalQty : 0,
      sharePct: grandTotalCost > 0 ? (totalLaborRs / grandTotalCost) * 100 : 0
    });
  }

  expenseRows.sort((a, b) => b.allocatedRs - a.allocatedRs);

  // Aggregated Consumables & Utilities average consumption breakdown (overall + per item)
  const cuMap = new Map<
    string,
    {
      key: string;
      name: string;
      expenseType: 'Consumable Consumption' | 'Utilities' | 'Wastage Expense';
      voucherCount: number;
      totalRs: number;
      totalQty: number;
      hasQty: boolean;
      qtyUnit: string;
      bases: Set<string>;
      byItem: Map<string, { itemCode: string; itemName: string; rs: number; qty: number }>;
    }
  >();

  (state.expenses || []).forEach(ex => {
    const info = allocations.byExpenseId[ex.id];
    if (!info || info.status !== 'Allocated') return;
    if (
      info.expenseType !== 'Consumable Consumption' &&
      info.expenseType !== 'Utilities' &&
      info.expenseType !== 'Wastage Expense'
    ) {
      return;
    }
    const matchedShares = info.batchShares.filter(bs => batchIdSet.has(bs.batchId));
    if (matchedShares.length === 0) return;

    const isCons = info.expenseType === 'Consumable Consumption' || info.expenseType === 'Wastage Expense';
    const isWastage = info.expenseType === 'Wastage Expense';
    const hasConsQty = Boolean(isCons && info.totalConsumableQty && info.totalConsumableQty > 0);
    const hasUtilUnits = Boolean(!isCons && info.totalUtilityUnits && info.totalUtilityUnits > 0);
    const hasQty = hasConsQty || hasUtilUnits;
    const qtyUnit = hasConsQty
      ? info.consumableUnit || ex.consumableUnit || (isWastage ? 'KG' : 'Ltr')
      : hasUtilUnits
        ? info.utilityUnitLabel || ex.utilityUnitLabel || 'kWh'
        : '';
    const displayName = isCons
      ? info.consumablePoolName || ex.consumablePoolName || ex.category
      : ex.category;
    const key = `${info.expenseType}::${displayName.trim().toLowerCase()}`;

    let group = cuMap.get(key);
    if (!group) {
      group = {
        key,
        name: displayName,
        expenseType: info.expenseType,
        voucherCount: 0,
        totalRs: 0,
        totalQty: 0,
        hasQty,
        qtyUnit,
        bases: new Set(),
        byItem: new Map()
      };
      cuMap.set(key, group);
    }
    group.voucherCount += 1;
    group.bases.add(info.basis);
    if (hasQty) {
      group.hasQty = true;
      if (!group.qtyUnit && qtyUnit) group.qtyUnit = qtyUnit;
    }

    matchedShares.forEach(bs => {
      const shareRs = Number(bs.allocatedRs) || 0;
      const shareQty = hasConsQty
        ? Number(bs.allocatedQty) || 0
        : hasUtilUnits
          ? Number(bs.allocatedUtilityUnits) || 0
          : 0;
      group!.totalRs += shareRs;
      group!.totalQty += shareQty;
      let iEntry = group!.byItem.get(bs.itemCode);
      if (!iEntry) {
        iEntry = { itemCode: bs.itemCode, itemName: bs.itemName, rs: 0, qty: 0 };
        group!.byItem.set(bs.itemCode, iEntry);
      }
      iEntry.rs += shareRs;
      iEntry.qty += shareQty;
    });
  });

  const consumptionBreakdown: ConsumableUtilitySummaryRow[] = Array.from(cuMap.values())
    .map(g => {
      const itemBreakdown: ConsumableUtilityItemShare[] = Array.from(g.byItem.values())
        .map(ie => {
          const itemStats = itemMap.get(ie.itemCode);
          const qtyProduced = itemStats?.qtyProduced || 0;
          const finishedKg = itemStats?.finishedKg || 0;
          const rawKg = itemStats?.rawKg || 0;
          return {
            itemCode: ie.itemCode,
            itemName: ie.itemName,
            qtyProduced,
            finishedKg,
            rawKg,
            allocatedRs: ie.rs,
            allocatedQty: g.hasQty ? ie.qty : undefined,
            qtyPerFinishedKg: g.hasQty && finishedKg > 0 ? ie.qty / finishedKg : undefined,
            qtyPerRawKg: g.hasQty && rawKg > 0 ? ie.qty / rawKg : undefined,
            qtyPerPc: g.hasQty && qtyProduced > 0 ? ie.qty / qtyProduced : undefined,
            costPerFinishedKg: finishedKg > 0 ? ie.rs / finishedKg : 0,
            costPerRawKg: rawKg > 0 ? ie.rs / rawKg : 0,
            costPerPc: qtyProduced > 0 ? ie.rs / qtyProduced : 0
          };
        })
        .sort((a, b) => b.allocatedRs - a.allocatedRs);

      return {
        key: g.key,
        name: g.name,
        expenseType: g.expenseType,
        voucherCount: g.voucherCount,
        totalRs: g.totalRs,
        totalQty: g.hasQty ? g.totalQty : undefined,
        qtyUnit: g.hasQty ? g.qtyUnit : undefined,
        avgQtyPerFinishedKg: g.hasQty && totalFinishedKg > 0 ? g.totalQty / totalFinishedKg : undefined,
        avgQtyPerRawKg: g.hasQty && totalRawKg > 0 ? g.totalQty / totalRawKg : undefined,
        avgQtyPerPc: g.hasQty && totalQty > 0 ? g.totalQty / totalQty : undefined,
        avgQtyPerMachineHr:
          g.hasQty && totalMachineHours > 0 ? g.totalQty / totalMachineHours : undefined,
        avgCostPerMachineHr: totalMachineHours > 0 ? g.totalRs / totalMachineHours : undefined,
        allocationBases: Array.from(g.bases),
        avgCostPerFinishedKg: totalFinishedKg > 0 ? g.totalRs / totalFinishedKg : 0,
        avgCostPerRawKg: totalRawKg > 0 ? g.totalRs / totalRawKg : 0,
        avgCostPerPc: totalQty > 0 ? g.totalRs / totalQty : 0,
        itemBreakdown
      };
    })
    .sort((a, b) => {
      const order: Record<string, number> = {
        'Consumable Consumption': 0,
        'Wastage Expense': 1,
        Utilities: 2
      };
      if (a.expenseType !== b.expenseType) {
        return (order[a.expenseType] ?? 9) - (order[b.expenseType] ?? 9);
      }
      return b.totalRs - a.totalRs;
    });

  return {
    batchCount: filteredBatches.length,
    totalQty,
    totalFinishedKg,
    totalRawKg,
    totalMachineHours,
    totalWastageKg,
    avgWastagePct: totalRawKg > 0 ? (totalWastageKg / totalRawKg) * 100 : 0,
    totalConsumableRs,
    totalUtilitiesRs,
    totalGeneralRs,
    totalWastageCostRs,
    totalLaborRs,
    grandTotalCost,
    avgCostPerFinishedKg: totalFinishedKg > 0 ? grandTotalCost / totalFinishedKg : 0,
    avgCostPerRawKg: totalRawKg > 0 ? grandTotalCost / totalRawKg : 0,
    avgCostPerPc: totalQty > 0 ? grandTotalCost / totalQty : 0,
    itemRows,
    expenseRows,
    consumptionBreakdown,
    batchRows: batchRows.sort((a, b) => b.date.localeCompare(a.date))
  };
}

export const UnitCostReportSection: React.FC<UnitCostReportSectionProps> = ({ state }) => {
  const prodDates = useMemo(
    () => (state.productions || []).map(p => p.date).filter(Boolean).sort(),
    [state.productions]
  );

  const [dateFrom, setDateFrom] = useState<string>(() => prodDates[0] || '');
  const [dateTo, setDateTo] = useState<string>(() => prodDates[prodDates.length - 1] || '');
  const [itemFilter, setItemFilter] = useState<string>('All');
  const [basisMode, setBasisMode] = useState<BasisMode>('finished_kg');
  const [includePendingLabor, setIncludePendingLabor] = useState<boolean>(false);

  const mfgItems = useMemo(() => {
    const map = new Map<string, string>();
    (state.productions || []).forEach(p => {
      if (p.itemCode && !map.has(p.itemCode)) map.set(p.itemCode, p.itemName);
    });
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [state.productions]);

  const report = useMemo(
    () =>
      buildUnitCostReportData(state, {
        dateFrom,
        dateTo,
        itemFilter,
        includePendingLabor
      }),
    [state, dateFrom, dateTo, itemFilter, includePendingLabor]
  );

  const basisLabel = basisMode === 'per_pc' ? 'Piece (Pc)' : 'Finished KG';

  const basisShortUnit = basisMode === 'per_pc' ? 'Pc' : 'KG';

  const basisBaseValue = basisMode === 'per_pc' ? report.totalQty : report.totalFinishedKg;

  const basisBaseName =
    basisMode === 'per_pc' ? 'Total Produced Pieces' : 'Cumulative Finished Weight';

  const basisBaseFormatted =
    basisMode === 'per_pc'
      ? `${fmtNum(basisBaseValue)} pcs`
      : `${fmtNum(basisBaseValue, 1)} kg`;

  const avgHeadlineRate =
    basisMode === 'per_pc' ? report.avgCostPerPc : report.avgCostPerFinishedKg;

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              RPT-06 — Live Unit Cost Report
            </h3>
          </div>
          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
            {(
              [
                { id: 'finished_kg', label: 'Finished KG' },
                { id: 'per_pc', label: 'Per Piece' }
              ] as Array<{ id: BasisMode; label: string }>
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBasisMode(tab.id)}
                className={`px-3 py-1.5 rounded-md font-semibold transition ${
                  basisMode === tab.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-slate-100 text-xs no-print">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">From</label>
            <input
              type="date"
              value={dateFrom}
              onChange={e => setDateFrom(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">To</label>
            <input
              type="date"
              value={dateTo}
              onChange={e => setDateTo(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Item</label>
            <select
              value={itemFilter}
              onChange={e => setItemFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
            >
              <option value="All">All Produced Items</option>
              {mfgItems.map(it => (
                <option key={it.code} value={it.code}>
                  {it.name} ({it.code})
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              setDateFrom(prodDates[0] || '');
              setDateTo(prodDates[prodDates.length - 1] || '');
              setItemFilter('All');
            }}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            All Dates
          </button>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer ml-auto pb-1.5">
            <input
              type="checkbox"
              checked={includePendingLabor}
              onChange={e => setIncludePendingLabor(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Include pending payroll referrals</span>
          </label>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500">Production Output</div>
          <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
            {fmtNum(report.totalQty)} pcs
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {report.batchCount} batch{report.batchCount === 1 ? '' : 'es'} · {fmtNum(report.totalFinishedKg, 1)} kg fin.
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500">Total Allocated Cost</div>
          <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
            {fmtCurr(report.grandTotalCost)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Avg wastage: {report.avgWastagePct.toFixed(2)}%
          </div>
        </div>

        <div className={`rounded-xl border p-3.5 shadow-xs ${basisMode === 'finished_kg' ? 'bg-emerald-50/70 border-emerald-200' : 'bg-white border-slate-200'}`}>
          <div className="text-[11px] font-semibold text-slate-600">Avg Cost / Finished KG</div>
          <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
            Rs. {fmtNum(report.avgCostPerFinishedKg, 2)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {fmtNum(report.totalFinishedKg, 1)} kg total
          </div>
        </div>

        <div className={`rounded-xl border p-3.5 shadow-xs ${basisMode === 'per_pc' ? 'bg-emerald-50/70 border-emerald-200' : 'bg-white border-slate-200'}`}>
          <div className="text-[11px] font-semibold text-slate-600">Avg Cost / Piece</div>
          <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
            Rs. {fmtNum(report.avgCostPerPc, 2)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Active view: {basisLabel}
          </div>
        </div>
      </div>

      {/* Empty state */}
      {report.batchCount === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
          No production batches found for the selected date range and item filter.
        </div>
      ) : (
        <>
          {/* Section 1: Item-Level Actual Unit Cost */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-sm text-slate-900">
                1. Actual Unit Cost by Item
              </div>
              <div className="text-[11px] text-slate-500">
                Blended average: <strong className="text-slate-800 font-mono">Rs. {fmtNum(avgHeadlineRate, 2)} / {basisLabel}</strong>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Item</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Batches</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Qty (Pcs)</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Fin. Wt (kg)</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Consumables</th>
                    {report.totalWastageCostRs > 0 && (
                      <th className="px-4 py-2.5 font-semibold text-right">Wastage Exp.</th>
                    )}
                    <th className="px-4 py-2.5 font-semibold text-right">Utilities &amp; OH</th>
                    {report.totalLaborRs > 0 && (
                      <th className="px-4 py-2.5 font-semibold text-right">Labor</th>
                    )}
                    <th className="px-4 py-2.5 font-semibold text-right">Total Cost</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Cost / Fin. KG</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Cost / Pc</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.itemRows.map(r => (
                    <tr key={r.itemCode} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">{r.itemName}</div>
                        <div className="text-[11px] text-slate-500">
                          {r.itemCode} · {fmtNum(r.avgUnitWeightKg, 3)} kg/pc · {r.wastagePct.toFixed(2)}% waste
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                        {r.batchCount}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                        {fmtNum(r.qtyProduced)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {fmtNum(r.finishedKg, 1)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-800">
                        {fmtCurr(r.consumableRs)}
                      </td>
                      {report.totalWastageCostRs > 0 && (
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-800">
                          {fmtCurr(r.wastageCostRs)}
                        </td>
                      )}
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {fmtCurr(r.utilitiesRs + r.generalRs)}
                      </td>
                      {report.totalLaborRs > 0 && (
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                          {fmtCurr(r.directLaborRs)}
                        </td>
                      )}
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                        {fmtCurr(r.totalCostRs)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                          basisMode === 'finished_kg' ? 'font-bold text-emerald-800 bg-emerald-50/50' : 'text-slate-700'
                        }`}
                      >
                        Rs. {fmtNum(r.costPerFinishedKg, 2)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                          basisMode === 'per_pc' ? 'font-bold text-emerald-800 bg-emerald-50/50' : 'text-slate-700'
                        }`}
                      >
                        Rs. {fmtNum(r.costPerPc, 2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 border-t border-slate-200 font-bold text-slate-900">
                  <tr>
                    <td className="px-4 py-2.5">Total / Blended Avg</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{report.batchCount}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtNum(report.totalQty)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtNum(report.totalFinishedKg, 1)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-900">
                      {fmtCurr(report.totalConsumableRs)}
                    </td>
                    {report.totalWastageCostRs > 0 && (
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-900">
                        {fmtCurr(report.totalWastageCostRs)}
                      </td>
                    )}
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {fmtCurr(report.totalUtilitiesRs + report.totalGeneralRs)}
                    </td>
                    {report.totalLaborRs > 0 && (
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {fmtCurr(report.totalLaborRs)}
                      </td>
                    )}
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtCurr(report.grandTotalCost)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      Rs. {fmtNum(report.avgCostPerFinishedKg, 2)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      Rs. {fmtNum(report.avgCostPerPc, 2)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Section 2: Simple Consumables & Utilities Cost per Unit */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-sm text-slate-900">
                2. Consumables, Wastage &amp; Utilities Cost per {basisShortUnit}
              </div>
              <div className="text-[11px] text-slate-600">
                {basisBaseName}:{' '}
                <strong className="font-mono text-slate-900">{basisBaseFormatted}</strong>
                {report.totalMachineHours > 0 && (
                  <span className="ml-2 text-indigo-800 font-mono">
                    · Machine Time: <strong>{fmtNum(report.totalMachineHours, 1)} hrs</strong> ({fmtNum(report.totalMachineHours / 8, 1)} shifts)
                  </span>
                )}
              </div>
            </div>

            <div className="px-5 py-2 bg-emerald-50/50 border-b border-emerald-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-slate-700">
                <span className="font-semibold text-slate-900">Base ({basisBaseName}):</span>{' '}
                <span className="font-mono font-bold text-emerald-900">{basisBaseFormatted}</span>
                <span className="text-slate-500 ml-1.5">
                  ({report.batchCount} batch{report.batchCount === 1 ? '' : 'es'} · {fmtNum(report.totalQty)} pcs · {fmtNum(report.totalFinishedKg, 1)} kg fin.)
                </span>
              </div>
            </div>

            {report.consumptionBreakdown.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <Info className="w-4 h-4 text-slate-400" />
                <span>No consumable, wastage, or utility expenses are allocated to these production batches yet.</span>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-2.5 font-semibold">Consumable / Wastage / Utility</th>
                      <th className="px-5 py-2.5 font-semibold text-right">Total Used</th>
                      <th className="px-5 py-2.5 font-semibold text-right">Total Cost</th>
                      <th className="px-5 py-2.5 font-semibold text-right">Avg Qty / {basisShortUnit}</th>
                      <th className="px-5 py-2.5 font-semibold text-right">Cost / {basisShortUnit}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.consumptionBreakdown.map(row => {
                      const avgQtyPerBase =
                        basisMode === 'per_pc' ? row.avgQtyPerPc : row.avgQtyPerFinishedKg;
                      const avgCostPerBase =
                        basisMode === 'per_pc' ? row.avgCostPerPc : row.avgCostPerFinishedKg;
                      return (
                        <tr key={row.key} className="hover:bg-slate-50">
                          <td className="px-5 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-slate-900">{row.name}</span>
                              {row.expenseType === 'Wastage Expense' && (
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                                  WASTAGE
                                </span>
                              )}
                              {row.allocationBases.includes('By Machine Hours (Shifts)') && (
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                                  MACHINE HRS
                                </span>
                              )}
                              {row.allocationBases.includes('By Wastage Weight (kg)') && (
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                  WASTAGE WT
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {row.expenseType === 'Consumable Consumption'
                                ? 'Consumable'
                                : row.expenseType === 'Wastage Expense'
                                  ? 'Wastage Expense'
                                  : 'Utility'}
                              {row.voucherCount > 1 ? ` · ${row.voucherCount} vouchers` : ''}
                              {row.expenseType === 'Utilities' && row.totalQty && row.qtyUnit && (
                                <span className="text-indigo-700 font-mono">
                                  {' '}· Rs. {fmtNum(row.totalRs / row.totalQty, 2)}/{row.qtyUnit}
                                  {row.avgQtyPerMachineHr !== undefined && (
                                    <> · {fmtNum(row.avgQtyPerMachineHr, 2)} {row.qtyUnit}/mach. hr</>
                                  )}
                                </span>
                              )}
                            </div>
                          </td>
                          <td
                            className={`px-5 py-3 text-right font-mono tabular-nums font-semibold ${
                              row.expenseType === 'Wastage Expense' ? 'text-rose-900' : 'text-amber-900'
                            }`}
                          >
                            {row.totalQty !== undefined && row.qtyUnit
                              ? formatQtySmart(row.totalQty, row.qtyUnit)
                              : '—'}
                          </td>
                          <td className="px-5 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                            {fmtCurr(row.totalRs)}
                          </td>
                          <td className="px-5 py-3 text-right font-mono tabular-nums font-semibold text-slate-800">
                            {row.qtyUnit ? formatQtyPerUnit(avgQtyPerBase, row.qtyUnit) : '—'}
                          </td>
                          <td className="px-5 py-3 text-right font-mono tabular-nums font-bold text-emerald-800 bg-emerald-50/40">
                            Rs. {fmtNum(avgCostPerBase, 2)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-slate-50 border-t border-slate-200 font-bold text-slate-900">
                    <tr>
                      <td colSpan={2} className="px-5 py-3">
                        Total Consumables, Wastage &amp; Utilities
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums">
                        {fmtCurr(report.totalConsumableRs + report.totalWastageCostRs + report.totalUtilitiesRs)}
                      </td>
                      <td className="px-5 py-3 text-right text-[11px] font-normal text-slate-500 font-mono">
                        Base: {basisBaseFormatted}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-emerald-900 bg-emerald-50/60">
                        Rs.{' '}
                        {fmtNum(
                          basisBaseValue > 0
                            ? (report.totalConsumableRs + report.totalWastageCostRs + report.totalUtilitiesRs) /
                                basisBaseValue
                            : 0,
                          2
                        )}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>

        </>
      )}
    </div>
  );
};
