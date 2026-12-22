import type {
  AccountMaster,
  ConsumableAllocationBasis,
  ConsumableAllocationRecord,
  ConsumableBatchAllocationShare,
  CustomerMaster,
  EmployeeMaster,
  ERPState,
  ExpenseNature,
  ExpenseRecord,
  FinishedGoodStock,
  ItemMaster,
  MaterialMaster,
  MaterialStandard,
  OwnershipType,
  PayrollRecord,
  ProductionBatch,
  ProductionConsumableUsage,
  RawMaterialPool,
  StandardConsumableNorm,
  UnitCostEntry,
  VendorMaster
} from './types';
import { fmtCurr, fmtNum, matchesDateRange } from './utils';

export function resolveExpenseType(ex?: Partial<ExpenseRecord> | null): ExpenseNature {
  if (!ex) return 'General';
  if (
    ex.expenseType === 'General' ||
    ex.expenseType === 'Utilities' ||
    ex.expenseType === 'Consumable Consumption' ||
    ex.expenseType === 'Wastage Expense'
  ) {
    return ex.expenseType;
  }
  const catLower = String(ex.category || '').trim().toLowerCase();
  if (catLower === 'wastage expense') {
    return 'Wastage Expense';
  }
  if (ex.consumablePoolId || catLower === 'consumable consumption') {
    return 'Consumable Consumption';
  }
  if (
    catLower.includes('electric') ||
    catLower.includes('power') ||
    catLower.includes('wapda') ||
    catLower.includes('gas') ||
    catLower.includes('water') ||
    catLower.includes('utility') ||
    catLower.includes('utilities') ||
    catLower.includes('fuel') ||
    catLower.includes('diesel')
  ) {
    return 'Utilities';
  }
  return 'General';
}

export function isExpenseAllocatedToProduction(ex?: Partial<ExpenseRecord> | null): boolean {
  if (!ex) return false;
  if (typeof ex.isAllocatedToProduction === 'boolean') {
    return ex.isAllocatedToProduction;
  }
  return ex.allocationType === 'Factory Overhead (Allocatable)';
}

export function getDefaultStandard(state: ERPState): MaterialStandard {
  const list = Array.isArray(state?.standards) ? state.standards : [];
  return (
    list.find(s => s.isDefault) ||
    list[0] || {
      id: 'STD-001',
      material: 'Silver (Aluminum Alloy)',
      processType: 'Melting & Die-Casting',
      isDefault: true,
      batchBasisKg: 1000,
      wastagePct: 6.0,
      furnaceOilLtr: 200,
      lubeOilLtr: 3.0,
      crucibleLifeKg: 5000,
      notes: ''
    }
  );
}

export function getStandardById(state: ERPState, stdId?: string): MaterialStandard {
  if (!stdId) return getDefaultStandard(state);
  return (state.standards || []).find(s => s.id === stdId) || getDefaultStandard(state);
}

export function getStandardProcessLabels(std?: Partial<MaterialStandard> | null) {
  const pType = std?.processType || 'Melting & Die-Casting';
  if (pType === 'Cutting & Deep Drawing') {
    return {
      processType: pType,
      wastageLabel: 'Sheet Cutting & Trim Scrap (%)',
      wastageShort: 'Trim Scrap',
      primaryOilLabel: 'Heating / Annealing Fuel Oil',
      primaryOilShort: 'Heat / Fuel Oil',
      secondaryOilLabel: 'Drawing & Cutting Oil',
      secondaryOilShort: 'Drawing Oil',
      toolingLabel: 'Die / Punch Tool Life',
      toolingUnit: 'kg / set',
      toolingShortUnit: 'Sets',
      toolingWearLabel: 'Die / Tool Wear'
    };
  }
  if (pType === 'Machining & Fabrication') {
    return {
      processType: pType,
      wastageLabel: 'Machining / Process Scrap (%)',
      wastageShort: 'Process Scrap',
      primaryOilLabel: 'Pre-Heat / Fuel Oil',
      primaryOilShort: 'Fuel Oil',
      secondaryOilLabel: 'Coolant & Cutting Oil',
      secondaryOilShort: 'Coolant Oil',
      toolingLabel: 'Tooling / Insert Life',
      toolingUnit: 'kg / set',
      toolingShortUnit: 'Sets',
      toolingWearLabel: 'Tooling Wear'
    };
  }
  return {
    processType: 'Melting & Die-Casting',
    wastageLabel: 'Standard Melting Wastage (%)',
    wastageShort: 'Wastage',
    primaryOilLabel: 'Furnace Oil',
    primaryOilShort: 'Furnace Oil',
    secondaryOilLabel: 'Lubrication Oil',
    secondaryOilShort: 'Lube Oil',
    toolingLabel: 'Crucible Pot Melt Life',
    toolingUnit: 'kg / pot',
    toolingShortUnit: 'Pcs',
    toolingWearLabel: 'Crucible Wear'
  };
}

export function getStandardForItem(
  state: ERPState,
  item?: ItemMaster | null,
  fallbackRm?: RawMaterialPool | null
): MaterialStandard {
  if (fallbackRm?.standardId && (state.standards || []).some(s => s.id === fallbackRm.standardId)) {
    return getStandardById(state, fallbackRm.standardId);
  }
  if (item) {
    const matchedRm = state.rawMaterials.find(
      r =>
        (item.linkedRawMaterialId && r.id === item.linkedRawMaterialId) ||
        (item.linkedRawMaterial && r.name === item.linkedRawMaterial)
    );
    if (matchedRm?.standardId && (state.standards || []).some(s => s.id === matchedRm.standardId)) {
      return getStandardById(state, matchedRm.standardId);
    }
  }
  if (item?.standardId && (state.standards || []).some(s => s.id === item.standardId)) {
    return getStandardById(state, item.standardId);
  }
  return getDefaultStandard(state);
}

export function isConsumableMaterial(rm?: RawMaterialPool | null): boolean {
  if (!rm) return false;
  const n = (rm.name || '').toLowerCase();
  return (
    rm.category === 'Consumables' ||
    rm.id === 'RM-006' ||
    rm.id === 'RM-007' ||
    rm.id === 'RM-008' ||
    n.includes('furnace oil') ||
    n.includes('lubrication oil') ||
    n.includes('lube oil') ||
    n.includes('drawing oil') ||
    n.includes('crucible')
  );
}

export function isConsumablePool(state: ERPState, rm?: RawMaterialPool | null): boolean {
  if (!rm) return false;
  if (isConsumableMaterial(rm)) return true;
  if (rm.materialId) {
    const mat = (state.materials || []).find(m => m.id === rm.materialId);
    if (mat?.kind === 'Consumable') return true;
  }
  return false;
}

export function isWastageReplacementPool(rm?: RawMaterialPool | null): boolean {
  if (!rm) return false;
  return rm.category === 'Wastage Replacement';
}

export interface ZeroWastagePartyRow {
  poolId: string;
  poolName: string;
  partyName: string;
  standardId?: string;
  unit: string;
  bookStockKg: number;
  totalWastageKg: number;
  adjustmentShortageKg: number;
  totalReplenishedKg: number;
  unreplenishedGapKg: number;
  stdWastagePct: number;
  grossUpGapKg: number;
  zeroWastageExpectedKg: number;
  estReplacementRate: number;
  estGapValueRs: number;
  estGrossGapValueRs: number;
}

export function computeZeroWastagePartyStock(state: ERPState): ZeroWastagePartyRow[] {
  const replacementPools = (state.rawMaterials || []).filter(r => isWastageReplacementPool(r));
  const globalReplQty = replacementPools.reduce((s, r) => s + Math.max(0, Number(r.qty) || 0), 0);
  const globalReplVal = replacementPools.reduce(
    (s, r) => s + Math.max(0, Number(r.qty) || 0) * (Number(r.avgRate) || 0),
    0
  );
  const globalReplAvgRate =
    globalReplQty > 0
      ? globalReplVal / globalReplQty
      : replacementPools.find(r => Number(r.avgRate) > 0)?.avgRate || 0;

  const partyPools = (state.rawMaterials || []).filter(
    r =>
      r.ownershipType === 'Party Material' &&
      (r.unit || 'KG').toUpperCase() === 'KG' &&
      !isConsumablePool(state, r) &&
      !isWastageReplacementPool(r)
  );

  return partyPools.map(pool => {
    const bookStockKg = Number(pool.qty) || 0;
    const matchedProds = (state.productions || []).filter(
      p =>
        p.ownershipType === 'Party Material' &&
        (p.rawMaterialId === pool.id ||
          (!p.rawMaterialId &&
            p.partyName === pool.partyName &&
            p.rawMaterialName.toLowerCase() === pool.name.toLowerCase()))
    );
    const totalWastageKg = matchedProds.reduce((s, p) => s + Math.max(0, Number(p.wastageKg) || 0), 0);
    const totalRawUsedKg = matchedProds.reduce((s, p) => s + Math.max(0, Number(p.rawUsedKg) || 0), 0);

    // Scenario 2: Include downward Party Material Raw Material Adjustments so reducing book stock
    // down to physical stock never hides the underestimated wastage from the gap.
    const adjustmentShortageKg = (state.adjustments || [])
      .filter(
        adj =>
          adj.entryKind === 'Raw Material Adjustment' &&
          adj.targetRef === pool.id &&
          Number(adj.qtyDelta) < 0
      )
      .reduce((s, adj) => s + Math.abs(Number(adj.qtyDelta) || 0), 0);

    const totalReplenishedKg = (state.expenses || [])
      .filter(
        ex =>
          resolveExpenseType(ex) === 'Wastage Expense' &&
          ex.targetPartyPoolId === pool.id
      )
      .reduce((s, ex) => s + Math.max(0, Number(ex.consumableQty) || 0), 0);

    const totalLossKg = totalWastageKg + adjustmentShortageKg;
    const unreplenishedGapKg = Math.max(0, totalLossKg - totalReplenishedKg);
    const zeroWastageExpectedKg = bookStockKg + unreplenishedGapKg;

    const poolStd = pool.standardId
      ? (state.standards || []).find(s => s.id === pool.standardId)
      : undefined;
    const defaultStd = getDefaultStandard(state);
    const actualWeightedPct = totalRawUsedKg > 0 ? (totalLossKg / totalRawUsedKg) * 100 : 0;
    const stdWastagePct =
      actualWeightedPct > 0 && actualWeightedPct < 50
        ? Number(actualWeightedPct.toFixed(2))
        : Number(poolStd?.wastagePct ?? defaultStd?.wastagePct ?? 0);
    const grossUpGapKg =
      unreplenishedGapKg > 0 && stdWastagePct > 0 && stdWastagePct < 100
        ? Number((unreplenishedGapKg / (1 - stdWastagePct / 100)).toFixed(2))
        : unreplenishedGapKg;

    const matchedRepl =
      (pool.standardId &&
        replacementPools.find(r => r.standardId === pool.standardId && Number(r.avgRate) > 0)) ||
      replacementPools.find(r => r.name.toLowerCase().includes(pool.name.toLowerCase()) && Number(r.avgRate) > 0);
    const ownFallback = (state.rawMaterials || []).find(
      r =>
        r.ownershipType === 'Own Material' &&
        !isConsumablePool(state, r) &&
        !isWastageReplacementPool(r) &&
        ((pool.standardId && r.standardId === pool.standardId) ||
          r.name.toLowerCase() === pool.name.toLowerCase()) &&
        Number(r.avgRate) > 0
    );
    const estReplacementRate = Number(matchedRepl?.avgRate) || globalReplAvgRate || Number(ownFallback?.avgRate) || 0;

    return {
      poolId: pool.id,
      poolName: pool.name,
      partyName: pool.partyName,
      standardId: pool.standardId,
      unit: pool.unit || 'KG',
      bookStockKg,
      totalWastageKg,
      adjustmentShortageKg,
      totalReplenishedKg,
      unreplenishedGapKg,
      stdWastagePct,
      grossUpGapKg,
      zeroWastageExpectedKg,
      estReplacementRate,
      estGapValueRs: unreplenishedGapKg * estReplacementRate,
      estGrossGapValueRs: grossUpGapKg * estReplacementRate
    };
  });
}

export interface ConsumableMetricRow {
  standardId: string;
  materialId: string;
  label: string;
  unit: string;
  rateUnitLabel: string;
  defaultRate: number;
  batchOnlyRate: number;
  liveRate: number;
  batchTotal: number;
  periodAllocatedTotal?: number;
  recAdjustment: number;
  actualTotal: number;
  variancePct: number;
  stdField: 'furnaceOilLtr' | 'lubeOilLtr' | 'crucibleLifeKg';
  defaultPotsPerBasis?: number;
  livePotsPerBasis?: number;
}

export function computeLiveConsumableMetrics(state: ERPState, stdId: string | null = null) {
  const defaultStd = getDefaultStandard(state);
  const std = stdId ? getStandardById(state, stdId) : defaultStd;
  const labels = getStandardProcessLabels(std);
  const basisKg = Number(std.batchBasisKg) || 1000;

  const matchingProductions = state.productions.filter(p => {
    if (!p.standardId) return std.id === defaultStd.id;
    return p.standardId === std.id;
  });

  const totalMeltedKg = matchingProductions.reduce((s, p) => s + (Number(p.rawUsedKg) || 0), 0);
  const batchFurnaceOil = matchingProductions.reduce((s, p) => s + (Number(p.furnaceOilUsed) || 0), 0);
  const batchLubeOil = matchingProductions.reduce((s, p) => s + (Number(p.lubeOilUsed) || 0), 0);
  const batchCruciblePcs = matchingProductions.reduce((s, p) => s + (Number(p.crucibleUsedPcs) || 0), 0);

  const matchingBatchIds = new Set(matchingProductions.map(p => p.id));
  const sumAllocatedConsumption = (nameSubs: string[], poolIds: string[]) => {
    let sum = 0;
    for (const alloc of state.consumableAllocations || []) {
      const pool = state.rawMaterials.find(rm => rm.id === alloc.poolId);
      const lowerName = (alloc.poolName || pool?.name || '').toLowerCase();
      const matchesMat =
        poolIds.includes(alloc.poolId) || nameSubs.some(sub => lowerName.includes(sub));
      if (!matchesMat) continue;

      if (Array.isArray(alloc.batchAllocations) && alloc.batchAllocations.length > 0) {
        for (const share of alloc.batchAllocations) {
          if (matchingBatchIds.has(share.batchId)) {
            sum += Number(share.allocatedQty) || 0;
          }
        }
      } else {
        const filterStd = alloc.standardIdFilter;
        const matchesStd =
          filterStd && filterStd !== 'All'
            ? filterStd === std.id
            : pool?.standardId
              ? pool.standardId === std.id
              : std.id === defaultStd.id || state.standards.length === 1;
        if (matchesStd) sum += Number(alloc.qtyConsumed) || 0;
      }
    }

    for (const ex of state.expenses || []) {
      if (resolveExpenseType(ex) !== 'Consumable Consumption') continue;
      const pool = state.rawMaterials.find(rm => rm.id === ex.consumablePoolId);
      const lowerName = (ex.consumablePoolName || pool?.name || ex.description || '').toLowerCase();
      const matchesMat =
        (ex.consumablePoolId && poolIds.includes(ex.consumablePoolId)) ||
        nameSubs.some(sub => lowerName.includes(sub));
      if (!matchesMat) continue;
      const qtyConsumed = Number(ex.consumableQty) || 0;
      if (qtyConsumed <= 0) continue;

      if (isExpenseAllocatedToProduction(ex)) {
        const pFrom = ex.periodFrom || ex.date || '';
        const pTo = ex.periodTo || ex.date || '';
        const allPeriodBatches = (state.productions || []).filter(p => matchesDateRange(p.date, pFrom, pTo));
        const totalPeriodWt = allPeriodBatches.reduce((s, p) => s + (Number(p.finishedWeightKg) || 0), 0);
        if (allPeriodBatches.length > 0 && totalPeriodWt > 0) {
          const matchedWt = allPeriodBatches
            .filter(p => matchingBatchIds.has(p.id))
            .reduce((s, p) => s + (Number(p.finishedWeightKg) || 0), 0);
          sum += qtyConsumed * (matchedWt / totalPeriodWt);
          continue;
        }
      }

      const matchesStd = pool?.standardId
        ? pool.standardId === std.id
        : std.id === defaultStd.id || state.standards.length === 1;
      if (matchesStd) sum += qtyConsumed;
    }
    return sum;
  };

  const allocFurnaceOil = sumAllocatedConsumption(['furnace oil'], ['RM-006']);
  const allocLubeOil = sumAllocatedConsumption(
    ['lubrication oil', 'lube oil', 'drawing oil'],
    ['RM-007']
  );
  const allocCrucible = sumAllocatedConsumption(['crucible'], ['RM-008']);

  const recs = state.reconciliations || [];
  const sumExtraConsumption = (matId: string, nameSubs: string[]) => {
    return recs
      .filter(r => {
        const rmObj = state.rawMaterials.find(rm => rm.id === r.materialId);
        const recStdId = r.standardId || rmObj?.standardId || '';
        const matchesStd = recStdId ? recStdId === std.id : std.id === defaultStd.id || state.standards.length === 1;
        const matchesMat =
          r.materialId === matId || nameSubs.some(sub => (r.materialName || '').toLowerCase().includes(sub));
        return matchesStd && matchesMat;
      })
      .reduce((s, r) => s + (-Number(r.varianceQty) || 0), 0);
  };

  const recExtraFurnaceOil = sumExtraConsumption('RM-006', ['furnace oil']);
  const recExtraLubeOil = sumExtraConsumption('RM-007', ['lubrication oil', 'lube oil', 'drawing oil']);
  const recExtraCrucible = sumExtraConsumption('RM-008', ['crucible']);

  const combinedBatchAndAllocFurnace = batchFurnaceOil + allocFurnaceOil;
  const combinedBatchAndAllocLube = batchLubeOil + allocLubeOil;
  const combinedBatchAndAllocCrucible = batchCruciblePcs + allocCrucible;

  const actualFurnaceOil = Math.max(0, combinedBatchAndAllocFurnace + recExtraFurnaceOil);
  const actualLubeOil = Math.max(0, combinedBatchAndAllocLube + recExtraLubeOil);
  const actualCruciblePcs = Math.max(0, combinedBatchAndAllocCrucible + recExtraCrucible);

  const furnaceBatchRate =
    totalMeltedKg > 0 ? (combinedBatchAndAllocFurnace / totalMeltedKg) * basisKg : Number(std.furnaceOilLtr);
  const furnaceLiveRate = totalMeltedKg > 0 ? (actualFurnaceOil / totalMeltedKg) * basisKg : Number(std.furnaceOilLtr);

  const lubeBatchRate =
    totalMeltedKg > 0 ? (combinedBatchAndAllocLube / totalMeltedKg) * basisKg : Number(std.lubeOilLtr);
  const lubeLiveRate = totalMeltedKg > 0 ? (actualLubeOil / totalMeltedKg) * basisKg : Number(std.lubeOilLtr);

  const crucibleDefaultLifeKg = Number(std.crucibleLifeKg) || 0;
  const crucibleDefaultPotsPerBasis = crucibleDefaultLifeKg > 0 ? basisKg / crucibleDefaultLifeKg : 0;
  const crucibleBatchLifeKg =
    combinedBatchAndAllocCrucible > 0 ? totalMeltedKg / combinedBatchAndAllocCrucible : crucibleDefaultLifeKg;
  const crucibleLiveLifeKg = actualCruciblePcs > 0 ? totalMeltedKg / actualCruciblePcs : crucibleDefaultLifeKg;
  const crucibleLivePotsPerBasis =
    totalMeltedKg > 0 ? (actualCruciblePcs / totalMeltedKg) * basisKg : crucibleDefaultPotsPerBasis;

  const calcPctDiff = (liveVal: number, stdVal: number) => {
    if (!stdVal || stdVal === 0) return 0;
    return ((liveVal - stdVal) / stdVal) * 100;
  };

  const furnaceOil: ConsumableMetricRow = {
    standardId: std.id,
    materialId: 'RM-006',
    label: labels.primaryOilLabel,
    unit: 'Ltr',
    rateUnitLabel: `Ltr / ${fmtNum(basisKg)} kg`,
    defaultRate: Number(std.furnaceOilLtr),
    batchOnlyRate: Number(furnaceBatchRate.toFixed(2)),
    liveRate: Number(furnaceLiveRate.toFixed(2)),
    batchTotal: Number(combinedBatchAndAllocFurnace.toFixed(2)),
    periodAllocatedTotal: Number(allocFurnaceOil.toFixed(2)),
    recAdjustment: Number(recExtraFurnaceOil.toFixed(2)),
    actualTotal: Number(actualFurnaceOil.toFixed(2)),
    variancePct: Number(calcPctDiff(furnaceLiveRate, Number(std.furnaceOilLtr)).toFixed(1)),
    stdField: 'furnaceOilLtr'
  };

  const lubeOil: ConsumableMetricRow = {
    standardId: std.id,
    materialId: 'RM-007',
    label: labels.secondaryOilLabel,
    unit: 'Ltr',
    rateUnitLabel: `Ltr / ${fmtNum(basisKg)} kg`,
    defaultRate: Number(std.lubeOilLtr),
    batchOnlyRate: Number(lubeBatchRate.toFixed(2)),
    liveRate: Number(lubeLiveRate.toFixed(2)),
    batchTotal: Number(combinedBatchAndAllocLube.toFixed(2)),
    periodAllocatedTotal: Number(allocLubeOil.toFixed(2)),
    recAdjustment: Number(recExtraLubeOil.toFixed(2)),
    actualTotal: Number(actualLubeOil.toFixed(2)),
    variancePct: Number(calcPctDiff(lubeLiveRate, Number(std.lubeOilLtr)).toFixed(1)),
    stdField: 'lubeOilLtr'
  };

  const crucible: ConsumableMetricRow = {
    standardId: std.id,
    materialId: 'RM-008',
    label: labels.toolingLabel,
    unit: labels.toolingShortUnit,
    rateUnitLabel: labels.toolingUnit,
    defaultRate: Math.round(crucibleDefaultLifeKg),
    batchOnlyRate: Math.round(crucibleBatchLifeKg),
    liveRate: Math.round(crucibleLiveLifeKg),
    defaultPotsPerBasis: Number(crucibleDefaultPotsPerBasis.toFixed(3)),
    livePotsPerBasis: Number(crucibleLivePotsPerBasis.toFixed(3)),
    batchTotal: Number(combinedBatchAndAllocCrucible.toFixed(3)),
    periodAllocatedTotal: Number(allocCrucible.toFixed(3)),
    recAdjustment: Number(recExtraCrucible.toFixed(3)),
    actualTotal: Number(actualCruciblePcs.toFixed(3)),
    variancePct: Number(calcPctDiff(crucibleDefaultLifeKg, crucibleLiveLifeKg).toFixed(1)),
    stdField: 'crucibleLifeKg'
  };

  return {
    std,
    labels,
    basisKg,
    totalMeltedKg,
    batchCount: matchingProductions.length,
    furnaceOil,
    lubeOil,
    crucible
  };
}

