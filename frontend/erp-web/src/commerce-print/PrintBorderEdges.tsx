import { rowEdges } from "./printRowsLayout";

type Edge = typeof rowEdges[number];
const names = ["Üst", "Sağ", "Alt", "Sol"] as const;

export function PrintBorderEdges({ selections, label = "Kenarlık kenarları", onChange }: {
  selections: readonly (readonly Edge[])[];
  label?: string;
  onChange: (edit: (edges: readonly Edge[]) => Edge[]) => void;
}) {
  const state = (matches: (edges: readonly Edge[]) => boolean) => {
    const count = selections.filter(matches).length;
    return count === 0 ? false : count === selections.length ? true : "mixed";
  };
  return <div className="nx-print-property-edges" role="group" aria-label={label}>
    <button type="button" data-border-choice="none" aria-label="Kenarlık yok" title="Kenarlık yok"
      aria-pressed={state(edges => !edges.length)} onClick={() => onChange(() => [])}>
      <span aria-hidden="true" data-edge="none" />
    </button>
    <button type="button" data-border-choice="all" aria-label="Tüm kenarlıklar" title="Tüm kenarlıklar"
      aria-pressed={state(edges => edges.length === rowEdges.length)} onClick={() => onChange(() => [...rowEdges])}>
      <span aria-hidden="true" data-edge="all" />
    </button>
    {rowEdges.map((edge, i) => {
      const pressed = state(edges => edges.includes(edge));
      return <button type="button" key={edge} data-border-choice={edge} title={names[i] + " kenarlık"}
        aria-label={names[i]} aria-pressed={pressed}
        onClick={() => onChange(edges => pressed === true ? edges.filter(value => value !== edge) : [...new Set([...edges, edge])])}>
        <span aria-hidden="true" data-edge={edge} />
      </button>;
    })}
  </div>;
}
