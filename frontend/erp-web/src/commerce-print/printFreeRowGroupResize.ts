import { freeRowHeaderField, type FreeRowBand, type FreeRowField, type FreeRowFieldId } from "./printRowsLayout";

export type FreeRowResizeMember = { id: FreeRowFieldId; header: boolean };

export function resizeFreeRowGroup(
  band: FreeRowBand, headerMm: number, selection: readonly FreeRowResizeMember[], requestedWidth: number, requestedHeight: number,
): FreeRowBand | null {
  if (selection.length < 2 || !Number.isFinite(requestedWidth) || !Number.isFinite(requestedHeight)) return null;
  const members = selection.map(({ id, header }) => ({
    id, header, field: header ? freeRowHeaderField(band, id, headerMm) : band.fields[id],
  })).filter((member): member is FreeRowResizeMember & { field: FreeRowField } => !!member.field);
  if (members.length !== selection.length) return null;
  const width = Math.max(...members.map(({ field }) => 1 - field.width),
    Math.min(Math.round(requestedWidth), ...members.map(({ field }) => 100 - field.x - field.width)));
  const height = Math.max(...members.map(({ field }) => 1 - field.height),
    Math.min(Math.round(requestedHeight), ...members.map(({ field, header }) => (header ? headerMm : band.heightMm) - field.y - field.height)));
  if (!width && !height) return null;

  const fields = { ...band.fields }, headerFields = { ...band.headerFields };
  const selectedHeaders = new Set(members.filter(member => member.header).map(member => member.id));
  for (const { id, header, field } of members) {
    if (!header && width && !selectedHeaders.has(id) && !headerFields[id]) {
      // An unselected inherited header must not follow a grouped resize of its body field.
      headerFields[id] = freeRowHeaderField(band, id, headerMm);
    }
    (header ? headerFields : fields)[id] = { ...field, width: field.width + width, height: field.height + height };
  }
  return { ...band, fields, ...(Object.keys(headerFields).length ? { headerFields } : {}) };
}
