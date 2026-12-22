export type RouteId =
  | 'dashboard'
  | 'production'
  | 'finished_goods'
  | 'trading_items'
  | 'raw_materials'
  | 'consumable_inventory'
  | 'wastage_replacement'
  | 'audit'
  | 'sales'
  | 'purchases'
  | 'expenses'
  | 'payroll'
  | 'cash_banks'
  | 'customers_ledger'
  | 'vendors_ledger'
  | 'materials_ledger'
  | 'finished_goods_ledger'
  | 'receipts'
  | 'payments'
  | 'reports'
  | 'configurations'
  | 'sheets_backup'
  | 'updates'
  | 'adjustments';

export type ConfigSubTab =
  | 'materials'
  | 'standards'
  | 'material_history'
  | 'customers'
  | 'vendors'
  | 'accounts'
  | 'employees'
  | 'expenses'
  | 'assets';

export type ReportId =
  | 'RPT-01'
  | 'RPT-02'
  | 'RPT-03'
  | 'RPT-04'
  | 'RPT-05'
  | 'RPT-06'
  | 'RPT-07';

export type OwnershipType = 'Party Material' | 'Own Material';

export type MaterialKind = 'Raw Material' | 'Consumable';

export interface MaterialMaster {
  id: string;
  name: string;
  kind?: MaterialKind;
  unit?: 'KG' | 'Ltr' | 'Pcs' | string;
}

export interface StandardConsumableNorm {
  id: string;
  consumableId: string;
  consumableName: string;
  unit: string;
  rateType: 'per_basis' | 'life_kg';
  rateValue: number;
  poolId?: string;
}

export interface MaterialStandard {
  id: string;
  materialId?: string;
  material: string;
  processType: string;
  isDefault: boolean;
  batchBasisKg: number;
  wastagePct: number;
  furnaceOilLtr: number;
  lubeOilLtr: number;
  crucibleLifeKg: number;
  linkedConsumables?: StandardConsumableNorm[];
  notes: string;
}

export interface StandardLog {
  id: string;
  date: string;
  timestamp: string;
  action: string;
  standardId: string;
  materialId?: string;
  material: string;
  processType?: string;
  changeSummary: string;
}

export interface MaterialHistoryEntry {
  id: string;
  date: string;
  timestamp: string;
  materialId: string;
  materialName: string;
  eventType: string;
  standardId: string;
  details: string;
}

export interface ItemMaster {
  code: string;
  jobWorkId: string;
  name: string;
  category: string;
  unit?: string;
  unitWeightKg: number;
  rateBasis: string;
  defaultJobRate: number;
  defaultOwnRate: number;
  pieceRate?: number;
  purchaseRate?: number;
  standardId?: string;
  linkedRawMaterialId?: string;
  linkedRawMaterial: string;
  ownershipType: OwnershipType;
  customerScope: 'Specific Customer' | 'Any Customer';
  partyName: string;
  assignedEmployeeId?: string;
  assignedEmployeeName?: string;
  assignedMachine?: string;
  stdOutputPerShift?: number;
}

export interface CustomerMaster {
  id: string;
  name: string;
  phone: string;
  city: string;
  openingBalance: number;
}

export interface VendorMaster {
  id: string;
  name: string;
  category: string;
  phone: string;
  openingBalance: number;
}

export interface AccountMaster {
  id: string;
  name: string;
  type: 'Cash' | 'Bank';
  accountNo: string;
  openingBalance: number;
}

export interface EmployeeMaster {
  id: string;
  name: string;
  role: string;
  machine: string;
  wageType: 'Piece-Rate' | 'Daily Wage' | 'Monthly Salary';
  defaultRate: number;
  loanBalance: number;
}

export type ExpenseNature = 'General' | 'Utilities' | 'Consumable Consumption' | 'Wastage Expense';

export interface ExpenseCategoryMaster {
  id: string;
  name: string;
  expenseType?: 'General' | 'Utilities';
  defaultAllocationType: string;
  defaultCostCenter: string;
  notes?: string;
}

export type AssetCategory =
  | 'Machinery & Equipment'
  | 'Dies & Molds'
  | 'Tools & Fixtures'
  | 'Vehicles'
  | 'Building & Premises'
  | 'Office & IT'
  | 'Other';

export type AssetStatus = 'Active' | 'Under Maintenance' | 'Retired';

export interface AssetMaster {
  id: string;
  name: string;
  category: AssetCategory | string;
  purchaseDate: string;
  purchaseValue: number;
  locationSection: string;
  serialOrCode: string;
  status: AssetStatus;
  notes?: string;
}

export interface RawMaterialPool {
  id: string;
  name: string;
  category: string;
  standardId?: string;
  materialId?: string;
  ownershipType: OwnershipType;
  partyName: string;
  qty: number;
  unit: 'KG' | 'Ltr' | 'Pcs' | string;
  avgRate: number;
  openingDate?: string;
}

export interface FinishedGoodStock {
  id: string;
  itemCode: string;
  itemName: string;
  ownershipType: OwnershipType;
  partyName: string;
  qty: number;
  unitWeightKg: number;
  openingDate?: string;
}

