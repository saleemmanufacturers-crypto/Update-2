import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Check,
  CheckCircle2,
  Landmark,
  Layers,
  Package,
  Pencil,
  Plus,
  ShoppingBag,
  Trash2,
  Users,
  Wrench,
  X
} from 'lucide-react';
import { NumericInput } from './SharedUI';
import {
  getAccountUsageSummary,
  getConsumableMasters,
  getCustomerUsageSummary,
  getDefaultStandard,
  getEmployeeUsageSummary,
  getItemUsageSummary,
  getMaterialUsageSummary,
  getRawMaterialMasters,
  getRawMaterialUsageSummary,
  getStandardById,
  getStandardUsageSummary,
  getStockPoolCatalogOptions,
  getVendorUsageSummary,
  isConsumablePool
} from '../engine';
import type {
  AssetCategory,
  AssetStatus,
  ERPState,
  MaterialStandard,
  OwnershipType,
  ToastType
} from '../types';
import { fmtCurr, fmtNum, fmtRate, nextId } from '../utils';

interface SetupWizardProps {
  state: ERPState;
  setState: React.Dispatch<React.SetStateAction<ERPState>>;
  onNotify: (msg: string, type?: ToastType) => void;
  onConfirmAction: (opts: { title: string; message: string; okLabel?: string; onConfirm: () => void }) => void;
  onOpenStandardEditor: (mode: 'edit' | 'new', std?: Partial<MaterialStandard>) => void;
  onFinish: () => void;
}

const WIZARD_STEPS = [
  { id: 1, title: 'Materials, Consumables & Standards', short: 'Material' },
  { id: 2, title: 'Finished Good Item Master & Piece Rate', short: 'Item Master' },
  { id: 3, title: 'Trading Items (Buy & Sell)', short: 'Trading Items' },
  { id: 4, title: 'Opening Stock Pile (Raw, Consumables & Finished Goods)', short: 'Stock Pile' },
  { id: 5, title: 'Cash Tills & Bank Accounts', short: 'Cash & Banks' },
  { id: 6, title: 'Customers & Vendors', short: 'Customers & Vendors' },
  { id: 7, title: 'Staff Wages & Fixed Assets', short: 'Staff & Assets' },
  { id: 8, title: 'Review & Launch', short: 'Review' }
] as const;