export function getConsumableMetricForMaterial(state: ERPState, rm?: RawMaterialPool | null): ConsumableMetricRow | null {
  if (!rm) return null;
  const m = computeLiveConsumableMetrics(state, rm.standardId || null);
  const n = (rm.name || '').toLowerCase();
  if (rm.id === 'RM-006' || n.includes('furnace oil')) return m.furnaceOil;
  if (rm.id === 'RM-007' || n.includes('lubrication oil') || n.includes('lube oil') || n.includes('drawing oil'))
    return m.lubeOil;
  if (rm.id === 'RM-008' || n.includes('crucible')) return m.crucible;
  return null;
}

export function computeFinancials(state: ERPState) {
  const accountBalances = state.accounts.map(acc => {
    let balance = Number(acc.openingBalance) || 0;
    state.receipts.forEach(r => {
      if (r.accountId === acc.id) balance += Number(r.amount) || 0;
    });
    state.sales.forEach(s => {
      if (s.accountId === acc.id && s.paymentMode === 'Cash') {
        balance += (s.entryType === 'Return' ? -1 : 1) * (Number(s.totalAmount) || 0);
      }
    });
    state.purchases.forEach(p => {
      if (p.ownershipType === 'Own Material' && p.paymentStatus === 'Paid Cash/Bank' && p.accountId === acc.id) {
        balance -= Number(p.totalAmount) || 0;
      }
    });
    state.payments.forEach(pmt => {
      if (pmt.accountId === acc.id) balance -= Number(pmt.amount) || 0;
    });
    state.expenses.forEach(exp => {
      const et = resolveExpenseType(exp);
      if (exp.accountId === acc.id && et !== 'Consumable Consumption' && et !== 'Wastage Expense') {
        balance -= Number(exp.amount) || 0;
      }
    });
    state.payrolls.forEach(pay => {
      if (pay.paymentStatus === 'Paid' && pay.accountId === acc.id) balance -= Number(pay.netPayable) || 0;
    });
    (state.adjustments || []).forEach(adj => {
      if (adj.targetModule === 'Cash & Banks' && adj.targetRef === acc.id) {
        balance += Number(adj.amountDelta) || 0;
      }
    });
    return { ...acc, balance };
  });

  const totalCashBank = accountBalances.reduce((sum, a) => sum + a.balance, 0);

  const customerBalances = state.customers.map(c => {
    let billed = 0;
    let returns = 0;
    let received = 0;
    let adjusted = 0;
    state.sales.forEach(s => {
      if (s.customerName === c.name) {
        const amt = Number(s.totalAmount) || 0;
        if (s.entryType === 'Return') {
          returns += amt;
          if (s.paymentMode === 'Cash') received -= amt;
        } else {
          billed += amt;
          if (s.paymentMode === 'Cash') received += amt;
        }
      }
    });
    state.receipts.forEach(r => {
      if (r.customerName === c.name) received += Number(r.amount) || 0;
    });
    (state.adjustments || []).forEach(adj => {
      if (adj.targetModule === 'Customers' && adj.targetRef === c.name) {
        adjusted += Number(adj.amountDelta) || 0;
      }
    });
    const closing = (Number(c.openingBalance) || 0) + billed - returns - received + adjusted;
    return { ...c, billed, returns, received, adjusted, closing };
  });
  const totalReceivables = customerBalances.reduce((s, c) => s + c.closing, 0);

  const vendorBalances = state.vendors.map(v => {
    let purchasedCredit = 0;
    let paid = 0;
    let adjusted = 0;
    state.purchases.forEach(p => {
      if (
        p.ownershipType === 'Own Material' &&
        p.vendorOrParty === v.name &&
        p.paymentStatus === 'Credit (Vendor Ledger)'
      ) {
        purchasedCredit += Number(p.totalAmount) || 0;
      }
    });
    state.payments.forEach(pmt => {
      if (pmt.vendorName === v.name) paid += Number(pmt.amount) || 0;
    });
    (state.adjustments || []).forEach(adj => {
      if (adj.targetModule === 'Vendors' && adj.targetRef === v.name) {
        adjusted += Number(adj.amountDelta) || 0;
      }
    });
    const closing = (Number(v.openingBalance) || 0) + purchasedCredit - paid + adjusted;
    return { ...v, purchasedCredit, paid, adjusted, closing };
  });
  const totalPayables = vendorBalances.reduce((s, v) => s + v.closing, 0);

  const jobWorkRevenue = state.sales
    .filter(s => s.saleMode === 'Job-Work Labor')
    .reduce((sum, s) => sum + (s.entryType === 'Return' ? -1 : 1) * (Number(s.totalAmount) || 0), 0);
  const ownMaterialRevenue = state.sales
    .filter(s => s.saleMode === 'Own Material Sale')
    .reduce((sum, s) => sum + (s.entryType === 'Return' ? -1 : 1) * (Number(s.totalAmount) || 0), 0);
  const totalRevenue = jobWorkRevenue + ownMaterialRevenue;

  const ownPurchasesTotal = state.purchases
    .filter(p => p.ownershipType === 'Own Material')
    .reduce((sum, p) => sum + (Number(p.totalAmount) || 0), 0);

  const directLaborTotal = state.payrolls
    .filter(p => p.paymentStatus === 'Paid')
    .reduce((sum, p) => sum + (Number(p.grossWages) || 0), 0);

  const generalExpenseTotal = state.expenses
    .filter(e => resolveExpenseType(e) === 'General')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const utilitiesExpenseTotal = state.expenses
    .filter(e => resolveExpenseType(e) === 'Utilities')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const recordedConsumableExpenseTotal = state.expenses
    .filter(e => resolveExpenseType(e) === 'Consumable Consumption')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const wastageExpenseTotal = state.expenses
    .filter(e => resolveExpenseType(e) === 'Wastage Expense')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const totalRecordedExpenses =
    generalExpenseTotal + utilitiesExpenseTotal + recordedConsumableExpenseTotal + wastageExpenseTotal;
  const allocatedExpensesTotal = state.expenses
    .filter(e => isExpenseAllocatedToProduction(e))
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const unallocatedExpensesTotal = Math.max(0, totalRecordedExpenses - allocatedExpensesTotal);

  const nonConsumableExpenses = state.expenses.filter(e => {
    const et = resolveExpenseType(e);
    return et !== 'Consumable Consumption' && et !== 'Wastage Expense';
  });
  const factoryOverheadTotal = nonConsumableExpenses
    .filter(e => isExpenseAllocatedToProduction(e))
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const sellingExpenseTotal = nonConsumableExpenses
    .filter(e => !isExpenseAllocatedToProduction(e) && e.allocationType === 'Direct Selling / Dispatch')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const adminExpenseTotal = nonConsumableExpenses
    .filter(e => !isExpenseAllocatedToProduction(e) && e.allocationType !== 'Direct Selling / Dispatch')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const getConsumableRate = (
    stdId: string | undefined,
    predicate: (r: RawMaterialPool) => boolean,
    fallback: number
  ) => {
    const matched =
      (stdId && state.rawMaterials.find(r => r.standardId === stdId && predicate(r))) ||
      state.rawMaterials.find(predicate);
    return matched ? Number(matched.avgRate) || fallback : fallback;
  };

  const batchConsumablesCost = state.productions.reduce((sum, p) => {
    if (Array.isArray(p.linkedConsumablesUsed) && p.linkedConsumablesUsed.length > 0) {
      return (
        sum +
        p.linkedConsumablesUsed.reduce((sub, item) => {
          const matchedPool =
            (item.poolId && state.rawMaterials.find(r => r.id === item.poolId)) ||
            resolveConsumableInventoryPool(state, {
              consumableId: item.consumableId,
              consumableName: item.consumableName,
              standardId: p.standardId
            });
          const n = item.consumableName.toLowerCase();
          const fallbackRate = n.includes('furnace')
            ? 260
            : n.includes('lube') || n.includes('lubrication') || n.includes('drawing') || n.includes('coolant')
              ? 850
              : n.includes('crucible')
                ? 18500
                : 0;
          const rate = matchedPool ? Number(matchedPool.avgRate) || fallbackRate : fallbackRate;
          return sub + (Number(item.usedQty) || 0) * rate;
        }, 0)
      );
    }
    const fRate = getConsumableRate(p.standardId, r => r.name.toLowerCase().includes('furnace oil'), 260);
    const lRate = getConsumableRate(
      p.standardId,
      r => {
        const n = r.name.toLowerCase();
        return n.includes('lubrication oil') || n.includes('lube oil') || n.includes('drawing oil');
      },
      850
    );
    const cRate = getConsumableRate(p.standardId, r => r.name.toLowerCase().includes('crucible'), 18500);
    return (
      sum +
      (Number(p.furnaceOilUsed) || 0) * fRate +
      (Number(p.lubeOilUsed) || 0) * lRate +
      (Number(p.crucibleUsedPcs) || 0) * cRate
    );
  }, 0);

  const periodAllocatedConsumablesCost = (state.consumableAllocations || []).reduce(
    (sum, a) => sum + (Number(a.totalCost) || 0),
    0
  );
  const productionConsumablesCost =
    batchConsumablesCost + periodAllocatedConsumablesCost + recordedConsumableExpenseTotal;

  const consumptionVarianceCost =
    (state.reconciliations || []).reduce((sum, r) => {
      return sum + (-Number(r.varianceQty) || 0) * (Number(r.rate) || 0);
    }, 0) +
    (state.adjustments || [])
      .filter(adj => adj.entryKind === 'Raw Material Adjustment')
      .reduce((sum, adj) => sum + (-Number(adj.amountDelta) || 0), 0);

  const ownMetalConsumedCost = state.productions
    .filter(p => p.ownershipType === 'Own Material')
    .reduce((sum, p) => {
      const rm = state.rawMaterials.find(
        r => (p.rawMaterialId && r.id === p.rawMaterialId) || r.name === p.rawMaterialName
      );
      return sum + (Number(p.rawUsedKg) || 0) * (rm?.avgRate || 680);
    }, 0);

  const totalCOGS =
    ownMetalConsumedCost +
    productionConsumablesCost +
    wastageExpenseTotal +
    consumptionVarianceCost +
    directLaborTotal +
    factoryOverheadTotal;
  const grossProfit = totalRevenue - totalCOGS;
  const netProfit = grossProfit - sellingExpenseTotal - adminExpenseTotal;

  return {
    accountBalances,
    totalCashBank,
    customerBalances,
    totalReceivables,
    vendorBalances,
    totalPayables,
    jobWorkRevenue,
    ownMaterialRevenue,
    totalRevenue,
    ownPurchasesTotal,
    productionConsumablesCost,
    recordedConsumableExpenseTotal,
    wastageExpenseTotal,
    generalExpenseTotal,
    utilitiesExpenseTotal,
    consumableExpenseTotal: recordedConsumableExpenseTotal,
    totalRecordedExpenses,
    allocatedExpensesTotal,
    unallocatedExpensesTotal,
    consumptionVarianceCost,
    ownMetalConsumedCost,
    directLaborTotal,
    factoryOverheadTotal,
    sellingExpenseTotal,
    adminExpenseTotal,
    totalCOGS,
    grossProfit,
    netProfit
  };
}

function parseIsoDayUtc(dateStr: string): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return null;
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return Date.UTC(y, m - 1, d);
}

/**
 * Fraction of an expense falling inside [dateFrom, dateTo] (inclusive).
 * If the expense carries a periodFrom..periodTo range (like an electricity bill or annual wastage),
 * it prorates strictly by overlapping calendar days so no single month takes an unfair hit.
 */
export function computeExpenseOverlapFraction(
  ex: Pick<ExpenseRecord, 'date' | 'periodFrom' | 'periodTo'>,
  dateFrom?: string,
  dateTo?: string
): number {
  if (!dateFrom && !dateTo) return 1;
  const hasPeriod = Boolean(ex.periodFrom && ex.periodTo && ex.periodFrom <= ex.periodTo);
  const startMs = parseIsoDayUtc(hasPeriod ? ex.periodFrom! : ex.date);
  const endMs = parseIsoDayUtc(hasPeriod ? ex.periodTo! : ex.date);
  if (startMs === null || endMs === null) return 0;

  const filterStart = dateFrom ? parseIsoDayUtc(dateFrom) : null;
  const filterEnd = dateTo ? parseIsoDayUtc(dateTo) : null;
  const overlapStart = filterStart !== null ? Math.max(startMs, filterStart) : startMs;
  const overlapEnd = filterEnd !== null ? Math.min(endMs, filterEnd) : endMs;
  if (overlapEnd < overlapStart) return 0;

  const DAY_MS = 86400000;
  const totalDays = Math.floor((endMs - startMs) / DAY_MS) + 1;
  const overlapDays = Math.floor((overlapEnd - overlapStart) / DAY_MS) + 1;
  return totalDays > 0 ? overlapDays / totalDays : 0;
}

