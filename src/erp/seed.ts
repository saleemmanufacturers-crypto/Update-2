import type { ERPState } from './types';

export const STORAGE_KEY = 'foundrycast_erp_v1';

export const PROCESS_TYPES = [
  'Melting & Die-Casting',
  'Cutting & Deep Drawing',
  'Machining & Fabrication'
] as const;

export const DEFAULT_EXPENSE_CATEGORIES: ERPState['expenseCategories'] = [
  { id: 'EXH-001', name: 'Electricity / Power', expenseType: 'Utilities', defaultAllocationType: 'Factory Overhead (Allocatable)', defaultCostCenter: 'Melting & Die-Casting', notes: 'Industrial electricity & WAPDA power bills' },
  { id: 'EXH-002', name: 'Gas / Fuel', expenseType: 'Utilities', defaultAllocationType: 'Factory Overhead (Allocatable)', defaultCostCenter: 'Melting & Die-Casting', notes: 'Burner gas, diesel & heating fuels' },
  { id: 'EXH-003', name: 'Repairs & Maintenance', expenseType: 'General', defaultAllocationType: 'Factory Overhead (Allocatable)', defaultCostCenter: 'Factory Floor', notes: 'Machine hydraulics, parts & floor upkeep' },
  { id: 'EXH-004', name: 'Die & Tooling', expenseType: 'General', defaultAllocationType: 'Factory Overhead (Allocatable)', defaultCostCenter: 'Tool Room', notes: 'Die refurbishment, punches & molds' },
  { id: 'EXH-005', name: 'Factory Rent', expenseType: 'General', defaultAllocationType: 'Factory Overhead (Allocatable)', defaultCostCenter: 'Factory Premises', notes: 'Monthly factory building rent' },
  { id: 'EXH-006', name: 'Freight & Cartage', expenseType: 'General', defaultAllocationType: 'Direct Selling / Dispatch', defaultCostCenter: 'Dispatch Logistics', notes: 'Finished goods transport & loading' },
  { id: 'EXH-007', name: 'Office & Admin', expenseType: 'General', defaultAllocationType: 'General Admin (Non-Production)', defaultCostCenter: 'Admin Office', notes: 'Internet, stationery & office utilities' },
  { id: 'EXH-008', name: 'Other', expenseType: 'General', defaultAllocationType: 'General Admin (Non-Production)', defaultCostCenter: 'General', notes: 'Miscellaneous expenses' }
];

export const DEFAULT_ASSETS: ERPState['assets'] = [
  {
    id: 'AST-001',
    name: 'Die Casting KDK-150',
    category: 'Machinery & Equipment',
    purchaseDate: '2024-06-15',
    purchaseValue: 2450000,
    locationSection: 'Casting Bay 1',
    serialOrCode: 'KDK-150-2024',
    status: 'Active',
    notes: '150-Ton cold-chamber aluminum die casting machine'
  },
  {
    id: 'AST-002',
    name: 'Crucible Furnace #1',
    category: 'Machinery & Equipment',
    purchaseDate: '2024-05-10',
    purchaseValue: 680000,
    locationSection: 'Melting Floor',
    serialOrCode: 'CF-300-01',
    status: 'Active',
    notes: 'Oil-fired #300 graphite crucible melting furnace'
  },
  {
    id: 'AST-003',
    name: 'Finishing & Buffing Lathe',
    category: 'Tools & Fixtures',
    purchaseDate: '2025-01-20',
    purchaseValue: 145000,
    locationSection: 'Finishing Bay 1',
    serialOrCode: 'FBL-01',
    status: 'Active',
    notes: 'Fettling, parting-line trimming and hub finishing lathe'
  }
];

export function getBlankState(): ERPState {
  return {
    isBlankInitialized: true,
    materials: [],
    standards: [],
    items: [],
    customers: [],
    vendors: [],
    accounts: [],
    employees: [],
    rawMaterials: [],
    finishedGoods: [],
    productions: [],
    consumableAllocations: [],
    unitCosts: [],
    purchases: [],
    sales: [],
    audits: [],
    reconciliations: [],
    consumptionFlags: [],
    itemWeightFlags: [],
    standardLogs: [],
    materialHistory: [],
    expenseCategories: DEFAULT_EXPENSE_CATEGORIES.map(c => ({ ...c })),
    assets: [],
    expenses: [],
    payrolls: [],
    receipts: [],
    payments: [],
    adjustments: []
  };
}

