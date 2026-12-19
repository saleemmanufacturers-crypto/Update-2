import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  CheckCircle2,
  Download,
  Droplets,
  Factory,
  Info,
  X
} from 'lucide-react';
import { postConsumableAllocation, postProductionBatch } from '../actions';
import { getDefaultStandard, getStandardById, isConsumablePool } from '../engine';
import type { ERPState, ItemMaster, RawMaterialPool, ToastType } from '../types';
import { downloadSpreadsheet, fmtCurr, fmtNum } from '../utils';

interface ProductionScheduleModalProps {
  state: ERPState;
  updateState: (updater: (prev: ERPState) => ERPState) => void;
  onClose: () => void;
  showToast: (msg: string, type?: ToastType) => void;
}

interface PlannedBatch {
  dayNumber: number;
  date: string;
  shiftType: 'Full Body' | 'Full Plate' | 'Split (Body)' | 'Split (Plate)';
  itemCode: string;
  itemName: string;
  unitWeightKg: number;
  qtyProduced: number;
  finishedWeightKg: number;
  wastagePct: number;
  rawUsedKg: number;
  notes: string;
}

interface PlannedConsumableAlloc {
  poolId: string;
  poolName: string;
  unit: string;
  availableQty: number;
  requiredQty: number;
  estimatedCost: number;
  enoughStock: boolean;
}

function isIsoDate(val: string | undefined): val is string {
  return Boolean(val && /^\d{4}-\d{2}-\d{2}$/.test(val.trim()));
}

function addDaysIso(isoDate: string, offset: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + offset));
  return dt.toISOString().slice(0, 10);
}

function detectBusinessStartDate(state: ERPState): string {
  const dates: string[] = [];
  const push = (v?: string) => {
    if (isIsoDate(v)) dates.push(v.trim());
  };
  (state.rawMaterials || []).forEach(r => push(r.openingDate));
  (state.finishedGoods || []).forEach(f => push(f.openingDate));
  (state.purchases || []).forEach(p => push(p.date));
  (state.productions || []).forEach(p => push(p.date));
  (state.sales || []).forEach(s => push(s.date));
  (state.expenses || []).forEach(e => {
    push(e.date);
    push(e.periodFrom);
  });
  (state.receipts || []).forEach(r => push(r.date));
  (state.payments || []).forEach(p => push(p.date));
  (state.payrolls || []).forEach(p => push(p.date));

  if (dates.length === 0) {
    return new Date().toISOString().slice(0, 10);
  }
  dates.sort();
  return dates[0];
}

function pickDefaultItem(items: ItemMaster[], keyword: string, excludeCode?: string): ItemMaster | undefined {
  const mfg = items.filter(i => i.category !== 'Trading Item' && i.code !== excludeCode);
  const bldcExact = mfg.find(i => {
    const n = i.name.toLowerCase();
    return n.includes('bldc') && n.includes(keyword);
  });
  if (bldcExact) return bldcExact;
  const kwMatch = mfg.find(i => i.name.toLowerCase().includes(keyword));
  if (kwMatch) return kwMatch;
  return mfg[0];
}

function pickDefaultRawPool(
  state: ERPState,
  bodyItem?: ItemMaster,
  plateItem?: ItemMaster
): RawMaterialPool | undefined {
  const rawPools = (state.rawMaterials || []).filter(r => !isConsumablePool(state, r));
  const partyPools = rawPools.filter(r => r.ownershipType === 'Party Material');

  if (bodyItem?.linkedRawMaterialId) {
    const linkedParty = partyPools.find(r => r.id === bodyItem.linkedRawMaterialId);
    if (linkedParty) return linkedParty;
  }
  if (plateItem?.linkedRawMaterialId) {
    const linkedParty = partyPools.find(r => r.id === plateItem.linkedRawMaterialId);
    if (linkedParty) return linkedParty;
  }
  if (bodyItem?.partyName) {
    const byParty = partyPools.find(
      r => r.partyName.toLowerCase() === bodyItem.partyName.toLowerCase()
    );
    if (byParty) return byParty;
  }
  return partyPools[0] || rawPools[0];
}

