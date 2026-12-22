import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flag,
  Gauge,
  Pencil,
  Plus,
  PlusCircle,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Trash2,
  X
} from 'lucide-react';
import { EmptySetupBanner, ExportButtons, FilterBar, LiveConsumablesPanel, NumericInput } from '../components/SharedUI';
import { postPhysicalReconciliation, resolveItemWeightFlag, resolveSaleAudit, updateReconciliationEntry } from '../actions';
import {
  computeZeroWastagePartyStock,
  getConsumableMetricForMaterial,
  getDefaultStandard,
  getItemUsageSummary,
  getRawMaterialUsageSummary,
  getStandardById,
  getStandardForItem,
  getStandardProcessLabels,
  getStockPoolCatalogOptions,
  isConsumablePool,
  isWastageReplacementPool
} from '../engine';
import type { ConfigSubTab, ERPState, ItemMaster, ItemWeightFlag, OwnershipType, RouteId, ToastType } from '../types';
import {
  downloadSpreadsheet,
  fmtCurr,
  fmtNum,
  matchesDateRange,
  matchesSearch,
  nextId
} from '../utils';

interface CommonViewProps {
  state: ERPState;
  updateState: (updater: (prev: ERPState) => ERPState) => void;
  onNavigate: (route: RouteId, subTab?: ConfigSubTab) => void;
  onOpenMaterialLedger?: (poolId: string) => void;
  onOpenFinishedGoodsLedger?: (fgId: string) => void;
  onOpenConsumableAllocation?: (poolId: string) => void;
  showToast: (msg: string, type?: ToastType) => void;
  onConfirmAction?: (opts: { title: string; message: string; okLabel?: string; onConfirm: () => void }) => void;
}

export interface FinishedGoodsViewProps extends CommonViewProps {
  onQuickItem?: (code: string) => void;
  editingItemCode?: string | null;
  setEditingItemCode?: (code: string | null) => void;
}

