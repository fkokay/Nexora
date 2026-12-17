const settingsRoutes = {
  settings: "general",
  "settings-series": "series",
  "settings-members": "access-members",
  "settings-e-transactions": "e-transactions",
  "settings-notifications": "notifications",
  "settings-storage": "storage",
  "settings-system": "system",
  "ai-settings": "ai-settings",
} as const;

/** Deep links keep their route keys, but all of them render the same settings shell. */
export function settingsCategoryForRoute(page: string): string | undefined {
  return Object.hasOwn(settingsRoutes, page) ? settingsRoutes[page as keyof typeof settingsRoutes] : undefined;
}