export interface ProductionConsumableUsage {
  consumableId: string;
  consumableName: string;
  poolId?: string;
  poolName?: string;
  unit: string;
  stdQty: number;
  usedQty: number;
}

export interface ProductionBatch {
  id: string;
  date: string;
  standardId?: string;
  standardMaterial?: string;
  materialId?: string;
  processType?: string;
  stdBatchBasisKg?: number;
  ownershipType: OwnershipType;
  partyName: string;
  rawMaterialId?: string;
  rawMaterialName: string;
  itemCode: string;
  itemName: string;
  qtyProduced: number;
  unitWeightKg: number;
  rawUsedKg: number;
  finishedWeightKg: number;
  wastageKg: number;
  wastagePct: number;
  stdWastagePct: number;
  furnaceOilUsed: number;
  stdFurnaceOil: number;
  lubeOilUsed: number;
  stdLubeOil: number;
  crucibleUsedPcs: number;
  stdCruciblePcs: number;
  linkedConsumablesUsed?: ProductionConsumableUsage[];
  machine: string;
  operatorName: string;
  notes: string;
}

export type ConsumableAllocationBasis = 'Finished Weight (kg)' | 'Raw Melted Weight (kg)';

export interface ConsumableBatchAllocationShare {
  batchId: string;
  date: string;
  itemCode: string;
  itemName: string;
  qtyProduced: number;
  basisWeightKg: number;
  sharePct: number;
  allocatedQty: number;
  allocatedCost: number;
}

export interface ConsumableAllocationRecord {
  id: string;
  entryDate: string;
  periodFrom: string;
  periodTo: string;
  poolId: string;
  poolName: string;
  materialId?: string;
  unit: string;
  qtyConsumed: number;
  unitRate: number;
  totalCost: number;
  standardIdFilter: string;
  allocationBasis: ConsumableAllocationBasis;
  totalBasisWeightKg: number;
  actualRatePerKg: number;
  stdTargetPerKg?: number;
  efficiencyVariancePct?: number;
  batchAllocations: ConsumableBatchAllocationShare[];
  notes: string;
}

export interface UnitCostEntry {
  id: string;
  itemCode: string;
  itemName: string;
  mode: 'Job-Work (Party Material)' | 'Own Material Sale' | string;
  standardId?: string;
  standardMaterial?: string;
  unitWeightKg: number;
  rawMetalRatePerKg: number;
  wastagePct: number;
  furnaceOilCostPerPc: number;
  lubeOilCostPerPc: number;
  crucibleCostPerPc: number;
  directLaborPerPc: number;
  factoryOverheadPerPc: number;
  sellingRatePerPc: number;
}

export interface PurchaseRecord {
  id: string;
  date: string;
  ownershipType: OwnershipType;
  category: string;
  vendorOrParty: string;
  rawMaterialId?: string;
  standardId?: string;
  materialId?: string;
  materialName: string;
  qty: number;
  unit: string;
  rate: number;
  totalAmount: number;
  paymentStatus: string;
  accountId: string;
  notes: string;
}

export interface SaleAssemblyComponent {
  itemCode: string;
  itemName: string;
  jobWorkId?: string;
  qty: number;
  unitWeightKg: number;
  bookWeightKg: number;
}

export interface AuditVarianceAllocation {
  itemCode?: string;
  itemName?: string;
  materialId: string;
  materialName: string;
  adjustmentQtyKg: number;
}

export interface SaleRecord {
  id: string;
  date: string;
  entryType: 'Sale' | 'Return';
  saleMode: 'Job-Work Labor' | 'Own Material Sale';
  ownershipType: OwnershipType;
  customerName: string;
  itemCode: string;
  jobWorkId?: string;
  itemName: string;
  isAssembly?: boolean;
  assemblyName?: string;
  assemblyComponents?: SaleAssemblyComponent[];
  qty: number;
  unitWeightKg: number;
  bookWeightKg: number;
  ourScaleWeightKg: number;
  customerScaleWeightKg: number;
  varianceKg: number;
  variancePct: number;
  auditStatus: string;
  rateBasis: string;
  rate: number;
  totalAmount: number;
  accountId?: string;
  paymentMode?: string;
  verifiedQty?: number;
  verifiedWeightVarianceKg?: number;
  notes: string;
}

export interface AuditCase {
  id: string;
  date: string;
  sourceRef: string;
  partyName: string;
  itemName: string;
  isAssembly?: boolean;
  assemblyComponents?: Array<SaleAssemblyComponent & { verifiedQty?: number }>;
  qtyDispatched: number;
  unitWeightKg: number;
  bookWeightKg: number;
  customerScaleWeightKg: number;
  varianceKg: number;
  pieceCountVerified: string;
  verifiedQty?: number;
  verifiedBookWeightKg?: number;
  verifiedWeightVarianceKg?: number;
  reasonCode: string;
  adjustmentTarget: string;
  adjustmentQtyKg: number;
  adjustmentQtyPcs?: number;
  adjustmentMaterialId?: string;
  adjustmentAllocations?: AuditVarianceAllocation[];
  postingEffect?: string;
  adjustmentPostedAt?: string;
  status: 'Open Investigation' | 'Approved' | 'Rejected';
  reviewerNotes: string;
}