export interface PeriodProfitAndLoss {
  dateFrom: string;
  dateTo: string;
  useGrossUpWastage: boolean;
  jobWorkRevenue: number;
  ownMaterialRevenue: number;
  totalRevenue: number;
  ownMetalConsumedCost: number;
  productionConsumablesCost: number;
  recordedConsumableExpenseTotal: number;
  actualWastageExpense: number;
  estimatedWastageProvisionKg: number;
  estimatedWastageProvisionRs: number;
  budgetedWastageExpense: number;
  consumptionVarianceCost: number;
  directLaborTotal: number;
  factoryOverheadTotal: number;
  sellingExpenseTotal: number;
  adminExpenseTotal: number;
  generalExpenseTotal: number;
  utilitiesExpenseTotal: number;
  totalRecordedExpenses: number;
  allocatedExpensesTotal: number;
  unallocatedExpensesTotal: number;
  totalCOGS: number;
  budgetedTotalCOGS: number;
  grossProfit: number;
  budgetedGrossProfit: number;
  netProfit: number;
  budgetedNetProfit: number;
  wastageVarianceRs: number;
  netProfitVarianceRs: number;
  proratedVoucherCount: number;
}

export function computePeriodProfitAndLoss(
  state: ERPState,
  dateFrom = '',
  dateTo = '',
  opts?: { useGrossUpWastage?: boolean }
): PeriodProfitAndLoss {
  const useGrossUpWastage = Boolean(opts?.useGrossUpWastage);
  const inRange = (d?: string) => {
    if (!dateFrom && !dateTo) return true;
    if (!d) return false;
    const key = d.slice(0, 10);
    if (dateFrom && key < dateFrom) return false;
    if (dateTo && key > dateTo) return false;
    return true;
  };

  const jobWorkRevenue = (state.sales || [])
    .filter(s => s.saleMode === 'Job-Work Labor' && inRange(s.date))
    .reduce((sum, s) => sum + (s.entryType === 'Return' ? -1 : 1) * (Number(s.totalAmount) || 0), 0);
  const ownMaterialRevenue = (state.sales || [])
    .filter(s => s.saleMode === 'Own Material Sale' && inRange(s.date))
    .reduce((sum, s) => sum + (s.entryType === 'Return' ? -1 : 1) * (Number(s.totalAmount) || 0), 0);
  const totalRevenue = jobWorkRevenue + ownMaterialRevenue;

  const directLaborTotal = (state.payrolls || [])
    .filter(p => p.paymentStatus === 'Paid' && inRange(p.date))
    .reduce((sum, p) => sum + (Number(p.grossWages) || 0), 0);

  let generalExpenseTotal = 0;
  let utilitiesExpenseTotal = 0;
  let recordedConsumableExpenseTotal = 0;
  let actualWastageExpense = 0;
  let allocatedExpensesTotal = 0;
  let factoryOverheadTotal = 0;
  let sellingExpenseTotal = 0;
  let adminExpenseTotal = 0;
  let proratedVoucherCount = 0;

  (state.expenses || []).forEach(ex => {
    const frac = computeExpenseOverlapFraction(ex, dateFrom, dateTo);
    if (frac <= 0) return;
    if (frac < 0.9999 && ex.periodFrom && ex.periodTo) proratedVoucherCount += 1;
    const amt = (Number(ex.amount) || 0) * frac;
    const et = resolveExpenseType(ex);
    const isAlloc = isExpenseAllocatedToProduction(ex);
    if (isAlloc) allocatedExpensesTotal += amt;

    if (et === 'General') generalExpenseTotal += amt;
    else if (et === 'Utilities') utilitiesExpenseTotal += amt;
    else if (et === 'Consumable Consumption') recordedConsumableExpenseTotal += amt;
    else if (et === 'Wastage Expense') actualWastageExpense += amt;

    if (et !== 'Consumable Consumption' && et !== 'Wastage Expense') {
      if (isAlloc) factoryOverheadTotal += amt;
      else if (ex.allocationType === 'Direct Selling / Dispatch') sellingExpenseTotal += amt;
      else adminExpenseTotal += amt;
    }
  });

  const totalRecordedExpenses =
    generalExpenseTotal + utilitiesExpenseTotal + recordedConsumableExpenseTotal + actualWastageExpense;
  const unallocatedExpensesTotal = Math.max(0, totalRecordedExpenses - allocatedExpensesTotal);

  const getConsumableRate = (
    stdId: string | undefined,
    predicate: (r: RawMaterialPool) => boolean,
    fallback: number
  ) => {
    const matched =
      (stdId && state.rawMaterials.find(r => r.standardId === stdId && predicate(r))) ||
      state.rawMaterials.find(predicate);
    return matched ? Number(matched.avgRate) || fallback : fallback;
  };

  const rangeProductions = (state.productions || []).filter(p => inRange(p.date));
  const batchConsumablesCost = rangeProductions.reduce((sum, p) => {
    if (Array.isArray(p.linkedConsumablesUsed) && p.linkedConsumablesUsed.length > 0) {
      return (
        sum +
        p.linkedConsumablesUsed.reduce((sub, item) => {
          const matchedPool =
            (item.poolId && state.rawMaterials.find(r => r.id === item.poolId)) ||
            resolveConsumableInventoryPool(state, {
              consumableId: item.consumableId,
              consumableName: item.consumableName,
              standardId: p.standardId
            });
          const n = item.consumableName.toLowerCase();
          const fallbackRate = n.includes('furnace')
            ? 260
            : n.includes('lube') || n.includes('lubrication') || n.includes('drawing') || n.includes('coolant')
              ? 850
              : n.includes('crucible')
                ? 18500
                : 0;
          const rate = matchedPool ? Number(matchedPool.avgRate) || fallbackRate : fallbackRate;
          return sub + (Number(item.usedQty) || 0) * rate;
        }, 0)
      );
    }
    const fRate = getConsumableRate(p.standardId, r => r.name.toLowerCase().includes('furnace oil'), 260);
    const lRate = getConsumableRate(
      p.standardId,
      r => {
        const n = r.name.toLowerCase();
        return n.includes('lubrication oil') || n.includes('lube oil') || n.includes('drawing oil');
      },
      850
    );
    const cRate = getConsumableRate(p.standardId, r => r.name.toLowerCase().includes('crucible'), 18500);
    return (
      sum +
      (Number(p.furnaceOilUsed) || 0) * fRate +
      (Number(p.lubeOilUsed) || 0) * lRate +
      (Number(p.crucibleUsedPcs) || 0) * cRate
    );
  }, 0);

  const periodAllocatedConsumablesCost = (state.consumableAllocations || []).reduce((sum, a) => {
    const frac = computeExpenseOverlapFraction(
      { date: a.entryDate, periodFrom: a.periodFrom, periodTo: a.periodTo },
      dateFrom,
      dateTo
    );
    return sum + (Number(a.totalCost) || 0) * frac;
  }, 0);
  const productionConsumablesCost =
    batchConsumablesCost + periodAllocatedConsumablesCost + recordedConsumableExpenseTotal;

  const consumptionVarianceCost =
    (state.reconciliations || [])
      .filter(r => inRange(r.date))
      .reduce((sum, r) => sum + (-Number(r.varianceQty) || 0) * (Number(r.rate) || 0), 0) +
    (state.adjustments || [])
      .filter(adj => adj.entryKind === 'Raw Material Adjustment' && inRange(adj.date))
      .reduce((sum, adj) => sum + (-Number(adj.amountDelta) || 0), 0);

  const ownMetalConsumedCost = rangeProductions
    .filter(p => p.ownershipType === 'Own Material')
    .reduce((sum, p) => {
      const rm = state.rawMaterials.find(
        r => (p.rawMaterialId && r.id === p.rawMaterialId) || r.name === p.rawMaterialName
      );
      return sum + (Number(p.rawUsedKg) || 0) * (rm?.avgRate || 680);
    }, 0);

  // Budgeted / Estimated Wastage Provision:
  // If filtering to a specific date range, compute period-specific unreplenished party wastage + shortages
  // so every month shows realistic profitability even before replacement metal is issued.
  const zeroRows = computeZeroWastagePartyStock(state);
  const zeroByPool = new Map(zeroRows.map(r => [r.poolId, r]));
  const partyKgPools = (state.rawMaterials || []).filter(
    r =>
      r.ownershipType === 'Party Material' &&
      (r.unit || 'KG').toUpperCase() === 'KG' &&
      !isConsumablePool(state, r) &&
      !isWastageReplacementPool(r)
  );
  let estimatedWastageProvisionKg = 0;
  let estimatedWastageProvisionRs = 0;
  partyKgPools.forEach(pool => {
    const info = zeroByPool.get(pool.id);
    if (!info) return;
    if (!dateFrom && !dateTo) {
      const gapKg = useGrossUpWastage ? info.grossUpGapKg : info.unreplenishedGapKg;
      estimatedWastageProvisionKg += gapKg;
      estimatedWastageProvisionRs += gapKg * info.estReplacementRate;
      return;
    }
    const periodProdWasteKg = rangeProductions
      .filter(
        p =>
          p.ownershipType === 'Party Material' &&
          (p.rawMaterialId === pool.id ||
            (!p.rawMaterialId &&
              p.partyName === pool.partyName &&
              p.rawMaterialName.toLowerCase() === pool.name.toLowerCase()))
      )
      .reduce((s, p) => s + Math.max(0, Number(p.wastageKg) || 0), 0);
    const periodAdjShortageKg = (state.adjustments || [])
      .filter(
        adj =>
          adj.entryKind === 'Raw Material Adjustment' &&
          adj.targetRef === pool.id &&
          Number(adj.qtyDelta) < 0 &&
          inRange(adj.date)
      )
      .reduce((s, adj) => s + Math.abs(Number(adj.qtyDelta) || 0), 0);
    const periodReplKg = (state.expenses || [])
      .filter(ex => resolveExpenseType(ex) === 'Wastage Expense' && ex.targetPartyPoolId === pool.id)
      .reduce(
        (s, ex) =>
          s + Math.max(0, Number(ex.consumableQty) || 0) * computeExpenseOverlapFraction(ex, dateFrom, dateTo),
        0
      );
    const netGap = Math.max(0, periodProdWasteKg + periodAdjShortageKg - periodReplKg);
    const gapKg =
      useGrossUpWastage && netGap > 0 && info.stdWastagePct > 0 && info.stdWastagePct < 100
        ? netGap / (1 - info.stdWastagePct / 100)
        : netGap;
    estimatedWastageProvisionKg += gapKg;
    estimatedWastageProvisionRs += gapKg * info.estReplacementRate;
  });

  const budgetedWastageExpense = actualWastageExpense + estimatedWastageProvisionRs;

  const totalCOGS =
    ownMetalConsumedCost +
    productionConsumablesCost +
    actualWastageExpense +
    consumptionVarianceCost +
    directLaborTotal +
    factoryOverheadTotal;
  const budgetedTotalCOGS = totalCOGS + estimatedWastageProvisionRs;
  const grossProfit = totalRevenue - totalCOGS;
  const budgetedGrossProfit = totalRevenue - budgetedTotalCOGS;
  const netProfit = grossProfit - sellingExpenseTotal - adminExpenseTotal;
  const budgetedNetProfit = budgetedGrossProfit - sellingExpenseTotal - adminExpenseTotal;

  return {
    dateFrom,
    dateTo,
    useGrossUpWastage,
    jobWorkRevenue,
    ownMaterialRevenue,
    totalRevenue,
    ownMetalConsumedCost,
    productionConsumablesCost,
    recordedConsumableExpenseTotal,
    actualWastageExpense,
    estimatedWastageProvisionKg,
    estimatedWastageProvisionRs,
    budgetedWastageExpense,
    consumptionVarianceCost,
    directLaborTotal,
    factoryOverheadTotal,
    sellingExpenseTotal,
    adminExpenseTotal,
    generalExpenseTotal,
    utilitiesExpenseTotal,
    totalRecordedExpenses,
    allocatedExpensesTotal,
    unallocatedExpensesTotal,
    totalCOGS,
    budgetedTotalCOGS,
    grossProfit,
    budgetedGrossProfit,
    netProfit,
    budgetedNetProfit,
    wastageVarianceRs: actualWastageExpense - budgetedWastageExpense,
    netProfitVarianceRs: netProfit - budgetedNetProfit,
    proratedVoucherCount
  };
}

export function computeUnitCostBreakdown(c: Partial<UnitCostEntry>) {
  const unitWt = Number(c.unitWeightKg) || 0;
  const isOwn = c.mode === 'Own Material Sale';
  const rawMetalCost = isOwn ? unitWt * (Number(c.rawMetalRatePerKg) || 0) : 0;
  const wastageCost = isOwn ? rawMetalCost * ((Number(c.wastagePct) || 0) / 100) : 0;
  const totalCostPerPc =
    rawMetalCost +
    wastageCost +
    (Number(c.furnaceOilCostPerPc) || 0) +
    (Number(c.lubeOilCostPerPc) || 0) +
    (Number(c.crucibleCostPerPc) || 0) +
    (Number(c.directLaborPerPc) || 0) +
    (Number(c.factoryOverheadPerPc) || 0);
  const totalCostPerKg = unitWt > 0 ? totalCostPerPc / unitWt : 0;
  const sellingRate = Number(c.sellingRatePerPc) || 0;
  const grossProfitPerPc = sellingRate - totalCostPerPc;
  const grossMarginPct = sellingRate > 0 ? (grossProfitPerPc / sellingRate) * 100 : 0;
  return { rawMetalCost, wastageCost, totalCostPerPc, totalCostPerKg, grossProfitPerPc, grossMarginPct };
}

export interface BatchShare {
  batchId: string;
  batchDate: string;
  itemCode: string;
  itemName: string;
  qtyProduced: number;
  finishedWeightKg: number;
  sharePct: number;
  allocatedRs: number;
  ohPerPc: number;
  ohPerKg: number;
  rawWeightKg?: number;
  wastageKg?: number;
  machineHours?: number;
  allocatedQty?: number;
  qtyUnit?: string;
  qtyPerPc?: number;
  allocatedUtilityUnits?: number;
  utilityUnitLabel?: string;
}

export interface ExpenseAllocationInfo {
  expenseType: ExpenseNature;
  periodFrom: string;
  periodTo: string;
  basis: string;
  standardIdFilter: string;
  isAllocatable: boolean;
  batchCount: number;
  totalWeightKg: number;
  totalRawWeightKg: number;
  totalWastageWeightKg?: number;
  totalMachineHours: number;
  totalQtyPcs: number;
  allocatedTotal: number;
  unallocatedAmount: number;
  ratePerKg: number;
  ratePerPc: number;
  ratePerMachineHr: number;
  totalConsumableQty?: number;
  consumableUnit?: string;
  consumablePoolName?: string;
  qtyPerKg?: number;
  qtyPerPc?: number;
  totalUtilityUnits?: number;
  utilityUnitLabel?: string;
  utilityUnitsPerHr?: number;
  utilityRatePerUnit?: number;
  status: string;
  batchShares: BatchShare[];
}

export function getBatchMachineHours(
  state: Pick<ERPState, 'items'>,
  batch: { itemCode: string; qtyProduced: number }
): number {
  const item = (state.items || []).find(i => i.code === batch.itemCode);
  const stdOutput = Number(item?.stdOutputPerShift) || 0;
  if (stdOutput <= 0) return 0;
  return ((Number(batch.qtyProduced) || 0) / stdOutput) * 8;
}