function distributeZeroSumVariation(count: number, baseQty: number, maxSwingPct: number, seedOffset: number): number[] {
  if (count <= 0) return [];
  const qtys = new Array<number>(count).fill(baseQty);
  if (count === 1 || maxSwingPct <= 0) return qtys;

  const swing = Math.max(1, Math.round(baseQty * maxSwingPct));
  let runningDelta = 0;
  for (let i = 0; i < count - 1; i++) {
    const wave = Math.sin((i + 1 + seedOffset) * 1.37) * 0.65 + Math.cos((i + seedOffset) * 2.11) * 0.35;
    const delta = Math.round(wave * swing);
    qtys[i] = Math.max(1, baseQty + delta);
    runningDelta += qtys[i] - baseQty;
  }
  const lastQty = baseQty - runningDelta;
  if (lastQty >= 1) {
    qtys[count - 1] = lastQty;
  } else {
    return new Array<number>(count).fill(baseQty);
  }
  return qtys;
}

function buildBalancedSchedule(params: {
  startDate: string;
  days: number;
  bodyDailyAvg: number;
  plateDailyAvg: number;
  bodyItem: ItemMaster;
  plateItem: ItemMaster;
  baseWastagePct: number;
  realisticVariation: boolean;
}): {
  batches: PlannedBatch[];
  fullBodyDays: number;
  fullPlateDays: number;
  hasSplitDay: boolean;
  bodySplitQty: number;
  plateSplitQty: number;
  totalBodyQty: number;
  totalPlateQty: number;
  totalRawKg: number;
  totalFinishedKg: number;
  endDate: string;
} {
  const {
    startDate,
    days,
    bodyDailyAvg,
    plateDailyAvg,
    bodyItem,
    plateItem,
    baseWastagePct,
    realisticVariation
  } = params;

  const safeDays = Math.max(1, Math.min(90, Math.round(days)));
  const safeBodyAvg = Math.max(1, Math.round(bodyDailyAvg));
  const safePlateAvg = Math.max(1, Math.round(plateDailyAvg));

  // Single-machine exact share of days so Total Body Qty == Total Plate Qty
  const exactBodyDays = (safeDays * safePlateAvg) / (safeBodyAvg + safePlateAvg);
  const exactPlateDays = safeDays - exactBodyDays;

  const fullBodyDays = Math.floor(exactBodyDays + 1e-9);
  const fullPlateDays = Math.floor(exactPlateDays + 1e-9);
  const hasSplitDay = fullBodyDays + fullPlateDays < safeDays;

  const totalEqualUnits = Math.round(exactBodyDays * safeBodyAvg);
  let bodyFullTotal = fullBodyDays * safeBodyAvg;
  let plateFullTotal = fullPlateDays * safePlateAvg;
  let bodySplitQty = hasSplitDay ? totalEqualUnits - bodyFullTotal : 0;
  let plateSplitQty = hasSplitDay ? totalEqualUnits - plateFullTotal : 0;

  // Guard against any rounding edge-case making split <= 0
  if (hasSplitDay && (bodySplitQty <= 0 || plateSplitQty <= 0)) {
    const adjustedTotal = Math.max(bodyFullTotal + 1, plateFullTotal + 1);
    bodySplitQty = adjustedTotal - bodyFullTotal;
    plateSplitQty = adjustedTotal - plateFullTotal;
  }

  const bodyDayQtys = realisticVariation
    ? distributeZeroSumVariation(fullBodyDays, safeBodyAvg, 0.04, 1)
    : new Array<number>(fullBodyDays).fill(safeBodyAvg);
  const plateDayQtys = realisticVariation
    ? distributeZeroSumVariation(fullPlateDays, safePlateAvg, 0.04, 4)
    : new Array<number>(fullPlateDays).fill(safePlateAvg);

  // If there is no split day and rounding caused a small difference, adjust the last full day so totals match exactly
  if (!hasSplitDay) {
    bodyFullTotal = bodyDayQtys.reduce((s, q) => s + q, 0);
    plateFullTotal = plateDayQtys.reduce((s, q) => s + q, 0);
    const diff = bodyFullTotal - plateFullTotal;
    if (diff !== 0 && plateDayQtys.length > 0 && plateDayQtys[plateDayQtys.length - 1] + diff >= 1) {
      plateDayQtys[plateDayQtys.length - 1] += diff;
    } else if (diff !== 0 && bodyDayQtys.length > 0 && bodyDayQtys[bodyDayQtys.length - 1] - diff >= 1) {
      bodyDayQtys[bodyDayQtys.length - 1] -= diff;
    }
  }

  // Spread full Plate days evenly across the non-split days
  const schedulingDays = hasSplitDay ? safeDays - 1 : safeDays;
  const plateDayIndices = new Set<number>();
  if (fullPlateDays > 0 && schedulingDays > 0) {
    for (let k = 0; k < fullPlateDays; k++) {
      const targetIdx = Math.min(
        schedulingDays - 1,
        Math.round(((k + 1) * schedulingDays) / (fullPlateDays + 1))
      );
      let idx = targetIdx;
      while (plateDayIndices.has(idx) && idx < schedulingDays - 1) idx++;
      while (plateDayIndices.has(idx) && idx > 0) idx--;
      plateDayIndices.add(idx);
    }
  }

  const makeBatch = (
    dayNumber: number,
    date: string,
    shiftType: PlannedBatch['shiftType'],
    item: ItemMaster,
    qty: number,
    seq: number,
    noteSuffix: string
  ): PlannedBatch => {
    const unitWeightKg = Math.max(0.0001, Number(item.unitWeightKg) || 0.1);
    const finishedWeightKg = Number((qty * unitWeightKg).toFixed(4));
    const clampedBase = Math.max(0, Math.min(25, Number(baseWastagePct) || 0));
    const waveWastage = realisticVariation
      ? Math.max(0.25, Math.min(25, clampedBase + Math.sin((seq + 1) * 1.9) * 0.25))
      : clampedBase;
    const wastagePct = Number(waveWastage.toFixed(2));
    const rawUsedKg = Number((finishedWeightKg / (1 - wastagePct / 100)).toFixed(2));
    const safeRawUsedKg = rawUsedKg < finishedWeightKg ? Number(finishedWeightKg.toFixed(2)) : rawUsedKg;
    const actualWastagePct =
      safeRawUsedKg > 0 ? Number((((safeRawUsedKg - finishedWeightKg) / safeRawUsedKg) * 100).toFixed(2)) : 0;

    return {
      dayNumber,
      date,
      shiftType,
      itemCode: item.code,
      itemName: item.name,
      unitWeightKg,
      qtyProduced: qty,
      finishedWeightKg,
      wastagePct: actualWastagePct,
      rawUsedKg: safeRawUsedKg,
      notes: noteSuffix
    };
  };

  const batches: PlannedBatch[] = [];
  let bIdx = 0;
  let pIdx = 0;
  let seq = 0;

  for (let i = 0; i < schedulingDays; i++) {
    const dayNumber = i + 1;
    const date = addDaysIso(startDate, i);
    if (plateDayIndices.has(i) && pIdx < plateDayQtys.length) {
      const qty = plateDayQtys[pIdx++];
      batches.push(
        makeBatch(
          dayNumber,
          date,
          'Full Plate',
          plateItem,
          qty,
          seq++,
          `Day ${dayNumber}/${safeDays} — Single-machine full shift (${plateItem.name})`
        )
      );
    } else if (bIdx < bodyDayQtys.length) {
      const qty = bodyDayQtys[bIdx++];
      batches.push(
        makeBatch(
          dayNumber,
          date,
          'Full Body',
          bodyItem,
          qty,
          seq++,
          `Day ${dayNumber}/${safeDays} — Single-machine full shift (${bodyItem.name})`
        )
      );
    }
  }

  if (hasSplitDay) {
    const splitDayNumber = safeDays;
    const splitDate = addDaysIso(startDate, safeDays - 1);
    batches.push(
      makeBatch(
        splitDayNumber,
        splitDate,
        'Split (Body)',
        bodyItem,
        bodySplitQty,
        seq++,
        `Day ${splitDayNumber}/${safeDays} — Split changeover shift to balance monthly units (${bodyItem.name})`
      )
    );
    batches.push(
      makeBatch(
        splitDayNumber,
        splitDate,
        'Split (Plate)',
        plateItem,
        plateSplitQty,
        seq++,
        `Day ${splitDayNumber}/${safeDays} — Split changeover shift to balance monthly units (${plateItem.name})`
      )
    );
  }

  const totalBodyQty = batches
    .filter(b => b.itemCode === bodyItem.code)
    .reduce((s, b) => s + b.qtyProduced, 0);
  const totalPlateQty = batches
    .filter(b => b.itemCode === plateItem.code)
    .reduce((s, b) => s + b.qtyProduced, 0);
  const totalRawKg = Number(batches.reduce((s, b) => s + b.rawUsedKg, 0).toFixed(2));
  const totalFinishedKg = Number(batches.reduce((s, b) => s + b.finishedWeightKg, 0).toFixed(2));
  const endDate = addDaysIso(startDate, safeDays - 1);

  return {
    batches,
    fullBodyDays,
    fullPlateDays,
    hasSplitDay,
    bodySplitQty,
    plateSplitQty,
    totalBodyQty,
    totalPlateQty,
    totalRawKg,
    totalFinishedKg,
    endDate
  };
}

