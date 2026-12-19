import type { ConfigSubTab, RouteId } from './types';

export type UpdateCategory =
  | 'Production & Stock'
  | 'Sales & Ledgers'
  | 'Setup & Backup';

export interface UpdateGuideStep {
  title: string;
  detail: string;
  actionLabel?: string;
  targetRoute?: RouteId;
  targetSubTab?: ConfigSubTab;
  targetProdSubTab?: 'batches' | 'consumables';
}

export interface AppUpdateEntry {
  id: string;
  version: string;
  date: string;
  title: string;
  category: UpdateCategory;
  summary: string;
  whatsNew: string[];
  guideTitle: string;
  guideIntro: string;
  guideSteps: UpdateGuideStep[];
  primaryRoute: RouteId;
  primarySubTab?: ConfigSubTab;
  primaryProdSubTab?: 'batches' | 'consumables';
  primaryActionLabel: string;
}

export const LATEST_APP_UPDATE_ID = 'UPD-2026-12d-electricity-kwh';

export const APP_UPDATES: AppUpdateEntry[] = [
  {
    id: 'UPD-2026-12d-electricity-kwh',
    version: '2026.12.3',
    date: '2026-12-18',
    title: 'Electricity Units (kWh) & Machine-Time Allocation',
    category: 'Production & Stock',
    summary:
      'Electricity can now be tracked with meter units (kWh) and allocated by machine running hours (8-hour shifts) instead of metal weight — so lighter fast-running parts like BLDC Plate carry their true machine-time share.',
    whatsNew: [
      'Item Master (Add & Edit) now includes a flagged "Avg Output / 8-hr Shift (Pcs)" field (e.g., 700 for BLDC Body, 1,800 for BLDC Plate).',
      'Utilities Expense vouchers (Record & Edit) now include a flagged optional "Units Consumed (kWh)" field with automatic Rs./kWh tariff calculation.',
      'Expenses Allocation now offers "By Machine Hours (Shifts)" as an allocation driver, showing Machine Hrs, kWh used, and missing-item shift warnings.',
      'Reports → RPT-06 Unit Cost now flags the new Machine Run Time & kWh/Mach. Hr readout inside Consumables & Utilities.'
    ],
    guideTitle: 'How to Use Electricity kWh & Machine-Time Allocation',
    guideIntro: 'Follow these three quick steps to allocate electricity accurately by machine running time:',
    guideSteps: [
      {
        title: 'Set Avg Output / 8-hr Shift on each item',
        detail:
          'Open Finished Goods → click an item name to edit its properties → enter Avg Output / 8-hr Shift (e.g. 700 for BLDC Body, 1800 for BLDC Plate) and save.',
        actionLabel: 'Open Finished Goods',
        targetRoute: 'finished_goods'
      },
      {
        title: 'Enter kWh units on Electricity bill & allocate by Machine Hours',
        detail:
          'Edit your Electricity voucher to enter Units Consumed (kWh), then allocate it using the new "By Machine Hours (Shifts)" driver.',
        actionLabel: 'Open Expenses',
        targetRoute: 'expenses'
      },
      {
        title: 'Review kWh & Rs. per Finished KG / Pc in Unit Cost Report',
        detail:
          'Open Reports → RPT-06 Unit Cost to compare electricity cost and kWh per machine hour alongside consumables.',
        actionLabel: 'Open Reports',
        targetRoute: 'reports'
      }
    ],
    primaryRoute: 'expenses',
    primaryActionLabel: 'Open Expenses'
  },
  {
    id: 'UPD-2026-12c-adjustments',
    version: '2026.12.2',
    date: '2026-12-17',
    title: 'Adjustments & Entry Deletions Register (Remove Duplicate Entries)',
    category: 'Production & Stock',
    summary:
      'Remove duplicate Production Batches (directly in Production or from the new Adjustments & Deletions sidebar tab) and post manual stock, ledger, loan, or cash adjustments with full reversal logging.',
    whatsNew: [
      'New Adjustments & Deletions tab in the sidebar lists Production, Sales, Purchases, Consumable Allocations, Expenses, Payroll, Receipts, and Payments with one-click Remove & Log and duplicate detection.',
      'Each Production Batch row also has a direct Remove button next to Edit to reverse raw material consumption, finished goods output, and unapproved pending wage referrals.',
      'Record manual Increase (+) or Decrease (-) adjustment entries across Raw Materials, Finished Goods, Customers, Vendors, Employee Loans, and Cash & Banks with live Before -> After impact preview and ledger traceability.'
    ],
    guideTitle: 'How to Remove Duplicate Entries & Post Manual Adjustments',
    guideIntro:
      'Safely clean up duplicate production batches or record manual stock and ledger corrections in three steps:',
    guideSteps: [
      {
        title: 'Remove a duplicate batch in Production or Adjustments',
        detail:
          'Click Remove right on any Production Batch row, or open Adjustments & Deletions in the sidebar (which automatically flags possible duplicate batches). Enter the reason and confirm.',
        actionLabel: 'Open Adjustments & Deletions',
        targetRoute: 'adjustments'
      },
      {
        title: 'Verify automatic stock & wage reversal',
        detail:
          'Raw alloy kg restores to the pool, finished goods pieces deduct automatically, unapproved pending wages clear, and an ADJ-xxx log entry appears permanently in the Adjustments Register.',
        actionLabel: 'Open Materials Ledger',
        targetRoute: 'materials_ledger'
      },
      {
        title: 'Record manual stock or balance adjustments anytime',
        detail:
          'Switch to Record Adjustment Entry inside Adjustments & Deletions to post manual Raw Material, Finished Goods, Customer, Vendor, Employee Loan, or Cash/Bank adjustments with full audit history.'
      }
    ],
    primaryRoute: 'adjustments',
    primaryActionLabel: 'Open Adjustments & Deletions'
  },
  {
    id: 'UPD-2026-12b-collective-payroll',
    version: '2026.12.1',
    date: '2026-12-17',
    title: 'Collective Operator Payables & Instant Loan Deduction in Payroll',
    category: 'Production & Stock',
    summary:
      'Multiple production batches from the same operator now combine into a single collective payable in Payroll, with the operator locked from Production, visible loan balance, and one-click loan deduction.',
    whatsNew: [
      'Pending wage referrals from Production are automatically grouped by operator so 5 batches appear as 1 collective payable with an expandable batch breakdown.',
      'Operators recorded in Production are locked as read-only in Payroll so you never have to re-select or accidentally change the operator.',
      'Each operator card prominently shows their current Loan Balance, remaining balance after deduction, a Loan Deduction input, and a Deduct Max shortcut before posting one consolidated payment.'
    ],
    guideTitle: 'How to Settle Collective Operator Wages & Deduct Loans',
    guideIntro:
      'When production batches are posted, settle the operator’s collective wages in three quick steps:',
    guideSteps: [
      {
        title: 'Post daily production batches with the operator selected',
        detail:
          'Select the operator once when posting Production Batches. All batches by that operator automatically pool together in Payroll.',
        actionLabel: 'Open Production',
        targetRoute: 'production',
        targetProdSubTab: 'batches'
      },
      {
        title: 'Review the collective total & inspect included batches',
        detail:
          'In Payroll & Wages, check the operator’s combined gross payable across all pending batches, or click View Batches to inspect or adjust individual batch rates.',
        actionLabel: 'Open Payroll & Wages',
        targetRoute: 'payroll'
      },
      {
        title: 'Deduct loan balance (optional) & post one collective payment',
        detail:
          'Review the visible Operator Loan Balance, enter a Loan Deduction or click Deduct Max, choose the payment account, and post once.'
      }
    ],
    primaryRoute: 'payroll',
    primaryActionLabel: 'Open Payroll & Wages'
  },
  {
    id: 'UPD-2026-12-consumable-allocation',
    version: '2026.12',
    date: '2026-12-17',
    title: 'Physical Consumable Consumption & Weight-Based Allocation',
    category: 'Production & Stock',
    summary:
      'Daily production batches no longer auto-deduct consumables. Purchase consumables into stock, then allocate actual physical consumption across production batches by weight when a drum, bag, or crucible finishes.',
    whatsNew: [
      'Posting or editing a daily Production Batch now focuses strictly on alloy metal weight, pieces produced, wastage, and operator wages without deducting furnace oil, lube oil, or crucibles.',
      'New "Consumable Consumption & Allocation" tab inside Production lets you record full ("Use Full") or partial physical consumption from any consumable pool.',
      'Period Start automatically suggests the purchase or opening date of the selected consumable tank/lot, and you set the Period End date.',
      'Consumed quantity and Rupee cost split automatically across matching production batches in proportion to Finished Weight (kg) or Raw Melted Weight (kg), updating Material Ledgers, P&L, Dashboard charts, Reports, and Google Sheets backups.'
    ],
    guideTitle: 'How to Work with Consumable Consumption & Allocation',
    guideIntro:
      'Follow these four steps whenever you purchase consumables and finish using them on the shop floor:',
    guideSteps: [
      {
        title: 'Purchase consumables into inventory as usual',
        detail:
          'Record vendor bills in Purchases & Inward for Furnace Oil, Lube Oil, Crucibles, or any other consumable. They stay in Raw Materials & Consumables stock until physically consumed.',
        actionLabel: 'Open Purchases',
        targetRoute: 'purchases'
      },
      {
        title: 'Post daily production without entering consumables',
        detail:
          'Log daily Production Batches normally with alloy pool, item, qty produced, and melted kg. No consumable stock will be touched during batch entry.',
        actionLabel: 'Open Daily Batches',
        targetRoute: 'production',
        targetProdSubTab: 'batches'
      },
      {
        title: 'Record consumption when consumables finish physically',
        detail:
          'Open Production -> Consumable Consumption & Allocation (or click "Consume / Allocate" on any consumable row in Raw Materials). Select the consumable, click "Use Full" or enter partial qty, verify Period Start to Period End, and review the live batch weight split.',
        actionLabel: 'Open Consumable Allocation',
        targetRoute: 'production',
        targetProdSubTab: 'consumables'
      },
      {
        title: 'Verify ledgers and edit anytime if needed',
        detail:
          'Each allocation creates an outward trace in the Material Ledger and updates batch costs in P&L and Reports. Use Edit or Reverse on any saved allocation if dates or quantities change.',
        actionLabel: 'Open Materials Ledger',
        targetRoute: 'materials_ledger'
      }
    ],
    primaryRoute: 'production',
    primaryProdSubTab: 'consumables',
    primaryActionLabel: 'Open Consumable Allocation'
  },
  {
    id: 'UPD-2026-11-material-ledgers',
    version: '2026.11',
    date: '2026-12-10',
    title: 'Material Ledgers & Audit Adjustment Traceability',
    category: 'Sales & Ledgers',
    summary:
      'Every raw material and consumable now has a dedicated running-balance Material Ledger recording opening stock, purchases, production usage, allocations, and physical audit adjustments.',
    whatsNew: [
      'New Materials Ledger screen under Ledgers & Cash shows date-by-date Inward Qty, Outward Qty, Running Stock Balance, and linked source reference.',
      'Physical stock adjustments posted from Audit & Reconciliation now appear clearly inside the affected material ledger with reason and variance details.',
      'Click any material or consumable name directly inside Raw Materials, Configurations -> Materials, or Audit to jump straight to its ledger with a quick Back button.'
    ],
    guideTitle: 'How to Open & Audit Any Material Ledger',
    guideIntro: 'Check stock movements and physical reconciliation history in seconds:',
    guideSteps: [
      {
        title: 'Click any material name to inspect its ledger',
        detail:
          'In Raw Materials or Configurations -> Materials, click the blue material name link to open that exact pool inside Materials Ledger.',
        actionLabel: 'Open Raw Materials',
        targetRoute: 'raw_materials'
      },
      {
        title: 'Filter by movement source or review audit entries',
        detail:
          'Inside Materials Ledger, filter movements by Purchase, Production, Consumable Allocation, or Audit Adjustment to verify where stock changed.',
        actionLabel: 'Open Materials Ledger',
        targetRoute: 'materials_ledger'
      }
    ],
    primaryRoute: 'materials_ledger',
    primaryActionLabel: 'Open Materials Ledger'
  },
  {
    id: 'UPD-2026-10-assembly-sales',
    version: '2026.10',
    date: '2026-12-03',
    title: 'Assembly / Set Sales (BLDC Body + Plate) with Scale Variance Choice',
    category: 'Sales & Ledgers',
    summary:
      'Sell linked assembly items like BLDC Body and BLDC Plate together in one invoice, deduct each item individually from inventory, weigh the combined dispatch, and choose where scale variance adjusts.',
    whatsNew: [
      'Sales & Job-Work supports Assembly / Set Sale mode where multiple finished items are added under one combined invoice.',
      'Inventory automatically deducts each component item quantity separately while calculating the invoice rate and amount on combined weight.',
      'Collective actual scale weight can be entered for the whole set; if a weight variance appears, you decide which component or adjustment pool absorbs the difference.'
    ],
    guideTitle: 'How to Record an Assembly / Set Sale',
    guideIntro: 'Follow these steps when dispatching paired castings such as BLDC Body + Plate:',
    guideSteps: [
      {
        title: 'Switch Sale mode to Assembly / Set Sale',
        detail:
          'In Sales & Job-Work, select Assembly / Set mode and add both items (for example BLDC Body and BLDC Plate) with their dispatch quantities.',
        actionLabel: 'Open Sales & Job-Work',
        targetRoute: 'sales'
      },
      {
        title: 'Enter collective scale weight & resolve variance',
        detail:
          'Enter the combined weighbridge/scale reading for the set. If actual weight differs from calculated item weight, pick where to adjust the variance before posting.'
      }
    ],
    primaryRoute: 'sales',
    primaryActionLabel: 'Open Sales & Job-Work'
  },
  {
    id: 'UPD-2026-09-edit-and-inputs',
    version: '2026.09',
    date: '2026-11-26',
    title: 'Cleaner Number Inputs & Edit Dates on Saved Entries',
    category: 'Production & Stock',
    summary:
      'Amount and quantity boxes clear zero automatically when typing to prevent accidental leading-zero mistakes, and saved transactions can be edited to fix dates or figures.',
    whatsNew: [
      'Clicking any amount, weight, rate, or quantity box clears placeholder zero so typing "500" never turns into "0500".',
      'Saved entries across Production, Purchases, Sales, Consumable Allocations, Expenses, and Cash transactions include Edit controls so wrong entry dates or values can be corrected without deleting everything.'
    ],
    guideTitle: 'Correcting Saved Entry Dates Safely',
    guideIntro: 'Whenever an entry was posted with the wrong date:',
    guideSteps: [
      {
        title: 'Locate the entry in its register table',
        detail:
          'Open the relevant module (Production, Purchases, Sales, or Expenses) and click the Edit icon on that row.',
        actionLabel: 'Open Production',
        targetRoute: 'production'
      },
      {
        title: 'Update the date and save',
        detail:
          'Adjust the entry date or quantity directly and save. Stock balances, ledgers, and period allocations recalculate automatically.'
      }
    ],
    primaryRoute: 'production',
    primaryActionLabel: 'Go to Production'
  },
  {
    id: 'UPD-2026-08-wizard-and-sheets',
    version: '2026.08',
    date: '2026-11-18',
    title: 'Updated Setup Wizard Sequence, Trading Items & Direct Google Sheets Backup',
    category: 'Setup & Backup',
    summary:
      'Setup Wizard now follows Material -> Item Master -> Trading Items -> Stock Pile (with custom dates & finished goods) -> Cash & Banks -> Customers & Vendors -> Staff & Assets -> Review, alongside direct in-app Google Sheets backup.',
    whatsNew: [
      'Piece labor rates are now configured inside Item Master while Staff setup focuses on Daily Wages and Monthly Salaries.',
      'Stock Pile step supports entering Opening Stock on any specific historical date as well as Finished Goods opening balances.',
      'Trading Items tab lets you set up bought-and-sold trading goods during initial onboarding.',
      'Google Sheets Backup works directly inside the web app with one-click backup and live spreadsheet inspection.'
    ],
    guideTitle: 'Using the Updated Setup Wizard & Google Sheets Backup',
    guideIntro: 'Configure opening balances cleanly or back up your live workspace:',
    guideSteps: [
      {
        title: 'Review master data & piece rates in Finished Goods & Configurations',
        detail:
          'Check Item Master properties and piece labor rates in Finished Goods Inventory, and Staff daily/monthly salaries in Configurations, or launch the Setup Wizard from Dashboard.',
        actionLabel: 'Open Finished Goods Inventory',
        targetRoute: 'finished_goods'
      },
      {
        title: 'Connect & run Google Sheets Backup',
        detail:
          'Open Google Sheets Backup to sync all ledgers, batches, consumable allocations, and financial summaries directly to your spreadsheet.',
        actionLabel: 'Open Google Sheets Backup',
        targetRoute: 'sheets_backup'
      }
    ],
    primaryRoute: 'sheets_backup',
    primaryActionLabel: 'Open Google Sheets Backup'
  }
];

