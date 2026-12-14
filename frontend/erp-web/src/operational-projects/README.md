# Operational projects UI

`OperationalProjectsPage.tsx` owns the register, filters, dashboard, and create/import. The register stays mounted in the workspace while a validated `project-detail:<UUID>` tab owns a single project's editable details, summaries, and operational actions. State and dirty-close handling are isolated per record. Successful project mutations refresh the register without resetting its query state. The editor does not override the server's project, task, scope, or accounting rules.
