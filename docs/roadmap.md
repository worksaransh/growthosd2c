# Phase 1 Roadmap

Implementation order per the project brief — discovery and architecture before code, one
milestone at a time, each as its own clean commit.

| Step | Milestone | Status |
|---|---|---|
| 1 | Inspect provided files | DONE — directory confirmed empty, nothing to inspect yet |
| 2 | Requirement discovery (business fundamentals) | IN PROGRESS — Business question group sent |
| 3 | Data inventory (per uploaded file) | BLOCKED — needs first file uploads |
| 4 | Missing-data checklist | PARTIAL — generic D2C gaps identified in first response; will be refined against real files |
| 5 | Metric definitions | DRAFTED — see [metric-definitions.md](./metric-definitions.md), will firm up as sources confirm which inputs actually exist |
| 6 | Database architecture | NOT STARTED |
| 7 | ERD | NOT STARTED |
| 8 | Import architecture (upload → detect → preview → map → validate → dedupe → import) | NOT STARTED |
| 9 | Data normalization | NOT STARTED |
| 10 | Dashboard wireframe | NOT STARTED |
| 11 | UI system | NOT STARTED |
| 12 | Phase 1 implementation | NOT STARTED |
| 13 | Testing (incl. reconciliation test cases) | NOT STARTED |
| 14 | Data reconciliation | NOT STARTED |
| 15 | Performance optimization | NOT STARTED |
| 16 | Phase 2 API/MCP architecture | NOT STARTED (design-compatible from step 6 onward, built later) |

## Suggested commit/milestone sequence (once implementation starts)

`init-project` → `database-foundation` → `import-engine` → `shopify-import` →
`marketing-import` → `shipping-import` → `payment-import` → `inventory-import` →
`analytics-engine` → `executive-dashboard` → `marketing-dashboard` → `operations-dashboard` →
`profitability-dashboard` → `alerts` → `reports` → `phase-2-connector-framework`

Each is a scoped, reviewable commit — not a single giant change.
