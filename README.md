# SailPoint PS Scoping Studio

A browser-only tool for scoping SailPoint Identity Security Cloud professional services engagements. It turns a list of applications and a questionnaire into hours, weeks, a price, a timeline and client-ready documents.

Everything runs in the browser. Projects are saved in local storage, and no server or account is needed.

## What it does

The estimate follows the ISC Services Estimation Worksheet 4.2. Each worksheet step is a tab:

1. **Start** - import an uploaded document or pasted notes, get suggested applications and questions, and set the customer and project basics.
2. **Applications** - list each target application and authoritative source with its quantity, connector type, write type and options (certs, password management, automated LCM, access request, SOD). Shared settings apply to all rows, and an authentication source adds a fixed 8 hours.
3. **Project parameters** - pace, team size, architect and implementer counts, rate card location or blended rate, contingency, testing and overhead percentages, go-live and weekend options.
4. **Timeline** - a Gantt chart of the plan. Bars can be renamed, moved and resized. Each go-live release has its own UAT, go-live and support bars.
5. **Refine Assumptions** - adjustable project-wide quantities such as lifecycle events, birthright roles and requestable items, each with the reason it was changed.
6. **Detailed Breakdown** - every worksheet line with its quantity, hours per unit and total hours.
7. **Scope Summary** - roles, weeks, cost and fixed-price view.
8. **Price Book** - SKUs and fees, with currency conversion.
9. **What-If** - enter a target price and the simulator tags, defers and adjusts scope to reach it, within an hourly-rate floor. Nothing changes until you apply the plan, and Undo and Reset are available.
10. **Review and Documents** - flags to resolve or acknowledge, versions, and exports.

The Review tab and the header show a live price. The "Versions" button turns green when the current scope matches the published version.

### Outputs

- Budgetary quote and summary PDF
- Statement of Work (Word)
- Proposal deck (PowerPoint)
- Timeline as PDF, PNG or CSV
- Kickoff brief
- Partner summary
- Excel-compatible spreadsheet export
- Saved projects as JSON, for sharing or import

## Getting started

Requirements: a current Node.js LTS release (22 or later recommended) and npm.

```bash
npm install
npm run dev        # http://localhost:5173, or the port Vite reports
```

Other scripts:

| Command | Purpose |
| --- | --- |
| `npm run build` | Type-check with `tsc`, then produce a static build in `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run the Vitest suite |
| `npx tsc --noEmit` | Type-check only |

The build output in `dist/` is static. Any static host can serve it.

## Project layout

```
index.html              entry page
src/
  App.tsx               tab shell, header, scope management
  main.tsx              React entry point
  styles.css            all styling
  components/           one file per tab or panel (apps, scope, timeline, whatif, review, ...)
  data/                 static reference data: worksheet lines, connectors, rate card, price book, countries, auth sources
  lib/
    engine.ts           the estimation engine: calculate(project) -> Estimate
    model.ts            Project, AppLine and Estimate types
    defaults.ts         default parameters, assumed worksheet quantities, new-project factories
    timeline.ts         Gantt plan derived from the estimate
    whatif.ts           target-price planner (deferrals, offshore, rate cuts, floor)
    pdf.ts, docx.ts, pptx.ts, sow.ts, narrative.ts, kickoffbrief.ts, timelineexport.ts
                        document and export builders
    quickstart.ts, import.ts, extract.ts
                        reading uploaded documents and suggesting scope
    *.test.ts           unit tests next to the code they cover
    __fixtures__/       worksheet example projects and workbook differential cases
```

## How the estimate works

1. **Step 1 - applications.** Each application row looks up its connector type. The connector table gives source, provisioning, certification, password, LCM and access-request complexity, plus licence, VA and migration scoring.
2. **Step 2 - worksheet lines.** Each line's quantity is either calculated from the application rows (for example, the number of sources per complexity tier) or entered. Hours are quantity multiplied by hours per unit, with separate standard and SaaS-upgrade values for migrations.
3. **Contingency, testing and overhead.** Contingency (default 20%) applies to the worksheet hours. Testing and overhead are percentages of the implementation hours.
4. **Team and weeks.** Hours are split between the solution architect and implementers by their weekly capacity for the chosen pace. Weeks are the total technical hours divided by the team's weekly hours.
5. **Roles and price.** Project lead and leadership hours scale with weeks. Each role is priced at its rate card rate or the blended rate. Fixed-price is shown separately.

The engine is checked against the worksheet in two ways:

- **Golden examples** (`src/lib/__fixtures__/examples.json`): four real projects with the worksheet's expected values.
- **Workbook differential** (`src/lib/excel-diff.test.ts`): 366 scopes recalculated in the actual Excel workbook, including single changes to each option, connector tier, quantity and questionnaire input. The engine matches the workbook to the hour and the dollar for every scope.

Known intentional differences from the workbook: the authentication source line, identity profiles, design weeks and the reason/assumption layer are additions that the workbook does not include.

## Data and privacy

- Projects are saved in the browser's local storage on the machine that created them. There is no account or backend in this repository.
- Company, logo and web lookups are separate features in `src/lib/websearch.ts` and `src/lib/logoverify.ts`. Check those modules before relying on the app in a restricted network.

## Development notes

- TypeScript strict mode, React 19, Vite 8, Vitest 5.
- Put new calculations in `src/lib/engine.ts` (or a helper it calls) with a test beside it. UI components should only read from the `Estimate` and write to the `Project`.
- Keep the worksheet mapping in `src/data/lines.ts` and `src/data/connectors.ts` in sync with the workbook. The `excel-diff` tests fail if they drift.