export function getDefaultState(): ERPState {
  return {
    isBlankInitialized: false,
    materials: [
      {
        id: 'MAT-001',
        name: 'Silver (Aluminum Alloy)',
        kind: 'Raw Material',
        unit: 'KG'
      },
      {
        id: 'CON-001',
        name: 'Furnace oil',
        kind: 'Consumable',
        unit: 'Ltr'
      },
      {
        id: 'CON-002',
        name: 'Lubrication oil',
        kind: 'Consumable',
        unit: 'Ltr'
      },
      {
        id: 'CON-003',
        name: 'Graphite Crucible Pot (#300)',
        kind: 'Consumable',
        unit: 'Pcs'
      }
    ],
    standards: [
      {
        id: 'STD-001',
        materialId: 'MAT-001',
        material: 'Silver (Aluminum Alloy)',
        processType: 'Melting & Die-Casting',
        isDefault: true,
        batchBasisKg: 1000,
        wastagePct: 6.0,
        furnaceOilLtr: 200,
        lubeOilLtr: 3.0,
        crucibleLifeKg: 5000,
        linkedConsumables: [
          {
            id: 'SCN-001',
            consumableId: 'CON-001',
            consumableName: 'Furnace oil',
            unit: 'Ltr',
            rateType: 'per_basis',
            rateValue: 200,
            poolId: 'RM-006'
          },
          {
            id: 'SCN-002',
            consumableId: 'CON-002',
            consumableName: 'Lubrication oil',
            unit: 'Ltr',
            rateType: 'per_basis',
            rateValue: 3.0,
            poolId: 'RM-007'
          },
          {
            id: 'SCN-003',
            consumableId: 'CON-003',
            consumableName: 'Graphite Crucible Pot (#300)',
            unit: 'Pcs',
            rateType: 'life_kg',
            rateValue: 5000,
            poolId: 'RM-008'
          }
        ],
        notes: 'Standard melting, oil & crucible wear norm per 1,000 kg silver charge (1 crucible ≈ 5,000 kg melt life)'
      }
    ],
    standardLogs: [
      {
        id: 'SLOG-001',
        date: '2026-12-01',
        timestamp: '2026-12-01 09:00',
        action: 'Created',
        standardId: 'STD-001',
        materialId: 'MAT-001',
        material: 'Silver (Aluminum Alloy)',
        processType: 'Melting & Die-Casting',
        changeSummary:
          'New standard set — Melting & Die-Casting, Basis 1,000 kg, Wastage 6.0%, Primary Oil 200.0 Ltr, Lube Oil 3.00 Ltr, Pot / Crucible Life 5,000 kg melt [Default]'
      }
    ],
    materialHistory: [
      {
        id: 'MH-002',
        date: '2026-12-01',
        timestamp: '2026-12-01 09:00',
        materialId: 'MAT-001',
        materialName: 'Silver (Aluminum Alloy)',
        eventType: 'Standard Created',
        standardId: 'STD-001',
        details:
          'New standard set — Melting & Die-Casting, Basis 1,000 kg, Wastage 6.0%, Primary Oil 200.0 Ltr, Lube Oil 3.00 Ltr, Pot / Crucible Life 5,000 kg melt [Default]'
      },
      {
        id: 'MH-001',
        date: '2026-12-01',
        timestamp: '2026-12-01 08:55',
        materialId: 'MAT-001',
        materialName: 'Silver (Aluminum Alloy)',
        eventType: 'Material Added',
        standardId: '',
        details: 'Added new material "Silver (Aluminum Alloy)" (MAT-001)'
      }
    ],
    items: [
      {
        code: 'ITM-001',
        jobWorkId: 'JW-001',
        name: 'BLDC body',
        category: 'Finished Good',
        unitWeightKg: 0.5,
        rateBasis: 'Per Pc',
        defaultJobRate: 120,
        defaultOwnRate: 510,
        linkedRawMaterialId: 'RM-001',
        linkedRawMaterial: 'Tamoor fan silver',
        ownershipType: 'Party Material',
        customerScope: 'Specific Customer',
        partyName: 'Tamoor Fan'
      },
      {
        code: 'ITM-002',
        jobWorkId: 'JW-002',
        name: 'BLDC Plate',
        category: 'Finished Good',
        unitWeightKg: 0.083333,
        rateBasis: 'Per Pc',
        defaultJobRate: 45,
        defaultOwnRate: 135,
        linkedRawMaterialId: 'RM-001',
        linkedRawMaterial: 'Tamoor fan silver',
        ownershipType: 'Party Material',
        customerScope: 'Specific Customer',
        partyName: 'Tamoor Fan'
      },
      {
        code: 'ITM-003',
        jobWorkId: 'JW-003',
        name: 'DC Body',
        category: 'Finished Good',
        unitWeightKg: 1.7,
        rateBasis: 'Per Pc',
        defaultJobRate: 250,
        defaultOwnRate: 1480,
        linkedRawMaterialId: 'RM-001',
        linkedRawMaterial: 'Tamoor fan silver',
        ownershipType: 'Party Material',
        customerScope: 'Specific Customer',
        partyName: 'Tamoor Fan'
      },
      {
        code: 'ITM-004',
        jobWorkId: 'JW-004',
        name: 'DC plate',
        category: 'Finished Good',
        unitWeightKg: 0.4,
        rateBasis: 'Per Pc',
        defaultJobRate: 85,
        defaultOwnRate: 390,
        linkedRawMaterialId: 'RM-001',
        linkedRawMaterial: 'Tamoor fan silver',
        ownershipType: 'Party Material',
        customerScope: 'Specific Customer',
        partyName: 'Tamoor Fan'
      },
      {
        code: 'ITM-005',
        jobWorkId: 'JW-005',
        name: 'P24 Body',
        category: 'Finished Good',
        unitWeightKg: 4.0,
        rateBasis: 'Per Pc',
        defaultJobRate: 480,
        defaultOwnRate: 3350,
        linkedRawMaterialId: 'RM-001',
        linkedRawMaterial: 'Tamoor fan silver',
        ownershipType: 'Party Material',
        customerScope: 'Specific Customer',
        partyName: 'Tamoor Fan'
      },
      {
        code: 'ITM-006',
        jobWorkId: 'JW-006',
        name: 'P24 Plate',
        category: 'Finished Good',
        unitWeightKg: 2.25,
        rateBasis: 'Per Pc',
        defaultJobRate: 290,
        defaultOwnRate: 1920,
        linkedRawMaterialId: 'RM-001',
        linkedRawMaterial: 'Tamoor fan silver',
        ownershipType: 'Party Material',
        customerScope: 'Specific Customer',
        partyName: 'Tamoor Fan'
      },
      {
        code: 'ITM-007',
        jobWorkId: 'JW-007',
        name: 'Standard Capacitor Housing',
        category: 'Finished Good',
        unitWeightKg: 0.35,
        rateBasis: 'Per Pc',
        defaultJobRate: 75,
        defaultOwnRate: 340,
        linkedRawMaterialId: 'RM-005',
        linkedRawMaterial: 'Own Silver Stock',
        ownershipType: 'Own Material',
        customerScope: 'Any Customer',
        partyName: 'Internal'
      }
    ],
    customers: [
      { id: 'CUS-001', name: 'Tamoor Fan', phone: '0300-8621101', city: 'Gujrat', openingBalance: 185000 },
      { id: 'CUS-002', name: 'Wahid Fan', phone: '0321-8624410', city: 'Gujrat', openingBalance: 65000 },
      { id: 'CUS-003', name: 'Royal Fans Trading', phone: '0301-8629900', city: 'Gujrat', openingBalance: 42000 }
    ],
    vendors: [
      { id: 'VND-001', name: 'Al-Rehman Petroleum & Oils', category: 'Consumables / Fuel', phone: '0300-7712345', openingBalance: 95000 },
      { id: 'VND-002', name: 'Pak Ingot & Metals Corp', category: 'Raw Material', phone: '0321-4455667', openingBalance: 320000 },
      { id: 'VND-003', name: 'Gujrat Die & Tool Works', category: 'Maintenance & Dies', phone: '0333-8123456', openingBalance: 18000 }
    ],
    accounts: [
      { id: 'ACC-001', name: 'Factory Cash Till', type: 'Cash', accountNo: 'CASH-MAIN', openingBalance: 145000 },
      { id: 'ACC-002', name: 'Meezan Bank — Business Current', type: 'Bank', accountNo: '0214-0104882910', openingBalance: 860000 },
      { id: 'ACC-003', name: 'HBL — Industrial Operations', type: 'Bank', accountNo: '1192-7900451203', openingBalance: 410000 }
    ],
    employees: [
      { id: 'EMP-001', name: 'Operator A (Rashid)', role: 'Die-Casting Operator', machine: 'Die Casting KDK-150', wageType: 'Piece-Rate', defaultRate: 12, loanBalance: 5000 },
      { id: 'EMP-002', name: 'Packer B (Imran)', role: 'Fettling & Packing', machine: 'Finishing Bay 1', wageType: 'Daily Wage', defaultRate: 1200, loanBalance: 0 },
      { id: 'EMP-003', name: 'Helper C (Bilal)', role: 'Furnace & Melting Helper', machine: 'Crucible Furnace #1', wageType: 'Daily Wage', defaultRate: 1300, loanBalance: 2500 },
      { id: 'EMP-004', name: 'Supervisor Tariq', role: 'Shift Supervisor', machine: 'Floor Admin', wageType: 'Monthly Salary', defaultRate: 55000, loanBalance: 0 }
    ],
    rawMaterials: [
      { id: 'RM-001', name: 'Tamoor fan silver', category: 'Raw Material', standardId: 'STD-001', materialId: 'MAT-001', ownershipType: 'Party Material', partyName: 'Tamoor Fan', qty: 20000, unit: 'KG', avgRate: 0 },
      { id: 'RM-002', name: 'wahid fan silver', category: 'Raw Material', standardId: 'STD-001', materialId: 'MAT-001', ownershipType: 'Party Material', partyName: 'Wahid Fan', qty: 1000, unit: 'KG', avgRate: 0 },
      { id: 'RM-003', name: 'Tamoor fan MS pipe', category: 'Raw Material', ownershipType: 'Party Material', partyName: 'Tamoor Fan', qty: 50, unit: 'Pcs', avgRate: 0 },
      { id: 'RM-004', name: 'Tamoor fan MS Tala', category: 'Raw Material', ownershipType: 'Party Material', partyName: 'Tamoor Fan', qty: 500, unit: 'Pcs', avgRate: 0 },
      { id: 'RM-005', name: 'Own Silver Stock', category: 'Raw Material', standardId: 'STD-001', materialId: 'MAT-001', ownershipType: 'Own Material', partyName: 'Internal', qty: 2500, unit: 'KG', avgRate: 680 },
      { id: 'RM-006', name: 'Furnace oil', category: 'Consumables', ownershipType: 'Own Material', partyName: 'Internal', qty: 1000, unit: 'Ltr', avgRate: 260 },
      { id: 'RM-007', name: 'Lubrication oil', category: 'Consumables', ownershipType: 'Own Material', partyName: 'Internal', qty: 50, unit: 'Ltr', avgRate: 850 },
      { id: 'RM-008', name: 'Graphite Crucible Pot (#300)', category: 'Consumables', ownershipType: 'Own Material', partyName: 'Internal', qty: 8.89, unit: 'Pcs', avgRate: 18500 }
    ],
    finishedGoods: [
      { id: 'FG-001', itemCode: 'ITM-001', itemName: 'BLDC body', ownershipType: 'Party Material', partyName: 'Tamoor Fan', qty: 3000, unitWeightKg: 0.5 },
      { id: 'FG-002', itemCode: 'ITM-002', itemName: 'BLDC Plate', ownershipType: 'Party Material', partyName: 'Tamoor Fan', qty: 3000, unitWeightKg: 0.083333 },
      { id: 'FG-003', itemCode: 'ITM-003', itemName: 'DC Body', ownershipType: 'Party Material', partyName: 'Tamoor Fan', qty: 1000, unitWeightKg: 1.7 },
      { id: 'FG-004', itemCode: 'ITM-004', itemName: 'DC plate', ownershipType: 'Party Material', partyName: 'Tamoor Fan', qty: 1000, unitWeightKg: 0.4 },
      { id: 'FG-005', itemCode: 'ITM-005', itemName: 'P24 Body', ownershipType: 'Party Material', partyName: 'Tamoor Fan', qty: 500, unitWeightKg: 4.0 },
      { id: 'FG-006', itemCode: 'ITM-006', itemName: 'P24 Plate', ownershipType: 'Party Material', partyName: 'Tamoor Fan', qty: 200, unitWeightKg: 2.25 },
      { id: 'FG-007', itemCode: 'ITM-007', itemName: 'Standard Capacitor Housing', ownershipType: 'Own Material', partyName: 'Internal', qty: 800, unitWeightKg: 0.35 }
    ],
    productions: [
      {
        id: 'PRD-001',
        date: '2026-12-08',
        standardId: 'STD-001',
        standardMaterial: 'Silver (Aluminum Alloy)',
        processType: 'Melting & Die-Casting',
        stdBatchBasisKg: 1000,
        ownershipType: 'Party Material',
        partyName: 'Tamoor Fan',
        rawMaterialId: 'RM-001',
        rawMaterialName: 'Tamoor fan silver',
        itemCode: 'ITM-001',
        itemName: 'BLDC body',
        qtyProduced: 1000,
        unitWeightKg: 0.5,
        rawUsedKg: 530,
        finishedWeightKg: 500,
        wastageKg: 30,
        wastagePct: 5.66,
        stdWastagePct: 6.0,
        furnaceOilUsed: 106,
        stdFurnaceOil: 106,
        lubeOilUsed: 1.59,
        stdLubeOil: 1.59,
        crucibleUsedPcs: 0.11,
        stdCruciblePcs: 0.106,
        machine: 'Die Casting KDK-150',
        operatorName: 'Operator A (Rashid)',
        notes: 'Morning shift casting run; yield within 6% silver standard'
      }
    ],
    consumableAllocations: [],
    unitCosts: [
      {
        id: 'CST-001',
        itemCode: 'ITM-001',
        itemName: 'BLDC body',
        mode: 'Job-Work (Party Material)',
        unitWeightKg: 0.5,
        rawMetalRatePerKg: 0,
        wastagePct: 0,
        furnaceOilCostPerPc: 27.56,
        lubeOilCostPerPc: 1.35,
        crucibleCostPerPc: 1.97,
        directLaborPerPc: 12.0,
        factoryOverheadPerPc: 14.5,
        sellingRatePerPc: 120.0
      },
      {
        id: 'CST-002',
        itemCode: 'ITM-001-OWN',
        itemName: 'BLDC body (Own Metal)',
        mode: 'Own Material Sale',
        unitWeightKg: 0.5,
        rawMetalRatePerKg: 680,
        wastagePct: 6.0,
        furnaceOilCostPerPc: 27.56,
        lubeOilCostPerPc: 1.35,
        crucibleCostPerPc: 1.97,
        directLaborPerPc: 12.0,
        factoryOverheadPerPc: 14.5,
        sellingRatePerPc: 510.0
      },
      {
        id: 'CST-003',
        itemCode: 'ITM-003',
        itemName: 'DC Body',
        mode: 'Job-Work (Party Material)',
        unitWeightKg: 1.7,
        rawMetalRatePerKg: 0,
        wastagePct: 0,
        furnaceOilCostPerPc: 93.7,
        lubeOilCostPerPc: 4.59,
        crucibleCostPerPc: 6.69,
        directLaborPerPc: 28.0,
        factoryOverheadPerPc: 32.0,
        sellingRatePerPc: 250.0
      }
    ],
    purchases: [
      {
        id: 'PUR-001',
        date: '2026-12-05',
        ownershipType: 'Own Material',
        category: 'Consumables',
        vendorOrParty: 'Al-Rehman Petroleum & Oils',
        materialName: 'Furnace oil',
        qty: 1000,
        unit: 'Ltr',
        rate: 260,
        totalAmount: 260000,
        paymentStatus: 'Credit (Vendor Ledger)',
        accountId: 'ACC-002',
        notes: 'Bulk furnace oil delivery for December casting'
      },
      {
        id: 'PUR-002',
        date: '2026-12-06',
        ownershipType: 'Party Material',
        category: 'Raw Material',
        vendorOrParty: 'Tamoor Fan',
        materialName: 'Tamoor fan silver',
        qty: 5000,
        unit: 'KG',
        rate: 0,
        totalAmount: 0,
        paymentStatus: 'Party Inward (Zero Payable)',
        accountId: '',
        notes: 'Customer-supplied aluminum silver ingots inward gate pass #418'
      }
    ],
    sales: [
      {
        id: 'SAL-001',
        date: '2026-12-07',
        entryType: 'Sale',
        saleMode: 'Job-Work Labor',
        ownershipType: 'Party Material',
        customerName: 'Tamoor Fan',
        itemCode: 'ITM-001',
        jobWorkId: 'JW-001',
        itemName: 'BLDC body',
        qty: 1000,
        unitWeightKg: 0.5,
        bookWeightKg: 500,
        ourScaleWeightKg: 499.5,
        customerScaleWeightKg: 499,
        varianceKg: -1.0,
        variancePct: -0.2,
        auditStatus: 'OK',
        rateBasis: 'Per Pc',
        rate: 120,
        totalAmount: 120000,
        notes: 'Gate pass #801 — within 0.5% tolerance'
      },
      {
        id: 'SAL-002',
        date: '2026-12-08',
        entryType: 'Sale',
        saleMode: 'Job-Work Labor',
        ownershipType: 'Party Material',
        customerName: 'Tamoor Fan',
        itemCode: 'ITM-003',
        jobWorkId: 'JW-003',
        itemName: 'DC Body',
        qty: 500,
        unitWeightKg: 1.7,
        bookWeightKg: 850,
        ourScaleWeightKg: 835,
        customerScaleWeightKg: 835,
        varianceKg: -15.0,
        variancePct: -1.76,
        auditStatus: 'Review in Audit',
        rateBasis: 'Per Pc',
        rate: 250,
        totalAmount: 125000,
        notes: 'Short weight detected on both scales (-15 kg / ~9 pcs missing)'
      }
    ],
    audits: [
      {
        id: 'AUD-001',
        date: '2026-12-07',
        sourceRef: 'SAL-001',
        partyName: 'Tamoor Fan',
        itemName: 'BLDC body',
        qtyDispatched: 1000,
        unitWeightKg: 0.5,
        bookWeightKg: 500,
        customerScaleWeightKg: 499,
        varianceKg: -1.0,
        pieceCountVerified: 'Yes (1000 pcs intact)',
        reasonCode: 'Minor Piece Weight Variance',
        adjustmentTarget: 'Hold - Do Not Add to Raw Material',
        adjustmentQtyKg: 0,
        status: 'Approved',
        reviewerNotes: 'All 1000 pcs counted at dispatch gate; normal die-fill tolerance.'
      },
      {
        id: 'AUD-002',
        date: '2026-12-08',
        sourceRef: 'SAL-002',
        partyName: 'Tamoor Fan',
        itemName: 'DC Body',
        qtyDispatched: 500,
        unitWeightKg: 1.7,
        bookWeightKg: 850,
        customerScaleWeightKg: 835,
        varianceKg: -15.0,
        pieceCountVerified: 'No - Short Pieces (~9 pcs)',
        reasonCode: 'Suspected Theft / Short Dispatch',
        adjustmentTarget: 'Hold - Do Not Add to Raw Material',
        adjustmentQtyKg: 0,
        status: 'Open Investigation',
        reviewerNotes: 'Held from raw material auto-credit. Gate CCTV & dispatch tally under check.'
      }
    ],
    reconciliations: [
      {
        id: 'REC-001',
        date: '2026-12-08',
        materialId: 'RM-006',
        materialName: 'Furnace oil',
        unit: 'Ltr',
        bookStock: 1018,
        physicalStock: 1000,
        varianceQty: -18,
        rate: 260,
        varianceValue: 4680,
        reason: 'Actual burner & pre-heating burn higher than 200 Ltr/ton estimate',
        postedBy: 'Shift Supervisor'
      }
    ],
    consumptionFlags: [
      {
        id: 'CFLG-001',
        recId: 'REC-001',
        date: '2026-12-08',
        materialId: 'RM-006',
        materialName: 'Furnace oil',
        unit: 'Ltr',
        varianceQty: -18,
        currentDefaultRate: 200,
        suggestedLiveRate: 233.96,
        rateLabel: 'Ltr / 1,000 kg',
        reason: 'Actual burner & pre-heating burn higher than 200 Ltr/ton estimate',
        status: 'Pending',
        resolvedAt: ''
      }
    ],
    itemWeightFlags: [],
    expenseCategories: DEFAULT_EXPENSE_CATEGORIES.map(c => ({ ...c })),
    assets: DEFAULT_ASSETS.map(a => ({ ...a })),
    expenses: [
      {
        id: 'EXP-001',
        date: '2026-12-04',
        periodFrom: '2026-12-01',
        periodTo: '2026-12-31',
        expenseType: 'Utilities',
        isAllocatedToProduction: true,
        category: 'Electricity / Power',
        description: 'WAPDA Industrial Power Bill',
        allocationType: 'Factory Overhead (Allocatable)',
        machineSection: 'Melting & Die-Casting',
        amount: 85000,
        accountId: 'ACC-002'
      },
      {
        id: 'EXP-002',
        date: '2026-12-06',
        periodFrom: '2026-12-01',
        periodTo: '2026-12-31',
        expenseType: 'General',
        isAllocatedToProduction: true,
        category: 'Repairs & Maintenance',
        description: 'Hydraulic Oil & Die Repair',
        allocationType: 'Factory Overhead (Allocatable)',
        machineSection: 'Die Casting KDK-150',
        amount: 14500,
        accountId: 'ACC-001'
      },
      {
        id: 'EXP-003',
        date: '2026-12-07',
        expenseType: 'General',
        isAllocatedToProduction: false,
        category: 'Freight & Cartage',
        description: 'Finished Goods Delivery Transport',
        allocationType: 'Direct Selling / Dispatch',
        machineSection: 'Dispatch Logistics',
        amount: 6000,
        accountId: 'ACC-001'
      },
      {
        id: 'EXP-004',
        date: '2026-12-08',
        expenseType: 'General',
        isAllocatedToProduction: false,
        category: 'Office & Admin',
        description: 'Internet & Office Stationery',
        allocationType: 'General Admin (Non-Production)',
        machineSection: 'Admin Office',
        amount: 4500,
        accountId: 'ACC-001'
      }
    ],
    payrolls: [
      {
        id: 'PAY-001',
        date: '2026-12-08',
        employeeId: 'EMP-001',
        employeeName: 'Operator A (Rashid)',
        machine: 'Die Casting KDK-150',
        wageType: 'Piece-Rate',
        batchRef: 'PRD-001',
        qtyOrDays: 1000,
        rate: 12,
        grossWages: 12000,
        advanceDeduction: 2000,
        netPayable: 10000,
        paymentStatus: 'Paid',
        accountId: 'ACC-001'
      },
      {
        id: 'PAY-002',
        date: '2026-12-08',
        employeeId: 'EMP-002',
        employeeName: 'Packer B (Imran)',
        machine: 'Finishing Bay 1',
        wageType: 'Daily Wage',
        batchRef: '',
        qtyOrDays: 6,
        rate: 1200,
        grossWages: 7200,
        advanceDeduction: 0,
        netPayable: 7200,
        paymentStatus: 'Paid',
        accountId: 'ACC-001'
      },
      {
        id: 'PAY-003',
        date: '2026-12-08',
        employeeId: 'EMP-003',
        employeeName: 'Helper C (Bilal)',
        machine: 'Crucible Furnace #1',
        wageType: 'Daily Wage',
        batchRef: '',
        qtyOrDays: 6,
        rate: 1300,
        grossWages: 7800,
        advanceDeduction: 1000,
        netPayable: 6800,
        paymentStatus: 'Paid',
        accountId: 'ACC-001'
      }
    ],
    receipts: [
      {
        id: 'RCT-001',
        date: '2026-12-07',
        customerName: 'Tamoor Fan',
        amount: 150000,
        accountId: 'ACC-002',
        mode: 'Bank Transfer',
        reference: 'MBL-99281',
        notes: 'Part settlement of opening & job-work invoices'
      }
    ],
    payments: [
      {
        id: 'PMT-001',
        date: '2026-12-06',
        vendorName: 'Al-Rehman Petroleum & Oils',
        amount: 150000,
        accountId: 'ACC-002',
        mode: 'Bank Transfer',
        reference: 'MBL-99290',
        notes: 'Partial payment against furnace oil bill'
      }
    ],
    adjustments: []
  };
}