export function computeExpenseAllocations(state: ERPState) {
  const byExpenseId: Record<string, ExpenseAllocationInfo> = {};
  const byBatchId: Record<
    string,
    {
      totalAllocatedRs: number;
      overheadAllocatedRs: number;
      generalAllocatedRs: number;
      utilitiesAllocatedRs: number;
      consumableAllocatedRs: number;
      wastageAllocatedRs: number;
      breakdown: Array<{
        expenseId: string;
        expenseType: ExpenseNature;
        category: string;
        description: string;
        periodFrom: string;
        periodTo: string;
        basis: string;
        sharePct: number;
        allocatedRs: number;
      }>;
    }
  > = {};

  (state.productions || []).forEach(p => {
    byBatchId[p.id] = {
      totalAllocatedRs: 0,
      overheadAllocatedRs: 0,
      generalAllocatedRs: 0,
      utilitiesAllocatedRs: 0,
      consumableAllocatedRs: 0,
      wastageAllocatedRs: 0,
      breakdown: []
    };
  });

  const defaultStdId = getDefaultStandard(state).id;

  (state.expenses || []).forEach(ex => {
    const expType = resolveExpenseType(ex);
    const periodFrom = ex.periodFrom || ex.date || '';
    const periodTo = ex.periodTo || ex.date || '';
    const basis = ex.allocationBasis || 'By Finished Weight (kg)';
    const stdFilter = ex.standardIdFilter || 'All';
    const isAllocatable = isExpenseAllocatedToProduction(ex);
    const amount = Number(ex.amount) || 0;
    const totalConsumableQty =
      (expType === 'Consumable Consumption' || expType === 'Wastage Expense') && Number(ex.consumableQty) > 0
        ? Number(ex.consumableQty)
        : 0;
    const consumableUnit =
      totalConsumableQty > 0
        ? ex.consumableUnit || (expType === 'Wastage Expense' ? 'KG' : 'Ltr')
        : undefined;
    const consumablePoolName =
      totalConsumableQty > 0 ? ex.consumablePoolName || ex.category : undefined;
    const totalUtilityUnits =
      expType === 'Utilities' && Number(ex.utilityUnits) > 0
        ? Number(ex.utilityUnits)
        : 0;
    const utilityUnitLabel =
      totalUtilityUnits > 0 ? ex.utilityUnitLabel || 'kWh' : undefined;

    if (!isAllocatable) {
      byExpenseId[ex.id] = {
        expenseType: expType,
        periodFrom,
        periodTo,
        basis,
        standardIdFilter: stdFilter,
        isAllocatable: false,
        batchCount: 0,
        totalWeightKg: 0,
        totalRawWeightKg: 0,
        totalMachineHours: 0,
        totalQtyPcs: 0,
        allocatedTotal: 0,
        unallocatedAmount: amount,
        ratePerKg: 0,
        ratePerPc: 0,
        ratePerMachineHr: 0,
        totalUtilityUnits: totalUtilityUnits > 0 ? totalUtilityUnits : undefined,
        utilityUnitLabel,
        utilityRatePerUnit: totalUtilityUnits > 0 ? amount / totalUtilityUnits : undefined,
        status: 'Unallocated (In Net Profit Only)',
        batchShares: []
      };
      return;
    }

    if (periodFrom && periodTo && periodFrom > periodTo) {
      byExpenseId[ex.id] = {
        expenseType: expType,
        periodFrom,
        periodTo,
        basis,
        standardIdFilter: stdFilter,
        isAllocatable: true,
        batchCount: 0,
        totalWeightKg: 0,
        totalRawWeightKg: 0,
        totalMachineHours: 0,
        totalQtyPcs: 0,
        allocatedTotal: 0,
        unallocatedAmount: amount,
        ratePerKg: 0,
        ratePerPc: 0,
        ratePerMachineHr: 0,
        status: 'Invalid Period Range',
        batchShares: []
      };
      return;
    }

    const matchedBatches = (state.productions || [])
      .filter(p => matchesDateRange(p.date, periodFrom, periodTo))
      .filter(p => {
        if (!stdFilter || stdFilter === 'All') return true;
        return p.itemCode === stdFilter || (p.standardId || defaultStdId) === stdFilter;
      });
    const totalWeightKg = matchedBatches.reduce((s, p) => s + (Number(p.finishedWeightKg) || 0), 0);
    const totalRawWeightKg = matchedBatches.reduce((s, p) => s + (Number(p.rawUsedKg) || 0), 0);
    const totalWastageWeightKg = matchedBatches.reduce((s, p) => s + Math.max(0, Number(p.wastageKg) || 0), 0);
    const totalMachineHours = matchedBatches.reduce((s, p) => s + getBatchMachineHours(state, p), 0);
    const totalQtyPcs = matchedBatches.reduce((s, p) => s + (Number(p.qtyProduced) || 0), 0);
    const batchCount = matchedBatches.length;

    const denominator =
      basis === 'By Wastage Weight (kg)'
        ? totalWastageWeightKg
        : basis === 'By Machine Hours (Shifts)'
          ? totalMachineHours
          : basis === 'By Piece Count (pcs)'
            ? totalQtyPcs
            : basis === 'Equal Per Batch'
              ? batchCount
              : basis === 'By Raw Melted Weight (kg)'
                ? totalRawWeightKg
                : totalWeightKg;

    if (batchCount === 0 || denominator <= 0) {
      byExpenseId[ex.id] = {
        expenseType: expType,
        periodFrom,
        periodTo,
        basis,
        standardIdFilter: stdFilter,
        isAllocatable: true,
        batchCount,
        totalWeightKg,
        totalRawWeightKg,
        totalMachineHours,
        totalQtyPcs,
        allocatedTotal: 0,
        unallocatedAmount: amount,
        ratePerKg: 0,
        ratePerPc: 0,
        ratePerMachineHr: 0,
        totalUtilityUnits: totalUtilityUnits > 0 ? totalUtilityUnits : undefined,
        utilityUnitLabel,
        utilityRatePerUnit: totalUtilityUnits > 0 ? amount / totalUtilityUnits : undefined,
        status:
          batchCount === 0
            ? 'Pending Production in Period'
            : basis === 'By Machine Hours (Shifts)'
              ? 'Set Shift Output on Item Master'
              : 'Zero Output Basis',
        batchShares: []
      };
      return;
    }

    const batchShares: BatchShare[] = matchedBatches.map(p => {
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
      const share = metric / denominator;
      const allocatedRs = amount * share;
      const qty = Number(p.qtyProduced) || 0;
      const wt = Number(p.finishedWeightKg) || 0;
      if (!byBatchId[p.id]) {
        byBatchId[p.id] = {
          totalAllocatedRs: 0,
          overheadAllocatedRs: 0,
          generalAllocatedRs: 0,
          utilitiesAllocatedRs: 0,
          consumableAllocatedRs: 0,
          wastageAllocatedRs: 0,
          breakdown: []
        };
      }
      byBatchId[p.id].totalAllocatedRs += allocatedRs;
      if (expType === 'Consumable Consumption') {
        byBatchId[p.id].consumableAllocatedRs += allocatedRs;
      } else if (expType === 'Wastage Expense') {
        byBatchId[p.id].wastageAllocatedRs += allocatedRs;
      } else {
        byBatchId[p.id].overheadAllocatedRs += allocatedRs;
        if (expType === 'Utilities') {
          byBatchId[p.id].utilitiesAllocatedRs += allocatedRs;
        } else {
          byBatchId[p.id].generalAllocatedRs += allocatedRs;
        }
      }
      byBatchId[p.id].breakdown.push({
        expenseId: ex.id,
        expenseType: expType,
        category: ex.category,
        description: ex.description,
        periodFrom,
        periodTo,
        basis,
        sharePct: share * 100,
        allocatedRs
      });
      const rawWt = Number(p.rawUsedKg) || 0;
      const wasteWt = Math.max(0, Number(p.wastageKg) || 0);
      const allocatedQty = totalConsumableQty > 0 ? totalConsumableQty * share : undefined;
      const allocatedUtilityUnits = totalUtilityUnits > 0 ? totalUtilityUnits * share : undefined;
      return {
        batchId: p.id,
        batchDate: p.date,
        itemCode: p.itemCode,
        itemName: p.itemName,
        qtyProduced: qty,
        finishedWeightKg: wt,
        rawWeightKg: rawWt,
        wastageKg: wasteWt,
        machineHours: mHrs > 0 ? mHrs : undefined,
        sharePct: share * 100,
        allocatedRs,
        allocatedQty,
        qtyUnit: consumableUnit,
        qtyPerPc: allocatedQty !== undefined && qty > 0 ? allocatedQty / qty : undefined,
        allocatedUtilityUnits,
        utilityUnitLabel,
        ohPerPc: qty > 0 ? allocatedRs / qty : 0,
        ohPerKg:
          basis === 'By Wastage Weight (kg)'
            ? wasteWt > 0
              ? allocatedRs / wasteWt
              : 0
            : basis === 'By Raw Melted Weight (kg)'
              ? rawWt > 0
                ? allocatedRs / rawWt
                : 0
              : wt > 0
                ? allocatedRs / wt
                : 0
      };
    });

    const basisKg =
      basis === 'By Wastage Weight (kg)'
        ? totalWastageWeightKg
        : basis === 'By Raw Melted Weight (kg)'
          ? totalRawWeightKg
          : totalWeightKg;

    byExpenseId[ex.id] = {
      expenseType: expType,
      periodFrom,
      periodTo,
      basis,
      standardIdFilter: stdFilter,
      isAllocatable: true,
      batchCount,
      totalWeightKg,
      totalRawWeightKg,
      totalWastageWeightKg,
      totalMachineHours,
      totalQtyPcs,
      allocatedTotal: amount,
      unallocatedAmount: 0,
      ratePerKg: basisKg > 0 ? amount / basisKg : 0,
      ratePerPc: totalQtyPcs > 0 ? amount / totalQtyPcs : 0,
      ratePerMachineHr: totalMachineHours > 0 ? amount / totalMachineHours : 0,
      totalConsumableQty: totalConsumableQty > 0 ? totalConsumableQty : undefined,
      consumableUnit,
      consumablePoolName,
      qtyPerKg: totalConsumableQty > 0 && basisKg > 0 ? totalConsumableQty / basisKg : undefined,
      qtyPerPc: totalConsumableQty > 0 && totalQtyPcs > 0 ? totalConsumableQty / totalQtyPcs : undefined,
      totalUtilityUnits: totalUtilityUnits > 0 ? totalUtilityUnits : undefined,
      utilityUnitLabel,
      utilityUnitsPerHr: totalUtilityUnits > 0 && totalMachineHours > 0 ? totalUtilityUnits / totalMachineHours : undefined,
      utilityRatePerUnit: totalUtilityUnits > 0 ? amount / totalUtilityUnits : undefined,
      status: 'Allocated',
      batchShares
    };
  });

  return { byExpenseId, byBatchId };
}

export function computePeriodOverheadSuggestion(
  state: ERPState,
  itemCode: string,
  dateFrom: string,
  dateTo: string,
  unitWeightKg: number
) {
  const alloc = computeExpenseAllocations(state);
  const batchesInWindow = (state.productions || []).filter(p => matchesDateRange(p.date, dateFrom, dateTo));
  if (batchesInWindow.length === 0) {
    return { ok: false as const, reason: 'No production batches found inside the selected billing period.' };
  }

  const itemBatches = batchesInWindow.filter(p => p.itemCode === itemCode);
  const itemQty = itemBatches.reduce((s, p) => s + (Number(p.qtyProduced) || 0), 0);
  const itemAllocRs = itemBatches.reduce((s, p) => s + (alloc.byBatchId[p.id]?.totalAllocatedRs || 0), 0);
  const itemOhRs = itemBatches.reduce((s, p) => s + (alloc.byBatchId[p.id]?.overheadAllocatedRs || 0), 0);
  const itemGeneralRs = itemBatches.reduce((s, p) => s + (alloc.byBatchId[p.id]?.generalAllocatedRs || 0), 0);
  const itemUtilitiesRs = itemBatches.reduce((s, p) => s + (alloc.byBatchId[p.id]?.utilitiesAllocatedRs || 0), 0);
  const itemConsumableRs = itemBatches.reduce((s, p) => s + (alloc.byBatchId[p.id]?.consumableAllocatedRs || 0), 0);

  const windowWtKg = batchesInWindow.reduce((s, p) => s + (Number(p.finishedWeightKg) || 0), 0);
  const windowQtyPcs = batchesInWindow.reduce((s, p) => s + (Number(p.qtyProduced) || 0), 0);
  const windowAllocRs = batchesInWindow.reduce((s, p) => s + (alloc.byBatchId[p.id]?.totalAllocatedRs || 0), 0);
  const windowOhRs = batchesInWindow.reduce((s, p) => s + (alloc.byBatchId[p.id]?.overheadAllocatedRs || 0), 0);
  const windowGeneralRs = batchesInWindow.reduce((s, p) => s + (alloc.byBatchId[p.id]?.generalAllocatedRs || 0), 0);
  const windowUtilitiesRs = batchesInWindow.reduce((s, p) => s + (alloc.byBatchId[p.id]?.utilitiesAllocatedRs || 0), 0);
  const windowConsumableRs = batchesInWindow.reduce((s, p) => s + (alloc.byBatchId[p.id]?.consumableAllocatedRs || 0), 0);

  if (windowAllocRs <= 0) {
    return { ok: false as const, reason: 'No expenses allocated to production cover the selected billing period.' };
  }

  if (itemQty > 0 && itemAllocRs > 0) {
    const ohPerPc = itemOhRs / itemQty;
    const generalPerPc = itemGeneralRs / itemQty;
    const utilitiesPerPc = itemUtilitiesRs / itemQty;
    const consumablePerPc = itemConsumableRs / itemQty;
    const totalAllPerPc = itemAllocRs / itemQty;
    const ohPerKg = windowWtKg > 0 ? windowOhRs / windowWtKg : 0;
    const totalPerKg = windowWtKg > 0 ? windowAllocRs / windowWtKg : 0;
    return {
      ok: true as const,
      method: 'Exact Item Batches',
      ohPerPc,
      generalPerPc,
      utilitiesPerPc,
      consumablePerPc,
      totalAllPerPc,
      ohPerKg,
      totalPerKg,
      batchCount: itemBatches.length,
      windowBatchCount: batchesInWindow.length,
      allocatedRs: itemAllocRs,
      overheadAllocatedRs: itemOhRs,
      consumableAllocatedRs: itemConsumableRs,
      windowAllocatedRs: windowAllocRs,
      windowOhRs,
      windowGeneralRs,
      windowUtilitiesRs,
      windowConsumableRs,
      windowWtKg,
      itemQty
    };
  }

  const wt = Number(unitWeightKg) || 0;
  const ohRatePerKg = windowWtKg > 0 ? windowOhRs / windowWtKg : 0;
  const totalRatePerKg = windowWtKg > 0 ? windowAllocRs / windowWtKg : 0;
  const generalRatePerKg = windowWtKg > 0 ? windowGeneralRs / windowWtKg : 0;
  const utilitiesRatePerKg = windowWtKg > 0 ? windowUtilitiesRs / windowWtKg : 0;
  const consumableRatePerKg = windowWtKg > 0 ? windowConsumableRs / windowWtKg : 0;

  const scaleToPc = (perKg: number, totalAmt: number) =>
    wt > 0 ? perKg * wt : windowQtyPcs > 0 ? totalAmt / windowQtyPcs : 0;

  return {
    ok: true as const,
    method: 'Period Rate/KG × Unit Wt',
    ohPerPc: scaleToPc(ohRatePerKg, windowOhRs),
    generalPerPc: scaleToPc(generalRatePerKg, windowGeneralRs),
    utilitiesPerPc: scaleToPc(utilitiesRatePerKg, windowUtilitiesRs),
    consumablePerPc: scaleToPc(consumableRatePerKg, windowConsumableRs),
    totalAllPerPc: scaleToPc(totalRatePerKg, windowAllocRs),
    ohPerKg: ohRatePerKg,
    totalPerKg: totalRatePerKg,
    batchCount: batchesInWindow.length,
    windowBatchCount: batchesInWindow.length,
    allocatedRs: windowAllocRs,
    overheadAllocatedRs: windowOhRs,
    consumableAllocatedRs: windowConsumableRs,
    windowAllocatedRs: windowAllocRs,
    windowOhRs,
    windowGeneralRs,
    windowUtilitiesRs,
    windowConsumableRs,
    windowWtKg,
    itemQty: 0
  };
}

export function getItemUsageSummary(state: ERPState, item: ItemMaster) {
  const code = item.code;
  const prodCount = state.productions.filter(p => p.itemCode === code).length;
  const fgRows = state.finishedGoods.filter(f => f.itemCode === code);
  const fgPcs = fgRows.reduce((s, f) => s + (Number(f.qty) || 0), 0);
  const saleMatchesItem = (s: ERPState['sales'][number]) =>
    s.itemCode === code ||
    (Boolean(s.isAssembly) && Array.isArray(s.assemblyComponents) && s.assemblyComponents.some(c => c.itemCode === code));
  const saleCount = state.sales.filter(saleMatchesItem).length;
  const costCount = state.unitCosts.filter(c => c.itemCode === code || c.itemCode === `${code}-OWN`).length;
  const saleIds = new Set(state.sales.filter(saleMatchesItem).map(s => s.id));
  const auditCount = state.audits.filter(a => saleIds.has(a.sourceRef)).length;
  const totalLinks = prodCount + fgPcs + saleCount + auditCount;
  return { prodCount, fgPools: fgRows.length, fgPcs, saleCount, costCount, auditCount, totalLinks };
}

export function getMaterialUsageSummary(state: ERPState, mat?: MaterialMaster | null) {
  if (!mat) {
    return {
      standardsCount: 0,
      rawMaterialCount: 0,
      itemsCount: 0,
      prodCount: 0,
      purchaseCount: 0,
      fgCount: 0,
      saleCount: 0,
      unitCostCount: 0,
      recCount: 0,
      postedEntriesCount: 0,
      totalEntries: 0,
      breakdown: [] as string[]
    };
  }
  const matNameLower = String(mat.name || '').trim().toLowerCase();
  const linkedStandards =
    mat.kind === 'Consumable'
      ? []
      : (state.standards || []).filter(
          s => s.materialId === mat.id || String(s.material || '').trim().toLowerCase() === matNameLower
        );
  const linkedStdIds = new Set(linkedStandards.map(s => s.id));
  const linkedRawMaterials = (state.rawMaterials || []).filter(
    r =>
      r.materialId === mat.id ||
      (mat.kind !== 'Consumable' && r.standardId && linkedStdIds.has(r.standardId)) ||
      String(r.name || '').trim().toLowerCase() === matNameLower
  );
  const linkedRmIds = new Set(linkedRawMaterials.map(r => r.id));
  const linkedRmNames = new Set(linkedRawMaterials.map(r => String(r.name || '').trim().toLowerCase()));
  const linkedItems =
    mat.kind === 'Consumable'
      ? []
      : (state.items || []).filter(
          it =>
            (it.standardId && linkedStdIds.has(it.standardId)) ||
            (it.linkedRawMaterialId && linkedRmIds.has(it.linkedRawMaterialId))
        );
  const linkedItemCodes = new Set(linkedItems.map(it => it.code));

  const prodCount = (state.productions || []).filter(
    p =>
      (p.materialId && p.materialId === mat.id) ||
      (mat.kind !== 'Consumable' && p.standardId && linkedStdIds.has(p.standardId)) ||
      (mat.kind !== 'Consumable' && String(p.standardMaterial || '').trim().toLowerCase() === matNameLower) ||
      (p.rawMaterialId && linkedRmIds.has(p.rawMaterialId)) ||
      (p.itemCode && linkedItemCodes.has(p.itemCode)) ||
      linkedRmNames.has(String(p.rawMaterialName || '').trim().toLowerCase()) ||
      (Array.isArray(p.linkedConsumablesUsed) &&
        p.linkedConsumablesUsed.some(
          c =>
            c.consumableId === mat.id ||
            (c.poolId && linkedRmIds.has(c.poolId)) ||
            String(c.consumableName || '').trim().toLowerCase() === matNameLower
        ))
  ).length;
  const purchaseCount = (state.purchases || []).filter(
    pur =>
      (pur.materialId && pur.materialId === mat.id) ||
      (pur.standardId && linkedStdIds.has(pur.standardId)) ||
      (pur.rawMaterialId && linkedRmIds.has(pur.rawMaterialId)) ||
      linkedRmNames.has(String(pur.materialName || '').trim().toLowerCase()) ||
      String(pur.materialName || '').trim().toLowerCase() === matNameLower
  ).length;
  const fgCount = (state.finishedGoods || []).filter(fg => linkedItemCodes.has(fg.itemCode)).length;
  const saleCount = (state.sales || []).filter(
    s =>
      linkedItemCodes.has(s.itemCode) ||
      (Boolean(s.isAssembly) &&
        Array.isArray(s.assemblyComponents) &&
        s.assemblyComponents.some(c => linkedItemCodes.has(c.itemCode)))
  ).length;
  const unitCostCount = (state.unitCosts || []).filter(
    c =>
      (c.standardId && linkedStdIds.has(c.standardId)) ||
      linkedItemCodes.has(String(c.itemCode || '').replace(/-OWN$/, ''))
  ).length;
  const recCount = (state.reconciliations || []).filter(
    r =>
      (r.standardId && linkedStdIds.has(r.standardId)) ||
      (r.materialId && linkedRmIds.has(r.materialId)) ||
      String(r.standardMaterial || '').trim().toLowerCase() === matNameLower
  ).length;
  const allocCount = (state.consumableAllocations || []).filter(
    a =>
      (a.materialId && a.materialId === mat.id) ||
      (a.poolId && linkedRmIds.has(a.poolId)) ||
      linkedRmNames.has(String(a.poolName || '').trim().toLowerCase()) ||
      String(a.poolName || '').trim().toLowerCase() === matNameLower
  ).length;

  const breakdown: string[] = [];
  if (prodCount > 0) breakdown.push(`${prodCount} production batch(es)`);
  if (allocCount > 0) breakdown.push(`${allocCount} consumable allocation(s)`);
  if (purchaseCount > 0) breakdown.push(`${purchaseCount} purchase(s)`);
  if (linkedRawMaterials.length > 0) breakdown.push(`${linkedRawMaterials.length} stock pool(s)`);
  if (linkedItems.length > 0) breakdown.push(`${linkedItems.length} item(s)`);
  if (fgCount > 0) breakdown.push(`${fgCount} finished goods pool(s)`);
  if (saleCount > 0) breakdown.push(`${saleCount} sale(s)`);
  if (unitCostCount > 0) breakdown.push(`${unitCostCount} cost sheet(s)`);
  if (recCount > 0) breakdown.push(`${recCount} reconciliation(s)`);
  if (linkedStandards.length > 0) breakdown.push(`${linkedStandards.length} standard(s)`);

  const postedEntriesCount =
    prodCount +
    allocCount +
    purchaseCount +
    linkedRawMaterials.length +
    linkedItems.length +
    fgCount +
    saleCount +
    unitCostCount +
    recCount;
  const totalEntries = postedEntriesCount + linkedStandards.length;
  return {
    standardsCount: linkedStandards.length,
    rawMaterialCount: linkedRawMaterials.length,
    itemsCount: linkedItems.length,
    prodCount,
    allocCount,
    purchaseCount,
    fgCount,
    saleCount,
    unitCostCount,
    recCount,
    postedEntriesCount,
    totalEntries,
    breakdown
  };
}

