import { computeFinancials } from '../erp/engine';
import type { ERPState } from '../erp/types';

export interface SheetTabMeta {
  sheetId: number;
  title: string;
  rowCount?: number;
  columnCount?: number;
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  sheets: SheetTabMeta[];
}

export interface BackupSheetPayload {
  title: string;
  rows: Array<Array<string | number>>;
}

export class SheetsAuthError extends Error {
  constructor(message = 'Your Google Sheets session expired. Please reconnect your Google account.') {
    super(message);
    this.name = 'SheetsAuthError';
  }
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = String(input || '').trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match?.[1]) return match[1];
  if (/^[a-zA-Z0-9-_]{12,}$/.test(trimmed)) return trimmed;
  return '';
}

export function safeSpreadsheetUrl(spreadsheetId: string): string {
  const clean = extractSpreadsheetId(spreadsheetId);
  return clean ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(clean)}/edit` : '#';
}

function escapeSheetTitleForRange(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

export function buildERPBackupSheets(state: ERPState, userEmail: string): BackupSheetPayload[] {
  const fin = computeFinancials(state);
  const generatedAt = new Date().toISOString().replace('T', ' ').slice(0, 19);

  return [
    {
      title: 'Summary',
      rows: [
        ['FoundryCast ERP — Dual Backup Snapshot', ''],
        ['Backup Timestamp (UTC)', generatedAt],
        ['Account Email', userEmail || 'Signed-in User'],
        ['Workspace Mode', state.isBlankInitialized ? 'Blank / Live Custom' : 'Standard / Active'],
        ['', ''],
        ['Financial Overview', 'Amount (Rs.)'],
        ['Total Cash & Bank Balance', Math.round(fin.totalCashBank)],
        ['Total Customer Receivables', Math.round(fin.totalReceivables)],
        ['Total Vendor Payables', Math.round(fin.totalPayables)],
        ['Total Sales Revenue', Math.round(fin.totalRevenue)],
        [
          'Total Operating Expenses',
          Math.round(fin.factoryOverheadTotal + fin.sellingExpenseTotal + fin.adminExpenseTotal),
        ],
        ['Total Payroll Paid', Math.round(fin.directLaborTotal)],
        ['Estimated Net Profit', Math.round(fin.netProfit)],
        ['', ''],
        ['Module Record Counts', 'Count'],
        ['Production Batches', state.productions.length],
        ['Consumable Allocations', (state.consumableAllocations || []).length],
        ['Sales & Returns', state.sales.length],
        ['Purchases', state.purchases.length],
        ['Raw Material Pools', state.rawMaterials.length],
        ['Finished Goods Lots', state.finishedGoods.length],
        ['Expenses', state.expenses.length],
        ['Payroll Entries', state.payrolls.length],
        ['Receipts', state.receipts.length],
        ['Payments', state.payments.length],
        ['Audit Cases', state.audits.length],
        ['Stock Reconciliations', state.reconciliations.length],
        ['Adjustments & Deletions', (state.adjustments || []).length],
        ['Customers', state.customers.length],
        ['Vendors', state.vendors.length],
        ['Accounts', state.accounts.length],
        ['Items', state.items.length],
        ['Employees', state.employees.length],
        ['Assets', (state.assets || []).length],
        ['Materials & Standards', state.standards.length],
      ],
    },
    {
      title: 'Production',
      rows: [
        [
          'Batch ID',
          'Date',
          'Ownership',
          'Party',
          'Item Code',
          'Item Name',
          'Qty Produced',
          'Unit Weight (kg)',
          'Raw Material',
          'Raw Used (kg)',
          'Finished Weight (kg)',
          'Wastage (kg)',
          'Wastage (%)',
          'Furnace Oil (Ltr)',
          'Lube Oil (Ltr)',
          'Crucible Used (Pcs)',
          'Machine',
          'Operator',
          'Notes',
        ],
        ...state.productions.map(p => [
          p.id,
          p.date,
          p.ownershipType,
          p.partyName,
          p.itemCode,
          p.itemName,
          p.qtyProduced,
          p.unitWeightKg,
          p.rawMaterialName,
          p.rawUsedKg,
          p.finishedWeightKg,
          p.wastageKg,
          p.wastagePct,
          p.furnaceOilUsed,
          p.lubeOilUsed,
          p.crucibleUsedPcs,
          p.machine,
          p.operatorName,
          p.notes,
        ]),
      ],
    },
    {
      title: 'Consumable Allocations',
      rows: [
        [
          'Allocation ID',
          'Entry Date',
          'Period From',
          'Period To',
          'Pool ID',
          'Consumable Name',
          'Qty Consumed',
          'Unit',
          'Unit Rate (Rs.)',
          'Total Cost (Rs.)',
          'Standard Filter',
          'Allocation Basis',
          'Total Basis Weight (kg)',
          'Actual Rate (/kg)',
          'Std Target (/kg)',
          'Efficiency Variance (%)',
          'Batches Allocated',
          'Notes',
        ],
        ...(state.consumableAllocations || []).map(a => [
          a.id,
          a.entryDate,
          a.periodFrom,
          a.periodTo,
          a.poolId,
          a.poolName,
          a.qtyConsumed,
          a.unit,
          a.unitRate,
          a.totalCost,
          a.standardIdFilter,
          a.allocationBasis,
          a.totalBasisWeightKg,
          a.actualRatePerKg,
          a.stdTargetPerKg ?? '',
          a.efficiencyVariancePct ?? '',
          (a.batchAllocations || []).length,
          a.notes,
        ]),
      ],
    },
    {
      title: 'Sales',
      rows: [
        [
          'Sale ID',
          'Date',
          'Type',
          'Mode',
          'Ownership',
          'Customer',
          'Item Code',
          'Job-Work ID',
          'Item Name',
          'Qty',
          'Book Weight (kg)',
          'Our Scale (kg)',
          'Customer Scale (kg)',
          'Variance (kg)',
          'Audit Status',
          'Rate Basis',
          'Rate',
          'Total Amount (Rs.)',
          'Payment Mode',
          'Notes',
        ],
        ...state.sales.map(s => [
          s.id,
          s.date,
          s.entryType,
          s.saleMode,
          s.ownershipType,
          s.customerName,
          s.itemCode,
          s.jobWorkId || '',
          s.itemName,
          s.qty,
          s.bookWeightKg,
          s.ourScaleWeightKg,
          s.customerScaleWeightKg,
          s.varianceKg,
          s.auditStatus,
          s.rateBasis,
          s.rate,
          s.totalAmount,
          s.paymentMode || '',
          s.notes,
        ]),
      ],
    },
    {
      title: 'Purchases',
      rows: [
        [
          'Purchase ID',
          'Date',
          'Ownership',
          'Category',
          'Vendor / Party',
          'Material Name',
          'Qty',
          'Unit',
          'Rate',
          'Total Amount (Rs.)',
          'Payment Status',
          'Account ID',
          'Notes',
        ],
        ...state.purchases.map(p => [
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
          p.accountId,
          p.notes,
        ]),
      ],
    },
    {
      title: 'Raw Materials',
      rows: [
        ['Pool ID', 'Name', 'Category', 'Ownership', 'Party', 'Qty', 'Unit', 'Avg Rate (Rs.)'],
        ...state.rawMaterials.map(r => [
          r.id,
          r.name,
          r.category,
          r.ownershipType,
          r.partyName,
          r.qty,
          r.unit,
          r.avgRate,
        ]),
      ],
    },
    {
      title: 'Finished Goods',
      rows: [
        ['Lot ID', 'Item Code', 'Item Name', 'Ownership', 'Party', 'Qty', 'Unit Weight (kg)'],
        ...state.finishedGoods.map(f => [
          f.id,
          f.itemCode,
          f.itemName,
          f.ownershipType,
          f.partyName,
          f.qty,
          f.unitWeightKg,
        ]),
      ],
    },
    {
      title: 'Expenses',
      rows: [
        [
          'Expense ID',
          'Date',
          'Expense Type',
          'Allocated to Production',
          'Category',
          'Description',
          'Allocation Type',
          'Period From',
          'Period To',
          'Basis',
          'Cost Center / Machine',
          'Consumable Pool',
          'Consumable Qty',
          'Consumable Unit',
          'Amount (Rs.)',
          'Account ID',
        ],
        ...state.expenses.map(ex => [
          ex.id,
          ex.date,
          ex.expenseType || 'General',
          ex.isAllocatedToProduction ? 'Yes' : 'No',
          ex.category,
          ex.description,
          ex.allocationType,
          ex.periodFrom || '',
          ex.periodTo || '',
          ex.allocationBasis || '',
          ex.machineSection,
          ex.consumablePoolName || '',
          ex.consumableQty ?? '',
          ex.consumableUnit || '',
          ex.amount,
          ex.accountId,
        ]),
      ],
    },
    {
      title: 'Payroll',
      rows: [
        [
          'Payroll ID',
          'Date',
          'Employee ID',
          'Employee Name',
          'Machine',
          'Wage Type',
          'Batch Ref',
          'Item Name',
          'Qty / Days',
          'Rate',
          'Gross Wages',
          'Advance Deduction',
          'Net Payable',
          'Status',
          'Account ID',
        ],
        ...state.payrolls.map(p => [
          p.id,
          p.date,
          p.employeeId,
          p.employeeName,
          p.machine,
          p.wageType,
          p.batchRef,
          p.itemName || '',
          p.qtyOrDays,
          p.rate,
          p.grossWages,
          p.advanceDeduction,
          p.netPayable,
          p.paymentStatus,
          p.accountId,
        ]),
      ],
    },
    {
      title: 'Receipts',
      rows: [
        ['Receipt ID', 'Date', 'Customer', 'Amount (Rs.)', 'Account ID', 'Mode', 'Reference', 'Notes'],
        ...state.receipts.map(r => [r.id, r.date, r.customerName, r.amount, r.accountId, r.mode, r.reference, r.notes]),
      ],
    },
    {
      title: 'Payments',
      rows: [
        ['Payment ID', 'Date', 'Vendor', 'Amount (Rs.)', 'Account ID', 'Mode', 'Reference', 'Notes'],
        ...state.payments.map(p => [p.id, p.date, p.vendorName, p.amount, p.accountId, p.mode, p.reference, p.notes]),
      ],
    },
    {
      title: 'Adjustments & Deletions',
      rows: [
        [
          'Adjustment ID',
          'Date',
          'Timestamp',
          'Entry Kind',
          'Module',
          'Target Ref',
          'Target Label',
          'Direction',
          'Qty Delta',
          'Unit',
          'Amount Delta (Rs.)',
          'Reason',
          'Snapshot Summary',
          'Posted By',
        ],
        ...(state.adjustments || []).map(a => [
          a.id,
          a.date,
          a.timestamp,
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
          a.postedBy,
        ]),
      ],
    },
    {
      title: 'Audit Cases',
      rows: [
        [
          'Audit ID',
          'Date',
          'Source Ref',
          'Party',
          'Item Name',
          'Qty Dispatched',
          'Book Weight (kg)',
          'Customer Scale (kg)',
          'Variance (kg)',
          'Verified Qty',
          'Verified Variance (kg)',
          'Reason Code',
          'Adjustment Target',
          'Adjustment Qty (kg)',
          'Status',
          'Posting Effect',
          'Reviewer Notes',
        ],
        ...state.audits.map(a => [
          a.id,
          a.date,
          a.sourceRef,
          a.partyName,
          a.itemName,
          a.qtyDispatched,
          a.bookWeightKg,
          a.customerScaleWeightKg,
          a.varianceKg,
          a.verifiedQty ?? '',
          a.verifiedWeightVarianceKg ?? '',
          a.reasonCode,
          a.adjustmentTarget,
          a.adjustmentQtyKg,
          a.status,
          a.postingEffect || '',
          a.reviewerNotes,
        ]),
      ],
    },
    {
      title: 'Reconciliations',
      rows: [
        [
          'Rec ID',
          'Date',
          'Material',
          'Unit',
          'Book Stock',
          'Physical Stock',
          'Variance Qty',
          'Rate',
          'Variance Value (Rs.)',
          'Reason',
          'Posted By',
        ],
        ...state.reconciliations.map(r => [
          r.id,
          r.date,
          r.materialName,
          r.unit,
          r.bookStock,
          r.physicalStock,
          r.varianceQty,
          r.rate,
          r.varianceValue,
          r.reason,
          r.postedBy,
        ]),
      ],
    },
    {
      title: 'Customers',
      rows: [
        ['Customer ID', 'Name', 'Phone', 'City', 'Opening Balance (Rs.)'],
        ...state.customers.map(c => [c.id, c.name, c.phone, c.city, c.openingBalance]),
      ],
    },
    {
      title: 'Vendors',
      rows: [
        ['Vendor ID', 'Name', 'Category', 'Phone', 'Opening Balance (Rs.)'],
        ...state.vendors.map(v => [v.id, v.name, v.category, v.phone, v.openingBalance]),
      ],
    },
    {
      title: 'Accounts',
      rows: [
        ['Account ID', 'Account Name', 'Type', 'Account No.', 'Opening Balance (Rs.)'],
        ...state.accounts.map(a => [a.id, a.name, a.type, a.accountNo, a.openingBalance]),
      ],
    },
    {
      title: 'Items',
      rows: [
        [
          'Item Code',
          'Job-Work ID',
          'Item Name',
          'Category',
          'Unit Weight (kg)',
          'Ownership',
          'Party',
          'Linked Raw Material',
          'Job Rate',
          'Own Rate',
          'Assigned Machine',
          'Assigned Employee',
        ],
        ...state.items.map(it => [
          it.code,
          it.jobWorkId,
          it.name,
          it.category,
          it.unitWeightKg,
          it.ownershipType,
          it.partyName,
          it.linkedRawMaterial,
          it.defaultJobRate,
          it.defaultOwnRate,
          it.assignedMachine || '',
          it.assignedEmployeeName || '',
        ]),
      ],
    },
    {
      title: 'Employees',
      rows: [
        ['Employee ID', 'Name', 'Role', 'Machine', 'Wage Type', 'Default Rate', 'Loan Balance (Rs.)'],
        ...state.employees.map(e => [e.id, e.name, e.role, e.machine, e.wageType, e.defaultRate, e.loanBalance]),
      ],
    },
    {
      title: 'Assets',
      rows: [
        ['Asset ID', 'Name', 'Category', 'Serial / Tag', 'Location', 'Purchase Date', 'Value (Rs.)', 'Status', 'Notes'],
        ...(state.assets || []).map(a => [
          a.id,
          a.name,
          a.category,
          a.serialOrCode,
          a.locationSection,
          a.purchaseDate,
          a.purchaseValue,
          a.status,
          a.notes || '',
        ]),
      ],
    },
    {
      title: 'Standards',
      rows: [
        [
          'Standard ID',
          'Material',
          'Process Type',
          'Default',
          'Batch Basis (kg)',
          'Wastage (%)',
          'Furnace Oil (Ltr)',
          'Lube Oil (Ltr)',
          'Crucible Life (kg)',
          'Notes',
        ],
        ...state.standards.map(s => [
          s.id,
          s.material,
          s.processType,
          s.isDefault ? 'Yes' : 'No',
          s.batchBasisKg,
          s.wastagePct,
          s.furnaceOilLtr,
          s.lubeOilLtr,
          s.crucibleLifeKg,
          s.notes,
        ]),
      ],
    },
  ];
}

async function sheetsApiFetch(accessToken: string, url: string, init: RequestInit = {}) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new SheetsAuthError();
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg =
      typeof errBody?.error?.message === 'string'
        ? errBody.error.message
        : `Google Sheets request failed (${res.status})`;
    if (res.status === 403 && /insufficient|permission|scope/i.test(msg)) {
      throw new SheetsAuthError('Google Sheets permission is needed. Please reconnect your Google account.');
    }
    throw new Error(msg);
  }

  return res.json();
}

export async function fetchSpreadsheetMeta(accessToken: string, spreadsheetId: string): Promise<SpreadsheetMeta> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) {
    throw new Error('Please enter a valid Google Sheet URL or ID.');
  }
  const data = await sheetsApiFetch(
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}?fields=properties.title,sheets.properties(sheetId,title,gridProperties)`,
  );

  return {
    spreadsheetId: cleanId,
    title: data?.properties?.title || 'Google Spreadsheet',
    sheets: Array.isArray(data?.sheets)
      ? data.sheets.map((s: any) => ({
          sheetId: Number(s?.properties?.sheetId) || 0,
          title: String(s?.properties?.title || ''),
          rowCount: s?.properties?.gridProperties?.rowCount,
          columnCount: s?.properties?.gridProperties?.columnCount,
        }))
      : [],
  };
}

