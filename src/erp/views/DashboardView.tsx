import React, { useMemo, useState } from 'react';
import {
  BellRing,
  Check,
  Landmark,
  Layers,
  PackageOpen,
  PackagePlus,
  PieChart,
  Plus,
  RotateCcw,
  Scale,
  ShieldAlert,
  Sliders,
  TrendingUp
} from 'lucide-react';
import {
  computeFinancials,
  groupPendingPayrollsByOperator,
  isExpenseAllocatedToProduction,
  resolveExpenseType
} from '../engine';
import type { ConfigSubTab, ERPState, RawMaterialPool, RouteId } from '../types';
import { fmtCurr, fmtNum, isSystemBlank } from '../utils';

type FinancialVarKey =
  | 'netProfit'
  | 'revenue'
  | 'cogs'
  | 'grossProfit'
  | 'cashIn'
  | 'cashOut'
  | 'opexWages'
  | 'consumablesMetal'
  | 'purchases';

type MassVarKey = 'partyRaw' | 'ownRaw' | 'fgStock' | 'wastage' | 'melted' | 'dispatched';

interface FinancialSeriesDef {
  key: FinancialVarKey;
  label: string;
  color: string;
  dashed?: boolean;
  strokeWidth?: number;
}

const FINANCIAL_VARS: FinancialSeriesDef[] = [
  { key: 'netProfit', label: 'Net Profit', color: '#0284c7', strokeWidth: 2.8 },
  { key: 'revenue', label: 'Cumulative Revenue', color: '#059669', strokeWidth: 2.4 },
  { key: 'cogs', label: 'Total COGS', color: '#e11d48', strokeWidth: 2.1 },
  { key: 'grossProfit', label: 'Gross Profit', color: '#0d9488', strokeWidth: 2.1 },
  { key: 'cashIn', label: 'Cash Collected', color: '#4f46e5', dashed: true, strokeWidth: 2 },
  { key: 'cashOut', label: 'Cash Paid Out', color: '#9333ea', dashed: true, strokeWidth: 2 },
  { key: 'opexWages', label: 'Expenses & Wages', color: '#f59e0b', strokeWidth: 2 },
  { key: 'consumablesMetal', label: 'Metal & Consumables', color: '#475569', strokeWidth: 1.9 },
  { key: 'purchases', label: 'Own Purchases', color: '#ea580c', strokeWidth: 1.9 }
];

const DEFAULT_FINANCIAL_VARS: FinancialVarKey[] = ['netProfit', 'revenue', 'cogs', 'cashIn', 'opexWages'];
const DEFAULT_MASS_VARS: MassVarKey[] = ['partyRaw', 'ownRaw', 'fgStock', 'wastage'];
const FIN_VARS_STORAGE_KEY = 'foundrycast_dash_fin_vars_v1';