export function getStandardUsageSummary(state: ERPState, std?: MaterialStandard | null) {
  if (!std) {
    return {
      rawMaterialCount: 0,
      itemsCount: 0,
      prodCount: 0,
      purchaseCount: 0,
      unitCostCount: 0,
      recCount: 0,
      totalEntries: 0,
      breakdown: [] as string[]
    };
  }
  const rawMaterialCount = (state.rawMaterials || []).filter(r => r.standardId === std.id).length;
  const itemsCount = (state.items || []).filter(it => it.standardId === std.id).length;
  const prodCount = (state.productions || []).filter(p => p.standardId === std.id).length;
  const purchaseCount = (state.purchases || []).filter(pur => pur.standardId === std.id).length;
  const unitCostCount = (state.unitCosts || []).filter(c => c.standardId === std.id).length;
  const recCount = (state.reconciliations || []).filter(r => r.standardId === std.id).length;

  const breakdown: string[] = [];
  if (prodCount > 0) breakdown.push(`${prodCount} production batch(es)`);
  if (purchaseCount > 0) breakdown.push(`${purchaseCount} purchase(s)`);
  if (rawMaterialCount > 0) breakdown.push(`${rawMaterialCount} raw material pool(s)`);
  if (itemsCount > 0) breakdown.push(`${itemsCount} item(s)`);
  if (unitCostCount > 0) breakdown.push(`${unitCostCount} cost sheet(s)`);
  if (recCount > 0) breakdown.push(`${recCount} reconciliation(s)`);

  const totalEntries =
    rawMaterialCount + itemsCount + prodCount + purchaseCount + unitCostCount + recCount;

  return {
    rawMaterialCount,
    itemsCount,
    prodCount,
    purchaseCount,
    unitCostCount,
    recCount,
    totalEntries,
    breakdown
  };
}

export function getCustomerUsageSummary(state: ERPState, cust?: CustomerMaster | null) {
  if (!cust) return { totalEntries: 0, breakdown: [] as string[] };
  const nameLower = String(cust.name || '').trim().toLowerCase();
  const itemCount = (state.items || []).filter(
    it => it.ownershipType === 'Party Material' && String(it.partyName || '').trim().toLowerCase() === nameLower
  ).length;
  const rawCount = (state.rawMaterials || []).filter(
    r => r.ownershipType === 'Party Material' && String(r.partyName || '').trim().toLowerCase() === nameLower
  ).length;
  const fgCount = (state.finishedGoods || []).filter(
    f => f.ownershipType === 'Party Material' && String(f.partyName || '').trim().toLowerCase() === nameLower
  ).length;
  const prodCount = (state.productions || []).filter(
    p => String(p.partyName || '').trim().toLowerCase() === nameLower
  ).length;
  const purchaseCount = (state.purchases || []).filter(
    p => p.ownershipType === 'Party Material' && String(p.vendorOrParty || '').trim().toLowerCase() === nameLower
  ).length;
  const saleCount = (state.sales || []).filter(
    s => String(s.customerName || '').trim().toLowerCase() === nameLower
  ).length;
  const receiptCount = (state.receipts || []).filter(
    r => String(r.customerName || '').trim().toLowerCase() === nameLower
  ).length;

  const breakdown: string[] = [];
  if (itemCount > 0) breakdown.push(`${itemCount} item(s)`);
  if (rawCount > 0) breakdown.push(`${rawCount} stock pool(s)`);
  if (fgCount > 0) breakdown.push(`${fgCount} finished pool(s)`);
  if (prodCount > 0) breakdown.push(`${prodCount} production batch(es)`);
  if (purchaseCount > 0) breakdown.push(`${purchaseCount} inward/purchase(s)`);
  if (saleCount > 0) breakdown.push(`${saleCount} sale(s)`);
  if (receiptCount > 0) breakdown.push(`${receiptCount} receipt(s)`);

  return {
    totalEntries: itemCount + rawCount + fgCount + prodCount + purchaseCount + saleCount + receiptCount,
    breakdown
  };
}

export function getVendorUsageSummary(state: ERPState, vendor?: VendorMaster | null) {
  if (!vendor) return { totalEntries: 0, breakdown: [] as string[] };
  const nameLower = String(vendor.name || '').trim().toLowerCase();
  const purchaseCount = (state.purchases || []).filter(
    p => p.ownershipType === 'Own Material' && String(p.vendorOrParty || '').trim().toLowerCase() === nameLower
  ).length;
  const paymentCount = (state.payments || []).filter(
    p => String(p.vendorName || '').trim().toLowerCase() === nameLower
  ).length;

  const breakdown: string[] = [];
  if (purchaseCount > 0) breakdown.push(`${purchaseCount} purchase(s)`);
  if (paymentCount > 0) breakdown.push(`${paymentCount} payment(s)`);

  return { totalEntries: purchaseCount + paymentCount, breakdown };
}

export function getAccountUsageSummary(state: ERPState, account?: AccountMaster | null) {
  if (!account) return { totalEntries: 0, breakdown: [] as string[] };
  const id = account.id;
  const purchaseCount = (state.purchases || []).filter(p => p.accountId === id).length;
  const expenseCount = (state.expenses || []).filter(e => e.accountId === id).length;
  const payrollCount = (state.payrolls || []).filter(p => p.accountId === id).length;
  const receiptCount = (state.receipts || []).filter(r => r.accountId === id).length;
  const paymentCount = (state.payments || []).filter(p => p.accountId === id).length;
  const saleCount = (state.sales || []).filter(s => s.accountId === id).length;

  const breakdown: string[] = [];
  if (purchaseCount > 0) breakdown.push(`${purchaseCount} purchase(s)`);
  if (saleCount > 0) breakdown.push(`${saleCount} cash sale(s)`);
  if (expenseCount > 0) breakdown.push(`${expenseCount} expense(s)`);
  if (payrollCount > 0) breakdown.push(`${payrollCount} payroll entry(ies)`);
  if (receiptCount > 0) breakdown.push(`${receiptCount} receipt(s)`);
  if (paymentCount > 0) breakdown.push(`${paymentCount} payment(s)`);

  return {
    totalEntries: purchaseCount + saleCount + expenseCount + payrollCount + receiptCount + paymentCount,
    breakdown
  };
}

export function getEmployeeUsageSummary(state: ERPState, employee?: EmployeeMaster | null) {
  if (!employee) return { totalEntries: 0, breakdown: [] as string[] };
  const id = employee.id;
  const nameLower = String(employee.name || '').trim().toLowerCase();
  const itemCount = (state.items || []).filter(it => it.assignedEmployeeId === id).length;
  const prodCount = (state.productions || []).filter(
    p => String(p.operatorName || '').trim().toLowerCase() === nameLower
  ).length;
  const payrollCount = (state.payrolls || []).filter(p => p.employeeId === id).length;

  const breakdown: string[] = [];
  if (itemCount > 0) breakdown.push(`${itemCount} item(s)`);
  if (prodCount > 0) breakdown.push(`${prodCount} production batch(es)`);
  if (payrollCount > 0) breakdown.push(`${payrollCount} payroll entry(ies)`);

  return { totalEntries: itemCount + prodCount + payrollCount, breakdown };
}

export function getRawMaterialUsageSummary(state: ERPState, rm?: RawMaterialPool | null) {
  if (!rm) return { totalEntries: 0, breakdown: [] as string[] };
  const id = rm.id;
  const itemCount = (state.items || []).filter(it => it.linkedRawMaterialId === id).length;
  const prodCount = (state.productions || []).filter(p => p.rawMaterialId === id).length;
  const allocCount = (state.consumableAllocations || []).filter(a => a.poolId === id).length;
  const purchaseCount = (state.purchases || []).filter(p => p.rawMaterialId === id).length;
  const recCount = (state.reconciliations || []).filter(r => r.materialId === id).length;

  const breakdown: string[] = [];
  if (itemCount > 0) breakdown.push(`${itemCount} item(s)`);
  if (prodCount > 0) breakdown.push(`${prodCount} production batch(es)`);
  if (allocCount > 0) breakdown.push(`${allocCount} consumable allocation(s)`);
  if (purchaseCount > 0) breakdown.push(`${purchaseCount} purchase(s)`);
  if (recCount > 0) breakdown.push(`${recCount} reconciliation(s)`);

  return { totalEntries: itemCount + prodCount + allocCount + purchaseCount + recCount, breakdown };
}

export function getRawMaterialMasters(state: ERPState): MaterialMaster[] {
  return (state.materials || []).filter(m => (m.kind || 'Raw Material') === 'Raw Material');
}

export function getConsumableMasters(state: ERPState): MaterialMaster[] {
  return (state.materials || []).filter(m => m.kind === 'Consumable');
}

export function resolveConsumableInventoryPool(
  state: ERPState,
  norm: { consumableId?: string; consumableName: string; poolId?: string; standardId?: string }
): RawMaterialPool | null {
  const list = state.rawMaterials || [];
  if (norm.poolId) {
    const byPoolId = list.find(r => r.id === norm.poolId);
    if (byPoolId) return byPoolId;
  }
  if (norm.consumableId) {
    const byMatWithStd = norm.standardId
      ? list.find(r => r.materialId === norm.consumableId && r.standardId === norm.standardId)
      : undefined;
    if (byMatWithStd) return byMatWithStd;
    const byMat = list.find(r => r.materialId === norm.consumableId);
    if (byMat) return byMat;
  }
  const cleanLower = String(norm.consumableName || '').trim().toLowerCase();
  if (!cleanLower) return null;

  const exactPool =
    (norm.standardId &&
      list.find(r => r.standardId === norm.standardId && r.name.trim().toLowerCase() === cleanLower)) ||
    list.find(r => r.category === 'Consumables' && r.name.trim().toLowerCase() === cleanLower) ||
    list.find(r => r.name.trim().toLowerCase() === cleanLower);
  if (exactPool) return exactPool;

  const subPool =
    (norm.standardId &&
      list.find(
        r =>
          r.standardId === norm.standardId &&
          (r.name.toLowerCase().includes(cleanLower) || cleanLower.includes(r.name.toLowerCase()))
      )) ||
    list.find(
      r =>
        r.category === 'Consumables' &&
        (r.name.toLowerCase().includes(cleanLower) || cleanLower.includes(r.name.toLowerCase()))
    ) ||
    list.find(r => r.name.toLowerCase().includes(cleanLower) || cleanLower.includes(r.name.toLowerCase()));
  if (subPool) return subPool;

  // Legacy keyword fallbacks
  if (cleanLower.includes('furnace') || cleanLower.includes('heat') || cleanLower.includes('fuel oil')) {
    return list.find(r => r.name.toLowerCase().includes('furnace oil')) || null;
  }
  if (
    cleanLower.includes('lube') ||
    cleanLower.includes('lubrication') ||
    cleanLower.includes('drawing') ||
    cleanLower.includes('coolant')
  ) {
    return (
      list.find(r => {
        const n = r.name.toLowerCase();
        return n.includes('lubrication oil') || n.includes('lube oil') || n.includes('drawing oil') || n.includes('coolant');
      }) || null
    );
  }
  if (cleanLower.includes('crucible') || cleanLower.includes('pot')) {
    return list.find(r => r.name.toLowerCase().includes('crucible')) || null;
  }
  return null;
}

export interface ComputedStandardConsumable {
  norm: StandardConsumableNorm;
  stdQty: number;
  pool: RawMaterialPool | null;
}

export function computeStandardLinkedConsumables(
  state: ERPState,
  std: MaterialStandard,
  rawUsedKg: number
): ComputedStandardConsumable[] {
  const basisKg = Number(std.batchBasisKg) || 1000;
  const rawKg = Math.max(0, Number(rawUsedKg) || 0);
  const norms: StandardConsumableNorm[] =
    Array.isArray(std.linkedConsumables) && std.linkedConsumables.length > 0
      ? std.linkedConsumables
      : (() => {
          const labels = getStandardProcessLabels(std);
          const fallback: StandardConsumableNorm[] = [];
          if (Number(std.furnaceOilLtr) > 0) {
            fallback.push({
              id: 'SCN-LEGACY-1',
              consumableId: '',
              consumableName: labels.primaryOilLabel,
              unit: 'Ltr',
              rateType: 'per_basis',
              rateValue: Number(std.furnaceOilLtr)
            });
          }
          if (Number(std.lubeOilLtr) > 0) {
            fallback.push({
              id: 'SCN-LEGACY-2',
              consumableId: '',
              consumableName: labels.secondaryOilLabel,
              unit: 'Ltr',
              rateType: 'per_basis',
              rateValue: Number(std.lubeOilLtr)
            });
          }
          if (Number(std.crucibleLifeKg) > 0) {
            fallback.push({
              id: 'SCN-LEGACY-3',
              consumableId: '',
              consumableName: labels.toolingLabel,
              unit: labels.toolingShortUnit,
              rateType: 'life_kg',
              rateValue: Number(std.crucibleLifeKg)
            });
          }
          return fallback;
        })();

  return norms.map(norm => {
    const rawCalc =
      norm.rateType === 'life_kg'
        ? norm.rateValue > 0
          ? rawKg / norm.rateValue
          : 0
        : basisKg > 0
          ? (rawKg / basisKg) * norm.rateValue
          : 0;
    const decimals = norm.rateType === 'life_kg' || norm.unit === 'Pcs' ? 3 : 2;
    const stdQty = Number(rawCalc.toFixed(decimals));
    const pool = resolveConsumableInventoryPool(state, {
      consumableId: norm.consumableId,
      consumableName: norm.consumableName,
      poolId: norm.poolId,
      standardId: std.id
    });
    return { norm, stdQty, pool };
  });
}

export function deriveLegacyMetricsFromConsumableUsage(usages: ProductionConsumableUsage[]) {
  let furnaceOilUsed = 0;
  let stdFurnaceOil = 0;
  let lubeOilUsed = 0;
  let stdLubeOil = 0;
  let crucibleUsedPcs = 0;
  let stdCruciblePcs = 0;

  for (const u of usages) {
    const n = String(u.consumableName || '').toLowerCase();
    const used = Number(u.usedQty) || 0;
    const std = Number(u.stdQty) || 0;
    if (n.includes('furnace') || n.includes('heat') || n.includes('fuel oil')) {
      furnaceOilUsed += used;
      stdFurnaceOil += std;
    } else if (n.includes('lube') || n.includes('lubrication') || n.includes('drawing') || n.includes('coolant')) {
      lubeOilUsed += used;
      stdLubeOil += std;
    } else if (n.includes('crucible') || n.includes('die') || n.includes('tool') || u.unit === 'Pcs') {
      crucibleUsedPcs += used;
      stdCruciblePcs += std;
    }
  }

  return {
    furnaceOilUsed: Number(furnaceOilUsed.toFixed(3)),
    stdFurnaceOil: Number(stdFurnaceOil.toFixed(2)),
    lubeOilUsed: Number(lubeOilUsed.toFixed(3)),
    stdLubeOil: Number(stdLubeOil.toFixed(2)),
    crucibleUsedPcs: Number(crucibleUsedPcs.toFixed(3)),
    stdCruciblePcs: Number(stdCruciblePcs.toFixed(3))
  };
}

export interface StockPoolCatalogOption {
  key: string;
  group: 'Base Materials' | 'Consumables & Supplies' | 'Existing Pools';
  label: string;
  defaultName: string;
  category: 'Raw Material' | 'Consumables';
  unit: 'KG' | 'Ltr' | 'Pcs';
  materialId?: string;
  standardId?: string;
  forceOwn?: boolean;
}