// ---------------------------------------------------------------------------
// FINISHED GOODS VIEW
// ---------------------------------------------------------------------------
export const FinishedGoodsView: React.FC<FinishedGoodsViewProps> = ({
  state,
  updateState,
  onNavigate,
  onOpenFinishedGoodsLedger,
  onQuickItem,
  editingItemCode: controlledEditingItemCode,
  setEditingItemCode: setControlledEditingItemCode,
  showToast,
  onConfirmAction
}) => {
  const [ownershipFilter, setOwnershipFilter] = useState<'All' | 'Party Material' | 'Own Material'>('All');
  const [partyFilter, setPartyFilter] = useState('All');
  const [search, setSearch] = useState('');

  // Controlled/uncontrolled editing item code & scroll target
  const [localEditingItemCode, setLocalEditingItemCode] = useState<string | null>(null);
  const activeEditingItemCode =
    controlledEditingItemCode !== undefined ? controlledEditingItemCode : localEditingItemCode;
  const setActiveEditingItemCode = (code: string | null) => {
    if (setControlledEditingItemCode) {
      setControlledEditingItemCode(code);
    } else {
      setLocalEditingItemCode(code);
    }
  };

  const [showNewItemForm, setShowNewItemForm] = useState(false);

  // Add Finished Good Item Master form
  const [newItemName, setNewItemName] = useState('');
  const [newItemWeight, setNewItemWeight] = useState(0.5);
  const [newItemOwnership, setNewItemOwnership] = useState<OwnershipType>('Party Material');
  const [newItemScope, setNewItemScope] = useState<'Specific Customer' | 'Any Customer'>('Specific Customer');
  const [newItemParty, setNewItemParty] = useState(state.customers[0]?.name || '');
  const [newItemRawId, setNewItemRawId] = useState(
    () =>
      state.rawMaterials.find(
        r => r.unit === 'KG' && !isConsumablePool(state, r) && !isWastageReplacementPool(r)
      )?.id || ''
  );
  const [newItemRateBasis, setNewItemRateBasis] = useState('Per Pc');
  const [newItemJobRate, setNewItemJobRate] = useState(120);
  const [newItemOwnRate, setNewItemOwnRate] = useState(500);
  const [newItemPieceRate, setNewItemPieceRate] = useState(12);
  const [newItemEmpId, setNewItemEmpId] = useState('');
  const [newItemMachine, setNewItemMachine] = useState('');
  const [newItemStdOutput, setNewItemStdOutput] = useState(0);

  // Quick-add Raw Material pool inline helper for Item Properties
  const [quickRmTarget, setQuickRmTarget] = useState<'new' | 'edit' | null>(null);
  const [quickRmCatalogKey, setQuickRmCatalogKey] = useState('');
  const [quickRmName, setQuickRmName] = useState('');
  const [quickRmMaterialId, setQuickRmMaterialId] = useState('');
  const [quickRmOwnership, setQuickRmOwnership] = useState<OwnershipType>('Party Material');
  const [quickRmParty, setQuickRmParty] = useState(state.customers[0]?.name || '');
  const [quickRmWastage, setQuickRmWastage] = useState<number>(6.0);

  // Opening Finished Good stock form
  const mfgItems = useMemo(
    () => (state.items || []).filter(i => i.category !== 'Trading Item'),
    [state.items]
  );
  const mfgFinishedGoods = useMemo(
    () =>
      (state.finishedGoods || []).filter(fg => {
        const meta = state.items.find(i => i.code === fg.itemCode);
        return meta?.category !== 'Trading Item';
      }),
    [state.finishedGoods, state.items]
  );

  const [showOpeningForm, setShowOpeningForm] = useState(false);
  const [fgOpeningDate, setFgOpeningDate] = useState(new Date().toISOString().slice(0, 10));
  const [fgItemCode, setFgItemCode] = useState(mfgItems[0]?.code || '');
  const [fgOwnership, setFgOwnership] = useState<'Own Material' | 'Party Material'>(
    mfgItems[0]?.ownershipType || 'Own Material'
  );
  const [fgParty, setFgParty] = useState('Internal');
  const [fgQty, setFgQty] = useState(0);

  const selectedFgItem = mfgItems.find(i => i.code === fgItemCode) || mfgItems[0];

  const stockPoolCatalog = useMemo(() => getStockPoolCatalogOptions(state), [state]);
  const rawMaterialPoolCatalog = useMemo(
    () =>
      stockPoolCatalog.filter(
        o => o.group === 'Base Materials' || (o.group === 'Existing Pools' && o.category !== 'Consumables')
      ),
    [stockPoolCatalog]
  );

  const sortedRawMaterialPools = useMemo(() => {
    return (state.rawMaterials || [])
      .filter(r => !isConsumablePool(state, r) && !isWastageReplacementPool(r))
      .sort((a, b) => {
        const aKg = a.unit === 'KG' ? 0 : 1;
        const bKg = b.unit === 'KG' ? 0 : 1;
        if (aKg !== bKg) return aKg - bKg;
        return a.name.localeCompare(b.name);
      });
  }, [state]);

  useEffect(() => {
    if (newItemRawId && !sortedRawMaterialPools.some(r => r.id === newItemRawId)) {
      setNewItemRawId(sortedRawMaterialPools[0]?.id || '');
    } else if (!newItemRawId && sortedRawMaterialPools.length > 0) {
      setNewItemRawId(sortedRawMaterialPools[0].id);
    }
  }, [newItemRawId, sortedRawMaterialPools]);

  const getPoolWastagePct = (rmId?: string): number | null => {
    if (!rmId) return null;
    const pool = state.rawMaterials.find(r => r.id === rmId);
    if (!pool) return null;
    const std =
      (pool.standardId && (state.standards || []).find(s => s.id === pool.standardId)) ||
      (pool.materialId && (state.standards || []).find(s => s.materialId === pool.materialId)) ||
      (state.standards || []).find(s => s.material.toLowerCase() === pool.name.toLowerCase());
    return std ? Number(std.wastagePct) : null;
  };

  const handleQuickCreateRawPool = (target: 'new' | 'edit') => {
    const clean = quickRmName.trim();
    if (!clean) {
      showToast('Please enter a raw material pool name.', 'error');
      return;
    }
    const resolvedWastage = Math.max(0, Math.min(99, Number(quickRmWastage) || 0));
    const rmId = nextId('RM', state.rawMaterials);
    const effParty =
      quickRmOwnership === 'Own Material'
        ? 'Internal'
        : quickRmParty || state.customers[0]?.name || 'Any Customer';

    updateState(prev => {
      const next = structuredClone(prev);
      let mat =
        (quickRmMaterialId && next.materials.find(m => m.id === quickRmMaterialId)) ||
        next.materials.find(
          m => (m.kind || 'Raw Material') === 'Raw Material' && m.name.toLowerCase() === clean.toLowerCase()
        );
      if (!mat) {
        const newMatId = nextId('MAT', next.materials);
        mat = { id: newMatId, name: clean, kind: 'Raw Material', unit: 'KG' };
        next.materials.push(mat);
      }
      let std = next.standards.find(
        s => (s.materialId && s.materialId === mat?.id) || s.material.toLowerCase() === clean.toLowerCase()
      );
      if (!std) {
        const newStdId = nextId('STD', next.standards);
        std = {
          id: newStdId,
          materialId: mat.id,
          material: clean,
          processType: 'Melting & Die-Casting',
          isDefault: next.standards.length === 0,
          batchBasisKg: 1000,
          wastagePct: resolvedWastage,
          furnaceOilLtr: 0,
          lubeOilLtr: 0,
          crucibleLifeKg: 0,
          linkedConsumables: [],
          notes: 'Auto-created from Raw Material pool'
        };
        next.standards.push(std);
      } else {
        std.wastagePct = resolvedWastage;
        if (!std.materialId) std.materialId = mat.id;
      }

      next.rawMaterials.push({
        id: rmId,
        name: clean,
        category: 'Raw Material',
        standardId: std.id,
        materialId: mat.id,
        ownershipType: quickRmOwnership,
        partyName: effParty,
        qty: 0,
        unit: 'KG',
        avgRate: 0
      });
      return next;
    });

    if (target === 'edit') {
      setEditDraft(d => ({ ...d, linkedRawMaterialId: rmId }));
    } else {
      setNewItemRawId(rmId);
    }
    showToast(`Created raw material pool "${clean}" (${rmId}, ${resolvedWastage}% Wastage) and linked it.`, 'success');
    setQuickRmTarget(null);
    setQuickRmCatalogKey('');
    setQuickRmMaterialId('');
    setQuickRmName('');
  };

  const machineOptions = useMemo(() => {
    const set = new Set<string>();
    (state.assets || []).forEach(a => {
      if (
        a.name &&
        a.status !== 'Retired' &&
        (a.category === 'Machinery & Equipment' || a.category === 'Tools & Fixtures')
      ) {
        set.add(a.name);
      }
    });
    state.employees.forEach(e => {
      if (e.machine) set.add(e.machine);
    });
    state.items.forEach(it => {
      if (it.assignedMachine) set.add(it.assignedMachine);
    });
    state.productions.forEach(p => {
      if (p.machine) set.add(p.machine);
    });
    return Array.from(set);
  }, [state.assets, state.employees, state.items, state.productions]);

  const editingItem = state.items.find(i => i.code === activeEditingItemCode && i.category !== 'Trading Item') || null;
  const [editDraft, setEditDraft] = useState<Partial<ItemMaster> & { syncDownstream?: boolean }>({});

  useEffect(() => {
    if (editingItem) {
      const matchedRm = state.rawMaterials.find(
        r =>
          r.id === editingItem.linkedRawMaterialId ||
          (editingItem.linkedRawMaterial &&
            r.name.toLowerCase() === editingItem.linkedRawMaterial.toLowerCase())
      );
      setEditDraft({
        ...editingItem,
        linkedRawMaterialId:
          matchedRm?.id ||
          editingItem.linkedRawMaterialId ||
          (editingItem.linkedRawMaterial ? '__LEGACY_KEEP__' : ''),
        syncDownstream: true
      });
    }
  }, [editingItem, state.rawMaterials]);

  const pendingWeightFlags = useMemo(
    () => (state.itemWeightFlags || []).filter(f => f.status === 'Pending'),
    [state.itemWeightFlags]
  );

  useEffect(() => {
    if ((!fgItemCode || !mfgItems.some(i => i.code === fgItemCode)) && mfgItems[0]) {
      const it = mfgItems[0];
      setFgItemCode(it.code);
      const own = it.ownershipType;
      setFgOwnership(own);
      setFgParty(own === 'Own Material' ? 'Internal' : it.partyName && it.partyName !== 'Any Customer' ? it.partyName : state.customers[0]?.name || '');
    }
  }, [mfgItems, state.customers, fgItemCode]);

  useEffect(() => {
    if (activeEditingItemCode) {
      setShowNewItemForm(false);
      setShowOpeningForm(false);
      setQuickRmTarget(null);
    }
  }, [activeEditingItemCode]);

  const openItemPropertiesEditor = (code: string) => {
    setShowNewItemForm(false);
    setShowOpeningForm(false);
    setQuickRmTarget(null);
    setActiveEditingItemCode(code);
  };

  const handleResolveWeightFlag = (flag: ItemWeightFlag, decision: 'update' | 'dismiss') => {
    let errMsg = '';
    updateState(prev => {
      const res = resolveItemWeightFlag(prev, flag.id, decision);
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
    showToast(
      decision === 'update'
        ? `Updated ${flag.itemName} (${flag.itemCode}) unit weight to ${flag.suggestedUnitWeightKg} kg/pc.`
        : `Dismissed weight notification ${flag.id} for ${flag.itemName}.`,
      decision === 'update' ? 'success' : 'info'
    );
  };

  const nextItemCodePreview = nextId('ITM', state.items, 'code');
  const nextJwPreview = nextId('JW', state.items, 'jobWorkId');

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newItemName.trim();
    if (!cleanName) {
      showToast('Please enter an item name.', 'error');
      return;
    }
    if ((Number(newItemWeight) || 0) <= 0) {
      showToast('Unit weight must be positive.', 'error');
      return;
    }
    const rm = state.rawMaterials.find(r => r.id === newItemRawId);
    const effParty =
      newItemOwnership === 'Own Material'
        ? 'Internal'
        : newItemScope === 'Any Customer'
          ? 'Any Customer'
          : newItemParty || state.customers[0]?.name || '';

    const itemCode = nextId('ITM', state.items, 'code');
    const jwId = nextId('JW', state.items, 'jobWorkId');
    const assignedEmp = state.employees.find(emp => emp.id === newItemEmpId);

    updateState(prev => ({
      ...prev,
      items: [
        ...prev.items,
        {
          code: itemCode,
          jobWorkId: jwId,
          name: cleanName,
          category: 'Finished Good',
          unitWeightKg: Number(newItemWeight),
          rateBasis: newItemRateBasis,
          defaultJobRate: Number(newItemJobRate) || 0,
          defaultOwnRate: Number(newItemOwnRate) || 0,
          pieceRate: Number(newItemPieceRate) || 0,
          standardId: rm?.standardId || '',
          linkedRawMaterialId: rm?.id || '',
          linkedRawMaterial: rm?.name || '',
          ownershipType: newItemOwnership,
          customerScope: newItemOwnership === 'Own Material' ? 'Any Customer' : newItemScope,
          partyName: effParty,
          assignedEmployeeId: assignedEmp?.id || '',
          assignedEmployeeName: assignedEmp?.name || '',
          assignedMachine: newItemMachine.trim() || assignedEmp?.machine || '',
          stdOutputPerShift: Number(newItemStdOutput) > 0 ? Number(newItemStdOutput) : undefined
        }
      ]
    }));

    setFgItemCode(itemCode);
    setFgOwnership(newItemOwnership);
    setFgParty(
      newItemOwnership === 'Own Material'
        ? 'Internal'
        : effParty !== 'Any Customer'
          ? effParty
          : state.customers[0]?.name || ''
    );

    showToast(`Item ${itemCode} (${jwId} — ${cleanName}) added.`, 'success');
    setNewItemName('');
    setNewItemPieceRate(12);
    setNewItemEmpId('');
    setNewItemMachine('');
    setNewItemStdOutput(0);
    setShowNewItemForm(false);
    setQuickRmTarget(null);
  };

  const handleSaveItemEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    const cleanName = String(editDraft.name || '').trim();
    const nextWt = Number(editDraft.unitWeightKg) || 0;
    if (!cleanName || nextWt <= 0) {
      showToast('Item name and positive unit weight are required.', 'error');
      return;
    }
    const usage = getItemUsageSummary(state, editingItem);
    const wtChanged = Math.abs(nextWt - editingItem.unitWeightKg) > 0.0001;
    const ownerChanged = editDraft.ownershipType !== editingItem.ownershipType;
    const partyChanged = editDraft.partyName !== editingItem.partyName;

    const applyUpdate = () => {
      const selectedRawId = String(editDraft.linkedRawMaterialId || '');
      const rm =
        selectedRawId && selectedRawId !== '__LEGACY_KEEP__'
          ? state.rawMaterials.find(r => r.id === selectedRawId)
          : undefined;
      const nextRawId =
        selectedRawId === '__LEGACY_KEEP__'
          ? editingItem.linkedRawMaterialId || ''
          : selectedRawId
            ? rm?.id || selectedRawId
            : '';
      const nextRawName =
        selectedRawId === '__LEGACY_KEEP__'
          ? editingItem.linkedRawMaterial || ''
          : selectedRawId
            ? rm?.name || ''
            : '';
      const nextOwn = (editDraft.ownershipType || editingItem.ownershipType) as OwnershipType;
      const nextScope =
        nextOwn === 'Own Material'
          ? 'Any Customer'
          : (editDraft.customerScope || editingItem.customerScope) as 'Specific Customer' | 'Any Customer';
      const nextParty =
        nextOwn === 'Own Material'
          ? 'Internal'
          : nextScope === 'Any Customer'
            ? 'Any Customer'
            : editDraft.partyName || editingItem.partyName;

      const editedEmp = state.employees.find(emp => emp.id === editDraft.assignedEmployeeId);
      const resolvedStdId =
        rm?.standardId || (selectedRawId === '__LEGACY_KEEP__' ? editingItem.standardId || '' : '');

      updateState(prev => ({
        ...prev,
        items: prev.items.map(it =>
          it.code === editingItem.code
            ? {
                ...it,
                name: cleanName,
                unitWeightKg: nextWt,
                rateBasis: editDraft.rateBasis || it.rateBasis,
                defaultJobRate: Number(editDraft.defaultJobRate ?? it.defaultJobRate),
                defaultOwnRate: Number(editDraft.defaultOwnRate ?? it.defaultOwnRate),
                pieceRate: Number(editDraft.pieceRate ?? it.pieceRate ?? 0),
                standardId: resolvedStdId,
                linkedRawMaterialId: nextRawId,
                linkedRawMaterial: nextRawName,
                ownershipType: nextOwn,
                customerScope: nextScope,
                partyName: nextParty,
                assignedEmployeeId: editedEmp?.id || '',
                assignedEmployeeName: editedEmp?.name || '',
                assignedMachine: String(editDraft.assignedMachine || '').trim(),
                stdOutputPerShift:
                  Number(editDraft.stdOutputPerShift) > 0 ? Number(editDraft.stdOutputPerShift) : undefined
              }
            : it
        ),
        finishedGoods: editDraft.syncDownstream
          ? prev.finishedGoods.map(fg =>
              fg.itemCode === editingItem.code ? { ...fg, itemName: cleanName, unitWeightKg: nextWt } : fg
            )
          : prev.finishedGoods,
        unitCosts: editDraft.syncDownstream
          ? prev.unitCosts.map(c =>
              c.itemCode === editingItem.code || c.itemCode === `${editingItem.code}-OWN`
                ? {
                    ...c,
                    itemName: c.itemCode.endsWith('-OWN') ? `${cleanName} (Own Metal)` : cleanName,
                    unitWeightKg: nextWt,
                    standardId: resolvedStdId || c.standardId
                  }
                : c
            )
          : prev.unitCosts,
        itemWeightFlags: wtChanged
          ? (prev.itemWeightFlags || []).map(f =>
              f.status === 'Pending' && f.itemCode === editingItem.code
                ? { ...f, status: 'Updated' as const, resolvedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') }
                : f
            )
          : prev.itemWeightFlags
      }));
      showToast(`Item ${editingItem.code} properties updated.`, 'success');
      setActiveEditingItemCode(null);
      setQuickRmTarget(null);
    };

    if (usage.totalLinks > 0 && (wtChanged || ownerChanged || partyChanged) && onConfirmAction) {
      onConfirmAction({
        title: `Confirm Sensitive Edit on ${editingItem.code}`,
        message: `${editingItem.code} has ${usage.prodCount} batch(es), ${fmtNum(usage.fgPcs)} FG pcs, and ${usage.saleCount} sale(s). Changing unit weight, ownership, or party affects future weight checks. Save changes?`,
        okLabel: 'Save Changes',
        onConfirm: applyUpdate
      });
    } else {
      applyUpdate();
    }
  };

  const handleDeleteUnusedItem = (item: ItemMaster) => {
    const usage = getItemUsageSummary(state, item);
    if (usage.totalLinks > 0) {
      showToast('Only items with zero production, stock, or sales activity can be deleted.', 'error');
      return;
    }
    const doDelete = () => {
      updateState(prev => ({
        ...prev,
        items: prev.items.filter(i => i.code !== item.code),
        unitCosts: prev.unitCosts.filter(c => c.itemCode !== item.code && c.itemCode !== `${item.code}-OWN`)
      }));
      setActiveEditingItemCode(null);
      showToast(`Deleted item ${item.code}.`, 'info');
    };
    if (onConfirmAction) {
      onConfirmAction({
        title: `Delete Unused Item ${item.code}?`,
        message: `Remove "${item.name}" (${item.jobWorkId}) from Item Master?`,
        okLabel: 'Delete Item',
        onConfirm: doDelete
      });
    } else {
      doDelete();
    }
  };

  const handleSelectFgItem = (code: string) => {
    setFgItemCode(code);
    const it = state.items.find(i => i.code === code);
    if (!it) return;
    const isTrd = it.category === 'Trading Item';
    const own = isTrd ? 'Own Material' : it.ownershipType;
    setFgOwnership(own);
    setFgParty(own === 'Own Material' ? 'Internal' : it.partyName && it.partyName !== 'Any Customer' ? it.partyName : state.customers[0]?.name || '');
  };

  const handleAddOpeningFg = (e: React.FormEvent) => {
    e.preventDefault();
    const it = state.items.find(i => i.code === fgItemCode);
    if (!it) {
      showToast('Please add a New Item or Trading Item first.', 'error');
      return;
    }
    const q = Number(fgQty) || 0;
    if (q <= 0) {
      showToast('Opening stock quantity must be greater than zero.', 'error');
      return;
    }
    const isTrd = it.category === 'Trading Item';
    const resolvedOwn: 'Own Material' | 'Party Material' = isTrd ? 'Own Material' : fgOwnership;
    const resolvedParty = resolvedOwn === 'Own Material' ? 'Internal' : fgParty;
    if (resolvedOwn === 'Party Material' && (!resolvedParty || resolvedParty === 'Internal')) {
      showToast('Please select a Customer / Party for Party Material stock.', 'warning');
      return;
    }

    updateState(prev => {
      const next = structuredClone(prev);
      const existingIdx = next.finishedGoods.findIndex(
        f => f.itemCode === it.code && f.ownershipType === resolvedOwn && f.partyName === resolvedParty
      );
      if (existingIdx >= 0) {
        next.finishedGoods[existingIdx].qty = Number((Number(next.finishedGoods[existingIdx].qty) + q).toFixed(2));
        if (fgOpeningDate) next.finishedGoods[existingIdx].openingDate = fgOpeningDate;
      } else {
        next.finishedGoods.unshift({
          id: nextId('FG', next.finishedGoods),
          itemCode: it.code,
          itemName: it.name,
          ownershipType: resolvedOwn,
          partyName: resolvedParty,
          qty: q,
          unitWeightKg: Number(it.unitWeightKg) || 0,
          openingDate: fgOpeningDate || undefined
        });
      }
      return next;
    });

    showToast(`Added opening stock: ${fmtNum(q)} ${it.unit || 'pcs'} of ${it.name} (${fgOpeningDate}).`, 'success');
    setFgQty(0);
    setShowOpeningForm(false);
  };

  const handleRemoveFinishedGood = (fg: ERPState['finishedGoods'][number]) => {
    const usedInProd = state.productions.some(
      p => p.itemCode === fg.itemCode && p.ownershipType === fg.ownershipType && p.partyName === fg.partyName
    );
    const usedInSales = state.sales.some(s => {
      const ownMatch =
        s.ownershipType === fg.ownershipType &&
        (fg.ownershipType === 'Own Material' || s.customerName === fg.partyName);
      if (!ownMatch) return false;
      if (s.itemCode === fg.itemCode) return true;
      return Array.isArray(s.assemblyComponents) && s.assemblyComponents.some(c => c.itemCode === fg.itemCode);
    });
    if (usedInProd || usedInSales) {
      showToast(`Cannot remove "${fg.itemName}" stock pool — referenced in Production or Sales entries.`, 'error');
      return;
    }
    const doDelete = () => {
      updateState(prev => ({
        ...prev,
        finishedGoods: prev.finishedGoods.filter(f => f.id !== fg.id)
      }));
      showToast(`Removed opening stock entry ${fg.itemName} (${fg.id}).`, 'info');
    };
    if (onConfirmAction) {
      onConfirmAction({
        title: `Remove Stock Pool "${fg.itemName}"?`,
        message: `Remove ${fg.itemName} (${fg.partyName}) from Finished Goods & Trading Stock?`,
        okLabel: 'Remove Stock',
        onConfirm: doDelete
      });
    } else {
      doDelete();
    }
  };

  const parties = ['All', ...Array.from(new Set(mfgFinishedGoods.map(f => f.partyName)))];
  const effectiveParty = parties.includes(partyFilter) ? partyFilter : 'All';

  const filtered = mfgFinishedGoods.filter(item => {
    if (ownershipFilter !== 'All' && item.ownershipType !== ownershipFilter) return false;
    if (effectiveParty !== 'All' && item.partyName !== effectiveParty) return false;
    const meta = state.items.find(i => i.code === item.itemCode);
    return matchesSearch(search, [item.itemCode, item.itemName, item.ownershipType, item.partyName, meta?.jobWorkId, item.openingDate]);
  });

  const totalPcs = filtered.reduce((s, f) => s + Number(f.qty), 0);
  const totalWt = filtered.reduce((s, f) => s + Number(f.qty) * Number(f.unitWeightKg), 0);

  const handleExport = (format: 'xls' | 'csv') => {
    downloadSpreadsheet(
      'Finished_Goods_Inventory',
      'Finished Goods',
      ['Code', 'Job-Work ID', 'Item Name', 'Type', 'Opening Date', 'Ownership', 'Party', 'Qty Pcs', 'Unit Weight kg', 'Total Weight kg'],
      filtered.map(f => {
        const meta = state.items.find(i => i.code === f.itemCode);
        return [
          f.itemCode,
          meta?.jobWorkId || '',
          f.itemName,
          meta?.category || 'Finished Good',
          f.openingDate || '',
          f.ownershipType,
          f.partyName,
          Number(f.qty),
          Number(f.unitWeightKg),
          Number((f.qty * f.unitWeightKg).toFixed(2))
        ];
      }),
      format,
      msg => showToast(msg, 'success')
    );
  };

  if (showNewItemForm) {
    return (
      <div className="space-y-6">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setShowNewItemForm(false);
                setQuickRmTarget(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg border border-slate-200 transition whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Finished Goods</span>
            </button>
            <div>
              <h2 className="text-sm font-bold text-slate-900">New Finished Good Item</h2>
              <p className="text-[11px] text-slate-500 font-mono">
                {nextItemCodePreview} · {nextJwPreview}
              </p>
            </div>
          </div>
        </div>

        {quickRmTarget === 'new' && (
          <div className="bg-slatebrand-50 border border-slatebrand-200 rounded-xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-slatebrand-900">Quick Add Raw Material Metal Pool (KG)</h4>
                <p className="text-[11px] text-slatebrand-700">
                  Creates a raw material pool so you can link it directly to this item (opening stock 0 kg; add inward stock via Purchases or Raw Materials).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuickRmTarget(null)}
                className="p-1 text-slate-500 hover:text-slate-800 rounded"
                aria-label="Close quick raw material"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Base Raw Material</label>
                <select
                  value={quickRmCatalogKey}
                  onChange={e => {
                    const key = e.target.value;
                    setQuickRmCatalogKey(key);
                    if (key === '__custom__') {
                      setQuickRmName('');
                      setQuickRmMaterialId('');
                      return;
                    }
                    const chosen = rawMaterialPoolCatalog.find(o => o.key === key);
                    if (!chosen) return;
                    setQuickRmName(chosen.defaultName);
                    setQuickRmMaterialId(chosen.materialId || '');
                    const matchedStd = chosen.standardId
                      ? state.standards.find(s => s.id === chosen.standardId)
                      : state.standards.find(s => s.materialId === chosen.materialId);
                    if (matchedStd) setQuickRmWastage(Number(matchedStd.wastagePct) || 0);
                  }}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Choose Base Material --</option>
                  {rawMaterialPoolCatalog.some(o => o.group === 'Base Materials') && (
                    <optgroup label="Configured Base Materials">
                      {rawMaterialPoolCatalog
                        .filter(o => o.group === 'Base Materials')
                        .map(o => (
                          <option key={o.key} value={o.key}>
                            {o.label}
                          </option>
                        ))}
                    </optgroup>
                  )}
                  {rawMaterialPoolCatalog.some(o => o.group === 'Existing Pools') && (
                    <optgroup label="Existing Raw Material Pools">
                      {rawMaterialPoolCatalog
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
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Raw Material Pool Name *</label>
                <input
                  type="text"
                  value={quickRmName}
                  onChange={e => setQuickRmName(e.target.value)}
                  placeholder="e.g. Party Silver — Tamoor"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Ownership</label>
                <select
                  value={quickRmOwnership}
                  onChange={e => {
                    const nextOwn = e.target.value as OwnershipType;
                    setQuickRmOwnership(nextOwn);
                    if (nextOwn === 'Own Material') {
                      setQuickRmParty('Internal');
                    } else if (quickRmParty === 'Internal') {
                      setQuickRmParty(state.customers[0]?.name || '');
                    }
                  }}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Party Material">Party Material</option>
                  <option value="Own Material">Own Material</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Party / Custody</label>
                {quickRmOwnership === 'Own Material' ? (
                  <input
                    type="text"
                    value="Internal"
                    disabled
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-100"
                  />
                ) : (
                  <select
                    value={quickRmParty}
                    onChange={e => setQuickRmParty(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Select Party --</option>
                    {state.customers.map(c => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                    <option value="Any Customer">Any Customer</option>
                  </select>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Process Wastage (%)</label>
                <NumericInput
                  min={0}
                  max={99}
                  step="0.1"
                  value={quickRmWastage}
                  onValueChange={setQuickRmWastage}
                  className="w-full px-3 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleQuickCreateRawPool('new')}
                  className="w-full px-3 py-1.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg"
                >
                  Create &amp; Link
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
            <h3 className="text-sm font-bold text-slate-900">Item Details &amp; Material Link</h3>
            <p className="text-xs text-slate-500">
              Set unit weight, ownership, linked raw material, and default rates.
            </p>
          </div>
          <form onSubmit={handleAddItem} className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Item Name *</label>
              <input
                type="text"
                value={newItemName}
                onChange={e => setNewItemName(e.target.value)}
                placeholder="e.g. BLDC Rotor Cover"
                required
                autoFocus
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unit Weight (kg / pc) *</label>
              <NumericInput
                min={0.001}
                step="0.0001"
                value={newItemWeight}
                onValueChange={setNewItemWeight}
                required
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Default Ownership</label>
              <select
                value={newItemOwnership}
                onChange={e => setNewItemOwnership(e.target.value as OwnershipType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Party Material">Party Material (Job-Work)</option>
                <option value="Own Material">Own Material Sale</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Customer Scope</label>
              <select
                value={newItemOwnership === 'Own Material' ? 'Any Customer' : newItemScope}
                disabled={newItemOwnership === 'Own Material'}
                onChange={e => setNewItemScope(e.target.value as 'Specific Customer' | 'Any Customer')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
              >
                <option value="Specific Customer">Specific Customer</option>
                <option value="Any Customer">Any Customer</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Assigned Party</label>
              <select
                value={newItemParty}
                disabled={newItemOwnership === 'Own Material' || newItemScope === 'Any Customer'}
                onChange={e => setNewItemParty(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
              >
                {state.customers.map(c => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">Linked Raw Material</label>
                <button
                  type="button"
                  onClick={() => {
                    const party =
                      newItemOwnership === 'Own Material'
                        ? 'Internal'
                        : newItemScope === 'Any Customer'
                          ? 'Any Customer'
                          : newItemParty || state.customers[0]?.name || '';
                    setQuickRmTarget('new');
                    setQuickRmOwnership(newItemOwnership);
                    setQuickRmParty(party);
                    setQuickRmWastage(6.0);
                    setQuickRmName('');
                  }}
                  className="text-[11px] font-semibold text-slatebrand-700 hover:underline"
                >
                  + Quick Add Pool
                </button>
              </div>
              <select
                value={newItemRawId}
                onChange={e => setNewItemRawId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">
                  {sortedRawMaterialPools.length === 0
                    ? '-- No Raw Material Pools Yet (Click + Quick Add Pool) --'
                    : '-- Unassigned (Select Raw Material) --'}
                </option>
                {sortedRawMaterialPools.map(r => {
                  const wPct = getPoolWastagePct(r.id);
                  return (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.ownershipType} · {r.partyName} · {fmtNum(r.qty)} {r.unit}
                      {wPct !== null ? ` · ${wPct.toFixed(1)}% Wastage` : ''})
                    </option>
                  );
                })}
              </select>
              {(() => {
                const wPct = getPoolWastagePct(newItemRawId);
                return (
                  <p className="text-[11px] text-slate-500 mt-1">
                    {wPct !== null
                      ? `Auto Wastage: ${wPct.toFixed(1)}% (calculated from linked material)`
                      : 'Link a material to calculate process wastage automatically.'}
                  </p>
                );
              })()}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Rate Basis</label>
              <select
                value={newItemRateBasis}
                onChange={e => setNewItemRateBasis(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Per Pc">Per Pc</option>
                <option value="Per KG">Per KG</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Job-Work Rate (Rs.)</label>
              <NumericInput
                min={0}
                step="0.5"
                value={newItemJobRate}
                onValueChange={setNewItemJobRate}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Own Sale Rate (Rs.)</label>
              <NumericInput
                min={0}
                step="0.5"
                value={newItemOwnRate}
                onValueChange={setNewItemOwnRate}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Piece Rate (Rs./pc)</label>
              <NumericInput
                min={0}
                step="any"
                value={newItemPieceRate}
                onValueChange={setNewItemPieceRate}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Avg Output / 8-hr Shift
              </label>
              <NumericInput
                min={0}
                step="1"
                value={newItemStdOutput}
                onValueChange={setNewItemStdOutput}
                placeholder="e.g. 700 or 1800"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Assigned Employee</label>
              <select
                value={newItemEmpId}
                onChange={e => {
                  const empId = e.target.value;
                  setNewItemEmpId(empId);
                  const emp = state.employees.find(em => em.id === empId);
                  if (emp?.machine) setNewItemMachine(emp.machine);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Unassigned</option>
                {state.employees.map(emp => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.machine})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Assigned Machine</label>
              <input
                type="text"
                list="item-machine-options"
                value={newItemMachine}
                onChange={e => setNewItemMachine(e.target.value)}
                placeholder="Select or type machine..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4 flex items-end justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setShowNewItemForm(false);
                  setQuickRmTarget(null);
                }}
                className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Add Item Master</span>
              </button>
            </div>
          </form>
        </div>

        <datalist id="item-machine-options">
          {machineOptions.map(m => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </div>
    );
  }

  const editingItemUsage = editingItem ? getItemUsageSummary(state, editingItem) : null;

  return (
    <div className="space-y-6">
      {/* EDIT ITEM PROPERTIES MODAL (mirrors RawMaterialsView modal) */}
      {editingItem && editingItemUsage && (
        <div
          onClick={e => {
            if (e.target === e.currentTarget) {
              setActiveEditingItemCode(null);
              setQuickRmTarget(null);
            }
          }}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[46] flex items-center justify-center p-4 no-print"
        >
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-slatebrand-700 text-white">
                  <Pencil className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Edit Item Properties · {editingItem.name}
                  </h3>
                  <p className="text-[11px] text-slate-500 font-mono">
                    {editingItem.code} · {editingItem.jobWorkId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveEditingItemCode(null);
                  setQuickRmTarget(null);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition shrink-0"
                aria-label="Close popup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {quickRmTarget === 'edit' && (
              <div className="mx-5 mt-4 bg-slatebrand-50 border border-slatebrand-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-slatebrand-900">Quick Add Raw Material Metal Pool (KG)</h4>
                    <p className="text-[11px] text-slatebrand-700">
                      Creates a raw material pool so you can link it directly to this item.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuickRmTarget(null)}
                    className="p-1 text-slate-500 hover:text-slate-800 rounded"
                    aria-label="Close quick raw material"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Base Raw Material</label>
                    <select
                      value={quickRmCatalogKey}
                      onChange={e => {
                        const key = e.target.value;
                        setQuickRmCatalogKey(key);
                        if (key === '__custom__') {
                          setQuickRmName('');
                          setQuickRmMaterialId('');
                          return;
                        }
                        const chosen = rawMaterialPoolCatalog.find(o => o.key === key);
                        if (!chosen) return;
                        setQuickRmName(chosen.defaultName);
                        setQuickRmMaterialId(chosen.materialId || '');
                        const matchedStd = chosen.standardId
                          ? state.standards.find(s => s.id === chosen.standardId)
                          : state.standards.find(s => s.materialId === chosen.materialId);
                        if (matchedStd) setQuickRmWastage(Number(matchedStd.wastagePct) || 0);
                      }}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">-- Choose Base Material --</option>
                      {rawMaterialPoolCatalog.some(o => o.group === 'Base Materials') && (
                        <optgroup label="Configured Base Materials">
                          {rawMaterialPoolCatalog
                            .filter(o => o.group === 'Base Materials')
                            .map(o => (
                              <option key={o.key} value={o.key}>
                                {o.label}
                              </option>
                            ))}
                        </optgroup>
                      )}
                      {rawMaterialPoolCatalog.some(o => o.group === 'Existing Pools') && (
                        <optgroup label="Existing Raw Material Pools">
                          {rawMaterialPoolCatalog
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
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Raw Material Pool Name *</label>
                    <input
                      type="text"
                      value={quickRmName}
                      onChange={e => setQuickRmName(e.target.value)}
                      placeholder="e.g. Party Silver — Tamoor"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Ownership</label>
                    <select
                      value={quickRmOwnership}
                      onChange={e => {
                        const nextOwn = e.target.value as OwnershipType;
                        setQuickRmOwnership(nextOwn);
                        if (nextOwn === 'Own Material') {
                          setQuickRmParty('Internal');
                        } else if (quickRmParty === 'Internal') {
                          setQuickRmParty(state.customers[0]?.name || '');
                        }
                      }}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Party Material">Party Material</option>
                      <option value="Own Material">Own Material</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Party / Custody</label>
                    {quickRmOwnership === 'Own Material' ? (
                      <input
                        type="text"
                        value="Internal"
                        disabled
                        className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-100"
                      />
                    ) : (
                      <select
                        value={quickRmParty}
                        onChange={e => setQuickRmParty(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="">-- Select Party --</option>
                        {state.customers.map(c => (
                          <option key={c.id} value={c.name}>{c.name}</option>
                        ))}
                        <option value="Any Customer">Any Customer</option>
                      </select>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Process Wastage (%)</label>
                    <NumericInput
                      min={0}
                      max={99}
                      step="0.1"
                      value={quickRmWastage}
                      onValueChange={setQuickRmWastage}
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleQuickCreateRawPool('edit')}
                      className="w-full px-3 py-1.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg"
                    >
                      Create &amp; Link
                    </button>
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handleSaveItemEdit} className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Item Name *</label>
                <input
                  type="text"
                  value={editDraft.name || ''}
                  onChange={e => setEditDraft(d => ({ ...d, name: e.target.value }))}
                  required
                  autoFocus
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Unit Weight (kg/pc) *</label>
                <NumericInput
                  min={0.001}
                  step="0.0001"
                  value={editDraft.unitWeightKg ?? 0}
                  onValueChange={v => setEditDraft(d => ({ ...d, unitWeightKg: v }))}
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Default Mode</label>
                <select
                  value={editDraft.ownershipType || 'Party Material'}
                  onChange={e => setEditDraft(d => ({ ...d, ownershipType: e.target.value as OwnershipType }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Party Material">Party Material</option>
                  <option value="Own Material">Own Material</option>
                </select>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">Linked Raw Material</label>
                  <button
                    type="button"
                    onClick={() => {
                      const own = (editDraft.ownershipType || editingItem.ownershipType) as OwnershipType;
                      const party =
                        own === 'Own Material'
                          ? 'Internal'
                          : editDraft.partyName || state.customers[0]?.name || '';
                      setQuickRmTarget('edit');
                      setQuickRmOwnership(own);
                      setQuickRmParty(party);
                      setQuickRmWastage(6.0);
                      setQuickRmName('');
                    }}
                    className="text-[11px] font-semibold text-slatebrand-700 hover:underline"
                  >
                    + Quick Add Pool
                  </button>
                </div>
                <select
                  value={editDraft.linkedRawMaterialId || ''}
                  onChange={e => setEditDraft(d => ({ ...d, linkedRawMaterialId: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">
                    {sortedRawMaterialPools.length === 0
                      ? '-- No Raw Material Pools Yet --'
                      : '-- Unassigned (Select Raw Material) --'}
                  </option>
                  {editDraft.linkedRawMaterialId === '__LEGACY_KEEP__' && editingItem.linkedRawMaterial && (
                    <option value="__LEGACY_KEEP__">{editingItem.linkedRawMaterial} (Saved Name)</option>
                  )}
                  {sortedRawMaterialPools.map(r => {
                    const wPct = getPoolWastagePct(r.id);
                    return (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.ownershipType} · {r.partyName} · {fmtNum(r.qty)} {r.unit}
                        {wPct !== null ? ` · ${wPct.toFixed(1)}% Wastage` : ''})
                      </option>
                    );
                  })}
                </select>
                {(() => {
                  const wPct = getPoolWastagePct(editDraft.linkedRawMaterialId);
                  return (
                    <p className="text-[11px] text-slate-500 mt-1">
                      {wPct !== null
                        ? `Auto Wastage: ${wPct.toFixed(1)}% (calculated from linked material)`
                        : 'Link a material to calculate process wastage automatically.'}
                    </p>
                  );
                })()}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Rate Basis</label>
                <select
                  value={editDraft.rateBasis || 'Per Pc'}
                  onChange={e => setEditDraft(d => ({ ...d, rateBasis: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Per Pc">Per Pc</option>
                  <option value="Per KG">Per KG</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Job-Work Rate (Rs.)</label>
                <NumericInput
                  min={0}
                  step="0.5"
                  value={editDraft.defaultJobRate ?? 0}
                  onValueChange={v => setEditDraft(d => ({ ...d, defaultJobRate: v }))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Own Sale Rate (Rs.)</label>
                <NumericInput
                  min={0}
                  step="0.5"
                  value={editDraft.defaultOwnRate ?? 0}
                  onValueChange={v => setEditDraft(d => ({ ...d, defaultOwnRate: v }))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Piece Rate (Rs./pc)</label>
                <NumericInput
                  min={0}
                  step="any"
                  value={editDraft.pieceRate ?? 0}
                  onValueChange={v => setEditDraft(d => ({ ...d, pieceRate: v }))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Avg Output / 8-hr Shift
                </label>
                <NumericInput
                  min={0}
                  step="1"
                  value={editDraft.stdOutputPerShift ?? 0}
                  onValueChange={v => setEditDraft(d => ({ ...d, stdOutputPerShift: v }))}
                  placeholder="e.g. 700 or 1800"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Customer Scope</label>
                <select
                  value={editDraft.customerScope || 'Specific Customer'}
                  disabled={editDraft.ownershipType === 'Own Material'}
                  onChange={e =>
                    setEditDraft(d => ({ ...d, customerScope: e.target.value as 'Specific Customer' | 'Any Customer' }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                >
                  <option value="Specific Customer">Specific Customer</option>
                  <option value="Any Customer">Any Customer</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Default Party</label>
                <select
                  value={editDraft.partyName || ''}
                  disabled={editDraft.ownershipType === 'Own Material' || editDraft.customerScope === 'Any Customer'}
                  onChange={e => setEditDraft(d => ({ ...d, partyName: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                >
                  {state.customers.map(c => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Assigned Employee</label>
                <select
                  value={editDraft.assignedEmployeeId || ''}
                  onChange={e => {
                    const emp = state.employees.find(em => em.id === e.target.value);
                    setEditDraft(d => ({
                      ...d,
                      assignedEmployeeId: e.target.value,
                      assignedEmployeeName: emp?.name || '',
                      assignedMachine: emp?.machine || d.assignedMachine || ''
                    }));
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Unassigned</option>
                  {state.employees.map(emp => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.machine})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Assigned Machine</label>
                <input
                  type="text"
                  list="item-machine-options"
                  value={editDraft.assignedMachine || ''}
                  onChange={e => setEditDraft(d => ({ ...d, assignedMachine: e.target.value }))}
                  placeholder="Select or type machine..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3 pt-2 border-t border-slate-100 space-y-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editDraft.syncDownstream)}
                    onChange={e => setEditDraft(d => ({ ...d, syncDownstream: e.target.checked }))}
                    className="rounded border-slate-300"
                  />
                  <span>Sync name &amp; unit weight to Finished Goods pool &amp; Unit Cost sheets</span>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
                  <div>
                    {editingItemUsage.totalLinks === 0 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteUnusedItem(editingItem)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Unused Item</span>
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveEditingItemCode(null);
                        setQuickRmTarget(null);
                      }}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Update Properties</span>
                    </button>
                  </div>
                </div>
              </div>
            </form>

            <datalist id="item-machine-options">
              {machineOptions.map(m => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>
        </div>
      )}

      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Finished Goods Inventory</h2>
          <p className="text-[11px] text-slate-500">
            {mfgFinishedGoods.length} stock record{mfgFinishedGoods.length === 1 ? '' : 's'} tracked
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <div className="text-right">
            <div className="text-[11px] font-semibold text-slate-500">Filtered Stock</div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">{fmtNum(totalPcs)} pcs</div>
          </div>
          <div className="text-right pl-5 border-l border-slate-200">
            <div className="text-[11px] font-semibold text-slate-500">Total Net Weight</div>
            <div className="text-lg font-bold text-slatebrand-700 font-mono tabular-nums">{fmtNum(totalWt, 2)} kg</div>
          </div>
          <div className="flex items-center gap-2 pl-2">
            <button
              type="button"
              onClick={() => {
                setShowNewItemForm(true);
                setShowOpeningForm(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Item</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowOpeningForm(prev => !prev);
                setShowNewItemForm(false);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slatebrand-800 bg-slatebrand-50 hover:bg-slatebrand-100 border border-slatebrand-200 rounded-lg transition whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Opening Stock</span>
            </button>
          </div>
        </div>
      </div>

      {pendingWeightFlags.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-amber-200 flex items-center gap-2">
            <Flag className="w-4 h-4 text-amber-700" />
            <div>
              <h3 className="text-sm font-bold text-amber-950">
                Item Weight Adjustment Notifications ({pendingWeightFlags.length})
              </h3>
              <p className="text-xs text-amber-900">
                Sale audit raw-material adjustments detected scale variances. Update item unit weights below to prevent future variance.
              </p>
            </div>
          </div>
          <div className="divide-y divide-amber-200 bg-white">
            {pendingWeightFlags.map(f => (
              <div key={f.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-mono font-bold text-slatebrand-700">
                    {f.id} · {f.auditId} / {f.sourceRef} ({f.date})
                  </div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {f.itemName} ({f.itemCode}): Configured <strong>{f.currentUnitWeightKg} kg/pc</strong> vs Observed Scale Avg{' '}
                    <strong className="text-amber-800">{f.suggestedUnitWeightKg} kg/pc</strong>
                  </div>
                  <div className="text-slate-500">
                    Scale: {fmtNum(f.customerScaleWeightKg, 2)} kg / {fmtNum(f.verifiedQty)} pcs · RM Adj:{' '}
                    {f.adjustmentKg > 0 ? '+' : ''}
                    {fmtNum(f.adjustmentKg, 3)} kg ({f.rawMaterialName})
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleResolveWeightFlag(f, 'update')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Update Weight to {f.suggestedUnitWeightKg} kg</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openItemPropertiesEditor(f.itemCode)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-lg"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit Item Properties</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResolveWeightFlag(f, 'dismiss')}
                    className="px-3 py-1.5 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showOpeningForm && (
        <form onSubmit={handleAddOpeningFg} className="bg-white p-5 rounded-xl border border-slatebrand-200 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Add Opening Stock</h3>
              <p className="text-xs text-slate-500">
                Record opening balances for manufactured finished goods.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowOpeningForm(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Stock Date *</label>
              <input
                type="date"
                value={fgOpeningDate}
                onChange={e => setFgOpeningDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Finished Good Item *</label>
              <select
                value={fgItemCode}
                onChange={e => handleSelectFgItem(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {mfgItems.length === 0 ? (
                  <option value="">-- Click New Item Above First --</option>
                ) : (
                  mfgItems.map(it => (
                    <option key={it.code} value={it.code}>
                      {it.code}: {it.name} ({it.unitWeightKg} kg/pc)
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ownership Type</label>
              <select
                value={fgOwnership}
                onChange={e => {
                  const own = e.target.value as 'Own Material' | 'Party Material';
                  setFgOwnership(own);
                  setFgParty(own === 'Own Material' ? 'Internal' : state.customers[0]?.name || '');
                }}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="Own Material">Own Material</option>
                <option value="Party Material">Party Material (Job-Work)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Party / Custody</label>
              <select
                value={fgOwnership === 'Own Material' ? 'Internal' : fgParty}
                disabled={fgOwnership === 'Own Material'}
                onChange={e => setFgParty(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
              >
                <option value="Internal">Internal (Own Store)</option>
                {state.customers.map(c => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Qty ({selectedFgItem?.unit || 'Pcs'}) *
                </label>
                <NumericInput
                  min={1}
                  step="1"
                  value={fgQty}
                  onValueChange={setFgQty}
                  required
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shrink-0 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Stock</span>
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Finished Goods Register ({filtered.length})
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5">
              {(['All', 'Party Material', 'Own Material'] as const).map(opt => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setOwnershipFilter(opt)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition whitespace-nowrap ${
                    ownershipFilter === opt
                      ? 'bg-white text-slatebrand-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
            <select
              value={effectiveParty}
              onChange={e => setPartyFilter(e.target.value)}
              aria-label="Filter by party"
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-700"
            >
              {parties.map(p => (
                <option key={p} value={p}>
                  {p === 'All' ? 'All Parties' : p}
                </option>
              ))}
            </select>
            <ExportButtons onExport={handleExport} />
          </div>
        </div>
        <FilterBar
          filterState={{ search }}
          onChange={(_f, v) => setSearch(v)}
          onReset={() => {
            setSearch('');
            setOwnershipFilter('All');
            setPartyFilter('All');
          }}
          showDates={false}
          searchPlaceholder="Search item code, Job-Work ID, item name, opening date, or party..."
          totalCount={mfgFinishedGoods.length}
          filteredCount={filtered.length}
        />

        {filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            {mfgFinishedGoods.length === 0 ? (
              <>
                No finished goods stock available yet. Click <strong>New Item</strong> to add an item master,{' '}
                <strong>Add Opening Stock</strong> above, or record a casting batch in{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('production')}
                  className="text-slatebrand-700 font-semibold hover:underline"
                >
                  Production
                </button>.
              </>
            ) : (
              'No finished goods match your active filters.'
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Item Code</th>
                  <th className="px-4 py-3 font-semibold">Item Name</th>
                  <th className="px-4 py-3 font-semibold">Opening Date</th>
                  <th className="px-4 py-3 font-semibold">Ownership Type</th>
                  <th className="px-4 py-3 font-semibold">Party Name</th>
                  <th className="px-4 py-3 font-semibold text-right">Qty (Pcs)</th>
                  <th className="px-4 py-3 font-semibold text-right">Unit Weight (kg)</th>
                  <th className="px-4 py-3 font-semibold text-right">Total Weight (kg)</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(fg => {
                  const totWt = Number(fg.qty) * Number(fg.unitWeightKg);
                  const itemMeta = state.items.find(i => i.code === fg.itemCode);
                  return (
                    <tr key={fg.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-2.5 font-mono text-slatebrand-700">
                        <div className="font-semibold">{fg.itemCode}</div>
                        {fg.ownershipType === 'Party Material' && itemMeta?.jobWorkId && (
                          <div className="text-[10px] text-indigo-700">{itemMeta.jobWorkId}</div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        <button
                          type="button"
                          onClick={() => {
                            if (itemMeta) {
                              openItemPropertiesEditor(fg.itemCode);
                            } else if (onQuickItem) {
                              onQuickItem(fg.itemCode);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 font-semibold text-slatebrand-700 hover:text-slatebrand-900 hover:underline text-left group"
                          title={`Edit properties of ${fg.itemName} (${fg.itemCode})`}
                        >
                          <span>{fg.itemName}</span>
                          {itemMeta && (
                            <Pencil className="w-3 h-3 text-slate-400 group-hover:text-slatebrand-700 shrink-0 transition-colors opacity-75" />
                          )}
                        </button>
                        {itemMeta && Number(itemMeta.stdOutputPerShift) > 0 && (
                          <div className="text-[10px] mt-0.5 font-normal text-indigo-700 font-mono">
                            {fmtNum(itemMeta.stdOutputPerShift)} pcs / 8-hr shift
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 tabular-nums">
                        {fg.openingDate || '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`text-[11px] font-semibold ${
                            fg.ownershipType === 'Party Material' ? 'text-indigo-700' : 'text-emerald-700'
                          }`}
                        >
                          {fg.ownershipType}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 font-medium">{fg.partyName}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                        {fmtNum(fg.qty)} {itemMeta?.unit || ''}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                        {Number(fg.unitWeightKg) > 0
                          ? `${Number(fg.unitWeightKg).toFixed(6).replace(/\.?0+$/, '')} kg`
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slatebrand-800">
                        {Number(fg.unitWeightKg) > 0 ? `${fmtNum(totWt, 2)} kg` : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {onOpenFinishedGoodsLedger && (
                            <button
                              type="button"
                              onClick={() => onOpenFinishedGoodsLedger(fg.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slatebrand-700 bg-slatebrand-50 hover:bg-slatebrand-100 border border-slatebrand-200 rounded-lg transition"
                            >
                              <BookOpen className="w-3 h-3" />
                              <span>Ledger</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveFinishedGood(fg)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove</span>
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
    </div>
  );
};

// ---------------------------------------------------------------------------
// TRADING ITEMS INVENTORY VIEW
// ---------------------------------------------------------------------------
export const TradingItemsView: React.FC<FinishedGoodsViewProps> = ({
  state,
  updateState,
  onNavigate,
  onOpenFinishedGoodsLedger,
  editingItemCode: controlledEditingItemCode,
  setEditingItemCode: setControlledEditingItemCode,
  showToast,
  onConfirmAction
}) => {
  const [stockFilter, setStockFilter] = useState<'All' | 'In Stock' | 'Zero Stock'>('All');
  const [unitFilter, setUnitFilter] = useState('All');
  const [search, setSearch] = useState('');

  // Controlled/uncontrolled editing item code
  const [localEditingItemCode, setLocalEditingItemCode] = useState<string | null>(null);
  const activeEditingItemCode =
    controlledEditingItemCode !== undefined ? controlledEditingItemCode : localEditingItemCode;
  const setActiveEditingItemCode = (code: string | null) => {
    if (setControlledEditingItemCode) {
      setControlledEditingItemCode(code);
    } else {
      setLocalEditingItemCode(code);
    }
  };

  // Dedicated full-page New Trading Item form
  const [showNewItemForm, setShowNewItemForm] = useState(false);
  const [newTrdName, setNewTrdName] = useState('');
  const [newTrdUnit, setNewTrdUnit] = useState('Pcs');
  const [newTrdPurchaseRate, setNewTrdPurchaseRate] = useState(0);
  const [newTrdSaleRate, setNewTrdSaleRate] = useState(0);
  const [newTrdWeightKg, setNewTrdWeightKg] = useState(0);

  // Opening Trading Item stock form
  const tradingItems = useMemo(
    () => (state.items || []).filter(i => i.category === 'Trading Item'),
    [state.items]
  );

  const [showOpeningForm, setShowOpeningForm] = useState(false);
  const [trdOpeningDate, setTrdOpeningDate] = useState(new Date().toISOString().slice(0, 10));
  const [trdOpeningCode, setTrdOpeningCode] = useState(tradingItems[0]?.code || '');
  const [trdOpeningQty, setTrdOpeningQty] = useState(0);

  useEffect(() => {
    if ((!trdOpeningCode || !tradingItems.some(i => i.code === trdOpeningCode)) && tradingItems[0]) {
      setTrdOpeningCode(tradingItems[0].code);
    }
  }, [tradingItems, trdOpeningCode]);

  const selectedOpeningItem = tradingItems.find(i => i.code === trdOpeningCode) || tradingItems[0];

  // Edit Item Properties modal state
  const editingItem = tradingItems.find(i => i.code === activeEditingItemCode) || null;
  const [editDraft, setEditDraft] = useState<{
    name: string;
    unit: string;
    purchaseRate: number;
    defaultOwnRate: number;
    unitWeightKg: number;
    syncDownstream: boolean;
  }>({
    name: '',
    unit: 'Pcs',
    purchaseRate: 0,
    defaultOwnRate: 0,
    unitWeightKg: 0,
    syncDownstream: true
  });

  useEffect(() => {
    if (editingItem) {
      setEditDraft({
        name: editingItem.name,
        unit: editingItem.unit || 'Pcs',
        purchaseRate: Number(editingItem.purchaseRate) || 0,
        defaultOwnRate: Number(editingItem.defaultOwnRate) || 0,
        unitWeightKg: Number(editingItem.unitWeightKg) || 0,
        syncDownstream: true
      });
    }
  }, [editingItem]);

  useEffect(() => {
    if (activeEditingItemCode) {
      setShowNewItemForm(false);
      setShowOpeningForm(false);
    }
  }, [activeEditingItemCode]);

  const openTradingPropertiesEditor = (code: string) => {
    setShowNewItemForm(false);
    setShowOpeningForm(false);
    setActiveEditingItemCode(code);
  };

  const existingTrdCodes = state.items.filter(i => i.code.startsWith('TRD-'));
  const nextTrdCodePreview = nextId('TRD', existingTrdCodes, 'code');

  const handleAddTradingItem = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newTrdName.trim();
    if (!cleanName) {
      showToast('Please enter a trading item name.', 'error');
      return;
    }
    const existingTrd = state.items.filter(i => i.code.startsWith('TRD-'));
    const code = nextId('TRD', existingTrd, 'code');
    updateState(prev => ({
      ...prev,
      items: [
        ...prev.items,
        {
          code,
          jobWorkId: '',
          name: cleanName,
          category: 'Trading Item',
          unit: newTrdUnit,
          unitWeightKg: Number(newTrdWeightKg) || 0,
          rateBasis: 'Per Pc',
          defaultJobRate: 0,
          defaultOwnRate: Number(newTrdSaleRate) || 0,
          purchaseRate: Number(newTrdPurchaseRate) || 0,
          pieceRate: 0,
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

    setTrdOpeningCode(code);
    showToast(`Trading item ${code} (${cleanName}) added.`, 'success');
    setNewTrdName('');
    setNewTrdUnit('Pcs');
    setNewTrdPurchaseRate(0);
    setNewTrdSaleRate(0);
    setNewTrdWeightKg(0);
    setShowNewItemForm(false);
  };

  const handleSaveTradingEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    const cleanName = editDraft.name.trim();
    if (!cleanName) {
      showToast('Trading item name is required.', 'error');
      return;
    }
    const nextWt = Number(editDraft.unitWeightKg) || 0;
    const nextPur = Number(editDraft.purchaseRate) || 0;
    const nextSale = Number(editDraft.defaultOwnRate) || 0;

    updateState(prev => ({
      ...prev,
      items: prev.items.map(it =>
        it.code === editingItem.code
          ? {
              ...it,
              name: cleanName,
              unit: editDraft.unit || 'Pcs',
              purchaseRate: nextPur,
              defaultOwnRate: nextSale,
              unitWeightKg: nextWt
            }
          : it
      ),
      finishedGoods: editDraft.syncDownstream
        ? prev.finishedGoods.map(fg =>
            fg.itemCode === editingItem.code ? { ...fg, itemName: cleanName, unitWeightKg: nextWt } : fg
          )
        : prev.finishedGoods
    }));

    showToast(`Updated properties for ${cleanName} (${editingItem.code}).`, 'success');
    setActiveEditingItemCode(null);
  };

  const handleDeleteUnusedTradingItem = (item: ItemMaster) => {
    const usage = getItemUsageSummary(state, item);
    if (usage.totalLinks > 0) {
      showToast('Only items with zero stock, purchase, or sales activity can be deleted.', 'error');
      return;
    }
    const doDelete = () => {
      updateState(prev => ({
        ...prev,
        items: prev.items.filter(i => i.code !== item.code),
        unitCosts: prev.unitCosts.filter(c => c.itemCode !== item.code && c.itemCode !== `${item.code}-OWN`)
      }));
      setActiveEditingItemCode(null);
      showToast(`Deleted trading item ${item.code}.`, 'info');
    };
    if (onConfirmAction) {
      onConfirmAction({
        title: `Delete Unused Trading Item ${item.code}?`,
        message: `Remove "${item.name}" from Trading Items?`,
        okLabel: 'Delete Item',
        onConfirm: doDelete
      });
    } else {
      doDelete();
    }
  };

  const handleAddOpeningTradingStock = (e: React.FormEvent) => {
    e.preventDefault();
    const it = tradingItems.find(i => i.code === trdOpeningCode);
    if (!it) {
      showToast('Please add a New Trading Item first.', 'error');
      return;
    }
    const q = Number(trdOpeningQty) || 0;
    if (q <= 0) {
      showToast('Opening stock quantity must be greater than zero.', 'error');
      return;
    }

    updateState(prev => {
      const next = structuredClone(prev);
      const existingIdx = next.finishedGoods.findIndex(
        f => f.itemCode === it.code && f.ownershipType === 'Own Material' && f.partyName === 'Internal'
      );
      if (existingIdx >= 0) {
        next.finishedGoods[existingIdx].qty = Number((Number(next.finishedGoods[existingIdx].qty) + q).toFixed(2));
        if (trdOpeningDate) next.finishedGoods[existingIdx].openingDate = trdOpeningDate;
      } else {
        next.finishedGoods.unshift({
          id: nextId('FG', next.finishedGoods),
          itemCode: it.code,
          itemName: it.name,
          ownershipType: 'Own Material',
          partyName: 'Internal',
          qty: q,
          unitWeightKg: Number(it.unitWeightKg) || 0,
          openingDate: trdOpeningDate || undefined
        });
      }
      return next;
    });

    showToast(`Added opening stock: ${fmtNum(q)} ${it.unit || 'Pcs'} of ${it.name} (${trdOpeningDate}).`, 'success');
    setTrdOpeningQty(0);
    setShowOpeningForm(false);
  };

  const rows = useMemo(() => {
    return tradingItems.map(item => {
      const fg = state.finishedGoods.find(
        f => f.itemCode === item.code && f.ownershipType === 'Own Material' && f.partyName === 'Internal'
      );
      const qty = fg ? Number(fg.qty) : 0;
      const purchaseRate = Number(item.purchaseRate) || 0;
      const saleRate = Number(item.defaultOwnRate) || 0;
      const stockValue = qty * purchaseRate;
      return {
        item,
        fg,
        qty,
        purchaseRate,
        saleRate,
        stockValue
      };
    });
  }, [tradingItems, state.finishedGoods]);

  const handleRemoveTradingRow = (row: (typeof rows)[number]) => {
    const { item, fg } = row;
    if (fg) {
      const usedInPurchases = state.purchases.some(
        p => p.category === 'Trading Item' && (p.rawMaterialId === item.code || p.materialId === item.code || p.materialName === item.name)
      );
      const usedInSales = state.sales.some(s => {
        if (s.ownershipType !== 'Own Material') return false;
        if (s.itemCode === item.code) return true;
        return Array.isArray(s.assemblyComponents) && s.assemblyComponents.some(c => c.itemCode === item.code);
      });
      if (usedInPurchases || usedInSales) {
        showToast(`Cannot remove "${item.name}" stock pool — referenced in Purchases or Sales.`, 'error');
        return;
      }
      const doRemovePool = () => {
        updateState(prev => ({
          ...prev,
          finishedGoods: prev.finishedGoods.filter(f => f.id !== fg.id)
        }));
        showToast(`Removed opening stock entry for ${item.name} (${fg.id}).`, 'info');
      };
      if (onConfirmAction) {
        onConfirmAction({
          title: `Remove Stock Pool "${item.name}"?`,
          message: `Remove ${item.name} (${fg.id}) opening stock balance from Trading Items Inventory?`,
          okLabel: 'Remove Stock',
          onConfirm: doRemovePool
        });
      } else {
        doRemovePool();
      }
      return;
    }

    handleDeleteUnusedTradingItem(item);
  };

  const filtered = rows.filter(r => {
    if (stockFilter === 'In Stock' && r.qty <= 0) return false;
    if (stockFilter === 'Zero Stock' && r.qty > 0) return false;
    if (unitFilter !== 'All' && (r.item.unit || 'Pcs') !== unitFilter) return false;
    return matchesSearch(search, [r.item.code, r.item.name, r.item.unit || 'Pcs', r.fg?.openingDate]);
  });

  const totalQty = filtered.reduce((s, r) => s + r.qty, 0);
  const totalValue = filtered.reduce((s, r) => s + r.stockValue, 0);
  const distinctUnits = Array.from(new Set(filtered.map(r => r.item.unit || 'Pcs')));
  const qtyUnitLabel = distinctUnits.length === 1 ? distinctUnits[0] : 'Units';

  const handleExport = (format: 'xls' | 'csv') => {
    downloadSpreadsheet(
      'Trading_Items_Inventory',
      'Trading Items',
      ['Code', 'Trading Item Name', 'Opening Date', 'Unit', 'Purchase Rate', 'Selling Rate', 'Qty', 'Stock Value', 'Unit Wt (kg)'],
      filtered.map(r => [
        r.item.code,
        r.item.name,
        r.fg?.openingDate || '',
        r.item.unit || 'Pcs',
        r.purchaseRate,
        r.saleRate,
        r.qty,
        Number(r.stockValue.toFixed(2)),
        Number(r.item.unitWeightKg) || 0
      ]),
      format,
      msg => showToast(msg, 'success')
    );
  };

  if (showNewItemForm) {
    return (
      <div className="space-y-6">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setShowNewItemForm(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg border border-slate-200 transition whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Trading Items</span>
            </button>
            <div>
              <h2 className="text-sm font-bold text-slate-900">New Trading Item</h2>
              <p className="text-[11px] text-slate-500 font-mono">{nextTrdCodePreview}</p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
            <h3 className="text-sm font-bold text-slate-900">Trading Item Details</h3>
            <p className="text-xs text-slate-500">
              Add ready-made resale items bought and sold without manufacturing.
            </p>
          </div>
          <form onSubmit={handleAddTradingItem} className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Trading Item Name *</label>
              <input
                type="text"
                value={newTrdName}
                onChange={e => setNewTrdName(e.target.value)}
                placeholder="e.g. Imported Bearing 6202"
                required
                autoFocus
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
              <select
                value={newTrdUnit}
                onChange={e => setNewTrdUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Pcs">Pcs</option>
                <option value="Box">Box</option>
                <option value="Set">Set</option>
                <option value="KG">KG</option>
                <option value="Ltr">Ltr</option>
                <option value="Mtr">Mtr</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unit Weight (kg, optional)</label>
              <NumericInput
                min={0}
                step="0.001"
                value={newTrdWeightKg}
                onValueChange={setNewTrdWeightKg}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Purchase Rate (Rs.)</label>
              <NumericInput
                min={0}
                step="0.5"
                value={newTrdPurchaseRate}
                onValueChange={setNewTrdPurchaseRate}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Selling Rate (Rs.)</label>
              <NumericInput
                min={0}
                step="0.5"
                value={newTrdSaleRate}
                onValueChange={setNewTrdSaleRate}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4 flex items-end justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowNewItemForm(false)}
                className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Add Trading Item</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const editingUsage = editingItem ? getItemUsageSummary(state, editingItem) : null;

  return (
    <div className="space-y-6">
      {/* EDIT TRADING ITEM PROPERTIES MODAL */}
      {editingItem && editingUsage && (
        <div
          onClick={e => {
            if (e.target === e.currentTarget) setActiveEditingItemCode(null);
          }}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[46] flex items-center justify-center p-4 no-print"
        >
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-slatebrand-700 text-white">
                  <Pencil className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Edit Item Properties · {editingItem.name}
                  </h3>
                  <p className="text-[11px] text-slate-500 font-mono">
                    {editingItem.code} · Trading Item
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveEditingItemCode(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition shrink-0"
                aria-label="Close popup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTradingEdit} className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Trading Item Name *</label>
                <input
                  type="text"
                  value={editDraft.name}
                  onChange={e => setEditDraft(d => ({ ...d, name: e.target.value }))}
                  required
                  autoFocus
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
                <select
                  value={editDraft.unit}
                  onChange={e => setEditDraft(d => ({ ...d, unit: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Pcs">Pcs</option>
                  <option value="Box">Box</option>
                  <option value="Set">Set</option>
                  <option value="KG">KG</option>
                  <option value="Ltr">Ltr</option>
                  <option value="Mtr">Mtr</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Unit Weight (kg, optional)</label>
                <NumericInput
                  min={0}
                  step="0.001"
                  value={editDraft.unitWeightKg}
                  onValueChange={v => setEditDraft(d => ({ ...d, unitWeightKg: v }))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Purchase Rate (Rs.)</label>
                <NumericInput
                  min={0}
                  step="0.5"
                  value={editDraft.purchaseRate}
                  onValueChange={v => setEditDraft(d => ({ ...d, purchaseRate: v }))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Selling Rate (Rs.)</label>
                <NumericInput
                  min={0}
                  step="0.5"
                  value={editDraft.defaultOwnRate}
                  onValueChange={v => setEditDraft(d => ({ ...d, defaultOwnRate: v }))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div className="sm:col-span-2 pt-2 border-t border-slate-100 space-y-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editDraft.syncDownstream}
                    onChange={e => setEditDraft(d => ({ ...d, syncDownstream: e.target.checked }))}
                    className="rounded border-slate-300"
                  />
                  <span>Sync name &amp; unit weight to trading stock register</span>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
                  <div>
                    {editingUsage.totalLinks === 0 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteUnusedTradingItem(editingItem)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Unused Item</span>
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setActiveEditingItemCode(null)}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Update Properties</span>
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Summary KPI & Controls Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Trading Items Inventory</h2>
          <p className="text-[11px] text-slate-500">
            {tradingItems.length} item{tradingItems.length === 1 ? '' : 's'} tracked
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <div className="text-right">
            <div className="text-[11px] font-semibold text-slate-500">Filtered Stock</div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
              {fmtNum(totalQty)} {qtyUnitLabel}
            </div>
          </div>
          <div className="text-right pl-5 border-l border-slate-200">
            <div className="text-[11px] font-semibold text-slate-500">Stock Value</div>
            <div className="text-lg font-bold text-slatebrand-700 font-mono tabular-nums">{fmtCurr(totalValue)}</div>
          </div>
          <div className="flex items-center gap-2 pl-2">
            <button
              type="button"
              onClick={() => {
                setShowNewItemForm(true);
                setShowOpeningForm(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Trading Item</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowOpeningForm(prev => !prev);
                setShowNewItemForm(false);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slatebrand-800 bg-slatebrand-50 hover:bg-slatebrand-100 border border-slatebrand-200 rounded-lg transition whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Opening Stock</span>
            </button>
          </div>
        </div>
      </div>

      {showOpeningForm && (
        <form onSubmit={handleAddOpeningTradingStock} className="bg-white p-5 rounded-xl border border-slatebrand-200 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Add Opening Stock</h3>
              <p className="text-xs text-slate-500">
                Record opening balances for ready-made trading items.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowOpeningForm(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Stock Date *</label>
              <input
                type="date"
                value={trdOpeningDate}
                onChange={e => setTrdOpeningDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Trading Item *</label>
              <select
                value={trdOpeningCode}
                onChange={e => setTrdOpeningCode(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {tradingItems.length === 0 ? (
                  <option value="">-- Click New Trading Item Above First --</option>
                ) : (
                  tradingItems.map(it => (
                    <option key={it.code} value={it.code}>
                      {it.code}: {it.name} ({it.unit || 'Pcs'})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Qty ({selectedOpeningItem?.unit || 'Pcs'}) *
                </label>
                <NumericInput
                  min={1}
                  step="1"
                  value={trdOpeningQty}
                  onValueChange={setTrdOpeningQty}
                  required
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shrink-0 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Stock</span>
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900">
            Trading Items Register ({filtered.length})
          </h3>
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5">
              {(['All', 'In Stock', 'Zero Stock'] as const).map(opt => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setStockFilter(opt)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition whitespace-nowrap ${
                    stockFilter === opt
                      ? 'bg-white text-slatebrand-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
            <ExportButtons onExport={handleExport} />
          </div>
        </div>
        <FilterBar
          filterState={{ unit: unitFilter, search }}
          onChange={(f, v) => {
            if (f === 'unit') setUnitFilter(v);
            else if (f === 'search') setSearch(v);
          }}
          onReset={() => {
            setSearch('');
            setStockFilter('All');
            setUnitFilter('All');
          }}
          showDates={false}
          selects={[{ field: 'unit', label: 'Unit', options: ['All', 'Pcs', 'Box', 'Set', 'KG', 'Ltr', 'Mtr'] }]}
          searchPlaceholder="Search item code, name, unit, or opening date..."
          totalCount={rows.length}
          filteredCount={filtered.length}
        />

        {filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            {rows.length === 0 ? (
              <>
                No trading items added yet. Click <strong>New Trading Item</strong> above to add one.
              </>
            ) : (
              'No trading items match your active filters.'
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Item Code</th>
                  <th className="px-4 py-3 font-semibold">Trading Item Name</th>
                  <th className="px-4 py-3 font-semibold">Opening Date</th>
                  <th className="px-4 py-3 font-semibold">Unit</th>
                  <th className="px-4 py-3 font-semibold text-right">Purchase Rate</th>
                  <th className="px-4 py-3 font-semibold text-right">Selling Rate</th>
                  <th className="px-4 py-3 font-semibold text-right">Book Stock</th>
                  <th className="px-4 py-3 font-semibold text-right">Stock Value</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(row => {
                  const { item, fg, qty, purchaseRate, saleRate, stockValue } = row;
                  return (
                    <tr key={item.code} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-2.5 font-mono font-semibold text-slatebrand-700 whitespace-nowrap">
                        {item.code}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        <button
                          type="button"
                          onClick={() => openTradingPropertiesEditor(item.code)}
                          className="inline-flex items-center gap-1.5 font-semibold text-slatebrand-700 hover:text-slatebrand-900 hover:underline text-left group"
                          title={`Edit properties of ${item.name} (${item.code})`}
                        >
                          <span>{item.name}</span>
                          <Pencil className="w-3 h-3 text-slate-400 group-hover:text-slatebrand-700 shrink-0 transition-colors opacity-75" />
                        </button>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 tabular-nums">
                        {fg?.openingDate || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 font-medium">{item.unit || 'Pcs'}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                        {fmtCurr(purchaseRate)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {fmtCurr(saleRate)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                        {fmtNum(qty)} {item.unit || 'Pcs'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slatebrand-800">
                        {fmtCurr(stockValue)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {onOpenFinishedGoodsLedger && (
                            <button
                              type="button"
                              disabled={!fg}
                              onClick={() => fg && onOpenFinishedGoodsLedger(fg.id)}
                              title={
                                fg
                                  ? `Open stock ledger for ${item.name}`
                                  : 'Add opening stock or record a purchase to view ledger'
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg border transition ${
                                fg
                                  ? 'text-slatebrand-700 bg-slatebrand-50 hover:bg-slatebrand-100 border-slatebrand-200'
                                  : 'text-slate-400 bg-slate-50 border-slate-200 cursor-not-allowed'
                              }`}
                            >
                              <BookOpen className="w-3 h-3" />
                              <span>Ledger</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveTradingRow(row)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove</span>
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
    </div>
  );
};

// ---------------------------------------------------------------------------
// RAW MATERIALS VIEW
// ---------------------------------------------------------------------------
export interface RawMaterialsViewProps extends CommonViewProps {
  mode?: 'raw' | 'consumables' | 'all';
}

export const RawMaterialsView: React.FC<RawMaterialsViewProps> = ({
  state,
  updateState,
  onNavigate,
  onOpenMaterialLedger,
  onOpenConsumableAllocation,
  showToast,
  onConfirmAction,
  mode = 'all'
}) => {
  const showRaw = mode !== 'consumables';
  const showConsumables = mode !== 'raw';
  const [ownershipFilter, setOwnershipFilter] = useState<'All' | 'Own Material' | 'Party Material'>('All');
  const [rawFilters, setRawFilters] = useState<Record<string, string>>({ unit: 'All', search: '' });
  const [consFilters, setConsFilters] = useState<Record<string, string>>({ unit: 'All', search: '' });

  // + New / Edit Material modal state & form
  const todayStr = new Date().toISOString().slice(0, 10);
  const [showNewMaterialModal, setShowNewMaterialModal] = useState(false);
  const [modalKind, setModalKind] = useState<'raw' | 'consumable'>('raw');
  const [editingPoolId, setEditingPoolId] = useState<string | null>(null);
  const [newMatName, setNewMatName] = useState('');
  const [newMatOwnership, setNewMatOwnership] = useState<OwnershipType>('Own Material');
  const [newMatParty, setNewMatParty] = useState('Internal');
  const [newMatQty, setNewMatQty] = useState<number>(0);
  const [newMatUnit, setNewMatUnit] = useState<'KG' | 'Pcs' | 'Ltr'>('KG');
  const [newMatOpeningDate, setNewMatOpeningDate] = useState(todayStr);
  const [newMatAvgRate, setNewMatAvgRate] = useState<number>(0);
  const [newMatWastage, setNewMatWastage] = useState<number>(6.0);

  const stockPoolCatalog = useMemo(() => getStockPoolCatalogOptions(state), [state]);
  const consumableCatalog = useMemo(
    () =>
      stockPoolCatalog.filter(
        o => o.group === 'Consumables & Supplies' || (o.group === 'Existing Pools' && o.category === 'Consumables')
      ),
    [stockPoolCatalog]
  );

  const baseMaterialMasters = useMemo(
    () => (state.materials || []).filter(m => (m.kind || 'Raw Material') === 'Raw Material'),
    [state.materials]
  );

  const handleOpenNewMaterialModal = () => {
    setModalKind('raw');
    setEditingPoolId(null);
    setNewMatName('');
    setNewMatOwnership('Own Material');
    setNewMatParty('Internal');
    setNewMatQty(0);
    setNewMatUnit('KG');
    setNewMatOpeningDate(new Date().toISOString().slice(0, 10));
    setNewMatAvgRate(0);
    setNewMatWastage(6.0);
    setShowNewMaterialModal(true);
  };

  const handleOpenEditProperties = (rm: ERPState['rawMaterials'][number]) => {
    setModalKind('raw');
    setEditingPoolId(rm.id);
    setNewMatName(rm.name);
    setNewMatOwnership(rm.ownershipType);
    setNewMatParty(rm.partyName || (rm.ownershipType === 'Party Material' ? (state.customers[0]?.name || '') : 'Internal'));
    setNewMatQty(Number(rm.qty) || 0);
    setNewMatUnit((rm.unit === 'Pcs' ? 'Pcs' : 'KG') as 'KG' | 'Pcs');
    setNewMatOpeningDate(rm.openingDate || new Date().toISOString().slice(0, 10));
    setNewMatAvgRate(Number(rm.avgRate) || 0);

    const linkedStd = rm.standardId
      ? (state.standards || []).find(s => s.id === rm.standardId)
      : (state.standards || []).find(s => s.material.toLowerCase() === rm.name.toLowerCase());
    setNewMatWastage(linkedStd ? Number(linkedStd.wastagePct) : 6.0);

    setShowNewMaterialModal(true);
  };

  const handleCloseMaterialModal = () => {
    setShowNewMaterialModal(false);
    setEditingPoolId(null);
  };

  const handleNewMatNameChange = (nameVal: string) => {
    setNewMatName(nameVal);
    if (!editingPoolId) {
      const matchedMat = baseMaterialMasters.find(
        m => m.name.toLowerCase() === nameVal.trim().toLowerCase()
      );
      if (matchedMat) {
        if (matchedMat.unit === 'KG' || matchedMat.unit === 'Pcs') {
          setNewMatUnit(matchedMat.unit);
        }
        const matchedStd = (state.standards || []).find(
          s => (s.materialId && s.materialId === matchedMat.id) || s.material.toLowerCase() === matchedMat.name.toLowerCase()
        );
        if (matchedStd && Number(matchedStd.wastagePct) >= 0) {
          setNewMatWastage(Number(matchedStd.wastagePct));
        }
      }
    }
  };

  const handleNewMatOwnerChange = (nextOwn: OwnershipType) => {
    setNewMatOwnership(nextOwn);
    if (nextOwn === 'Party Material') {
      if (state.customers.length > 0) {
        setNewMatParty(state.customers[0].name);
      } else {
        setNewMatParty('');
      }
      setNewMatAvgRate(0);
    } else {
      setNewMatParty('Internal');
    }
  };

  const handleCreateNewMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newMatName.trim();
    if (!trimmed) {
      showToast('Material Name is required.', 'error');
      return;
    }
    const resolvedParty = newMatOwnership === 'Party Material' ? (newMatParty.trim() || 'Party Customer') : 'Internal';
    const resolvedRate = newMatOwnership === 'Own Material' ? Number(newMatAvgRate) || 0 : 0;
    const resolvedQty = Number(newMatQty) || 0;
    const resolvedWastage = Math.max(0, Math.min(99, Number(newMatWastage) || 0));

    if (resolvedQty < 0 || resolvedRate < 0) {
      showToast('Opening stock quantity and rate cannot be negative.', 'error');
      return;
    }
    if (newMatOwnership === 'Party Material' && (!resolvedParty || resolvedParty === 'Internal')) {
      showToast('Please select or specify a Customer / Party owner for Party Material.', 'warning');
      return;
    }

    if (editingPoolId) {
      updateState(prev => {
        const next = structuredClone(prev);
        const pool = next.rawMaterials.find(r => r.id === editingPoolId);
        if (!pool) return next;

        const oldName = pool.name;
        pool.name = trimmed;
        pool.ownershipType = newMatOwnership;
        pool.partyName = resolvedParty;
        pool.qty = resolvedQty;
        pool.unit = newMatUnit;
        pool.avgRate = resolvedRate;
        pool.openingDate = newMatOpeningDate || undefined;

        // 1. Update or resolve MaterialMaster
        let mat = pool.materialId ? next.materials.find(m => m.id === pool.materialId) : null;
        if (!mat) {
          mat = next.materials.find(
            m => (m.kind || 'Raw Material') === 'Raw Material' &&
                 (m.name.toLowerCase() === oldName.toLowerCase() || m.name.toLowerCase() === trimmed.toLowerCase())
          );
        }
        if (mat) {
          mat.name = trimmed;
          mat.unit = newMatUnit;
        } else {
          const newMatId = nextId('MAT', next.materials);
          mat = { id: newMatId, name: trimmed, kind: 'Raw Material', unit: newMatUnit };
          next.materials.push(mat);
        }
        pool.materialId = mat.id;

        // 2. Update or resolve MaterialStandard
        let std = pool.standardId ? next.standards.find(s => s.id === pool.standardId) : null;
        if (!std && mat) {
          std = next.standards.find(s => s.materialId === mat.id);
        }
        if (!std) {
          std = next.standards.find(
            s => s.material.toLowerCase() === oldName.toLowerCase() || s.material.toLowerCase() === trimmed.toLowerCase()
          );
        }
        if (std) {
          std.material = trimmed;
          std.materialId = mat.id;
          std.wastagePct = resolvedWastage;
          pool.standardId = std.id;
        } else {
          const newStdId = nextId('STD', next.standards);
          std = {
            id: newStdId,
            materialId: mat.id,
            material: trimmed,
            processType: 'Melting & Die-Casting',
            isDefault: next.standards.length === 0,
            batchBasisKg: 1000,
            wastagePct: resolvedWastage,
            furnaceOilLtr: 0,
            lubeOilLtr: 0,
            crucibleLifeKg: 0,
            linkedConsumables: [],
            notes: 'Standard created via Raw Material edit'
          };
          next.standards.push(std);
          pool.standardId = std.id;
        }

        // 3. Record history entry
        const nowDate = new Date().toISOString().slice(0, 10);
        const nowTs = new Date().toISOString().slice(0, 16).replace('T', ' ');
        next.materialHistory.unshift({
          id: nextId('MH', next.materialHistory),
          date: nowDate,
          timestamp: nowTs,
          materialId: mat.id,
          materialName: trimmed,
          eventType: 'Material Properties Updated',
          standardId: std.id,
          details: `Updated pool ${editingPoolId} (${resolvedQty} ${newMatUnit}, ${newMatOwnership}${newMatOwnership === 'Party Material' ? ` - ${resolvedParty}` : ''}, Rate: Rs. ${resolvedRate}, Wastage: ${resolvedWastage}%)`
        });

        return next;
      });

      setShowNewMaterialModal(false);
      setEditingPoolId(null);
      showToast(`Updated properties for ${trimmed} (${editingPoolId}).`, 'success');
      return;
    }

    let addedPoolId = '';
    updateState(prev => {
      const next = structuredClone(prev);

      // 1. Resolve or create MaterialMaster
      let mat = next.materials.find(
        m => (m.kind || 'Raw Material') === 'Raw Material' && m.name.toLowerCase() === trimmed.toLowerCase()
      );
      if (!mat) {
        const newMatId = nextId('MAT', next.materials);
        mat = {
          id: newMatId,
          name: trimmed,
          kind: 'Raw Material',
          unit: newMatUnit
        };
        next.materials.push(mat);
      } else {
        mat.unit = newMatUnit;
      }

      // 2. Resolve or create/update MaterialStandard with entered wastage %
      let std = next.standards.find(
        s => (s.materialId && s.materialId === mat?.id) || s.material.toLowerCase() === trimmed.toLowerCase()
      );
      if (!std) {
        const newStdId = nextId('STD', next.standards);
        std = {
          id: newStdId,
          materialId: mat.id,
          material: trimmed,
          processType: 'Melting & Die-Casting',
          isDefault: next.standards.length === 0,
          batchBasisKg: 1000,
          wastagePct: resolvedWastage,
          furnaceOilLtr: 0,
          lubeOilLtr: 0,
          crucibleLifeKg: 0,
          linkedConsumables: [],
          notes: 'Standard created via Raw Material Inventory'
        };
        next.standards.push(std);
      } else {
        std.wastagePct = resolvedWastage;
        if (!std.materialId && mat.id) {
          std.materialId = mat.id;
        }
      }

      // 3. Create RawMaterialPool
      addedPoolId = nextId('RM', next.rawMaterials);
      next.rawMaterials.push({
        id: addedPoolId,
        name: trimmed,
        category: 'Raw Material',
        standardId: std.id,
        materialId: mat.id,
        ownershipType: newMatOwnership,
        partyName: resolvedParty,
        qty: resolvedQty,
        unit: newMatUnit,
        avgRate: resolvedRate,
        openingDate: newMatOpeningDate || undefined
      });

      // 4. Record history entry
      const nowDate = new Date().toISOString().slice(0, 10);
      const nowTs = new Date().toISOString().slice(0, 16).replace('T', ' ');
      next.materialHistory.unshift({
        id: nextId('MH', next.materialHistory),
        date: nowDate,
        timestamp: nowTs,
        materialId: mat.id,
        materialName: trimmed,
        eventType: 'Material & Pool Created',
        standardId: std.id,
        details: `Created pool ${addedPoolId} (${resolvedQty} ${newMatUnit}, ${newMatOwnership}${newMatOwnership === 'Party Material' ? ` - ${resolvedParty}` : ''}, Rate: Rs. ${resolvedRate}, Wastage: ${resolvedWastage}%)`
      });

      return next;
    });

    setNewMatName('');
    setNewMatOwnership('Own Material');
    setNewMatParty('Internal');
    setNewMatQty(0);
    setNewMatUnit('KG');
    setNewMatOpeningDate(new Date().toISOString().slice(0, 10));
    setNewMatAvgRate(0);
    setNewMatWastage(6.0);
    setShowNewMaterialModal(false);
    setEditingPoolId(null);

    showToast(
      `Added New Material ${addedPoolId}: ${trimmed} (${resolvedQty} ${newMatUnit}, ${resolvedWastage}% Wastage).`,
      'success'
    );
  };

  const handleOpenNewConsumableModal = () => {
    setModalKind('consumable');
    setEditingPoolId(null);
    setNewMatName('');
    setNewMatOwnership('Own Material');
    setNewMatParty('Internal');
    setNewMatQty(0);
    setNewMatUnit('Ltr');
    setNewMatOpeningDate(new Date().toISOString().slice(0, 10));
    setNewMatAvgRate(0);
    setNewMatWastage(0);
    setShowNewMaterialModal(true);
  };

  const handleOpenEditConsumableProperties = (rm: ERPState['rawMaterials'][number]) => {
    setModalKind('consumable');
    setEditingPoolId(rm.id);
    setNewMatName(rm.name);
    setNewMatOwnership('Own Material');
    setNewMatParty('Internal');
    setNewMatQty(Number(rm.qty) || 0);
    setNewMatUnit((rm.unit === 'KG' ? 'KG' : rm.unit === 'Pcs' ? 'Pcs' : 'Ltr') as any);
    setNewMatOpeningDate(rm.openingDate || new Date().toISOString().slice(0, 10));
    setNewMatAvgRate(Number(rm.avgRate) || 0);
    setNewMatWastage(0);
    setShowNewMaterialModal(true);
  };

  const handleCreateConsumableMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newMatName.trim();
    if (!trimmed) {
      showToast('Consumable Name is required.', 'error');
      return;
    }
    const resolvedRate = Number(newMatAvgRate) || 0;
    const resolvedQty = Number(newMatQty) || 0;

    if (resolvedQty < 0 || resolvedRate < 0) {
      showToast('Opening stock quantity and rate cannot be negative.', 'error');
      return;
    }

    if (editingPoolId) {
      updateState(prev => {
        const next = structuredClone(prev);
        const pool = next.rawMaterials.find(r => r.id === editingPoolId);
        if (!pool) return next;

        pool.name = trimmed;
        pool.qty = resolvedQty;
        pool.unit = newMatUnit;
        pool.avgRate = resolvedRate;
        pool.openingDate = newMatOpeningDate || undefined;

        const nowDate = new Date().toISOString().slice(0, 10);
        const nowTs = new Date().toISOString().slice(0, 16).replace('T', ' ');
        next.materialHistory.unshift({
          id: nextId('MH', next.materialHistory),
          date: nowDate,
          timestamp: nowTs,
          materialId: pool.materialId || 'MAT-CONS',
          materialName: trimmed,
          eventType: 'Consumable Pool Updated',
          standardId: pool.standardId || '',
          details: `Updated consumable pool ${editingPoolId} (${resolvedQty} ${newMatUnit}, Rate: Rs. ${resolvedRate})`
        });

        return next;
      });

      setShowNewMaterialModal(false);
      setEditingPoolId(null);
      showToast(`Updated consumable pool ${trimmed} (${editingPoolId}).`, 'success');
      return;
    }

    let addedId = '';
    updateState(prev => {
      const next = structuredClone(prev);
      addedId = nextId('RM', next.rawMaterials);
      next.rawMaterials.push({
        id: addedId,
        name: trimmed,
        category: 'Consumables',
        standardId: '',
        materialId: '',
        ownershipType: 'Own Material',
        partyName: 'Internal',
        qty: resolvedQty,
        unit: newMatUnit,
        avgRate: resolvedRate,
        openingDate: newMatOpeningDate || undefined
      });
      return next;
    });

    setNewMatName('');
    setNewMatQty(0);
    setNewMatAvgRate(0);
    setShowNewMaterialModal(false);
    setEditingPoolId(null);
    showToast(`Added Consumable Pool ${addedId}: ${trimmed} (${fmtNum(resolvedQty, 2)} ${newMatUnit}).`, 'success');
  };

  const allRawMaterialPools = useMemo(
    () => (state.rawMaterials || []).filter(rm => !isConsumablePool(state, rm) && !isWastageReplacementPool(rm)),
    [state]
  );
  const allConsumablePools = useMemo(
    () => (state.rawMaterials || []).filter(rm => isConsumablePool(state, rm)),
    [state]
  );

  const filteredRawPools = allRawMaterialPools.filter(rm => {
    if (ownershipFilter !== 'All' && rm.ownershipType !== ownershipFilter) return false;
    if (rawFilters.unit !== 'All' && rm.unit !== rawFilters.unit) return false;
    return matchesSearch(rawFilters.search, [rm.id, rm.name, rm.category, rm.ownershipType, rm.partyName, rm.standardId]);
  });

  const filteredConsumablePools = allConsumablePools.filter(rm => {
    if (consFilters.unit !== 'All' && rm.unit !== consFilters.unit) return false;
    return matchesSearch(consFilters.search, [rm.id, rm.name, rm.category, rm.standardId]);
  });

  const totalRawKg = filteredRawPools.filter(r => r.unit === 'KG').reduce((s, r) => s + Number(r.qty), 0);
  const totalRawPcs = filteredRawPools.filter(r => r.unit === 'Pcs').reduce((s, r) => s + Number(r.qty), 0);
  const totalRawBookValue = filteredRawPools
    .filter(r => r.ownershipType === 'Own Material')
    .reduce((s, r) => s + Number(r.qty) * Number(r.avgRate || 0), 0);
  const totalConsLtr = filteredConsumablePools.filter(r => r.unit === 'Ltr').reduce((s, r) => s + Number(r.qty), 0);
  const totalConsPcs = filteredConsumablePools.filter(r => r.unit === 'Pcs').reduce((s, r) => s + Number(r.qty), 0);
  const totalConsKg = filteredConsumablePools.filter(r => r.unit === 'KG').reduce((s, r) => s + Number(r.qty), 0);
  const totalConsBookValue = filteredConsumablePools.reduce(
    (s, r) => s + Number(r.qty) * Number(r.avgRate || 0),
    0
  );

  const exportRows = (pools: typeof allRawMaterialPools, filePrefix: string, sheetTitle: string, format: 'xls' | 'csv') => {
    downloadSpreadsheet(
      filePrefix,
      sheetTitle,
      ['ID', 'Pool Name', 'Pool Type', 'Opening Date', 'Standard ID', 'Wastage %', 'Ownership', 'Party', 'Stock Qty', 'Unit', 'Avg Rate', 'Own Book Value'],
      pools.map(r => {
        const linkedStd = r.standardId ? (state.standards || []).find(s => s.id === r.standardId) : null;
        return [
          r.id,
          r.name,
          isConsumablePool(state, r)
            ? 'Consumable Pool'
            : isWastageReplacementPool(r)
              ? 'Wastage Replacement Pool'
              : 'Raw Material Pool',
          r.openingDate || '',
          r.standardId || '',
          linkedStd ? `${Number(linkedStd.wastagePct).toFixed(1)}%` : '',
          r.ownershipType,
          r.partyName,
          Number(r.qty),
          r.unit,
          r.ownershipType === 'Own Material' ? Number(r.avgRate || 0) : 0,
          r.ownershipType === 'Own Material' ? Number((Number(r.qty) * Number(r.avgRate || 0)).toFixed(2)) : 0
        ];
      }),
      format,
      msg => showToast(msg, 'success')
    );
  };

  const renderRemoveButton = (rm: ERPState['rawMaterials'][number], labelType: string) => {
    const usage = getRawMaterialUsageSummary(state, rm);
    const handleRemovePool = () => {
      if (usage.totalEntries > 0) {
        showToast(`Cannot remove "${rm.name}" — referenced in ${usage.breakdown.join(', ')}.`, 'error');
        return;
      }
      const doDelete = () => {
        updateState(prev => ({
          ...prev,
          rawMaterials: prev.rawMaterials.filter(r => r.id !== rm.id)
        }));
        showToast(`Removed ${labelType} ${rm.name} (${rm.id}).`, 'info');
      };
      if (onConfirmAction) {
        onConfirmAction({
          title: `Remove Pool "${rm.name}"?`,
          message: `Remove ${rm.name} (${rm.id}) permanently from ${labelType}s?`,
          okLabel: 'Remove Pool',
          onConfirm: doDelete
        });
      } else {
        doDelete();
      }
    };
    return (
      <button
        type="button"
        onClick={handleRemovePool}
        title={
          usage.totalEntries > 0
            ? `Referenced in: ${usage.breakdown.join(', ')}`
            : `Remove ${rm.name}`
        }
        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg transition ${
          usage.totalEntries === 0
            ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
            : 'text-rose-700/50 bg-rose-50/60 hover:bg-rose-50 border border-rose-100'
        }`}
      >
        <Trash2 className="w-3 h-3" />
        <span>Remove</span>
      </button>
    );
  };

  return (
    <div className="space-y-6">
      {/* NEW / EDIT MATERIAL OR CONSUMABLE MODAL */}
      {showNewMaterialModal && (
        <div
          onClick={e => {
            if (e.target === e.currentTarget) handleCloseMaterialModal();
          }}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[46] flex items-center justify-center p-4 no-print"
        >
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-slatebrand-700 text-white">
                  {editingPoolId ? <Pencil className="w-5 h-5" /> : <PlusCircle className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {modalKind === 'consumable'
                      ? editingPoolId
                        ? `Edit Consumable · ${newMatName || editingPoolId}`
                        : 'New Consumable'
                      : editingPoolId
                        ? `Edit Material · ${newMatName || editingPoolId}`
                        : 'New Raw Material'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {editingPoolId
                      ? `${editingPoolId} · Update stock properties`
                      : modalKind === 'consumable'
                        ? 'Add oil, crucible, or tooling stock pool.'
                        : 'Set ownership, opening stock, rate, and wastage norm.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseMaterialModal}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition shrink-0"
                aria-label="Close popup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={modalKind === 'consumable' ? handleCreateConsumableMaterial : handleCreateNewMaterial}
              className="p-5 space-y-4"
            >
              <datalist id="existing-raw-materials-list">
                {baseMaterialMasters.map(m => (
                  <option key={m.id} value={m.name} />
                ))}
              </datalist>
              <datalist id="existing-consumables-list">
                {consumableCatalog.map(c => (
                  <option key={c.key} value={c.defaultName} />
                ))}
              </datalist>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {modalKind === 'consumable' ? 'Consumable Name *' : 'Material Name *'}
                </label>
                <input
                  type="text"
                  list={modalKind === 'consumable' ? 'existing-consumables-list' : 'existing-raw-materials-list'}
                  value={newMatName}
                  onChange={e =>
                    modalKind === 'consumable' ? setNewMatName(e.target.value) : handleNewMatNameChange(e.target.value)
                  }
                  placeholder={
                    modalKind === 'consumable'
                      ? 'e.g. Furnace Oil Tank, Graphite Crucible #4'
                      : 'e.g. Pure Silver 99.9, Brass Scrap, Copper Wire'
                  }
                  required
                  autoFocus
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>

              {modalKind === 'raw' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Ownership Type *
                    </label>
                    <select
                      value={newMatOwnership}
                      onChange={e => handleNewMatOwnerChange(e.target.value as OwnershipType)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-medium"
                    >
                      <option value="Own Material">Own Material</option>
                      <option value="Party Material">Party Material</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Party / Owner *
                    </label>
                    {newMatOwnership === 'Own Material' ? (
                      <input
                        type="text"
                        value="Internal"
                        disabled
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-slate-100 text-slate-600 cursor-not-allowed"
                      />
                    ) : (
                      <select
                        value={newMatParty}
                        onChange={e => setNewMatParty(e.target.value)}
                        required
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-medium"
                      >
                        {state.customers.length === 0 ? (
                          <option value="">No customers found</option>
                        ) : (
                          state.customers.map(c => (
                            <option key={c.id} value={c.name}>
                              {c.name}
                            </option>
                          ))
                        )}
                      </select>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Opening Stock &amp; Unit *
                  </label>
                  <div className="flex gap-2">
                    <NumericInput
                      min={0}
                      step="0.01"
                      value={newMatQty}
                      onValueChange={setNewMatQty}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                    <select
                      value={newMatUnit}
                      onChange={e => setNewMatUnit(e.target.value as any)}
                      className="w-24 px-2 py-2 text-sm border border-slate-300 rounded-lg bg-white font-medium"
                    >
                      {modalKind === 'consumable' ? (
                        <>
                          <option value="Ltr">Ltr</option>
                          <option value="KG">KG</option>
                          <option value="Pcs">Pcs</option>
                        </>
                      ) : (
                        <>
                          <option value="KG">KG</option>
                          <option value="Pcs">Pcs</option>
                        </>
                      )}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Opening Stock Date
                  </label>
                  <input
                    type="date"
                    value={newMatOpeningDate}
                    onChange={e => setNewMatOpeningDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              <div className={`grid grid-cols-1 ${modalKind === 'raw' ? 'sm:grid-cols-2' : ''} gap-3.5`}>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Rate {newMatOwnership === 'Own Material' || modalKind === 'consumable' ? `(Rs. / ${newMatUnit})` : ''}
                  </label>
                  {modalKind === 'consumable' || newMatOwnership === 'Own Material' ? (
                    <NumericInput
                      min={0}
                      step="any"
                      value={newMatAvgRate}
                      onValueChange={setNewMatAvgRate}
                      placeholder="0.00"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  ) : (
                    <input
                      type="text"
                      value="—"
                      disabled
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-slate-100 text-slate-500 cursor-not-allowed"
                    />
                  )}
                </div>

                {modalKind === 'raw' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Process Wastage (%) *
                    </label>
                    <div className="relative">
                      <NumericInput
                        min={0}
                        max={99}
                        step="0.1"
                        value={newMatWastage}
                        onValueChange={setNewMatWastage}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white pr-8"
                      />
                      <span className="absolute right-3 top-2 text-xs font-semibold text-slate-400 pointer-events-none">
                        %
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Applied automatically to linked finished goods.
                    </p>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handleCloseMaterialModal}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition"
                >
                  {editingPoolId ? (
                    <>
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Update Properties</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-4 h-4" />
                      <span>{modalKind === 'consumable' ? 'Save Consumable' : 'Save Material'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Summary KPI & Controls Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        {showRaw ? (
          <div>
            <h2 className="text-sm font-bold text-slate-900">Raw Material Inventory</h2>
            <p className="text-[11px] text-slate-500">
              {allRawMaterialPools.length} pool{allRawMaterialPools.length === 1 ? '' : 's'} tracked
            </p>
          </div>
        ) : (
          <div>
            <h2 className="text-sm font-bold text-slate-900">Consumables Inventory</h2>
            <p className="text-[11px] text-slate-500">
              {allConsumablePools.length} pool{allConsumablePools.length === 1 ? '' : 's'} tracked
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-5">
          {showRaw && (
            <>
              <div className="text-right">
                <div className="text-[11px] font-semibold text-slate-500">Filtered Stock</div>
                <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
                  {fmtNum(totalRawKg, 1)} kg
                  {totalRawPcs > 0 ? <span className="text-xs font-semibold text-slate-500 ml-1.5">+ {fmtNum(totalRawPcs)} pcs</span> : null}
                </div>
              </div>
              <div className="text-right pl-5 border-l border-slate-200">
                <div className="text-[11px] font-semibold text-slate-500">Own Book Value</div>
                <div className="text-lg font-bold text-slatebrand-700 font-mono tabular-nums">{fmtCurr(totalRawBookValue)}</div>
              </div>
            </>
          )}
          {showConsumables && (
            <>
              <div className="text-right">
                <div className="text-[11px] font-semibold text-slate-500">Oils &amp; Liquids</div>
                <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">{fmtNum(totalConsLtr, 1)} Ltr</div>
              </div>
              <div className="text-right pl-5 border-l border-slate-200">
                <div className="text-[11px] font-semibold text-slate-500">Tooling &amp; Supplies</div>
                <div className="text-lg font-bold text-slatebrand-700 font-mono tabular-nums">
                  {fmtNum(totalConsPcs, 2)} Pcs
                  {totalConsKg > 0 ? <span className="text-xs font-semibold text-slate-500 ml-1.5">+ {fmtNum(totalConsKg, 1)} kg</span> : null}
                </div>
              </div>
              <div className="text-right pl-5 border-l border-slate-200">
                <div className="text-[11px] font-semibold text-slate-500">Total Book Value</div>
                <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">{fmtCurr(totalConsBookValue)}</div>
              </div>
            </>
          )}
          <div className="flex items-center gap-2 pl-2">
            {showRaw ? (
              <button
                type="button"
                onClick={handleOpenNewMaterialModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Raw Material</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleOpenNewConsumableModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Consumable</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="px-3.5 py-2 text-xs font-semibold text-slatebrand-800 bg-slatebrand-50 hover:bg-slatebrand-100 rounded-lg border border-slatebrand-200 transition whitespace-nowrap"
            >
              Reconcile Stock
            </button>
          </div>
        </div>
      </div>

      {/* Section 1: Raw Material Stock Pools */}
      {showRaw && (
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900">
            Raw Material Register ({filteredRawPools.length})
          </h3>
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5">
              {(['All', 'Own Material', 'Party Material'] as const).map(opt => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setOwnershipFilter(opt)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition whitespace-nowrap ${
                    ownershipFilter === opt
                      ? 'bg-white text-slatebrand-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
            <ExportButtons
              onExport={fmt => exportRows(filteredRawPools, 'Raw_Material_Stock_Pools', 'Raw Material Pools', fmt)}
            />
          </div>
        </div>
        <FilterBar
          filterState={rawFilters}
          onChange={(f, v) => setRawFilters(prev => ({ ...prev, [f]: v }))}
          onReset={() => setRawFilters({ unit: 'All', search: '' })}
          showDates={false}
          selects={[{ field: 'unit', label: 'Unit', options: ['All', 'KG', 'Pcs'] }]}
          searchPlaceholder="Search material ID, name, or party..."
          totalCount={allRawMaterialPools.length}
          filteredCount={filteredRawPools.length}
        />

        {filteredRawPools.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 space-y-3">
            <div>
              {allRawMaterialPools.length === 0
                ? 'No raw material pools yet. Click New Raw Material above to add one.'
                : 'No raw material pools match the selected filters.'}
            </div>
            {allRawMaterialPools.length === 0 && (
              <div>
                <button
                  type="button"
                  onClick={handleOpenNewMaterialModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Raw Material</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Pool ID</th>
                  <th className="px-4 py-3 font-semibold">Material Name</th>
                  <th className="px-4 py-3 font-semibold text-right">Wastage %</th>
                  <th className="px-4 py-3 font-semibold">Ownership</th>
                  <th className="px-4 py-3 font-semibold">Party / Owner</th>
                  <th className="px-4 py-3 font-semibold text-right">Book Stock</th>
                  <th className="px-4 py-3 font-semibold text-right">Avg Rate</th>
                  <th className="px-4 py-3 font-semibold text-right">Book Value</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRawPools.map(rm => {
                  const bookVal = rm.ownershipType === 'Own Material' ? Number(rm.qty) * Number(rm.avgRate || 0) : 0;
                  const linkedStd = rm.standardId ? (state.standards || []).find(s => s.id === rm.standardId) : null;
                  return (
                    <tr key={rm.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-2.5 font-mono text-slatebrand-700">
                        <div className="font-semibold">{rm.id}</div>
                        {rm.openingDate && <div className="text-[10px] font-normal text-slate-500">{rm.openingDate}</div>}
                      </td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEditProperties(rm)}
                          title={`Edit properties of ${rm.name} (${rm.id})`}
                          className="inline-flex items-center gap-1.5 font-semibold text-slatebrand-700 hover:text-slatebrand-900 hover:underline text-left group"
                        >
                          <span>{rm.name}</span>
                          <Pencil className="w-3 h-3 text-slate-400 group-hover:text-slatebrand-700 shrink-0 transition-colors opacity-75" />
                        </button>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {linkedStd ? `${Number(linkedStd.wastagePct || 0).toFixed(1)}%` : '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`text-[11px] font-semibold ${
                            rm.ownershipType === 'Party Material' ? 'text-indigo-700' : 'text-emerald-700'
                          }`}
                        >
                          {rm.ownershipType}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-700">{rm.partyName}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                        {fmtNum(rm.qty, rm.unit === 'KG' ? 1 : 2)} {rm.unit}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                        {rm.ownershipType === 'Own Material' ? fmtCurr(rm.avgRate) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-800">
                        {rm.ownershipType === 'Own Material' ? fmtCurr(bookVal) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenMaterialLedger?.(rm.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slatebrand-700 bg-slatebrand-50 hover:bg-slatebrand-100 border border-slatebrand-200 rounded-lg transition"
                          >
                            <BookOpen className="w-3 h-3" />
                            <span>Ledger</span>
                          </button>
                          {renderRemoveButton(rm, 'Raw Material Pool')}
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
      )}

      {/* Section 2: Consumables & Tooling Stock Pools */}
      {showConsumables && (
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900">
            Consumables Register ({filteredConsumablePools.length})
          </h3>
          <div className="flex items-center gap-2">
            {showRaw && (
              <button
                type="button"
                onClick={handleOpenNewConsumableModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Consumable</span>
              </button>
            )}
            <ExportButtons
              onExport={fmt => exportRows(filteredConsumablePools, 'Consumable_Stock_Pools', 'Consumable Stock Pools', fmt)}
            />
          </div>
        </div>
        <FilterBar
          filterState={consFilters}
          onChange={(f, v) => setConsFilters(prev => ({ ...prev, [f]: v }))}
          onReset={() => setConsFilters({ unit: 'All', search: '' })}
          showDates={false}
          selects={[{ field: 'unit', label: 'Unit', options: ['All', 'Ltr', 'KG', 'Pcs'] }]}
          searchPlaceholder="Search consumable ID or name..."
          totalCount={allConsumablePools.length}
          filteredCount={filteredConsumablePools.length}
        />

        {filteredConsumablePools.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 space-y-3">
            <div>
              {allConsumablePools.length === 0
                ? 'No consumable pools yet. Click New Consumable above to add oils, crucibles, or tooling.'
                : 'No consumable pools match the selected filters.'}
            </div>
            {allConsumablePools.length === 0 && (
              <div>
                <button
                  type="button"
                  onClick={handleOpenNewConsumableModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Consumable</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Pool ID</th>
                  <th className="px-4 py-3 font-semibold">Consumable Name</th>
                  <th className="px-4 py-3 font-semibold text-right">Book Stock</th>
                  <th className="px-4 py-3 font-semibold text-right">Avg Rate</th>
                  <th className="px-4 py-3 font-semibold text-right">Book Value</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredConsumablePools.map(rm => {
                  const bookVal = Number(rm.qty) * Number(rm.avgRate || 0);
                  return (
                    <tr key={rm.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-2.5 font-mono text-slatebrand-700">
                        <div className="font-semibold">{rm.id}</div>
                        {rm.openingDate && <div className="text-[10px] font-normal text-slate-500">{rm.openingDate}</div>}
                      </td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEditConsumableProperties(rm)}
                          title={`Edit properties of ${rm.name} (${rm.id})`}
                          className="inline-flex items-center gap-1.5 font-semibold text-slatebrand-700 hover:text-slatebrand-900 hover:underline text-left group"
                        >
                          <span>{rm.name}</span>
                          <Pencil className="w-3 h-3 text-slate-400 group-hover:text-slatebrand-700 shrink-0 transition-colors opacity-75" />
                        </button>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                        {fmtNum(rm.qty, rm.unit === 'KG' ? 1 : 2)} {rm.unit}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">{fmtCurr(rm.avgRate)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-800">
                        {fmtCurr(bookVal)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {onOpenConsumableAllocation && (
                            <button
                              type="button"
                              onClick={() => onOpenConsumableAllocation(rm.id)}
                              title={`Record consumption & allocate ${rm.name} across production batches`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition"
                            >
                              <span>Allocate</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenMaterialLedger?.(rm.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slatebrand-700 bg-slatebrand-50 hover:bg-slatebrand-100 border border-slatebrand-200 rounded-lg transition"
                          >
                            <BookOpen className="w-3 h-3" />
                            <span>Ledger</span>
                          </button>
                          {renderRemoveButton(rm, 'Consumable Pool')}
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
      )}
    </div>
  );
};

export const ConsumablesInventoryView: React.FC<CommonViewProps> = props => (
  <RawMaterialsView {...props} mode="consumables" />
);

export interface WastageReplacementInventoryViewProps {
  state: ERPState;
  updateState: (updater: (prev: ERPState) => ERPState) => void;
  onNavigate: (route: RouteId, subTab?: ConfigSubTab) => void;
  showToast: (msg: string, type?: ToastType) => void;
  onOpenWastageExpense?: (poolId?: string, targetPartyPoolId?: string) => void;
}

export const WastageReplacementInventoryView: React.FC<WastageReplacementInventoryViewProps> = ({
  state,
  updateState,
  onNavigate,
  showToast,
  onOpenWastageExpense
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [showAddModal, setShowAddModal] = useState(false);
  const [poolName, setPoolName] = useState('');
  const [standardId, setStandardId] = useState(getDefaultStandard(state).id);
  const [openingQty, setOpeningQty] = useState(0);
  const [openingRate, setOpeningRate] = useState(0);
  const [openingDate, setOpeningDate] = useState(todayStr);

  const zeroWastageRows = useMemo(() => computeZeroWastagePartyStock(state), [state]);
  const replacementPools = useMemo(
    () => (state.rawMaterials || []).filter(rm => isWastageReplacementPool(rm)),
    [state.rawMaterials]
  );

  const totalBookKg = zeroWastageRows.reduce((s, r) => s + r.bookStockKg, 0);
  const totalZeroWastageKg = zeroWastageRows.reduce((s, r) => s + r.zeroWastageExpectedKg, 0);
  const totalGapKg = zeroWastageRows.reduce((s, r) => s + r.unreplenishedGapKg, 0);
  const totalGrossGapKg = zeroWastageRows.reduce((s, r) => s + r.grossUpGapKg, 0);
  const totalGapVal = zeroWastageRows.reduce((s, r) => s + r.estGapValueRs, 0);
  const totalGrossGapVal = zeroWastageRows.reduce((s, r) => s + r.estGrossGapValueRs, 0);

  const totalAssetQtyKg = replacementPools.reduce((s, r) => s + Math.max(0, Number(r.qty) || 0), 0);
  const totalAssetValueRs = replacementPools.reduce(
    (s, r) => s + Math.max(0, Number(r.qty) || 0) * (Number(r.avgRate) || 0),
    0
  );

  const handleCreatePool = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = poolName.trim();
    if (!cleanName) {
      showToast('Please enter a pool name.', 'error');
      return;
    }
    const std = getStandardById(state, standardId) || getDefaultStandard(state);
    let newId = '';
    updateState(prev => {
      newId = nextId('RM', prev.rawMaterials);
      return {
        ...prev,
        rawMaterials: [
          ...prev.rawMaterials,
          {
            id: newId,
            name: cleanName,
            category: 'Wastage Replacement',
            standardId: std.id,
            materialId: std.materialId || '',
            ownershipType: 'Own Material',
            partyName: 'Internal',
            qty: Math.max(0, Number(openingQty) || 0),
            unit: 'KG',
            avgRate: Math.max(0, Number(openingRate) || 0),
            openingDate
          }
        ]
      };
    });
    setPoolName('');
    setOpeningQty(0);
    setOpeningRate(0);
    setShowAddModal(false);
    showToast(`Added Wastage Replacement pool ${newId}: ${cleanName}.`, 'success');
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500">Party Book Stock</div>
          <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-0.5">
            {fmtNum(totalBookKg, 2)} kg
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {zeroWastageRows.length} party pool{zeroWastageRows.length === 1 ? '' : 's'}
          </div>
        </div>
        <div className="bg-indigo-50/70 rounded-xl border border-indigo-200 p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-indigo-800">If Zero Wastage (Expected)</div>
          <div className="text-lg font-bold text-indigo-950 font-mono tabular-nums mt-0.5">
            {fmtNum(totalZeroWastageKg, 2)} kg
          </div>
          <div className="text-[11px] text-indigo-700 mt-0.5">Book + Unreplenished wastage</div>
        </div>
        <div className="bg-amber-50/70 rounded-xl border border-amber-200 p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-amber-800">Wastage Gap Remaining</div>
          <div className="text-lg font-bold text-amber-950 font-mono tabular-nums mt-0.5">
            {fmtNum(totalGapKg, 2)} kg
          </div>
          <div className="text-[11px] text-amber-800 mt-0.5">
            Gross-up: {fmtNum(totalGrossGapKg, 2)} kg · Est. {fmtCurr(totalGrossGapVal > 0 ? totalGrossGapVal : totalGapVal)}
          </div>
        </div>
        <div className="bg-emerald-50/70 rounded-xl border border-emerald-200 p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-emerald-800">Replacement Asset On Hand</div>
          <div className="text-lg font-bold text-emerald-950 font-mono tabular-nums mt-0.5">
            {fmtNum(totalAssetQtyKg, 2)} kg
          </div>
          <div className="text-[11px] text-emerald-800 mt-0.5">
            Asset Value: {fmtCurr(totalAssetValueRs)}
          </div>
        </div>
      </div>

      {/* Section 1: Zero-Wastage Expected Stock (Party Material) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              1. Zero-Wastage Expected Stock &amp; Party Wastage Gap
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Shows how much party material should be in stock if wastage were zero, minus wastage already replenished.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('purchases')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Purchase Replacement</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Party / Material Pool</th>
                <th className="px-4 py-2.5 font-semibold text-right">Book Stock</th>
                <th className="px-4 py-2.5 font-semibold text-right">Total Loss</th>
                <th className="px-4 py-2.5 font-semibold text-right">Replenished</th>
                <th className="px-4 py-2.5 font-semibold text-right">Should Be (0% Waste)</th>
                <th className="px-4 py-2.5 font-semibold text-right">Net Gap</th>
                <th className="px-4 py-2.5 font-semibold text-right">Gross-Up Buy/Issue</th>
                <th className="px-4 py-2.5 font-semibold text-right">Est. Value</th>
                <th className="px-4 py-2.5 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {zeroWastageRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    No party raw material (KG) pools found yet.
                  </td>
                </tr>
              ) : (
                zeroWastageRows.map(row => (
                  <tr key={row.poolId} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{row.poolName}</div>
                      <div className="text-[11px] text-slate-500">
                        {row.poolId} · {row.partyName}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {fmtNum(row.bookStockKg, 2)} {row.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-700">
                      <div>{fmtNum(row.totalWastageKg + row.adjustmentShortageKg, 2)} {row.unit}</div>
                      {row.adjustmentShortageKg > 0 && (
                        <div className="text-[10px] text-rose-600">
                          incl. {fmtNum(row.adjustmentShortageKg, 2)} adj. shortage
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                      {fmtNum(row.totalReplenishedKg, 2)} {row.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-indigo-900 bg-indigo-50/40">
                      {fmtNum(row.zeroWastageExpectedKg, 2)} {row.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-amber-900 bg-amber-50/40">
                      {fmtNum(row.unreplenishedGapKg, 2)} {row.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums bg-rose-50/30">
                      <div className="font-bold text-rose-900">
                        {fmtNum(row.grossUpGapKg, 2)} {row.unit}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        @{row.stdWastagePct.toFixed(1)}% melt loss
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {row.estReplacementRate > 0 ? (
                        <div>
                          <div className="font-semibold">{fmtCurr(row.estGrossGapValueRs)}</div>
                          <div className="text-[10px] text-slate-500">
                            Net: {fmtCurr(row.estGapValueRs)}
                          </div>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {onOpenWastageExpense && (
                        <button
                          type="button"
                          onClick={() => onOpenWastageExpense(replacementPools[0]?.id, row.poolId)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md"
                        >
                          Replace / Expense
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 2: Wastage Replacement Asset Inventory */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              2. Wastage Replacement Inventory (Factory Asset Pools)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Held as an asset (like Consumables). Charged to P&amp;L and allocated to production only when issued as Wastage Expense.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onOpenWastageExpense && (
              <button
                type="button"
                onClick={() => onOpenWastageExpense(replacementPools[0]?.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
              >
                <span>Charge Wastage Expense</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>New Replacement Pool</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Pool ID / Name</th>
                <th className="px-4 py-2.5 font-semibold">Standard</th>
                <th className="px-4 py-2.5 font-semibold text-right">Qty On Hand</th>
                <th className="px-4 py-2.5 font-semibold text-right">Avg Rate (Rs.)</th>
                <th className="px-4 py-2.5 font-semibold text-right">Asset Value (Rs.)</th>
                <th className="px-4 py-2.5 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {replacementPools.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    No Wastage Replacement pools yet. Create one here or buy under Purchases → Category: Wastage Replacement.
                  </td>
                </tr>
              ) : (
                replacementPools.map(pool => {
                  const std = getStandardById(state, pool.standardId);
                  const val = Math.max(0, Number(pool.qty) || 0) * (Number(pool.avgRate) || 0);
                  return (
                    <tr key={pool.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{pool.name}</div>
                        <div className="text-[11px] text-slate-500">{pool.id} · Own Material (Asset)</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{std ? std.material : '—'}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-emerald-800">
                        {fmtNum(pool.qty, 2)} {pool.unit || 'KG'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        {fmtCurr(pool.avgRate)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {fmtCurr(val)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {onOpenWastageExpense && (
                          <button
                            type="button"
                            onClick={() => onOpenWastageExpense(pool.id)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-slatebrand-700 bg-slatebrand-50 hover:bg-slatebrand-100 border border-slatebrand-200 rounded-md"
                          >
                            Use in Expense
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleCreatePool}
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">New Wastage Replacement Pool</h4>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Pool Name</label>
                <input
                  type="text"
                  value={poolName}
                  onChange={e => setPoolName(e.target.value)}
                  placeholder="e.g. Aluminum Wastage Replacement"
                  required
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Material Standard</label>
                <select
                  value={standardId}
                  onChange={e => setStandardId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm"
                >
                  {state.standards.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.material} ({s.id})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Opening Qty (kg)</label>
                  <NumericInput
                    value={openingQty}
                    onValueChange={setOpeningQty}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Opening Rate (Rs./kg)</label>
                  <NumericInput
                    value={openingRate}
                    onValueChange={setOpeningRate}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Opening Date</label>
                <input
                  type="date"
                  value={openingDate}
                  onChange={e => setOpeningDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg"
              >
                Create Pool
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// AUDIT AND ADJUSTMENTS VIEW
// ---------------------------------------------------------------------------
export const AuditView: React.FC<CommonViewProps> = ({
  state,
  updateState,
  onNavigate,
  onOpenMaterialLedger,
  showToast
}) => {
  const reconcilableItems = state.rawMaterials.filter(
    r => r.category === 'Consumables' || r.ownershipType === 'Own Material'
  );
  const defaultRecItem = reconcilableItems[0];

  const [activeLiveStdId, setActiveLiveStdId] = useState(getDefaultStandard(state).id);
  const [showLiveSection, setShowLiveSection] = useState(false);
  const [showRecSection, setShowRecSection] = useState(false);
  const [showTheftSection, setShowTheftSection] = useState(false);
  const [showRecForm, setShowRecForm] = useState(false);
  const [selectedPostedAuditId, setSelectedPostedAuditId] = useState<string | null>(null);
  const auditPanelRef = useRef<HTMLDivElement | null>(null);
  const [recDate, setRecDate] = useState('2026-12-09');
  const [recMatId, setRecMatId] = useState(defaultRecItem?.id || '');
  const [recPhysQty, setRecPhysQty] = useState(defaultRecItem ? Number(defaultRecItem.qty) : 0);
  const [recReason, setRecReason] = useState('');

  const [recFilters, setRecFilters] = useState<Record<string, string>>({
    dateFrom: '',
    dateTo: '',
    materialId: 'All',
    search: ''
  });
  const [auditFilters, setAuditFilters] = useState<Record<string, string>>({
    dateFrom: '',
    dateTo: '',
    status: 'All',
    party: 'All',
    search: ''
  });
  const [adjFilters, setAdjFilters] = useState<Record<string, string>>({
    dateFrom: '',
    dateTo: '',
    direction: 'All',
    party: 'All',
    search: ''
  });

  // Draft values per open audit card
  type SplitAllocDraft = { itemCode: string; itemName: string; materialId: string; absQtyKg: number };
  type AuditDraftState = {
    verifiedQty: number;
    componentVerifiedQtys: Record<string, number>;
    reasonCode: string;
    adjustmentTarget: string;
    allocationMode: 'single_pool' | 'split_pools';
    targetItemCode: string;
    targetMaterialId: string;
    splitAllocations: SplitAllocDraft[];
    reviewerNotes: string;
  };
  const [auditDrafts, setAuditDrafts] = useState<Record<string, AuditDraftState>>({});
  const [editRecDraft, setEditRecDraft] = useState<{
    id: string;
    date: string;
    materialName: string;
    unit: string;
    bookStock: number;
    physicalStock: number;
    rate: number;
    reason: string;
    postedBy: string;
  } | null>(null);

  useEffect(() => {
    if (!recMatId && defaultRecItem) {
      setRecMatId(defaultRecItem.id);
      setRecPhysQty(Number(defaultRecItem.qty));
    }
  }, [defaultRecItem, recMatId]);

  const selectedRecRm = reconcilableItems.find(r => r.id === recMatId) || defaultRecItem;
  const bookQty = selectedRecRm ? Number(selectedRecRm.qty) : 0;
  const recDiff = Number((recPhysQty - bookQty).toFixed(3));
  const recValImpact = selectedRecRm ? Math.abs(recDiff) * (Number(selectedRecRm.avgRate) || 0) : 0;
  const recMetric = selectedRecRm ? getConsumableMetricForMaterial(state, selectedRecRm) : null;

  const handleRecMatChange = (id: string) => {
    setRecMatId(id);
    const rm = reconcilableItems.find(r => r.id === id);
    if (rm) setRecPhysQty(Number(rm.qty));
  };

  const handlePostReconciliation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecRm) return;

    let errMsg = '';
    let flagCreatedMsg = '';
    let postedDiff = recDiff;

    updateState(prev => {
      const res = postPhysicalReconciliation(prev, {
        date: recDate,
        materialId: selectedRecRm.id,
        physicalQty: recPhysQty,
        reason: recReason,
        postedBy: 'Audit Reviewer'
      });
      if (!res.ok) {
        errMsg = res.error;
        return prev;
      }
      postedDiff = res.varianceQty;
      if (res.flagId) {
        flagCreatedMsg = ` Flag ${res.flagId} raised in Configurations to update default rate or skip.`;
      }
      return res.state;
    });

    if (errMsg) {
      showToast(errMsg, errMsg.includes('No variance') ? 'info' : 'error');
      return;
    }

    setRecReason('');
    setShowRecForm(false);
    showToast(
      `Reconciled ${selectedRecRm.name}: ${postedDiff > 0 ? '+' : ''}${postedDiff} ${selectedRecRm.unit} posted to P&L COGS.${flagCreatedMsg}`,
      flagCreatedMsg ? 'warning' : 'success'
    );
  };

  const kgRawPools = useMemo(
    () =>
      (state.rawMaterials || []).filter(
        r => !isConsumablePool(state, r) && !isWastageReplacementPool(r) && r.unit === 'KG'
      ),
    [state]
  );

  const findDefaultPoolForAuditItem = (
    itemCodeHint: string | undefined,
    partyName: string,
    ownType: 'Own Material' | 'Party Material'
  ) => {
    const item = itemCodeHint ? state.items.find(i => i.code === itemCodeHint) : undefined;
    if (item) {
      const linked = kgRawPools.find(
        r =>
          r.ownershipType === ownType &&
          (ownType === 'Own Material' || r.partyName === partyName) &&
          ((item.linkedRawMaterialId && r.id === item.linkedRawMaterialId) || r.name === item.linkedRawMaterial)
      );
      if (linked) return linked.id;
      const anyLinked = kgRawPools.find(
        r => (item.linkedRawMaterialId && r.id === item.linkedRawMaterialId) || r.name === item.linkedRawMaterial
      );
      if (anyLinked) return anyLinked.id;
    }
    const partyMatch =
      ownType === 'Own Material'
        ? kgRawPools.find(r => r.ownershipType === 'Own Material')
        : kgRawPools.find(r => r.ownershipType === 'Party Material' && r.partyName === partyName);
    return partyMatch?.id || kgRawPools[0]?.id || '';
  };

  const buildSplitAllocations = (
    a: (typeof state.audits)[0],
    compQtys: Record<string, number>,
    totalAbsKg: number,
    existing?: SplitAllocDraft[]
  ): SplitAllocDraft[] => {
    const sale = state.sales.find(s => s.id === a.sourceRef);
    const ownType = sale?.ownershipType || 'Party Material';
    const comps = a.assemblyComponents || [];
    if (comps.length === 0) return [];
    const totalWt = comps.reduce(
      (s, c) => s + Number(compQtys[c.itemCode] ?? c.verifiedQty ?? c.qty) * Number(c.unitWeightKg),
      0
    );
    let remaining = Number(totalAbsKg.toFixed(3));
    return comps.map((c, idx) => {
      const prevRow = existing?.find(e => e.itemCode === c.itemCode);
      const matId = prevRow?.materialId || findDefaultPoolForAuditItem(c.itemCode, a.partyName, ownType);
      let share = 0;
      if (idx === comps.length - 1) {
        share = Math.max(0, Number(remaining.toFixed(3)));
      } else {
        const compWt = Number(compQtys[c.itemCode] ?? c.verifiedQty ?? c.qty) * Number(c.unitWeightKg);
        const ratio = totalWt > 0 ? compWt / totalWt : 1 / comps.length;
        share = Number((totalAbsKg * ratio).toFixed(3));
        remaining = Number((remaining - share).toFixed(3));
      }
      return {
        itemCode: c.itemCode,
        itemName: c.itemName,
        materialId: matId,
        absQtyKg: share
      };
    });
  };

  const getDraft = (a: (typeof state.audits)[0]): AuditDraftState => {
    if (auditDrafts[a.id]) return auditDrafts[a.id];

    const normalizeTarget = (raw: string) => {
      if (
        raw === 'Raw Material Inventory Adjustment' ||
        raw === 'Raw Material Consumption (Excess Weight)' ||
        raw === 'Raw Material (Return Difference)'
      ) {
        return 'Raw Material Inventory Adjustment';
      }
      return 'Hold - Do Not Adjust';
    };

    const sale = state.sales.find(s => s.id === a.sourceRef);
    const ownType = sale?.ownershipType || 'Party Material';
    const compQtys: Record<string, number> = {};
    if (a.isAssembly && Array.isArray(a.assemblyComponents)) {
      for (const c of a.assemblyComponents) {
        compQtys[c.itemCode] = Number(c.verifiedQty ?? c.qty);
      }
    }
    const defaultItemCode = a.isAssembly && a.assemblyComponents?.length ? a.assemblyComponents[0].itemCode : sale?.itemCode || '';
    const defaultMatId = a.adjustmentMaterialId || findDefaultPoolForAuditItem(defaultItemCode, a.partyName, ownType);
    const initAbsKg = Math.abs(Number(a.varianceKg) || 0);

    return {
      verifiedQty: a.verifiedQty ?? a.qtyDispatched,
      componentVerifiedQtys: compQtys,
      reasonCode: a.reasonCode,
      adjustmentTarget: normalizeTarget(a.adjustmentTarget),
      allocationMode: 'single_pool',
      targetItemCode: defaultItemCode,
      targetMaterialId: defaultMatId,
      splitAllocations: a.isAssembly ? buildSplitAllocations(a, compQtys, initAbsKg) : [],
      reviewerNotes: a.reviewerNotes
    };
  };

  const updateDraft = (audit: (typeof state.audits)[0], updater: (cur: AuditDraftState) => AuditDraftState) => {
    const cur = getDraft(audit);
    setAuditDrafts(prev => ({
      ...prev,
      [audit.id]: updater(cur)
    }));
  };

  const setDraftField = <K extends keyof AuditDraftState>(
    audit: (typeof state.audits)[0],
    field: K,
    value: AuditDraftState[K]
  ) => {
    updateDraft(audit, cur => ({ ...cur, [field]: value }));
  };

  const handleResolveAudit = (auditId: string, decision: 'Approved' | 'Rejected') => {
    const a = state.audits.find(x => x.id === auditId);
    if (!a) return;
    const draft = getDraft(a);
    const sale = state.sales.find(s => s.id === a.sourceRef);
    const isReturn = sale?.entryType === 'Return';
    const isAsm = Boolean(a.isAssembly && a.assemblyComponents?.length);

    let verifiedBookWeight = Number(draft.verifiedQty) * Number(a.unitWeightKg);
    if (isAsm && a.assemblyComponents) {
      verifiedBookWeight = Number(
        a.assemblyComponents
          .reduce(
            (sum, c) =>
              sum + Number(draft.componentVerifiedQtys[c.itemCode] ?? c.qty) * Number(c.unitWeightKg),
            0
          )
          .toFixed(3)
      );
    }
    const recalcVar = Number((Number(a.customerScaleWeightKg) - verifiedBookWeight).toFixed(3));
    const rawAdjKg = Number((isReturn ? recalcVar : -recalcVar).toFixed(3));
    const adjSign = rawAdjKg < 0 ? -1 : 1;

    let postingError = '';
    let postingEffect = '';

    updateState(prev => {
      const res = resolveSaleAudit(prev, {
        auditId,
        decision,
        verifiedQty: Number(draft.verifiedQty),
        componentVerifiedQtys: isAsm ? draft.componentVerifiedQtys : undefined,
        reasonCode: draft.reasonCode,
        adjustmentTarget: draft.adjustmentTarget,
        targetItemCode: isAsm && draft.allocationMode === 'single_pool' ? draft.targetItemCode : undefined,
        targetMaterialId:
          draft.adjustmentTarget === 'Raw Material Inventory Adjustment' && draft.allocationMode === 'single_pool'
            ? draft.targetMaterialId
            : undefined,
        varianceAllocations:
          isAsm &&
          draft.adjustmentTarget === 'Raw Material Inventory Adjustment' &&
          draft.allocationMode === 'split_pools'
            ? draft.splitAllocations.map(sp => ({
                itemCode: sp.itemCode,
                itemName: sp.itemName,
                materialId: sp.materialId,
                adjustmentQtyKg: Number((adjSign * (Number(sp.absQtyKg) || 0)).toFixed(3))
              }))
            : undefined,
        reviewerNotes: draft.reviewerNotes
      });
      if (!res.ok) {
        postingError = res.error;
        return prev;
      }
      postingEffect = res.postingEffect;
      return res.state;
    });

    if (postingError) {
      showToast(postingError, postingError.includes('already been posted') ? 'warning' : 'error');
      return;
    }
    showToast(`Audit ${auditId}: ${postingEffect}.`, 'success');
  };

  const pendingFlags = (state.consumptionFlags || []).filter(f => f.status === 'Pending');
  const pendingWeightFlags = (state.itemWeightFlags || []).filter(f => f.status === 'Pending');
  const filteredRecs = (state.reconciliations || []).filter(r => {
    if (!matchesDateRange(r.date, recFilters.dateFrom, recFilters.dateTo)) return false;
    if (recFilters.materialId !== 'All' && r.materialId !== recFilters.materialId) return false;
    return matchesSearch(recFilters.search, [r.id, r.date, r.materialName, r.reason, r.postedBy]);
  });

  const openAudits = (state.audits || []).filter(a => a.status === 'Open Investigation');
  const postedAudits = (state.audits || []).filter(a => a.status !== 'Open Investigation');

  const filteredOpenAudits = openAudits.filter(a => {
    if (!matchesDateRange(a.date, auditFilters.dateFrom, auditFilters.dateTo)) return false;
    if (auditFilters.party !== 'All' && a.partyName !== auditFilters.party) return false;
    return matchesSearch(auditFilters.search, [
      a.id,
      a.date,
      a.sourceRef,
      a.partyName,
      a.itemName,
      ...(a.assemblyComponents || []).map(c => `${c.itemCode} ${c.itemName}`),
      a.reasonCode,
      a.adjustmentTarget,
      a.reviewerNotes
    ]);
  });

  const selectedPostedAudit = selectedPostedAuditId
    ? postedAudits.find(a => a.id === selectedPostedAuditId) || null
    : null;

  const getAdjustmentPoolName = (a: (typeof state.audits)[0]) => {
    if (Array.isArray(a.adjustmentAllocations) && a.adjustmentAllocations.length > 0) {
      if (a.adjustmentAllocations.length === 1) {
        return a.adjustmentAllocations[0].materialName;
      }
      return a.adjustmentAllocations
        .map(al => `${al.materialName} (${al.adjustmentQtyKg > 0 ? '+' : ''}${fmtNum(al.adjustmentQtyKg, 2)} kg)`)
        .join(' + ');
    }
    if (a.adjustmentMaterialId) {
      const rm = state.rawMaterials.find(r => r.id === a.adjustmentMaterialId);
      if (rm) return rm.name;
    }
    return Number(a.adjustmentQtyKg) === 0 ? 'No Stock Change' : 'Raw Material Pool';
  };

  const filteredPostedEntries = postedAudits.filter(a => {
    if (!matchesDateRange(a.date, adjFilters.dateFrom, adjFilters.dateTo)) return false;
    if (adjFilters.direction === 'Positive (+)' && Number(a.adjustmentQtyKg) <= 0) return false;
    if (adjFilters.direction === 'Negative (-)' && Number(a.adjustmentQtyKg) >= 0) return false;
    if (adjFilters.direction === 'No Adjustment (0 kg)' && Number(a.adjustmentQtyKg) !== 0) return false;
    if (adjFilters.party !== 'All' && a.partyName !== adjFilters.party) return false;
    return matchesSearch(adjFilters.search, [
      a.id,
      a.date,
      a.sourceRef,
      a.partyName,
      a.itemName,
      a.status,
      getAdjustmentPoolName(a),
      a.postingEffect,
      a.reviewerNotes
    ]);
  });

  const totalPositiveAdjKg = filteredPostedEntries.reduce(
    (sum, a) => sum + (Number(a.adjustmentQtyKg) > 0 ? Number(a.adjustmentQtyKg) : 0),
    0
  );
  const totalNegativeAdjKg = filteredPostedEntries.reduce(
    (sum, a) => sum + (Number(a.adjustmentQtyKg) < 0 ? Math.abs(Number(a.adjustmentQtyKg)) : 0),
    0
  );
  const netAdjKg = Number((totalPositiveAdjKg - totalNegativeAdjKg).toFixed(3));

  const handleOpenPostedAudit = (auditId: string) => {
    setSelectedPostedAuditId(prev => (prev === auditId ? null : auditId));
    setTimeout(() => {
      auditPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  };

  return (
    <div className="space-y-6">
      {pendingFlags.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-950">
            <span className="p-1.5 rounded-lg bg-amber-600 text-white">
              <Flag className="w-4 h-4" />
            </span>
            <span>
              <strong>{pendingFlags.length} Consumable Default Rate Flag(s)</strong> pending in Configurations &amp;
              Masters. Compare live average consumption and choose to update default rates or skip.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('configurations', 'standards')}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-xs whitespace-nowrap"
          >
            Configure Consumption Rates →
          </button>
        </div>
      )}

      {pendingWeightFlags.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-950">
            <span className="p-1.5 rounded-lg bg-amber-600 text-white">
              <Flag className="w-4 h-4" />
            </span>
            <span>
              <strong>{pendingWeightFlags.length} Item Weight Adjustment Notification(s)</strong> pending in Finished
              Goods Inventory to prevent future sale scale variances.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('finished_goods')}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-xs whitespace-nowrap"
          >
            Review Item Weights →
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setShowLiveSection(prev => !prev)}
          className={`w-full min-h-[68px] px-4 py-3 rounded-xl border shadow-xs transition-all flex items-center justify-between gap-3 text-left ${
            showLiveSection
              ? 'bg-slatebrand-700 text-white border-slatebrand-700'
              : 'bg-white text-slate-900 border-slate-200 hover:border-slatebrand-400 hover:bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`p-2 rounded-lg shrink-0 ${
                showLiveSection ? 'bg-white/15 text-white' : 'bg-slatebrand-50 text-slatebrand-700'
              }`}
            >
              <Sliders className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">Live Average Consumption</div>
              <div className={`text-[11px] truncate ${showLiveSection ? 'text-slatebrand-100' : 'text-slate-500'}`}>
                Consumable burn vs norms
              </div>
            </div>
          </div>
          {showLiveSection ? (
            <ChevronUp className="w-4 h-4 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setShowRecSection(prev => !prev)}
          className={`w-full min-h-[68px] px-4 py-3 rounded-xl border shadow-xs transition-all flex items-center justify-between gap-3 text-left ${
            showRecSection
              ? 'bg-amber-600 text-white border-amber-600'
              : 'bg-white text-slate-900 border-slate-200 hover:border-amber-400 hover:bg-amber-50/40'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`p-2 rounded-lg shrink-0 ${
                showRecSection ? 'bg-white/20 text-white' : 'bg-amber-50 text-amber-700'
              }`}
            >
              <Gauge className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">Physical Stock Reconciliation</div>
              <div className={`text-[11px] truncate ${showRecSection ? 'text-amber-100' : 'text-slate-500'}`}>
                {(state.reconciliations || []).length} reconciliation entry(s)
              </div>
            </div>
          </div>
          {showRecSection ? (
            <ChevronUp className="w-4 h-4 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setShowTheftSection(prev => !prev)}
          className={`w-full min-h-[68px] px-4 py-3 rounded-xl border shadow-xs transition-all flex items-center justify-between gap-3 text-left ${
            showTheftSection
              ? 'bg-rose-900 text-white border-rose-900'
              : 'bg-white text-slate-900 border-slate-200 hover:border-rose-400 hover:bg-rose-50/40'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`p-2 rounded-lg shrink-0 ${
                showTheftSection ? 'bg-white/15 text-white' : 'bg-rose-50 text-rose-700'
              }`}
            >
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">Theft &amp; Dual-Scale Variance Control</div>
              <div
                className={`text-[11px] truncate ${
                  showTheftSection
                    ? 'text-rose-100'
                    : openAudits.length > 0
                      ? 'text-rose-700 font-semibold'
                      : 'text-slate-500'
                }`}
              >
                {openAudits.length} pending · {postedAudits.length} posted
              </div>
            </div>
          </div>
          {showTheftSection ? (
            <ChevronUp className="w-4 h-4 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>
      </div>

      {showLiveSection && (
        <LiveConsumablesPanel state={state} activeStdId={activeLiveStdId} onChangeStdId={setActiveLiveStdId} />
      )}

      {showRecSection && (
      <div className="bg-white rounded-xl border border-amber-300 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-amber-200 bg-amber-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-amber-600 text-white">
              <Gauge className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-amber-950">
                Physical Stock &amp; Tank Reconciliation
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowRecForm(prev => !prev)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg shadow-xs transition whitespace-nowrap ${
              showRecForm
                ? 'text-slate-700 bg-white hover:bg-slate-100 border border-slate-300'
                : 'text-white bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {showRecForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showRecForm ? 'Hide Reconciliation Form' : 'Open Reconciliation Form'}</span>
          </button>
        </div>

        {showRecForm && (
          <form onSubmit={handlePostReconciliation} className="p-4 space-y-3 border-b border-slate-200">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Reconciliation Date</label>
                <input
                  type="date"
                  value={recDate}
                  onChange={e => setRecDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Consumable / Own Stock Pool</label>
                <select
                  value={selectedRecRm?.id || ''}
                  onChange={e => handleRecMatChange(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {reconcilableItems.length === 0 ? (
                    <option value="">— No Own Stock / Consumable Pools Available —</option>
                  ) : (
                    reconcilableItems.map(r => (
                      <option key={r.id} value={r.id}>
                        {r.name} (Book Est: {fmtNum(r.qty, 2)} {r.unit} @ {fmtCurr(r.avgRate)})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">System Book Stock (Est.)</label>
                <input
                  type="text"
                  value={fmtNum(bookQty, 2)}
                  readOnly
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-100 text-slate-700 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Actual Physical Count</label>
                <NumericInput
                  min={0}
                  step="0.01"
                  value={recPhysQty}
                  onValueChange={setRecPhysQty}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2">
              {!selectedRecRm ? (
                <span>Add Own Stock or Consumable pools to reconcile physical dip-stick counts.</span>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    {recDiff === 0 ? (
                      <span className="text-slate-600">
                        Physical count matches estimated book balance ({fmtNum(bookQty, 2)} {selectedRecRm.unit}). Zero
                        variance.
                      </span>
                    ) : recDiff < 0 ? (
                      <span>
                        Shortfall / Extra Burn:{' '}
                        <strong className="font-mono tabular-nums text-rose-600">
                          {recDiff} {selectedRecRm.unit}
                        </strong>{' '}
                        (Actual usage exceeded batch estimate)
                      </span>
                    ) : (
                      <span>
                        Surplus / Efficiency Gain:{' '}
                        <strong className="font-mono tabular-nums text-emerald-700">
                          +{recDiff} {selectedRecRm.unit}
                        </strong>{' '}
                        (Actual usage was lower than estimate)
                      </span>
                    )}
                    {recMetric && (
                      <span className="text-slate-600">
                        Default:{' '}
                        <strong className="font-mono">
                          {fmtNum(recMetric.defaultRate, recMetric.stdField === 'crucibleLifeKg' ? 0 : 2)}{' '}
                          {recMetric.rateUnitLabel}
                        </strong>{' '}
                        · Live Avg:{' '}
                        <strong className="font-mono text-slatebrand-800">
                          {fmtNum(recMetric.liveRate, recMetric.stdField === 'crucibleLifeKg' ? 0 : 2)}{' '}
                          {recMetric.rateUnitLabel}
                        </strong>
                      </span>
                    )}
                  </div>
                  {recDiff !== 0 && (
                    <span className={`font-semibold ${recDiff < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                      P&amp;L True-Up: {recDiff < 0 ? `+${fmtCurr(recValImpact)} COGS` : `-${fmtCurr(recValImpact)} Saving`}
                    </span>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={recReason}
                onChange={e => setRecReason(e.target.value)}
                placeholder="Reason for variance (e.g. Furnace burner ran hot, premature crucible crack, dip-stick audit)..."
                required
                className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={() => setShowRecForm(false)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg border border-slate-300 shrink-0 whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={reconcilableItems.length === 0}
                className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:bg-slate-400 rounded-lg shadow-xs shrink-0 whitespace-nowrap"
              >
                Post Physical True-Up &amp; Update COGS
              </button>
            </div>
          </form>
        )}

        {(state.reconciliations || []).length > 0 && (
          <div className="border-t border-slate-200">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-700">
                Physical Stock &amp; Dip-Stick Reconciliation Log ({state.reconciliations.length})
              </h3>
              <ExportButtons
                onExport={format =>
                  downloadSpreadsheet(
                    'Physical_Stock_Reconciliations',
                    'Stock Reconciliations',
                    [
                      'Rec ID',
                      'Date',
                      'Material',
                      'Unit',
                      'Book Est Qty',
                      'Physical Actual Qty',
                      'Variance Qty',
                      'P&L Impact (Rs.)',
                      'Reason',
                      'Posted By'
                    ],
                    filteredRecs.map(r => [
                      r.id,
                      r.date,
                      r.materialName,
                      r.unit,
                      Number(r.bookStock),
                      Number(r.physicalStock),
                      Number(r.varianceQty),
                      Number(
                        (r.varianceQty < 0 ? Math.abs(r.varianceValue) : -Math.abs(r.varianceValue)).toFixed(2)
                      ),
                      r.reason,
                      r.postedBy || ''
                    ]),
                    format,
                    msg => showToast(msg, 'success')
                  )
                }
              />
            </div>
            <FilterBar
              filterState={recFilters}
              onChange={(f, v) => setRecFilters(prev => ({ ...prev, [f]: v }))}
              onReset={() => setRecFilters({ dateFrom: '', dateTo: '', materialId: 'All', search: '' })}
              showDates
              selects={[
                {
                  field: 'materialId',
                  label: 'Material / Consumable',
                  options: [{ value: 'All', label: 'All Materials' }, ...reconcilableItems.map(r => ({ value: r.id, label: r.name }))]
                }
              ]}
              searchPlaceholder="Rec ID, material, or variance reason..."
              totalCount={state.reconciliations.length}
              filteredCount={filteredRecs.length}
            />
            {filteredRecs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No physical reconciliations match the selected date range or filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2 font-semibold">Rec ID</th>
                      <th className="px-4 py-2 font-semibold">Date</th>
                      <th className="px-4 py-2 font-semibold">Material / Consumable</th>
                      <th className="px-4 py-2 font-semibold text-right">Book (Est.)</th>
                      <th className="px-4 py-2 font-semibold text-right">Physical (Actual)</th>
                      <th className="px-4 py-2 font-semibold text-right">Variance Qty</th>
                      <th className="px-4 py-2 font-semibold text-right">P&amp;L Cost Impact</th>
                      <th className="px-4 py-2 font-semibold">Root Cause / Notes</th>
                      <th className="px-4 py-2 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRecs.map(r => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2 font-mono font-semibold text-amber-800">{r.id}</td>
                        <td className="px-4 py-2 text-slate-600">{r.date}</td>
                        <td className="px-4 py-2 font-semibold text-slate-900">
                          {r.materialId && onOpenMaterialLedger ? (
                            <button
                              type="button"
                              onClick={() => onOpenMaterialLedger(r.materialId)}
                              title={`Open ${r.materialName} Stock Ledger`}
                              className="inline-flex items-center gap-1 text-slatebrand-700 hover:underline text-left"
                            >
                              <span>{r.materialName}</span>
                              <BookOpen className="w-3 h-3 opacity-65 shrink-0" />
                            </button>
                          ) : (
                            r.materialName
                          )}
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">
                          {fmtNum(r.bookStock, 2)} {r.unit}
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums font-semibold">
                          {fmtNum(r.physicalStock, 2)} {r.unit}
                        </td>
                        <td
                          className={`px-4 py-2 text-right font-mono tabular-nums font-bold ${
                            r.varianceQty < 0 ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          {r.varianceQty > 0 ? '+' : ''}
                          {fmtNum(r.varianceQty, 2)} {r.unit}
                        </td>
                        <td
                          className={`px-4 py-2 text-right font-mono tabular-nums font-semibold ${
                            r.varianceQty < 0 ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {r.varianceQty < 0
                            ? `+${fmtCurr(Math.abs(r.varianceValue))} COGS`
                            : `-${fmtCurr(Math.abs(r.varianceValue))} Saving`}
                        </td>
                        <td className="px-4 py-2 text-slate-600">{r.reason}</td>
                        <td className="px-4 py-2 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              setEditRecDraft({
                                id: r.id,
                                date: r.date,
                                materialName: r.materialName,
                                unit: r.unit,
                                bookStock: Number(r.bookStock) || 0,
                                physicalStock: Number(r.physicalStock) || 0,
                                rate: Number(r.rate) || 0,
                                reason: r.reason || '',
                                postedBy: r.postedBy || ''
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slatebrand-700 bg-slatebrand-50 hover:bg-slatebrand-100 border border-slatebrand-200 rounded-md"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {editRecDraft && (() => {
          const d = editRecDraft;
          const editDiff = Number(((Number(d.physicalStock) || 0) - d.bookStock).toFixed(3));
          const editImpact = Math.abs(editDiff) * (Number(d.rate) || 0);

          const handleSaveRecEdit = (e: React.FormEvent) => {
            e.preventDefault();
            let errMsg = '';
            updateState(prev => {
              const res = updateReconciliationEntry(prev, {
                id: d.id,
                date: d.date,
                physicalStock: d.physicalStock,
                reason: d.reason,
                postedBy: d.postedBy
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
            showToast(`Updated reconciliation ${d.id} (${d.date}).`, 'success');
            setEditRecDraft(null);
          };

          return (
            <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
              <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden my-auto">
                <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                  <h4 className="text-sm font-bold text-slate-900">Edit Stock Reconciliation — {d.id}</h4>
                  <button
                    type="button"
                    onClick={() => setEditRecDraft(null)}
                    className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <form onSubmit={handleSaveRecEdit} className="p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Reconciliation Date</label>
                      <input
                        type="date"
                        value={d.date}
                        onChange={e => setEditRecDraft(prev => (prev ? { ...prev, date: e.target.value } : prev))}
                        required
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Material / Consumable</label>
                      <input
                        type="text"
                        value={d.materialName}
                        readOnly
                        className="w-full px-3 py-2 text-xs bg-slate-100 text-slate-700 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">System Book Stock ({d.unit})</label>
                      <input
                        type="text"
                        value={fmtNum(d.bookStock, 2)}
                        readOnly
                        className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-100 text-slate-700 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Actual Physical Count ({d.unit})</label>
                      <NumericInput
                        min={0}
                        step="0.01"
                        value={d.physicalStock}
                        onValueChange={val => setEditRecDraft(prev => (prev ? { ...prev, physicalStock: val } : prev))}
                        className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Root Cause / Reason</label>
                      <input
                        type="text"
                        value={d.reason}
                        onChange={e => setEditRecDraft(prev => (prev ? { ...prev, reason: e.target.value } : prev))}
                        required
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Posted By</label>
                      <input
                        type="text"
                        value={d.postedBy}
                        onChange={e => setEditRecDraft(prev => (prev ? { ...prev, postedBy: e.target.value } : prev))}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                    <span>
                      Variance:{' '}
                      <strong className={`font-mono ${editDiff < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                        {editDiff > 0 ? '+' : ''}
                        {editDiff} {d.unit}
                      </strong>
                    </span>
                    <span className={`font-semibold ${editDiff < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                      {editDiff < 0 ? `+${fmtCurr(editImpact)} COGS` : `-${fmtCurr(editImpact)} Saving`}
                    </span>
                  </div>
                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setEditRecDraft(null)}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg"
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
      )}

      {showTheftSection && (
      <>
      {openAudits.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Dual-Scale Dispatch Audit Cases ({openAudits.length} Pending)
              </h3>
            </div>
            <ExportButtons
              onExport={format =>
                downloadSpreadsheet(
                  'Dual_Scale_Pending_Audits',
                  'Pending Audits',
                  [
                    'Audit ID',
                    'Date',
                    'Source Ref',
                    'Party',
                    'Item',
                    'Qty Dispatched',
                    'Verified Pcs',
                    'Book Wt kg',
                    'Customer Scale kg',
                    'Variance kg',
                    'Status',
                    'Reason Code',
                    'Adjustment Target',
                    'Notes'
                  ],
                  filteredOpenAudits.map(a => [
                    a.id,
                    a.date,
                    a.sourceRef,
                    a.partyName,
                    a.itemName,
                    Number(a.qtyDispatched),
                    Number(a.verifiedQty ?? a.qtyDispatched),
                    Number(a.bookWeightKg),
                    Number(a.customerScaleWeightKg),
                    Number(a.varianceKg),
                    a.status,
                    a.reasonCode || '',
                    a.adjustmentTarget || '',
                    a.reviewerNotes || ''
                  ]),
                  format,
                  msg => showToast(msg, 'success')
                )
              }
            />
          </div>

          <FilterBar
            filterState={auditFilters}
            onChange={(f, v) => setAuditFilters(prev => ({ ...prev, [f]: v }))}
            onReset={() => setAuditFilters({ dateFrom: '', dateTo: '', status: 'All', party: 'All', search: '' })}
            showDates
            selects={[
              {
                field: 'party',
                label: 'Party / Customer',
                options: ['All', ...Array.from(new Set(openAudits.map(a => a.partyName).filter(Boolean)))]
              }
            ]}
            searchPlaceholder="Audit ID, sale ref, party, item, or notes..."
            totalCount={openAudits.length}
            filteredCount={filteredOpenAudits.length}
          />

          <div className="p-4">
            {filteredOpenAudits.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No pending audit cases match the selected date range or filters.
              </div>
            ) : (
              <div className="space-y-4">
                {filteredOpenAudits.map(a => {
                  const isAsm = Boolean(a.isAssembly && Array.isArray(a.assemblyComponents) && a.assemblyComponents.length > 0);
                  const expectedMissingPcs = a.unitWeightKg > 0 ? Math.abs(Math.round(a.varianceKg / a.unitWeightKg)) : 0;
                  const draft = getDraft(a);
                  const sale = state.sales.find(s => s.id === a.sourceRef);
                  const isReturn = sale?.entryType === 'Return';
                  const saleOwn = sale?.ownershipType || 'Party Material';

                  const verifiedBookWeight = isAsm && a.assemblyComponents
                    ? Number(
                        a.assemblyComponents
                          .reduce(
                            (sum, c) =>
                              sum +
                              Number(draft.componentVerifiedQtys[c.itemCode] ?? c.verifiedQty ?? c.qty) *
                                Number(c.unitWeightKg),
                            0
                          )
                          .toFixed(3)
                      )
                    : Number((Number(draft.verifiedQty) * Number(a.unitWeightKg)).toFixed(3));

                  const recalcVar = Number((Number(a.customerScaleWeightKg) - verifiedBookWeight).toFixed(3));
                  const rawAdjustmentKg = Number((isReturn ? recalcVar : -recalcVar).toFixed(3));
                  const neededAbsKg = Math.abs(rawAdjustmentKg);
                  const splitAllocatedAbs = Number(
                    draft.splitAllocations.reduce((s, r) => s + (Number(r.absQtyKg) || 0), 0).toFixed(3)
                  );
                  const splitRemainingAbs = Number((neededAbsKg - splitAllocatedAbs).toFixed(3));

                  const eligiblePools = kgRawPools.filter(
                    r => r.ownershipType === saleOwn && (saleOwn === 'Own Material' || r.partyName === a.partyName)
                  );
                  const poolChoices = eligiblePools.length > 0 ? eligiblePools : kgRawPools;

                  return (
                    <div key={a.id} className="bg-white rounded-xl border border-rose-300 shadow-sm overflow-hidden">
                      <div className="px-4 py-3 border-b bg-rose-50/70 border-rose-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-bold px-2 py-0.5 rounded bg-slate-800 text-white">{a.id}</span>
                          {isAsm && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold uppercase tracking-wide">
                              Assembly Set
                            </span>
                          )}
                          <span className="text-slate-700">
                            Source: <span className="font-mono font-semibold text-slatebrand-700">{a.sourceRef}</span>
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-500">{a.date}</span>
                          <span className="text-slate-400">·</span>
                          <span className="font-bold text-slate-900">
                            {a.partyName} — {a.itemName}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-rose-700">{a.status}</span>
                      </div>

                      <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                        <div className="lg:col-span-5 space-y-2">
                          <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs">
                            <div>
                              <div className="text-slate-500">Book Weight</div>
                              <div className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                                {fmtNum(a.bookWeightKg, 2)} kg
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {isAsm
                                  ? `${fmtNum(a.qtyDispatched)} sets collective`
                                  : `${fmtNum(a.qtyDispatched)} pcs × ${a.unitWeightKg}`}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-500">Customer Scale</div>
                              <div className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                                {fmtNum(a.customerScaleWeightKg, 2)} kg
                              </div>
                              <div className="text-[11px] text-slate-500">Governing weight</div>
                            </div>
                            <div>
                              <div className="text-slate-500">Variance</div>
                              <div
                                className={`font-mono tabular-nums font-bold mt-0.5 ${
                                  a.varianceKg < 0 ? 'text-rose-600' : 'text-emerald-600'
                                }`}
                              >
                                {a.varianceKg > 0 ? '+' : ''}
                                {fmtNum(a.varianceKg, 2)} kg
                              </div>
                              <div className="text-[11px] text-rose-700 font-medium">
                                {a.varianceKg < 0
                                  ? isAsm
                                    ? 'Short Weight'
                                    : `≈ ${expectedMissingPcs} pcs equiv.`
                                  : 'Surplus'}
                              </div>
                            </div>
                          </div>

                          {isAsm && a.assemblyComponents && (
                            <div className="bg-indigo-50/50 border border-indigo-200 rounded-lg p-2.5 text-[11px] text-indigo-950 space-y-1">
                              <div className="font-bold">Assembly Breakdown:</div>
                              {a.assemblyComponents.map(c => (
                                <div key={c.itemCode} className="flex justify-between font-mono tabular-nums">
                                  <span className="font-sans font-medium">{c.itemName}</span>
                                  <span>
                                    {fmtNum(c.qty)} pcs × {c.unitWeightKg} kg = {fmtNum(c.bookWeightKg, 2)} kg
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                          {isAsm && a.assemblyComponents ? (
                            <div className="sm:col-span-3 bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-slate-800">
                                  Physically Verified Piece Count (Per Component)
                                </span>
                                <span className="text-[11px] text-indigo-800 font-medium">
                                  Verified Book Wt: <strong className="font-mono">{fmtNum(verifiedBookWeight, 3)} kg</strong> ·
                                  Recalc Variance:{' '}
                                  <strong className="font-mono">
                                    {recalcVar > 0 ? '+' : ''}
                                    {fmtNum(recalcVar, 3)} kg
                                  </strong>
                                </span>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                {a.assemblyComponents.map(comp => {
                                  const cq = draft.componentVerifiedQtys[comp.itemCode] ?? comp.verifiedQty ?? comp.qty;
                                  return (
                                    <div key={comp.itemCode} className="bg-white p-2 rounded-lg border border-slate-200">
                                      <label className="block text-[11px] font-semibold text-slate-700 mb-1 truncate">
                                        {comp.itemName} (Book: {fmtNum(comp.qty)} pcs)
                                      </label>
                                      <NumericInput
                                        min={0}
                                        step="1"
                                        value={cq}
                                        onValueChange={v =>
                                          updateDraft(a, cur => {
                                            const nextMap = { ...cur.componentVerifiedQtys, [comp.itemCode]: v };
                                            return { ...cur, componentVerifiedQtys: nextMap };
                                          })
                                        }
                                        className="w-full px-2.5 py-1.5 font-mono tabular-nums border border-slate-300 rounded-md bg-white"
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ) : (
                            <>
                              <div>
                                <label className="block font-semibold text-slate-700 mb-1">
                                  Physically Verified Piece Count
                                </label>
                                <NumericInput
                                  min={0}
                                  step="1"
                                  value={draft.verifiedQty}
                                  onValueChange={v => setDraftField(a, 'verifiedQty', v)}
                                  className="w-full px-2.5 py-2 font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                                />
                                <p className="text-[10px] text-slate-500 mt-1">
                                  Book dispatch: {fmtNum(a.qtyDispatched)} pcs
                                </p>
                              </div>

                              <div className="sm:col-span-2 rounded-lg border border-indigo-200 bg-indigo-50 p-3">
                                <div className="font-semibold text-indigo-900">Audit Calculation</div>
                                <div className="text-[11px] text-indigo-800 mt-0.5">
                                  Verified count: <strong>{fmtNum(draft.verifiedQty)} pcs</strong> · Scale variance vs
                                  original book:{' '}
                                  <strong>
                                    {a.varianceKg > 0 ? '+' : ''}
                                    {fmtNum(a.varianceKg, 3)} kg
                                  </strong>{' '}
                                  · Recalculated variance after count:{' '}
                                  <strong>
                                    {recalcVar > 0 ? '+' : ''}
                                    {fmtNum(recalcVar, 3)} kg
                                  </strong>
                                </div>
                              </div>
                            </>
                          )}

                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Reason Code</label>
                            <select
                              value={draft.reasonCode}
                              onChange={e => setDraftField(a, 'reasonCode', e.target.value)}
                              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                            >
                              {[
                                'Suspected Theft / Short Dispatch',
                                'Excess Piece Weight',
                                'Minor Piece Weight Variance',
                                'Scale / Tare Calibration Error',
                                'Production Scrap / Rework',
                                'Incorrect Piece Count'
                              ].map(r => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block font-semibold text-slate-700 mb-1">
                              Inventory Adjustment Target
                            </label>
                            <select
                              value={draft.adjustmentTarget}
                              onChange={e => setDraftField(a, 'adjustmentTarget', e.target.value)}
                              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                            >
                              <option value="Hold - Do Not Adjust">Hold - Do Not Adjust</option>
                              <option value="Raw Material Inventory Adjustment">
                                {rawAdjustmentKg > 0
                                  ? `Raw Material Inventory (+${fmtNum(rawAdjustmentKg, 3)} kg Positive Adjustment)`
                                  : rawAdjustmentKg < 0
                                    ? `Raw Material Inventory (${fmtNum(rawAdjustmentKg, 3)} kg Negative Adjustment)`
                                    : 'Raw Material Inventory (0.000 kg — No Variance)'}
                              </option>
                            </select>
                          </div>

                          {draft.adjustmentTarget === 'Raw Material Inventory Adjustment' && recalcVar !== 0 && (
                            <div className="sm:col-span-3 rounded-lg border border-amber-300 bg-amber-50/70 p-3 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <div className="font-bold text-amber-950">
                                    Where to Adjust Variance ({rawAdjustmentKg > 0 ? '+' : ''}
                                    {fmtNum(rawAdjustmentKg, 3)} kg{' '}
                                    {rawAdjustmentKg > 0 ? 'Add to RM' : 'Deduct from RM'})
                                  </div>
                                  <div className="text-[11px] text-amber-900">
                                    {isAsm
                                      ? 'Choose whether to post the full variance to one component/raw-material pool or split it across components.'
                                      : 'Choose the Raw Material pool to receive this weight adjustment.'}
                                  </div>
                                </div>

                                {isAsm && (
                                  <div className="inline-flex rounded-lg bg-amber-200/60 p-0.5 text-[11px] font-semibold">
                                    <button
                                      type="button"
                                      onClick={() => setDraftField(a, 'allocationMode', 'single_pool')}
                                      className={`px-2.5 py-1 rounded-md transition ${
                                        draft.allocationMode === 'single_pool'
                                          ? 'bg-white text-amber-950 shadow-2xs'
                                          : 'text-amber-900 hover:text-amber-950'
                                      }`}
                                    >
                                      100% to One Pool
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateDraft(a, cur => ({
                                          ...cur,
                                          allocationMode: 'split_pools',
                                          splitAllocations: buildSplitAllocations(
                                            a,
                                            cur.componentVerifiedQtys,
                                            neededAbsKg,
                                            cur.splitAllocations
                                          )
                                        }))
                                      }
                                      className={`px-2.5 py-1 rounded-md transition ${
                                        draft.allocationMode === 'split_pools'
                                          ? 'bg-white text-amber-950 shadow-2xs'
                                          : 'text-amber-900 hover:text-amber-950'
                                      }`}
                                    >
                                      Split Across Components
                                    </button>
                                  </div>
                                )}
                              </div>

                              {!isAsm || draft.allocationMode === 'single_pool' ? (
                                <div className={`grid grid-cols-1 ${isAsm ? 'sm:grid-cols-2' : ''} gap-2.5`}>
                                  {isAsm && a.assemblyComponents && (
                                    <div>
                                      <label className="block text-[11px] font-semibold text-amber-950 mb-1">
                                        Attribute Variance To Component
                                      </label>
                                      <select
                                        value={draft.targetItemCode}
                                        onChange={e => {
                                          const code = e.target.value;
                                          const matchedPoolId = findDefaultPoolForAuditItem(code, a.partyName, saleOwn);
                                          updateDraft(a, cur => ({
                                            ...cur,
                                            targetItemCode: code,
                                            targetMaterialId: matchedPoolId || cur.targetMaterialId
                                          }));
                                        }}
                                        className="w-full px-2.5 py-1.5 text-xs border border-amber-300 rounded-lg bg-white"
                                      >
                                        {a.assemblyComponents.map(c => (
                                          <option key={c.itemCode} value={c.itemCode}>
                                            {c.itemCode} — {c.itemName} (Weight review flag)
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  )}
                                  <div>
                                    <label className="block text-[11px] font-semibold text-amber-950 mb-1">
                                      Target Raw Material Pool (KG)
                                    </label>
                                    <select
                                      value={draft.targetMaterialId}
                                      onChange={e => setDraftField(a, 'targetMaterialId', e.target.value)}
                                      className="w-full px-2.5 py-1.5 text-xs border border-amber-300 rounded-lg bg-white"
                                    >
                                      {poolChoices.length === 0 && <option value="">-- No KG Raw Material Pool --</option>}
                                      {poolChoices.map(r => (
                                        <option key={r.id} value={r.id}>
                                          {r.name} ({r.ownershipType} · {r.partyName}) — Avail: {fmtNum(r.qty, 2)} kg
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </div>
                              ) : (
                                <div className="space-y-2">
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                    <span className="font-medium text-amber-950">
                                      Needed: <strong className="font-mono">{fmtNum(neededAbsKg, 3)} kg</strong> ·
                                      Allocated: <strong className="font-mono">{fmtNum(splitAllocatedAbs, 3)} kg</strong> ·{' '}
                                      <span
                                        className={`font-bold ${
                                          Math.abs(splitRemainingAbs) <= 0.015 ? 'text-emerald-700' : 'text-rose-700'
                                        }`}
                                      >
                                        Remaining: {fmtNum(splitRemainingAbs, 3)} kg
                                      </span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateDraft(a, cur => ({
                                          ...cur,
                                          splitAllocations: buildSplitAllocations(
                                            a,
                                            cur.componentVerifiedQtys,
                                            neededAbsKg,
                                            cur.splitAllocations
                                          )
                                        }))
                                      }
                                      className="px-2.5 py-1 text-[11px] font-semibold text-amber-950 bg-white hover:bg-amber-100 border border-amber-300 rounded-md"
                                    >
                                      Auto-Split by Weight
                                    </button>
                                  </div>

                                  {draft.splitAllocations.map((sp, idx) => (
                                    <div
                                      key={sp.itemCode}
                                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white p-2 rounded-lg border border-amber-200"
                                    >
                                      <div className="sm:col-span-3 font-semibold text-slate-800 truncate">
                                        {sp.itemName}
                                      </div>
                                      <div className="sm:col-span-6">
                                        <select
                                          value={sp.materialId}
                                          onChange={e =>
                                            updateDraft(a, cur => ({
                                              ...cur,
                                              splitAllocations: cur.splitAllocations.map((row, i) =>
                                                i === idx ? { ...row, materialId: e.target.value } : row
                                              )
                                            }))
                                          }
                                          className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                                        >
                                          {poolChoices.map(r => (
                                            <option key={r.id} value={r.id}>
                                              {r.name} ({r.partyName} · {fmtNum(r.qty, 1)} kg)
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                      <div className="sm:col-span-3 flex items-center gap-1">
                                        <span className="font-mono font-bold text-slate-600">
                                          {rawAdjustmentKg < 0 ? '-' : '+'}
                                        </span>
                                        <NumericInput
                                          min={0}
                                          step="0.001"
                                          value={sp.absQtyKg}
                                          onValueChange={val =>
                                            updateDraft(a, cur => ({
                                              ...cur,
                                              splitAllocations: cur.splitAllocations.map((row, i) =>
                                                i === idx ? { ...row, absQtyKg: val } : row
                                              )
                                            }))
                                          }
                                          className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-300 rounded-md bg-white"
                                        />
                                        <span className="text-[11px] text-slate-500">kg</span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          <div className="sm:col-span-2">
                            <input
                              type="text"
                              value={draft.reviewerNotes}
                              onChange={e => setDraftField(a, 'reviewerNotes', e.target.value)}
                              placeholder="Investigation remarks..."
                              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                            />
                          </div>

                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleResolveAudit(a.id, 'Rejected')}
                              className="px-3 py-1.5 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg border border-slate-300 whitespace-nowrap"
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              onClick={() => handleResolveAudit(a.id, 'Approved')}
                              className="px-3.5 py-1.5 font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs whitespace-nowrap"
                            >
                              Approve &amp; Post
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {selectedPostedAudit && (() => {
        const a = selectedPostedAudit;
        const isAsm = Boolean(a.isAssembly && Array.isArray(a.assemblyComponents) && a.assemblyComponents.length > 0);
        const expectedMissingPcs = a.unitWeightKg > 0 ? Math.abs(Math.round(a.varianceKg / a.unitWeightKg)) : 0;
        const verifiedCount = Number(a.verifiedQty ?? a.qtyDispatched);
        const verifiedBookWt =
          a.verifiedBookWeightKg ??
          (isAsm && a.assemblyComponents
            ? Number(
                a.assemblyComponents
                  .reduce((s, c) => s + Number(c.verifiedQty ?? c.qty) * Number(c.unitWeightKg), 0)
                  .toFixed(3)
              )
            : Number((verifiedCount * Number(a.unitWeightKg)).toFixed(3)));
        const recalcVar = Number((Number(a.customerScaleWeightKg) - Number(verifiedBookWt)).toFixed(3));
        return (
          <div ref={auditPanelRef} className="bg-white rounded-xl border border-amber-300 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-amber-200 bg-amber-50 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-amber-950">
                  Dual-Scale Dispatch Audit Case — {a.id}
                </h3>
                <p className="text-xs text-amber-900">
                  Posted audit record opened from the bottom register.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPostedAuditId(null)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>
            <div className="p-4">
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 border-b bg-slate-50 border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold px-2 py-0.5 rounded bg-slate-800 text-white">{a.id}</span>
                    {isAsm && (
                      <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold uppercase tracking-wide">
                        Assembly Set
                      </span>
                    )}
                    <span className="text-slate-700">
                      Source: <span className="font-mono font-semibold text-slatebrand-700">{a.sourceRef}</span>
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500">{a.date}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-bold text-slate-900">
                      {a.partyName} — {a.itemName}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-bold ${
                      a.status === 'Approved' ? 'text-emerald-700' : 'text-slate-600'
                    }`}
                  >
                    {a.status}
                  </span>
                </div>

                <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                  <div className="lg:col-span-5 grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs">
                    <div>
                      <div className="text-slate-500">Book Weight</div>
                      <div className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                        {fmtNum(a.bookWeightKg, 2)} kg
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {isAsm ? `${fmtNum(a.qtyDispatched)} sets collective` : `${fmtNum(a.qtyDispatched)} pcs × ${a.unitWeightKg}`}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Customer Scale</div>
                      <div className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                        {fmtNum(a.customerScaleWeightKg, 2)} kg
                      </div>
                      <div className="text-[11px] text-slate-500">Governing weight</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Variance</div>
                      <div
                        className={`font-mono tabular-nums font-bold mt-0.5 ${
                          a.varianceKg < 0 ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {a.varianceKg > 0 ? '+' : ''}
                        {fmtNum(a.varianceKg, 2)} kg
                      </div>
                      <div className="text-[11px] text-rose-700 font-medium">
                        {a.varianceKg < 0 ? (isAsm ? 'Short Weight' : `≈ ${expectedMissingPcs} pcs equiv.`) : 'Surplus'}
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Physically Verified Count</label>
                      <input
                        type="text"
                        value={
                          isAsm && a.assemblyComponents
                            ? a.assemblyComponents.map(c => `${c.verifiedQty ?? c.qty} ${c.itemName}`).join(' + ')
                            : fmtNum(verifiedCount)
                        }
                        disabled
                        className="w-full px-2.5 py-2 font-mono tabular-nums border border-slate-300 rounded-lg bg-slate-100"
                      />
                      <p className="text-[10px] text-slate-500 mt-1">
                        Book dispatch: {fmtNum(a.qtyDispatched)} {isAsm ? 'sets' : 'pcs'}
                      </p>
                    </div>

                    <div className="sm:col-span-2 rounded-lg border border-indigo-200 bg-indigo-50 p-3">
                      <div className="font-semibold text-indigo-900">Audit Calculation</div>
                      <div className="text-[11px] text-indigo-800 mt-0.5">
                        Verified book wt: <strong>{fmtNum(verifiedBookWt, 3)} kg</strong> · Scale variance vs original book:{' '}
                        <strong>
                          {a.varianceKg > 0 ? '+' : ''}
                          {fmtNum(a.varianceKg, 3)} kg
                        </strong>{' '}
                        · Recalculated variance:{' '}
                        <strong>
                          {recalcVar > 0 ? '+' : ''}
                          {fmtNum(recalcVar, 3)} kg
                        </strong>
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Reason Code</label>
                      <input
                        type="text"
                        value={a.reasonCode || ''}
                        disabled
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-slate-100"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">Inventory Adjustment Target</label>
                      <input
                        type="text"
                        value={a.adjustmentTarget || ''}
                        disabled
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-slate-100"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        value={a.reviewerNotes || ''}
                        disabled
                        placeholder="Investigation remarks..."
                        className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-slate-100"
                      />
                    </div>

                    <div className="flex items-center justify-end">
                      <div className="text-right space-y-1">
                        <div className="text-[11px] font-medium text-slate-500">Posted: {getAdjustmentPoolName(a)}</div>
                        <div className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                          {a.postingEffect || 'No posting detail recorded'}
                        </div>
                        {onOpenMaterialLedger && Number(a.adjustmentQtyKg) !== 0 && (
                          <div className="flex flex-wrap justify-end gap-1.5 pt-1">
                            {(Array.isArray(a.adjustmentAllocations) && a.adjustmentAllocations.length > 0
                              ? a.adjustmentAllocations
                              : a.adjustmentMaterialId
                                ? [
                                    {
                                      materialId: a.adjustmentMaterialId,
                                      materialName:
                                        state.rawMaterials.find(r => r.id === a.adjustmentMaterialId)?.name ||
                                        'Material Pool'
                                    }
                                  ]
                                : []
                            )
                              .filter((item, idx, arr) => arr.findIndex(x => x.materialId === item.materialId) === idx)
                              .map(al => (
                                <button
                                  key={al.materialId}
                                  type="button"
                                  onClick={() => onOpenMaterialLedger(al.materialId)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slatebrand-700 bg-slatebrand-50 hover:bg-slatebrand-100 border border-slatebrand-200 rounded-lg"
                                >
                                  <BookOpen className="w-3 h-3" />
                                  <span>Open {al.materialName} Ledger →</span>
                                </button>
                              ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Posted Audit &amp; Inventory Adjustment Entries ({postedAudits.length})
            </h3>
            <p className="text-xs text-slate-500">
              All posted sale audits and raw-material adjustments. Click any entry to open its Dual-Scale Dispatch Audit
              Case.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {filteredPostedEntries.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
                <span className="text-emerald-700 font-semibold">+{fmtNum(totalPositiveAdjKg, 3)} kg</span>
                <span className="text-rose-700 font-semibold">-{fmtNum(totalNegativeAdjKg, 3)} kg</span>
                <span className="text-slate-700 font-bold">
                  Net: {netAdjKg > 0 ? '+' : ''}
                  {fmtNum(netAdjKg, 3)} kg
                </span>
              </div>
            )}
            <ExportButtons
              onExport={format =>
                downloadSpreadsheet(
                  'Audit_Inventory_Adjustments',
                  'Audit Adjustments',
                  [
                    'Audit ID',
                    'Date',
                    'Posted At',
                    'Sale Ref',
                    'Party',
                    'Item',
                    'Status',
                    'Verified Pcs',
                    'Raw Material Pool',
                    'Direction',
                    'Adjustment kg',
                    'Reason Code',
                    'Posting Effect',
                    'Remarks'
                  ],
                  filteredPostedEntries.map(a => [
                    a.id,
                    a.date,
                    a.adjustmentPostedAt ? a.adjustmentPostedAt.slice(0, 16).replace('T', ' ') : a.date,
                    a.sourceRef,
                    a.partyName,
                    a.itemName,
                    a.status,
                    Number(a.verifiedQty ?? a.qtyDispatched),
                    getAdjustmentPoolName(a),
                    Number(a.adjustmentQtyKg) > 0
                      ? 'Positive (+)'
                      : Number(a.adjustmentQtyKg) < 0
                        ? 'Negative (-)'
                        : 'No Adjustment',
                    Number(a.adjustmentQtyKg),
                    a.reasonCode || '',
                    a.postingEffect || '',
                    a.reviewerNotes || ''
                  ]),
                  format,
                  msg => showToast(msg, 'success')
                )
              }
            />
          </div>
        </div>

        <FilterBar
          filterState={adjFilters}
          onChange={(f, v) => setAdjFilters(prev => ({ ...prev, [f]: v }))}
          onReset={() => setAdjFilters({ dateFrom: '', dateTo: '', direction: 'All', party: 'All', search: '' })}
          showDates
          selects={[
            {
              field: 'direction',
              label: 'Adjustment Type',
              options: ['All', 'Positive (+)', 'Negative (-)', 'No Adjustment (0 kg)']
            },
            {
              field: 'party',
              label: 'Party / Customer',
              options: ['All', ...Array.from(new Set(postedAudits.map(a => a.partyName).filter(Boolean)))]
            }
          ]}
          searchPlaceholder="Audit ID, sale ref, material pool, item, or effect..."
          totalCount={postedAudits.length}
          filteredCount={filteredPostedEntries.length}
        />

        {postedAudits.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No posted audit entries yet. Approve or reject pending sale audits above to see posted entries here.
          </div>
        ) : filteredPostedEntries.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No posted audit entries match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Audit ID / Date</th>
                  <th className="px-4 py-2.5 font-semibold">Sale Ref</th>
                  <th className="px-4 py-2.5 font-semibold">Party &amp; Item</th>
                  <th className="px-4 py-2.5 font-semibold">Raw Material Pool</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Verified Pcs</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Adjustment (kg)</th>
                  <th className="px-4 py-2.5 font-semibold">Status &amp; Effect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPostedEntries.map(a => {
                  const adjKg = Number(a.adjustmentQtyKg) || 0;
                  const isPos = adjKg > 0;
                  const isNeg = adjKg < 0;
                  const isSelected = selectedPostedAuditId === a.id;
                  return (
                    <tr
                      key={a.id}
                      onClick={() => handleOpenPostedAudit(a.id)}
                      className={`cursor-pointer transition ${
                        isSelected ? 'bg-amber-50/90' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-4 py-2.5">
                        <div className="font-mono font-bold text-slatebrand-700 underline decoration-dotted">
                          {a.id}
                        </div>
                        <div className="text-[11px] text-slate-500">{a.date}</div>
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-800">{a.sourceRef}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">{a.itemName}</div>
                        <div className="text-[11px] text-slate-500">{a.partyName}</div>
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-800">
                        {onOpenMaterialLedger && Number(a.adjustmentQtyKg) !== 0 ? (
                          Array.isArray(a.adjustmentAllocations) && a.adjustmentAllocations.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {a.adjustmentAllocations.map((al, idx) => (
                                <button
                                  key={`${al.materialId}-${idx}`}
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    onOpenMaterialLedger(al.materialId);
                                  }}
                                  title={`Open ${al.materialName} Stock Ledger`}
                                  className="inline-flex items-center gap-1 text-slatebrand-700 hover:underline font-semibold text-left"
                                >
                                  <span>
                                    {al.materialName}
                                    {a.adjustmentAllocations!.length > 1
                                      ? ` (${al.adjustmentQtyKg > 0 ? '+' : ''}${fmtNum(al.adjustmentQtyKg, 2)} kg)`
                                      : ''}
                                  </span>
                                  <BookOpen className="w-3 h-3 opacity-65 shrink-0" />
                                </button>
                              ))}
                            </div>
                          ) : a.adjustmentMaterialId ? (
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                onOpenMaterialLedger(a.adjustmentMaterialId!);
                              }}
                              title="Open Material Stock Ledger"
                              className="inline-flex items-center gap-1 text-slatebrand-700 hover:underline font-semibold text-left"
                            >
                              <span>{getAdjustmentPoolName(a)}</span>
                              <BookOpen className="w-3 h-3 opacity-65 shrink-0" />
                            </button>
                          ) : (
                            getAdjustmentPoolName(a)
                          )
                        ) : (
                          getAdjustmentPoolName(a)
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {fmtNum(a.verifiedQty ?? a.qtyDispatched)} pcs
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums font-bold ${
                          isPos ? 'text-emerald-700' : isNeg ? 'text-rose-700' : 'text-slate-600'
                        }`}
                      >
                        {isPos ? '+' : ''}
                        {fmtNum(adjKg, 3)} kg
                        <div className="text-[10px] font-semibold uppercase tracking-wide">
                          {isPos ? 'Positive Add' : isNeg ? 'Negative Deduct' : 'No Adjustment'}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        <div className="font-medium text-slate-800">
                          <span className={a.status === 'Approved' ? 'text-emerald-700 font-semibold' : 'text-slate-700 font-semibold'}>
                            {a.status}
                          </span>
                          {' · '}
                          {a.postingEffect || a.adjustmentTarget}
                        </div>
                        {a.reviewerNotes && <div className="text-[11px] text-slate-500 mt-0.5">{a.reviewerNotes}</div>}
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
      )}
    </div>
  );
};
