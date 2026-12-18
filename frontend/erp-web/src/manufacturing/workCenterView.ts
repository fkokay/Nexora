import { recordIdOf, setPageParams } from "../pageNavigation";

export const WORK_CENTER_LIST = "manufacturing-work-centers";
export const WORK_CENTER_VIEW = "manufacturing-work-center-view";
export const WORK_CENTER_VIEW_TITLE = "İş Merkezi Görüntüleme";
export const WORK_CENTER_LIST_API = "/api/manufacturing/work-centers/";

export type WorkCenter = {
  id: string;
  code: string;
  name: string;
  capacityMinutesPerDay: number;
  laborCostPerHourBase: number;
  overheadCostPerHourBase: number;
  workingDaysMask: number;
  isActive: boolean;
  shiftStartMinuteOfDay: number;
  shiftEndMinuteOfDay: number;
};

export function openWorkCenterView(value: string, navigate: (page: typeof WORK_CENTER_VIEW, label?: string) => void) {
  const id = recordIdOf(value);
  if (!id) return;
  setPageParams(WORK_CENTER_VIEW, { id });
  navigate(WORK_CENTER_VIEW, WORK_CENTER_VIEW_TITLE);
}

export function workCenterFromList(items: unknown, selectedId: string): WorkCenter | null {
  if (!Array.isArray(items)) throw new Error("İş merkezi listesi geçersiz.");
  const matches = items.filter((item) => item && recordIdOf(item.id) === selectedId);
  if (!matches.length) return null;
  const row = matches[0] as Partial<WorkCenter>;
  if (matches.length !== 1 || typeof row.code !== "string" || !row.code.trim() || typeof row.name !== "string" || !row.name.trim()
    || typeof row.isActive !== "boolean" || ![
      row.capacityMinutesPerDay, row.laborCostPerHourBase, row.overheadCostPerHourBase,
      row.workingDaysMask, row.shiftStartMinuteOfDay, row.shiftEndMinuteOfDay,
    ].every(value => typeof value === "number" && Number.isFinite(value) && value >= 0)) throw new Error("İş merkezi kaydı geçersiz.");
  return row as WorkCenter;
}