export interface UpdatesUiPrefs {
  acknowledgedIds: string[];
  dismissedBannerId: string | null;
  notifiedToastId: string | null;
  closedGuideIds: string[];
}

export const DEFAULT_UPDATES_PREFS: UpdatesUiPrefs = {
  acknowledgedIds: [],
  dismissedBannerId: null,
  notifiedToastId: null,
  closedGuideIds: []
};

export function getUpdatesPrefsStorageKey(uid?: string | null): string {
  return `foundrycast_updates_prefs_v1:${uid || 'guest'}`;
}

export function loadUpdatesPrefs(uid?: string | null): UpdatesUiPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_UPDATES_PREFS };
  try {
    const raw = window.localStorage.getItem(getUpdatesPrefsStorageKey(uid));
    if (!raw) return { ...DEFAULT_UPDATES_PREFS };
    const parsed = JSON.parse(raw) as Partial<UpdatesUiPrefs>;
    return {
      acknowledgedIds: Array.isArray(parsed.acknowledgedIds) ? parsed.acknowledgedIds : [],
      dismissedBannerId: typeof parsed.dismissedBannerId === 'string' ? parsed.dismissedBannerId : null,
      notifiedToastId: typeof parsed.notifiedToastId === 'string' ? parsed.notifiedToastId : null,
      closedGuideIds: Array.isArray(parsed.closedGuideIds) ? parsed.closedGuideIds : []
    };
  } catch {
    return { ...DEFAULT_UPDATES_PREFS };
  }
}

export function saveUpdatesPrefs(prefs: UpdatesUiPrefs, uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getUpdatesPrefsStorageKey(uid), JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}