export function normalizeState(rawState: Partial<ERPState> | null | undefined): ERPState {
  const base = rawState && rawState.isBlankInitialized ? getBlankState() : getDefaultState();
  const merged: ERPState = { ...base, ...(rawState || {}) };

  if (!rawState || !Array.isArray(rawState.standards)) {
    merged.standards = base.standards;
  } else {
    merged.standards = rawState.standards;
  }

  if (!rawState || !Array.isArray(rawState.materials)) {
    const seededMats: ERPState['materials'] = [];
    const seenNames = new Set<string>();
    merged.standards.forEach(s => {
      const mName = String(s.material || '').trim();
      const key = mName.toLowerCase();
      if (mName && !seenNames.has(key)) {
        seenNames.add(key);
        seededMats.push({
          id: `MAT-${String(seededMats.length + 1).padStart(3, '0')}`,
          name: mName,
          kind: 'Raw Material',
          unit: 'KG'
        });
      }
    });
    merged.materials = seededMats;
  } else {
    merged.materials = rawState.materials
      .map((m, idx) => {
        const kind: 'Raw Material' | 'Consumable' =
          m.kind === 'Consumable' || String(m.id || '').startsWith('CON-') ? 'Consumable' : 'Raw Material';
        return {
          id: m.id || `${kind === 'Consumable' ? 'CON' : 'MAT'}-${String(idx + 1).padStart(3, '0')}`,
          name: String(m.name || '').trim(),
          kind,
          unit: m.unit || (kind === 'Consumable' ? 'Ltr' : 'KG')
        };
      })
      .filter(m => m.name);
  }

  merged.standards = merged.standards.map((s, idx) => {
    const matchedMat = merged.materials.find(
      m =>
        (m.kind || 'Raw Material') === 'Raw Material' &&
        (m.id === s.materialId || m.name.toLowerCase() === String(s.material || '').trim().toLowerCase())
    );
    const linkedConsumables = Array.isArray(s.linkedConsumables)
      ? s.linkedConsumables
          .map((c, cIdx) => ({
            id: c.id || `SCN-${String(cIdx + 1).padStart(3, '0')}`,
            consumableId: String(c.consumableId || ''),
            consumableName: String(c.consumableName || '').trim(),
            unit: String(c.unit || 'Ltr'),
            rateType: (c.rateType === 'life_kg' ? 'life_kg' : 'per_basis') as 'per_basis' | 'life_kg',
            rateValue: Math.max(0, Number(c.rateValue) || 0),
            poolId: c.poolId ? String(c.poolId) : undefined
          }))
          .filter(c => c.consumableName)
      : undefined;
    return {
      ...s,
      id: s.id || `STD-${String(idx + 1).padStart(3, '0')}`,
      materialId: matchedMat ? matchedMat.id : s.materialId || '',
      processType: s.processType || 'Melting & Die-Casting',
      isDefault: Boolean(s.isDefault),
      linkedConsumables
    };
  });
  if (merged.standards.length > 0 && !merged.standards.some(s => s.isDefault)) {
    merged.standards[0].isDefault = true;
  }

  const defaultStdId = merged.standards.find(s => s.isDefault)?.id || merged.standards[0]?.id || '';

  const existingJwNums = (merged.items || []).map(it => {
    const m = String(it.jobWorkId || '').match(/(\d+)$/);
    return m ? parseInt(m[1], 10) : 0;
  });
  let maxJw = existingJwNums.length ? Math.max(...existingJwNums) : 0;

  merged.items = (merged.items || []).map(it => {
    const ownershipType = it.ownershipType || 'Party Material';
    const customerScope = it.customerScope || (ownershipType === 'Own Material' ? 'Any Customer' : 'Specific Customer');
    let jobWorkId = (it.jobWorkId || '').trim();
    if (!jobWorkId) {
      maxJw += 1;
      jobWorkId = `JW-${String(maxJw).padStart(3, '0')}`;
    }
    return {
      ...it,
      category: it.category || 'Finished Good',
      unit: it.unit || 'Pcs',
      pieceRate: Number(it.pieceRate) || 0,
      purchaseRate: Number(it.purchaseRate) || 0,
      ownershipType,
      customerScope,
      jobWorkId,
      standardId: it.category === 'Trading Item' ? (it.standardId || '') : (it.standardId || defaultStdId),
      partyName: it.partyName || (ownershipType === 'Own Material' ? 'Internal' : '')
    };
  });

  merged.sales = (merged.sales || []).map(s => {
    if (s.saleMode === 'Job-Work Labor' && !s.jobWorkId) {
      const matchedItem = merged.items.find(i => i.code === s.itemCode);
      return { ...s, jobWorkId: matchedItem?.jobWorkId || '' };
    }
    return s;
  });

  if (!Array.isArray(merged.consumptionFlags)) merged.consumptionFlags = [];
  if (!Array.isArray(merged.itemWeightFlags)) merged.itemWeightFlags = [];
  if (!Array.isArray(merged.standardLogs)) merged.standardLogs = [];
  if (!Array.isArray(merged.materialHistory)) {
    const seededHistory: ERPState['materialHistory'] = [];
    let mhCounter = 0;
    (merged.materials || []).forEach(m => {
      mhCounter += 1;
      seededHistory.push({
        id: `MH-${String(mhCounter).padStart(3, '0')}`,
        date: '2026-12-01',
        timestamp: '2026-12-01 08:55',
        materialId: m.id,
        materialName: m.name,
        eventType: 'Material Added',
        standardId: '',
        details: `Added material "${m.name}" (${m.id})`
      });
    });
    [...(merged.standardLogs || [])].reverse().forEach(l => {
      mhCounter += 1;
      const evMap: Record<string, string> = {
        Created: 'Standard Created',
        Edited: 'Standard Edited',
        'Changed Default': 'Standard Set as Default',
        'Changed (Live Audit Flag)': 'Standard Updated (Audit Flag)',
        Deleted: 'Standard Deleted'
      };
      seededHistory.push({
        id: `MH-${String(mhCounter).padStart(3, '0')}`,
        date: l.date || '2026-12-01',
        timestamp: l.timestamp || l.date || '2026-12-01 09:00',
        materialId: l.materialId || '',
        materialName: l.material || '',
        eventType: evMap[l.action] || l.action || 'Standard Edited',
        standardId: l.standardId || '',
        details: l.changeSummary || ''
      });
    });
    merged.materialHistory = seededHistory.reverse();
  }

  const defaultStdObj = merged.standards.find(s => s.isDefault) || merged.standards[0] || null;
  merged.productions = (merged.productions || []).map(p => {
    if (p.standardId && p.standardMaterial && p.stdWastagePct !== undefined) return p;
    const pStd = merged.standards.find(s => s.id === p.standardId) || defaultStdObj;
    const pBasis = Number(pStd?.batchBasisKg) || 1000;
    const rawKg = Number(p.rawUsedKg) || 0;
    const cLife = Number(pStd?.crucibleLifeKg) || 0;
    return {
      ...p,
      standardId: p.standardId || pStd?.id || '',
      standardMaterial: p.standardMaterial || pStd?.material || '',
      processType: p.processType || pStd?.processType || 'Melting & Die-Casting',
      stdBatchBasisKg: p.stdBatchBasisKg || pBasis,
      stdWastagePct: p.stdWastagePct !== undefined ? p.stdWastagePct : Number(pStd?.wastagePct || 0),
      stdFurnaceOil:
        p.stdFurnaceOil !== undefined
          ? p.stdFurnaceOil
          : Number(((rawKg / pBasis) * Number(pStd?.furnaceOilLtr || 0)).toFixed(2)),
      stdLubeOil:
        p.stdLubeOil !== undefined
          ? p.stdLubeOil
          : Number(((rawKg / pBasis) * Number(pStd?.lubeOilLtr || 0)).toFixed(2)),
      stdCruciblePcs:
        p.stdCruciblePcs !== undefined ? p.stdCruciblePcs : cLife > 0 ? Number((rawKg / cLife).toFixed(3)) : 0
    };
  });

  const inferCategoryExpenseType = (name: string): 'General' | 'Utilities' => {
    const n = name.toLowerCase();
    return n.includes('electric') ||
      n.includes('power') ||
      n.includes('wapda') ||
      n.includes('gas') ||
      n.includes('water') ||
      n.includes('utility') ||
      n.includes('utilities') ||
      n.includes('fuel') ||
      n.includes('diesel')
      ? 'Utilities'
      : 'General';
  };

  if (!Array.isArray(rawState?.expenseCategories)) {
    merged.expenseCategories = DEFAULT_EXPENSE_CATEGORIES.map(c => ({ ...c }));
  } else {
    merged.expenseCategories = rawState.expenseCategories
      .map((c, idx) => {
        const cleanName = String(c.name || '').trim();
        return {
          id: c.id || `EXH-${String(idx + 1).padStart(3, '0')}`,
          name: cleanName,
          expenseType: (c.expenseType === 'Utilities' || c.expenseType === 'General'
            ? c.expenseType
            : inferCategoryExpenseType(cleanName)) as 'General' | 'Utilities',
          defaultAllocationType: c.defaultAllocationType || 'Factory Overhead (Allocatable)',
          defaultCostCenter: c.defaultCostCenter || 'Factory Floor',
          notes: c.notes || ''
        };
      })
      .filter(c => c.name);
  }
  const expCatTypeMap = new Map(
    merged.expenseCategories.map(c => [c.name.toLowerCase(), c.expenseType || inferCategoryExpenseType(c.name)])
  );
  const seenExpCatNames = new Set(merged.expenseCategories.map(c => c.name.toLowerCase()));
  (merged.expenses || []).forEach(ex => {
    const catName = String(ex.category || '').trim();
    if (
      catName &&
      ex.expenseType !== 'Consumable Consumption' &&
      ex.expenseType !== 'Wastage Expense' &&
      !seenExpCatNames.has(catName.toLowerCase())
    ) {
      seenExpCatNames.add(catName.toLowerCase());
      const inferred = inferCategoryExpenseType(catName);
      expCatTypeMap.set(catName.toLowerCase(), inferred);
      merged.expenseCategories.push({
        id: `EXH-${String(merged.expenseCategories.length + 1).padStart(3, '0')}`,
        name: catName,
        expenseType: inferred,
        defaultAllocationType: ex.allocationType || 'Factory Overhead (Allocatable)',
        defaultCostCenter: ex.machineSection || 'Factory Floor',
        notes: ''
      });
    }
  });

  merged.expenses = (merged.expenses || []).map(ex => {
    const catLower = String(ex.category || '').trim().toLowerCase();
    const resolvedType =
      ex.expenseType === 'General' ||
      ex.expenseType === 'Utilities' ||
      ex.expenseType === 'Consumable Consumption' ||
      ex.expenseType === 'Wastage Expense'
        ? ex.expenseType
        : catLower === 'wastage expense'
          ? 'Wastage Expense'
          : ex.consumablePoolId || catLower === 'consumable consumption'
            ? 'Consumable Consumption'
            : expCatTypeMap.get(catLower) || inferCategoryExpenseType(catLower);
    const isAlloc =
      typeof ex.isAllocatedToProduction === 'boolean'
        ? ex.isAllocatedToProduction
        : ex.allocationType === 'Factory Overhead (Allocatable)';
    return {
      ...ex,
      expenseType: resolvedType,
      isAllocatedToProduction: isAlloc
    };
  });

  if (!Array.isArray(rawState?.assets)) {
    merged.assets = rawState?.isBlankInitialized ? [] : DEFAULT_ASSETS.map(a => ({ ...a }));
  } else {
    merged.assets = rawState.assets
      .map((a, idx) => ({
        id: a.id || `AST-${String(idx + 1).padStart(3, '0')}`,
        name: String(a.name || '').trim(),
        category: a.category || 'Machinery & Equipment',
        purchaseDate: a.purchaseDate || new Date().toISOString().slice(0, 10),
        purchaseValue: Math.max(0, Number(a.purchaseValue) || 0),
        locationSection: String(a.locationSection || '').trim() || 'Factory Floor',
        serialOrCode: String(a.serialOrCode || '').trim(),
        status: (a.status === 'Under Maintenance' || a.status === 'Retired' ? a.status : 'Active') as ERPState['assets'][number]['status'],
        notes: a.notes || ''
      }))
      .filter(a => a.name);
  }

  if (!Array.isArray(rawState?.consumableAllocations)) {
    merged.consumableAllocations = [];
  } else {
    merged.consumableAllocations = rawState.consumableAllocations
      .map((a, idx) => ({
        id: String(a.id || `CON-ALLOC-${String(idx + 1).padStart(3, '0')}`),
        entryDate: String(a.entryDate || a.periodTo || new Date().toISOString().slice(0, 10)),
        periodFrom: String(a.periodFrom || ''),
        periodTo: String(a.periodTo || ''),
        poolId: String(a.poolId || ''),
        poolName: String(a.poolName || '').trim(),
        materialId: a.materialId ? String(a.materialId) : undefined,
        unit: String(a.unit || 'Ltr'),
        qtyConsumed: Math.max(0, Number(a.qtyConsumed) || 0),
        unitRate: Math.max(0, Number(a.unitRate) || 0),
        totalCost: Math.max(0, Number(a.totalCost) || 0),
        standardIdFilter: String(a.standardIdFilter || 'All'),
        allocationBasis: (
          a.allocationBasis === 'Raw Melted Weight (kg)' ? 'Raw Melted Weight (kg)' : 'Finished Weight (kg)'
        ) as ERPState['consumableAllocations'][number]['allocationBasis'],
        totalBasisWeightKg: Math.max(0, Number(a.totalBasisWeightKg) || 0),
        actualRatePerKg: Math.max(0, Number(a.actualRatePerKg) || 0),
        stdTargetPerKg:
          a.stdTargetPerKg !== undefined && a.stdTargetPerKg !== null && Number.isFinite(Number(a.stdTargetPerKg))
            ? Number(a.stdTargetPerKg)
            : undefined,
        efficiencyVariancePct:
          a.efficiencyVariancePct !== undefined &&
          a.efficiencyVariancePct !== null &&
          Number.isFinite(Number(a.efficiencyVariancePct))
            ? Number(a.efficiencyVariancePct)
            : undefined,
        batchAllocations: Array.isArray(a.batchAllocations)
          ? a.batchAllocations.map(b => ({
              batchId: String(b.batchId || ''),
              date: String(b.date || ''),
              itemCode: String(b.itemCode || ''),
              itemName: String(b.itemName || ''),
              qtyProduced: Number(b.qtyProduced) || 0,
              basisWeightKg: Number(b.basisWeightKg) || 0,
              sharePct: Number(b.sharePct) || 0,
              allocatedQty: Number(b.allocatedQty) || 0,
              allocatedCost: Number(b.allocatedCost) || 0
            }))
          : [],
        notes: String(a.notes || '')
      }))
      .filter(a => a.poolId || a.poolName);
  }

  if (!Array.isArray(rawState?.adjustments)) {
    merged.adjustments = [];
  } else {
    merged.adjustments = rawState.adjustments
      .map((adj, idx) => ({
        id: String(adj.id || `ADJ-${String(idx + 1).padStart(3, '0')}`),
        date: String(adj.date || new Date().toISOString().slice(0, 10)),
        timestamp: String(adj.timestamp || ''),
        entryKind: (adj.entryKind || 'Raw Material Adjustment') as ERPState['adjustments'][number]['entryKind'],
        targetModule: String(adj.targetModule || ''),
        targetRef: String(adj.targetRef || ''),
        targetLabel: String(adj.targetLabel || ''),
        direction: (
          adj.direction === 'Increase (+)' || adj.direction === 'Decrease (-)' || adj.direction === 'Deleted / Reversed'
            ? adj.direction
            : 'Increase (+)'
        ) as ERPState['adjustments'][number]['direction'],
        qtyDelta: Number(adj.qtyDelta) || 0,
        unit: String(adj.unit || ''),
        amountDelta: Number(adj.amountDelta) || 0,
        reason: String(adj.reason || ''),
        snapshotSummary: String(adj.snapshotSummary || ''),
        postedBy: String(adj.postedBy || 'Operator')
      }))
      .filter(adj => adj.targetModule || adj.targetRef || adj.reason);
  }

  return merged;
}

