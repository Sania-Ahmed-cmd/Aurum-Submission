export type InventoryStatus = "Available" | "Booked" | "Blocked" | "On Hold" | "Cancelled";

export interface UnitHistoryEntry {
  status: InventoryStatus;
  date: string;
  note: string;
}

export interface InventoryUnit {
  approvals?: { id: string; percent: number }[];
  id: string;
  code: string;
  projectId: string;
  projectName: string;
  projectLocation: string;
  towerId: string;
  towerName: string;
  floor: number;
  configuration: "1 BHK" | "2 BHK" | "3 BHK" | "4 BHK";
  areaSqFt: number;
  facing: "North" | "East" | "South" | "West" | "North-East";
  view: "Garden" | "City skyline" | "Pool" | "Sea glimpse";
  basePrice: number;
  currentPrice: number;
  status: InventoryStatus;
  displayStatus?: InventoryStatus | "Unreleased";
  releasePhase: string;
  releasePhaseReleased: boolean;
  history: UnitHistoryEntry[];
  adminDetails?: { buyerName: string | null; buyerPhone: string | null; buyerEmail: string | null; representative: string | null; bookedAt: string | null; bookedPrice: number | null; holdActor: string | null; holdReason: string | null; holdCreatedAt: string | null; holdExpiresAt: string | null; statusReason: string | null };
}

export interface InventoryTower {
  id: string;
  code: string;
  name: string;
  floors: number;
  unitsPerFloor: number | null;
}

export interface InventoryProject {
  id: string;
  name: string;
  location: string;
  towers: InventoryTower[];
}
