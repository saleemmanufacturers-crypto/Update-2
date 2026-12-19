import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Flag,
  History,
  Landmark,
  Layers,
  ListChecks,
  Lock,
  Pencil,
  Plus,
  Receipt,
  Sliders,
  Trash2,
  Truck,
  UserCheck,
  Users,
  Wrench,
  X
} from 'lucide-react';
import { ExportButtons, FilterBar, NumericInput } from '../components/SharedUI';
import { resolveConsumptionFlag } from '../actions';
import {
  getAccountUsageSummary,
  getConsumableMasters,
  getCustomerUsageSummary,
  getEmployeeUsageSummary,
  getMaterialUsageSummary,
  getRawMaterialMasters,
  getStandardById,
  getStandardUsageSummary,
  getVendorUsageSummary,
  isConsumablePool
} from '../engine';
import type {
  AssetCategory,
  AssetStatus,
  ConfigSubTab,
  ConsumptionFlag,
  ERPState,
  MaterialStandard,
  ToastType
} from '../types';
import { downloadSpreadsheet, fmtCurr, fmtNum, matchesDateRange, matchesSearch, nextId } from '../utils';

interface ConfigurationsViewProps {
  state: ERPState;
  setState: React.Dispatch<React.SetStateAction<ERPState>>;
  subTab: ConfigSubTab;
  onChangeSubTab: (tab: ConfigSubTab) => void;
  onNotify: (msg: string, type?: ToastType) => void;
  onConfirmAction: (opts: { title: string; message: string; okLabel?: string; onConfirm: () => void }) => void;
  onOpenStandardEditor: (mode: 'edit' | 'new', std?: Partial<MaterialStandard>) => void;
  onOpenWizard?: () => void;
  onOpenMaterialLedger?: (poolId: string) => void;
}