const STANDARD_CONSUMABLE_CATALOG: Omit<StockPoolCatalogOption, 'standardId'>[] = [
  {
    key: 'cons:furnace-oil',
    group: 'Consumables & Supplies',
    label: 'Furnace Oil (Ltr)',
    defaultName: 'Furnace Oil',
    category: 'Consumables',
    unit: 'Ltr',
    forceOwn: true
  },
  {
    key: 'cons:lubrication-oil',
    group: 'Consumables & Supplies',
    label: 'Lubrication Oil (Ltr)',
    defaultName: 'Lubrication Oil',
    category: 'Consumables',
    unit: 'Ltr',
    forceOwn: true
  },
  {
    key: 'cons:drawing-oil',
    group: 'Consumables & Supplies',
    label: 'Drawing Oil (Ltr)',
    defaultName: 'Drawing Oil',
    category: 'Consumables',
    unit: 'Ltr',
    forceOwn: true
  },
  {
    key: 'cons:crucible',
    group: 'Consumables & Supplies',
    label: 'Graphite Crucible Pot (Pcs)',
    defaultName: 'Graphite Crucible Pot (#300)',
    category: 'Consumables',
    unit: 'Pcs',
    forceOwn: true
  },
  {
    key: 'cons:ms-pipe-insert',
    group: 'Consumables & Supplies',
    label: 'MS Pipe / Steel Insert (Pcs)',
    defaultName: 'MS Pipe / Steel Insert',
    category: 'Raw Material',
    unit: 'Pcs',
    forceOwn: false
  },
  {
    key: 'cons:flux-powder',
    group: 'Consumables & Supplies',
    label: 'Flux / Degassing Powder (KG)',
    defaultName: 'Flux / Degassing Powder',
    category: 'Consumables',
    unit: 'KG',
    forceOwn: true
  },
  {
    key: 'cons:die-release-spray',
    group: 'Consumables & Supplies',
    label: 'Die Release / Mould Spray (Ltr)',
    defaultName: 'Die Release Spray',
    category: 'Consumables',
    unit: 'Ltr',
    forceOwn: true
  }
];

export function getStockPoolCatalogOptions(state: ERPState): StockPoolCatalogOption[] {
  const options: StockPoolCatalogOption[] = [];
  const seenNames = new Set<string>();

  for (const mat of getRawMaterialMasters(state)) {
    const cleanName = String(mat.name || '').trim();
    if (!cleanName) continue;
    const matLower = cleanName.toLowerCase();
    const matchedStd =
      (state.standards || []).find(
        s => s.isDefault && (s.materialId === mat.id || String(s.material || '').trim().toLowerCase() === matLower)
      ) ||
      (state.standards || []).find(
        s => s.materialId === mat.id || String(s.material || '').trim().toLowerCase() === matLower
      );

    seenNames.add(matLower);
    const unit: 'KG' | 'Ltr' | 'Pcs' = mat.unit === 'Ltr' ? 'Ltr' : mat.unit === 'Pcs' ? 'Pcs' : 'KG';
    options.push({
      key: `mat:${mat.id}`,
      group: 'Base Materials',
      label: `${cleanName} (${mat.id})`,
      defaultName: cleanName,
      category: 'Raw Material',
      unit,
      materialId: mat.id,
      standardId: matchedStd?.id || '',
      forceOwn: false
    });
  }

  for (const cons of getConsumableMasters(state)) {
    const cleanName = String(cons.name || '').trim();
    if (!cleanName) continue;
    const consLower = cleanName.toLowerCase();
    const matchedStd = (state.standards || []).find(
      s =>
        Array.isArray(s.linkedConsumables) &&
        s.linkedConsumables.some(
          lc => lc.consumableId === cons.id || lc.consumableName.trim().toLowerCase() === consLower
        )
    );
    seenNames.add(consLower);
    const unit: 'KG' | 'Ltr' | 'Pcs' = cons.unit === 'KG' ? 'KG' : cons.unit === 'Pcs' ? 'Pcs' : 'Ltr';
    options.push({
      key: `mat:${cons.id}`,
      group: 'Consumables & Supplies',
      label: `${cleanName} (${cons.id} · ${unit})`,
      defaultName: cleanName,
      category: 'Consumables',
      unit,
      materialId: cons.id,
      standardId: matchedStd?.id || '',
      forceOwn: true
    });
  }

  for (const c of STANDARD_CONSUMABLE_CATALOG) {
    if (seenNames.has(c.defaultName.toLowerCase())) continue;
    seenNames.add(c.defaultName.toLowerCase());
    options.push({ ...c, standardId: '' });
  }

  for (const rm of state.rawMaterials || []) {
    const clean = String(rm.name || '').trim();
    const lower = clean.toLowerCase();
    if (!clean || seenNames.has(lower)) continue;
    seenNames.add(lower);
    const isCons = isConsumablePool(state, rm);
    const unit: 'KG' | 'Ltr' | 'Pcs' = rm.unit === 'Ltr' ? 'Ltr' : rm.unit === 'Pcs' ? 'Pcs' : 'KG';
    options.push({
      key: `pool:${rm.id}`,
      group: 'Existing Pools',
      label: `${clean} (${unit})`,
      defaultName: clean,
      category: isCons ? 'Consumables' : 'Raw Material',
      unit,
      materialId: rm.materialId || '',
      standardId: rm.standardId || '',
      forceOwn: isCons
    });
  }

  return options;
}