export function scopeStorageId(uid?: string, bizId?: string): string | undefined {
  if (!uid) return undefined;
  const cleanBiz = bizId && bizId !== 'default' ? bizId : '';
  return cleanBiz ? `${uid}__${cleanBiz}` : uid;
}

export function getUserStorageKey(uid?: string, bizId?: string): string {
  const scoped = scopeStorageId(uid, bizId);
  return scoped ? `${STORAGE_KEY}_${scoped}` : STORAGE_KEY;
}

export function getPendingUploadKey(uid: string, bizId?: string): string {
  const scoped = scopeStorageId(uid, bizId) || uid;
  return `${STORAGE_KEY}_pending_${scoped}`;
}

export interface PendingUploadMeta {
  pending: boolean;
  queuedAt: string;
}

export function getPendingUploadMeta(uid: string, bizId?: string): PendingUploadMeta {
  try {
    const raw = localStorage.getItem(getPendingUploadKey(uid, bizId));
    if (!raw) return { pending: false, queuedAt: '' };
    const parsed = JSON.parse(raw) as Partial<PendingUploadMeta>;
    return {
      pending: Boolean(parsed.pending),
      queuedAt: String(parsed.queuedAt || '')
    };
  } catch {
    return { pending: false, queuedAt: '' };
  }
}