export async function fetchSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
): Promise<string[][]> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) throw new Error('Invalid spreadsheet ID.');
  const range = escapeSheetTitleForRange(sheetTitle);
  const data = await sheetsApiFetch(
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${encodeURIComponent(range)}`,
  );
  return Array.isArray(data?.values) ? data.values.map((row: any[]) => row.map(cell => String(cell ?? ''))) : [];
}

export async function createERPBackupSpreadsheet(
  accessToken: string,
  state: ERPState,
  userEmail: string,
): Promise<SpreadsheetMeta> {
  const sheetsPayload = buildERPBackupSheets(state, userEmail);
  const title = `FoundryCast ERP Backup (${new Date().toISOString().slice(0, 10)})`;

  const created = await sheetsApiFetch(accessToken, 'https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: sheetsPayload.map((s, idx) => ({
        properties: {
          title: s.title,
          index: idx,
          gridProperties: {
            frozenRowCount: idx === 0 ? 0 : 1,
          },
        },
      })),
    }),
  });

  const spreadsheetId = String(created?.spreadsheetId || '');
  if (!spreadsheetId) {
    throw new Error('Could not create Google Spreadsheet.');
  }

  await sheetsApiFetch(
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: sheetsPayload.map(s => ({
          range: `${escapeSheetTitleForRange(s.title)}!A1`,
          values: s.rows,
        })),
      }),
    },
  );

  return fetchSpreadsheetMeta(accessToken, spreadsheetId);
}

export async function updateERPBackupSpreadsheet(
  accessToken: string,
  spreadsheetId: string,
  state: ERPState,
  userEmail: string,
): Promise<SpreadsheetMeta> {
  const meta = await fetchSpreadsheetMeta(accessToken, spreadsheetId);
  const sheetsPayload = buildERPBackupSheets(state, userEmail);
  const existingTitles = new Set(meta.sheets.map(s => s.title));
  const missingTabs = sheetsPayload.filter(s => !existingTitles.has(s.title));

  if (missingTabs.length > 0) {
    await sheetsApiFetch(
      accessToken,
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(meta.spreadsheetId)}:batchUpdate`,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTabs.map(tab => ({
            addSheet: {
              properties: {
                title: tab.title,
                gridProperties: {
                  frozenRowCount: tab.title === 'Summary' ? 0 : 1,
                },
              },
            },
          })),
        }),
      },
    );
  }

  await sheetsApiFetch(
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(meta.spreadsheetId)}/values:batchClear`,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: sheetsPayload.map(s => `${escapeSheetTitleForRange(s.title)}!A:Z`),
      }),
    },
  );

  await sheetsApiFetch(
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(meta.spreadsheetId)}/values:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: sheetsPayload.map(s => ({
          range: `${escapeSheetTitleForRange(s.title)}!A1`,
          values: s.rows,
        })),
      }),
    },
  );

  return fetchSpreadsheetMeta(accessToken, meta.spreadsheetId);
}