export interface PhysicalReconciliation {
  id: string;
  date: string;
  standardId?: string;
  standardMaterial?: string;
  materialId: string;
  materialName: string;
  unit: string;
  bookStock: number;
  physicalStock: number;
  varianceQty: number;
  rate: number;
  varianceValue: number;
  reason: string;
  postedBy: string;
}

export interface ConsumptionFlag {
  id: string;
  recId: string;
  date: string;
  standardId?: string;
  materialId: string;
  materialName: string;
  unit: string;
  varianceQty: number;
  currentDefaultRate: number;
  suggestedLiveRate: number;
  rateLabel: string;
  reason: string;
  status: 'Pending' | 'Updated' | 'Skipped' | 'Superseded';
  resolvedAt: string;
}

export interface ItemWeightFlag {
  id: string;
  auditId: string;
  sourceRef: string;
  date: string;
  itemCode: string;
  itemName: string;
  currentUnitWeightKg: number;
  suggestedUnitWeightKg: number;
  verifiedQty: number;
  customerScaleWeightKg: number;
  varianceKg: number;
  adjustmentKg: number;
  rawMaterialName: string;
  status: 'Pending' | 'Updated' | 'Dismissed' | 'Superseded';
  resolvedAt: string;
}

export interface ExpenseRecord {
  id: string;
  date: string;
  periodFrom?: string;
  periodTo?: string;
  expenseType?: ExpenseNature;
  isAllocatedToProduction?: boolean;
  category: string;
  description: string;
  allocationType: string;
  allocationBasis?: string;
  standardIdFilter?: string;
  machineSection: string;
  amount: number;
  accountId: string;
  consumablePoolId?: string;
  consumablePoolName?: string;
  consumableQty?: number;
  consumableUnit?: string;
  consumableRate?: number;
  utilityUnits?: number;
  utilityUnitLabel?: string;
  targetPartyPoolId?: string;
  targetPartyPoolName?: string;
}

export interface PayrollRecord {
  id: string;
  date: string;
  employeeId: string;
  employeeName: string;
  machine: string;
  wageType: string;
  sourceModule?: string;
  batchRef: string;
  itemCode?: string;
  itemName?: string;
  qtyOrDays: number;
  rate: number;
  grossWages: number;
  advanceDeduction: number;
  netPayable: number;
  paymentStatus: 'Paid' | 'Pending Approval';
  accountId: string;
}

export interface ReceiptRecord {
  id: string;
  date: string;
  customerName: string;
  amount: number;
  accountId: string;
  mode: string;
  reference: string;
  notes: string;
}

export interface PaymentRecord {
  id: string;
  date: string;
  vendorName: string;
  amount: number;
  accountId: string;
  mode: string;
  reference: string;
  notes: string;
}

export type AdjustmentEntryKind =
  | 'Raw Material Adjustment'
  | 'Finished Goods Adjustment'
  | 'Customer Balance Adjustment'
  | 'Vendor Balance Adjustment'
  | 'Employee Loan Adjustment'
  | 'Cash / Bank Adjustment'
  | 'Entry Deletion';

export interface AdjustmentRecord {
  id: string;
  date: string;
  timestamp: string;
  entryKind: AdjustmentEntryKind;
  targetModule: string;
  targetRef: string;
  targetLabel: string;
  direction: 'Increase (+)' | 'Decrease (-)' | 'Deleted / Reversed';
  qtyDelta: number;
  unit: string;
  amountDelta: number;
  reason: string;
  snapshotSummary: string;
  postedBy: string;
}

export interface ERPState {
  isBlankInitialized: boolean;
  materials: MaterialMaster[];
  standards: MaterialStandard[];
  standardLogs: StandardLog[];
  materialHistory: MaterialHistoryEntry[];
  items: ItemMaster[];
  customers: CustomerMaster[];
  vendors: VendorMaster[];
  accounts: AccountMaster[];
  employees: EmployeeMaster[];
  rawMaterials: RawMaterialPool[];
  finishedGoods: FinishedGoodStock[];
  productions: ProductionBatch[];
  consumableAllocations: ConsumableAllocationRecord[];
  unitCosts: UnitCostEntry[];
  purchases: PurchaseRecord[];
  sales: SaleRecord[];
  audits: AuditCase[];
  reconciliations: PhysicalReconciliation[];
  consumptionFlags: ConsumptionFlag[];
  itemWeightFlags: ItemWeightFlag[];
  expenseCategories: ExpenseCategoryMaster[];
  assets: AssetMaster[];
  expenses: ExpenseRecord[];
  payrolls: PayrollRecord[];
  receipts: ReceiptRecord[];
  payments: PaymentRecord[];
  adjustments: AdjustmentRecord[];
}

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastMessage {
  id: string;
  message: string;
  type: ToastType;
}

export interface BusinessProfile {
  id: string;
  name: string;
  subtitle?: string;
  createdAt: string;
}