interface DashboardViewProps {
  state: ERPState;
  onNavigate: (route: RouteId, subTab?: ConfigSubTab) => void;
  onOpenWizard?: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ state, onNavigate, onOpenWizard }) => {
  const [chartMode, setChartMode] = useState<'financial' | 'production' | 'mass_balance'>('financial');
  const [selectedFinVars, setSelectedFinVars] = useState<FinancialVarKey[]>(() => {
    try {
      const saved = localStorage.getItem(FIN_VARS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter((k): k is FinancialVarKey => FINANCIAL_VARS.some(v => v.key === k));
          return valid;
        }
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_FINANCIAL_VARS;
  });
  const [selectedMassVars, setSelectedMassVars] = useState<MassVarKey[]>(DEFAULT_MASS_VARS);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const toggleFinVar = (key: FinancialVarKey) => {
    setSelectedFinVars(prev => {
      const next = prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key];
      try {
        localStorage.setItem(FIN_VARS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const setFinVarsPreset = (keys: FinancialVarKey[]) => {
    setSelectedFinVars(keys);
    try {
      localStorage.setItem(FIN_VARS_STORAGE_KEY, JSON.stringify(keys));
    } catch {
      // ignore storage errors
    }
  };

  const toggleMassVar = (key: MassVarKey) => {
    setSelectedMassVars(prev => (prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]));
  };

  const fin = useMemo(() => computeFinancials(state), [state]);
  const partySilverKg = state.rawMaterials
    .filter(r => r.ownershipType === 'Party Material' && r.unit === 'KG')
    .reduce((s, r) => s + Number(r.qty), 0);
  const ownSilverKg = state.rawMaterials
    .filter(r => r.ownershipType === 'Own Material' && r.unit === 'KG')
    .reduce((s, r) => s + Number(r.qty), 0);

  const fgTotalKg = state.finishedGoods.reduce((s, f) => s + Number(f.qty) * Number(f.unitWeightKg), 0);

  const totalRawProd = state.productions.reduce((s, p) => s + Number(p.rawUsedKg), 0);
  const totalWastageProd = state.productions.reduce((s, p) => s + Number(p.wastageKg), 0);
  const avgWastagePct = totalRawProd > 0 ? (totalWastageProd / totalRawProd) * 100 : 0;

  const openAudits = state.audits.filter(a => a.status === 'Open Investigation');
  const pendingPayrolls = state.payrolls.filter(p => p.paymentStatus === 'Pending Approval');
  const pendingPayrollGroups = useMemo(() => groupPendingPayrollsByOperator(state), [state]);
  const pendingConsumptionFlags = (state.consumptionFlags || []).filter(f => f.status === 'Pending');
  const blankWorkspace = isSystemBlank(state);

  const cashNetSales = state.sales
    .filter(s => s.paymentMode === 'Cash')
    .reduce((sum, s) => sum + (s.entryType === 'Return' ? -1 : 1) * (Number(s.totalAmount) || 0), 0);
  const totalReceipts = state.receipts.reduce((s, r) => s + Number(r.amount || 0), 0) + cashNetSales;
  const openingRecv = state.customers.reduce((s, c) => s + (Number(c.openingBalance) || 0), 0);
  const totalBilledPool = Math.max(0, openingRecv + fin.totalRevenue);
  const recvPaidRatio = totalBilledPool > 0 ? Math.min(100, (totalReceipts / totalBilledPool) * 100) : 0;

  const totalVendorPayments = state.payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const payablePool = Math.max(0, totalVendorPayments + fin.totalPayables);
  const paySettledRatio = payablePool > 0 ? Math.min(100, (totalVendorPayments / payablePool) * 100) : 0;

  const financialSeries = useMemo(() => {
    const dateSet = new Set([
      ...state.sales.map(x => x.date),
      ...state.purchases.map(x => x.date),
      ...state.expenses.map(x => x.date),
      ...state.payrolls.filter(x => x.paymentStatus === 'Paid').map(x => x.date),
      ...state.receipts.map(x => x.date),
      ...state.payments.map(x => x.date),
      ...state.productions.map(x => x.date),
      ...(state.consumableAllocations || []).map(x => x.entryDate || x.periodTo),
      ...(state.reconciliations || []).map(x => x.date)
    ]);
    const dates = Array.from(dateSet).filter(Boolean).sort();
    if (dates.length === 0) dates.push(new Date().toISOString().slice(0, 10));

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

    let revenue = 0;
    let cogs = 0;
    let grossProfit = 0;
    let netProfit = 0;
    let cashIn = 0;
    let cashOut = 0;
    let opexWages = 0;
    let consumablesMetal = 0;
    let purchases = 0;

    return dates.map(d => {
      const daySales = state.sales.filter(s => s.date === d);
      const dayRev = daySales.reduce(
        (sum, s) => sum + (s.entryType === 'Return' ? -1 : 1) * (Number(s.totalAmount) || 0),
        0
      );
      const dayCashSales = daySales
        .filter(s => s.paymentMode === 'Cash')
        .reduce((sum, s) => sum + (s.entryType === 'Return' ? -1 : 1) * (Number(s.totalAmount) || 0), 0);

      const dayRec = state.receipts
        .filter(r => r.date === d)
        .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

      const dayProds = state.productions.filter(p => p.date === d);
      const dayOwnMetal = dayProds
        .filter(p => p.ownershipType === 'Own Material')
        .reduce((sum, p) => {
          const rm = state.rawMaterials.find(
            r => (p.rawMaterialId && r.id === p.rawMaterialId) || r.name === p.rawMaterialName
          );
          return sum + (Number(p.rawUsedKg) || 0) * (rm?.avgRate || 680);
        }, 0);
      const dayConsumables = dayProds.reduce((sum, p) => {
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

      const dayAllocatedConsumables = (state.consumableAllocations || [])
        .filter(a => (a.entryDate || a.periodTo) === d)
        .reduce((sum, a) => sum + (Number(a.totalCost) || 0), 0);

      const dayRecVariance = (state.reconciliations || [])
        .filter(r => r.date === d)
        .reduce((sum, r) => sum + (-Number(r.varianceQty) || 0) * (Number(r.rate) || 0), 0);

      const dayPaidPayrolls = state.payrolls.filter(p => p.date === d && p.paymentStatus === 'Paid');
      const dayLaborGross = dayPaidPayrolls.reduce((sum, p) => sum + (Number(p.grossWages) || 0), 0);
      const dayLaborNetCash = dayPaidPayrolls.reduce((sum, p) => sum + (Number(p.netPayable) || 0), 0);

      const dayExpenses = state.expenses.filter(e => e.date === d);
      const dayNonConsumableExpenses = dayExpenses.filter(
        e => resolveExpenseType(e) !== 'Consumable Consumption'
      );
      const dayRecordedConsumables = dayExpenses
        .filter(e => resolveExpenseType(e) === 'Consumable Consumption')
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      const dayFactoryOh = dayNonConsumableExpenses
        .filter(e => isExpenseAllocatedToProduction(e))
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      const daySelling = dayNonConsumableExpenses
        .filter(e => !isExpenseAllocatedToProduction(e) && e.allocationType === 'Direct Selling / Dispatch')
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      const dayAdmin = dayNonConsumableExpenses
        .filter(e => !isExpenseAllocatedToProduction(e) && e.allocationType !== 'Direct Selling / Dispatch')
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      const dayAllCashExp = dayNonConsumableExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

      const dayOwnPurchases = state.purchases
        .filter(p => p.date === d && p.ownershipType === 'Own Material')
        .reduce((sum, p) => sum + (Number(p.totalAmount) || 0), 0);
      const dayCashPurchases = state.purchases
        .filter(p => p.date === d && p.ownershipType === 'Own Material' && p.paymentStatus === 'Paid Cash/Bank')
        .reduce((sum, p) => sum + (Number(p.totalAmount) || 0), 0);
      const dayVendorPmts = state.payments
        .filter(pmt => pmt.date === d)
        .reduce((sum, pmt) => sum + (Number(pmt.amount) || 0), 0);

      const dayMatCons =
        dayOwnMetal + dayConsumables + dayAllocatedConsumables + dayRecordedConsumables + dayRecVariance;
      const dayCogs = dayMatCons + dayLaborGross + dayFactoryOh;

      revenue += dayRev;
      cogs += dayCogs;
      grossProfit = revenue - cogs;
      netProfit += dayRev - dayCogs - daySelling - dayAdmin;
      cashIn += dayRec + dayCashSales;
      cashOut += dayCashPurchases + dayVendorPmts + dayAllCashExp + dayLaborNetCash;
      opexWages += dayAllCashExp + dayLaborGross;
      consumablesMetal += dayMatCons;
      purchases += dayOwnPurchases;

      return {
        date: d,
        netProfit,
        revenue,
        cogs,
        grossProfit,
        cashIn,
        cashOut,
        opexWages,
        consumablesMetal,
        purchases
      };
    });
  }, [state]);

  const totalDispatchedKg = useMemo(
    () =>
      state.sales.reduce(
        (sum, s) => sum + (s.entryType === 'Return' ? -1 : 1) * (Number(s.bookWeightKg) || 0),
        0
      ),
    [state.sales]
  );

  const renderChart = () => {
    if (chartMode === 'financial') {
      const series = financialSeries;
      const activeDefs = FINANCIAL_VARS.filter(v => selectedFinVars.includes(v.key));
      const allActiveValues = activeDefs.flatMap(v => series.map(s => s[v.key]));
      const rawMax = allActiveValues.length > 0 ? Math.max(...allActiveValues) : 10000;
      const rawMin = allActiveValues.length > 0 ? Math.min(...allActiveValues) : 0;
      const maxVal = Math.max(1000, rawMax > 0 ? rawMax * 1.08 : 10000);
      const minVal = rawMin < 0 ? rawMin * 1.12 : 0;
      const span = Math.max(1000, maxVal - minVal);

      const W = 700;
      const H = 250;
      const padL = 66;
      const padR = 24;
      const padT = 22;
      const padB = 34;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;

      const getX = (idx: number) => padL + (series.length === 1 ? plotW / 2 : (idx / (series.length - 1)) * plotW);
      const getY = (val: number) => padT + plotH - ((val - minVal) / span) * plotH;
      const zeroY = getY(0);
      const yTicks = [0, 0.25, 0.5, 0.75, 1];

      const activeIdx =
        hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < series.length ? hoveredIdx : series.length - 1;
      const activePoint = series[activeIdx];

      const showAreaForNetProfit = selectedFinVars.includes('netProfit');
      const areaSourceKey: FinancialVarKey | null = showAreaForNetProfit
        ? 'netProfit'
        : selectedFinVars.includes('revenue')
          ? 'revenue'
          : null;
      const areaColor = areaSourceKey === 'netProfit' ? '#0284c7' : '#059669';
      const areaPath =
        areaSourceKey && series.length > 1
          ? `M ${getX(0).toFixed(1)},${zeroY.toFixed(1)} L ${series
              .map((s, i) => `${getX(i).toFixed(1)},${getY(s[areaSourceKey]).toFixed(1)}`)
              .join(' L ')} L ${getX(series.length - 1).toFixed(1)},${zeroY.toFixed(1)} Z`
          : '';

      const slotW = series.length > 1 ? plotW / (series.length - 1) : plotW;

      return (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700">
              Cumulative Revenue, Costs, Cash Flow &amp; Net Profit (PKR)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFinVarsPreset(FINANCIAL_VARS.map(v => v.key))}
                className="px-2 py-1 text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => setFinVarsPreset(DEFAULT_FINANCIAL_VARS)}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                <RotateCcw className="w-3 h-3" />
                Default
              </button>
              {selectedFinVars.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFinVarsPreset([])}
                  className="px-2 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-md"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Select / Deselect Variables Bar */}
          <div className="flex flex-wrap gap-1.5">
            {FINANCIAL_VARS.map(v => {
              const active = selectedFinVars.includes(v.key);
              return (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => toggleFinVar(v.key)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-lg border transition ${
                    active
                      ? 'bg-white text-slate-900 border-slate-300 shadow-2xs'
                      : 'bg-slate-50 text-slate-400 border-slate-200 hover:text-slate-600 hover:bg-white'
                  }`}
                >
                  <span
                    className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                      active ? 'border-transparent text-white' : 'border-slate-300 bg-white'
                    }`}
                    style={active ? { backgroundColor: v.color } : undefined}
                  >
                    {active && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </span>
                  <span>{v.label}</span>
                </button>
              );
            })}
          </div>

          {activeDefs.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center text-center bg-slate-50 rounded-xl border border-dashed border-slate-300 p-6">
              <TrendingUp className="w-7 h-7 text-slate-400 mb-2" />
              <div className="text-xs font-semibold text-slate-700">No Chart Variables Selected</div>
              <p className="text-[11px] text-slate-500 mt-1 mb-3">
                Select one or more variables above to plot cumulative trends.
              </p>
              <button
                type="button"
                onClick={() => setFinVarsPreset(DEFAULT_FINANCIAL_VARS)}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg"
              >
                Restore Default Variables
              </button>
            </div>
          ) : (
            <>
              {/* Active / Hovered Date Live Readout Strip */}
              {activePoint && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                  <span className="font-mono font-bold text-slate-700">
                    {hoveredIdx !== null ? 'As of' : 'Latest'} {activePoint.date}:
                  </span>
                  {activeDefs.map(v => {
                    const val = activePoint[v.key];
                    return (
                      <span key={v.key} className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                        <span className="w-2 h-2 rounded-xs" style={{ backgroundColor: v.color }} />
                        <span className="text-slate-600">{v.label}:</span>
                        <strong className={val < 0 ? 'text-rose-700' : 'text-slate-900'}>{fmtCurr(val)}</strong>
                      </span>
                    );
                  })}
                </div>
              )}

              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${W} ${H}`}
                  className="w-full h-60 select-none"
                  onMouseLeave={() => setHoveredIdx(null)}
                >
                  <defs>
                    <linearGradient id="dashAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={areaColor} stopOpacity="0.18" />
                      <stop offset="100%" stopColor={areaColor} stopOpacity="0.01" />
                    </linearGradient>
                  </defs>

                  {yTicks.map(t => {
                    const tickVal = minVal + span * t;
                    const y = padT + plotH - t * plotH;
                    const labelStr =
                      Math.abs(tickVal) >= 1000 ? `${Math.round(tickVal / 1000)}k` : `${Math.round(tickVal)}`;
                    return (
                      <g key={t}>
                        <line
                          x1={padL}
                          y1={y.toFixed(1)}
                          x2={W - padR}
                          y2={y.toFixed(1)}
                          stroke="#e2e8f0"
                          strokeDasharray="3,3"
                        />
                        <text
                          x={padL - 8}
                          y={(y + 4).toFixed(1)}
                          textAnchor="end"
                          fill="#64748b"
                          fontSize="10"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {labelStr}
                        </text>
                      </g>
                    );
                  })}

                  {/* Zero baseline when negative values exist */}
                  {minVal < 0 && maxVal > 0 && (
                    <line
                      x1={padL}
                      y1={zeroY.toFixed(1)}
                      x2={W - padR}
                      y2={zeroY.toFixed(1)}
                      stroke="#94a3b8"
                      strokeWidth="1.2"
                    />
                  )}

                  {areaPath && <path d={areaPath} fill="url(#dashAreaGrad)" />}

                  {series.length > 1 &&
                    activeDefs.map(v => {
                      const pts = series.map((s, i) => `${getX(i).toFixed(1)},${getY(s[v.key]).toFixed(1)}`).join(' ');
                      return (
                        <polyline
                          key={v.key}
                          fill="none"
                          stroke={v.color}
                          strokeWidth={v.strokeWidth || 2}
                          strokeDasharray={v.dashed ? '4,3' : undefined}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={pts}
                        />
                      );
                    })}

                  {/* Hover crosshair */}
                  {hoveredIdx !== null && series[hoveredIdx] && (
                    <line
                      x1={getX(hoveredIdx).toFixed(1)}
                      y1={padT}
                      x2={getX(hoveredIdx).toFixed(1)}
                      y2={padT + plotH}
                      stroke="#cbd5e1"
                      strokeWidth="1.2"
                      strokeDasharray="3,2"
                    />
                  )}

                  {series.map((s, i) => {
                    const cx = getX(i);
                    const isHov = hoveredIdx === i;
                    const hitX = series.length === 1 ? padL : Math.max(padL, cx - slotW / 2);
                    const hitW = series.length === 1 ? plotW : slotW;
                    const showDateLabel =
                      series.length <= 10 || i === 0 || i === series.length - 1 || i % Math.ceil(series.length / 8) === 0;
                    return (
                      <g key={s.date}>
                        {activeDefs.map(v => (
                          <circle
                            key={v.key}
                            cx={cx.toFixed(1)}
                            cy={getY(s[v.key]).toFixed(1)}
                            r={isHov ? 5 : v.key === 'netProfit' ? 4 : 3.2}
                            fill={v.color}
                            stroke="#ffffff"
                            strokeWidth="1.5"
                          >
                            <title>{`${s.date} · ${v.label}: ${fmtCurr(s[v.key])}`}</title>
                          </circle>
                        ))}
                        {showDateLabel && (
                          <text
                            x={cx.toFixed(1)}
                            y={H - 10}
                            textAnchor="middle"
                            fill={isHov ? '#0f172a' : '#475569'}
                            fontWeight={isHov ? '700' : '400'}
                            fontSize="10"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {s.date.slice(5)}
                          </text>
                        )}
                        <rect
                          x={hitX.toFixed(1)}
                          y={padT}
                          width={hitW.toFixed(1)}
                          height={plotH}
                          fill="transparent"
                          onMouseEnter={() => setHoveredIdx(i)}
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>
            </>
          )}
        </div>
      );
    }

    if (chartMode === 'production') {
      const items = state.finishedGoods.slice(0, 7);
      if (items.length === 0) {
        return (
          <div className="h-56 flex flex-col items-center justify-center text-center bg-slate-50 rounded-xl border border-dashed border-slate-300 p-6">
            <PackageOpen className="w-8 h-8 text-slate-400 mb-2" />
            <div className="text-sm font-semibold text-slate-700">No Finished Castings Recorded Yet</div>
            <p className="text-xs text-slate-500 mt-1">
              Record a production batch to visualize finished casting output &amp; net weights here.
            </p>
          </div>
        );
      }
      const maxQty = Math.max(100, ...items.map(i => Number(i.qty) || 0));
      const W = 680;
      const H = 230;
      const padL = 54;
      const padR = 20;
      const padT = 22;
      const padB = 42;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      const barSlot = items.length > 0 ? plotW / items.length : plotW;
      const barW = Math.min(48, barSlot * 0.56);

      return (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
            <span className="font-semibold text-slate-700">
              Live Finished Castings Output &amp; Stock by Item (Pieces &amp; Net Weight)
            </span>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              Total Ready: {fmtNum(items.reduce((s, i) => s + Number(i.qty), 0))} pcs ({fmtNum(fgTotalKg, 1)} kg)
            </span>
          </div>
          <div className="w-full overflow-x-auto">
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56 select-none">
              {[0, 0.25, 0.5, 0.75, 1].map(t => {
                const y = padT + plotH - t * plotH;
                return (
                  <g key={t}>
                    <line
                      x1={padL}
                      y1={y.toFixed(1)}
                      x2={W - padR}
                      y2={y.toFixed(1)}
                      stroke="#e2e8f0"
                      strokeDasharray="3,3"
                    />
                    <text
                      x={padL - 8}
                      y={(y + 4).toFixed(1)}
                      textAnchor="end"
                      fill="#64748b"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {Math.round(maxQty * t)}
                    </text>
                  </g>
                );
              })}

              {items.map((it, idx) => {
                const qty = Number(it.qty) || 0;
                const barH = (qty / maxQty) * plotH;
                const x = padL + idx * barSlot + (barSlot - barW) / 2;
                const y = padT + plotH - barH;
                const wt = (qty * Number(it.unitWeightKg || 0)).toFixed(0);
                return (
                  <g key={it.id}>
                    <rect x={x.toFixed(1)} y={y.toFixed(1)} width={barW.toFixed(1)} height={barH.toFixed(1)} rx="5" fill="#2d496a">
                      <title>{`${it.itemName}: ${fmtNum(qty)} pcs (${wt} kg)`}</title>
                    </rect>
                    <text
                      x={(x + barW / 2).toFixed(1)}
                      y={Math.max(12, y - 5).toFixed(1)}
                      textAnchor="middle"
                      fill="#1e293b"
                      fontSize="10"
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {fmtNum(qty)}
                    </text>
                    <text
                      x={(x + barW / 2).toFixed(1)}
                      y={H - 22}
                      textAnchor="middle"
                      fill="#334155"
                      fontSize="10"
                      fontWeight="600"
                    >
                      {it.itemName.slice(0, 11)}
                    </text>
                    <text
                      x={(x + barW / 2).toFixed(1)}
                      y={H - 9}
                      textAnchor="middle"
                      fill="#64748b"
                      fontSize="9"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {wt} kg
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      );
    }

    const allMassRows: Array<{ key: MassVarKey; label: string; val: number; color: string }> = [
      { key: 'partyRaw', label: 'Party Silver Pool (Custody)', val: partySilverKg, color: '#4f46e5' },
      { key: 'ownRaw', label: 'Own Silver Pool (Company)', val: ownSilverKg, color: '#059669' },
      { key: 'fgStock', label: 'Finished Castings Net Wt', val: fgTotalKg, color: '#2d496a' },
      { key: 'wastage', label: 'Cumulative Melting Wastage', val: totalWastageProd, color: '#d97706' },
      { key: 'melted', label: 'Cumulative Raw Melted', val: totalRawProd, color: '#0284c7' },
      { key: 'dispatched', label: 'Net Dispatched Weight', val: Math.max(0, totalDispatchedKg), color: '#7c3aed' }
    ];
    const rows = allMassRows.filter(r => selectedMassVars.includes(r.key));
    const maxKg = Math.max(100, ...rows.map(r => r.val));
    return (
      <div className="space-y-3.5 py-1">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-700">Foundry Metal Mass-Balance Distribution (KG)</span>
          <span className="font-mono tabular-nums text-[11px] text-slate-500">
            In-House + Wastage: {fmtNum(partySilverKg + ownSilverKg + fgTotalKg + totalWastageProd, 1)} kg
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {allMassRows.map(v => {
            const active = selectedMassVars.includes(v.key);
            return (
              <button
                key={v.key}
                type="button"
                onClick={() => toggleMassVar(v.key)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-lg border transition ${
                  active
                    ? 'bg-white text-slate-900 border-slate-300 shadow-2xs'
                    : 'bg-slate-50 text-slate-400 border-slate-200 hover:text-slate-600 hover:bg-white'
                }`}
              >
                <span
                  className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                    active ? 'border-transparent text-white' : 'border-slate-300 bg-white'
                  }`}
                  style={active ? { backgroundColor: v.color } : undefined}
                >
                  {active && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                </span>
                <span>{v.label}</span>
              </button>
            );
          })}
        </div>
        {rows.length === 0 ? (
          <div className="h-40 flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-300">
            Select at least one mass-balance variable above to display bars.
          </div>
        ) : (
          rows.map(r => {
            const pct = Math.max(2, (r.val / maxKg) * 100);
            return (
              <div key={r.label}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium text-slate-700">{r.label}</span>
                  <span className="font-mono tabular-nums font-bold text-slate-900">{fmtNum(r.val, 2)} kg</span>
                </div>
                <div className="w-full h-4 bg-slate-100 rounded-lg overflow-hidden border border-slate-200/70">
                  <div
                    className="h-full rounded-lg transition-all duration-300"
                    style={{ width: `${pct.toFixed(1)}%`, backgroundColor: r.color }}
                  />
                </div>
              </div>
            );
          })
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {blankWorkspace && (
        <div className="bg-slatebrand-900 text-white rounded-xl p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-sky-300">Clean Workspace Active · Ready for Real Base Data</div>
            <h2 className="text-base font-bold">Start Building Your Real Foundry Records</h2>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {onOpenWizard && (
              <button
                type="button"
                onClick={onOpenWizard}
                className="px-4 py-2 text-xs font-semibold bg-emerald-500 text-white hover:bg-emerald-600 rounded-lg shadow-xs whitespace-nowrap"
              >
                Launch Setup Wizard
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('configurations', 'accounts')}
              className="px-3.5 py-2 text-xs font-semibold bg-sky-500 text-white hover:bg-sky-600 rounded-lg shadow-xs whitespace-nowrap"
            >
              1. Setup Accounts &amp; Parties
            </button>
            <button
              type="button"
              onClick={() => onNavigate('raw_materials')}
              className="px-3.5 py-2 text-xs font-semibold bg-white/10 text-white hover:bg-white/20 rounded-lg whitespace-nowrap"
            >
              2. Add Material Pools
            </button>
            <button
              type="button"
              onClick={() => onNavigate('finished_goods')}
              className="px-3.5 py-2 text-xs font-semibold bg-white/10 text-white hover:bg-white/20 rounded-lg whitespace-nowrap"
            >
              3. Add Casting Items
            </button>
          </div>
        </div>
      )}

      {pendingConsumptionFlags.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5 text-xs text-amber-950">
            <span className="p-1.5 rounded-lg bg-amber-200/80 text-amber-800 shrink-0">
              <Sliders className="w-4 h-4" />
            </span>
            <span>
              <strong>{pendingConsumptionFlags.length} Consumption Rate Flag(s)</strong> pending review from Tank Dip-Stick
              Physical Reconciliation.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('configurations', 'standards')}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-xs whitespace-nowrap"
          >
            Review Flags in Live Consumption
          </button>
        </div>
      )}

      {/* Top Financial KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Cash &amp; Bank Liquidity</span>
            <span className="p-1.5 rounded-lg bg-slatebrand-50 text-slatebrand-700">
              <Landmark className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 text-xl font-bold text-slate-900 font-mono tabular-nums">{fmtCurr(fin.totalCashBank)}</div>
          <div className="mt-1 text-xs text-slate-500">{state.accounts.length} active cash/bank accounts</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Operating Revenue</span>
            <span className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 text-xl font-bold text-slate-900 font-mono tabular-nums">{fmtCurr(fin.totalRevenue)}</div>
          <div className="mt-1 text-xs text-slate-500">
            Job-Work: <span className="font-mono tabular-nums font-semibold text-slate-700">{fmtCurr(fin.jobWorkRevenue)}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Manufacturing COGS</span>
            <span className="p-1.5 rounded-lg bg-amber-50 text-amber-700">
              <Layers className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 text-xl font-bold text-slate-900 font-mono tabular-nums">{fmtCurr(fin.totalCOGS)}</div>
          <div className="mt-1 text-xs text-slate-500">
            Gross Profit: <span className="font-mono tabular-nums font-semibold text-emerald-700">{fmtCurr(fin.grossProfit)}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Period Net Profit</span>
            <span
              className={`p-1.5 rounded-lg ${
                fin.netProfit >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
              }`}
            >
              <PieChart className="w-4 h-4" />
            </span>
          </div>
          <div
            className={`mt-2 text-xl font-bold font-mono tabular-nums ${
              fin.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {fmtCurr(fin.netProfit)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {state.productions.length} batches · {state.sales.length} dispatches
          </div>
        </div>
      </div>

      {/* Customer Receivables & Vendor Payables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Customer Receivables &amp; Collections</h2>
              <p className="text-xs text-slate-500">{state.customers.length} Active Customer Ledgers</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('receipts')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slatebrand-700 bg-slatebrand-50 hover:bg-slatebrand-100 rounded-lg border border-slatebrand-200 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Record Receipt
            </button>
          </div>
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-slatebrand-600 transition-all duration-300" style={{ width: `${recvPaidRatio.toFixed(1)}%` }} />
          </div>
          <div className="grid grid-cols-2 gap-4 pt-1">
            <div>
              <div className="text-xs font-semibold text-slate-500">Receivable Balance</div>
              <div className="mt-0.5 text-lg font-bold text-slatebrand-800 font-mono tabular-nums">
                {fmtCurr(fin.totalReceivables)}
              </div>
            </div>
            <div className="border-l border-slate-200 pl-4">
              <div className="text-xs font-semibold text-slate-500">Total Collected</div>
              <div className="mt-0.5 text-lg font-bold text-emerald-700 font-mono tabular-nums">{fmtCurr(totalReceipts)}</div>
            </div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Vendor Payables &amp; Settlements</h2>
              <p className="text-xs text-slate-500">{state.vendors.length} Active Vendor Ledgers</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('payments')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg border border-amber-200 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Record Payment
            </button>
          </div>
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-amber-500 transition-all duration-300" style={{ width: `${paySettledRatio.toFixed(1)}%` }} />
          </div>
          <div className="grid grid-cols-2 gap-4 pt-1">
            <div>
              <div className="text-xs font-semibold text-slate-500">Payable Balance Due</div>
              <div className="mt-0.5 text-lg font-bold text-amber-700 font-mono tabular-nums">{fmtCurr(fin.totalPayables)}</div>
            </div>
            <div className="border-l border-slate-200 pl-4">
              <div className="text-xs font-semibold text-slate-500">Paid to Vendors</div>
              <div className="mt-0.5 text-lg font-bold text-slate-800 font-mono tabular-nums">
                {fmtCurr(totalVendorPayments)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Analytics & Yield Efficiency Panel */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setChartMode('financial')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                chartMode === 'financial'
                  ? 'bg-slatebrand-700 text-white shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              Cash Flow, Costs &amp; Net Profit
            </button>
            <button
              type="button"
              onClick={() => setChartMode('production')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                chartMode === 'production'
                  ? 'bg-slatebrand-700 text-white shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              Production &amp; Yield
            </button>
            <button
              type="button"
              onClick={() => setChartMode('mass_balance')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                chartMode === 'mass_balance'
                  ? 'bg-slatebrand-700 text-white shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              Metal Mass Balance
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('production')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Record Production
            </button>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg whitespace-nowrap"
            >
              <Scale className="w-3.5 h-3.5 text-emerald-600" /> New Sale
            </button>
            <button
              type="button"
              onClick={() => onNavigate('purchases')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg whitespace-nowrap"
            >
              <PackagePlus className="w-3.5 h-3.5 text-slatebrand-600" /> Purchase / Inward
            </button>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border rounded-lg whitespace-nowrap ${
                openAudits.length > 0
                  ? 'text-rose-700 border-rose-300 bg-rose-50 hover:bg-rose-100'
                  : 'text-slate-700 border-slate-300 bg-white hover:bg-slate-100'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" /> Audit Gate ({openAudits.length})
            </button>
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8">{renderChart()}</div>

          <div className="lg:col-span-4 lg:border-l lg:border-slate-200 lg:pl-6 space-y-5">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                <span className="text-slate-700">Gross Profit Margin</span>
                <span
                  className={`font-mono tabular-nums ${
                    fin.totalRevenue > 0 && fin.grossProfit / fin.totalRevenue >= 0.25
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {fin.totalRevenue > 0 ? ((fin.grossProfit / fin.totalRevenue) * 100).toFixed(1) : '0.0'}%
                </span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-300"
                  style={{
                    width: `${Math.max(
                      0,
                      Math.min(100, fin.totalRevenue > 0 ? (fin.grossProfit / fin.totalRevenue) * 100 : 0)
                    )}%`
                  }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-slate-500 mt-1.5 font-mono tabular-nums">
                <span>COGS: {fmtCurr(fin.totalCOGS)}</span>
                <span>Gross: {fmtCurr(fin.grossProfit)}</span>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200">
              <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                <span className="text-slate-700">Casting Yield Efficiency</span>
                <span className="font-mono tabular-nums text-slatebrand-700">
                  {totalRawProd > 0 ? (100 - avgWastagePct).toFixed(2) : '0.00'}% · Target ≥ 94%
                </span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${avgWastagePct <= 6 ? 'bg-slatebrand-600' : 'bg-rose-500'}`}
                  style={{
                    width: `${totalRawProd > 0 ? Math.max(0, Math.min(100, 100 - avgWastagePct)) : 0}%`
                  }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-slate-500 mt-1.5 font-mono tabular-nums">
                <span>Melted: {fmtNum(totalRawProd, 1)} kg</span>
                <span>Wastage: {avgWastagePct.toFixed(2)}%</span>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200">
              <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                <span className="text-slate-700">Collection Efficiency</span>
                <span className="font-mono tabular-nums text-slate-800">{recvPaidRatio.toFixed(1)}%</span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div className="h-full bg-indigo-600 transition-all duration-300" style={{ width: `${recvPaidRatio.toFixed(1)}%` }} />
              </div>
              <div className="flex justify-between text-[11px] text-slate-500 mt-1.5 font-mono tabular-nums">
                <span>Collected: {fmtCurr(totalReceipts)}</span>
                <span>Due: {fmtCurr(fin.totalReceivables)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Two-Column Audit Queue & Material Pools */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <h3 className="text-xs font-bold text-slate-700">Audit &amp; Variance Gate Queue</h3>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-xs font-semibold text-slatebrand-700 hover:underline whitespace-nowrap"
            >
              Open Gate →
            </button>
          </div>
          {state.audits.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">No dual-scale variance flags in queue.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {state.audits.map(a => (
                <div key={a.id} className="px-4 py-3 flex items-start justify-between gap-3 hover:bg-slate-50/70 transition">
                  <div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-slatebrand-700">{a.id}</span>
                      <span className="text-slate-300">·</span>
                      <span className="font-semibold text-slate-900">
                        {a.partyName} — {a.itemName}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Book: {a.bookWeightKg} kg · Scale: {a.customerScaleWeightKg} kg · {a.reasonCode}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`font-mono text-xs font-bold tabular-nums ${
                        a.varianceKg < 0 ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      {a.varianceKg > 0 ? '+' : ''}
                      {a.varianceKg} kg
                    </span>
                    <div
                      className={`text-[11px] font-semibold mt-0.5 ${
                        a.status === 'Open Investigation'
                          ? 'text-rose-700'
                          : a.status === 'Approved'
                            ? 'text-emerald-700'
                            : 'text-slate-600'
                      }`}
                    >
                      {a.status}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <h3 className="text-xs font-bold text-slate-700">Raw Material &amp; Consumables Stock</h3>
            <button
              type="button"
              onClick={() => onNavigate('raw_materials')}
              className="text-xs font-semibold text-slatebrand-700 hover:underline whitespace-nowrap"
            >
              Full Inventory →
            </button>
          </div>
          {state.rawMaterials.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No raw material or consumable pools defined yet.{' '}
              <button
                type="button"
                onClick={() => onNavigate('raw_materials')}
                className="text-slatebrand-700 font-semibold hover:underline"
              >
                Add pools →
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Material</th>
                    <th className="px-4 py-2.5 font-semibold">Ownership / Party</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Book Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.rawMaterials.map(rm => (
                    <tr key={rm.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{rm.name}</td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {rm.ownershipType === 'Party Material' ? `Party · ${rm.partyName}` : 'Own Stock'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-800">
                        {fmtNum(rm.qty, rm.unit === 'KG' ? 1 : 2)} {rm.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