export const SetupWizard: React.FC<SetupWizardProps> = ({
  state,
  setState,
  onNotify,
  onConfirmAction,
  onOpenStandardEditor,
  onFinish
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const [step, setStep] = useState<number>(1);

  // Step 1: Materials & Consumables
  const [matName, setMatName] = useState('');
  const [matUnit, setMatUnit] = useState<'KG' | 'Pcs'>('KG');
  const [consName, setConsName] = useState('');
  const [consUnit, setConsUnit] = useState<'Ltr' | 'KG' | 'Pcs'>('Ltr');

  const rawMaterialMasters = useMemo(() => getRawMaterialMasters(state), [state.materials]);
  const consumableMasters = useMemo(() => getConsumableMasters(state), [state.materials]);

  // Derived pool / item slices
  const wizardRawPools = useMemo(
    () => (state.rawMaterials || []).filter(rm => !isConsumablePool(state, rm)),
    [state]
  );
  const wizardConsumablePools = useMemo(
    () => (state.rawMaterials || []).filter(rm => isConsumablePool(state, rm)),
    [state]
  );
  const manufacturedItems = useMemo(
    () => (state.items || []).filter(it => it.category !== 'Trading Item'),
    [state.items]
  );
  const tradingItems = useMemo(
    () => (state.items || []).filter(it => it.category === 'Trading Item'),
    [state.items]
  );

  // Step 2: Item Master (Manufactured / Finished Goods + Piece Rate)
  const [itemName, setItemName] = useState('');
  const [itemWeight, setItemWeight] = useState(0.5);
  const [itemOwnership, setItemOwnership] = useState<OwnershipType>('Party Material');
  const [itemScope, setItemScope] = useState<'Specific Customer' | 'Any Customer'>('Any Customer');
  const [itemParty, setItemParty] = useState(state.customers[0]?.name || '');
  const [itemStdId, setItemStdId] = useState(() => (state.standards.length > 0 ? getDefaultStandard(state).id : ''));
  const [itemRawId, setItemRawId] = useState('');
  const [itemRateBasis, setItemRateBasis] = useState<'Per Pc' | 'Per KG'>('Per Pc');
  const [itemJobRate, setItemJobRate] = useState(120);
  const [itemOwnRate, setItemOwnRate] = useState(500);
  const [itemPieceRate, setItemPieceRate] = useState(12);
  const [itemEmpId, setItemEmpId] = useState('');
  const [itemMachine, setItemMachine] = useState('');

  // Step 3: Trading Items (Buy & Sell without manufacturing)
  const [trdName, setTrdName] = useState('');
  const [trdUnit, setTrdUnit] = useState('Pcs');
  const [trdPurchaseRate, setTrdPurchaseRate] = useState(0);
  const [trdSaleRate, setTrdSaleRate] = useState(0);
  const [trdWeightKg, setTrdWeightKg] = useState(0);

  // Step 4A: Base Raw Material Stock Pools (with Opening Date)
  const [rmOpeningDate, setRmOpeningDate] = useState(today);
  const [rmCatalogKey, setRmCatalogKey] = useState('');
  const [rmName, setRmName] = useState('');
  const [rmMaterialId, setRmMaterialId] = useState('');
  const [rmStdId, setRmStdId] = useState(() => (state.standards.length > 0 ? getDefaultStandard(state).id : ''));
  const [rmOwnership, setRmOwnership] = useState<OwnershipType>('Own Material');
  const [rmParty, setRmParty] = useState('Internal');
  const [rmCustomParty, setRmCustomParty] = useState('');
  const [rmQty, setRmQty] = useState(0);
  const [rmUnit, setRmUnit] = useState<'KG' | 'Pcs'>('KG');
  const [rmRate, setRmRate] = useState(0);

  // Step 4B: Process Consumables & Tooling Stock Pools (with Opening Date)
  const [conPoolOpeningDate, setConPoolOpeningDate] = useState(today);
  const [conPoolCatalogKey, setConPoolCatalogKey] = useState('');
  const [conPoolName, setConPoolName] = useState('');
  const [conPoolMaterialId, setConPoolMaterialId] = useState('');
  const [conPoolStdId, setConPoolStdId] = useState('');
  const [conPoolQty, setConPoolQty] = useState(0);
  const [conPoolUnit, setConPoolUnit] = useState<'Ltr' | 'KG' | 'Pcs'>('Ltr');
  const [conPoolRate, setConPoolRate] = useState(0);

  // Step 4C: Opening Stock of Finished Goods & Trading Items (with Opening Date)
  const [fgOpeningDate, setFgOpeningDate] = useState(today);
  const [fgItemCode, setFgItemCode] = useState(() => state.items[0]?.code || '');
  const [fgOwnership, setFgOwnership] = useState<OwnershipType>('Own Material');
  const [fgParty, setFgParty] = useState('Internal');
  const [fgCustomParty, setFgCustomParty] = useState('');
  const [fgQty, setFgQty] = useState(0);

  const stockPoolCatalog = useMemo(() => getStockPoolCatalogOptions(state), [state]);
  const rawMaterialCatalog = useMemo(
    () =>
      stockPoolCatalog.filter(
        o => o.group === 'Base Materials' || (o.group === 'Existing Pools' && o.category !== 'Consumables')
      ),
    [stockPoolCatalog]
  );
  const consumableCatalog = useMemo(
    () =>
      stockPoolCatalog.filter(
        o => o.group === 'Consumables & Supplies' || (o.group === 'Existing Pools' && o.category === 'Consumables')
      ),
    [stockPoolCatalog]
  );

  // Step 5: Cash & Banks
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<'Cash' | 'Bank'>('Bank');
  const [accNo, setAccNo] = useState('');
  const [accOpening, setAccOpening] = useState(0);

  // Step 6: Customers & Vendors
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custCity, setCustCity] = useState('Gujrat');
  const [custOpening, setCustOpening] = useState(0);

  const [vendName, setVendName] = useState('');
  const [vendCat, setVendCat] = useState('Raw Material');
  const [vendPhone, setVendPhone] = useState('');
  const [vendOpening, setVendOpening] = useState(0);

  // Step 7: Staff (Daily Wage & Monthly Salary only) & Fixed Assets
  const [empName, setEmpName] = useState('');
  const [empRole, setEmpRole] = useState('Die-Casting Operator');
  const [empMachine, setEmpMachine] = useState('');
  const [empWageType, setEmpWageType] = useState<'Daily Wage' | 'Monthly Salary' | 'Piece-Rate'>('Daily Wage');
  const [empRate, setEmpRate] = useState(1200);
  const [empLoan, setEmpLoan] = useState(0);

  const [assetName, setAssetName] = useState('');
  const [assetCat, setAssetCat] = useState<AssetCategory | string>('Machinery & Equipment');
  const [assetLocation, setAssetLocation] = useState('Casting Bay 1');
  const [assetValue, setAssetValue] = useState('');
  const [assetSerial, setAssetSerial] = useState('');
  const [assetStatus, setAssetStatus] = useState<AssetStatus>('Active');

  const sortedRawPools = useMemo(() => {
    return [...wizardRawPools].sort((a, b) => {
      const aKg = a.unit === 'KG' ? 0 : 1;
      const bKg = b.unit === 'KG' ? 0 : 1;
      if (aKg !== bKg) return aKg - bKg;
      return a.name.localeCompare(b.name);
    });
  }, [wizardRawPools]);

  const machineOptions = useMemo(() => {
    const set = new Set<string>();
    (state.assets || []).forEach(a => {
      if (a.name && a.status !== 'Retired' && (a.category === 'Machinery & Equipment' || a.category === 'Tools & Fixtures')) {
        set.add(a.name);
      }
    });
    state.employees.forEach(e => {
      if (e.machine) set.add(e.machine);
    });
    return Array.from(set);
  }, [state.assets, state.employees]);

  useEffect(() => {
    if (state.standards.length === 0) {
      if (rmStdId) setRmStdId('');
      if (itemStdId) setItemStdId('');
    } else {
      const defId = getDefaultStandard(state).id;
      if (rmStdId && !state.standards.some(s => s.id === rmStdId)) setRmStdId(defId);
      if (!itemStdId || !state.standards.some(s => s.id === itemStdId)) setItemStdId(defId);
    }
  }, [state, rmStdId, itemStdId]);

  useEffect(() => {
    if (rmOwnership === 'Party Material' && state.customers.length > 0 && (!rmParty || rmParty === 'Internal' || !state.customers.some(c => c.name === rmParty))) {
      setRmParty(state.customers[0].name);
    }
  }, [rmOwnership, rmParty, state.customers]);

  useEffect(() => {
    if (itemParty && !state.customers.some(c => c.name === itemParty)) {
      setItemParty(state.customers[0]?.name || '');
    } else if (!itemParty && state.customers.length > 0) {
      setItemParty(state.customers[0].name);
    }
  }, [itemParty, state.customers]);

  useEffect(() => {
    if (itemRawId && !wizardRawPools.some(r => r.id === itemRawId)) {
      setItemRawId('');
    }
  }, [itemRawId, wizardRawPools]);

  useEffect(() => {
    if (fgItemCode && !state.items.some(i => i.code === fgItemCode)) {
      setFgItemCode(state.items[0]?.code || '');
    } else if (!fgItemCode && state.items.length > 0) {
      setFgItemCode(state.items[0].code);
    }
  }, [fgItemCode, state.items]);

  const selectedFgItem = state.items.find(i => i.code === fgItemCode) || null;
  const isFgTrading = selectedFgItem?.category === 'Trading Item';

  useEffect(() => {
    if (isFgTrading && fgOwnership !== 'Own Material') {
      setFgOwnership('Own Material');
      setFgParty('Internal');
    }
  }, [isFgTrading, fgOwnership]);

  const stepCompleteMap: Record<number, boolean> = {
    1: rawMaterialMasters.length > 0 && state.standards.length > 0,
    2: manufacturedItems.length > 0,
    3: tradingItems.length > 0,
    4: wizardRawPools.length > 0 || wizardConsumablePools.length > 0 || state.finishedGoods.length > 0,
    5: state.accounts.length > 0,
    6: state.customers.length > 0 || state.vendors.length > 0,
    7: state.employees.length > 0 || (state.assets || []).length > 0,
    8: false
  };

  // Totals for Review & Stock Pile summaries
  const totalOpeningCashBank = state.accounts.reduce((s, a) => s + (Number(a.openingBalance) || 0), 0);
  const totalCustomerOpening = state.customers.reduce((s, c) => s + (Number(c.openingBalance) || 0), 0);
  const totalVendorOpening = state.vendors.reduce((s, v) => s + (Number(v.openingBalance) || 0), 0);
  const totalRawKg = wizardRawPools.filter(r => r.unit === 'KG').reduce((s, r) => s + (Number(r.qty) || 0), 0);
  const totalRawPcs = wizardRawPools.filter(r => r.unit === 'Pcs').reduce((s, r) => s + (Number(r.qty) || 0), 0);
  const totalConsLtr = wizardConsumablePools.filter(r => r.unit === 'Ltr').reduce((s, r) => s + (Number(r.qty) || 0), 0);
  const totalConsPcs = wizardConsumablePools.filter(r => r.unit === 'Pcs').reduce((s, r) => s + (Number(r.qty) || 0), 0);
  const totalConsKg = wizardConsumablePools.filter(r => r.unit === 'KG').reduce((s, r) => s + (Number(r.qty) || 0), 0);
  const totalFgPcs = (state.finishedGoods || []).reduce((s, f) => s + (Number(f.qty) || 0), 0);
  const totalFgKg = (state.finishedGoods || []).reduce((s, f) => s + (Number(f.qty) || 0) * (Number(f.unitWeightKg) || 0), 0);
  const totalAssetValue = (state.assets || []).reduce((s, a) => s + (Number(a.purchaseValue) || 0), 0);

  return (
    <div className="space-y-6">
      {/* Wizard Top Header */}
      <div className="bg-white rounded-xl border border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-slate-500">
            Step {String(step).padStart(2, '0')} of {String(WIZARD_STEPS.length).padStart(2, '0')} · Changes save automatically
          </div>
          <h2 className="text-lg font-bold text-slate-900 mt-0.5">Fresh Business Setup Wizard</h2>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onFinish}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit Wizard</span>
          </button>
        </div>
      </div>

      {/* Horizontal Step Rail */}
      <div className="bg-white rounded-xl border border-slate-200 p-2 overflow-x-auto">
        <div className="flex items-center gap-1.5 min-w-max">
          {WIZARD_STEPS.map(s => {
            const active = step === s.id;
            const done = stepCompleteMap[s.id];
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slatebrand-700 text-white'
                    : done
                      ? 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100 border border-emerald-200'
                      : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-md flex items-center justify-center text-[11px] font-mono tabular-nums font-bold ${
                    active
                      ? 'bg-white/20 text-white'
                      : done
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {done && !active ? <Check className="w-3 h-3 stroke-[3]" /> : s.id}
                </span>
                <span>{s.short}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* STEP 1: MATERIAL (RAW MATERIALS, CONSUMABLES & STANDARDS) */}
      {step === 1 && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">01A. Base Raw Materials</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Add primary production metals or sheets (e.g. Silver / Aluminum Alloy, Steel Sheet CRCA, Brass).
                </p>
              </div>
              <form
                onSubmit={e => {
                  e.preventDefault();
                  const clean = matName.trim();
                  if (!clean) return;
                  if (state.materials.some(m => m.name.toLowerCase() === clean.toLowerCase())) {
                    onNotify(`Material "${clean}" already exists.`, 'error');
                    return;
                  }
                  const matId = nextId('MAT', rawMaterialMasters);
                  const nowDate = new Date().toISOString().slice(0, 10);
                  const nowTs = new Date().toISOString().slice(0, 16).replace('T', ' ');
                  setState(prev => ({
                    ...prev,
                    materials: [...prev.materials, { id: matId, name: clean, kind: 'Raw Material', unit: matUnit }],
                    materialHistory: [
                      {
                        id: nextId('MH', prev.materialHistory),
                        date: nowDate,
                        timestamp: nowTs,
                        materialId: matId,
                        materialName: clean,
                        eventType: 'Raw Material Added',
                        standardId: '',
                        details: `Added base raw material ${clean} (${matId}, ${matUnit})`
                      },
                      ...prev.materialHistory
                    ]
                  }));
                  onNotify(`Raw material "${clean}" (${matId}) added.`, 'success');
                  setMatName('');
                }}
                className="flex flex-wrap gap-3 items-end"
              >
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Raw Material Name *</label>
                  <input
                    type="text"
                    value={matName}
                    onChange={e => setMatName(e.target.value)}
                    placeholder="e.g. Silver (Aluminum Alloy)"
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="w-24">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
                  <select
                    value={matUnit}
                    onChange={e => setMatUnit(e.target.value as 'KG' | 'Pcs')}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="KG">KG</option>
                    <option value="Pcs">Pcs</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Raw Material</span>
                </button>
              </form>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">01B. Process Consumables</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Add consumables (Furnace Oil, Lube Oil, Crucibles, Flux) to link with base materials in Standards.
                </p>
              </div>
              <form
                onSubmit={e => {
                  e.preventDefault();
                  const clean = consName.trim();
                  if (!clean) return;
                  if (state.materials.some(m => m.name.toLowerCase() === clean.toLowerCase())) {
                    onNotify(`"${clean}" already exists.`, 'error');
                    return;
                  }
                  const conId = nextId('CON', consumableMasters);
                  const nowDate = new Date().toISOString().slice(0, 10);
                  const nowTs = new Date().toISOString().slice(0, 16).replace('T', ' ');
                  setState(prev => ({
                    ...prev,
                    materials: [...prev.materials, { id: conId, name: clean, kind: 'Consumable', unit: consUnit }],
                    materialHistory: [
                      {
                        id: nextId('MH', prev.materialHistory),
                        date: nowDate,
                        timestamp: nowTs,
                        materialId: conId,
                        materialName: clean,
                        eventType: 'Consumable Added',
                        standardId: '',
                        details: `Added consumable ${clean} (${conId}, ${consUnit})`
                      },
                      ...prev.materialHistory
                    ]
                  }));
                  onNotify(`Consumable "${clean}" (${conId}) added.`, 'success');
                  setConsName('');
                }}
                className="flex flex-wrap gap-3 items-end"
              >
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Consumable Name *</label>
                  <input
                    type="text"
                    value={consName}
                    onChange={e => setConsName(e.target.value)}
                    placeholder="e.g. Furnace Oil, Crucible Pot, Flux"
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="w-24">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
                  <select
                    value={consUnit}
                    onChange={e => setConsUnit(e.target.value as 'Ltr' | 'KG' | 'Pcs')}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Ltr">Ltr</option>
                    <option value="KG">KG</option>
                    <option value="Pcs">Pcs</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Consumable</span>
                </button>
              </form>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Base Raw Materials Table */}
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <span className="font-bold text-sm text-slate-900">
                  Base Raw Materials ({rawMaterialMasters.length})
                </span>
                <button
                  type="button"
                  onClick={() => onOpenStandardEditor('new')}
                  disabled={rawMaterialMasters.length === 0}
                  className="text-xs font-semibold text-slatebrand-700 hover:underline disabled:opacity-40"
                >
                  + Add Standard
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">ID</th>
                      <th className="px-4 py-2.5 font-semibold">Raw Material</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rawMaterialMasters.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-4 py-8 text-center text-slate-400">
                          No base raw materials added yet.
                        </td>
                      </tr>
                    ) : (
                      rawMaterialMasters.map(mat => {
                        const usage = getMaterialUsageSummary(state, mat);
                        return (
                          <tr key={mat.id} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-mono font-bold text-slatebrand-700">{mat.id}</td>
                            <td className="px-4 py-2.5">
                              <span className="font-semibold text-slate-900">{mat.name}</span>
                              <span className="ml-1.5 text-[11px] text-slate-500">({mat.unit || 'KG'})</span>
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onOpenStandardEditor('new', { material: mat.name, materialId: mat.id })}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slatebrand-700 bg-slatebrand-50 hover:bg-slatebrand-100 border border-slatebrand-200 rounded-lg"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>Std</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (usage.totalEntries > 0) {
                                      onNotify(
                                        `Cannot remove "${mat.name}" — referenced in ${usage.breakdown.join(', ')}.`,
                                        'error'
                                      );
                                      return;
                                    }
                                    onConfirmAction({
                                      title: `Remove Raw Material "${mat.name}"?`,
                                      message: `Remove ${mat.name} (${mat.id}) permanently?`,
                                      okLabel: 'Remove',
                                      onConfirm: () => {
                                        setState(prev => ({
                                          ...prev,
                                          materials: prev.materials.filter(m => m.id !== mat.id)
                                        }));
                                        onNotify(`Raw material ${mat.name} removed.`, 'info');
                                      }
                                    });
                                  }}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                                    usage.totalEntries === 0
                                      ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                      : 'text-rose-700/50 bg-rose-50/60 border border-rose-100'
                                  }`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Remove</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Process Consumables Table */}
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 font-bold text-sm text-slate-900">
                Process Consumables ({consumableMasters.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">ID</th>
                      <th className="px-4 py-2.5 font-semibold">Consumable</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {consumableMasters.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-4 py-8 text-center text-slate-400">
                          No consumables added yet. Add Furnace Oil, Lube Oil, or Crucibles above.
                        </td>
                      </tr>
                    ) : (
                      consumableMasters.map(con => {
                        const usage = getMaterialUsageSummary(state, con);
                        return (
                          <tr key={con.id} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-mono font-bold text-amber-700">{con.id}</td>
                            <td className="px-4 py-2.5">
                              <span className="font-semibold text-slate-900">{con.name}</span>
                              <span className="ml-1.5 text-[11px] text-slate-500">({con.unit || 'Ltr'})</span>
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  if (usage.totalEntries > 0) {
                                    onNotify(
                                      `Cannot remove "${con.name}" — referenced in ${usage.breakdown.join(', ')}.`,
                                      'error'
                                    );
                                    return;
                                  }
                                  onConfirmAction({
                                    title: `Remove Consumable "${con.name}"?`,
                                    message: `Remove ${con.name} (${con.id}) permanently?`,
                                    okLabel: 'Remove',
                                    onConfirm: () => {
                                      setState(prev => ({
                                        ...prev,
                                        materials: prev.materials.filter(m => m.id !== con.id)
                                      }));
                                      onNotify(`Consumable ${con.name} removed.`, 'info');
                                    }
                                  });
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                                  usage.totalEntries === 0
                                    ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                    : 'text-rose-700/50 bg-rose-50/60 border border-rose-100'
                                }`}
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Remove</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Process Standards Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="font-bold text-sm text-slate-900">
                Material &amp; Process Standards ({state.standards.length})
              </span>
              <button
                type="button"
                onClick={() => onOpenStandardEditor('new')}
                disabled={rawMaterialMasters.length === 0}
                className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 disabled:opacity-40 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Standard</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">ID</th>
                    <th className="px-4 py-2.5 font-semibold">Base Material &amp; Process</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Wastage</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.standards.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                        No standards configured yet. Add a base raw material above, then click <strong>+ New Standard</strong> to configure wastage % norms.
                      </td>
                    </tr>
                  ) : (
                    state.standards.map(std => {
                      const usage = getStandardUsageSummary(state, std);
                      return (
                        <tr key={std.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-mono font-bold text-slatebrand-700 whitespace-nowrap">
                            {std.id}
                            {std.isDefault ? ' · Default' : ''}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-900">{std.material}</div>
                            <div className="text-[11px] text-slate-500">
                              {std.processType} · Basis {fmtNum(std.batchBasisKg)} kg
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                            {Number(std.wastagePct).toFixed(1)}%
                          </td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenStandardEditor('edit', std)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (usage.totalEntries > 0) {
                                    onNotify(`Cannot delete "${std.id}" — referenced in ${usage.breakdown.join(', ')}.`, 'error');
                                    return;
                                  }
                                  onConfirmAction({
                                    title: `Delete Standard ${std.id}?`,
                                    message: `Remove ${std.id} (${std.material}) permanently?`,
                                    okLabel: 'Delete',
                                    onConfirm: () => {
                                      setState(prev => {
                                        let nextStds = prev.standards.filter(s => s.id !== std.id);
                                        if (nextStds.length > 0 && !nextStds.some(s => s.isDefault)) {
                                          nextStds = nextStds.map((s, idx) => (idx === 0 ? { ...s, isDefault: true } : s));
                                        }
                                        return { ...prev, standards: nextStds };
                                      });
                                      onNotify(`Standard ${std.id} deleted.`, 'info');
                                    }
                                  });
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                                  usage.totalEntries === 0
                                    ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                    : 'text-rose-700/50 bg-rose-50/60 border border-rose-100'
                                }`}
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Remove</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: FINISHED GOOD ITEM MASTER (WITH PIECE RATE) */}
      {step === 2 && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">02. Finished Good Items Master (Manufactured Parts)</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Define finished products with unit weight (kg/pc), Material Standard, selling/job-work rates, and the operator <strong>Piece Rate (Rs./pc)</strong> used during production payroll. Pool, party &amp; machine links can also be left optional and assigned later.
              </p>
            </div>
            <form
              onSubmit={e => {
                e.preventDefault();
                const clean = itemName.trim();
                if (!clean) return;
                if ((Number(itemWeight) || 0) <= 0) {
                  onNotify('Unit weight must be positive.', 'error');
                  return;
                }
                const rm = state.rawMaterials.find(r => r.id === itemRawId);
                const emp = state.employees.find(em => em.id === itemEmpId);
                const effParty =
                  itemOwnership === 'Own Material'
                    ? 'Internal'
                    : itemScope === 'Any Customer'
                      ? 'Any Customer'
                      : itemParty || state.customers[0]?.name || 'Any Customer';
                const resolvedScope =
                  itemOwnership === 'Own Material'
                    ? 'Any Customer'
                    : effParty === 'Any Customer'
                      ? 'Any Customer'
                      : itemScope;
                const code = nextId('ITM', state.items, 'code');
                const jwId = nextId('JW', state.items, 'jobWorkId');
                setState(prev => ({
                  ...prev,
                  items: [
                    ...prev.items,
                    {
                      code,
                      jobWorkId: jwId,
                      name: clean,
                      category: 'Finished Good',
                      unit: 'Pcs',
                      unitWeightKg: Number(itemWeight),
                      rateBasis: itemRateBasis,
                      defaultJobRate: Number(itemJobRate) || 0,
                      defaultOwnRate: Number(itemOwnRate) || 0,
                      pieceRate: Number(itemPieceRate) || 0,
                      purchaseRate: 0,
                      standardId: itemStdId || (prev.standards.length > 0 ? getDefaultStandard(prev).id : ''),
                      linkedRawMaterialId: rm?.id || '',
                      linkedRawMaterial: rm?.name || '',
                      ownershipType: itemOwnership,
                      customerScope: resolvedScope,
                      partyName: effParty,
                      assignedEmployeeId: emp?.id || '',
                      assignedEmployeeName: emp?.name || '',
                      assignedMachine: itemMachine.trim() || emp?.machine || ''
                    }
                  ]
                }));
                onNotify(`Item "${clean}" (${code} · ${jwId}) added.`, 'success');
                setItemName('');
                setItemEmpId('');
                setItemMachine('');
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Item Name *</label>
                <input
                  type="text"
                  value={itemName}
                  onChange={e => setItemName(e.target.value)}
                  placeholder="e.g. BLDC Rotor Cover"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Unit Weight (kg/pc) *</label>
                <NumericInput
                  min={0.001}
                  step="0.0001"
                  value={itemWeight}
                  onValueChange={setItemWeight}
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Piece Rate (Rs./pc)</label>
                <NumericInput
                  min={0}
                  step="any"
                  value={itemPieceRate}
                  onValueChange={setItemPieceRate}
                  title="Worker piece-rate wage per manufactured piece"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Material Standard</label>
                <select
                  value={itemStdId}
                  onChange={e => setItemStdId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {state.standards.length === 0 ? (
                    <option value="">-- No Standards Configured --</option>
                  ) : (
                    state.standards.map(s => (
                      <option key={s.id} value={s.id}>{s.id}: {s.material}</option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ownership Mode</label>
                <select
                  value={itemOwnership}
                  onChange={e => setItemOwnership(e.target.value as OwnershipType)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Party Material">Party Material (Job-Work)</option>
                  <option value="Own Material">Own Material Sale</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Customer / Scope (Optional)</label>
                {itemOwnership === 'Own Material' ? (
                  <input type="text" value="Internal" disabled className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-slate-100" />
                ) : (
                  <div className="flex gap-1.5">
                    <select
                      value={itemScope}
                      onChange={e => setItemScope(e.target.value as 'Specific Customer' | 'Any Customer')}
                      className="px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Any Customer">Any</option>
                      <option value="Specific Customer">Party</option>
                    </select>
                    <select
                      value={itemParty}
                      disabled={itemScope === 'Any Customer'}
                      onChange={e => setItemParty(e.target.value)}
                      className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    >
                      {state.customers.length === 0 ? (
                        <option value="">Assign later (Step 6)</option>
                      ) : (
                        state.customers.map(c => (
                          <option key={c.id} value={c.name}>{c.name}</option>
                        ))
                      )}
                    </select>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Job-Work / Own Sale Rate (Rs.)</label>
                <div className="flex gap-1.5">
                  <select
                    value={itemRateBasis}
                    onChange={e => setItemRateBasis(e.target.value as 'Per Pc' | 'Per KG')}
                    className="px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Per Pc">Per Pc</option>
                    <option value="Per KG">Per KG</option>
                  </select>
                  <NumericInput
                    min={0}
                    step="0.5"
                    value={itemJobRate}
                    onValueChange={setItemJobRate}
                    title="Job-Work Rate"
                    className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                  <NumericInput
                    min={0}
                    step="0.5"
                    value={itemOwnRate}
                    onValueChange={setItemOwnRate}
                    title="Own Material Sale Rate"
                    className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Pool / Machine (Optional)</label>
                <div className="flex gap-1.5">
                  <select
                    value={itemRawId}
                    onChange={e => setItemRawId(e.target.value)}
                    className="w-full px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Pool later (Step 4)</option>
                    {sortedRawPools.map(r => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    list="wizard-machine-options"
                    value={itemMachine}
                    onChange={e => setItemMachine(e.target.value)}
                    placeholder="Machine"
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                  <datalist id="wizard-machine-options">
                    {machineOptions.map(m => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                  <button
                    type="submit"
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shrink-0 whitespace-nowrap"
                  >
                    + Add
                  </button>
                </div>
              </div>
            </form>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 font-bold text-sm text-slate-900">
              Configured Finished Good Items ({manufacturedItems.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Code / JW ID</th>
                    <th className="px-4 py-2.5 font-semibold">Item Name</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Unit Wt</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Piece Rate</th>
                    <th className="px-4 py-2.5 font-semibold">Mode &amp; Pool</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Job / Own Rate</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {manufacturedItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        No finished good items added yet. Define your casting or manufactured items above.
                      </td>
                    </tr>
                  ) : (
                    manufacturedItems.map(it => {
                      const usage = getItemUsageSummary(state, it);
                      return (
                        <tr key={it.code} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-mono font-bold text-slatebrand-700 whitespace-nowrap">
                            {it.code} · {it.jobWorkId}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-slate-900">{it.name}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtNum(it.unitWeightKg, 4)} kg</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-700">
                            {fmtRate(it.pieceRate || 0)}/pc
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {it.ownershipType} · {it.partyName || 'Any'}
                            {it.linkedRawMaterial ? ` · ${it.linkedRawMaterial}` : ''}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {fmtCurr(it.defaultJobRate)} / {fmtCurr(it.defaultOwnRate)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                if (usage.totalLinks > 0) {
                                  onNotify('Only items with zero production, stock, or sales activity can be removed.', 'error');
                                  return;
                                }
                                onConfirmAction({
                                  title: `Remove Item "${it.name}"?`,
                                  message: `Remove ${it.name} (${it.code}) permanently?`,
                                  okLabel: 'Remove',
                                  onConfirm: () => {
                                    setState(prev => ({
                                      ...prev,
                                      items: prev.items.filter(x => x.code !== it.code),
                                      unitCosts: prev.unitCosts.filter(c => c.itemCode !== it.code && c.itemCode !== `${it.code}-OWN`)
                                    }));
                                    onNotify(`Removed item ${it.code}.`, 'info');
                                  }
                                });
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                                usage.totalLinks === 0
                                  ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                  : 'text-rose-700/50 bg-rose-50/60 border border-rose-100'
                              }`}
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Remove</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: TRADING ITEMS (BOUGHT & SOLD DIRECTLY) */}
      {step === 3 && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">03. Trading Items Master (Bought &amp; Sold Ready Goods)</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Register ready-made products you buy and resell without in-house casting or production (e.g., Bearings, Fasteners, Motors, Packaging Boxes). You can add their opening stock in Step 4 (Stock Pile).
              </p>
            </div>
            <form
              onSubmit={e => {
                e.preventDefault();
                const clean = trdName.trim();
                if (!clean) return;
                if (state.items.some(i => i.name.toLowerCase() === clean.toLowerCase())) {
                  onNotify(`Item "${clean}" already exists.`, 'error');
                  return;
                }
                const code = nextId('TRD', state.items.filter(i => i.code.startsWith('TRD')), 'code');
                const jwId = nextId('JW', state.items, 'jobWorkId');
                setState(prev => ({
                  ...prev,
                  items: [
                    ...prev.items,
                    {
                      code,
                      jobWorkId: jwId,
                      name: clean,
                      category: 'Trading Item',
                      unit: trdUnit,
                      unitWeightKg: Math.max(0, Number(trdWeightKg) || 0),
                      rateBasis: 'Per Pc',
                      defaultJobRate: 0,
                      defaultOwnRate: Math.max(0, Number(trdSaleRate) || 0),
                      pieceRate: 0,
                      purchaseRate: Math.max(0, Number(trdPurchaseRate) || 0),
                      standardId: '',
                      linkedRawMaterialId: '',
                      linkedRawMaterial: '',
                      ownershipType: 'Own Material',
                      customerScope: 'Any Customer',
                      partyName: 'Internal',
                      assignedEmployeeId: '',
                      assignedEmployeeName: '',
                      assignedMachine: ''
                    }
                  ]
                }));
                onNotify(`Trading Item "${clean}" (${code}) added.`, 'success');
                setTrdName('');
                setTrdPurchaseRate(0);
                setTrdSaleRate(0);
                setTrdWeightKg(0);
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
            >
              <div className="lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Trading Item Name *</label>
                <input
                  type="text"
                  value={trdName}
                  onChange={e => setTrdName(e.target.value)}
                  placeholder="e.g. 6202 Ball Bearing or Brass Nut"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
                <select
                  value={trdUnit}
                  onChange={e => setTrdUnit(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Pcs">Pcs</option>
                  <option value="KG">KG</option>
                  <option value="Box">Box</option>
                  <option value="Set">Set</option>
                  <option value="Pack">Pack</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Purchase Rate (Rs.)</label>
                <NumericInput
                  min={0}
                  step="0.5"
                  value={trdPurchaseRate}
                  onValueChange={setTrdPurchaseRate}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Selling Rate (Rs.)</label>
                <NumericInput
                  min={0}
                  step="0.5"
                  value={trdSaleRate}
                  onValueChange={setTrdSaleRate}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Unit Wt (kg, Optional)</label>
                <div className="flex gap-2">
                  <NumericInput
                    min={0}
                    step="0.001"
                    value={trdWeightKg}
                    onValueChange={setTrdWeightKg}
                    className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shrink-0 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            </form>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 font-bold text-sm text-slate-900">
              Configured Trading Items ({tradingItems.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Code</th>
                    <th className="px-4 py-2.5 font-semibold">Trading Item Name</th>
                    <th className="px-4 py-2.5 font-semibold">Unit</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Purchase Rate</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Sale Rate</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tradingItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        No trading items added yet. Skip this step if you only manufacture finished goods in-house.
                      </td>
                    </tr>
                  ) : (
                    tradingItems.map(it => {
                      const usage = getItemUsageSummary(state, it);
                      return (
                        <tr key={it.code} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-mono font-bold text-slatebrand-700">{it.code}</td>
                          <td className="px-4 py-2.5 font-semibold text-slate-900">{it.name}</td>
                          <td className="px-4 py-2.5 text-slate-600">{it.unit || 'Pcs'}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtCurr(it.purchaseRate || 0)}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {fmtCurr(it.defaultOwnRate)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                if (usage.totalLinks > 0) {
                                  onNotify('Cannot remove trading item while it has stock or sales history.', 'error');
                                  return;
                                }
                                onConfirmAction({
                                  title: `Remove Trading Item "${it.name}"?`,
                                  message: `Remove ${it.name} (${it.code}) permanently?`,
                                  okLabel: 'Remove',
                                  onConfirm: () => {
                                    setState(prev => ({
                                      ...prev,
                                      items: prev.items.filter(x => x.code !== it.code)
                                    }));
                                    onNotify(`Removed trading item ${it.code}.`, 'info');
                                  }
                                });
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                                usage.totalLinks === 0
                                  ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                  : 'text-rose-700/50 bg-rose-50/60 border border-rose-100'
                              }`}
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Remove</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* STEP 4: OPENING STOCK PILE (RAW MATERIALS, CONSUMABLES & FINISHED GOODS / TRADING STOCK WITH DATE) */}
      {step === 4 && (
        <div className="space-y-6">
          {/* 04A: Base Raw Material Stock Pools */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">04A. Base Raw Material Opening Stock</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Record opening raw metal &amp; sheet stock as of a specific date (Own Stock vs. Party Custody).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-xs font-semibold text-slatebrand-700 hover:underline whitespace-nowrap"
              >
                ← Manage Base Materials (Step 1)
              </button>
            </div>
            <form
              onSubmit={e => {
                e.preventDefault();
                const clean = rmName.trim();
                if (!clean) return;
                const typedParty = rmCustomParty.trim();
                const resolvedParty =
                  rmOwnership === 'Party Material'
                    ? (state.customers.length > 0 && rmParty && rmParty !== '__CUSTOM__' ? rmParty : typedParty)
                    : 'Internal';
                if (rmOwnership === 'Party Material' && (!resolvedParty || resolvedParty === 'Internal')) {
                  onNotify('Please select or type a Customer / Party name for Party Material.', 'warning');
                  return;
                }
                const std = rmStdId ? getStandardById(state, rmStdId) : null;
                const rmId = nextId('RM', state.rawMaterials);
                setState(prev => {
                  const nextCustomers =
                    rmOwnership === 'Party Material' &&
                    resolvedParty !== 'Internal' &&
                    !prev.customers.some(c => c.name.toLowerCase() === resolvedParty.toLowerCase())
                      ? [
                          ...prev.customers,
                          {
                            id: nextId('CUS', prev.customers),
                            name: resolvedParty,
                            phone: '',
                            city: '',
                            openingBalance: 0
                          }
                        ]
                      : prev.customers;
                  return {
                    ...prev,
                    customers: nextCustomers,
                    rawMaterials: [
                      ...prev.rawMaterials,
                      {
                        id: rmId,
                        name: clean,
                        category: 'Raw Material',
                        standardId: rmStdId,
                        materialId: rmMaterialId || std?.materialId || '',
                        ownershipType: rmOwnership,
                        partyName: resolvedParty,
                        qty: Number(rmQty) || 0,
                        unit: rmUnit,
                        avgRate: rmOwnership === 'Own Material' ? Number(rmRate) || 0 : 0,
                        openingDate: rmOpeningDate || today
                      }
                    ]
                  };
                });
                onNotify(`Added Raw Material Pool "${clean}" (${rmId}) as of ${rmOpeningDate || today}.`, 'success');
                setRmCatalogKey('');
                setRmMaterialId('');
                setRmName('');
                setRmCustomParty('');
                setRmQty(0);
                setRmRate(0);
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Stock Date *</label>
                <input
                  type="date"
                  value={rmOpeningDate}
                  onChange={e => setRmOpeningDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Base Material</label>
                <select
                  value={rmCatalogKey}
                  onChange={e => {
                    const key = e.target.value;
                    setRmCatalogKey(key);
                    if (key === '__custom__') {
                      setRmName('');
                      setRmMaterialId('');
                      return;
                    }
                    const chosen = rawMaterialCatalog.find(o => o.key === key);
                    if (!chosen) return;
                    setRmName(chosen.defaultName);
                    setRmMaterialId(chosen.materialId || '');
                    setRmUnit(chosen.unit === 'Pcs' ? 'Pcs' : 'KG');
                    if (chosen.standardId !== undefined) setRmStdId(chosen.standardId);
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Choose Base Material --</option>
                  {rawMaterialCatalog.some(o => o.group === 'Base Materials') && (
                    <optgroup label="Configured Base Materials">
                      {rawMaterialCatalog
                        .filter(o => o.group === 'Base Materials')
                        .map(o => (
                          <option key={o.key} value={o.key}>
                            {o.label}
                          </option>
                        ))}
                    </optgroup>
                  )}
                  {rawMaterialCatalog.some(o => o.group === 'Existing Pools') && (
                    <optgroup label="Existing Raw Material Pools">
                      {rawMaterialCatalog
                        .filter(o => o.group === 'Existing Pools')
                        .map(o => (
                          <option key={o.key} value={o.key}>
                            {o.label}
                          </option>
                        ))}
                    </optgroup>
                  )}
                  <option value="__custom__">Other / Custom Material Name...</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Raw Material Pool Name *</label>
                <input
                  type="text"
                  value={rmName}
                  onChange={e => setRmName(e.target.value)}
                  placeholder="Select above or type pool name"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Material Standard</label>
                <select
                  value={rmStdId}
                  onChange={e => setRmStdId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- None / Default --</option>
                  {state.standards.map(s => (
                    <option key={s.id} value={s.id}>{s.id}: {s.material}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ownership</label>
                <select
                  value={rmOwnership}
                  onChange={e => {
                    const nextOwn = e.target.value as OwnershipType;
                    setRmOwnership(nextOwn);
                    setRmParty(nextOwn === 'Own Material' ? 'Internal' : state.customers[0]?.name || '__CUSTOM__');
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Own Material">Own Material</option>
                  <option value="Party Material">Party Material</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Party / Owner</label>
                {rmOwnership === 'Own Material' ? (
                  <input type="text" value="Internal (Own Company)" disabled className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-slate-100" />
                ) : state.customers.length > 0 && rmParty !== '__CUSTOM__' ? (
                  <select
                    value={rmParty}
                    onChange={e => setRmParty(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {state.customers.map(c => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                    <option value="__CUSTOM__">+ Type New Party Name...</option>
                  </select>
                ) : (
                  <input
                    type="text"
                    value={rmCustomParty}
                    onChange={e => setRmCustomParty(e.target.value)}
                    placeholder="Type party name (saved to Customers)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Stock &amp; Unit</label>
                <div className="flex gap-1.5">
                  <NumericInput
                    min={0}
                    step="0.01"
                    value={rmQty}
                    onValueChange={setRmQty}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                  <select
                    value={rmUnit}
                    onChange={e => setRmUnit(e.target.value as 'KG' | 'Pcs')}
                    className="px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="KG">KG</option>
                    <option value="Pcs">Pcs</option>
                  </select>
                </div>
              </div>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Own Rate (Rs.)</label>
                  <NumericInput
                    min={0}
                    step="0.01"
                    value={rmRate}
                    onValueChange={setRmRate}
                    disabled={rmOwnership === 'Party Material'}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg disabled:bg-slate-100"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shrink-0 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Pool</span>
                </button>
              </div>
            </form>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">Base Raw Material Pools ({wizardRawPools.length})</span>
                <span className="text-xs text-slate-600 font-mono tabular-nums">
                  {fmtNum(totalRawKg, 1)} KG{totalRawPcs > 0 ? ` · ${fmtNum(totalRawPcs, 0)} Pcs` : ''}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2 font-semibold">Date</th>
                      <th className="px-4 py-2 font-semibold">ID</th>
                      <th className="px-4 py-2 font-semibold">Raw Material Pool</th>
                      <th className="px-4 py-2 font-semibold">Ownership &amp; Party</th>
                      <th className="px-4 py-2 font-semibold text-right">Opening Stock</th>
                      <th className="px-4 py-2 font-semibold text-right">Rate</th>
                      <th className="px-4 py-2 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {wizardRawPools.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                          No base raw material pools added yet.
                        </td>
                      </tr>
                    ) : (
                      wizardRawPools.map(rm => {
                        const usage = getRawMaterialUsageSummary(state, rm);
                        const linkedStd = rm.standardId ? (state.standards || []).find(s => s.id === rm.standardId) : null;
                        return (
                          <tr key={rm.id} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">{rm.openingDate || '—'}</td>
                            <td className="px-4 py-2.5 font-mono font-bold text-slatebrand-700">{rm.id}</td>
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-slate-900">{rm.name}</div>
                              {linkedStd && (
                                <div className="text-[11px] font-mono text-slate-500">{linkedStd.id} · {linkedStd.material}</div>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-slate-700">{rm.ownershipType} · {rm.partyName}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                              {fmtNum(rm.qty, rm.unit === 'KG' ? 1 : 2)} {rm.unit}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {rm.ownershipType === 'Own Material' ? fmtCurr(rm.avgRate) : 'Party'}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  if (usage.totalEntries > 0) {
                                    onNotify(`Cannot remove "${rm.name}" — referenced in ${usage.breakdown.join(', ')}.`, 'error');
                                    return;
                                  }
                                  onConfirmAction({
                                    title: `Remove Pool "${rm.name}"?`,
                                    message: `Remove ${rm.name} (${rm.id}) permanently?`,
                                    okLabel: 'Remove',
                                    onConfirm: () => {
                                      setState(prev => ({
                                        ...prev,
                                        rawMaterials: prev.rawMaterials.filter(r => r.id !== rm.id)
                                      }));
                                      onNotify(`Raw Material Pool ${rm.name} removed.`, 'info');
                                    }
                                  });
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                                  usage.totalEntries === 0
                                    ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                    : 'text-rose-700/50 bg-rose-50/60 border border-rose-100'
                                }`}
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Remove</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* 04B: Process Consumables & Tooling Pools */}
          <div className="bg-white rounded-xl border border-amber-200/80 p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">04B. Process Consumables &amp; Tooling Opening Stock</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Record Furnace Oil, Drawing / Lubrication Oil tanks (Ltr), Crucibles &amp; Flux pools as of a specific date.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-xs font-semibold text-amber-800 hover:underline whitespace-nowrap"
              >
                ← Manage Consumables (Step 1)
              </button>
            </div>
            <form
              onSubmit={e => {
                e.preventDefault();
                const clean = conPoolName.trim();
                if (!clean) return;
                const rmId = nextId('RM', state.rawMaterials);
                setState(prev => ({
                  ...prev,
                  rawMaterials: [
                    ...prev.rawMaterials,
                    {
                      id: rmId,
                      name: clean,
                      category: 'Consumables',
                      standardId: conPoolStdId,
                      materialId: conPoolMaterialId,
                      ownershipType: 'Own Material',
                      partyName: 'Internal',
                      qty: Number(conPoolQty) || 0,
                      unit: conPoolUnit,
                      avgRate: Number(conPoolRate) || 0,
                      openingDate: conPoolOpeningDate || today
                    }
                  ]
                }));
                onNotify(`Added Consumable Pool "${clean}" (${rmId}) as of ${conPoolOpeningDate || today}.`, 'success');
                setConPoolCatalogKey('');
                setConPoolMaterialId('');
                setConPoolName('');
                setConPoolQty(0);
                setConPoolRate(0);
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Date *</label>
                <input
                  type="date"
                  value={conPoolOpeningDate}
                  onChange={e => setConPoolOpeningDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Process Consumable</label>
                <select
                  value={conPoolCatalogKey}
                  onChange={e => {
                    const key = e.target.value;
                    setConPoolCatalogKey(key);
                    if (key === '__custom__') {
                      setConPoolName('');
                      setConPoolMaterialId('');
                      return;
                    }
                    const chosen = consumableCatalog.find(o => o.key === key);
                    if (!chosen) return;
                    setConPoolName(chosen.defaultName);
                    setConPoolMaterialId(chosen.materialId || '');
                    setConPoolUnit(chosen.unit);
                    if (chosen.standardId !== undefined) setConPoolStdId(chosen.standardId);
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Choose Consumable --</option>
                  {consumableCatalog.some(o => o.group === 'Consumables & Supplies') && (
                    <optgroup label="Consumables &amp; Furnace Supplies">
                      {consumableCatalog
                        .filter(o => o.group === 'Consumables & Supplies')
                        .map(o => (
                          <option key={o.key} value={o.key}>
                            {o.label}
                          </option>
                        ))}
                    </optgroup>
                  )}
                  {consumableCatalog.some(o => o.group === 'Existing Pools') && (
                    <optgroup label="Existing Consumable Pools">
                      {consumableCatalog
                        .filter(o => o.group === 'Existing Pools')
                        .map(o => (
                          <option key={o.key} value={o.key}>
                            {o.label}
                          </option>
                        ))}
                    </optgroup>
                  )}
                  <option value="__custom__">Other / Custom Consumable...</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tank / Pool Name *</label>
                <input
                  type="text"
                  value={conPoolName}
                  onChange={e => setConPoolName(e.target.value)}
                  placeholder="e.g. Furnace Oil Tank"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Linked Standard (Optional)</label>
                <select
                  value={conPoolStdId}
                  onChange={e => setConPoolStdId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">All / General Store</option>
                  {state.standards.map(s => (
                    <option key={s.id} value={s.id}>{s.id}: {s.material}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Qty &amp; Unit</label>
                <div className="flex gap-1.5">
                  <NumericInput
                    min={0}
                    step="0.01"
                    value={conPoolQty}
                    onValueChange={setConPoolQty}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                  <select
                    value={conPoolUnit}
                    onChange={e => setConPoolUnit(e.target.value as 'Ltr' | 'KG' | 'Pcs')}
                    className="px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Ltr">Ltr</option>
                    <option value="Pcs">Pcs</option>
                    <option value="KG">KG</option>
                  </select>
                </div>
              </div>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Rate (Rs.)</label>
                  <NumericInput
                    min={0}
                    step="0.01"
                    value={conPoolRate}
                    onValueChange={setConPoolRate}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg shrink-0 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Pool</span>
                </button>
              </div>
            </form>

            <div className="border border-amber-200/80 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-amber-200/80 bg-amber-50/60 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Consumable &amp; Tooling Pools ({wizardConsumablePools.length})
                </span>
                <span className="text-xs text-slate-600 font-mono tabular-nums">
                  {fmtNum(totalConsLtr, 1)} Ltr · {fmtNum(totalConsPcs, 1)} Pcs
                  {totalConsKg > 0 ? ` · ${fmtNum(totalConsKg, 1)} KG` : ''}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2 font-semibold">Date</th>
                      <th className="px-4 py-2 font-semibold">ID</th>
                      <th className="px-4 py-2 font-semibold">Consumable / Tank Name</th>
                      <th className="px-4 py-2 font-semibold">Custody</th>
                      <th className="px-4 py-2 font-semibold text-right">Opening Stock</th>
                      <th className="px-4 py-2 font-semibold text-right">Rate</th>
                      <th className="px-4 py-2 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {wizardConsumablePools.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                          No consumable or tooling pools added yet.
                        </td>
                      </tr>
                    ) : (
                      wizardConsumablePools.map(rm => {
                        const usage = getRawMaterialUsageSummary(state, rm);
                        const linkedStd = rm.standardId ? (state.standards || []).find(s => s.id === rm.standardId) : null;
                        return (
                          <tr key={rm.id} className="hover:bg-amber-50/30">
                            <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">{rm.openingDate || '—'}</td>
                            <td className="px-4 py-2.5 font-mono font-bold text-amber-800">{rm.id}</td>
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-slate-900">{rm.name}</div>
                              {linkedStd && (
                                <div className="text-[11px] font-mono text-slate-500">{linkedStd.id} · {linkedStd.material}</div>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-slate-700">Own Store · Internal</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                              {fmtNum(rm.qty, rm.unit === 'KG' ? 1 : 2)} {rm.unit}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtCurr(rm.avgRate)}</td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  if (usage.totalEntries > 0) {
                                    onNotify(`Cannot remove "${rm.name}" — referenced in ${usage.breakdown.join(', ')}.`, 'error');
                                    return;
                                  }
                                  onConfirmAction({
                                    title: `Remove Consumable Pool "${rm.name}"?`,
                                    message: `Remove ${rm.name} (${rm.id}) permanently?`,
                                    okLabel: 'Remove',
                                    onConfirm: () => {
                                      setState(prev => ({
                                        ...prev,
                                        rawMaterials: prev.rawMaterials.filter(r => r.id !== rm.id)
                                      }));
                                      onNotify(`Consumable Pool ${rm.name} removed.`, 'info');
                                    }
                                  });
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                                  usage.totalEntries === 0
                                    ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                    : 'text-rose-700/50 bg-rose-50/60 border border-rose-100'
                                }`}
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Remove</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* 04C: Opening Stock of Finished Goods & Trading Items */}
          <div className="bg-white rounded-xl border border-emerald-200/80 p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">04C. Opening Stock of Finished Goods &amp; Trading Items</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Add ready-to-dispatch Finished Good items or Trading Items on hand as of a specific Opening Stock Date.
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs font-semibold">
                <button type="button" onClick={() => setStep(2)} className="text-slatebrand-700 hover:underline">
                  ← Item Master (Step 2)
                </button>
                <button type="button" onClick={() => setStep(3)} className="text-slatebrand-700 hover:underline">
                  ← Trading Items (Step 3)
                </button>
              </div>
            </div>
            <form
              onSubmit={e => {
                e.preventDefault();
                const item = state.items.find(i => i.code === fgItemCode);
                if (!item) {
                  onNotify('Please add an Item (Step 2) or Trading Item (Step 3) first.', 'warning');
                  return;
                }
                const qty = Number(fgQty) || 0;
                if (qty <= 0) {
                  onNotify('Opening stock quantity must be greater than zero.', 'error');
                  return;
                }
                const effectiveOwn: OwnershipType = item.category === 'Trading Item' ? 'Own Material' : fgOwnership;
                const typedParty = fgCustomParty.trim();
                const resolvedParty =
                  effectiveOwn === 'Party Material'
                    ? (state.customers.length > 0 && fgParty && fgParty !== '__CUSTOM__' ? fgParty : typedParty)
                    : 'Internal';
                if (effectiveOwn === 'Party Material' && (!resolvedParty || resolvedParty === 'Internal')) {
                  onNotify('Please select or type a Customer / Party name for Party Material stock.', 'warning');
                  return;
                }
                const chosenDate = fgOpeningDate || today;
                setState(prev => {
                  const nextCustomers =
                    effectiveOwn === 'Party Material' &&
                    resolvedParty !== 'Internal' &&
                    !prev.customers.some(c => c.name.toLowerCase() === resolvedParty.toLowerCase())
                      ? [
                          ...prev.customers,
                          {
                            id: nextId('CUS', prev.customers),
                            name: resolvedParty,
                            phone: '',
                            city: '',
                            openingBalance: 0
                          }
                        ]
                      : prev.customers;
                  const existingIdx = prev.finishedGoods.findIndex(
                    f => f.itemCode === item.code && f.ownershipType === effectiveOwn && f.partyName === resolvedParty
                  );
                  let nextFg = [...prev.finishedGoods];
                  if (existingIdx >= 0) {
                    nextFg[existingIdx] = {
                      ...nextFg[existingIdx],
                      qty: Number((Number(nextFg[existingIdx].qty) + qty).toFixed(2)),
                      openingDate: chosenDate
                    };
                  } else {
                    nextFg.unshift({
                      id: nextId('FG', nextFg),
                      itemCode: item.code,
                      itemName: item.name,
                      ownershipType: effectiveOwn,
                      partyName: resolvedParty,
                      qty,
                      unitWeightKg: Number(item.unitWeightKg) || 0,
                      openingDate: chosenDate
                    });
                  }
                  return {
                    ...prev,
                    customers: nextCustomers,
                    finishedGoods: nextFg
                  };
                });
                onNotify(`Added ${fmtNum(qty)} ${item.unit || 'pcs'} of "${item.name}" as of ${chosenDate}.`, 'success');
                setFgQty(0);
                setFgCustomParty('');
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Stock Date *</label>
                <input
                  type="date"
                  value={fgOpeningDate}
                  onChange={e => setFgOpeningDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Finished Good / Trading Item *</label>
                <select
                  value={fgItemCode}
                  onChange={e => {
                    const code = e.target.value;
                    setFgItemCode(code);
                    const picked = state.items.find(i => i.code === code);
                    if (picked) {
                      const nextOwn: OwnershipType = picked.category === 'Trading Item' ? 'Own Material' : picked.ownershipType;
                      setFgOwnership(nextOwn);
                      if (nextOwn === 'Party Material') {
                        setFgParty(
                          picked.partyName && picked.partyName !== 'Any Customer' && picked.partyName !== 'Internal'
                            ? picked.partyName
                            : state.customers[0]?.name || '__CUSTOM__'
                        );
                      } else {
                        setFgParty('Internal');
                      }
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {state.items.length === 0 ? (
                    <option value="">-- Add Items in Step 2 or Step 3 --</option>
                  ) : (
                    state.items.map(it => (
                      <option key={it.code} value={it.code}>
                        {it.code} — {it.name} ({it.category === 'Trading Item' ? 'Trading' : 'Finished Good'})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ownership</label>
                <select
                  value={isFgTrading ? 'Own Material' : fgOwnership}
                  disabled={isFgTrading}
                  onChange={e => {
                    const nextOwn = e.target.value as OwnershipType;
                    setFgOwnership(nextOwn);
                    setFgParty(nextOwn === 'Own Material' ? 'Internal' : state.customers[0]?.name || '__CUSTOM__');
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                >
                  <option value="Own Material">Own Material</option>
                  <option value="Party Material">Party Material</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Party / Owner</label>
                {isFgTrading || fgOwnership === 'Own Material' ? (
                  <input type="text" value="Internal (Own Company)" disabled className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-slate-100" />
                ) : state.customers.length > 0 && fgParty !== '__CUSTOM__' ? (
                  <select
                    value={fgParty}
                    onChange={e => setFgParty(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {state.customers.map(c => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                    <option value="__CUSTOM__">+ Type New Party Name...</option>
                  </select>
                ) : (
                  <input
                    type="text"
                    value={fgCustomParty}
                    onChange={e => setFgCustomParty(e.target.value)}
                    placeholder="Type party name"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Opening Qty ({selectedFgItem?.unit || 'Pcs'}) *
                </label>
                <div className="flex gap-2">
                  <NumericInput
                    min={0}
                    step="1"
                    value={fgQty}
                    onValueChange={setFgQty}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={state.items.length === 0}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-lg shrink-0 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add FG Stock</span>
                  </button>
                </div>
              </div>
            </form>

            <div className="border border-emerald-200/80 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-emerald-200/80 bg-emerald-50/60 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Opening Finished Goods &amp; Trading Stock ({state.finishedGoods.length})
                </span>
                <span className="text-xs text-slate-600 font-mono tabular-nums">
                  {fmtNum(totalFgPcs)} pcs · {fmtNum(totalFgKg, 2)} kg net weight
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2 font-semibold">Date</th>
                      <th className="px-4 py-2 font-semibold">ID</th>
                      <th className="px-4 py-2 font-semibold">Item</th>
                      <th className="px-4 py-2 font-semibold">Custody</th>
                      <th className="px-4 py-2 font-semibold text-right">Opening Qty</th>
                      <th className="px-4 py-2 font-semibold text-right">Net Weight</th>
                      <th className="px-4 py-2 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {state.finishedGoods.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                          No finished goods or trading opening stock added yet.
                        </td>
                      </tr>
                    ) : (
                      state.finishedGoods.map(fg => {
                        const meta = state.items.find(i => i.code === fg.itemCode);
                        const hasSales = state.sales.some(s => s.itemCode === fg.itemCode);
                        return (
                          <tr key={fg.id} className="hover:bg-emerald-50/30">
                            <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">{fg.openingDate || '—'}</td>
                            <td className="px-4 py-2.5 font-mono font-bold text-emerald-800">{fg.id}</td>
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-slate-900">
                                {fg.itemCode} · {fg.itemName}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {meta?.category === 'Trading Item' ? 'Trading Item' : 'Finished Good'}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-slate-700">{fg.ownershipType} · {fg.partyName}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                              {fmtNum(fg.qty)} {meta?.unit || 'pcs'}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                              {fmtNum(Number(fg.qty) * (Number(fg.unitWeightKg) || 0), 2)} kg
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  if (hasSales) {
                                    onNotify(`Cannot remove "${fg.itemName}" opening stock — item has sales entries.`, 'error');
                                    return;
                                  }
                                  onConfirmAction({
                                    title: `Remove Opening Stock "${fg.itemName}"?`,
                                    message: `Remove ${fg.id} (${fmtNum(fg.qty)} ${meta?.unit || 'pcs'}) permanently?`,
                                    okLabel: 'Remove',
                                    onConfirm: () => {
                                      setState(prev => ({
                                        ...prev,
                                        finishedGoods: prev.finishedGoods.filter(x => x.id !== fg.id)
                                      }));
                                      onNotify(`Removed finished goods stock ${fg.id}.`, 'info');
                                    }
                                  });
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                                  !hasSales
                                    ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                    : 'text-rose-700/50 bg-rose-50/60 border border-rose-100'
                                }`}
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Remove</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STEP 5: CASH & BANKS */}
      {step === 5 && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">05. Cash Tills &amp; Bank Accounts</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Add your factory cash drawer and business bank accounts with their opening balances.
              </p>
            </div>
            <form
              onSubmit={e => {
                e.preventDefault();
                const name = accName.trim();
                if (!name) return;
                if (state.accounts.some(a => a.name.toLowerCase() === name.toLowerCase())) {
                  onNotify('Account already exists.', 'error');
                  return;
                }
                const id = nextId('ACC', state.accounts);
                setState(prev => ({
                  ...prev,
                  accounts: [
                    ...prev.accounts,
                    { id, name, type: accType, accountNo: accNo.trim() || id, openingBalance: Number(accOpening) || 0 }
                  ]
                }));
                onNotify(`Added account "${name}" (${id}).`, 'success');
                setAccName('');
                setAccNo('');
                setAccOpening(0);
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
            >
              <div className="lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Account / Bank Name *</label>
                <input
                  type="text"
                  value={accName}
                  onChange={e => setAccName(e.target.value)}
                  placeholder="e.g. Main Cash Till or Meezan Bank"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Type</label>
                <select
                  value={accType}
                  onChange={e => setAccType(e.target.value as 'Cash' | 'Bank')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Bank">Bank</option>
                  <option value="Cash">Cash</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Account Number</label>
                <input
                  type="text"
                  value={accNo}
                  onChange={e => setAccNo(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Balance (Rs.)</label>
                <div className="flex gap-2">
                  <NumericInput
                    value={accOpening}
                    onValueChange={setAccOpening}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shrink-0 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            </form>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">Added Cash &amp; Bank Accounts ({state.accounts.length})</span>
              <span className="text-xs font-mono tabular-nums font-semibold text-slate-700">
                Total Opening Liquidity: {fmtCurr(totalOpeningCashBank)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">ID</th>
                    <th className="px-4 py-2.5 font-semibold">Account Name</th>
                    <th className="px-4 py-2.5 font-semibold">Type</th>
                    <th className="px-4 py-2.5 font-semibold">Account #</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Opening Balance</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.accounts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        No cash or bank accounts added yet. Use the form above to add your first account.
                      </td>
                    </tr>
                  ) : (
                    state.accounts.map(a => {
                      const usage = getAccountUsageSummary(state, a);
                      return (
                        <tr key={a.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-mono font-bold text-slatebrand-700">{a.id}</td>
                          <td className="px-4 py-2.5 font-semibold text-slate-900">{a.name}</td>
                          <td className="px-4 py-2.5 text-slate-700">{a.type}</td>
                          <td className="px-4 py-2.5 font-mono text-slate-600">{a.accountNo}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">{fmtCurr(a.openingBalance)}</td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                if (usage.totalEntries > 0) {
                                  onNotify(`Cannot remove "${a.name}" — referenced in ${usage.breakdown.join(', ')}.`, 'error');
                                  return;
                                }
                                onConfirmAction({
                                  title: `Remove Account "${a.name}"?`,
                                  message: `Remove ${a.name} (${a.id}) permanently?`,
                                  okLabel: 'Remove',
                                  onConfirm: () => {
                                    setState(prev => ({
                                      ...prev,
                                      accounts: prev.accounts.filter(x => x.id !== a.id)
                                    }));
                                    onNotify(`Account ${a.name} removed.`, 'info');
                                  }
                                });
                              }}
                              title={usage.totalEntries > 0 ? `Referenced in: ${usage.breakdown.join(', ')}` : `Remove ${a.name}`}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                                usage.totalEntries === 0
                                  ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                  : 'text-rose-700/50 bg-rose-50/60 border border-rose-100'
                              }`}
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Remove</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* STEP 6: CUSTOMERS & VENDORS */}
      {step === 6 && (
        <div className="space-y-6">
          {/* Customers */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">06A. Customers &amp; Job-Work Parties</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Add customers who send raw metal for job-work or buy finished castings and trading goods.
              </p>
            </div>
            <form
              onSubmit={e => {
                e.preventDefault();
                const name = custName.trim();
                if (!name) return;
                if (state.customers.some(c => c.name.toLowerCase() === name.toLowerCase())) {
                  onNotify('Customer already exists.', 'error');
                  return;
                }
                const id = nextId('CUS', state.customers);
                setState(prev => ({
                  ...prev,
                  customers: [...prev.customers, { id, name, phone: custPhone.trim(), city: custCity.trim(), openingBalance: Number(custOpening) || 0 }]
                }));
                onNotify(`Customer "${name}" added.`, 'success');
                setCustName('');
                setCustPhone('');
                setCustOpening(0);
              }}
              className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
            >
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Customer / Party Name *</label>
                <input
                  type="text"
                  value={custName}
                  onChange={e => setCustName(e.target.value)}
                  placeholder="e.g. Pak Fan Industries"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                <input
                  type="text"
                  value={custPhone}
                  onChange={e => setCustPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                <input
                  type="text"
                  value={custCity}
                  onChange={e => setCustCity(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Recv (Rs.)</label>
                <div className="flex gap-2">
                  <NumericInput
                    value={custOpening}
                    onValueChange={setCustOpening}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shrink-0 whitespace-nowrap"
                  >
                    + Add
                  </button>
                </div>
              </div>
            </form>

            <div className="border-t border-slate-200 pt-3 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2 font-semibold">ID</th>
                    <th className="px-4 py-2 font-semibold">Name</th>
                    <th className="px-4 py-2 font-semibold">City &amp; Phone</th>
                    <th className="px-4 py-2 font-semibold text-right">Opening Balance</th>
                    <th className="px-4 py-2 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.customers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                        No customers added yet.
                      </td>
                    </tr>
                  ) : (
                    state.customers.map(c => {
                      const usage = getCustomerUsageSummary(state, c);
                      return (
                        <tr key={c.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2 font-mono font-bold text-slatebrand-700">{c.id}</td>
                          <td className="px-4 py-2 font-semibold text-slate-900">{c.name}</td>
                          <td className="px-4 py-2 text-slate-600">{c.city || '—'} · {c.phone || '—'}</td>
                          <td className="px-4 py-2 text-right font-mono tabular-nums">{fmtCurr(c.openingBalance)}</td>
                          <td className="px-4 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                if (usage.totalEntries > 0) {
                                  onNotify(`Cannot remove "${c.name}" — referenced in ${usage.breakdown.join(', ')}.`, 'error');
                                  return;
                                }
                                onConfirmAction({
                                  title: `Remove Customer "${c.name}"?`,
                                  message: `Remove ${c.name} (${c.id}) permanently?`,
                                  okLabel: 'Remove',
                                  onConfirm: () => {
                                    setState(prev => ({
                                      ...prev,
                                      customers: prev.customers.filter(x => x.id !== c.id)
                                    }));
                                    onNotify(`Customer ${c.name} removed.`, 'info');
                                  }
                                });
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                                usage.totalEntries === 0
                                  ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                  : 'text-rose-700/50 bg-rose-50/60 border border-rose-100'
                              }`}
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Remove</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Vendors */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">06B. Suppliers &amp; Vendors</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Add raw metal, oil, consumable, and trading item suppliers along with opening payable balances.
              </p>
            </div>
            <form
              onSubmit={e => {
                e.preventDefault();
                const name = vendName.trim();
                if (!name) return;
                if (state.vendors.some(v => v.name.toLowerCase() === name.toLowerCase())) {
                  onNotify('Vendor already exists.', 'error');
                  return;
                }
                const id = nextId('VND', state.vendors);
                setState(prev => ({
                  ...prev,
                  vendors: [...prev.vendors, { id, name, category: vendCat.trim() || 'Raw Material', phone: vendPhone.trim(), openingBalance: Number(vendOpening) || 0 }]
                }));
                onNotify(`Vendor "${name}" added.`, 'success');
                setVendName('');
                setVendPhone('');
                setVendOpening(0);
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Vendor Name *</label>
                <input
                  type="text"
                  value={vendName}
                  onChange={e => setVendName(e.target.value)}
                  placeholder="e.g. Punjab Ingots Co."
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <input
                  type="text"
                  value={vendCat}
                  onChange={e => setVendCat(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                <input
                  type="text"
                  value={vendPhone}
                  onChange={e => setVendPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Payable (Rs.)</label>
                <div className="flex gap-2">
                  <NumericInput
                    value={vendOpening}
                    onValueChange={setVendOpening}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shrink-0 whitespace-nowrap"
                  >
                    + Add
                  </button>
                </div>
              </div>
            </form>

            <div className="border-t border-slate-200 pt-3 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2 font-semibold">ID</th>
                    <th className="px-4 py-2 font-semibold">Name</th>
                    <th className="px-4 py-2 font-semibold">Category &amp; Phone</th>
                    <th className="px-4 py-2 font-semibold text-right">Opening Payable</th>
                    <th className="px-4 py-2 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.vendors.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                        No vendors added yet.
                      </td>
                    </tr>
                  ) : (
                    state.vendors.map(v => {
                      const usage = getVendorUsageSummary(state, v);
                      return (
                        <tr key={v.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2 font-mono font-bold text-slatebrand-700">{v.id}</td>
                          <td className="px-4 py-2 font-semibold text-slate-900">{v.name}</td>
                          <td className="px-4 py-2 text-slate-600">{v.category} · {v.phone || '—'}</td>
                          <td className="px-4 py-2 text-right font-mono tabular-nums">{fmtCurr(v.openingBalance)}</td>
                          <td className="px-4 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                if (usage.totalEntries > 0) {
                                  onNotify(`Cannot remove "${v.name}" — referenced in ${usage.breakdown.join(', ')}.`, 'error');
                                  return;
                                }
                                onConfirmAction({
                                  title: `Remove Vendor "${v.name}"?`,
                                  message: `Remove ${v.name} (${v.id}) permanently?`,
                                  okLabel: 'Remove',
                                  onConfirm: () => {
                                    setState(prev => ({
                                      ...prev,
                                      vendors: prev.vendors.filter(x => x.id !== v.id)
                                    }));
                                    onNotify(`Vendor ${v.name} removed.`, 'info');
                                  }
                                });
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                                usage.totalEntries === 0
                                  ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                  : 'text-rose-700/50 bg-rose-50/60 border border-rose-100'
                              }`}
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Remove</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* STEP 7: STAFF WAGES (DAILY / MONTHLY) & FIXED ASSETS */}
      {step === 7 && (
        <div className="space-y-6">
          {/* Employees */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">07A. Staff Wages &amp; Machine Operators</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Set <strong>Daily Wages</strong> and <strong>Monthly Salaries</strong> here. Piece-rate amounts are NOT stored on staff — they are configured per item in Step 2 (Item Master).
              </p>
            </div>
            <form
              onSubmit={e => {
                e.preventDefault();
                const name = empName.trim();
                if (!name) return;
                if (state.employees.some(emp => emp.name.toLowerCase() === name.toLowerCase())) {
                  onNotify('Employee already exists.', 'error');
                  return;
                }
                const id = nextId('EMP', state.employees);
                const savedRate = empWageType === 'Piece-Rate' ? 0 : Math.max(0, Number(empRate) || 0);
                setState(prev => ({
                  ...prev,
                  employees: [
                    ...prev.employees,
                    {
                      id,
                      name,
                      role: empRole.trim(),
                      machine: empMachine.trim(),
                      wageType: empWageType,
                      defaultRate: savedRate,
                      loanBalance: Number(empLoan) || 0
                    }
                  ]
                }));
                onNotify(`Staff "${name}" added.`, 'success');
                setEmpName('');
                setEmpLoan(0);
              }}
              className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Name *</label>
                <input
                  type="text"
                  value={empName}
                  onChange={e => setEmpName(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                <input
                  type="text"
                  value={empRole}
                  onChange={e => setEmpRole(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Machine / Bay</label>
                <input
                  type="text"
                  value={empMachine}
                  onChange={e => setEmpMachine(e.target.value)}
                  placeholder="e.g. Die Casting KDK-150"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Pay Basis</label>
                <select
                  value={empWageType}
                  onChange={e => {
                    const nextType = e.target.value as 'Daily Wage' | 'Monthly Salary' | 'Piece-Rate';
                    setEmpWageType(nextType);
                    if (nextType === 'Daily Wage' && empRate === 0) setEmpRate(1200);
                    if (nextType === 'Monthly Salary' && empRate < 5000) setEmpRate(35000);
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Daily Wage">Daily Wage</option>
                  <option value="Monthly Salary">Monthly Salary</option>
                  <option value="Piece-Rate">Piece-Rate (Set on Item Master)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {empWageType === 'Monthly Salary'
                    ? 'Monthly Salary (Rs.)'
                    : empWageType === 'Daily Wage'
                      ? 'Daily Wage (Rs.)'
                      : 'Piece Rate Basis'}
                </label>
                {empWageType === 'Piece-Rate' ? (
                  <input
                    type="text"
                    value="Set per Item (Step 2)"
                    disabled
                    className="w-full px-3 py-2 text-xs font-medium text-slate-500 border border-slate-300 rounded-lg bg-slate-100"
                  />
                ) : (
                  <NumericInput
                    min={0}
                    value={empRate}
                    onValueChange={setEmpRate}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Loan</label>
                <div className="flex gap-2">
                  <NumericInput
                    min={0}
                    value={empLoan}
                    onValueChange={setEmpLoan}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shrink-0"
                  >
                    + Add
                  </button>
                </div>
              </div>
            </form>

            <div className="border-t border-slate-200 pt-3 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2 font-semibold">ID</th>
                    <th className="px-4 py-2 font-semibold">Name</th>
                    <th className="px-4 py-2 font-semibold">Role &amp; Machine</th>
                    <th className="px-4 py-2 font-semibold">Pay Basis</th>
                    <th className="px-4 py-2 font-semibold text-right">Wage / Salary</th>
                    <th className="px-4 py-2 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.employees.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                        No staff added yet. Add daily wage or salaried staff above.
                      </td>
                    </tr>
                  ) : (
                    state.employees.map(emp => {
                      const usage = getEmployeeUsageSummary(state, emp);
                      return (
                        <tr key={emp.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2 font-mono font-bold text-slatebrand-700">{emp.id}</td>
                          <td className="px-4 py-2 font-semibold text-slate-900">{emp.name}</td>
                          <td className="px-4 py-2 text-slate-600">{emp.role} · {emp.machine || '—'}</td>
                          <td className="px-4 py-2 text-slate-700">{emp.wageType}</td>
                          <td className="px-4 py-2 text-right font-mono tabular-nums">
                            {emp.wageType === 'Piece-Rate' ? (
                              <span className="text-[11px] font-sans text-slate-500">Per Item Rate</span>
                            ) : (
                              <>
                                {fmtCurr(emp.defaultRate)}
                                <span className="text-[11px] font-sans text-slate-500">
                                  {emp.wageType === 'Monthly Salary' ? '/mo' : '/day'}
                                </span>
                              </>
                            )}
                          </td>
                          <td className="px-4 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                if (usage.totalEntries > 0) {
                                  onNotify(`Cannot remove "${emp.name}" — referenced in ${usage.breakdown.join(', ')}.`, 'error');
                                  return;
                                }
                                onConfirmAction({
                                  title: `Remove Employee "${emp.name}"?`,
                                  message: `Remove ${emp.name} (${emp.id}) permanently?`,
                                  okLabel: 'Remove',
                                  onConfirm: () => {
                                    setState(prev => ({
                                      ...prev,
                                      employees: prev.employees.filter(x => x.id !== emp.id)
                                    }));
                                    onNotify(`Employee ${emp.name} removed.`, 'info');
                                  }
                                });
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                                usage.totalEntries === 0
                                  ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                  : 'text-rose-700/50 bg-rose-50/60 border border-rose-100'
                              }`}
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Remove</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Fixed Assets / Machinery */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">07B. Factory Machinery, Dies &amp; Fixed Assets</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Register machines, furnaces, dies, and equipment. Active machinery automatically populates Item machine assignments.
              </p>
            </div>
            <form
              onSubmit={e => {
                e.preventDefault();
                const clean = assetName.trim();
                if (!clean) return;
                if ((state.assets || []).some(a => a.name.toLowerCase() === clean.toLowerCase())) {
                  onNotify(`Asset "${clean}" already exists.`, 'error');
                  return;
                }
                const id = nextId('AST', state.assets || []);
                setState(prev => ({
                  ...prev,
                  assets: [
                    ...(prev.assets || []),
                    {
                      id,
                      name: clean,
                      category: assetCat,
                      purchaseDate: today,
                      purchaseValue: Math.max(0, Number(assetValue) || 0),
                      locationSection: assetLocation.trim() || 'Factory Floor',
                      serialOrCode: assetSerial.trim(),
                      status: assetStatus,
                      notes: ''
                    }
                  ]
                }));
                onNotify(`Asset "${clean}" (${id}) added.`, 'success');
                setAssetName('');
                setAssetValue('');
                setAssetSerial('');
              }}
              className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Asset / Machine *</label>
                <input
                  type="text"
                  value={assetName}
                  onChange={e => setAssetName(e.target.value)}
                  placeholder="e.g. Die Casting KDK-150"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <select
                  value={assetCat}
                  onChange={e => setAssetCat(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Machinery & Equipment">Machinery &amp; Equipment</option>
                  <option value="Dies & Molds">Dies &amp; Molds</option>
                  <option value="Tools & Fixtures">Tools &amp; Fixtures</option>
                  <option value="Vehicles">Vehicles</option>
                  <option value="Building & Premises">Building &amp; Premises</option>
                  <option value="Office & IT">Office &amp; IT</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Section / Location</label>
                <input
                  type="text"
                  value={assetLocation}
                  onChange={e => setAssetLocation(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Serial / Tag</label>
                <input
                  type="text"
                  value={assetSerial}
                  onChange={e => setAssetSerial(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                <select
                  value={assetStatus}
                  onChange={e => setAssetStatus(e.target.value as AssetStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Active">Active</option>
                  <option value="Under Maintenance">Under Maintenance</option>
                  <option value="Retired">Retired</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Book Value (Rs.)</label>
                <div className="flex gap-2">
                  <NumericInput
                    min={0}
                    value={assetValue}
                    onValueChange={v => setAssetValue(v > 0 ? String(v) : '')}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shrink-0"
                  >
                    + Add
                  </button>
                </div>
              </div>
            </form>

            <div className="border-t border-slate-200 pt-3 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2 font-semibold">ID</th>
                    <th className="px-4 py-2 font-semibold">Asset Name</th>
                    <th className="px-4 py-2 font-semibold">Category &amp; Location</th>
                    <th className="px-4 py-2 font-semibold text-right">Value</th>
                    <th className="px-4 py-2 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(state.assets || []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                        No machinery or fixed assets added yet.
                      </td>
                    </tr>
                  ) : (
                    (state.assets || []).map(a => (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2 font-mono font-bold text-slatebrand-700">{a.id}</td>
                        <td className="px-4 py-2 font-semibold text-slate-900">{a.name}</td>
                        <td className="px-4 py-2 text-slate-600">{a.category} · {a.locationSection}</td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">{fmtCurr(a.purchaseValue)}</td>
                        <td className="px-4 py-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              onConfirmAction({
                                title: `Remove Asset "${a.name}"?`,
                                message: `Remove ${a.name} (${a.id}) permanently?`,
                                okLabel: 'Remove',
                                onConfirm: () => {
                                  setState(prev => ({
                                    ...prev,
                                    assets: (prev.assets || []).filter(x => x.id !== a.id)
                                  }));
                                  onNotify(`Asset ${a.name} removed.`, 'info');
                                }
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* STEP 8: REVIEW & LAUNCH */}
      {step === 8 && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">08. Review Factory &amp; Trading Setup</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Review your configured masters and dated opening stocks. Click any step above or Edit button below to adjust or remove entries before launching.
                </p>
              </div>
              <button
                type="button"
                onClick={onFinish}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Finish Setup &amp; Open Dashboard</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-slatebrand-700" />
                    Material &amp; Standards
                  </span>
                  <button type="button" onClick={() => setStep(1)} className="text-[11px] font-semibold text-slatebrand-700 hover:underline">
                    Edit
                  </button>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                  {state.materials.length} / {state.standards.length}
                </div>
                <div className="text-xs text-slate-500">Materials &amp; consumables / standards</div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-slatebrand-700" />
                    Item Master
                  </span>
                  <button type="button" onClick={() => setStep(2)} className="text-[11px] font-semibold text-slatebrand-700 hover:underline">
                    Edit
                  </button>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900">{manufacturedItems.length} item(s)</div>
                <div className="text-xs text-slate-500">Manufactured finished goods &amp; piece rates</div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <ShoppingBag className="w-3.5 h-3.5 text-slatebrand-700" />
                    Trading Items
                  </span>
                  <button type="button" onClick={() => setStep(3)} className="text-[11px] font-semibold text-slatebrand-700 hover:underline">
                    Edit
                  </button>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900">{tradingItems.length} item(s)</div>
                <div className="text-xs text-slate-500">Ready goods bought &amp; sold</div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <Boxes className="w-3.5 h-3.5 text-slatebrand-700" />
                    Stock Pile
                  </span>
                  <button type="button" onClick={() => setStep(4)} className="text-[11px] font-semibold text-slatebrand-700 hover:underline">
                    Edit
                  </button>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                  {wizardRawPools.length} / {wizardConsumablePools.length} / {state.finishedGoods.length}
                </div>
                <div className="text-xs text-slate-500 font-mono tabular-nums">
                  {fmtNum(totalRawKg, 1)} kg raw · {fmtNum(totalConsLtr, 1)} Ltr · {fmtNum(totalFgPcs)} FG pcs
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 text-slatebrand-700" />
                    Cash &amp; Banks
                  </span>
                  <button type="button" onClick={() => setStep(5)} className="text-[11px] font-semibold text-slatebrand-700 hover:underline">
                    Edit
                  </button>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900">{fmtCurr(totalOpeningCashBank)}</div>
                <div className="text-xs text-slate-500">{state.accounts.length} account(s) configured</div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-slatebrand-700" />
                    Customers &amp; Vendors
                  </span>
                  <button type="button" onClick={() => setStep(6)} className="text-[11px] font-semibold text-slatebrand-700 hover:underline">
                    Edit
                  </button>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                  {state.customers.length} / {state.vendors.length}
                </div>
                <div className="text-xs text-slate-500">
                  Recv {fmtCurr(totalCustomerOpening)} · Pay {fmtCurr(totalVendorOpening)}
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5 text-slatebrand-700" />
                    Staff &amp; Assets
                  </span>
                  <button type="button" onClick={() => setStep(7)} className="text-[11px] font-semibold text-slatebrand-700 hover:underline">
                    Edit
                  </button>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                  {state.employees.length} staff / {(state.assets || []).length} asset(s)
                </div>
                <div className="text-xs text-slate-500">
                  Asset book value: {fmtCurr(totalAssetValue)} · Preloaded expense heads: {(state.expenseCategories || []).length}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Step Navigation Footer */}
      <div className="bg-white rounded-xl border border-slate-200 px-6 py-4 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setStep(s => Math.max(1, s - 1))}
          disabled={step === 1}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Previous</span>
        </button>
        <div className="text-xs font-medium text-slate-500 hidden sm:block">
          {WIZARD_STEPS[step - 1].title}
        </div>
        {step < WIZARD_STEPS.length ? (
          <button
            type="button"
            onClick={() => setStep(s => Math.min(WIZARD_STEPS.length, s + 1))}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg transition whitespace-nowrap"
          >
            <span>Next Step</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onFinish}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition whitespace-nowrap"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Finish &amp; Open Dashboard</span>
          </button>
        )}
      </div>
    </div>
  );
};