export const ProductionScheduleModal: React.FC<ProductionScheduleModalProps> = ({
  state,
  updateState,
  onClose,
  showToast
}) => {
  const mfgItems = useMemo(
    () => (state.items || []).filter(i => i.category !== 'Trading Item'),
    [state.items]
  );
  const rawPools = useMemo(
    () => (state.rawMaterials || []).filter(r => !isConsumablePool(state, r)),
    [state]
  );
  const ownConsumablePools = useMemo(
    () =>
      (state.rawMaterials || []).filter(
        r => isConsumablePool(state, r) && r.ownershipType === 'Own Material'
      ),
    [state]
  );

  const defaultBody = useMemo(() => pickDefaultItem(state.items || [], 'body'), [state.items]);
  const defaultPlate = useMemo(
    () => pickDefaultItem(state.items || [], 'plate', defaultBody?.code),
    [state.items, defaultBody?.code]
  );
  const defaultRaw = useMemo(
    () => pickDefaultRawPool(state, defaultBody, defaultPlate),
    [state, defaultBody, defaultPlate]
  );
  const defaultStd = useMemo(() => {
    if (defaultRaw?.standardId) return getStandardById(state, defaultRaw.standardId);
    if (defaultBody?.standardId) return getStandardById(state, defaultBody.standardId);
    return getDefaultStandard(state);
  }, [state, defaultRaw, defaultBody]);

  const [startDate, setStartDate] = useState<string>(() => detectBusinessStartDate(state));
  const [days, setDays] = useState<number>(30);
  const [bodyDailyAvg, setBodyDailyAvg] = useState<number>(700);
  const [plateDailyAvg, setPlateDailyAvg] = useState<number>(1800);
  const [bodyItemCode, setBodyItemCode] = useState<string>(defaultBody?.code || '');
  const [plateItemCode, setPlateItemCode] = useState<string>(defaultPlate?.code || '');
  const [rawPoolId, setRawPoolId] = useState<string>(defaultRaw?.id || '');
  const [stdId, setStdId] = useState<string>(defaultStd?.id || '');
  const [operatorName, setOperatorName] = useState<string>(
    defaultBody?.assignedEmployeeName || state.employees[0]?.name || 'Floor Operator'
  );
  const [wastagePct, setWastagePct] = useState<number>(Number(defaultStd?.wastagePct) || 6.0);
  const [realisticVariation, setRealisticVariation] = useState<boolean>(true);
  const [includeConsumables, setIncludeConsumables] = useState<boolean>(false);

  const selectedBodyItem = useMemo(
    () => mfgItems.find(i => i.code === bodyItemCode),
    [mfgItems, bodyItemCode]
  );
  const selectedPlateItem = useMemo(
    () => mfgItems.find(i => i.code === plateItemCode),
    [mfgItems, plateItemCode]
  );
  const selectedRawPool = useMemo(
    () => rawPools.find(r => r.id === rawPoolId),
    [rawPools, rawPoolId]
  );
  const selectedStd = useMemo(() => getStandardById(state, stdId), [state, stdId]);

  const schedule = useMemo(() => {
    if (!selectedBodyItem || !selectedPlateItem || !isIsoDate(startDate)) return null;
    return buildBalancedSchedule({
      startDate,
      days,
      bodyDailyAvg,
      plateDailyAvg,
      bodyItem: selectedBodyItem,
      plateItem: selectedPlateItem,
      baseWastagePct: wastagePct,
      realisticVariation
    });
  }, [
    startDate,
    days,
    bodyDailyAvg,
    plateDailyAvg,
    selectedBodyItem,
    selectedPlateItem,
    wastagePct,
    realisticVariation
  ]);

  const plannedConsumables: PlannedConsumableAlloc[] = useMemo(() => {
    if (!schedule || !selectedStd) return [];
    const basisKg = Number(selectedStd.batchBasisKg) || 1000;
    const totalRaw = schedule.totalRawKg;
    const results: PlannedConsumableAlloc[] = [];

    const matchPool = (poolIdHint: string | undefined, nameHint: string) => {
      if (poolIdHint) {
        const direct = ownConsumablePools.find(p => p.id === poolIdHint);
        if (direct) return direct;
      }
      const lower = nameHint.toLowerCase();
      return ownConsumablePools.find(p => p.name.toLowerCase().includes(lower));
    };

    const linked = Array.isArray(selectedStd.linkedConsumables) && selectedStd.linkedConsumables.length > 0
      ? selectedStd.linkedConsumables
      : [];

    if (linked.length > 0) {
      for (const lc of linked) {
        const pool = matchPool(lc.poolId, lc.consumableName);
        if (!pool) continue;
        const requiredQty =
          lc.rateType === 'life_kg'
            ? Number(lc.rateValue) > 0
              ? Number((totalRaw / Number(lc.rateValue)).toFixed(3))
              : 0
            : Number(((totalRaw / basisKg) * Number(lc.rateValue || 0)).toFixed(2));
        if (requiredQty <= 0) continue;
        const availableQty = Number(pool.qty) || 0;
        results.push({
          poolId: pool.id,
          poolName: pool.name,
          unit: pool.unit || lc.unit || 'Ltr',
          availableQty,
          requiredQty,
          estimatedCost: Number((requiredQty * (Number(pool.avgRate) || 0)).toFixed(2)),
          enoughStock: availableQty + 1e-6 >= requiredQty
        });
      }
      return results;
    }

    const pushLegacy = (nameHint: string, qty: number) => {
      if (qty <= 0) return;
      const pool = matchPool(undefined, nameHint);
      if (!pool || results.some(r => r.poolId === pool.id)) return;
      const availableQty = Number(pool.qty) || 0;
      results.push({
        poolId: pool.id,
        poolName: pool.name,
        unit: pool.unit || 'Ltr',
        availableQty,
        requiredQty: qty,
        estimatedCost: Number((qty * (Number(pool.avgRate) || 0)).toFixed(2)),
        enoughStock: availableQty + 1e-6 >= qty
      });
    };

    pushLegacy('furnace', Number(((totalRaw / basisKg) * Number(selectedStd.furnaceOilLtr || 0)).toFixed(2)));
    pushLegacy('lube', Number(((totalRaw / basisKg) * Number(selectedStd.lubeOilLtr || 0)).toFixed(2)));
    if ((Number(selectedStd.crucibleLifeKg) || 0) > 0) {
      pushLegacy('crucible', Number((totalRaw / Number(selectedStd.crucibleLifeKg)).toFixed(3)));
    }
    return results;
  }, [schedule, selectedStd, ownConsumablePools]);

  const rawAvailableKg = Number(selectedRawPool?.qty) || 0;
  const rawShortfallKg = schedule ? Math.max(0, Number((schedule.totalRawKg - rawAvailableKg).toFixed(2))) : 0;
  const sameItemSelected = Boolean(bodyItemCode && plateItemCode && bodyItemCode === plateItemCode);
  const canPost = Boolean(
    schedule &&
      selectedRawPool &&
      selectedBodyItem &&
      selectedPlateItem &&
      !sameItemSelected &&
      rawShortfallKg <= 0
  );

  const handleStdChange = (newStdId: string) => {
    setStdId(newStdId);
    const std = getStandardById(state, newStdId);
    if (std) setWastagePct(Number(std.wastagePct) || 0);
  };

  const handleExportPreview = () => {
    if (!schedule) return;
    const rows = schedule.batches.map(b => [
      `Day ${b.dayNumber}`,
      b.date,
      b.shiftType,
      b.itemCode,
      b.itemName,
      b.qtyProduced,
      b.unitWeightKg,
      b.finishedWeightKg,
      `${b.wastagePct.toFixed(2)}%`,
      b.rawUsedKg,
      b.notes
    ]);
    downloadSpreadsheet(
      `Production_Schedule_${startDate}_${days}Days`,
      `${days}-Day Balanced Production Schedule`,
      [
        'Day',
        'Date',
        'Shift Type',
        'Item Code',
        'Item Name',
        'Qty (Pcs)',
        'Unit Wt (kg)',
        'Finished Wt (kg)',
        'Wastage %',
        'Raw Used (kg)',
        'Notes'
      ],
      rows,
      'csv'
    );
    showToast('30-day schedule preview exported.', 'success');
  };

  const handlePostSchedule = () => {
    if (!canPost || !schedule || !selectedRawPool || !selectedBodyItem || !selectedPlateItem) return;

    let errorMsg = '';
    let postedCount = 0;
    let allocCount = 0;

    updateState(prev => {
      let working = prev;
      for (const b of schedule.batches) {
        const res = postProductionBatch(working, {
          date: b.date,
          stdId,
          rawId: rawPoolId,
          itemCode: b.itemCode,
          operatorName: operatorName || 'Floor Operator',
          qtyProduced: b.qtyProduced,
          rawUsedKg: b.rawUsedKg,
          notes: b.notes
        });
        if (!res.ok) {
          errorMsg = `Day ${b.dayNumber} (${b.itemName}): ${res.error}`;
          return prev;
        }
        working = res.state;
        postedCount++;
      }

      if (includeConsumables && plannedConsumables.length > 0) {
        for (const c of plannedConsumables) {
          if (!c.enoughStock) continue;
          const allocRes = postConsumableAllocation(working, {
            entryDate: schedule.endDate,
            periodFrom: schedule.batches[0].date,
            periodTo: schedule.endDate,
            poolId: c.poolId,
            qtyConsumed: c.requiredQty,
            standardIdFilter: stdId || 'All',
            allocationBasis: 'Raw Melted Weight (kg)',
            notes: `Auto-allocated for ${days}-day balanced schedule (${selectedBodyItem.name} & ${selectedPlateItem.name})`
          });
          if (allocRes.ok) {
            working = allocRes.state;
            allocCount++;
          }
        }
      }

      return working;
    });

    if (errorMsg) {
      showToast(errorMsg, 'error');
      return;
    }

    const consMsg = allocCount > 0 ? ` + ${allocCount} own-consumable allocation(s)` : '';
    showToast(
      `Posted ${postedCount} production batches (${fmtNum(schedule.totalBodyQty)} ${selectedBodyItem.name} & ${fmtNum(schedule.totalPlateQty)} ${selectedPlateItem.name})${consMsg}. Existing entries unchanged.`,
      'success'
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <CalendarRange className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Single-Machine Balanced Production Schedule
              </h3>
              <p className="text-[11px] text-slate-500">
                Generates consecutive daily batches from your existing items &amp; Party Material stock without modifying any prior records.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200/60"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Missing setup guard */}
          {(mfgItems.length < 2 || rawPools.length === 0) && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                You need at least <strong>2 manufactured items</strong> (e.g. BLDC Body &amp; BLDC Plate) and <strong>1 Raw Material pool</strong> in your inventory before generating a balanced schedule.
              </div>
            </div>
          )}

          {/* Controls Grid */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Start Date (Business Start)
              </label>
              <input
                type="date"
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Total Days
              </label>
              <input
                type="number"
                min={1}
                max={90}
                value={days}
                onChange={e => setDays(Math.max(1, Math.min(90, Number(e.target.value) || 30)))}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Party Material Pool (Raw Metal)
              </label>
              <select
                value={rawPoolId}
                onChange={e => setRawPoolId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {rawPools.map(r => (
                  <option key={r.id} value={r.id}>
                    {r.name} — {r.ownershipType} ({r.partyName}) · Avail: {fmtNum(r.qty, 1)} {r.unit}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Item 1 (Body)
              </label>
              <select
                value={bodyItemCode}
                onChange={e => setBodyItemCode(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {mfgItems.map(it => (
                  <option key={it.code} value={it.code}>
                    {it.name} ({fmtNum(it.unitWeightKg, 3)} kg/pc)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Body Daily Avg (pcs/day)
              </label>
              <input
                type="number"
                min={1}
                value={bodyDailyAvg}
                onChange={e => setBodyDailyAvg(Math.max(1, Number(e.target.value) || 700))}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Item 2 (Plate)
              </label>
              <select
                value={plateItemCode}
                onChange={e => setPlateItemCode(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {mfgItems.map(it => (
                  <option key={it.code} value={it.code}>
                    {it.name} ({fmtNum(it.unitWeightKg, 3)} kg/pc)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Plate Daily Avg (pcs/day)
              </label>
              <input
                type="number"
                min={1}
                value={plateDailyAvg}
                onChange={e => setPlateDailyAvg(Math.max(1, Number(e.target.value) || 1800))}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Material Standard
              </label>
              <select
                value={stdId}
                onChange={e => handleStdChange(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {(state.standards || []).map(s => (
                  <option key={s.id} value={s.id}>
                    {s.material} ({s.wastagePct}% wastage)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Avg Wastage %
              </label>
              <input
                type="number"
                step="0.1"
                min={0}
                max={25}
                value={wastagePct}
                onChange={e => setWastagePct(Math.max(0, Math.min(25, Number(e.target.value) || 0)))}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Machine Operator
              </label>
              <select
                value={operatorName}
                onChange={e => setOperatorName(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {(state.employees || []).map(emp => (
                  <option key={emp.id} value={emp.name}>
                    {emp.name} — {emp.machine || emp.role} ({emp.wageType})
                  </option>
                ))}
                {state.employees.length === 0 && (
                  <option value="Floor Operator">Floor Operator</option>
                )}
              </select>
            </div>
          </div>

          {/* Options row */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={realisticVariation}
                onChange={e => setRealisticVariation(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Apply slight realistic daily variation (preserves exact daily averages &amp; equal totals)</span>
            </label>
            <button
              type="button"
              onClick={handleExportPreview}
              disabled={!schedule}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Preview CSV</span>
            </button>
          </div>

          {sameItemSelected && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Please select two different items for Body and Plate.</span>
            </div>
          )}

          {/* KPI Summary */}
          {schedule && selectedBodyItem && selectedPlateItem && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div className="p-3 rounded-xl border border-slate-200 bg-white">
                  <div className="text-[11px] font-semibold text-slate-500">Machine Shift Split</div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">
                    {schedule.fullBodyDays}B / {schedule.fullPlateDays}P{schedule.hasSplitDay ? ' + 1 Split' : ''}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {days} days · 1 machine
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/50">
                  <div className="text-[11px] font-semibold text-emerald-700">{selectedBodyItem.name} Total</div>
                  <div className="text-base font-bold text-emerald-900 font-mono tabular-nums mt-0.5">
                    {fmtNum(schedule.totalBodyQty)} pcs
                  </div>
                  <div className="text-[11px] text-emerald-700 mt-0.5">
                    Avg {fmtNum(bodyDailyAvg)}/full day
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/50">
                  <div className="text-[11px] font-semibold text-emerald-700">{selectedPlateItem.name} Total</div>
                  <div className="text-base font-bold text-emerald-900 font-mono tabular-nums mt-0.5">
                    {fmtNum(schedule.totalPlateQty)} pcs
                  </div>
                  <div className="text-[11px] text-emerald-700 mt-0.5 flex items-center gap-1">
                    {schedule.totalBodyQty === schedule.totalPlateQty ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Equal match</span>
                      </>
                    ) : (
                      <span>Diff: {fmtNum(Math.abs(schedule.totalBodyQty - schedule.totalPlateQty))}</span>
                    )}
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-slate-200 bg-white">
                  <div className="text-[11px] font-semibold text-slate-500">Finished Weight</div>
                  <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                    {fmtNum(schedule.totalFinishedKg, 1)} kg
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {startDate} → {schedule.endDate}
                  </div>
                </div>

                <div
                  className={`p-3 rounded-xl border ${
                    rawShortfallKg > 0
                      ? 'border-rose-200 bg-rose-50'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="text-[11px] font-semibold text-slate-500">Party Material Needed</div>
                  <div
                    className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                      rawShortfallKg > 0 ? 'text-rose-800' : 'text-slate-900'
                    }`}
                  >
                    {fmtNum(schedule.totalRawKg, 1)} kg
                  </div>
                  <div className={`text-[11px] mt-0.5 ${rawShortfallKg > 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'}`}>
                    Avail: {fmtNum(rawAvailableKg, 1)} kg
                  </div>
                </div>
              </div>

              {rawShortfallKg > 0 && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <strong>Insufficient Party Material Stock:</strong> This {days}-day schedule needs{' '}
                    <strong>{fmtNum(schedule.totalRawKg, 1)} kg</strong> of <strong>{selectedRawPool?.name}</strong>, but only{' '}
                    <strong>{fmtNum(rawAvailableKg, 1)} kg</strong> is available (short by{' '}
                    <strong>{fmtNum(rawShortfallKg, 1)} kg</strong>). Record the Party Material inward receipt under Purchases first, or reduce the number of days / daily average.
                  </div>
                </div>
              )}

              {/* Own Consumables Section */}
              {plannedConsumables.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                      <Droplets className="w-4 h-4 text-amber-600" />
                      <span>Own Consumables Required (Standard Norm for {fmtNum(schedule.totalRawKg, 1)} kg melt)</span>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-amber-900 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includeConsumables}
                        onChange={e => setIncludeConsumables(e.target.checked)}
                        className="rounded border-amber-400"
                      />
                      <span>Also allocate available own consumables</span>
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {plannedConsumables.map(c => (
                      <div
                        key={c.poolId}
                        className={`p-2 rounded-lg border text-[11px] bg-white ${
                          c.enoughStock ? 'border-amber-200' : 'border-rose-200'
                        }`}
                      >
                        <div className="font-semibold text-slate-900 truncate">{c.poolName}</div>
                        <div className="flex items-center justify-between mt-1 font-mono tabular-nums">
                          <span className="text-slate-700">
                            Need: <strong>{fmtNum(c.requiredQty, 2)} {c.unit}</strong>
                          </span>
                          <span className={c.enoughStock ? 'text-emerald-700' : 'text-rose-700 font-semibold'}>
                            Avail: {fmtNum(c.availableQty, 2)}
                          </span>
                        </div>
                        {c.estimatedCost > 0 && (
                          <div className="text-slate-500 mt-0.5">Est. value: {fmtCurr(c.estimatedCost)}</div>
                        )}
                      </div>
                    ))}
                  </div>
                  {includeConsumables && plannedConsumables.some(c => !c.enoughStock) && (
                    <div className="text-[11px] text-rose-700 flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 shrink-0" />
                      <span>Consumable pools without enough stock will be skipped so your stock is never forced below zero.</span>
                    </div>
                  )}
                </div>
              )}

              {/* Preview Table */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">
                    Schedule Preview ({schedule.batches.length} batches across {days} days)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Existing production batches will remain untouched
                  </span>
                </div>
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-white sticky top-0 border-b border-slate-200 text-[11px] text-slate-600">
                      <tr>
                        <th className="text-left px-3 py-2 font-semibold">Day</th>
                        <th className="text-left px-3 py-2 font-semibold">Date</th>
                        <th className="text-left px-3 py-2 font-semibold">Shift</th>
                        <th className="text-left px-3 py-2 font-semibold">Item</th>
                        <th className="text-right px-3 py-2 font-semibold">Qty (Pcs)</th>
                        <th className="text-right px-3 py-2 font-semibold">Finished (kg)</th>
                        <th className="text-right px-3 py-2 font-semibold">Wastage</th>
                        <th className="text-right px-3 py-2 font-semibold">Raw Used (kg)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {schedule.batches.map((b, idx) => (
                        <tr key={`${b.date}-${b.itemCode}-${idx}`} className="hover:bg-slate-50/70">
                          <td className="px-3 py-1.5 font-mono text-slate-500">#{b.dayNumber}</td>
                          <td className="px-3 py-1.5 font-mono text-slate-700">{b.date}</td>
                          <td className="px-3 py-1.5">
                            <span
                              className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded ${
                                b.shiftType === 'Full Body'
                                  ? 'bg-slate-100 text-slate-800'
                                  : b.shiftType === 'Full Plate'
                                    ? 'bg-sky-50 text-sky-800'
                                    : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {b.shiftType}
                            </span>
                          </td>
                          <td className="px-3 py-1.5 font-medium text-slate-900">{b.itemName}</td>
                          <td className="px-3 py-1.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {fmtNum(b.qtyProduced)}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-700">
                            {fmtNum(b.finishedWeightKg, 2)}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-600">
                            {b.wastagePct.toFixed(2)}%
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-900">
                            {fmtNum(b.rawUsedKg, 2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0" />
            <span>
              Deducts Party Material per batch, adds Finished Goods, and queues operator wage referrals for Payroll approval.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handlePostSchedule}
              disabled={!canPost}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Factory className="w-3.5 h-3.5" />
              <span>
                Post {days}-Day Production ({schedule?.batches.length || 0} Batches)
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