export function getPoolSuggestedPeriodStart(state: ERPState, poolId: string): string {
  const pool = (state.rawMaterials || []).find(r => r.id === poolId);
  if (!pool) return '';

  const poolLower = (pool.name || '').trim().toLowerCase();
  const priorAllocs = (state.consumableAllocations || [])
    .filter(a => a.poolId === poolId && a.periodTo)
    .sort((a, b) => b.periodTo.localeCompare(a.periodTo));

  const purchases = (state.purchases || [])
    .filter(
      p =>
        p.category !== 'Trading Item' &&
        Boolean(p.date) &&
        (p.rawMaterialId === poolId ||
          ((p.materialName || '').trim().toLowerCase() === poolLower && p.ownershipType === pool.ownershipType))
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  if (priorAllocs.length > 0) {
    const lastPeriodTo = priorAllocs[0].periodTo;
    const nextPurchase = purchases.find(p => p.date >= lastPeriodTo);
    return nextPurchase ? nextPurchase.date : lastPeriodTo;
  }

  if (purchases.length > 0) {
    return purchases[0].date;
  }

  return pool.openingDate || '';
}

function findConsumableStdTargetPerKg(
  state: ERPState,
  pool: RawMaterialPool,
  standardIdFilter: string,
  allocationBasis: ConsumableAllocationBasis
): number {
  const std =
    standardIdFilter && standardIdFilter !== 'All'
      ? getStandardById(state, standardIdFilter)
      : pool.standardId
        ? getStandardById(state, pool.standardId)
        : getDefaultStandard(state);

  const basisKg = Number(std.batchBasisKg) || 1000;
  const wastagePct = Number(std.wastagePct) || 0;
  const poolNameLower = (pool.name || '').trim().toLowerCase();

  let perRawKg = 0;
  if (Array.isArray(std.linkedConsumables) && std.linkedConsumables.length > 0) {
    const matchedNorm = std.linkedConsumables.find(
      c =>
        (c.poolId && c.poolId === pool.id) ||
        (c.consumableId && pool.materialId && c.consumableId === pool.materialId) ||
        String(c.consumableName || '').trim().toLowerCase() === poolNameLower
    );
    if (matchedNorm) {
      perRawKg =
        matchedNorm.rateType === 'life_kg'
          ? matchedNorm.rateValue > 0
            ? 1 / matchedNorm.rateValue
            : 0
          : basisKg > 0
            ? Number(matchedNorm.rateValue) / basisKg
            : 0;
    }
  }

  if (perRawKg <= 0) {
    if (pool.id === 'RM-006' || poolNameLower.includes('furnace oil') || poolNameLower.includes('fuel oil')) {
      perRawKg = basisKg > 0 ? (Number(std.furnaceOilLtr) || 0) / basisKg : 0;
    } else if (
      pool.id === 'RM-007' ||
      poolNameLower.includes('lubrication oil') ||
      poolNameLower.includes('lube oil') ||
      poolNameLower.includes('drawing oil') ||
      poolNameLower.includes('coolant')
    ) {
      perRawKg = basisKg > 0 ? (Number(std.lubeOilLtr) || 0) / basisKg : 0;
    } else if (pool.id === 'RM-008' || poolNameLower.includes('crucible')) {
      perRawKg = Number(std.crucibleLifeKg) > 0 ? 1 / Number(std.crucibleLifeKg) : 0;
    }
  }

  if (perRawKg <= 0) return 0;
  if (allocationBasis === 'Finished Weight (kg)' && wastagePct > 0 && wastagePct < 99) {
    return Number((perRawKg / (1 - wastagePct / 100)).toFixed(5));
  }
  return Number(perRawKg.toFixed(5));
}

export interface PreviewConsumableAllocationInput {
  poolId: string;
  qtyConsumed: number;
  periodFrom: string;
  periodTo: string;
  standardIdFilter?: string;
  allocationBasis?: ConsumableAllocationBasis;
  ignorePoolStockCheck?: boolean;
  stockBonusQty?: number;
}

export interface PreviewConsumableAllocationResult {
  ok: boolean;
  error?: string;
  pool: RawMaterialPool | null;
  matchingBatches: ProductionBatch[];
  totalBasisWeightKg: number;
  unitRate: number;
  totalCost: number;
  actualRatePerKg: number;
  stdTargetPerKg: number;
  efficiencyVariancePct: number;
  batchAllocations: ConsumableBatchAllocationShare[];
}

export function previewConsumableAllocation(
  state: ERPState,
  input: PreviewConsumableAllocationInput
): PreviewConsumableAllocationResult {
  const pool = (state.rawMaterials || []).find(r => r.id === input.poolId) || null;
  const standardIdFilter = input.standardIdFilter || 'All';
  const allocationBasis: ConsumableAllocationBasis = input.allocationBasis || 'Finished Weight (kg)';

  const emptyResult = (error: string): PreviewConsumableAllocationResult => ({
    ok: false,
    error,
    pool,
    matchingBatches: [],
    totalBasisWeightKg: 0,
    unitRate: pool ? Number(pool.avgRate) || 0 : 0,
    totalCost: 0,
    actualRatePerKg: 0,
    stdTargetPerKg: 0,
    efficiencyVariancePct: 0,
    batchAllocations: []
  });

  if (!pool) return emptyResult('Please select a valid Consumable Inventory Pool.');

  const qtyConsumed = Number(input.qtyConsumed);
  if (!Number.isFinite(qtyConsumed) || qtyConsumed <= 0) {
    return emptyResult('Consumed Quantity must be greater than 0.');
  }

  if (!input.periodFrom || !input.periodTo) {
    return emptyResult('Please specify both Period Start and Period End dates.');
  }
  if (input.periodFrom > input.periodTo) {
    return emptyResult('Period Start date cannot be after Period End date.');
  }

  const availableQty = (Number(pool.qty) || 0) + (Number(input.stockBonusQty) || 0);
  if (!input.ignorePoolStockCheck && qtyConsumed > availableQty + 0.0005) {
    return emptyResult(
      `Consumed qty (${fmtNum(qtyConsumed, 2)} ${pool.unit}) exceeds available ${pool.name} stock (${fmtNum(availableQty, 2)} ${pool.unit}).`
    );
  }

  const defaultStdId = getDefaultStandard(state).id;
  const matchingBatches = (state.productions || [])
    .filter(p => matchesDateRange(p.date, input.periodFrom, input.periodTo))
    .filter(p => {
      if (!standardIdFilter || standardIdFilter === 'All') return true;
      const pStdId = p.standardId || defaultStdId;
      return pStdId === standardIdFilter;
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  if (matchingBatches.length === 0) {
    return emptyResult('No production batches found in the selected period and material standard filter.');
  }

  const batchWeights = matchingBatches.map(p =>
    allocationBasis === 'Raw Melted Weight (kg)'
      ? Math.max(0, Number(p.rawUsedKg) || 0)
      : Math.max(0, Number(p.finishedWeightKg) || 0)
  );
  const totalBasisWeightKg = Number(batchWeights.reduce((s, w) => s + w, 0).toFixed(4));
  if (totalBasisWeightKg <= 0) {
    return emptyResult(`Matched production batches have 0 total ${allocationBasis}.`);
  }

  const unitRate = Number(pool.avgRate) || 0;
  const totalCost = Number((qtyConsumed * unitRate).toFixed(2));

  // Proportional allocation with exact conservation on largest-weight batch
  let largestIdx = 0;
  for (let i = 1; i < batchWeights.length; i++) {
    if (batchWeights[i] > batchWeights[largestIdx]) largestIdx = i;
  }

  const draftShares: ConsumableBatchAllocationShare[] = matchingBatches.map((b, idx) => {
    const wt = batchWeights[idx];
    const ratio = wt / totalBasisWeightKg;
    return {
      batchId: b.id,
      date: b.date,
      itemCode: b.itemCode,
      itemName: b.itemName,
      qtyProduced: Number(b.qtyProduced) || 0,
      basisWeightKg: Number(wt.toFixed(3)),
      sharePct: Number((ratio * 100).toFixed(2)),
      allocatedQty: Number((qtyConsumed * ratio).toFixed(3)),
      allocatedCost: Number((totalCost * ratio).toFixed(2))
    };
  });

  const sumOtherQty = draftShares.reduce((s, x, i) => (i === largestIdx ? s : s + x.allocatedQty), 0);
  const sumOtherCost = draftShares.reduce((s, x, i) => (i === largestIdx ? s : s + x.allocatedCost), 0);
  const sumOtherPct = draftShares.reduce((s, x, i) => (i === largestIdx ? s : s + x.sharePct), 0);
  draftShares[largestIdx] = {
    ...draftShares[largestIdx],
    allocatedQty: Number(Math.max(0, qtyConsumed - sumOtherQty).toFixed(3)),
    allocatedCost: Number(Math.max(0, totalCost - sumOtherCost).toFixed(2)),
    sharePct: Number(Math.max(0, 100 - sumOtherPct).toFixed(2))
  };

  const actualRatePerKg = Number((qtyConsumed / totalBasisWeightKg).toFixed(5));
  const stdTargetPerKg = findConsumableStdTargetPerKg(state, pool, standardIdFilter, allocationBasis);
  const efficiencyVariancePct =
    stdTargetPerKg > 0 ? Number((((actualRatePerKg - stdTargetPerKg) / stdTargetPerKg) * 100).toFixed(1)) : 0;

  return {
    ok: true,
    pool,
    matchingBatches,
    totalBasisWeightKg,
    unitRate,
    totalCost,
    actualRatePerKg,
    stdTargetPerKg,
    efficiencyVariancePct,
    batchAllocations: draftShares
  };
}

export interface BatchAllocatedConsumableSummary {
  totalCostRs: number;
  totalQtySummary: string;
  items: Array<{
    allocationId: string;
    poolId: string;
    poolName: string;
    unit: string;
    periodFrom: string;
    periodTo: string;
    allocatedQty: number;
    allocatedCost: number;
    basis: ConsumableAllocationBasis;
  }>;
}

export function computeConsumableAllocations(state: ERPState) {
  const byAllocationId: Record<string, ConsumableAllocationRecord> = {};
  const byBatchId: Record<string, BatchAllocatedConsumableSummary> = {};

  for (const p of state.productions || []) {
    byBatchId[p.id] = { totalCostRs: 0, totalQtySummary: '', items: [] };
  }

  for (const alloc of state.consumableAllocations || []) {
    byAllocationId[alloc.id] = alloc;
    for (const share of alloc.batchAllocations || []) {
      if (!byBatchId[share.batchId]) {
        byBatchId[share.batchId] = { totalCostRs: 0, totalQtySummary: '', items: [] };
      }
      byBatchId[share.batchId].totalCostRs = Number(
        (byBatchId[share.batchId].totalCostRs + (Number(share.allocatedCost) || 0)).toFixed(2)
      );
      byBatchId[share.batchId].items.push({
        allocationId: alloc.id,
        poolId: alloc.poolId,
        poolName: alloc.poolName,
        unit: alloc.unit,
        periodFrom: alloc.periodFrom,
        periodTo: alloc.periodTo,
        allocatedQty: Number(share.allocatedQty) || 0,
        allocatedCost: Number(share.allocatedCost) || 0,
        basis: alloc.allocationBasis
      });
    }
  }

  for (const batchId of Object.keys(byBatchId)) {
    const items = byBatchId[batchId].items;
    if (items.length === 0) continue;
    const grouped = new Map<string, { label: string; unit: string; qty: number }>();
    for (const it of items) {
      const key = `${it.poolId}__${it.unit}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.qty += it.allocatedQty;
      } else {
        grouped.set(key, { label: it.poolName, unit: it.unit, qty: it.allocatedQty });
      }
    }
    byBatchId[batchId].totalQtySummary = Array.from(grouped.values())
      .map(g => `${g.label} ${fmtNum(g.qty, 2)} ${g.unit}`)
      .join(' · ');
  }

  return { byAllocationId, byBatchId };
}

export type MaterialLedgerSourceType =
  | 'Purchase / Inward'
  | 'Production Consumption'
  | 'Consumable Allocation'
  | 'Consumable Usage'
  | 'Audit Adjustment'
  | 'Physical Reconciliation'
  | 'Stock Adjustment';

export interface MaterialLedgerEntry {
  id: string;
  date: string;
  sortOrder: number;
  ref: string;
  sourceType: MaterialLedgerSourceType;
  partyOrVendor: string;
  details: string;
  notes: string;
  inQty: number;
  outQty: number;
  netQty: number;
  runningBalance: number;
  unit: string;
  unitCost: number;
  totalValue: number;
  relatedAuditId?: string;
  relatedSaleRef?: string;
  relatedBatchId?: string;
}

export interface MaterialPoolLedger {
  pool: RawMaterialPool;
  isConsumable: boolean;
  openingDate: string;
  openingQty: number;
  purchaseInQty: number;
  prodOutQty: number;
  consumableOutQty: number;
  auditInQty: number;
  auditOutQty: number;
  auditNetQty: number;
  recInQty: number;
  recOutQty: number;
  recNetQty: number;
  adjInQty: number;
  adjOutQty: number;
  adjNetQty: number;
  totalInQty: number;
  totalOutQty: number;
  closingQty: number;
  avgRate: number;
  bookValue: number;
  entries: MaterialLedgerEntry[];
}

export function computeMaterialLedgers(state: ERPState): MaterialPoolLedger[] {
  const pools = state.rawMaterials || [];
  const rawEntriesByPool = new Map<string, Omit<MaterialLedgerEntry, 'runningBalance'>[]>();
  for (const rm of pools) {
    rawEntriesByPool.set(rm.id, []);
  }

  const pushEntry = (poolId: string, entry: Omit<MaterialLedgerEntry, 'runningBalance'>) => {
    const bucket = rawEntriesByPool.get(poolId);
    if (!bucket) return;
    bucket.push(entry);
  };

  // 1. Purchases & Party Metal Inward
  for (const p of state.purchases || []) {
    if (p.category === 'Trading Item') continue;
    const qty = Number(p.qty) || 0;
    if (qty <= 0) continue;
    const matchedPool =
      (p.rawMaterialId ? pools.find(r => r.id === p.rawMaterialId) : undefined) ||
      pools.find(
        r =>
          r.name.toLowerCase() === (p.materialName || '').toLowerCase() &&
          r.ownershipType === p.ownershipType &&
          (p.ownershipType === 'Own Material' || r.partyName === p.vendorOrParty)
      );
    if (!matchedPool) continue;

    pushEntry(matchedPool.id, {
      id: `PUR-${p.id}`,
      date: p.date || '',
      sortOrder: 1,
      ref: p.id,
      sourceType: 'Purchase / Inward',
      partyOrVendor: p.vendorOrParty || matchedPool.partyName,
      details:
        p.ownershipType === 'Party Material'
          ? `Party Metal Inward (${p.vendorOrParty}) · ${p.materialName}`
          : `Vendor Purchase (${p.vendorOrParty}) · ${p.materialName}`,
      notes: p.notes || '',
      inQty: Number(qty.toFixed(3)),
      outQty: 0,
      netQty: Number(qty.toFixed(3)),
      unit: matchedPool.unit || p.unit || 'KG',
      unitCost: Number(p.rate) || 0,
      totalValue: Number(p.totalAmount) || 0
    });
  }

  // 2. Production Batches (Base Material & Linked Consumables)
  const findLegacyConsumablePool = (stdId: string | undefined, predicate: (r: RawMaterialPool) => boolean) =>
    (stdId ? pools.find(r => r.standardId === stdId && predicate(r)) : undefined) || pools.find(r => predicate(r));

  for (const prod of state.productions || []) {
    const basePool =
      (prod.rawMaterialId ? pools.find(r => r.id === prod.rawMaterialId) : undefined) ||
      pools.find(
        r =>
          r.name === prod.rawMaterialName &&
          r.ownershipType === prod.ownershipType &&
          r.partyName === prod.partyName
      );

    const rawUsed = Number(prod.rawUsedKg) || 0;
    if (basePool && rawUsed > 0) {
      pushEntry(basePool.id, {
        id: `PRD-BASE-${prod.id}`,
        date: prod.date || '',
        sortOrder: 2,
        ref: prod.id,
        sourceType: 'Production Consumption',
        partyOrVendor: prod.partyName || basePool.partyName,
        details: `Batch Melt / Draw: ${prod.itemName} (${fmtNum(prod.qtyProduced)} pcs · Wastage ${fmtNum(prod.wastageKg, 2)} kg)`,
        notes: prod.notes || `Operator: ${prod.operatorName}`,
        inQty: 0,
        outQty: Number(rawUsed.toFixed(3)),
        netQty: -Number(rawUsed.toFixed(3)),
        unit: basePool.unit || 'KG',
        unitCost: basePool.ownershipType === 'Own Material' ? Number(basePool.avgRate) || 0 : 0,
        totalValue:
          basePool.ownershipType === 'Own Material'
            ? Number((rawUsed * (Number(basePool.avgRate) || 0)).toFixed(2))
            : 0,
        relatedBatchId: prod.id
      });
    }

    if (Array.isArray(prod.linkedConsumablesUsed) && prod.linkedConsumablesUsed.length > 0) {
      for (let idx = 0; idx < prod.linkedConsumablesUsed.length; idx++) {
        const row = prod.linkedConsumablesUsed[idx];
        const used = Number(row.usedQty) || 0;
        if (used <= 0) continue;
        const pool =
          (row.poolId ? pools.find(r => r.id === row.poolId) : null) ||
          resolveConsumableInventoryPool(state, {
            consumableId: row.consumableId,
            consumableName: row.consumableName,
            poolId: row.poolId,
            standardId: prod.standardId
          });
        if (!pool || pool.id === basePool?.id) continue;

        pushEntry(pool.id, {
          id: `PRD-CONS-${prod.id}-${idx}`,
          date: prod.date || '',
          sortOrder: 2,
          ref: prod.id,
          sourceType: 'Consumable Usage',
          partyOrVendor: 'Internal Production',
          details: `${row.consumableName} · ${prod.itemName} (${fmtNum(prod.qtyProduced)} pcs / ${fmtNum(rawUsed, 1)} kg batch)`,
          notes: `Std: ${fmtNum(row.stdQty, 2)} ${row.unit} · Actual: ${fmtNum(used, 2)} ${row.unit}`,
          inQty: 0,
          outQty: Number(used.toFixed(3)),
          netQty: -Number(used.toFixed(3)),
          unit: pool.unit || row.unit || 'Ltr',
          unitCost: Number(pool.avgRate) || 0,
          totalValue: Number((used * (Number(pool.avgRate) || 0)).toFixed(2)),
          relatedBatchId: prod.id
        });
      }
    } else {
      const fUsed = Number(prod.furnaceOilUsed) || 0;
      const lUsed = Number(prod.lubeOilUsed) || 0;
      const cUsed = Number(prod.crucibleUsedPcs) || 0;

      if (fUsed > 0) {
        const fPool = findLegacyConsumablePool(prod.standardId, r => r.name.toLowerCase().includes('furnace oil'));
        if (fPool && fPool.id !== basePool?.id) {
          pushEntry(fPool.id, {
            id: `PRD-FURN-${prod.id}`,
            date: prod.date || '',
            sortOrder: 2,
            ref: prod.id,
            sourceType: 'Consumable Usage',
            partyOrVendor: 'Internal Production',
            details: `Furnace / Fuel Oil · ${prod.itemName} (${fmtNum(prod.qtyProduced)} pcs)`,
            notes: `Batch ${prod.id}`,
            inQty: 0,
            outQty: Number(fUsed.toFixed(3)),
            netQty: -Number(fUsed.toFixed(3)),
            unit: fPool.unit || 'Ltr',
            unitCost: Number(fPool.avgRate) || 0,
            totalValue: Number((fUsed * (Number(fPool.avgRate) || 0)).toFixed(2)),
            relatedBatchId: prod.id
          });
        }
      }

      if (lUsed > 0) {
        const lPool = findLegacyConsumablePool(prod.standardId, r => {
          const n = r.name.toLowerCase();
          return n.includes('lubrication oil') || n.includes('lube oil') || n.includes('drawing oil');
        });
        if (lPool && lPool.id !== basePool?.id) {
          pushEntry(lPool.id, {
            id: `PRD-LUBE-${prod.id}`,
            date: prod.date || '',
            sortOrder: 2,
            ref: prod.id,
            sourceType: 'Consumable Usage',
            partyOrVendor: 'Internal Production',
            details: `Lubrication / Drawing Oil · ${prod.itemName} (${fmtNum(prod.qtyProduced)} pcs)`,
            notes: `Batch ${prod.id}`,
            inQty: 0,
            outQty: Number(lUsed.toFixed(3)),
            netQty: -Number(lUsed.toFixed(3)),
            unit: lPool.unit || 'Ltr',
            unitCost: Number(lPool.avgRate) || 0,
            totalValue: Number((lUsed * (Number(lPool.avgRate) || 0)).toFixed(2)),
            relatedBatchId: prod.id
          });
        }
      }

      if (cUsed > 0) {
        const cPool = findLegacyConsumablePool(prod.standardId, r => r.name.toLowerCase().includes('crucible'));
        if (cPool && cPool.id !== basePool?.id) {
          pushEntry(cPool.id, {
            id: `PRD-CRUC-${prod.id}`,
            date: prod.date || '',
            sortOrder: 2,
            ref: prod.id,
            sourceType: 'Consumable Usage',
            partyOrVendor: 'Internal Production',
            details: `Crucible / Tooling Wear · ${prod.itemName} (${fmtNum(prod.qtyProduced)} pcs)`,
            notes: `Batch ${prod.id}`,
            inQty: 0,
            outQty: Number(cUsed.toFixed(3)),
            netQty: -Number(cUsed.toFixed(3)),
            unit: cPool.unit || 'Pcs',
            unitCost: Number(cPool.avgRate) || 0,
            totalValue: Number((cUsed * (Number(cPool.avgRate) || 0)).toFixed(2)),
            relatedBatchId: prod.id
          });
        }
      }
    }
  }

  // 2b. Weight-Based Consumable Consumption & Period Allocations
  for (const alloc of state.consumableAllocations || []) {
    const pool = pools.find(r => r.id === alloc.poolId);
    if (!pool) continue;
    const qty = Number(alloc.qtyConsumed) || 0;
    if (qty <= 0) continue;

    const batchCount = Array.isArray(alloc.batchAllocations) ? alloc.batchAllocations.length : 0;
    pushEntry(pool.id, {
      id: `CON-${alloc.id}`,
      date: alloc.periodTo || alloc.entryDate || '',
      sortOrder: 2,
      ref: alloc.id,
      sourceType: 'Consumable Allocation',
      partyOrVendor: 'Internal Production',
      details: `Weight Allocation (${alloc.periodFrom} → ${alloc.periodTo}) · ${batchCount} batch(es) · ${fmtNum(alloc.totalBasisWeightKg, 1)} kg (${alloc.allocationBasis === 'Raw Melted Weight (kg)' ? 'Raw Wt' : 'Finished Wt'})`,
      notes:
        alloc.notes ||
        `Rate: ${fmtNum(alloc.actualRatePerKg, 4)} ${alloc.unit}/kg${alloc.stdTargetPerKg ? ` (Std ${fmtNum(alloc.stdTargetPerKg, 4)} · ${alloc.efficiencyVariancePct && alloc.efficiencyVariancePct > 0 ? '+' : ''}${fmtNum(alloc.efficiencyVariancePct || 0, 1)}%)` : ''}`,
      inQty: 0,
      outQty: Number(qty.toFixed(3)),
      netQty: -Number(qty.toFixed(3)),
      unit: pool.unit || alloc.unit || 'Ltr',
      unitCost: Number(alloc.unitRate) || Number(pool.avgRate) || 0,
      totalValue: Number(alloc.totalCost) || 0
    });
  }

  // 3. Dual-Scale Dispatch Audit Adjustments
  for (const a of state.audits || []) {
    if (a.status !== 'Approved' || Number(a.adjustmentQtyKg) === 0) continue;
    const allocs =
      Array.isArray(a.adjustmentAllocations) && a.adjustmentAllocations.length > 0
        ? a.adjustmentAllocations
        : a.adjustmentMaterialId
          ? [
              {
                itemName: a.itemName,
                materialId: a.adjustmentMaterialId,
                materialName: pools.find(r => r.id === a.adjustmentMaterialId)?.name || '',
                adjustmentQtyKg: Number(a.adjustmentQtyKg)
              }
            ]
          : [];

    allocs.forEach((al, idx) => {
      const adj = Number(al.adjustmentQtyKg) || 0;
      if (Math.abs(adj) <= 0.0001) return;
      const pool = pools.find(r => r.id === al.materialId);
      if (!pool) return;

      const inQty = adj > 0 ? Number(adj.toFixed(3)) : 0;
      const outQty = adj < 0 ? Number(Math.abs(adj).toFixed(3)) : 0;
      const postedStamp = a.adjustmentPostedAt ? a.adjustmentPostedAt.slice(0, 10) : a.date;
      const itemLabel = al.itemName || a.itemName;

      pushEntry(pool.id, {
        id: `AUD-${a.id}-${idx}`,
        date: a.date || postedStamp || '',
        sortOrder: 3,
        ref: a.id,
        sourceType: 'Audit Adjustment',
        partyOrVendor: a.partyName || pool.partyName,
        details: `Sale Audit (${a.sourceRef}) · ${itemLabel} · ${a.reasonCode || 'Scale Variance'}`,
        notes: a.reviewerNotes || a.postingEffect || '',
        inQty,
        outQty,
        netQty: Number(adj.toFixed(3)),
        unit: pool.unit || 'KG',
        unitCost: pool.ownershipType === 'Own Material' ? Number(pool.avgRate) || 0 : 0,
        totalValue:
          pool.ownershipType === 'Own Material'
            ? Number((Math.abs(adj) * (Number(pool.avgRate) || 0)).toFixed(2))
            : 0,
        relatedAuditId: a.id,
        relatedSaleRef: a.sourceRef
      });
    });
  }

  // 4. Physical Stock & Tank Dip-Stick Reconciliations
  for (const rec of state.reconciliations || []) {
    const pool = pools.find(r => r.id === rec.materialId);
    if (!pool) continue;
    const v = Number(rec.varianceQty) || 0;
    const inQty = v > 0 ? Number(v.toFixed(3)) : 0;
    const outQty = v < 0 ? Number(Math.abs(v).toFixed(3)) : 0;

    pushEntry(pool.id, {
      id: `REC-${rec.id}`,
      date: rec.date || '',
      sortOrder: 4,
      ref: rec.id,
      sourceType: 'Physical Reconciliation',
      partyOrVendor: rec.postedBy || 'Store Audit',
      details: `Physical Count (${fmtNum(rec.physicalStock, 2)} vs Book ${fmtNum(rec.bookStock, 2)} ${rec.unit}) · ${rec.reason}`,
      notes: rec.reason || '',
      inQty,
      outQty,
      netQty: Number(v.toFixed(3)),
      unit: pool.unit || rec.unit || 'KG',
      unitCost: Number(rec.rate) || Number(pool.avgRate) || 0,
      totalValue: Number(rec.varianceValue) || 0
    });
  }

  // 5. Manual Stock Adjustments (Raw Materials & Consumables)
  for (const adj of state.adjustments || []) {
    if (adj.targetModule !== 'Raw Materials' || adj.entryKind !== 'Raw Material Adjustment') continue;
    const pool = pools.find(r => r.id === adj.targetRef);
    if (!pool) continue;
    const q = Number(adj.qtyDelta) || 0;
    if (Math.abs(q) <= 0.0001) continue;
    const inQty = q > 0 ? Number(q.toFixed(3)) : 0;
    const outQty = q < 0 ? Number(Math.abs(q).toFixed(3)) : 0;

    pushEntry(pool.id, {
      id: `ADJ-${adj.id}`,
      date: adj.date || '',
      sortOrder: 5,
      ref: adj.id,
      sourceType: 'Stock Adjustment',
      partyOrVendor: adj.postedBy || 'Adjustment Register',
      details: `Manual Stock Adjustment (${adj.direction}) · ${adj.reason}`,
      notes: adj.snapshotSummary || '',
      inQty,
      outQty,
      netQty: Number(q.toFixed(3)),
      unit: pool.unit || adj.unit || 'KG',
      unitCost: pool.ownershipType === 'Own Material' ? Number(pool.avgRate) || 0 : 0,
      totalValue: Math.abs(Number(adj.amountDelta) || 0)
    });
  }

  return pools.map(pool => {
    const rawList = [...(rawEntriesByPool.get(pool.id) || [])];
    rawList.sort((a, b) => {
      if (a.date !== b.date) return a.date > b.date ? 1 : -1;
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return a.ref.localeCompare(b.ref);
    });

    const netMovements = rawList.reduce((s, e) => s + e.inQty - e.outQty, 0);
    const currentQty = Number(pool.qty) || 0;
    const rawOpening = Number((currentQty - netMovements).toFixed(3));
    const openingQty = Math.abs(rawOpening) < 0.0005 ? 0 : rawOpening;

    let running = openingQty;
    const entries: MaterialLedgerEntry[] = rawList.map(e => {
      running = Number((running + e.inQty - e.outQty).toFixed(3));
      if (Math.abs(running) < 0.0005) running = 0;
      return { ...e, runningBalance: running };
    });

    const purchaseInQty = Number(
      entries.filter(e => e.sourceType === 'Purchase / Inward').reduce((s, e) => s + e.inQty, 0).toFixed(3)
    );
    const prodOutQty = Number(
      entries.filter(e => e.sourceType === 'Production Consumption').reduce((s, e) => s + e.outQty, 0).toFixed(3)
    );
    const consumableOutQty = Number(
      entries
        .filter(e => e.sourceType === 'Consumable Usage' || e.sourceType === 'Consumable Allocation')
        .reduce((s, e) => s + e.outQty, 0)
        .toFixed(3)
    );
    const auditInQty = Number(
      entries.filter(e => e.sourceType === 'Audit Adjustment').reduce((s, e) => s + e.inQty, 0).toFixed(3)
    );
    const auditOutQty = Number(
      entries.filter(e => e.sourceType === 'Audit Adjustment').reduce((s, e) => s + e.outQty, 0).toFixed(3)
    );
    const recInQty = Number(
      entries.filter(e => e.sourceType === 'Physical Reconciliation').reduce((s, e) => s + e.inQty, 0).toFixed(3)
    );
    const recOutQty = Number(
      entries.filter(e => e.sourceType === 'Physical Reconciliation').reduce((s, e) => s + e.outQty, 0).toFixed(3)
    );
    const adjInQty = Number(
      entries.filter(e => e.sourceType === 'Stock Adjustment').reduce((s, e) => s + e.inQty, 0).toFixed(3)
    );
    const adjOutQty = Number(
      entries.filter(e => e.sourceType === 'Stock Adjustment').reduce((s, e) => s + e.outQty, 0).toFixed(3)
    );

    const totalInQty = Number(entries.reduce((s, e) => s + e.inQty, 0).toFixed(3));
    const totalOutQty = Number(entries.reduce((s, e) => s + e.outQty, 0).toFixed(3));
    const avgRate = pool.ownershipType === 'Own Material' ? Number(pool.avgRate) || 0 : 0;
    const bookValue = pool.ownershipType === 'Own Material' ? Number((currentQty * avgRate).toFixed(2)) : 0;

    return {
      pool,
      isConsumable: isConsumablePool(state, pool),
      openingDate: pool.openingDate || entries[0]?.date || 'Opening',
      openingQty,
      purchaseInQty,
      prodOutQty,
      consumableOutQty,
      auditInQty,
      auditOutQty,
      auditNetQty: Number((auditInQty - auditOutQty).toFixed(3)),
      recInQty,
      recOutQty,
      recNetQty: Number((recInQty - recOutQty).toFixed(3)),
      adjInQty,
      adjOutQty,
      adjNetQty: Number((adjInQty - adjOutQty).toFixed(3)),
      totalInQty,
      totalOutQty,
      closingQty: currentQty,
      avgRate,
      bookValue,
      entries
    };
  });
}

export type FinishedGoodLedgerSource =
  | 'Production'
  | 'Trading Purchase'
  | 'Sale Dispatch'
  | 'Sales Return'
  | 'Stock Adjustment';

export interface FinishedGoodLedgerEntry {
  id: string;
  date: string;
  sortOrder: number;
  ref: string;
  sourceType: FinishedGoodLedgerSource;
  partyOrVendor: string;
  details: string;
  notes: string;
  inQty: number;
  outQty: number;
  netQty: number;
  runningBalance: number;
  unit: string;
  weightKg: number;
  relatedBatchId?: string;
  relatedSaleRef?: string;
}

export interface FinishedGoodPoolLedger {
  pool: FinishedGoodStock;
  isTrading: boolean;
  unit: string;
  openingDate: string;
  openingQty: number;
  prodInQty: number;
  purchaseInQty: number;
  saleOutQty: number;
  returnInQty: number;
  adjInQty: number;
  adjOutQty: number;
  adjNetQty: number;
  totalInQty: number;
  totalOutQty: number;
  closingQty: number;
  closingWeightKg: number;
  entries: FinishedGoodLedgerEntry[];
}

export function computeFinishedGoodsLedgers(state: ERPState): FinishedGoodPoolLedger[] {
  const pools = state.finishedGoods || [];
  const rawEntriesByPool = new Map<string, Omit<FinishedGoodLedgerEntry, 'runningBalance'>[]>();
  for (const fg of pools) {
    rawEntriesByPool.set(fg.id, []);
  }

  const findPool = (itemCode: string, ownershipType: OwnershipType, partyName: string) =>
    pools.find(f => f.itemCode === itemCode && f.ownershipType === ownershipType && f.partyName === partyName);

  const pushEntry = (poolId: string, entry: Omit<FinishedGoodLedgerEntry, 'runningBalance'>) => {
    const bucket = rawEntriesByPool.get(poolId);
    if (!bucket) return;
    bucket.push(entry);
  };

  // 1. Production Batches (+ Pcs into Finished Goods)
  for (const prod of state.productions || []) {
    const qtyProduced = Number(prod.qtyProduced) || 0;
    if (qtyProduced <= 0) continue;
    const pool = findPool(prod.itemCode, prod.ownershipType, prod.partyName);
    if (!pool) continue;
    const itemMeta = (state.items || []).find(i => i.code === pool.itemCode);
    const unit = itemMeta?.unit || 'Pcs';
    const unitWt = Number(pool.unitWeightKg) || Number(prod.unitWeightKg) || 0;

    pushEntry(pool.id, {
      id: `PRD-FG-${prod.id}`,
      date: prod.date || '',
      sortOrder: 1,
      ref: prod.id,
      sourceType: 'Production',
      partyOrVendor: prod.partyName || pool.partyName,
      details: `Batch Cast / Drawn (${prod.machine || 'Floor'} · ${prod.rawMaterialName})`,
      notes: prod.notes || `Operator: ${prod.operatorName}`,
      inQty: Number(qtyProduced.toFixed(2)),
      outQty: 0,
      netQty: Number(qtyProduced.toFixed(2)),
      unit,
      weightKg: Number((qtyProduced * unitWt).toFixed(2)),
      relatedBatchId: prod.id
    });
  }

  // 2. Trading Item Purchases (+ Pcs into Own Material / Internal)
  for (const p of state.purchases || []) {
    if (p.category !== 'Trading Item') continue;
    const qty = Number(p.qty) || 0;
    if (qty <= 0) continue;
    const tradingCode = p.rawMaterialId || p.materialId || '';
    const pool =
      (tradingCode ? findPool(tradingCode, 'Own Material', 'Internal') : undefined) ||
      pools.find(
        f =>
          f.ownershipType === 'Own Material' &&
          f.partyName === 'Internal' &&
          f.itemName.toLowerCase() === (p.materialName || '').toLowerCase()
      );
    if (!pool) continue;
    const itemMeta = (state.items || []).find(i => i.code === pool.itemCode);
    const unit = itemMeta?.unit || p.unit || 'Pcs';
    const unitWt = Number(pool.unitWeightKg) || 0;

    pushEntry(pool.id, {
      id: `PUR-FG-${p.id}`,
      date: p.date || '',
      sortOrder: 1,
      ref: p.id,
      sourceType: 'Trading Purchase',
      partyOrVendor: p.vendorOrParty || 'Vendor',
      details: `Trading Item Purchase (${p.vendorOrParty}) · ${p.materialName}`,
      notes: p.notes || `${p.paymentStatus} · ${fmtCurr(p.totalAmount)}`,
      inQty: Number(qty.toFixed(2)),
      outQty: 0,
      netQty: Number(qty.toFixed(2)),
      unit,
      weightKg: Number((qty * unitWt).toFixed(2))
    });
  }

  // 3. Sales Dispatches (- Pcs) & Sales Returns (+ Pcs)
  for (const s of state.sales || []) {
    const isReturn = s.entryType === 'Return';
    if (s.isAssembly && Array.isArray(s.assemblyComponents) && s.assemblyComponents.length > 0) {
      for (let idx = 0; idx < s.assemblyComponents.length; idx++) {
        const comp = s.assemblyComponents[idx];
        const compQty = Number(comp.qty) || 0;
        if (compQty <= 0) continue;
        const compItem = (state.items || []).find(i => i.code === comp.itemCode);
        const compOwn: OwnershipType =
          compItem?.category === 'Trading Item'
            ? 'Own Material'
            : s.saleMode === 'Job-Work Labor'
              ? 'Party Material'
              : 'Own Material';
        const compParty = compOwn === 'Party Material' ? s.customerName : 'Internal';
        const pool = findPool(comp.itemCode, compOwn, compParty);
        if (!pool) continue;
        const unit = compItem?.unit || 'Pcs';
        const unitWt = Number(pool.unitWeightKg) || Number(comp.unitWeightKg) || 0;

        pushEntry(pool.id, {
          id: `SAL-FG-${s.id}-${idx}`,
          date: s.date || '',
          sortOrder: isReturn ? 2 : 3,
          ref: s.id,
          sourceType: isReturn ? 'Sales Return' : 'Sale Dispatch',
          partyOrVendor: s.customerName || compParty,
          details: isReturn
            ? `Sales Return (${s.assemblyName || 'Assembly'}) · ${s.customerName}`
            : `Assembly Dispatch (${s.assemblyName || 'Assembly'} · ${s.saleMode}) · ${s.customerName}`,
          notes: s.notes || (s.auditStatus && s.auditStatus !== 'Cleared' ? `Audit: ${s.auditStatus}` : ''),
          inQty: isReturn ? Number(compQty.toFixed(2)) : 0,
          outQty: isReturn ? 0 : Number(compQty.toFixed(2)),
          netQty: isReturn ? Number(compQty.toFixed(2)) : -Number(compQty.toFixed(2)),
          unit,
          weightKg: Number((compQty * unitWt).toFixed(2)),
          relatedSaleRef: s.id
        });
      }
    } else {
      const qty = Number(s.qty) || 0;
      if (qty <= 0) continue;
      const party = s.ownershipType === 'Party Material' ? s.customerName : 'Internal';
      const pool = findPool(s.itemCode, s.ownershipType, party);
      if (!pool) continue;
      const itemMeta = (state.items || []).find(i => i.code === pool.itemCode);
      const unit = itemMeta?.unit || 'Pcs';
      const unitWt = Number(pool.unitWeightKg) || Number(s.unitWeightKg) || 0;

      pushEntry(pool.id, {
        id: `SAL-FG-${s.id}`,
        date: s.date || '',
        sortOrder: isReturn ? 2 : 3,
        ref: s.id,
        sourceType: isReturn ? 'Sales Return' : 'Sale Dispatch',
        partyOrVendor: s.customerName || party,
        details: isReturn
          ? `Sales Return (${s.saleMode}) · ${s.customerName}`
          : `Sale Dispatch (${s.saleMode}) · ${s.customerName}`,
        notes: s.notes || (s.auditStatus && s.auditStatus !== 'Cleared' ? `Audit: ${s.auditStatus}` : ''),
        inQty: isReturn ? Number(qty.toFixed(2)) : 0,
        outQty: isReturn ? 0 : Number(qty.toFixed(2)),
        netQty: isReturn ? Number(qty.toFixed(2)) : -Number(qty.toFixed(2)),
        unit,
        weightKg: Number((qty * unitWt).toFixed(2)),
        relatedSaleRef: s.id
      });
    }
  }

  // 4. Manual Stock Adjustments (Finished Goods)
  for (const adj of state.adjustments || []) {
    if (adj.targetModule !== 'Finished Goods' || adj.entryKind !== 'Finished Goods Adjustment') continue;
    const pool = pools.find(f => f.id === adj.targetRef);
    if (!pool) continue;
    const q = Number(adj.qtyDelta) || 0;
    if (Math.abs(q) <= 0.0001) continue;
    const itemMeta = (state.items || []).find(i => i.code === pool.itemCode);
    const unit = itemMeta?.unit || adj.unit || 'Pcs';
    const unitWt = Number(pool.unitWeightKg) || 0;

    pushEntry(pool.id, {
      id: `ADJ-FG-${adj.id}`,
      date: adj.date || '',
      sortOrder: 4,
      ref: adj.id,
      sourceType: 'Stock Adjustment',
      partyOrVendor: adj.postedBy || 'Adjustment Register',
      details: `Manual Stock Adjustment (${adj.direction}) · ${adj.reason}`,
      notes: adj.snapshotSummary || '',
      inQty: q > 0 ? Number(q.toFixed(2)) : 0,
      outQty: q < 0 ? Number(Math.abs(q).toFixed(2)) : 0,
      netQty: Number(q.toFixed(2)),
      unit,
      weightKg: Number((Math.abs(q) * unitWt).toFixed(2))
    });
  }

  return pools.map(pool => {
    const itemMeta = (state.items || []).find(i => i.code === pool.itemCode);
    const isTrading = itemMeta?.category === 'Trading Item';
    const unit = itemMeta?.unit || 'Pcs';
    const unitWt = Number(pool.unitWeightKg) || Number(itemMeta?.unitWeightKg) || 0;

    const rawList = [...(rawEntriesByPool.get(pool.id) || [])];
    rawList.sort((a, b) => {
      if (a.date !== b.date) return a.date > b.date ? 1 : -1;
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return a.ref.localeCompare(b.ref);
    });

    const netMovements = rawList.reduce((s, e) => s + e.inQty - e.outQty, 0);
    const currentQty = Number(pool.qty) || 0;
    const rawOpening = Number((currentQty - netMovements).toFixed(2));
    const openingQty = Math.abs(rawOpening) < 0.005 ? 0 : rawOpening;

    let running = openingQty;
    const entries: FinishedGoodLedgerEntry[] = rawList.map(e => {
      running = Number((running + e.inQty - e.outQty).toFixed(2));
      if (Math.abs(running) < 0.005) running = 0;
      return { ...e, runningBalance: running };
    });

    const prodInQty = Number(
      entries.filter(e => e.sourceType === 'Production').reduce((s, e) => s + e.inQty, 0).toFixed(2)
    );
    const purchaseInQty = Number(
      entries.filter(e => e.sourceType === 'Trading Purchase').reduce((s, e) => s + e.inQty, 0).toFixed(2)
    );
    const saleOutQty = Number(
      entries.filter(e => e.sourceType === 'Sale Dispatch').reduce((s, e) => s + e.outQty, 0).toFixed(2)
    );
    const returnInQty = Number(
      entries.filter(e => e.sourceType === 'Sales Return').reduce((s, e) => s + e.inQty, 0).toFixed(2)
    );
    const adjInQty = Number(
      entries.filter(e => e.sourceType === 'Stock Adjustment').reduce((s, e) => s + e.inQty, 0).toFixed(2)
    );
    const adjOutQty = Number(
      entries.filter(e => e.sourceType === 'Stock Adjustment').reduce((s, e) => s + e.outQty, 0).toFixed(2)
    );

    const totalInQty = Number(entries.reduce((s, e) => s + e.inQty, 0).toFixed(2));
    const totalOutQty = Number(entries.reduce((s, e) => s + e.outQty, 0).toFixed(2));

    return {
      pool,
      isTrading,
      unit,
      openingDate: pool.openingDate || entries[0]?.date || 'Opening',
      openingQty,
      prodInQty,
      purchaseInQty,
      saleOutQty,
      returnInQty,
      adjInQty,
      adjOutQty,
      adjNetQty: Number((adjInQty - adjOutQty).toFixed(2)),
      totalInQty,
      totalOutQty,
      closingQty: currentQty,
      closingWeightKg: Number((currentQty * unitWt).toFixed(2)),
      entries
    };
  });
}

export function matchesBatchRef(batchRef: string | undefined | null, batchId: string): boolean {
  const target = String(batchId || '').trim();
  if (!target || !batchRef) return false;
  return String(batchRef)
    .split(',')
    .map(tok => tok.trim())
    .some(tok => tok === target);
}

export interface PendingPayrollBatchLine {
  payroll: PayrollRecord;
  resolvedRate: number;
  resolvedGross: number;
}

export interface PendingPayrollOperatorGroup {
  groupKey: string;
  employee: EmployeeMaster | null;
  employeeId: string;
  employeeName: string;
  wageType: string;
  machine: string;
  loanBalance: number;
  isOperatorRecorded: boolean;
  items: PendingPayrollBatchLine[];
  payIds: string[];
  batchRefs: string[];
  dateFrom: string;
  dateTo: string;
  totalQtyOrDays: number;
  totalGrossWages: number;
  uniqueItemNames: string[];
}

export function groupPendingPayrollsByOperator(state: ERPState): PendingPayrollOperatorGroup[] {
  const pending = (state.payrolls || []).filter(p => p.paymentStatus === 'Pending Approval');
  const groups = new Map<string, PendingPayrollOperatorGroup>();

  for (const p of pending) {
    const linkedBatch = p.batchRef ? (state.productions || []).find(b => b.id === p.batchRef) : undefined;
    const rawName = String(p.employeeName || linkedBatch?.operatorName || '').trim();
    const isExplicitUnassigned =
      !p.employeeId && (!rawName || rawName === 'Unassigned / Floor Operator' || rawName === 'Floor Operator');

    const emp =
      (p.employeeId ? state.employees.find(e => e.id === p.employeeId) : undefined) ||
      (!isExplicitUnassigned
        ? state.employees.find(e => e.name.trim().toLowerCase() === rawName.toLowerCase())
        : undefined) ||
      null;

    const matchedItem = p.itemCode ? state.items.find(i => i.code === p.itemCode) : undefined;
    const resolvedRate =
      Number(p.rate) > 0
        ? Number(p.rate)
        : emp?.wageType === 'Piece-Rate'
          ? Number(matchedItem?.pieceRate) || Number(emp?.defaultRate) || 0
          : Number(emp?.defaultRate) || Number(matchedItem?.pieceRate) || 0;
    const resolvedGross = Number(((Number(p.qtyOrDays) || 0) * resolvedRate).toFixed(2));

    const groupKey = emp
      ? `emp:${emp.id}`
      : !isExplicitUnassigned
        ? `op:${rawName.toLowerCase()}`
        : 'unassigned';

    let grp = groups.get(groupKey);
    if (!grp) {
      grp = {
        groupKey,
        employee: emp,
        employeeId: emp?.id || p.employeeId || '',
        employeeName: emp?.name || rawName || 'Unassigned / Floor Operator',
        wageType: emp?.wageType || p.wageType || 'Piece-Rate',
        machine: emp?.machine || p.machine || 'Production Floor',
        loanBalance: emp ? Number(emp.loanBalance) || 0 : 0,
        isOperatorRecorded: Boolean(emp),
        items: [],
        payIds: [],
        batchRefs: [],
        dateFrom: p.date || '',
        dateTo: p.date || '',
        totalQtyOrDays: 0,
        totalGrossWages: 0,
        uniqueItemNames: []
      };
      groups.set(groupKey, grp);
    }

    grp.items.push({
      payroll: p,
      resolvedRate,
      resolvedGross
    });
    grp.payIds.push(p.id);
    if (p.batchRef) grp.batchRefs.push(p.batchRef);
    if (p.date && (!grp.dateFrom || p.date < grp.dateFrom)) grp.dateFrom = p.date;
    if (p.date && (!grp.dateTo || p.date > grp.dateTo)) grp.dateTo = p.date;
    grp.totalQtyOrDays = Number((grp.totalQtyOrDays + (Number(p.qtyOrDays) || 0)).toFixed(2));
    grp.totalGrossWages = Number((grp.totalGrossWages + resolvedGross).toFixed(2));
    const iName = p.itemName || linkedBatch?.itemName || '';
    if (iName && !grp.uniqueItemNames.includes(iName)) {
      grp.uniqueItemNames.push(iName);
    }
  }

  return Array.from(groups.values());
}




