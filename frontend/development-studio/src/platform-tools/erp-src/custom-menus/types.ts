export type Target = { page: string; label: string }
export type Entry = { id: string; code: string; label: string; targetPage: string; targetLabel: string; position: number }
export type MenuItem = { page: string; defaultLabel: string; group: string; label: string | null; hidden: boolean; defaultPosition: number }
export type MenuLayout = { revision: number; items: MenuItem[] }
export type Selection = { kind: "standard"; page: string } | { kind: "custom"; id: string }