export const ConfigurationsView: React.FC<ConfigurationsViewProps> = ({
  state,
  setState,
  subTab,
  onChangeSubTab,
  onNotify,
  onConfirmAction,
  onOpenStandardEditor,
  onOpenWizard,
  onOpenMaterialLedger
}) => {
  // Materials & Consumables forms
  const [newMaterialName, setNewMaterialName] = useState('');
  const [newMaterialUnit, setNewMaterialUnit] = useState<'KG' | 'Pcs'>('KG');
  const [newConsumableName, setNewConsumableName] = useState('');
  const [newConsumableUnit, setNewConsumableUnit] = useState<'Ltr' | 'KG' | 'Pcs'>('Ltr');

  const rawMaterialMasters = useMemo(() => getRawMaterialMasters(state), [state.materials]);
  const consumableMasters = useMemo(() => getConsumableMasters(state), [state.materials]);

  // Material History filters
  const [mhFilters, setMhFilters] = useState<Record<string, string>>({
    dateFrom: '',
    dateTo: '',
    materialName: 'All',
    eventType: 'All',
    search: ''
  });

  // Customers form
  const [editingCustId, setEditingCustId] = useState<string | null>(null);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custCity, setCustCity] = useState('Gujrat');
  const [custOpening, setCustOpening] = useState(0);

  // Vendors form
  const [editingVendId, setEditingVendId] = useState<string | null>(null);
  const [vendName, setVendName] = useState('');
  const [vendCat, setVendCat] = useState('Raw Material');
  const [vendPhone, setVendPhone] = useState('');
  const [vendOpening, setVendOpening] = useState(0);

  // Accounts form
  const [editingAccId, setEditingAccId] = useState<string | null>(null);
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<'Cash' | 'Bank'>('Bank');
  const [accNo, setAccNo] = useState('');
  const [accOpening, setAccOpening] = useState(0);

  // Employees form
  const [editingEmpId, setEditingEmpId] = useState<string | null>(null);
  const [empName, setEmpName] = useState('');
  const [empRole, setEmpRole] = useState('Die-Casting Operator');
  const [empMachine, setEmpMachine] = useState('Die Casting KDK-150');
  const [empWageType, setEmpWageType] = useState<'Piece-Rate' | 'Daily Wage' | 'Monthly Salary'>('Daily Wage');
  const [empRate, setEmpRate] = useState(1200);
  const [empLoan, setEmpLoan] = useState(0);

  // Expenses master form
  const [expCatName, setExpCatName] = useState('');
  const [expCatExpenseType, setExpCatExpenseType] = useState<'General' | 'Utilities'>('General');
  const [expCatAllocType, setExpCatAllocType] = useState('Factory Overhead (Allocatable)');
  const [expCatCostCenter, setExpCatCostCenter] = useState('Factory Floor');
  const [expCatNotes, setExpCatNotes] = useState('');
  const [editingExpCatId, setEditingExpCatId] = useState<string | null>(null);
  const [expCatSearch, setExpCatSearch] = useState('');

  // Assets master form
  const [assetName, setAssetName] = useState('');
  const [assetCategory, setAssetCategory] = useState<AssetCategory | string>('Machinery & Equipment');
  const [assetPurchaseDate, setAssetPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [assetValue, setAssetValue] = useState<string>('');
  const [assetLocation, setAssetLocation] = useState('');
  const [assetSerial, setAssetSerial] = useState('');
  const [assetStatus, setAssetStatus] = useState<AssetStatus>('Active');
  const [assetNotes, setAssetNotes] = useState('');
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [assetSearch, setAssetSearch] = useState('');
  const [assetCatFilter, setAssetCatFilter] = useState('All');

  const pendingFlags = useMemo(
    () => (state.consumptionFlags || []).filter(f => f.status === 'Pending'),
    [state.consumptionFlags]
  );

  const tabs: Array<{ id: ConfigSubTab; label: string; icon: React.FC<{ className?: string }>; badge?: number }> = [
    { id: 'materials', label: 'Materials', icon: Layers },
    { id: 'standards', label: 'Live Consumption', icon: Sliders, badge: pendingFlags.length || undefined },
    { id: 'material_history', label: 'Material History', icon: History },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'vendors', label: 'Vendors', icon: Truck },
    { id: 'accounts', label: 'Cash & Banks', icon: Landmark },
    { id: 'employees', label: 'Employees', icon: UserCheck },
    { id: 'expenses', label: 'Expenses', icon: Receipt },
    { id: 'assets', label: 'Assets', icon: Wrench }
  ];

  // ---------------------------------------------------------------------------
  // Handlers: Materials & Standards
  // ---------------------------------------------------------------------------
  const handleAddMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newMaterialName.trim();
    if (!clean) {
      onNotify('Please enter a raw material name.', 'error');
      return;
    }
    if (state.materials.some(m => m.name.toLowerCase() === clean.toLowerCase())) {
      onNotify(`Material "${clean}" already exists.`, 'error');
      return;
    }
    const matId = nextId('MAT', rawMaterialMasters);
    const nowDate = new Date().toISOString().slice(0, 10);
    const nowTs = new Date().toISOString().slice(0, 16).replace('T', ' ');
    setState(prev => ({
      ...prev,
      materials: [...prev.materials, { id: matId, name: clean, kind: 'Raw Material', unit: newMaterialUnit }],
      materialHistory: [
        {
          id: nextId('MH', prev.materialHistory),
          date: nowDate,
          timestamp: nowTs,
          materialId: matId,
          materialName: clean,
          eventType: 'Raw Material Added',
          standardId: '',
          details: `Added base raw material "${clean}" (${matId}, ${newMaterialUnit})`
        },
        ...prev.materialHistory
      ]
    }));
    onNotify(`Raw material "${clean}" (${matId}) saved. Click its name to link consumables & define its standard.`, 'success');
    setNewMaterialName('');
  };

  const handleAddConsumable = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newConsumableName.trim();
    if (!clean) {
      onNotify('Please enter a consumable name.', 'error');
      return;
    }
    if (state.materials.some(m => m.name.toLowerCase() === clean.toLowerCase())) {
      onNotify(`"${clean}" already exists in Materials / Consumables.`, 'error');
      return;
    }
    const conId = nextId('CON', consumableMasters);
    const nowDate = new Date().toISOString().slice(0, 10);
    const nowTs = new Date().toISOString().slice(0, 16).replace('T', ' ');
    setState(prev => ({
      ...prev,
      materials: [...prev.materials, { id: conId, name: clean, kind: 'Consumable', unit: newConsumableUnit }],
      materialHistory: [
        {
          id: nextId('MH', prev.materialHistory),
          date: nowDate,
          timestamp: nowTs,
          materialId: conId,
          materialName: clean,
          eventType: 'Consumable Added',
          standardId: '',
          details: `Added consumable "${clean}" (${conId}, ${newConsumableUnit})`
        },
        ...prev.materialHistory
      ]
    }));
    onNotify(`Consumable "${clean}" (${conId}) added. You can now link it to base material standards.`, 'success');
    setNewConsumableName('');
  };

  const handleDeleteMaterial = (matId: string) => {
    const mat = state.materials.find(m => m.id === matId);
    if (!mat) return;
    const usage = getMaterialUsageSummary(state, mat);
    if (usage.totalEntries > 0) {
      onNotify(
        `Cannot remove "${mat.name}" — referenced in ${usage.breakdown.join(', ')}.`,
        'error'
      );
      return;
    }
    onConfirmAction({
      title: `Remove Material ${mat.name}?`,
      message: `No standards, items, or stock pools depend on ${mat.name}. Remove it permanently?`,
      okLabel: 'Remove Material',
      onConfirm: () => {
        const nowDate = new Date().toISOString().slice(0, 10);
        const nowTs = new Date().toISOString().slice(0, 16).replace('T', ' ');
        setState(prev => ({
          ...prev,
          materials: prev.materials.filter(m => m.id !== matId),
          materialHistory: [
            {
              id: nextId('MH', prev.materialHistory),
              date: nowDate,
              timestamp: nowTs,
              materialId: mat.id,
              materialName: mat.name,
              eventType: 'Material Removed',
              standardId: '',
              details: `Removed unused material "${mat.name}" (${mat.id})`
            },
            ...prev.materialHistory
          ]
        }));
        onNotify(`Material ${mat.name} removed.`, 'info');
      }
    });
  };

  const handleDeleteStandard = (std: MaterialStandard) => {
    const usage = getStandardUsageSummary(state, std);
    if (usage.totalEntries > 0) {
      onNotify(
        `Cannot delete "${std.id}" (${std.material}) — referenced in ${usage.breakdown.join(', ')}.`,
        'error'
      );
      return;
    }
    onConfirmAction({
      title: `Delete Standard ${std.id}?`,
      message: `Remove ${std.id} (${std.material} · ${std.processType}) permanently?${
        std.isDefault ? ' Another remaining standard will automatically become the default.' : ''
      }`,
      okLabel: 'Delete Standard',
      onConfirm: () => {
        const nowDate = new Date().toISOString().slice(0, 10);
        const nowTs = new Date().toISOString().slice(0, 16).replace('T', ' ');
        setState(prev => {
          let nextStds = prev.standards.filter(s => s.id !== std.id);
          if (nextStds.length > 0 && !nextStds.some(s => s.isDefault)) {
            nextStds = nextStds.map((s, idx) => (idx === 0 ? { ...s, isDefault: true } : s));
          }
          const summaryStr = `Deleted standard ${std.id} (${std.material} · ${std.processType})`;
          return {
            ...prev,
            standards: nextStds,
            consumptionFlags: (prev.consumptionFlags || []).filter(f => f.standardId !== std.id),
            standardLogs: [
              {
                id: nextId('SLOG', prev.standardLogs),
                date: nowDate,
                timestamp: nowTs,
                action: 'Deleted',
                standardId: std.id,
                materialId: std.materialId || '',
                material: std.material,
                processType: std.processType,
                changeSummary: summaryStr
              },
              ...prev.standardLogs
            ],
            materialHistory: [
              {
                id: nextId('MH', prev.materialHistory),
                date: nowDate,
                timestamp: nowTs,
                materialId: std.materialId || '',
                materialName: std.material,
                eventType: 'Standard Deleted',
                standardId: std.id,
                details: summaryStr
              },
              ...prev.materialHistory
            ]
          };
        });
        onNotify(`Standard ${std.id} (${std.material}) deleted.`, 'info');
      }
    });
  };

  const handleResolveFlag = (flag: ConsumptionFlag, decision: 'update' | 'skip') => {
    const targetStd = getStandardById(state, flag.standardId);
    let errMsg = '';
    setState(prev => {
      const res = resolveConsumptionFlag(prev, flag.id, decision);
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
    onNotify(
      decision === 'update'
        ? `Updated ${targetStd.id} ${flag.materialName} standard to ${flag.suggestedLiveRate} ${flag.rateLabel}.`
        : `Skipped flag ${flag.id}; current standard kept.`,
      decision === 'update' ? 'success' : 'info'
    );
  };

  const filteredMh = useMemo(() => {
    return (state.materialHistory || []).filter(
      h =>
        matchesDateRange(h.date, mhFilters.dateFrom, mhFilters.dateTo) &&
        (mhFilters.materialName === 'All' || h.materialName === mhFilters.materialName) &&
        (mhFilters.eventType === 'All' || h.eventType === mhFilters.eventType) &&
        matchesSearch(mhFilters.search, [h.id, h.materialName, h.eventType, h.standardId, h.details])
    );
  }, [state.materialHistory, mhFilters]);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 p-2 shadow-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map(t => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition whitespace-nowrap shrink-0 ${
                  active ? 'bg-slatebrand-700 text-white shadow-xs' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {t.badge ? (
                  <span className="ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-white">
                    {t.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        {onOpenWizard && (
          <button
            type="button"
            onClick={onOpenWizard}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slatebrand-800 bg-slatebrand-50 hover:bg-slatebrand-100 border border-slatebrand-200 rounded-lg transition whitespace-nowrap shrink-0"
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>Step-by-Step Setup Wizard</span>
          </button>
        )}
      </div>

      {/* MATERIALS TAB */}
      {subTab === 'materials' && (
        <div className="space-y-6">
          {/* Separate Add Forms: Base Raw Material vs Consumables */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
                <h3 className="text-sm font-bold text-slate-900">1. Add Base Raw Material / Alloy</h3>
              </div>
              <form onSubmit={handleAddMaterial} className="p-5 flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Raw Material Name *</label>
                  <input
                    type="text"
                    value={newMaterialName}
                    onChange={e => setNewMaterialName(e.target.value)}
                    placeholder="e.g. Steel Sheet (CRCA) or Brass Alloy"
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="w-28">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
                  <select
                    value={newMaterialUnit}
                    onChange={e => setNewMaterialUnit(e.target.value as 'KG' | 'Pcs')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="KG">KG</option>
                    <option value="Pcs">Pcs</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Raw Material</span>
                </button>
              </form>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
                <h3 className="text-sm font-bold text-slate-900">2. Add Process Consumable</h3>
              </div>
              <form onSubmit={handleAddConsumable} className="p-5 flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Consumable Name *</label>
                  <input
                    type="text"
                    value={newConsumableName}
                    onChange={e => setNewConsumableName(e.target.value)}
                    placeholder="e.g. Furnace Oil, Lube Oil, Flux, Crucible"
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="w-28">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
                  <select
                    value={newConsumableUnit}
                    onChange={e => setNewConsumableUnit(e.target.value as 'Ltr' | 'KG' | 'Pcs')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Ltr">Ltr</option>
                    <option value="KG">KG</option>
                    <option value="Pcs">Pcs</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-xs whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Consumable</span>
                </button>
              </form>
            </div>
          </div>

          {/* Separate Directories: Base Raw Materials & Process Consumables */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-sm text-slate-900">
                  Base Raw Materials Directory ({rawMaterialMasters.length})
                </span>
                <button
                  type="button"
                  onClick={() => onOpenStandardEditor('new')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Standard</span>
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 font-semibold">ID</th>
                      <th className="px-4 py-3 font-semibold">Raw Material</th>
                      <th className="px-4 py-3 font-semibold">Linked Standard(s)</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rawMaterialMasters.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                          No base raw materials added yet. Add a raw material above to create standards.
                        </td>
                      </tr>
                    ) : (
                      rawMaterialMasters.map(mat => {
                        const usage = getMaterialUsageSummary(state, mat);
                        const linkedStds = state.standards.filter(
                          s => s.materialId === mat.id || s.material.toLowerCase() === mat.name.toLowerCase()
                        );
                        const primaryStd = linkedStds[0];
                        const matchingPools = (state.rawMaterials || []).filter(
                          r =>
                            !isConsumablePool(state, r) &&
                            (r.materialId === mat.id ||
                              r.name.trim().toLowerCase() === mat.name.trim().toLowerCase() ||
                              linkedStds.some(s => s.id === r.standardId))
                        );
                        return (
                          <tr key={mat.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3 font-mono font-bold text-slatebrand-700 whitespace-nowrap">
                              {mat.id}
                              <div className="text-[10px] font-normal text-slate-500">{mat.unit || 'KG'}</div>
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => {
                                  if (matchingPools.length > 0 && onOpenMaterialLedger) {
                                    onOpenMaterialLedger(matchingPools[0].id);
                                  } else if (primaryStd) {
                                    onOpenStandardEditor('edit', primaryStd);
                                  } else {
                                    onOpenStandardEditor('new', { material: mat.name, materialId: mat.id });
                                  }
                                }}
                                title={
                                  matchingPools.length > 0
                                    ? `Open Stock Ledger for ${mat.name}`
                                    : `Define Standard for ${mat.name}`
                                }
                                className="inline-flex items-center gap-1.5 font-bold text-slatebrand-700 hover:underline text-left"
                              >
                                <span>{mat.name}</span>
                                {matchingPools.length > 0 && <BookOpen className="w-3.5 h-3.5 opacity-65 shrink-0" />}
                              </button>
                              {matchingPools.length > 0 && onOpenMaterialLedger && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {matchingPools.map(mp => (
                                    <button
                                      key={mp.id}
                                      type="button"
                                      onClick={() => onOpenMaterialLedger(mp.id)}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slatebrand-50 hover:bg-slatebrand-100 text-slatebrand-800 border border-slatebrand-200 text-[10px] font-medium"
                                    >
                                      <span>
                                        {mp.name} ({mp.ownershipType === 'Party Material' ? mp.partyName : 'Own'})
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {linkedStds.length === 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => onOpenStandardEditor('new', { material: mat.name, materialId: mat.id })}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 font-semibold"
                                  >
                                    <Plus className="w-3 h-3" />
                                    <span>Add Standard</span>
                                  </button>
                                ) : (
                                  linkedStds.map(s => (
                                    <button
                                      key={s.id}
                                      type="button"
                                      onClick={() => onOpenStandardEditor('edit', s)}
                                      title={`Review or edit ${s.id} (${s.processType})`}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slatebrand-50 text-slate-800 hover:text-slatebrand-800 border border-slate-200 hover:border-slatebrand-300 font-mono transition"
                                    >
                                      <span>{s.id} ({s.processType})</span>
                                      <Pencil className="w-2.5 h-2.5 opacity-70" />
                                    </button>
                                  ))
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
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
                                  onClick={() => handleDeleteMaterial(mat.id)}
                                  title={
                                    usage.totalEntries > 0
                                      ? `Referenced in: ${usage.breakdown.join(', ')}`
                                      : `Remove ${mat.name}`
                                  }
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

            <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                <span className="font-bold text-sm text-slate-900">
                  Process Consumables Directory ({consumableMasters.length})
                </span>
                <span className="text-[11px] text-slate-500">Allocated when physically consumed</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 font-semibold">ID</th>
                      <th className="px-4 py-3 font-semibold">Consumable</th>
                      <th className="px-4 py-3 font-semibold">Unit</th>
                      <th className="px-4 py-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {consumableMasters.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                          No consumables added yet. Add Furnace Oil, Lube Oil, Crucibles, or Flux above.
                        </td>
                      </tr>
                    ) : (
                      consumableMasters.map(con => {
                        const usage = getMaterialUsageSummary(state, con);
                        const matchingConsPools = (state.rawMaterials || []).filter(
                          r =>
                            isConsumablePool(state, r) &&
                            (r.materialId === con.id ||
                              r.name.trim().toLowerCase() === con.name.trim().toLowerCase() ||
                              r.name.toLowerCase().includes(con.name.trim().toLowerCase()))
                        );
                        return (
                          <tr key={con.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3 font-mono font-bold text-amber-700 whitespace-nowrap">{con.id}</td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => {
                                  if (matchingConsPools.length > 0 && onOpenMaterialLedger) {
                                    onOpenMaterialLedger(matchingConsPools[0].id);
                                  } else {
                                    onNotify(
                                      `No stock pool found for "${con.name}" yet. Add one in Consumable Items Inventory to open its ledger.`,
                                      'info'
                                    );
                                  }
                                }}
                                title={
                                  matchingConsPools.length > 0
                                    ? `Open Stock Ledger for ${con.name}`
                                    : `No stock pool for ${con.name} yet`
                                }
                                className={`inline-flex items-center gap-1.5 font-semibold text-left ${
                                  matchingConsPools.length > 0
                                    ? 'text-amber-800 hover:text-amber-950 hover:underline'
                                    : 'text-slate-800 hover:text-slate-950'
                                }`}
                              >
                                <span>{con.name}</span>
                                {matchingConsPools.length > 0 && <BookOpen className="w-3.5 h-3.5 opacity-65 shrink-0" />}
                              </button>
                              {matchingConsPools.length > 0 && onOpenMaterialLedger && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {matchingConsPools.map(mp => (
                                    <button
                                      key={mp.id}
                                      type="button"
                                      onClick={() => onOpenMaterialLedger(mp.id)}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-medium"
                                    >
                                      <span>
                                        {mp.name} ({fmtNum(mp.qty, 1)} {mp.unit})
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-700">{con.unit || 'Ltr'}</td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleDeleteMaterial(con.id)}
                                title={
                                  usage.totalEntries > 0
                                    ? `Referenced in: ${usage.breakdown.join(', ')}`
                                    : `Remove ${con.name}`
                                }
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

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Configured Material &amp; Process Standards ({state.standards.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Shows base materials, batch basis weight, and manufacturing wastage % norms.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenStandardEditor('new')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Standard</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Standard ID</th>
                    <th className="px-4 py-3 font-semibold">Base Material &amp; Process</th>
                    <th className="px-4 py-3 font-semibold text-right">Batch Basis</th>
                    <th className="px-4 py-3 font-semibold text-right">Wastage %</th>
                    <th className="px-4 py-3 font-semibold">Notes</th>
                    <th className="px-4 py-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.standards.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No Material &amp; Process Standards configured yet. Add a base raw material above and click{' '}
                        <strong>+ Add Standard</strong>.
                      </td>
                    </tr>
                  ) : (
                    state.standards.map(std => {
                      const stdUsage = getStandardUsageSummary(state, std);
                      const canDeleteStd = stdUsage.totalEntries === 0;
                      const deleteTitle =
                        stdUsage.totalEntries > 0
                          ? `Referenced in: ${stdUsage.breakdown.join(', ')}`
                          : `Delete ${std.id}`;
                      return (
                        <tr key={std.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="font-mono font-bold text-slatebrand-700">{std.id}</span>
                            {std.isDefault && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                                Default
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900">{std.material}</div>
                            <div className="text-[11px] text-slate-500">{std.processType}</div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {fmtNum(std.batchBasisKg)} kg
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {Number(std.wastagePct).toFixed(1)}%
                          </td>
                          <td className="px-4 py-3 text-slate-600 max-w-[240px] truncate" title={std.notes}>
                            {std.notes || '—'}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenStandardEditor('edit', std)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Review / Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteStandard(std)}
                                title={deleteTitle}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg transition ${
                                  canDeleteStd
                                    ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                    : 'text-rose-700/50 bg-rose-50/60 hover:bg-rose-50 border border-rose-100'
                                }`}
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete</span>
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

      {/* STANDARDS TAB */}
      {subTab === 'standards' && (
        <div className="space-y-6">
          {pendingFlags.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 border-b border-amber-200 flex items-center gap-2">
                <Flag className="w-4 h-4 text-amber-700" />
                <div>
                  <h3 className="text-sm font-bold text-amber-950">
                    Pending Live Consumption Rate Flags ({pendingFlags.length})
                  </h3>
                  <p className="text-xs text-amber-900">
                    Dip-stick &amp; physical stock checks detected actual consumable burn diverging from configured norms.
                  </p>
                </div>
              </div>
              <div className="divide-y divide-amber-200 bg-white">
                {pendingFlags.map(f => (
                  <div key={f.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-mono font-bold text-slatebrand-700">
                        {f.id} · {f.recId} ({f.date})
                      </div>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        {f.materialName}: Configured <strong>{f.currentDefaultRate}</strong> vs Live Reconciled{' '}
                        <strong className="text-amber-800">{f.suggestedLiveRate}</strong> {f.rateLabel}
                      </div>
                      <div className="text-slate-500">{f.reason}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleResolveFlag(f, 'update')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Update Default Rate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveFlag(f, 'skip')}
                        className="px-3 py-1.5 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                      >
                        Skip
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Configured Material &amp; Process Standards ({state.standards.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onOpenStandardEditor('new')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Standard</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Standard ID</th>
                    <th className="px-4 py-3 font-semibold">Base Material &amp; Process</th>
                    <th className="px-4 py-3 font-semibold text-right">Batch Basis</th>
                    <th className="px-4 py-3 font-semibold text-right">Wastage %</th>
                    <th className="px-4 py-3 font-semibold">Notes</th>
                    <th className="px-4 py-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.standards.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No Material &amp; Process Standards configured yet. Click <strong>+ Add Standard</strong> to create your first standard.
                      </td>
                    </tr>
                  ) : (
                    state.standards.map(std => {
                      const stdUsage = getStandardUsageSummary(state, std);
                      const canDeleteStd = stdUsage.totalEntries === 0;
                      const deleteTitle =
                        stdUsage.totalEntries > 0
                          ? `Referenced in: ${stdUsage.breakdown.join(', ')}`
                          : `Delete ${std.id}`;
                      return (
                        <tr key={std.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="font-mono font-bold text-slatebrand-700">{std.id}</span>
                            {std.isDefault && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                                Default
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900">{std.material}</div>
                            <div className="text-[11px] text-slate-500">{std.processType}</div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {fmtNum(std.batchBasisKg)} kg
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {Number(std.wastagePct).toFixed(1)}%
                          </td>
                          <td className="px-4 py-3 text-slate-600 max-w-[240px] truncate" title={std.notes}>
                            {std.notes || '—'}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenStandardEditor('edit', std)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Review / Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteStandard(std)}
                                title={deleteTitle}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg transition ${
                                  canDeleteStd
                                    ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                    : 'text-rose-700/50 bg-rose-50/60 hover:bg-rose-50 border border-rose-100'
                                }`}
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete</span>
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

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 font-bold text-sm text-slate-900">
              Standard Creation &amp; Change Log ({state.standardLogs.length})
            </div>
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {state.standardLogs.map(log => (
                <div key={log.id} className="px-5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-slatebrand-700 mr-2">{log.id}</span>
                    <span className="font-semibold text-slate-900">{log.action}</span> ·{' '}
                    <span className="text-slate-700">{log.standardId} ({log.material})</span>
                    <div className="text-slate-600 mt-0.5">{log.changeSummary}</div>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">{log.timestamp}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MATERIAL HISTORY TAB */}
      {subTab === 'material_history' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Material &amp; Standard Change History Register</h3>
              <p className="text-xs text-slate-500">Full immutable audit trail of materials added and standard revisions.</p>
            </div>
            <ExportButtons
              onExport={fmt =>
                downloadSpreadsheet(
                  'FoundryCast_Material_History',
                  'Material History',
                  ['Entry ID', 'Timestamp', 'Material', 'Event Type', 'Standard ID', 'Details'],
                  filteredMh.map(h => [h.id, h.timestamp, h.materialName, h.eventType, h.standardId, h.details]),
                  fmt,
                  m => onNotify(m, 'success')
                )
              }
            />
          </div>
          <FilterBar
            filterState={mhFilters}
            onChange={(f, v) => setMhFilters(prev => ({ ...prev, [f]: v }))}
            onReset={() => setMhFilters({ dateFrom: '', dateTo: '', materialName: 'All', eventType: 'All', search: '' })}
            selects={[
              {
                field: 'materialName',
                label: 'Material',
                options: ['All', ...Array.from(new Set(state.materialHistory.map(h => h.materialName).filter(Boolean)))]
              },
              {
                field: 'eventType',
                label: 'Event Type',
                options: ['All', ...Array.from(new Set(state.materialHistory.map(h => h.eventType).filter(Boolean)))]
              }
            ]}
            totalCount={state.materialHistory.length}
            filteredCount={filteredMh.length}
          />
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Log ID / Time</th>
                  <th className="px-4 py-3 font-semibold">Material</th>
                  <th className="px-4 py-3 font-semibold">Event</th>
                  <th className="px-4 py-3 font-semibold">Standard</th>
                  <th className="px-4 py-3 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMh.map(h => (
                  <tr key={h.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-slatebrand-700">{h.id}</div>
                      <div className="text-[11px] text-slate-500">{h.timestamp}</div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{h.materialName}</td>
                    <td className="px-4 py-3">{h.eventType}</td>
                    <td className="px-4 py-3 font-mono">{h.standardId || '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{h.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CUSTOMERS TAB */}
      {subTab === 'customers' && (() => {
        const editingCust = editingCustId ? state.customers.find(c => c.id === editingCustId) || null : null;
        const resetCustForm = () => {
          setEditingCustId(null);
          setCustName('');
          setCustPhone('');
          setCustCity('Gujrat');
          setCustOpening(0);
        };
        const handleDeleteCustomer = (cust: (typeof state.customers)[number]) => {
          const usage = getCustomerUsageSummary(state, cust);
          if (usage.totalEntries > 0) {
            onNotify(
              `Cannot remove "${cust.name}" — referenced in ${usage.breakdown.join(', ')}.`,
              'error'
            );
            return;
          }
          onConfirmAction({
            title: `Remove Customer "${cust.name}"?`,
            message: `Remove ${cust.name} (${cust.id}) permanently from Customers?`,
            okLabel: 'Remove Customer',
            onConfirm: () => {
              setState(prev => ({
                ...prev,
                customers: prev.customers.filter(c => c.id !== cust.id)
              }));
              if (editingCustId === cust.id) resetCustForm();
              onNotify(`Customer ${cust.name} removed.`, 'info');
            }
          });
        };

        return (
          <div className="space-y-6">
            <div className={`rounded-xl border shadow-xs p-5 ${editingCust ? 'bg-amber-50 border-amber-300' : 'bg-white border-slate-200'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className={`text-sm font-bold ${editingCust ? 'text-amber-950' : 'text-slate-900'}`}>
                  {editingCust ? `Edit Customer: ${editingCust.id} — ${editingCust.name}` : 'Add Customer / Job-Work Party'}
                </h3>
                {editingCust && (
                  <button
                    type="button"
                    onClick={resetCustForm}
                    className="px-3 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
              <form
                onSubmit={e => {
                  e.preventDefault();
                  const name = custName.trim();
                  if (!name) return;
                  if (state.customers.some(c => c.id !== editingCustId && c.name.toLowerCase() === name.toLowerCase())) {
                    onNotify('Customer already exists.', 'error');
                    return;
                  }
                  if (editingCust) {
                    const oldName = editingCust.name;
                    setState(prev => ({
                      ...prev,
                      customers: prev.customers.map(c =>
                        c.id === editingCust.id
                          ? { ...c, name, phone: custPhone.trim(), city: custCity.trim(), openingBalance: Number(custOpening) || 0 }
                          : c
                      ),
                      items: oldName !== name ? prev.items.map(it => (it.partyName === oldName ? { ...it, partyName: name } : it)) : prev.items,
                      rawMaterials: oldName !== name ? prev.rawMaterials.map(r => (r.partyName === oldName ? { ...r, partyName: name } : r)) : prev.rawMaterials,
                      finishedGoods: oldName !== name ? prev.finishedGoods.map(f => (f.partyName === oldName ? { ...f, partyName: name } : f)) : prev.finishedGoods,
                      productions: oldName !== name ? prev.productions.map(p => (p.partyName === oldName ? { ...p, partyName: name } : p)) : prev.productions,
                      purchases:
                        oldName !== name
                          ? prev.purchases.map(p =>
                              p.ownershipType === 'Party Material' && p.vendorOrParty === oldName
                                ? { ...p, vendorOrParty: name }
                                : p
                            )
                          : prev.purchases,
                      sales: oldName !== name ? prev.sales.map(s => (s.customerName === oldName ? { ...s, customerName: name } : s)) : prev.sales,
                      receipts: oldName !== name ? prev.receipts.map(r => (r.customerName === oldName ? { ...r, customerName: name } : r)) : prev.receipts
                    }));
                    onNotify(`Customer ${name} updated.`, 'success');
                    resetCustForm();
                  } else {
                    const id = nextId('CUS', state.customers);
                    setState(prev => ({
                      ...prev,
                      customers: [...prev.customers, { id, name, phone: custPhone.trim(), city: custCity.trim(), openingBalance: Number(custOpening) || 0 }]
                    }));
                    onNotify(`Customer ${name} added.`, 'success');
                    resetCustForm();
                  }
                }}
                className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
              >
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Party / Customer Name</label>
                  <input type="text" value={custName} onChange={e => setCustName(e.target.value)} required className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                  <input type="text" value={custPhone} onChange={e => setCustPhone(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                  <input type="text" value={custCity} onChange={e => setCustCity(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Bal (Rs.)</label>
                  <NumericInput value={custOpening} onValueChange={setCustOpening} className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white" />
                </div>
                <div className="sm:col-span-5 flex justify-end gap-2">
                  {editingCust && (
                    <button type="button" onClick={resetCustForm} className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg">
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    className={`px-4 py-2 text-xs font-semibold text-white rounded-lg ${editingCust ? 'bg-amber-600 hover:bg-amber-700' : 'bg-slatebrand-700 hover:bg-slatebrand-800'}`}
                  >
                    {editingCust ? 'Save Customer Changes' : '+ Add Customer'}
                  </button>
                </div>
              </form>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">Customers ({state.customers.length})</span>
                <ExportButtons
                  onExport={fmt =>
                    downloadSpreadsheet(
                      'FoundryCast_Customers',
                      'Customers',
                      ['ID', 'Name', 'Phone', 'City', 'Opening Balance'],
                      state.customers.map(c => [c.id, c.name, c.phone, c.city, c.openingBalance]),
                      fmt,
                      m => onNotify(m, 'success')
                    )
                  }
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">ID</th>
                      <th className="px-4 py-2.5 font-semibold">Name</th>
                      <th className="px-4 py-2.5 font-semibold">City</th>
                      <th className="px-4 py-2.5 font-semibold">Phone</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Opening Balance</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {state.customers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                          No customers configured yet. Add your first customer or job-work party above.
                        </td>
                      </tr>
                    ) : (
                      state.customers.map(c => {
                        const usage = getCustomerUsageSummary(state, c);
                        const isEditing = editingCustId === c.id;
                        return (
                          <tr key={c.id} className={isEditing ? 'bg-amber-50/70' : 'hover:bg-slate-50'}>
                            <td className="px-4 py-2.5 font-mono font-bold text-slatebrand-700 whitespace-nowrap">{c.id}</td>
                            <td className="px-4 py-2.5 font-semibold text-slate-900">{c.name}</td>
                            <td className="px-4 py-2.5 text-slate-700">{c.city || '—'}</td>
                            <td className="px-4 py-2.5 text-slate-700 font-mono">{c.phone || '—'}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtCurr(c.openingBalance)}</td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCustId(c.id);
                                    setCustName(c.name);
                                    setCustPhone(c.phone || '');
                                    setCustCity(c.city || '');
                                    setCustOpening(Number(c.openingBalance) || 0);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCustomer(c)}
                                  title={
                                    usage.totalEntries > 0
                                      ? `Referenced in: ${usage.breakdown.join(', ')}`
                                      : `Remove ${c.name}`
                                  }
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                                    usage.totalEntries === 0
                                      ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                      : 'text-rose-700/50 bg-rose-50/60 hover:bg-rose-50 border border-rose-100'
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
        );
      })()}

      {/* VENDORS TAB */}
      {subTab === 'vendors' && (() => {
        const editingVend = editingVendId ? state.vendors.find(v => v.id === editingVendId) || null : null;
        const resetVendForm = () => {
          setEditingVendId(null);
          setVendName('');
          setVendCat('Raw Material');
          setVendPhone('');
          setVendOpening(0);
        };
        const handleDeleteVendor = (vendor: (typeof state.vendors)[number]) => {
          const usage = getVendorUsageSummary(state, vendor);
          if (usage.totalEntries > 0) {
            onNotify(
              `Cannot remove "${vendor.name}" — referenced in ${usage.breakdown.join(', ')}.`,
              'error'
            );
            return;
          }
          onConfirmAction({
            title: `Remove Vendor "${vendor.name}"?`,
            message: `Remove ${vendor.name} (${vendor.id}) permanently from Vendors?`,
            okLabel: 'Remove Vendor',
            onConfirm: () => {
              setState(prev => ({
                ...prev,
                vendors: prev.vendors.filter(v => v.id !== vendor.id)
              }));
              if (editingVendId === vendor.id) resetVendForm();
              onNotify(`Vendor ${vendor.name} removed.`, 'info');
            }
          });
        };

        return (
          <div className="space-y-6">
            <div className={`rounded-xl border shadow-xs p-5 ${editingVend ? 'bg-amber-50 border-amber-300' : 'bg-white border-slate-200'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className={`text-sm font-bold ${editingVend ? 'text-amber-950' : 'text-slate-900'}`}>
                  {editingVend ? `Edit Vendor: ${editingVend.id} — ${editingVend.name}` : 'Add Supplier / Vendor'}
                </h3>
                {editingVend && (
                  <button
                    type="button"
                    onClick={resetVendForm}
                    className="px-3 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
              <form
                onSubmit={e => {
                  e.preventDefault();
                  const name = vendName.trim();
                  if (!name) return;
                  if (state.vendors.some(v => v.id !== editingVendId && v.name.toLowerCase() === name.toLowerCase())) {
                    onNotify('Vendor already exists.', 'error');
                    return;
                  }
                  if (editingVend) {
                    const oldName = editingVend.name;
                    setState(prev => ({
                      ...prev,
                      vendors: prev.vendors.map(v =>
                        v.id === editingVend.id
                          ? { ...v, name, category: vendCat.trim() || 'Raw Material', phone: vendPhone.trim(), openingBalance: Number(vendOpening) || 0 }
                          : v
                      ),
                      purchases:
                        oldName !== name
                          ? prev.purchases.map(p =>
                              p.ownershipType === 'Own Material' && p.vendorOrParty === oldName
                                ? { ...p, vendorOrParty: name }
                                : p
                            )
                          : prev.purchases,
                      payments: oldName !== name ? prev.payments.map(p => (p.vendorName === oldName ? { ...p, vendorName: name } : p)) : prev.payments
                    }));
                    onNotify(`Vendor ${name} updated.`, 'success');
                    resetVendForm();
                  } else {
                    const id = nextId('VND', state.vendors);
                    setState(prev => ({
                      ...prev,
                      vendors: [...prev.vendors, { id, name, category: vendCat.trim() || 'Raw Material', phone: vendPhone.trim(), openingBalance: Number(vendOpening) || 0 }]
                    }));
                    onNotify(`Vendor ${name} added.`, 'success');
                    resetVendForm();
                  }
                }}
                className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vendor Name</label>
                  <input type="text" value={vendName} onChange={e => setVendName(e.target.value)} required className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <input type="text" value={vendCat} onChange={e => setVendCat(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                  <input type="text" value={vendPhone} onChange={e => setVendPhone(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Payable (Rs.)</label>
                  <NumericInput value={vendOpening} onValueChange={setVendOpening} className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white" />
                </div>
                <div className="sm:col-span-4 flex justify-end gap-2">
                  {editingVend && (
                    <button type="button" onClick={resetVendForm} className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg">
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    className={`px-4 py-2 text-xs font-semibold text-white rounded-lg ${editingVend ? 'bg-amber-600 hover:bg-amber-700' : 'bg-slatebrand-700 hover:bg-slatebrand-800'}`}
                  >
                    {editingVend ? 'Save Vendor Changes' : '+ Add Vendor'}
                  </button>
                </div>
              </form>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">Vendors ({state.vendors.length})</span>
                <ExportButtons
                  onExport={fmt =>
                    downloadSpreadsheet(
                      'FoundryCast_Vendors',
                      'Vendors',
                      ['ID', 'Name', 'Category', 'Phone', 'Opening Balance'],
                      state.vendors.map(v => [v.id, v.name, v.category, v.phone, v.openingBalance]),
                      fmt,
                      m => onNotify(m, 'success')
                    )
                  }
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">ID</th>
                      <th className="px-4 py-2.5 font-semibold">Name</th>
                      <th className="px-4 py-2.5 font-semibold">Category</th>
                      <th className="px-4 py-2.5 font-semibold">Phone</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Opening Payable</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {state.vendors.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                          No suppliers or vendors configured yet. Add your first vendor above.
                        </td>
                      </tr>
                    ) : (
                      state.vendors.map(v => {
                        const usage = getVendorUsageSummary(state, v);
                        const isEditing = editingVendId === v.id;
                        return (
                          <tr key={v.id} className={isEditing ? 'bg-amber-50/70' : 'hover:bg-slate-50'}>
                            <td className="px-4 py-2.5 font-mono font-bold text-slatebrand-700 whitespace-nowrap">{v.id}</td>
                            <td className="px-4 py-2.5 font-semibold text-slate-900">{v.name}</td>
                            <td className="px-4 py-2.5 text-slate-700">{v.category}</td>
                            <td className="px-4 py-2.5 text-slate-700 font-mono">{v.phone || '—'}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtCurr(v.openingBalance)}</td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingVendId(v.id);
                                    setVendName(v.name);
                                    setVendCat(v.category || 'Raw Material');
                                    setVendPhone(v.phone || '');
                                    setVendOpening(Number(v.openingBalance) || 0);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteVendor(v)}
                                  title={
                                    usage.totalEntries > 0
                                      ? `Referenced in: ${usage.breakdown.join(', ')}`
                                      : `Remove ${v.name}`
                                  }
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                                    usage.totalEntries === 0
                                      ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                      : 'text-rose-700/50 bg-rose-50/60 hover:bg-rose-50 border border-rose-100'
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
        );
      })()}

      {/* ACCOUNTS TAB */}
      {subTab === 'accounts' && (() => {
        const editingAcc = editingAccId ? state.accounts.find(a => a.id === editingAccId) || null : null;
        const resetAccForm = () => {
          setEditingAccId(null);
          setAccName('');
          setAccType('Bank');
          setAccNo('');
          setAccOpening(0);
        };
        const handleDeleteAccount = (acc: (typeof state.accounts)[number]) => {
          const usage = getAccountUsageSummary(state, acc);
          if (usage.totalEntries > 0) {
            onNotify(
              `Cannot remove "${acc.name}" — referenced in ${usage.breakdown.join(', ')}.`,
              'error'
            );
            return;
          }
          onConfirmAction({
            title: `Remove Account "${acc.name}"?`,
            message: `Remove ${acc.name} (${acc.id}) permanently from Cash & Banks?`,
            okLabel: 'Remove Account',
            onConfirm: () => {
              setState(prev => ({
                ...prev,
                accounts: prev.accounts.filter(a => a.id !== acc.id)
              }));
              if (editingAccId === acc.id) resetAccForm();
              onNotify(`Account ${acc.name} removed.`, 'info');
            }
          });
        };

        return (
          <div className="space-y-6">
            <div className={`rounded-xl border shadow-xs p-5 ${editingAcc ? 'bg-amber-50 border-amber-300' : 'bg-white border-slate-200'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className={`text-sm font-bold ${editingAcc ? 'text-amber-950' : 'text-slate-900'}`}>
                  {editingAcc ? `Edit Account: ${editingAcc.id} — ${editingAcc.name}` : 'Add Cash Till or Bank Account'}
                </h3>
                {editingAcc && (
                  <button
                    type="button"
                    onClick={resetAccForm}
                    className="px-3 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
              <form
                onSubmit={e => {
                  e.preventDefault();
                  const name = accName.trim();
                  if (!name) return;
                  if (state.accounts.some(a => a.id !== editingAccId && a.name.toLowerCase() === name.toLowerCase())) {
                    onNotify('Account already exists.', 'error');
                    return;
                  }
                  if (editingAcc) {
                    setState(prev => ({
                      ...prev,
                      accounts: prev.accounts.map(a =>
                        a.id === editingAcc.id
                          ? { ...a, name, type: accType, accountNo: accNo.trim() || a.id, openingBalance: Number(accOpening) || 0 }
                          : a
                      )
                    }));
                    onNotify(`Account ${name} updated.`, 'success');
                    resetAccForm();
                  } else {
                    const id = nextId('ACC', state.accounts);
                    setState(prev => ({
                      ...prev,
                      accounts: [...prev.accounts, { id, name, type: accType, accountNo: accNo.trim() || id, openingBalance: Number(accOpening) || 0 }]
                    }));
                    onNotify(`Account ${name} added.`, 'success');
                    resetAccForm();
                  }
                }}
                className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Account Name</label>
                  <input type="text" value={accName} onChange={e => setAccName(e.target.value)} required className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Type</label>
                  <select value={accType} onChange={e => setAccType(e.target.value as 'Cash' | 'Bank')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    <option value="Bank">Bank</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Account Number</label>
                  <input type="text" value={accNo} onChange={e => setAccNo(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Balance (Rs.)</label>
                  <NumericInput value={accOpening} onValueChange={setAccOpening} className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white" />
                </div>
                <div className="sm:col-span-4 flex justify-end gap-2">
                  {editingAcc && (
                    <button type="button" onClick={resetAccForm} className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg">
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    className={`px-4 py-2 text-xs font-semibold text-white rounded-lg ${editingAcc ? 'bg-amber-600 hover:bg-amber-700' : 'bg-slatebrand-700 hover:bg-slatebrand-800'}`}
                  >
                    {editingAcc ? 'Save Account Changes' : '+ Add Account'}
                  </button>
                </div>
              </form>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">Accounts ({state.accounts.length})</span>
                <ExportButtons
                  onExport={fmt =>
                    downloadSpreadsheet(
                      'FoundryCast_Accounts',
                      'Accounts',
                      ['ID', 'Name', 'Type', 'Account No', 'Opening Balance'],
                      state.accounts.map(a => [a.id, a.name, a.type, a.accountNo, a.openingBalance]),
                      fmt,
                      m => onNotify(m, 'success')
                    )
                  }
                />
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
                      <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {state.accounts.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                          No cash tills or bank accounts configured yet. Add your first account above.
                        </td>
                      </tr>
                    ) : (
                      state.accounts.map(a => {
                        const usage = getAccountUsageSummary(state, a);
                        const isEditing = editingAccId === a.id;
                        return (
                          <tr key={a.id} className={isEditing ? 'bg-amber-50/70' : 'hover:bg-slate-50'}>
                            <td className="px-4 py-2.5 font-mono font-bold text-slatebrand-700 whitespace-nowrap">{a.id}</td>
                            <td className="px-4 py-2.5 font-semibold text-slate-900">{a.name}</td>
                            <td className="px-4 py-2.5 text-slate-700">{a.type}</td>
                            <td className="px-4 py-2.5 font-mono text-slate-700">{a.accountNo}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtCurr(a.openingBalance)}</td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingAccId(a.id);
                                    setAccName(a.name);
                                    setAccType(a.type);
                                    setAccNo(a.accountNo || '');
                                    setAccOpening(Number(a.openingBalance) || 0);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAccount(a)}
                                  title={
                                    usage.totalEntries > 0
                                      ? `Referenced in: ${usage.breakdown.join(', ')}`
                                      : `Remove ${a.name}`
                                  }
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                                    usage.totalEntries === 0
                                      ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                      : 'text-rose-700/50 bg-rose-50/60 hover:bg-rose-50 border border-rose-100'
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
        );
      })()}

      {/* EMPLOYEES TAB */}
      {subTab === 'employees' && (() => {
        const editingEmp = editingEmpId ? state.employees.find(e => e.id === editingEmpId) || null : null;
        const resetEmpForm = () => {
          setEditingEmpId(null);
          setEmpName('');
          setEmpRole('Die-Casting Operator');
          setEmpMachine('Die Casting KDK-150');
          setEmpWageType('Daily Wage');
          setEmpRate(1200);
          setEmpLoan(0);
        };
        const handleDeleteEmployee = (emp: (typeof state.employees)[number]) => {
          const usage = getEmployeeUsageSummary(state, emp);
          if (usage.totalEntries > 0) {
            onNotify(
              `Cannot remove "${emp.name}" — referenced in ${usage.breakdown.join(', ')}.`,
              'error'
            );
            return;
          }
          onConfirmAction({
            title: `Remove Employee "${emp.name}"?`,
            message: `Remove ${emp.name} (${emp.id}) permanently from Employees?`,
            okLabel: 'Remove Employee',
            onConfirm: () => {
              setState(prev => ({
                ...prev,
                employees: prev.employees.filter(e => e.id !== emp.id)
              }));
              if (editingEmpId === emp.id) resetEmpForm();
              onNotify(`Employee ${emp.name} removed.`, 'info');
            }
          });
        };

        return (
          <div className="space-y-6">
            <div className={`rounded-xl border shadow-xs p-5 ${editingEmp ? 'bg-amber-50 border-amber-300' : 'bg-white border-slate-200'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className={`text-sm font-bold ${editingEmp ? 'text-amber-950' : 'text-slate-900'}`}>
                  {editingEmp ? `Edit Employee: ${editingEmp.id} — ${editingEmp.name}` : 'Add Operator / Floor Employee'}
                </h3>
                {editingEmp && (
                  <button
                    type="button"
                    onClick={resetEmpForm}
                    className="px-3 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
              <form
                onSubmit={e => {
                  e.preventDefault();
                  const name = empName.trim();
                  if (!name) return;
                  if (state.employees.some(emp => emp.id !== editingEmpId && emp.name.toLowerCase() === name.toLowerCase())) {
                    onNotify('Employee already exists.', 'error');
                    return;
                  }
                  const savedRate = empWageType === 'Piece-Rate' ? 0 : Number(empRate) || 0;
                  if (editingEmp) {
                    setState(prev => ({
                      ...prev,
                      employees: prev.employees.map(emp =>
                        emp.id === editingEmp.id
                          ? {
                              ...emp,
                              name,
                              role: empRole.trim(),
                              machine: empMachine.trim(),
                              wageType: empWageType,
                              defaultRate: savedRate,
                              loanBalance: Number(empLoan) || 0
                            }
                          : emp
                      )
                    }));
                    onNotify(`Employee ${name} updated.`, 'success');
                    resetEmpForm();
                  } else {
                    const id = nextId('EMP', state.employees);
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
                    onNotify(`Employee ${name} added.`, 'success');
                    resetEmpForm();
                  }
                }}
                className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Employee Name</label>
                  <input type="text" value={empName} onChange={e => setEmpName(e.target.value)} required className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                  <input type="text" value={empRole} onChange={e => setEmpRole(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Machine / Bay</label>
                  <input type="text" value={empMachine} onChange={e => setEmpMachine(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Wage Type</label>
                  <select
                    value={empWageType}
                    onChange={e => {
                      const wt = e.target.value as 'Piece-Rate' | 'Daily Wage' | 'Monthly Salary';
                      setEmpWageType(wt);
                      if (wt === 'Daily Wage' && empRate === 0) setEmpRate(1200);
                      if (wt === 'Monthly Salary' && empRate === 0) setEmpRate(45000);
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
                    {empWageType === 'Daily Wage'
                      ? 'Daily Wage Rate (Rs./day)'
                      : empWageType === 'Monthly Salary'
                        ? 'Monthly Salary (Rs./mo)'
                        : 'Piece Rate'}
                  </label>
                  {empWageType === 'Piece-Rate' ? (
                    <input
                      type="text"
                      value="Set per Item in Item Properties"
                      disabled
                      className="w-full px-3 py-2 text-xs text-slate-500 border border-slate-200 rounded-lg bg-slate-100"
                    />
                  ) : (
                    <NumericInput
                      min={0}
                      value={empRate}
                      onValueChange={setEmpRate}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Loan/Advance (Rs.)</label>
                  <NumericInput min={0} value={empLoan} onValueChange={setEmpLoan} className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white" />
                </div>
                <div className="sm:col-span-3 flex justify-end gap-2">
                  {editingEmp && (
                    <button type="button" onClick={resetEmpForm} className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg">
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    className={`px-4 py-2 text-xs font-semibold text-white rounded-lg ${editingEmp ? 'bg-amber-600 hover:bg-amber-700' : 'bg-slatebrand-700 hover:bg-slatebrand-800'}`}
                  >
                    {editingEmp ? 'Save Employee Changes' : '+ Add Employee'}
                  </button>
                </div>
              </form>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">Employees ({state.employees.length})</span>
                <ExportButtons
                  onExport={fmt =>
                    downloadSpreadsheet(
                      'FoundryCast_Employees',
                      'Employees',
                      ['ID', 'Name', 'Role', 'Machine', 'Wage Type', 'Default Rate', 'Loan Balance'],
                      state.employees.map(emp => [
                        emp.id,
                        emp.name,
                        emp.role,
                        emp.machine,
                        emp.wageType,
                        emp.wageType === 'Piece-Rate' ? 'Per Item Rate' : emp.defaultRate,
                        emp.loanBalance
                      ]),
                      fmt,
                      m => onNotify(m, 'success')
                    )
                  }
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">ID</th>
                      <th className="px-4 py-2.5 font-semibold">Name</th>
                      <th className="px-4 py-2.5 font-semibold">Role &amp; Machine</th>
                      <th className="px-4 py-2.5 font-semibold">Wage Type</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Rate</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Loan Balance</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {state.employees.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                          No employees or operators configured yet. Add your first operator above.
                        </td>
                      </tr>
                    ) : (
                      state.employees.map(emp => {
                        const usage = getEmployeeUsageSummary(state, emp);
                        const isEditing = editingEmpId === emp.id;
                        return (
                          <tr key={emp.id} className={isEditing ? 'bg-amber-50/70' : 'hover:bg-slate-50'}>
                            <td className="px-4 py-2.5 font-mono font-bold text-slatebrand-700 whitespace-nowrap">{emp.id}</td>
                            <td className="px-4 py-2.5 font-semibold text-slate-900">{emp.name}</td>
                            <td className="px-4 py-2.5 text-slate-700">{emp.role} · {emp.machine}</td>
                            <td className="px-4 py-2.5 text-slate-700">{emp.wageType}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {emp.wageType === 'Piece-Rate' ? (
                                <span className="text-[11px] font-sans text-slate-500">Per Item Rate</span>
                              ) : (
                                <>
                                  {fmtCurr(emp.defaultRate)}
                                  <span className="text-[10px] font-sans text-slate-400 ml-0.5">
                                    {emp.wageType === 'Daily Wage' ? '/day' : '/mo'}
                                  </span>
                                </>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-amber-700">{fmtCurr(emp.loanBalance)}</td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingEmpId(emp.id);
                                    setEmpName(emp.name);
                                    setEmpRole(emp.role);
                                    setEmpMachine(emp.machine);
                                    setEmpWageType(emp.wageType);
                                    setEmpRate(Number(emp.defaultRate) || 0);
                                    setEmpLoan(Number(emp.loanBalance) || 0);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEmployee(emp)}
                                  title={
                                    usage.totalEntries > 0
                                      ? `Referenced in: ${usage.breakdown.join(', ')}`
                                      : `Remove ${emp.name}`
                                  }
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                                    usage.totalEntries === 0
                                      ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                      : 'text-rose-700/50 bg-rose-50/60 hover:bg-rose-50 border border-rose-100'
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
        );
      })()}
      {/* EXPENSES TAB */}
      {subTab === 'expenses' && (() => {
        const expCats = state.expenseCategories || [];
        const inferCatType = (cat: (typeof expCats)[number]): 'General' | 'Utilities' => {
          if (cat.expenseType === 'Utilities' || cat.expenseType === 'General') return cat.expenseType;
          const lower = (cat.name || '').toLowerCase();
          return lower.includes('electric') ||
            lower.includes('power') ||
            lower.includes('wapda') ||
            lower.includes('gas') ||
            lower.includes('water') ||
            lower.includes('fuel') ||
            lower.includes('diesel') ||
            lower.includes('utility') ||
            lower.includes('utilities')
            ? 'Utilities'
            : 'General';
        };
        const filteredExpCats = expCats.filter(c =>
          matchesSearch(expCatSearch, [c.id, c.name, inferCatType(c), c.defaultAllocationType, c.defaultCostCenter, c.notes])
        );
        const editingExpCat = editingExpCatId ? expCats.find(c => c.id === editingExpCatId) || null : null;

        const resetExpCatForm = () => {
          setEditingExpCatId(null);
          setExpCatName('');
          setExpCatExpenseType('General');
          setExpCatAllocType('Factory Overhead (Allocatable)');
          setExpCatCostCenter('Factory Floor');
          setExpCatNotes('');
        };

        const handleSaveExpCat = (e: React.FormEvent) => {
          e.preventDefault();
          const cleanName = expCatName.trim();
          if (!cleanName) {
            onNotify('Please enter an expense name.', 'error');
            return;
          }
          const duplicate = expCats.some(
            c => c.id !== editingExpCatId && c.name.toLowerCase() === cleanName.toLowerCase()
          );
          if (duplicate) {
            onNotify(`Expense "${cleanName}" already exists.`, 'error');
            return;
          }

          if (editingExpCat) {
            const oldName = editingExpCat.name;
            setState(prev => ({
              ...prev,
              expenseCategories: (prev.expenseCategories || []).map(c =>
                c.id === editingExpCat.id
                  ? {
                      ...c,
                      name: cleanName,
                      expenseType: expCatExpenseType,
                      defaultAllocationType: expCatAllocType,
                      defaultCostCenter: expCatCostCenter.trim() || 'Factory Floor',
                      notes: expCatNotes.trim()
                    }
                  : c
              ),
              expenses:
                oldName !== cleanName
                  ? prev.expenses.map(ex => (ex.category === oldName ? { ...ex, category: cleanName } : ex))
                  : prev.expenses
            }));
            onNotify(`Expense "${cleanName}" updated.`, 'success');
            resetExpCatForm();
          } else {
            const id = nextId('EXH', expCats);
            setState(prev => ({
              ...prev,
              expenseCategories: [
                ...(prev.expenseCategories || []),
                {
                  id,
                  name: cleanName,
                  expenseType: expCatExpenseType,
                  defaultAllocationType: expCatAllocType,
                  defaultCostCenter: expCatCostCenter.trim() || 'Factory Floor',
                  notes: expCatNotes.trim()
                }
              ]
            }));
            onNotify(`Expense "${cleanName}" (${id}) added to list.`, 'success');
            resetExpCatForm();
          }
        };

        const handleDeleteExpCat = (cat: (typeof expCats)[number]) => {
          const usedCount = state.expenses.filter(ex => ex.category.toLowerCase() === cat.name.toLowerCase()).length;
          if (usedCount > 0) {
            onNotify(`Cannot remove "${cat.name}" — used in ${usedCount} posted expense voucher(s).`, 'error');
            return;
          }
          onConfirmAction({
            title: `Remove Expense "${cat.name}"?`,
            message: `Remove ${cat.name} (${cat.id}) from configured expenses list?`,
            okLabel: 'Remove Expense',
            onConfirm: () => {
              setState(prev => ({
                ...prev,
                expenseCategories: (prev.expenseCategories || []).filter(c => c.id !== cat.id)
              }));
              if (editingExpCatId === cat.id) resetExpCatForm();
              onNotify(`Expense "${cat.name}" removed.`, 'info');
            }
          });
        };

        return (
          <div className="space-y-6">
            <div
              className={`rounded-xl border shadow-xs overflow-hidden ${
                editingExpCat ? 'bg-amber-50 border-amber-300' : 'bg-white border-slate-200'
              }`}
            >
              <div
                className={`px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2 ${
                  editingExpCat ? 'border-amber-200' : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div>
                  <h3 className={`text-sm font-bold ${editingExpCat ? 'text-amber-950' : 'text-slate-900'}`}>
                    {editingExpCat
                      ? `Edit Expense: ${editingExpCat.id} — ${editingExpCat.name}`
                      : 'Add Expense Category / Head'}
                  </h3>
                </div>
                {editingExpCat && (
                  <button
                    type="button"
                    onClick={resetExpCatForm}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <form onSubmit={handleSaveExpCat} className="p-5 bg-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Expense Name *</label>
                  <input
                    type="text"
                    value={expCatName}
                    onChange={e => setExpCatName(e.target.value)}
                    placeholder="e.g. Generator Diesel or Security"
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Expense Type</label>
                  <select
                    value={expCatExpenseType}
                    onChange={e => setExpCatExpenseType(e.target.value === 'Utilities' ? 'Utilities' : 'General')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="General">General Expense</option>
                    <option value="Utilities">Utilities (Power, Gas, Fuel)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Default Classification</label>
                  <select
                    value={expCatAllocType}
                    onChange={e => setExpCatAllocType(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Factory Overhead (Allocatable)">Factory Overhead (Allocatable)</option>
                    <option value="Direct Selling / Dispatch">Direct Selling / Dispatch</option>
                    <option value="General Admin (Non-Production)">General Admin (Non-Production)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Default Cost Center / Section</label>
                  <input
                    type="text"
                    value={expCatCostCenter}
                    onChange={e => setExpCatCostCenter(e.target.value)}
                    placeholder="e.g. Melting & Die-Casting"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Notes (Optional)</label>
                  <input
                    type="text"
                    value={expCatNotes}
                    onChange={e => setExpCatNotes(e.target.value)}
                    placeholder="Short description..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-5 flex justify-end gap-2">
                  {editingExpCat && (
                    <button
                      type="button"
                      onClick={resetExpCatForm}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg shadow-xs ${
                      editingExpCat ? 'bg-amber-600 hover:bg-amber-700' : 'bg-slatebrand-700 hover:bg-slatebrand-800'
                    }`}
                  >
                    {editingExpCat ? <Pencil className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />}
                    <span>{editingExpCat ? 'Save Expense Changes' : 'Add Expense'}</span>
                  </button>
                </div>
              </form>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-900">
                  Configured Expenses List ({filteredExpCats.length})
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={expCatSearch}
                    onChange={e => setExpCatSearch(e.target.value)}
                    placeholder="Filter expenses..."
                    className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <ExportButtons
                    onExport={fmt =>
                      downloadSpreadsheet(
                        'FoundryCast_Expense_Categories',
                        'Expenses Config',
                        ['ID', 'Expense Name', 'Expense Type', 'Default Classification', 'Default Cost Center', 'Notes'],
                        filteredExpCats.map(c => [
                          c.id,
                          c.name,
                          inferCatType(c),
                          c.defaultAllocationType,
                          c.defaultCostCenter,
                          c.notes || ''
                        ]),
                        fmt,
                        m => onNotify(m, 'success')
                      )
                    }
                  />
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">ID</th>
                      <th className="px-4 py-2.5 font-semibold">Expense Name</th>
                      <th className="px-4 py-2.5 font-semibold">Expense Type</th>
                      <th className="px-4 py-2.5 font-semibold">Default Classification</th>
                      <th className="px-4 py-2.5 font-semibold">Default Cost Center</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Posted Vouchers</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredExpCats.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                          No configured expenses match your filter.
                        </td>
                      </tr>
                    ) : (
                      filteredExpCats.map(cat => {
                        const usedCount = state.expenses.filter(
                          ex => ex.category.toLowerCase() === cat.name.toLowerCase()
                        ).length;
                        const catType = inferCatType(cat);
                        const isEditing = editingExpCatId === cat.id;
                        return (
                          <tr key={cat.id} className={isEditing ? 'bg-amber-50/70' : 'hover:bg-slate-50'}>
                            <td className="px-4 py-2.5 font-mono font-bold text-slatebrand-700">{cat.id}</td>
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-slate-900">{cat.name}</div>
                              {cat.notes && <div className="text-[11px] text-slate-500">{cat.notes}</div>}
                            </td>
                            <td className="px-4 py-2.5">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                  catType === 'Utilities'
                                    ? 'bg-sky-50 text-sky-800 border border-sky-200'
                                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                                }`}
                              >
                                {catType}
                              </span>
                            </td>
                            <td className="px-4 py-2.5">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                  cat.defaultAllocationType === 'Factory Overhead (Allocatable)'
                                    ? 'bg-slatebrand-50 text-slatebrand-800 border border-slatebrand-200'
                                    : cat.defaultAllocationType === 'Direct Selling / Dispatch'
                                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                      : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {cat.defaultAllocationType}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-slate-700">{cat.defaultCostCenter}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-700">
                              {usedCount}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingExpCatId(cat.id);
                                    setExpCatName(cat.name);
                                    setExpCatExpenseType(inferCatType(cat));
                                    setExpCatAllocType(cat.defaultAllocationType);
                                    setExpCatCostCenter(cat.defaultCostCenter);
                                    setExpCatNotes(cat.notes || '');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteExpCat(cat)}
                                  disabled={usedCount > 0}
                                  title={
                                    usedCount > 0
                                      ? `Used in ${usedCount} posted expense voucher(s)`
                                      : `Remove ${cat.name}`
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg"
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
        );
      })()}

      {/* ASSETS TAB */}
      {subTab === 'assets' && (() => {
        const assetsList = state.assets || [];
        const assetCategories: AssetCategory[] = [
          'Machinery & Equipment',
          'Dies & Molds',
          'Tools & Fixtures',
          'Vehicles',
          'Building & Premises',
          'Office & IT',
          'Other'
        ];
        const filteredAssets = assetsList.filter(a => {
          if (assetCatFilter !== 'All' && a.category !== assetCatFilter) return false;
          return matchesSearch(assetSearch, [
            a.id,
            a.name,
            a.category,
            a.locationSection,
            a.serialOrCode,
            a.status,
            a.notes
          ]);
        });
        const editingAsset = editingAssetId ? assetsList.find(a => a.id === editingAssetId) || null : null;
        const totalBookValue = filteredAssets.reduce((sum, a) => sum + (Number(a.purchaseValue) || 0), 0);
        const activeCount = filteredAssets.filter(a => a.status === 'Active').length;

        const resetAssetForm = () => {
          setEditingAssetId(null);
          setAssetName('');
          setAssetCategory('Machinery & Equipment');
          setAssetPurchaseDate(new Date().toISOString().slice(0, 10));
          setAssetValue('');
          setAssetLocation('');
          setAssetSerial('');
          setAssetStatus('Active');
          setAssetNotes('');
        };

        const handleSaveAsset = (e: React.FormEvent) => {
          e.preventDefault();
          const cleanName = assetName.trim();
          if (!cleanName) {
            onNotify('Please enter an asset name.', 'error');
            return;
          }
          const numValue = Math.max(0, Number(assetValue) || 0);
          const duplicate = assetsList.some(
            a => a.id !== editingAssetId && a.name.toLowerCase() === cleanName.toLowerCase()
          );
          if (duplicate) {
            onNotify(`Asset "${cleanName}" already exists.`, 'error');
            return;
          }

          if (editingAsset) {
            setState(prev => ({
              ...prev,
              assets: (prev.assets || []).map(a =>
                a.id === editingAsset.id
                  ? {
                      ...a,
                      name: cleanName,
                      category: assetCategory,
                      purchaseDate: assetPurchaseDate || a.purchaseDate,
                      purchaseValue: numValue,
                      locationSection: assetLocation.trim() || 'Factory Floor',
                      serialOrCode: assetSerial.trim(),
                      status: assetStatus,
                      notes: assetNotes.trim()
                    }
                  : a
              )
            }));
            onNotify(`Asset "${cleanName}" (${editingAsset.id}) updated.`, 'success');
            resetAssetForm();
          } else {
            const id = nextId('AST', assetsList);
            setState(prev => ({
              ...prev,
              assets: [
                ...(prev.assets || []),
                {
                  id,
                  name: cleanName,
                  category: assetCategory,
                  purchaseDate: assetPurchaseDate || new Date().toISOString().slice(0, 10),
                  purchaseValue: numValue,
                  locationSection: assetLocation.trim() || 'Factory Floor',
                  serialOrCode: assetSerial.trim(),
                  status: assetStatus,
                  notes: assetNotes.trim()
                }
              ]
            }));
            onNotify(`Asset "${cleanName}" (${id}) added to registry.`, 'success');
            resetAssetForm();
          }
        };

        const handleDeleteAsset = (asset: (typeof assetsList)[number]) => {
          onConfirmAction({
            title: `Remove Asset "${asset.name}"?`,
            message: `Remove ${asset.name} (${asset.id}) from the fixed assets registry?`,
            okLabel: 'Remove Asset',
            onConfirm: () => {
              setState(prev => ({
                ...prev,
                assets: (prev.assets || []).filter(a => a.id !== asset.id)
              }));
              if (editingAssetId === asset.id) resetAssetForm();
              onNotify(`Asset "${asset.name}" removed.`, 'info');
            }
          });
        };

        return (
          <div className="space-y-6">
            <div
              className={`rounded-xl border shadow-xs overflow-hidden ${
                editingAsset ? 'bg-amber-50 border-amber-300' : 'bg-white border-slate-200'
              }`}
            >
              <div
                className={`px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2 ${
                  editingAsset ? 'border-amber-200' : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div>
                  <h3 className={`text-sm font-bold ${editingAsset ? 'text-amber-950' : 'text-slate-900'}`}>
                    {editingAsset
                      ? `Edit Asset: ${editingAsset.id} — ${editingAsset.name}`
                      : 'Add Fixed Asset / Machinery'}
                  </h3>
                </div>
                {editingAsset && (
                  <button
                    type="button"
                    onClick={resetAssetForm}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <form onSubmit={handleSaveAsset} className="p-5 bg-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Asset Name *</label>
                  <input
                    type="text"
                    value={assetName}
                    onChange={e => setAssetName(e.target.value)}
                    placeholder="e.g. Hydraulic Press 60T"
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Asset Category</label>
                  <select
                    value={assetCategory}
                    onChange={e => setAssetCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {assetCategories.map(cat => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Purchase Date</label>
                  <input
                    type="date"
                    value={assetPurchaseDate}
                    onChange={e => setAssetPurchaseDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Purchase Value (Rs.)</label>
                  <NumericInput
                    min={0}
                    step="1"
                    value={assetValue}
                    onValueChange={v => setAssetValue(v > 0 ? String(v) : '')}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Location / Floor Section</label>
                  <input
                    type="text"
                    value={assetLocation}
                    onChange={e => setAssetLocation(e.target.value)}
                    placeholder="e.g. Casting Bay 1"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Serial / Tag No.</label>
                  <input
                    type="text"
                    value={assetSerial}
                    onChange={e => setAssetSerial(e.target.value)}
                    placeholder="e.g. KDK-150-02"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Notes (Optional)</label>
                  <input
                    type="text"
                    value={assetNotes}
                    onChange={e => setAssetNotes(e.target.value)}
                    placeholder="Specs, capacity or vendor..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
                  {editingAsset && (
                    <button
                      type="button"
                      onClick={resetAssetForm}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg shadow-xs ${
                      editingAsset ? 'bg-amber-600 hover:bg-amber-700' : 'bg-slatebrand-700 hover:bg-slatebrand-800'
                    }`}
                  >
                    {editingAsset ? <Pencil className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />}
                    <span>{editingAsset ? 'Save Asset Changes' : 'Add Asset'}</span>
                  </button>
                </div>
              </form>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm font-bold text-slate-900">
                    Registered Assets ({filteredAssets.length})
                  </span>
                  <span className="text-xs text-slate-500">
                    Active: <strong className="text-slate-800">{activeCount}</strong> &middot; Total Value:{' '}
                    <strong className="font-mono tabular-nums text-slatebrand-800">{fmtCurr(totalBookValue)}</strong>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={assetCatFilter}
                    onChange={e => setAssetCatFilter(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="All">All Categories</option>
                    {assetCategories.map(cat => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={assetSearch}
                    onChange={e => setAssetSearch(e.target.value)}
                    placeholder="Filter assets..."
                    className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <ExportButtons
                    onExport={fmt =>
                      downloadSpreadsheet(
                        'FoundryCast_Assets',
                        'Fixed Assets',
                        ['Asset ID', 'Asset Name', 'Category', 'Serial / Tag', 'Location / Section', 'Purchase Date', 'Value (Rs.)', 'Status', 'Notes'],
                        filteredAssets.map(a => [
                          a.id,
                          a.name,
                          a.category,
                          a.serialOrCode || '',
                          a.locationSection,
                          a.purchaseDate,
                          a.purchaseValue,
                          a.status,
                          a.notes || ''
                        ]),
                        fmt,
                        m => onNotify(m, 'success')
                      )
                    }
                  />
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">ID</th>
                      <th className="px-4 py-2.5 font-semibold">Asset Name</th>
                      <th className="px-4 py-2.5 font-semibold">Category</th>
                      <th className="px-4 py-2.5 font-semibold">Location / Tag</th>
                      <th className="px-4 py-2.5 font-semibold">Purchased</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Value (Rs.)</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAssets.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                          No assets recorded yet. Add machinery, dies, or equipment above.
                        </td>
                      </tr>
                    ) : (
                      filteredAssets.map(asset => {
                        const isEditing = editingAssetId === asset.id;
                        return (
                          <tr key={asset.id} className={isEditing ? 'bg-amber-50/70' : 'hover:bg-slate-50'}>
                            <td className="px-4 py-2.5 font-mono font-bold text-slatebrand-700 whitespace-nowrap">
                              {asset.id}
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-slate-900">{asset.name}</div>
                              {asset.notes && <div className="text-[11px] text-slate-500">{asset.notes}</div>}
                            </td>
                            <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">{asset.category}</td>
                            <td className="px-4 py-2.5">
                              <div className="text-slate-700">{asset.locationSection}</div>
                              {asset.serialOrCode && (
                                <div className="text-[11px] font-mono text-slate-500">{asset.serialOrCode}</div>
                              )}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                              {asset.purchaseDate}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-800 whitespace-nowrap">
                              {fmtCurr(asset.purchaseValue)}
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                                  asset.status === 'Active'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : asset.status === 'Under Maintenance'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                {asset.status}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingAssetId(asset.id);
                                    setAssetName(asset.name);
                                    setAssetCategory(asset.category);
                                    setAssetPurchaseDate(asset.purchaseDate);
                                    setAssetValue(String(asset.purchaseValue || ''));
                                    setAssetLocation(asset.locationSection);
                                    setAssetSerial(asset.serialOrCode);
                                    setAssetStatus(asset.status);
                                    setAssetNotes(asset.notes || '');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAsset(asset)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg"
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
        );
      })()}
    </div>
  );
};