export function setPendingUploadMeta(uid: string, pending: boolean, bizId?: string): void {
  try {
    if (!pending) {
      localStorage.removeItem(getPendingUploadKey(uid, bizId));
      return;
    }
    const payload: PendingUploadMeta = {
      pending: true,
      queuedAt: new Date().toISOString()
    };
    localStorage.setItem(getPendingUploadKey(uid, bizId), JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export const ORIGINAL_STORAGE_KEY = 'foundrycast_erp_original_v1';

export function getUserOriginalStorageKey(uid?: string, bizId?: string): string {
  const scoped = scopeStorageId(uid, bizId);
  return scoped ? `${ORIGINAL_STORAGE_KEY}_${scoped}` : ORIGINAL_STORAGE_KEY;
}

export function loadOriginalState(uid?: string, bizId?: string): ERPState | null {
  try {
    const key = uid ? getUserOriginalStorageKey(uid, bizId) : ORIGINAL_STORAGE_KEY;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return normalizeState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveOriginalState(state: ERPState, uid?: string, bizId?: string): boolean {
  try {
    localStorage.setItem(getUserOriginalStorageKey(uid, bizId), JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export const BUSINESSES_CACHE_KEY = 'foundrycast_businesses_v1';
export const ACTIVE_BUSINESS_KEY = 'foundrycast_active_biz_v1';

export function loadActiveBusinessId(uid: string): string {
  try {
    const raw = localStorage.getItem(`${ACTIVE_BUSINESS_KEY}_${uid}`);
    if (raw && (raw === 'default' || /^biz_[a-zA-Z0-9_-]{1,48}$/.test(raw))) {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'default';
}

export function saveActiveBusinessId(uid: string, bizId: string): void {
  try {
    const clean = bizId && (bizId === 'default' || /^biz_[a-zA-Z0-9_-]{1,48}$/.test(bizId)) ? bizId : 'default';
    localStorage.setItem(`${ACTIVE_BUSINESS_KEY}_${uid}`, clean);
  } catch {
    // ignore
  }
}

export function clearBusinessLocalCache(uid: string, bizId: string): void {
  if (!bizId || bizId === 'default') return;
  try {
    localStorage.removeItem(getUserStorageKey(uid, bizId));
    localStorage.removeItem(getUserOriginalStorageKey(uid, bizId));
    localStorage.removeItem(getPendingUploadKey(uid, bizId));
  } catch {
    // ignore
  }
}

export function countStateRecords(state: Partial<ERPState> | null | undefined): number {
  if (!state) return 0;
  const arr = (x: unknown) => (Array.isArray(x) ? x.length : 0);
  return (
    arr(state.materials) +
    arr(state.standards) +
    arr(state.items) +
    arr(state.customers) +
    arr(state.vendors) +
    arr(state.accounts) +
    arr(state.employees) +
    arr(state.rawMaterials) +
    arr(state.finishedGoods) +
    arr(state.productions) +
    arr(state.consumableAllocations) +
    arr(state.purchases) +
    arr(state.sales) +
    arr(state.audits) +
    arr(state.reconciliations) +
    arr(state.expenses) +
    arr(state.payrolls) +
    arr(state.receipts) +
    arr(state.payments) +
    arr(state.adjustments)
  );
}

export function loadERPState(uid?: string, bizId?: string): ERPState {
  const isSecondary = Boolean(bizId && bizId !== 'default');
  try {
    const raw = uid
      ? localStorage.getItem(getUserStorageKey(uid, bizId))
      : localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const savedOriginal = loadOriginalState(uid, bizId);
      if (savedOriginal) return savedOriginal;
      return isSecondary ? normalizeState(getBlankState()) : normalizeState(getDefaultState());
    }
    return normalizeState(JSON.parse(raw));
  } catch {
    const savedOriginal = loadOriginalState(uid, bizId);
    if (savedOriginal) return savedOriginal;
    return isSecondary ? normalizeState(getBlankState()) : normalizeState(getDefaultState());
  }
}

export function saveERPState(state: ERPState, uid?: string, bizId?: string): boolean {
  try {
    localStorage.setItem(getUserStorageKey(uid, bizId), JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

