import { recordIdOf } from "../pageNavigation";

const detailPrefix = "project-detail:";
export function projectDetailKey(id: string): string | null {
  const guid = recordIdOf(id);
  return guid ? detailPrefix + guid : null;
}
export function projectIdFromPage(page: string): string | null {
  return page.startsWith(detailPrefix) ? recordIdOf(page.slice(detailPrefix.length)) : null;
}
export const PROJECT_REFRESH_EVENT = "nexora:project-refresh";
