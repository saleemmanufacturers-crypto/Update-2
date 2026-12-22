import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Layers, PackagePlus, Pencil, Plus, PlusCircle, Scale, ShieldAlert, Trash2, X } from 'lucide-react';
import { EmptySetupBanner, ExportButtons, FilterBar, NumericInput } from '../components/SharedUI';
import { postPurchaseEntry, postSaleEntry, updatePurchaseEntry, updateSaleEntry } from '../actions';
import { getDefaultStandard, isConsumablePool, isWastageReplacementPool } from '../engine';
import type { ConfigSubTab, ERPState, OwnershipType, PurchaseRecord, RouteId, SaleRecord, ToastType } from '../types';
import { downloadSpreadsheet, fmtCurr, fmtNum, matchesDateRange, matchesSearch } from '../utils';

interface SalesViewProps {
  state: ERPState;
  setState: React.Dispatch<React.SetStateAction<ERPState>>;
  onNavigate: (route: RouteId, subTab?: ConfigSubTab) => void;
  onNotify: (msg: string, type?: ToastType) => void;
  onQuickItem: (code: string) => void;
}

export const SalesView: React.FC<SalesViewProps> = ({ state, setState, onNavigate, onNotify, onQuickItem }) => {
  const today = new Date().toISOString().slice(0, 10);
  const defaultItem = state.items[0];

  const [date, setDate] = useState(today);
  const [entryType, setEntryType] = useState<'Sale' | 'Return'>('Sale');
  const [saleMode, setSaleMode] = useState<'Job-Work Labor' | 'Own Material Sale'>(
    defaultItem?.ownershipType === 'Own Material' ? 'Own Material Sale' : 'Job-Work Labor'
  );
  const [itemCode, setItemCode] = useState(defaultItem?.code || '');
  const [customerName, setCustomerName] = useState(
    defaultItem && defaultItem.customerScope === 'Specific Customer' && defaultItem.partyName
      ? defaultItem.partyName
      : state.customers[0]?.name || ''
  );
  const [qty, setQty] = useState(100);
  const [ourWeight, setOurWeight] = useState(() => Number(((defaultItem?.unitWeightKg || 0.5) * 100).toFixed(2)));
  const [custWeight, setCustWeight] = useState(() => Number(((defaultItem?.unitWeightKg || 0.5) * 100).toFixed(2)));
  const [dispatchType, setDispatchType] = useState<'single' | 'assembly'>('single');
  const [assemblyName, setAssemblyName] = useState('');
  const [assemblySetQty, setAssemblySetQty] = useState(100);
  const [assemblyComponents, setAssemblyComponents] = useState<Array<{ itemCode: string; qty: number }>>([]);
  const [rateBasis, setRateBasis] = useState(defaultItem?.rateBasis || 'Per Pc');
  const [rate, setRate] = useState(
    defaultItem?.ownershipType === 'Own Material' ? defaultItem.defaultOwnRate : defaultItem?.defaultJobRate || 120
  );
  const [paymentMode, setPaymentMode] = useState<'Credit (Customer Ledger)' | 'Cash'>('Credit (Customer Ledger)');
  const [accountId, setAccountId] = useState(state.accounts[0]?.id || '');
  const [notes, setNotes] = useState('');
  const [editSaleDraft, setEditSaleDraft] = useState<{
    id: string;
    date: string;
    entryType: 'Sale' | 'Return';
    saleMode: 'Job-Work Labor' | 'Own Material Sale';
    isAssembly: boolean;
    assemblyName: string;
    assemblyComponents: Array<{ itemCode: string; qty: number }>;
    itemCode: string;
    customerName: string;
    qty: number;
    ourWeight: number;
    custWeight: number;
    rateBasis: string;
    rate: number;
    paymentMode: 'Credit (Customer Ledger)' | 'Cash';
    accountId: string;
    notes: string;
  } | null>(null);

  const [filters, setFilters] = useState<Record<string, string>>({
    dateFrom: '',
    dateTo: '',
    entryType: 'All',
    saleMode: 'All',
    auditStatus: 'All',
    customer: 'All',
    search: ''
  });

  const buildDefaultAssemblyComponents = (baseQty: number) => {
    const items = state.items || [];
    if (items.length === 0) return [];
    const bodyItem = items.find(i => /body/i.test(i.name)) || items[0];
    const plateItem = items.find(i => i.code !== bodyItem.code && /plate/i.test(i.name)) || items.find(i => i.code !== bodyItem.code) || bodyItem;
    return [
      { itemCode: bodyItem.code, qty: baseQty },
      { itemCode: plateItem.code, qty: baseQty }
    ];
  };

  const computeAsmBookWt = (comps: Array<{ itemCode: string; qty: number }>) => {
    return Number(
      comps
        .reduce((sum, c) => {
          const it = state.items.find(i => i.code === c.itemCode);
          return sum + (Number(c.qty) || 0) * (Number(it?.unitWeightKg) || 0);
        }, 0)
        .toFixed(3)
    );
  };

  const selectedItem = state.items.find(i => i.code === itemCode) || state.items[0];
  const isAssemblyMode = dispatchType === 'assembly';
  const isTradingItem = !isAssemblyMode && selectedItem?.category === 'Trading Item';
  const isCustomerLocked =
    !isAssemblyMode &&
    Boolean(selectedItem) &&
    !isTradingItem &&
    saleMode === 'Job-Work Labor' &&
    selectedItem?.customerScope === 'Specific Customer';

  useEffect(() => {
    if (!itemCode && state.items[0]) {
      const it = state.items[0];
      const isTrd = it.category === 'Trading Item';
      setItemCode(it.code);
      setSaleMode(isTrd || it.ownershipType === 'Own Material' ? 'Own Material Sale' : 'Job-Work Labor');
      setRate(isTrd || it.ownershipType === 'Own Material' ? it.defaultOwnRate : it.defaultJobRate);
      const bw = isTrd && Number(it.unitWeightKg) <= 0 ? 0 : Number((it.unitWeightKg * qty).toFixed(2));
      setOurWeight(bw);
      setCustWeight(bw);
      if (!isTrd && it.customerScope === 'Specific Customer' && it.partyName) {
        setCustomerName(it.partyName);
      }
    }
  }, [state.items, itemCode, qty]);

  useEffect(() => {
    if (!accountId && state.accounts[0]) {
      setAccountId(state.accounts[0].id);
    }
  }, [state.accounts, accountId]);

  const handleDispatchTypeChange = (nextType: 'single' | 'assembly') => {
    setDispatchType(nextType);
    if (nextType === 'assembly') {
      const baseQ = Number(qty) > 0 ? Number(qty) : 100;
      setAssemblySetQty(baseQ);
      const comps = assemblyComponents.length >= 2 ? assemblyComponents : buildDefaultAssemblyComponents(baseQ);
      setAssemblyComponents(comps);
      const bw = computeAsmBookWt(comps);
      setOurWeight(bw);
      setCustWeight(bw);
      setRateBasis('Per KG');
    } else if (selectedItem) {
      const isTrd = selectedItem.category === 'Trading Item';
      const nextMode: 'Job-Work Labor' | 'Own Material Sale' =
        isTrd || selectedItem.ownershipType === 'Own Material' ? 'Own Material Sale' : 'Job-Work Labor';
      setSaleMode(nextMode);
      setRateBasis(isTrd ? 'Per Pc' : selectedItem.rateBasis || 'Per Pc');
      setRate(nextMode === 'Job-Work Labor' ? selectedItem.defaultJobRate : selectedItem.defaultOwnRate);
      const bw = isTrd && Number(selectedItem.unitWeightKg) <= 0 ? 0 : Number((selectedItem.unitWeightKg * (Number(qty) || 0)).toFixed(2));
      setOurWeight(bw);
      setCustWeight(bw);
    }
  };

  const handleSelectItem = (newCode: string) => {
    setItemCode(newCode);
    const it = state.items.find(i => i.code === newCode);
    if (!it) return;
    const isTrd = it.category === 'Trading Item';
    const nextMode: 'Job-Work Labor' | 'Own Material Sale' =
      isTrd || it.ownershipType === 'Own Material' ? 'Own Material Sale' : 'Job-Work Labor';
    setSaleMode(nextMode);
    setRateBasis(isTrd ? 'Per Pc' : it.rateBasis || 'Per Pc');
    setRate(nextMode === 'Job-Work Labor' ? it.defaultJobRate : it.defaultOwnRate);
    const bw = isTrd && Number(it.unitWeightKg) <= 0 ? 0 : Number((it.unitWeightKg * (Number(qty) || 0)).toFixed(2));
    setOurWeight(bw);
    setCustWeight(bw);
    if (nextMode === 'Job-Work Labor' && it.customerScope === 'Specific Customer' && it.partyName) {
      setCustomerName(it.partyName);
    }
  };

  const handleModeChange = (nextMode: 'Job-Work Labor' | 'Own Material Sale') => {
    if (isTradingItem && nextMode === 'Job-Work Labor') return;
    setSaleMode(nextMode);
    if (!isAssemblyMode && selectedItem) {
      setRate(nextMode === 'Job-Work Labor' ? selectedItem.defaultJobRate : selectedItem.defaultOwnRate);
      if (nextMode === 'Job-Work Labor' && selectedItem.customerScope === 'Specific Customer' && selectedItem.partyName) {
        setCustomerName(selectedItem.partyName);
      }
    }
  };

  const handleQtyChange = (nextQty: number) => {
    setQty(nextQty);
    if (selectedItem) {
      const bw =
        selectedItem.category === 'Trading Item' && Number(selectedItem.unitWeightKg) <= 0
          ? 0
          : Number((selectedItem.unitWeightKg * (Number(nextQty) || 0)).toFixed(2));
      setOurWeight(bw);
      setCustWeight(bw);
    }
  };

  const handleSetQtySync = (nextSetQty: number) => {
    setAssemblySetQty(nextSetQty);
    const updated = assemblyComponents.map(c => ({ ...c, qty: nextSetQty }));
    setAssemblyComponents(updated);
    const bw = computeAsmBookWt(updated);
    setOurWeight(bw);
    setCustWeight(bw);
  };

  const handleAsmComponentChange = (idx: number, patch: Partial<{ itemCode: string; qty: number }>) => {
    const updated = assemblyComponents.map((c, i) => (i === idx ? { ...c, ...patch } : c));
    setAssemblyComponents(updated);
    const bw = computeAsmBookWt(updated);
    setOurWeight(bw);
    setCustWeight(bw);
  };

  const handleAddAsmComponent = () => {
    const usedCodes = new Set(assemblyComponents.map(c => c.itemCode));
    const nextItem = state.items.find(i => !usedCodes.has(i.code)) || state.items[0];
    if (!nextItem) return;
    const updated = [...assemblyComponents, { itemCode: nextItem.code, qty: Number(assemblySetQty) || 100 }];
    setAssemblyComponents(updated);
    const bw = computeAsmBookWt(updated);
    setOurWeight(bw);
    setCustWeight(bw);
  };

  const handleRemoveAsmComponent = (idx: number) => {
    if (assemblyComponents.length <= 2) return;
    const updated = assemblyComponents.filter((_, i) => i !== idx);
    setAssemblyComponents(updated);
    const bw = computeAsmBookWt(updated);
    setOurWeight(bw);
    setCustWeight(bw);
  };

  const resolvedAsmRows = useMemo(() => {
    return assemblyComponents.map(c => {
      const it = state.items.find(i => i.code === c.itemCode);
      const compOwn: OwnershipType =
        it?.category === 'Trading Item'
          ? 'Own Material'
          : saleMode === 'Job-Work Labor'
            ? 'Party Material'
            : 'Own Material';
      const compParty = compOwn === 'Party Material' ? customerName : 'Internal';
      const pool = it
        ? state.finishedGoods.find(
            f => f.itemCode === it.code && f.ownershipType === compOwn && f.partyName === compParty
          )
        : undefined;
      const unitWt = Number(it?.unitWeightKg) || 0;
      const compQty = Number(c.qty) || 0;
      return {
        itemCode: c.itemCode,
        item: it,
        qty: compQty,
        unitWeightKg: unitWt,
        bookWeightKg: Number((compQty * unitWt).toFixed(3)),
        availPcs: pool ? pool.qty : 0,
        compOwn,
        compParty
      };
    });
  }, [assemblyComponents, state.items, state.finishedGoods, saleMode, customerName]);

  const targetOwnership: OwnershipType = isTradingItem
    ? 'Own Material'
    : saleMode === 'Job-Work Labor'
      ? 'Party Material'
      : 'Own Material';
  const targetParty = targetOwnership === 'Party Material' ? customerName : 'Internal';
  const matchingFGPool = state.finishedGoods.find(
    f => f.itemCode === selectedItem?.code && f.ownershipType === targetOwnership && f.partyName === targetParty
  );
  const availPcs = matchingFGPool ? matchingFGPool.qty : 0;

  const bookWeightKg = isAssemblyMode
    ? Number(resolvedAsmRows.reduce((s, r) => s + r.bookWeightKg, 0).toFixed(3))
    : selectedItem
      ? (Number(qty) || 0) * (Number(selectedItem.unitWeightKg) || 0)
      : 0;
  const skipWeightAudit = isAssemblyMode
    ? bookWeightKg <= 0
    : isTradingItem || (selectedItem ? Number(selectedItem.unitWeightKg) <= 0 : false);

  const varianceKg = skipWeightAudit ? 0 : (Number(custWeight) || 0) - bookWeightKg;
  const variancePct = !skipWeightAudit && bookWeightKg > 0 ? (varianceKg / bookWeightKg) * 100 : 0;
  const willTriggerAudit = !skipWeightAudit && bookWeightKg > 0 && (Math.abs(variancePct) > 0.5 || varianceKg < -1.5);
  const invoiceAmount =
    rateBasis === 'Per KG' && (Number(custWeight) || bookWeightKg) > 0
      ? (Number(custWeight) || bookWeightKg) * (Number(rate) || 0)
      : (Number(isAssemblyMode ? assemblySetQty : qty) || 0) * (Number(rate) || 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let errMsg = '';
    let createdSaleId = '';
    let createdAuditId: string | null = null;
    let shortageWarning: string | null = null;
    let finalInvoiceAmount = invoiceAmount;
    let finalVarianceKg = varianceKg;

    setState(prev => {
      const res = postSaleEntry(prev, {
        date,
        entryType,
        saleMode,
        itemCode: isAssemblyMode ? assemblyComponents[0]?.itemCode || '' : itemCode,
        customerName,
        qty: isAssemblyMode ? assemblySetQty : qty,
        isAssembly: isAssemblyMode,
        assemblyName: isAssemblyMode ? assemblyName : undefined,
        assemblyComponents: isAssemblyMode ? assemblyComponents : undefined,
        ourWeight: skipWeightAudit ? 0 : ourWeight,
        custWeight: skipWeightAudit ? 0 : custWeight,
        rateBasis,
        rate,
        paymentMode,
        accountId,
        notes
      });
      if (!res.ok) {
        errMsg = res.error;
        return prev;
      }
      createdSaleId = res.saleId;
      createdAuditId = res.auditId;
      shortageWarning = res.shortageWarning;
      finalInvoiceAmount = res.invoiceAmount;
      finalVarianceKg = res.varianceKg;
      return res.state;
    });

    if (errMsg) {
      onNotify(errMsg, 'error');
      return;
    }
    if (shortageWarning) {
      onNotify(shortageWarning, 'warning');
    }

    if (createdAuditId) {
      onNotify(
        `${entryType} ${createdSaleId} posted & flagged to Audit Queue (${createdAuditId}) due to collective weight variance (${finalVarianceKg.toFixed(2)} kg).`,
        'warning'
      );
    } else {
      onNotify(`${entryType} ${createdSaleId} recorded (${fmtCurr(finalInvoiceAmount)}).`, 'success');
    }
    setNotes('');
  };

  const filteredSales = useMemo(() => {
    return state.sales.filter(
      s =>
        matchesDateRange(s.date, filters.dateFrom, filters.dateTo) &&
        (filters.entryType === 'All' || s.entryType === filters.entryType) &&
        (filters.saleMode === 'All' || s.saleMode === filters.saleMode) &&
        (filters.auditStatus === 'All' || s.auditStatus === filters.auditStatus) &&
        (filters.customer === 'All' || s.customerName === filters.customer) &&
        matchesSearch(filters.search, [
          s.id,
          s.customerName,
          s.itemCode,
          s.jobWorkId,
          s.itemName,
          s.assemblyName,
          ...(s.assemblyComponents || []).map(c => `${c.itemCode} ${c.itemName}`),
          s.notes
        ])
    );
  }, [state.sales, filters]);

  const totalFilteredAmt = filteredSales.reduce(
    (sum, s) => sum + (s.entryType === 'Return' ? -1 : 1) * (Number(s.totalAmount) || 0),
    0
  );

  const handleExport = (format: 'xls' | 'csv') => {
    downloadSpreadsheet(
      'FoundryCast_Sales_Dispatches',
      'Sales Dispatches',
      [
        'Sale ID',
        'Date',
        'Type',
        'Mode',
        'Job-Work ID',
        'Customer',
        'Item Code',
        'Item / Assembly Name',
        'Qty (Pcs/Sets)',
        'Book Wt (kg)',
        'Our Scale (kg)',
        'Cust Scale (kg)',
        'Var (kg)',
        'Var (%)',
        'Audit Status',
        'Rate Basis',
        'Rate (Rs.)',
        'Amount (Rs.)',
        'Payment Mode',
        'Notes'
      ],
      filteredSales.map(s => [
        s.id,
        s.date,
        s.entryType,
        s.saleMode,
        s.jobWorkId || '',
        s.customerName,
        s.itemCode,
        s.isAssembly && s.assemblyComponents?.length
          ? `${s.itemName} [${s.assemblyComponents.map(c => `${c.qty}x ${c.itemName}`).join(' + ')}]`
          : s.itemName,
        s.qty,
        s.bookWeightKg,
        s.ourScaleWeightKg,
        s.customerScaleWeightKg,
        s.varianceKg,
        s.variancePct,
        s.auditStatus,
        s.rateBasis,
        s.rate,
        s.entryType === 'Return' ? -s.totalAmount : s.totalAmount,
        s.paymentMode || 'Credit (Customer Ledger)',
        s.notes || ''
      ]),
      format,
      msg => onNotify(msg, 'success')
    );
  };

  return (
    <div className="space-y-6">
      {(state.items.length === 0 || state.customers.length === 0) && (
        <EmptySetupBanner
          title="Setup Required Before Recording Dispatches"
          description="Add finished item masters in Finished Goods Inventory and customers in Configurations to record job-work or own-material dispatches."
          buttonLabel={state.items.length === 0 ? 'Configure Finished Items' : 'Configure Customers'}
          onNavigate={onNavigate}
          targetRoute={state.items.length === 0 ? 'finished_goods' : 'configurations'}
          targetSubTab={state.items.length === 0 ? undefined : 'customers'}
        />
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-slatebrand-700 text-white">
              {isAssemblyMode ? <Layers className="w-4 h-4" /> : <Scale className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Record Sale, Job-Work Dispatch or Return (Dual-Scale Gate)</h3>
              <p className="text-xs text-slate-500">
                {isAssemblyMode
                  ? 'Assembly / Set dispatch deducts multiple component items from inventory & bills on collective scale weight.'
                  : 'Auto-compares Piece Book Weight against Customer Scale Weight; discrepancies beyond ±0.5% or -1.5 kg lock into Audit Queue.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-200/80 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => handleDispatchTypeChange('single')}
                className={`px-3 py-1.5 rounded-md transition whitespace-nowrap ${
                  !isAssemblyMode ? 'bg-white text-slatebrand-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Single Item
              </button>
              <button
                type="button"
                onClick={() => handleDispatchTypeChange('assembly')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition whitespace-nowrap ${
                  isAssemblyMode ? 'bg-slatebrand-700 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Assembly / Set (Multi-Item)</span>
              </button>
            </div>

            {!isAssemblyMode && selectedItem && saleMode === 'Job-Work Labor' && (
              <span className="font-mono text-xs font-bold px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                {selectedItem.jobWorkId}
              </span>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">Entry Type</label>
              <select
                value={entryType}
                onChange={e => setEntryType(e.target.value as 'Sale' | 'Return')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="Sale">Sale / Dispatch (Outward)</option>
                <option value="Return">Sales Return (Inward)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Billing Mode</label>
              <select
                value={saleMode}
                disabled={isTradingItem}
                onChange={e => handleModeChange(e.target.value as 'Job-Work Labor' | 'Own Material Sale')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-semibold disabled:bg-slate-100"
              >
                {!isTradingItem && <option value="Job-Work Labor">Job-Work Labor (Party Metal)</option>}
                <option value="Own Material Sale">
                  {isTradingItem ? 'Trading Item Sale (Qty-based)' : 'Own Material Sale (Full Value)'}
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Customer {isCustomerLocked ? '(Locked to Party Item)' : ''}
              </label>
              <select
                value={customerName}
                onChange={e => setCustomerName(e.target.value)}
                disabled={isCustomerLocked}
                required
                className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ${
                  isCustomerLocked ? 'bg-slate-100 text-slate-600 cursor-not-allowed' : 'bg-white'
                }`}
              >
                {state.customers.length === 0 && <option value="">-- Add customers first --</option>}
                {state.customers.map(c => (
                  <option key={c.id} value={c.name}>
                    {c.name} ({c.city})
                  </option>
                ))}
              </select>
            </div>

            {!isAssemblyMode ? (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Item / Product</label>
                  <select
                    value={itemCode}
                    onChange={e => handleSelectItem(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {state.items.length === 0 && <option value="">-- Add items first --</option>}
                    {state.items.map(it => (
                      <option key={it.code} value={it.code}>
                        {it.code} — {it.name}{' '}
                        {it.category === 'Trading Item'
                          ? `(Trading · ${it.unit || 'Pcs'})`
                          : `(${it.unitWeightKg} kg/pc)`}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Quantity ({isTradingItem ? selectedItem?.unit || 'Pcs' : 'Pcs'})
                  </label>
                  <NumericInput
                    min={1}
                    step="1"
                    value={qty}
                    onValueChange={handleQtyChange}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </>
            ) : (
              <>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Assembly / Set Label (Optional)
                  </label>
                  <input
                    type="text"
                    value={assemblyName}
                    onChange={e => setAssemblyName(e.target.value)}
                    placeholder="e.g. BLDC Body + BLDC Plate Set (auto-named if blank)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sets Dispatched (Syncs All Rows)
                  </label>
                  <NumericInput
                    min={1}
                    step="1"
                    value={assemblySetQty}
                    onValueChange={handleSetQtySync}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isAssemblyMode ? 'Collective Our Scale (kg)' : `Our Scale Weight (kg)${skipWeightAudit ? ' — N/A' : ''}`}
              </label>
              <NumericInput
                min={0}
                step="0.1"
                value={skipWeightAudit ? 0 : ourWeight}
                onValueChange={setOurWeight}
                disabled={skipWeightAudit}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-400"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isAssemblyMode ? 'Collective Cust Scale (kg)' : `Customer Scale Weight (kg)${skipWeightAudit ? ' — N/A' : ''}`}
              </label>
              <NumericInput
                min={0}
                step="0.1"
                value={skipWeightAudit ? 0 : custWeight}
                onValueChange={setCustWeight}
                disabled={skipWeightAudit}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-400"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Rate Basis</label>
              <select
                value={rateBasis}
                onChange={e => setRateBasis(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {!skipWeightAudit && (
                  <option value="Per KG">
                    {isAssemblyMode ? 'Per KG (Collective Total Weight)' : 'Per KG'}
                  </option>
                )}
                <option value={isAssemblyMode ? 'Per Set' : 'Per Pc'}>
                  {isAssemblyMode ? 'Per Set' : isTradingItem ? `Per ${selectedItem?.unit || 'Unit'}` : 'Per Pc'}
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rate (Rs. {rateBasis === 'Per KG' ? '/ kg' : isAssemblyMode ? '/ set' : '/ pc'})
              </label>
              <NumericInput
                min={0}
                step="0.01"
                value={rate}
                onValueChange={setRate}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Settlement</label>
              <select
                value={paymentMode}
                onChange={e => setPaymentMode(e.target.value as 'Credit (Customer Ledger)' | 'Cash')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Credit (Customer Ledger)">Credit (Customer Ledger)</option>
                <option value="Cash">Cash / Instant Deposit</option>
              </select>
            </div>

            {paymentMode === 'Cash' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Deposit To Account</label>
                <select
                  value={accountId}
                  onChange={e => setAccountId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {state.accounts.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className={isAssemblyMode ? 'sm:col-span-2 lg:col-span-1' : ''}>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Gate Pass / Dispatch Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="Gate pass #, vehicle, or remark"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>
            )}
          </div>

          {paymentMode === 'Cash' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Gate Pass / Dispatch Notes</label>
              <input
                type="text"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Gate pass #, vehicle, or remark"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              />
            </div>
          )}

          {isAssemblyMode && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-indigo-700" />
                    <span>Assembly Set Components</span>
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={handleAddAsmComponent}
                  disabled={state.items.length === 0}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-indigo-800 bg-white hover:bg-indigo-100 border border-indigo-300 rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Component</span>
                </button>
              </div>

              <div className="space-y-2">
                {resolvedAsmRows.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center bg-white p-2.5 rounded-lg border border-indigo-100 text-xs"
                  >
                    <div className="md:col-span-5">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        Component #{idx + 1}
                      </label>
                      <select
                        value={row.itemCode}
                        onChange={e => handleAsmComponentChange(idx, { itemCode: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        {state.items.map(it => (
                          <option key={it.code} value={it.code}>
                            {it.code} — {it.name} ({it.unitWeightKg} kg/pc)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        Qty ({row.item?.unit || 'Pcs'})
                      </label>
                      <NumericInput
                        min={1}
                        step="1"
                        value={row.qty}
                        onValueChange={v => handleAsmComponentChange(idx, { qty: v })}
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="md:col-span-2 text-slate-700 font-mono tabular-nums">
                      <div className="text-[10px] text-slate-500 font-sans">Component Wt</div>
                      <div className="font-semibold">
                        {fmtNum(row.bookWeightKg, 2)} kg{' '}
                        <span className="text-[10px] text-slate-400">({row.unitWeightKg}/pc)</span>
                      </div>
                    </div>
                    <div className="md:col-span-2">
                      <div className="text-[10px] text-slate-500">FG Stock ({row.compParty})</div>
                      <div
                        className={`font-mono tabular-nums font-bold ${
                          entryType === 'Sale' && row.availPcs < row.qty ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {fmtNum(row.availPcs)} pcs
                      </div>
                    </div>
                    <div className="md:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleRemoveAsmComponent(idx)}
                        disabled={assemblyComponents.length <= 2}
                        title={assemblyComponents.length <= 2 ? 'At least 2 components required' : 'Remove component'}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div
            className={`rounded-xl p-4 border flex flex-wrap items-center justify-between gap-4 text-xs ${
              willTriggerAudit ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center gap-5">
              {isAssemblyMode ? (
                <div>
                  <div className="text-slate-500">
                    Inventory {entryType === 'Return' ? 'Return (+)' : 'Deduction (-)'}
                  </div>
                  <div className="font-mono tabular-nums font-bold text-slate-900">
                    {resolvedAsmRows
                      .map(r => `${entryType === 'Return' ? '+' : '-'}${fmtNum(r.qty)} ${r.item?.name || r.itemCode}`)
                      .join(' · ')}
                  </div>
                </div>
              ) : (
                <div>
                  <div className="text-slate-500">
                    {isTradingItem ? 'Trading Stock Available' : `FG Stock Available (${targetParty})`}
                  </div>
                  <div className={`font-mono tabular-nums font-bold ${availPcs < qty && entryType === 'Sale' ? 'text-rose-700' : 'text-slate-900'}`}>
                    {fmtNum(availPcs)} {isTradingItem ? selectedItem?.unit || 'pcs' : 'pcs'}
                  </div>
                </div>
              )}
              {!skipWeightAudit && (
                <>
                  <div>
                    <div className="text-slate-500">{isAssemblyMode ? 'Collective Book Weight' : 'Book Weight'}</div>
                    <div className="font-mono tabular-nums font-bold text-slate-900">{fmtNum(bookWeightKg, 2)} kg</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Dual-Scale Variance</div>
                    <div className={`font-mono tabular-nums font-bold ${willTriggerAudit ? 'text-rose-700' : 'text-emerald-700'}`}>
                      {varianceKg > 0 ? '+' : ''}
                      {fmtNum(varianceKg, 2)} kg ({variancePct > 0 ? '+' : ''}
                      {variancePct.toFixed(2)}%)
                    </div>
                  </div>
                </>
              )}
              <div>
                <div className="text-slate-500">
                  Invoice Value{' '}
                  {rateBasis === 'Per KG' && !skipWeightAudit
                    ? `(${fmtNum(Number(custWeight) || bookWeightKg, 2)} kg × ${fmtCurr(rate)})`
                    : ''}
                </div>
                <div className="font-mono tabular-nums font-bold text-slatebrand-800 text-sm">{fmtCurr(invoiceAmount)}</div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {skipWeightAudit ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  Qty-Based Trading Dispatch
                </span>
              ) : willTriggerAudit ? (
                <span className="inline-flex items-center gap-1.5 text-rose-700 font-semibold">
                  <ShieldAlert className="w-4 h-4" />
                  Will Auto-Flag to Audit Queue
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  Within Scale Tolerance
                </span>
              )}
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Post {isAssemblyMode ? `Assembly ${entryType}` : entryType}</span>
              </button>
            </div>
          </div>
        </form>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Sales &amp; Dispatch Register</h3>
            <p className="text-xs text-slate-500">
              Filtered Net Value: <strong className="font-mono tabular-nums text-slate-800">{fmtCurr(totalFilteredAmt)}</strong>
            </p>
          </div>
          <ExportButtons onExport={handleExport} />
        </div>

        <FilterBar
          filterState={filters}
          onChange={(f, v) => setFilters(prev => ({ ...prev, [f]: v }))}
          onReset={() =>
            setFilters({
              dateFrom: '',
              dateTo: '',
              entryType: 'All',
              saleMode: 'All',
              auditStatus: 'All',
              customer: 'All',
              search: ''
            })
          }
          selects={[
            { field: 'entryType', label: 'Type', options: ['All', 'Sale', 'Return'] },
            { field: 'saleMode', label: 'Mode', options: ['All', 'Job-Work Labor', 'Own Material Sale'] },
            { field: 'auditStatus', label: 'Audit', options: ['All', 'OK', 'Review in Audit', 'Audit Cleared', 'Audit Rejected'] },
            { field: 'customer', label: 'Customer', options: ['All', ...state.customers.map(c => c.name)] }
          ]}
          searchPlaceholder="Search ID, item, JW#, customer..."
          totalCount={state.sales.length}
          filteredCount={filteredSales.length}
        />

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Ref / Date</th>
                <th className="px-4 py-3 font-semibold">Customer &amp; Mode</th>
                <th className="px-4 py-3 font-semibold">Item</th>
                <th className="px-4 py-3 font-semibold text-right">Qty</th>
                <th className="px-4 py-3 font-semibold text-right">Book vs Cust Wt</th>
                <th className="px-4 py-3 font-semibold text-right">Variance</th>
                <th className="px-4 py-3 font-semibold">Audit</th>
                <th className="px-4 py-3 font-semibold text-right">Amount</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    No sales or dispatch records match your filters.
                  </td>
                </tr>
              ) : (
                filteredSales.map(s => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-slatebrand-700">{s.id}</div>
                      <div className="text-[11px] text-slate-500">{s.date}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{s.customerName}</div>
                      <div className="text-[11px] text-slate-500">
                        {s.entryType} · {s.saleMode} {s.jobWorkId ? `(${s.jobWorkId})` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {s.isAssembly && s.assemblyComponents && s.assemblyComponents.length > 0 ? (
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold uppercase tracking-wide">
                              Assembly Set
                            </span>
                            <span className="font-semibold text-slate-900">{s.itemName}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                            {s.assemblyComponents.map(c => (
                              <button
                                key={c.itemCode}
                                type="button"
                                onClick={() => onQuickItem(c.itemCode)}
                                className="text-slatebrand-700 hover:underline font-medium"
                              >
                                {fmtNum(c.qty)}× {c.itemName} ({fmtNum(c.bookWeightKg, 1)} kg)
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onQuickItem(s.itemCode)}
                            className="font-semibold text-slatebrand-700 hover:underline text-left"
                          >
                            {s.itemName}
                          </button>
                          <div className="text-[11px] text-slate-500 font-mono">{s.itemCode}</div>
                        </>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                      {s.isAssembly && s.assemblyComponents?.length ? (
                        <div>
                          <div>{fmtNum(s.qty)} sets</div>
                          <div className="text-[10px] text-slate-500 font-normal">
                            {fmtNum(s.assemblyComponents.reduce((sum, c) => sum + Number(c.qty), 0))} pcs
                          </div>
                        </div>
                      ) : (
                        `${fmtNum(s.qty)} pcs`
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {fmtNum(s.bookWeightKg, 1)} / {fmtNum(s.customerScaleWeightKg, 1)} kg
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono tabular-nums font-semibold ${
                        s.varianceKg < -1.5 || Math.abs(s.variancePct) > 0.5 ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {s.varianceKg > 0 ? '+' : ''}
                      {fmtNum(s.varianceKg, 2)} kg ({s.variancePct}%)
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          s.auditStatus === 'Review in Audit'
                            ? 'bg-rose-100 text-rose-700'
                            : s.auditStatus === 'Audit Rejected'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {s.auditStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                      {s.entryType === 'Return' ? '-' : ''}
                      {fmtCurr(s.totalAmount)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          setEditSaleDraft({
                            id: s.id,
                            date: s.date,
                            entryType: s.entryType,
                            saleMode: s.saleMode,
                            isAssembly: Boolean(s.isAssembly && s.assemblyComponents?.length),
                            assemblyName: s.assemblyName || s.itemName || '',
                            assemblyComponents:
                              s.isAssembly && s.assemblyComponents?.length
                                ? s.assemblyComponents.map(c => ({ itemCode: c.itemCode, qty: Number(c.qty) || 0 }))
                                : [],
                            itemCode: s.itemCode,
                            customerName: s.customerName,
                            qty: Number(s.qty) || 0,
                            ourWeight: Number(s.ourScaleWeightKg) || 0,
                            custWeight: Number(s.customerScaleWeightKg) || 0,
                            rateBasis: s.rateBasis || (s.isAssembly ? 'Per KG' : 'Per Pc'),
                            rate: Number(s.rate) || 0,
                            paymentMode: s.paymentMode === 'Cash' ? 'Cash' : 'Credit (Customer Ledger)',
                            accountId: s.accountId || state.accounts[0]?.id || '',
                            notes: s.notes || ''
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

      {editSaleDraft && (() => {
        const d = editSaleDraft;
        const editItem = !d.isAssembly ? state.items.find(i => i.code === d.itemCode) || state.items[0] : undefined;
        const editIsTrading = !d.isAssembly && editItem?.category === 'Trading Item';
        const editBookWt = d.isAssembly
          ? computeAsmBookWt(d.assemblyComponents)
          : editItem
            ? (Number(d.qty) || 0) * (Number(editItem.unitWeightKg) || 0)
            : 0;
        const editSkipWeight = d.isAssembly
          ? editBookWt <= 0
          : editIsTrading || (editItem ? Number(editItem.unitWeightKg) <= 0 : false);
        const editVarKg = editSkipWeight ? 0 : (Number(d.custWeight) || 0) - editBookWt;
        const editInvoice =
          d.rateBasis === 'Per KG' && (Number(d.custWeight) || editBookWt) > 0
            ? (Number(d.custWeight) || editBookWt) * (Number(d.rate) || 0)
            : (Number(d.qty) || 0) * (Number(d.rate) || 0);
        const linkedAudit = state.audits.find(a => a.sourceRef === d.id);
        const structuralLocked =
          Boolean(linkedAudit) &&
          linkedAudit!.status !== 'Open Investigation' &&
          Number(linkedAudit!.adjustmentQtyKg) !== 0;

        const handleSaveSaleEdit = (e: React.FormEvent) => {
          e.preventDefault();
          let errMsg = '';
          let finalAmt = editInvoice;
          let shortageWarn: string | null = null;
          setState(prev => {
            const res = updateSaleEntry(prev, {
              id: d.id,
              date: d.date,
              entryType: d.entryType,
              saleMode: d.saleMode,
              isAssembly: d.isAssembly,
              assemblyName: d.isAssembly ? d.assemblyName : undefined,
              assemblyComponents: d.isAssembly ? d.assemblyComponents : undefined,
              itemCode: d.itemCode,
              customerName: d.customerName,
              qty: d.qty,
              ourWeight: editSkipWeight ? 0 : d.ourWeight,
              custWeight: editSkipWeight ? 0 : d.custWeight,
              rateBasis: d.rateBasis,
              rate: d.rate,
              paymentMode: d.paymentMode,
              accountId: d.accountId,
              notes: d.notes
            });
            if (!res.ok) {
              errMsg = res.error;
              return prev;
            }
            finalAmt = res.invoiceAmount;
            shortageWarn = res.shortageWarning;
            return res.state;
          });
          if (errMsg) {
            onNotify(errMsg, 'error');
            return;
          }
          if (shortageWarn) onNotify(shortageWarn, 'warning');
          onNotify(`Updated ${d.id} (${d.date} · ${fmtCurr(finalAmt)}).`, 'success');
          setEditSaleDraft(null);
        };

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden my-auto">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Edit {d.isAssembly ? 'Assembly Set ' : ''}Sale / Dispatch Entry — {d.id}
                  </h4>
                  {structuralLocked && (
                    <p className="text-[11px] text-amber-700 mt-0.5">
                      Audit {linkedAudit?.id} posted inventory adjustments; Item, Customer, Mode &amp; Qty are locked.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setEditSaleDraft(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveSaleEdit} className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                    <input
                      type="date"
                      value={d.date}
                      onChange={e => setEditSaleDraft(prev => (prev ? { ...prev, date: e.target.value } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Entry Type</label>
                    <select
                      value={d.entryType}
                      disabled={structuralLocked}
                      onChange={e =>
                        setEditSaleDraft(prev =>
                          prev ? { ...prev, entryType: e.target.value as 'Sale' | 'Return' } : prev
                        )
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    >
                      <option value="Sale">Sale / Dispatch</option>
                      <option value="Return">Sales Return</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Billing Mode</label>
                    <select
                      value={d.saleMode}
                      disabled={structuralLocked || editIsTrading}
                      onChange={e =>
                        setEditSaleDraft(prev =>
                          prev
                            ? { ...prev, saleMode: e.target.value as 'Job-Work Labor' | 'Own Material Sale' }
                            : prev
                        )
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    >
                      {!editIsTrading && <option value="Job-Work Labor">Job-Work Labor</option>}
                      <option value="Own Material Sale">Own Material Sale</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Customer</label>
                    <select
                      value={d.customerName}
                      disabled={structuralLocked}
                      onChange={e =>
                        setEditSaleDraft(prev => (prev ? { ...prev, customerName: e.target.value } : prev))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    >
                      {state.customers.map(c => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {!d.isAssembly ? (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Item / Product</label>
                        <select
                          value={d.itemCode}
                          disabled={structuralLocked}
                          onChange={e => {
                            const nextIt = state.items.find(i => i.code === e.target.value);
                            const bw =
                              nextIt && !(nextIt.category === 'Trading Item' && Number(nextIt.unitWeightKg) <= 0)
                                ? Number((nextIt.unitWeightKg * d.qty).toFixed(2))
                                : 0;
                            setEditSaleDraft(prev =>
                              prev
                                ? {
                                    ...prev,
                                    itemCode: e.target.value,
                                    saleMode:
                                      nextIt?.category === 'Trading Item' ? 'Own Material Sale' : prev.saleMode,
                                    ourWeight: bw,
                                    custWeight: bw
                                  }
                                : prev
                            );
                          }}
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        >
                          {state.items.map(it => (
                            <option key={it.code} value={it.code}>
                              {it.code} — {it.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity</label>
                        <NumericInput
                          min={1}
                          step="1"
                          disabled={structuralLocked}
                          value={d.qty}
                          onValueChange={val => {
                            const bw =
                              editItem && !editSkipWeight ? Number((editItem.unitWeightKg * val).toFixed(2)) : 0;
                            setEditSaleDraft(prev =>
                              prev ? { ...prev, qty: val, ourWeight: bw, custWeight: bw } : prev
                            );
                          }}
                          className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Assembly Label</label>
                        <input
                          type="text"
                          value={d.assemblyName}
                          onChange={e =>
                            setEditSaleDraft(prev => (prev ? { ...prev, assemblyName: e.target.value } : prev))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Set Count</label>
                        <NumericInput
                          min={1}
                          step="1"
                          disabled={structuralLocked}
                          value={d.qty}
                          onValueChange={val => {
                            setEditSaleDraft(prev => {
                              if (!prev) return prev;
                              const nextComps = prev.assemblyComponents.map(c => ({ ...c, qty: val }));
                              const bw = computeAsmBookWt(nextComps);
                              return { ...prev, qty: val, assemblyComponents: nextComps, ourWeight: bw, custWeight: bw };
                            });
                          }}
                          className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                    </>
                  )}
                  {!editSkipWeight && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {d.isAssembly ? 'Collective Our Scale (kg)' : 'Our Scale (kg)'}
                        </label>
                        <NumericInput
                          min={0}
                          step="0.1"
                          value={d.ourWeight}
                          onValueChange={val =>
                            setEditSaleDraft(prev => (prev ? { ...prev, ourWeight: val } : prev))
                          }
                          className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {d.isAssembly ? 'Collective Cust Scale (kg)' : 'Cust Scale (kg)'}
                        </label>
                        <NumericInput
                          min={0}
                          step="0.1"
                          value={d.custWeight}
                          onValueChange={val =>
                            setEditSaleDraft(prev => (prev ? { ...prev, custWeight: val } : prev))
                          }
                          className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    </>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Rate Basis</label>
                    <select
                      value={d.rateBasis}
                      onChange={e =>
                        setEditSaleDraft(prev => (prev ? { ...prev, rateBasis: e.target.value } : prev))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {!editSkipWeight && <option value="Per KG">Per KG</option>}
                      <option value={d.isAssembly ? 'Per Set' : 'Per Pc'}>
                        {d.isAssembly ? 'Per Set' : 'Per Pc'}
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Rate (Rs.)</label>
                    <NumericInput
                      min={0}
                      step="0.01"
                      value={d.rate}
                      onValueChange={val => setEditSaleDraft(prev => (prev ? { ...prev, rate: val } : prev))}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Settlement</label>
                    <select
                      value={d.paymentMode}
                      onChange={e =>
                        setEditSaleDraft(prev =>
                          prev
                            ? {
                                ...prev,
                                paymentMode: e.target.value as 'Credit (Customer Ledger)' | 'Cash',
                                accountId: prev.accountId || state.accounts[0]?.id || ''
                              }
                            : prev
                        )
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Credit (Customer Ledger)">Credit (Customer Ledger)</option>
                      <option value="Cash">Cash / Instant Deposit</option>
                    </select>
                  </div>
                  {d.paymentMode === 'Cash' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Deposit Account</label>
                      <select
                        value={d.accountId}
                        onChange={e =>
                          setEditSaleDraft(prev => (prev ? { ...prev, accountId: e.target.value } : prev))
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        {state.accounts.map(a => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                    <input
                      type="text"
                      value={d.notes}
                      onChange={e => setEditSaleDraft(prev => (prev ? { ...prev, notes: e.target.value } : prev))}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>

                {d.isAssembly && (
                  <div className="p-3 rounded-lg bg-indigo-50/50 border border-indigo-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-indigo-950">Assembly Set Components</span>
                      {!structuralLocked && (
                        <button
                          type="button"
                          onClick={() => {
                            const used = new Set(d.assemblyComponents.map(c => c.itemCode));
                            const nextIt = state.items.find(i => !used.has(i.code)) || state.items[0];
                            if (!nextIt) return;
                            setEditSaleDraft(prev => {
                              if (!prev) return prev;
                              const nextComps = [...prev.assemblyComponents, { itemCode: nextIt.code, qty: prev.qty || 1 }];
                              const bw = computeAsmBookWt(nextComps);
                              return { ...prev, assemblyComponents: nextComps, ourWeight: bw, custWeight: bw };
                            });
                          }}
                          className="text-[11px] font-semibold text-indigo-700 hover:underline"
                        >
                          + Add Component
                        </button>
                      )}
                    </div>
                    {d.assemblyComponents.map((comp, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center text-xs">
                        <div className="col-span-7">
                          <select
                            value={comp.itemCode}
                            disabled={structuralLocked}
                            onChange={e => {
                              const code = e.target.value;
                              setEditSaleDraft(prev => {
                                if (!prev) return prev;
                                const nextComps = prev.assemblyComponents.map((c, i) =>
                                  i === idx ? { ...c, itemCode: code } : c
                                );
                                const bw = computeAsmBookWt(nextComps);
                                return { ...prev, assemblyComponents: nextComps, ourWeight: bw, custWeight: bw };
                              });
                            }}
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                          >
                            {state.items.map(it => (
                              <option key={it.code} value={it.code}>
                                {it.code} — {it.name} ({it.unitWeightKg} kg)
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-span-4">
                          <NumericInput
                            min={1}
                            step="1"
                            disabled={structuralLocked}
                            value={comp.qty}
                            onValueChange={val => {
                              setEditSaleDraft(prev => {
                                if (!prev) return prev;
                                const nextComps = prev.assemblyComponents.map((c, i) =>
                                  i === idx ? { ...c, qty: val } : c
                                );
                                const bw = computeAsmBookWt(nextComps);
                                return { ...prev, assemblyComponents: nextComps, ourWeight: bw, custWeight: bw };
                              });
                            }}
                            className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                          />
                        </div>
                        <div className="col-span-1 flex justify-end">
                          <button
                            type="button"
                            disabled={structuralLocked || d.assemblyComponents.length <= 2}
                            onClick={() => {
                              setEditSaleDraft(prev => {
                                if (!prev || prev.assemblyComponents.length <= 2) return prev;
                                const nextComps = prev.assemblyComponents.filter((_, i) => i !== idx);
                                const bw = computeAsmBookWt(nextComps);
                                return { ...prev, assemblyComponents: nextComps, ourWeight: bw, custWeight: bw };
                              });
                            }}
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded disabled:opacity-30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  {!editSkipWeight ? (
                    <span>
                      Book: <strong className="font-mono">{fmtNum(editBookWt, 2)} kg</strong> · Variance:{' '}
                      <strong className="font-mono">
                        {editVarKg > 0 ? '+' : ''}
                        {fmtNum(editVarKg, 2)} kg
                      </strong>
                    </span>
                  ) : (
                    <span>Qty-Based Trading Dispatch</span>
                  )}
                  <span>
                    Updated Invoice: <strong className="font-mono text-slatebrand-800">{fmtCurr(editInvoice)}</strong>
                  </span>
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditSaleDraft(null)}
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
    </div>
  );
};

interface PurchasesViewProps {
  state: ERPState;
  setState: React.Dispatch<React.SetStateAction<ERPState>>;
  onNavigate: (route: RouteId, subTab?: ConfigSubTab) => void;
  onNotify: (msg: string, type?: ToastType) => void;
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({ state, setState, onNavigate, onNotify }) => {
  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const [ownershipType, setOwnershipType] = useState<OwnershipType>('Own Material');
  const [category, setCategory] = useState<'Raw Material' | 'Consumables' | 'Wastage Replacement' | 'Trading Item'>('Raw Material');
  const [vendorOrParty, setVendorOrParty] = useState(state.vendors[0]?.name || '');
  const [materialSelection, setMaterialSelection] = useState(state.rawMaterials[0]?.id || '__NEW__');
  const [customMaterialName, setCustomMaterialName] = useState('');
  const [unit, setUnit] = useState('KG');
  const [standardId, setStandardId] = useState(getDefaultStandard(state).id);
  const [qty, setQty] = useState(500);
  const [rate, setRate] = useState(680);
  const [paymentStatus, setPaymentStatus] = useState('Credit (Vendor Ledger)');
  const [accountId, setAccountId] = useState(state.accounts[0]?.id || '');
  const [notes, setNotes] = useState('');
  const [editPurchaseDraft, setEditPurchaseDraft] = useState<{
    id: string;
    date: string;
    ownershipType: OwnershipType;
    category: 'Raw Material' | 'Consumables' | 'Wastage Replacement' | 'Trading Item';
    vendorOrParty: string;
    materialSelection: string;
    unit: string;
    standardId: string;
    qty: number;
    rate: number;
    paymentStatus: string;
    accountId: string;
    notes: string;
  } | null>(null);

  const [filters, setFilters] = useState<Record<string, string>>({
    dateFrom: '',
    dateTo: '',
    ownershipType: 'All',
    category: 'All',
    search: ''
  });

  const tradingItems = useMemo(
    () => state.items.filter(i => i.category === 'Trading Item'),
    [state.items]
  );

  const matchingPools = useMemo(() => {
    if (category === 'Trading Item') return [];
    return state.rawMaterials.filter(r => {
      if (r.ownershipType !== ownershipType) return false;
      const isCons = isConsumablePool(state, r);
      const isWastageRepl = isWastageReplacementPool(r);
      if (category === 'Wastage Replacement') return isWastageRepl;
      if (category === 'Consumables') return isCons;
      return !isCons && !isWastageRepl;
    });
  }, [state, ownershipType, category]);

  useEffect(() => {
    if (ownershipType === 'Party Material') {
      if (!state.customers.some(c => c.name === vendorOrParty)) {
        setVendorOrParty(state.customers[0]?.name || '');
      }
      setCategory('Raw Material');
      setRate(0);
    } else {
      if (!state.vendors.some(v => v.name === vendorOrParty)) {
        setVendorOrParty(state.vendors[0]?.name || '');
      }
    }
  }, [ownershipType, state.customers, state.vendors, vendorOrParty]);

  useEffect(() => {
    if (category === 'Trading Item') {
      const selectedTrd = tradingItems.find(t => t.code === materialSelection) || tradingItems[0];
      if (selectedTrd && selectedTrd.code !== materialSelection) {
        setMaterialSelection(selectedTrd.code);
        setUnit(selectedTrd.unit || 'Pcs');
        setRate(Number(selectedTrd.purchaseRate) || 0);
      } else if (!selectedTrd && materialSelection !== '') {
        setMaterialSelection('');
        setUnit('Pcs');
      }
      return;
    }
    if (materialSelection !== '__NEW__' && !matchingPools.some(r => r.id === materialSelection)) {
      const preferred =
        (ownershipType === 'Party Material'
          ? matchingPools.find(r => r.partyName === vendorOrParty)
          : matchingPools[0]) || matchingPools[0];
      if (preferred) {
        setMaterialSelection(preferred.id);
        setUnit(preferred.unit);
        if (ownershipType === 'Own Material' && preferred.avgRate > 0) setRate(preferred.avgRate);
        if (preferred.standardId) setStandardId(preferred.standardId);
      } else {
        setMaterialSelection('__NEW__');
        setUnit(category === 'Consumables' ? 'Ltr' : 'KG');
      }
    }
  }, [ownershipType, category, vendorOrParty, matchingPools, tradingItems, materialSelection]);

  const handlePoolChange = (val: string) => {
    setMaterialSelection(val);
    if (category === 'Trading Item') {
      const trd = tradingItems.find(i => i.code === val);
      if (trd) {
        setUnit(trd.unit || 'Pcs');
        setRate(Number(trd.purchaseRate) || 0);
      }
      return;
    }
    const pool = state.rawMaterials.find(r => r.id === val);
    if (pool) {
      setUnit(pool.unit);
      if (ownershipType === 'Own Material' && pool.avgRate > 0) {
        setRate(pool.avgRate);
      }
      if (pool.standardId) setStandardId(pool.standardId);
    } else {
      setUnit(category === 'Consumables' ? 'Ltr' : 'KG');
    }
  };

  const totalAmount = ownershipType === 'Party Material' ? 0 : (Number(qty) || 0) * (Number(rate) || 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let errMsg = '';
    let createdPurId = '';
    let finalAmt = totalAmount;

    setState(prev => {
      const res = postPurchaseEntry(prev, {
        date,
        ownershipType,
        category,
        vendorOrParty,
        materialSelection,
        customMaterialName,
        unit,
        standardId,
        qty,
        rate,
        paymentStatus,
        accountId,
        notes
      });
      if (!res.ok) {
        errMsg = res.error;
        return prev;
      }
      createdPurId = res.purId;
      finalAmt = res.totalAmount;
      return res.state;
    });

    if (errMsg) {
      onNotify(errMsg, 'error');
      return;
    }

    onNotify(
      ownershipType === 'Party Material'
        ? `Party inward ${createdPurId} recorded (${fmtNum(qty)} ${unit} added to ${vendorOrParty} custody).`
        : `Purchase ${createdPurId} posted (${fmtCurr(finalAmt)}).`,
      'success'
    );
    setCustomMaterialName('');
    setNotes('');
  };

  const filteredPurchases = useMemo(() => {
    return state.purchases.filter(
      p =>
        matchesDateRange(p.date, filters.dateFrom, filters.dateTo) &&
        (filters.ownershipType === 'All' || p.ownershipType === filters.ownershipType) &&
        (filters.category === 'All' || p.category === filters.category) &&
        matchesSearch(filters.search, [p.id, p.vendorOrParty, p.materialName, p.paymentStatus, p.notes])
    );
  }, [state.purchases, filters]);

  const handleExport = (format: 'xls' | 'csv') => {
    downloadSpreadsheet(
      'FoundryCast_Purchases_Inward',
      'Purchases & Party Inward',
      ['Ref ID', 'Date', 'Ownership', 'Category', 'Vendor / Party', 'Material', 'Qty', 'Unit', 'Rate', 'Amount', 'Status', 'Notes'],
      filteredPurchases.map(p => [
        p.id,
        p.date,
        p.ownershipType,
        p.category,
        p.vendorOrParty,
        p.materialName,
        p.qty,
        p.unit,
        p.rate,
        p.totalAmount,
        p.paymentStatus,
        p.notes || ''
      ]),
      format,
      msg => onNotify(msg, 'success')
    );
  };

  return (
    <div className="space-y-6">
      {state.vendors.length === 0 && state.customers.length === 0 && (
        <EmptySetupBanner
          title="Add Vendors or Customers First"
          description="Add suppliers for own-material purchases or customers for party-supplied metal inward."
          buttonLabel="Configure Vendors"
          onNavigate={onNavigate}
          targetRoute="configurations"
          targetSubTab="vendors"
        />
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-slatebrand-700 text-white">
            <PackagePlus className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Record Material Purchase or Party Metal Inward</h3>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ownership Type</label>
              <select
                value={ownershipType}
                onChange={e => setOwnershipType(e.target.value as OwnershipType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="Own Material">Own Material Purchase (Payable)</option>
                <option value="Party Material">Party Material Inward (Custody)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {ownershipType === 'Party Material' ? 'Customer Party' : 'Supplier / Vendor'}
              </label>
              <select
                value={vendorOrParty}
                onChange={e => setVendorOrParty(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {(ownershipType === 'Party Material' ? state.customers : state.vendors).map(entity => (
                  <option key={entity.id} value={entity.name}>
                    {entity.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={e => setCategory(e.target.value as 'Raw Material' | 'Consumables' | 'Wastage Replacement' | 'Trading Item')}
                disabled={ownershipType === 'Party Material'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Raw Material">Raw Material</option>
                <option value="Consumables">Consumables</option>
                <option value="Wastage Replacement">Wastage Replacement (Asset Pool)</option>
                <option value="Trading Item">Trading Item (Resale Stock)</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  {category === 'Trading Item'
                    ? 'Trading Item (Adds to Trading / Finished Stock)'
                    : category === 'Consumables'
                      ? 'Consumable Stock Pool'
                      : category === 'Wastage Replacement'
                        ? 'Wastage Replacement Asset Pool'
                        : 'Raw Material Stock Pool'}
                </label>
                {category === 'Trading Item' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('trading_items')}
                    className="text-[11px] font-semibold text-slatebrand-700 hover:underline"
                  >
                    + Manage Trading Items
                  </button>
                )}
              </div>
              {category === 'Trading Item' ? (
                <select
                  value={materialSelection}
                  onChange={e => handlePoolChange(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {tradingItems.length === 0 ? (
                    <option value="">-- No Trading Items Configured (Add in Inventory &gt; Trading Items) --</option>
                  ) : (
                    tradingItems.map(trd => (
                      <option key={trd.code} value={trd.code}>
                        {trd.code}: {trd.name} ({trd.unit || 'Pcs'} · Buy {fmtCurr(trd.purchaseRate || 0)})
                      </option>
                    ))
                  )}
                </select>
              ) : (
                <select
                  value={materialSelection}
                  onChange={e => handlePoolChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {matchingPools.map(r => (
                    <option key={r.id} value={r.id}>
                      {r.id}: {r.name} ({r.partyName} — {fmtNum(r.qty, 2)} {r.unit})
                    </option>
                  ))}
                  <option value="__NEW__">
                    {category === 'Consumables'
                      ? '+ Create New Consumable Pool...'
                      : category === 'Wastage Replacement'
                        ? '+ Create New Wastage Replacement Pool...'
                        : '+ Create New Raw Material Pool...'}
                  </option>
                </select>
              )}
            </div>

            {category !== 'Trading Item' && materialSelection === '__NEW__' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">New Material Pool Name</label>
                  <input
                    type="text"
                    value={customMaterialName}
                    onChange={e => setCustomMaterialName(e.target.value)}
                    placeholder="e.g. Tamoor Fan Zinc Alloy"
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
                  <select
                    value={unit}
                    onChange={e => setUnit(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="KG">KG</option>
                    <option value="Ltr">Ltr</option>
                    <option value="Pcs">Pcs</option>
                  </select>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity ({unit})</label>
              <NumericInput
                min={0.01}
                step="0.01"
                value={qty}
                onValueChange={setQty}
                required
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rate (Rs. / {unit}) {ownershipType === 'Party Material' ? '(Zero Payable)' : ''}
              </label>
              <NumericInput
                min={0}
                step="0.01"
                value={ownershipType === 'Party Material' ? 0 : rate}
                onValueChange={setRate}
                disabled={ownershipType === 'Party Material'}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
              />
            </div>

            {ownershipType === 'Own Material' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Mode</label>
                  <select
                    value={paymentStatus}
                    onChange={e => setPaymentStatus(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Credit (Vendor Ledger)">Credit (Vendor Ledger)</option>
                    <option value="Paid Cash/Bank">Paid Cash / Bank Immediately</option>
                  </select>
                </div>

                {paymentStatus === 'Paid Cash/Bank' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Paid From Account</label>
                    <select
                      value={accountId}
                      onChange={e => setAccountId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {state.accounts.map(a => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Gate Pass / Invoice Reference Notes</label>
              <input
                type="text"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Supplier bill #, inward gate pass #, or remarks"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
            <div className="text-xs text-slate-600 flex items-center gap-2">
              {ownershipType === 'Party Material' ? (
                <span className="inline-flex items-center gap-1.5 text-amber-800 font-medium">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  Party Metal Custody Inward: Rs. 0 Payable added to vendor ledger.
                </span>
              ) : (
                <span>
                  Total Bill Value: <strong className="font-mono tabular-nums text-slate-900">{fmtCurr(totalAmount)}</strong>
                </span>
              )}
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{ownershipType === 'Party Material' ? 'Receive Party Material' : 'Record Purchase'}</span>
            </button>
          </div>
        </form>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">Purchases &amp; Party Inward Register</h3>
          <ExportButtons onExport={handleExport} />
        </div>

        <FilterBar
          filterState={filters}
          onChange={(f, v) => setFilters(prev => ({ ...prev, [f]: v }))}
          onReset={() => setFilters({ dateFrom: '', dateTo: '', ownershipType: 'All', category: 'All', search: '' })}
          selects={[
            { field: 'ownershipType', label: 'Ownership', options: ['All', 'Own Material', 'Party Material'] },
            { field: 'category', label: 'Category', options: ['All', 'Raw Material', 'Consumables', 'Wastage Replacement', 'Trading Item'] }
          ]}
          searchPlaceholder="Search ID, vendor/party, material..."
          totalCount={state.purchases.length}
          filteredCount={filteredPurchases.length}
        />

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Ref / Date</th>
                <th className="px-4 py-3 font-semibold">Ownership</th>
                <th className="px-4 py-3 font-semibold">Vendor / Customer Party</th>
                <th className="px-4 py-3 font-semibold">Material</th>
                <th className="px-4 py-3 font-semibold text-right">Qty</th>
                <th className="px-4 py-3 font-semibold text-right">Rate</th>
                <th className="px-4 py-3 font-semibold text-right">Amount</th>
                <th className="px-4 py-3 font-semibold">Settlement</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPurchases.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    No purchase or inward records match your filters.
                  </td>
                </tr>
              ) : (
                filteredPurchases.map(p => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-slatebrand-700">{p.id}</div>
                      <div className="text-[11px] text-slate-500">{p.date}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          p.ownershipType === 'Party Material'
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-slatebrand-100 text-slatebrand-800'
                        }`}
                      >
                        {p.ownershipType}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800">{p.vendorOrParty}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{p.materialName}</div>
                      <div className="text-[11px] text-slate-500">{p.notes || p.category}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                      {fmtNum(p.qty, 2)} {p.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">{fmtCurr(p.rate)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                      {fmtCurr(p.totalAmount)}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{p.paymentStatus}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          const cat = (p.category as 'Raw Material' | 'Consumables' | 'Wastage Replacement' | 'Trading Item') || 'Raw Material';
                          const sel =
                            cat === 'Trading Item'
                              ? p.materialId ||
                                state.items.find(i => i.category === 'Trading Item' && i.name === p.materialName)?.code ||
                                ''
                              : p.rawMaterialId ||
                                state.rawMaterials.find(
                                  r => r.name === p.materialName && r.ownershipType === p.ownershipType
                                )?.id ||
                                '';
                          setEditPurchaseDraft({
                            id: p.id,
                            date: p.date,
                            ownershipType: p.ownershipType,
                            category: p.ownershipType === 'Party Material' ? 'Raw Material' : cat,
                            vendorOrParty: p.vendorOrParty,
                            materialSelection: sel,
                            unit: p.unit || 'KG',
                            standardId: p.standardId || getDefaultStandard(state).id,
                            qty: Number(p.qty) || 0,
                            rate: Number(p.rate) || 0,
                            paymentStatus:
                              p.ownershipType === 'Party Material'
                                ? 'Credit (Vendor Ledger)'
                                : p.paymentStatus || 'Credit (Vendor Ledger)',
                            accountId: p.accountId || state.accounts[0]?.id || '',
                            notes: p.notes || ''
                          });
                        }}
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

      {editPurchaseDraft && (() => {
        const d = editPurchaseDraft;
        const editPools =
          d.category === 'Trading Item'
            ? []
            : state.rawMaterials.filter(r => {
                if (r.ownershipType !== d.ownershipType) return false;
                const isCons = isConsumablePool(state, r);
                const isWastageRepl = isWastageReplacementPool(r);
                if (d.category === 'Wastage Replacement') return isWastageRepl;
                if (d.category === 'Consumables') return isCons;
                return !isCons && !isWastageRepl;
              });
        const editTotal = d.ownershipType === 'Party Material' ? 0 : (Number(d.qty) || 0) * (Number(d.rate) || 0);

        const handleSavePurchaseEdit = (e: React.FormEvent) => {
          e.preventDefault();
          let errMsg = '';
          let finalAmt = editTotal;
          setState(prev => {
            const res = updatePurchaseEntry(prev, {
              id: d.id,
              date: d.date,
              ownershipType: d.ownershipType,
              category: d.category,
              vendorOrParty: d.vendorOrParty,
              materialSelection: d.materialSelection,
              unit: d.unit,
              standardId: d.standardId,
              qty: d.qty,
              rate: d.rate,
              paymentStatus: d.paymentStatus,
              accountId: d.accountId,
              notes: d.notes
            });
            if (!res.ok) {
              errMsg = res.error;
              return prev;
            }
            finalAmt = res.totalAmount;
            return res.state;
          });
          if (errMsg) {
            onNotify(errMsg, 'error');
            return;
          }
          onNotify(`Updated ${d.id} (${d.date} · ${fmtCurr(finalAmt)}).`, 'success');
          setEditPurchaseDraft(null);
        };

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden my-auto">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900">Edit Purchase / Inward Entry — {d.id}</h4>
                <button
                  type="button"
                  onClick={() => setEditPurchaseDraft(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSavePurchaseEdit} className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                    <input
                      type="date"
                      value={d.date}
                      onChange={e => setEditPurchaseDraft(prev => (prev ? { ...prev, date: e.target.value } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Ownership</label>
                    <select
                      value={d.ownershipType}
                      onChange={e => {
                        const nextOwn = e.target.value as OwnershipType;
                        const nextParty =
                          nextOwn === 'Party Material'
                            ? state.customers[0]?.name || ''
                            : state.vendors[0]?.name || '';
                        const nextCat = nextOwn === 'Party Material' ? 'Raw Material' : d.category;
                        const nextPool = state.rawMaterials.find(r => {
                          if (r.ownershipType !== nextOwn) return false;
                          const isCons = isConsumablePool(state, r);
                          const isWastageRepl = isWastageReplacementPool(r);
                          if (nextCat === 'Wastage Replacement') return isWastageRepl;
                          if (nextCat === 'Consumables') return isCons;
                          return !isCons && !isWastageRepl;
                        });
                        setEditPurchaseDraft(prev =>
                          prev
                            ? {
                                ...prev,
                                ownershipType: nextOwn,
                                category: nextCat,
                                vendorOrParty: nextParty,
                                materialSelection: nextPool?.id || prev.materialSelection,
                                rate: nextOwn === 'Party Material' ? 0 : nextPool?.avgRate || prev.rate
                              }
                            : prev
                        );
                      }}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Own Material">Own Material Purchase</option>
                      <option value="Party Material">Party Material Inward</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {d.ownershipType === 'Party Material' ? 'Customer Party' : 'Vendor'}
                    </label>
                    <select
                      value={d.vendorOrParty}
                      onChange={e =>
                        setEditPurchaseDraft(prev => (prev ? { ...prev, vendorOrParty: e.target.value } : prev))
                      }
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {(d.ownershipType === 'Party Material' ? state.customers : state.vendors).map(ent => (
                        <option key={ent.id} value={ent.name}>
                          {ent.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                    <select
                      value={d.category}
                      disabled={d.ownershipType === 'Party Material'}
                      onChange={e => {
                        const nextCat = e.target.value as 'Raw Material' | 'Consumables' | 'Wastage Replacement' | 'Trading Item';
                        const nextSel =
                          nextCat === 'Trading Item'
                            ? tradingItems[0]?.code || ''
                            : state.rawMaterials.find(r => {
                                if (r.ownershipType !== d.ownershipType) return false;
                                const isCons = isConsumablePool(state, r);
                                const isWastageRepl = isWastageReplacementPool(r);
                                if (nextCat === 'Wastage Replacement') return isWastageRepl;
                                if (nextCat === 'Consumables') return isCons;
                                return !isCons && !isWastageRepl;
                              })?.id || '';
                        setEditPurchaseDraft(prev =>
                          prev ? { ...prev, category: nextCat, materialSelection: nextSel } : prev
                        );
                      }}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    >
                      <option value="Raw Material">Raw Material</option>
                      <option value="Consumables">Consumables</option>
                      <option value="Wastage Replacement">Wastage Replacement</option>
                      <option value="Trading Item">Trading Item</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {d.category === 'Trading Item' ? 'Trading Item' : 'Material Pool'}
                    </label>
                    {d.category === 'Trading Item' ? (
                      <select
                        value={d.materialSelection}
                        onChange={e => {
                          const trd = tradingItems.find(t => t.code === e.target.value);
                          setEditPurchaseDraft(prev =>
                            prev
                              ? {
                                  ...prev,
                                  materialSelection: e.target.value,
                                  unit: trd?.unit || prev.unit,
                                  rate: Number(trd?.purchaseRate) || prev.rate
                                }
                              : prev
                          );
                        }}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        {tradingItems.map(t => (
                          <option key={t.code} value={t.code}>
                            {t.code}: {t.name} ({t.unit || 'Pcs'})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <select
                        value={d.materialSelection}
                        onChange={e => {
                          const pool = state.rawMaterials.find(r => r.id === e.target.value);
                          setEditPurchaseDraft(prev =>
                            prev
                              ? {
                                  ...prev,
                                  materialSelection: e.target.value,
                                  unit: pool?.unit || prev.unit,
                                  standardId: pool?.standardId || prev.standardId
                                }
                              : prev
                          );
                        }}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        {editPools.map(r => (
                          <option key={r.id} value={r.id}>
                            {r.id}: {r.name} ({r.partyName} — {fmtNum(r.qty, 2)} {r.unit})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity ({d.unit})</label>
                    <NumericInput
                      min={0.01}
                      step="0.01"
                      value={d.qty}
                      onValueChange={val => setEditPurchaseDraft(prev => (prev ? { ...prev, qty: val } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Rate (Rs. / {d.unit})</label>
                    <NumericInput
                      min={0}
                      step="0.01"
                      disabled={d.ownershipType === 'Party Material'}
                      value={d.ownershipType === 'Party Material' ? 0 : d.rate}
                      onValueChange={val => setEditPurchaseDraft(prev => (prev ? { ...prev, rate: val } : prev))}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    />
                  </div>
                  {d.ownershipType === 'Own Material' && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Mode</label>
                        <select
                          value={d.paymentStatus}
                          onChange={e =>
                            setEditPurchaseDraft(prev => (prev ? { ...prev, paymentStatus: e.target.value } : prev))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="Credit (Vendor Ledger)">Credit (Vendor Ledger)</option>
                          <option value="Paid Cash/Bank">Paid Cash / Bank Immediately</option>
                        </select>
                      </div>
                      {d.paymentStatus === 'Paid Cash/Bank' && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Paid From Account</label>
                          <select
                            value={d.accountId}
                            onChange={e =>
                              setEditPurchaseDraft(prev => (prev ? { ...prev, accountId: e.target.value } : prev))
                            }
                            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            {state.accounts.map(a => (
                              <option key={a.id} value={a.id}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </>
                  )}
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                    <input
                      type="text"
                      value={d.notes}
                      onChange={e => setEditPurchaseDraft(prev => (prev ? { ...prev, notes: e.target.value } : prev))}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <span>{d.ownershipType === 'Party Material' ? 'Party Custody (Zero Payable)' : 'Updated Bill Value'}</span>
                  <strong className="font-mono text-slate-900">{fmtCurr(editTotal)}</strong>
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditPurchaseDraft(null)}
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
    </div>
  );
};
