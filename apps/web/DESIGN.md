# Agent Evals interface: design system

The system-level design (architecture, statistics, data model) is `docs/DESIGN.md`. This file holds the visual decisions for `apps/web`: direction, tokens, components and the product patterns built from them.

## Direction

**The category standard, executed at full craft.** I chose a conventional, professional product UI over a themed one. Two references set the bar:

- HighLevel's own product UI, which the reviewers work in daily.
- The leading agent-eval platforms (Braintrust, LangSmith, Langfuse), whose structure engineers already know.

The work is in the details: alignment, spacing, type, states, and making uncertainty legible.

Built with shadcn-vue (style `reka-nova`) on Reka UI primitives and Tailwind CSS v4. Components live in `src/components/ui` and are owned code, adjusted to these tokens rather than wrapped.

What it borrows from the eval platforms, and where:

| Pattern                                                                           | Source                      | Here                                                |
| --------------------------------------------------------------------------------- | --------------------------- | --------------------------------------------------- |
| Baseline-relative comparison, regressions and improvements counted and filterable | LangSmith comparison view   | Task matrix filters: Improved, Regressed, Unchanged |
| Summary table, metrics as rows and configs as columns                             | Braintrust summary layout   | Comparison table on the report                      |
| Item × run matrix with deltas                                                     | Langfuse experiment compare | Task × trial matrix                                 |
| Detail panel showing trace, scores, input and output                              | LangSmith, Inspect View     | Run inspector                                       |

What none of them leads with, and this product does: a verdict sentence with its interval.

## Principles

1. **Uncertainty first.** A difference is never shown without its interval, the number of tasks and what the data cannot rule out.
2. **One click to evidence.** Every aggregate links down: verdict, then task, then run, then check, then trace step.
3. **Explain in place.** Numbers carry a tooltip or a sentence; nobody leaves the screen to find out what "pass^3" means.
4. **Cost beside quality.** Cost per run appears wherever pass rate does.
5. **Familiar before clever.** Standard navigation, tables, tabs and form controls. The tool disappears into the task.

## Tokens

All colours are CSS variables in `src/styles/globals.css` (OKLCH), mapped into Tailwind with `@theme inline`, with a light set on `:root` and a dark set on `.dark`. Every text pairing is checked for WCAG AA on the surface it sits on, in both themes; the ratios are in the stylesheet's comments.

**Themes.** The system appearance sets the first visit. A single top-bar button then switches between light and dark and persists the choice. A 950 ms circular reveal starts at the button when view transitions are supported and reduced motion is off. A script in `index.html` sets the `dark` class before the first paint, so the page never flashes the wrong theme; `src/lib/theme.ts` owns the setting after that. Dark mode keeps light mode's layering: the canvas is darkest, cards sit above it and popovers above those. Fills that carry white text (primary buttons, the destructive button at 60%) keep their light-mode strength; text and icon colours step lighter.

### Neutrals and brand

| Token                | Light                    | Dark              | Use                                                             |
| -------------------- | ------------------------ | ----------------- | --------------------------------------------------------------- |
| `--background`       | white                    | zinc-900          | Cards, the header bar and dialogs                               |
| `--canvas`           | cool grey, L 0.968       | zinc-950          | The app canvas behind the cards                                 |
| `--subtle`           | zinc-50                  | between the two   | Recessed surfaces inside cards: table headers, code, file lists |
| `--sidebar`          | white                    | just above canvas | The sidebar, separated from the canvas by a border              |
| `--border`           | zinc-200                 | zinc-800          | Hairlines, table rules, card edges                              |
| `--foreground`       | zinc-950                 | zinc-100          | Text                                                            |
| `--muted-foreground` | zinc-500, darker (4.7:1) | zinc-400 (6.7:1)  | Secondary text and captions, readable on the canvas too         |
| `--primary`          | blue-600                 | blue-600          | Fills: primary buttons, selection, active indicators            |
| `--primary-strong`   | blue-700 (6.8:1)         | blue-400 (6.7:1)  | Text, links and icons in the primary colour                     |
| `--primary-soft`     | blue tint                | deep blue tint    | Behind icon chips and selected rows                             |
| `--mark`             | zinc-300                 | zinc-600          | Zero lines, hatching, dashed and slashed cells, inactive dots   |

### Semantic

| Meaning                  | Fill         | Text                | Notes                                                                              |
| ------------------------ | ------------ | ------------------- | ---------------------------------------------------------------------------------- |
| Baseline arm             | slate-500    | slate-600           | Always paired with the word "Baseline"                                             |
| Candidate arm            | blue-600     | blue-700            | Always paired with "Candidate"; never a generic accent                             |
| Passed                   | emerald-600  | emerald-700 (5.5:1) | Filled square or check icon                                                        |
| Failed                   | red-600      | red-700             | Outlined square or x icon                                                          |
| Errored                  | amber-500    | amber-700 (5.0:1)   | Hatched square or warning icon; excluded from statistics                           |
| Cancelled, queued        | zinc-300     | zinc-500            | Slashed or dashed square                                                           |
| Experiment completed     | zinc         | zinc-500            | Neutral: green is kept for results, never for "finished"                           |
| Better, worse            | emerald, red |                     | Verdict only, never decoration                                                     |
| No detectable difference | zinc         |                     | A first-class result, not a warning                                                |
| Same (within ±10 pts)    | zinc         |                     | The whole interval sits inside the equivalence margin; neutral, like no difference |
| Interim (running)        | outlined     |                     | "So far: …" on a neutral chip; a result can change until the experiment completes  |
| Insufficient data        | amber        |                     |                                                                                    |

State is never carried by colour alone: every badge and cell has an icon or pattern and a word or accessible label. In dark mode the fills step to the 500 shades, text to the 400 shades and soft backgrounds to the 950 shades.

### Type

- **Geist Variable** for everything; **Geist Mono Variable** only for identifiers, code, traces and file contents.
- Numbers in tables use `tabular-nums`.
- Scale: 12 (captions, matrix labels) · 13 (tables, data) · 14 (body, controls) · 16 (lead sentences) · 20 (section titles) · 24 (page titles).
- Weights 400, 500 and 600; headings 600 with -0.01em tracking.
- Prose stays within 70ch.

### Space, shape, depth, motion

- **Spacing:** a 4px base. Page padding 24px (32px on wide screens), 24px between sections, 16–20px inside panels. Table rows are 40px; matrix cells are 20px squares with a 4px gap, so every run has a 24px target zone (WCAG 2.5.8).
- **Shape:** radius 8px for panels and inputs, 6px for buttons and badges.
- **Depth:** borders first. Panels get no shadow; popovers and dialogs get an offset, blurred shadow.
- **Motion:** 150–350ms, and only to show that something changed: never on page load (a product loads into a task; nobody wants to watch it arrive), never as decoration. Two libraries, each with one job:
  - `motion-v` for shared-element motion: the sidebar's active background and each tab bar's underline slide to the new item (`layoutId`, one soft spring from `src/lib/motion.ts`).
  - `@formkit/auto-animate` (`v-auto-animate`) for lists that change under the reader: table bodies and lists animate rows in, out and into their new order when filters, sorting or live runs change them.
  - `MotionConfig reduced-motion="user"` wraps the app, so `prefers-reduced-motion` turns the transforms off; auto-animate honours it too. Running cells pulse unless it is set.
- **Browser surfaces are themed:**
  - Focus ring: 2px solid primary, offset 2px (at 50% it fell below the 3:1 that WCAG 1.4.11 asks of focus indicators).
  - Selection: primary at 15%.
  - Caret: primary.
  - Scrollbars: thin, zinc.

## Components

From shadcn-vue: Sidebar, Breadcrumb, Button, Badge, Table, Tabs, Tooltip, Hover Card, Dialog, Alert Dialog, Sheet, Select, Input, Textarea, Switch, Checkbox, Toggle Group, Skeleton, Progress, Scroll Area, Collapsible, Dropdown Menu, Empty, Alert, Sonner.

Product components (`src/components`), each a single responsibility:

| Component                                    | What it shows                                                                                   |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `VerdictSummary`                             | The verdict sentence, interval bar, task count and detectable effect                            |
| `IntervalBar`                                | An SVG estimate with its 95% interval on a zero-centred scale                                   |
| `ComparisonTable`                            | Metrics as rows; baseline, candidate and difference as columns                                  |
| `TaskMatrix`                                 | Tasks × trials per arm, deltas, Improved/Regressed/Unchanged filters                            |
| `OutcomeCell`, `OutcomeBadge`, `StatusBadge` | Run and experiment state, with icon and word                                                    |
| `ConfigDiff`                                 | What changed between the two configs                                                            |
| `TraceTimeline`                              | Prompt, reasoning, tool calls with arguments and results, final reply                           |
| `ChecksList`                                 | Checks with evidence, failed ones first                                                         |
| `WorkspaceFiles`                             | The files the agent left, as a tree with a viewer                                               |
| `InfoTip`                                    | One-sentence explanations on hover, focus, click and tap, each with a specific accessible name  |
| `TaskDetails`, `TaskSheet`                   | The prompt and scoring criteria from a paid experiment's saved task definition                  |
| `SearchInput`                                | Search field with a clear button and Escape to clear                                            |
| `SectionHeading`                             | A section title with its explanation underneath and an optional summary or actions on the right |
| `ThemeToggle`                                | Light or dark, with a circular reveal from the top-bar button                                   |
| `TabNav`                                     | Line tabs whose underline slides to the selected tab; one `id` per tab bar                      |
| `CommandMenu`                                | ⌘K / Ctrl+K palette: actions, pages, experiments, configs and tasks, matched on name or id      |
| `TaskFilePreview`                            | A sample of CSV rows with a disclosure for browsing the complete starting or expected files     |
| `SuiteSection`                               | A suite’s purpose, catalog task count and recorded paid evidence                                |

## Layout

- **App shell:** a sidebar (240px, collapses to icons) with an outlined "Plan experiment" button (so it never competes with a page's own primary action), navigation in two groups (Evaluate: Overview, Experiments; Define: Agents, Tasks) with counts, and system status in its footer. Menu items are 32px with a 4px gap, so a hovered item's background never touches the active one; hover is a lighter tint than active, and the active item's icon takes the primary colour. The content sits on the canvas, in cards, under a header bar with breadcrumb, page actions, a search field that opens the ⌘K menu, and the theme toggle.
- **Tasks page:** switches between suites and a searchable table of all tasks. It also links to a worked CSV example. Create suite is available from the library and inside the Add task form.
- **Suite details:** a full-width reading order puts the Hermes explanation and optional starting memory above the task and evidence tabs. Suites with workflow tags have a workflow filter.
- **Task details:** the prompt, input files, expected output, grading and paid evidence each have their own tab. The prompt includes raw text and copy controls. Paid evidence links to the matching matrix row and the exact saved task.
- **Overview (home):** opens with task creation, agent setup and run evidence. The four recorded experiments sit alongside the E3 model decision. The experiment list shows active experiments and recorded results in one table.
- **Experiment page:** a header with title, configs, status and actions, then tabs:
  - **Overview:** the verdict, each setup’s pass rate and cost, a matched trial, and what changed in the shared plan.
  - **Tasks:** the matrix, with each setup’s counts and links to paired runs and the task snapshot.
  - **Runs:** the table of all runs.
  - **Setup:** hypothesis, suite, snapshot details.
- **Run inspector:** header metrics, checks on the left, and on the right a trace with Files and Log tabs. A link opens the other config's run for the same task and trial.
- **Widths:** desktop, tablet and phone. Tables scroll inside their cards on narrow screens. Below 1280px the sidebar starts collapsed to icons and the experiments list folds spend and date into the name's subline. Below 1280px the run inspector stacks as checks, then trace, then reply and prompt.
- **State in the URL:** tabs and filters (experiment tab, task filter, run filters, run inspector tab) live in the query string, so any view can be linked and survives a reload.
- **Keyboard:** a skip link leads to the content; ⌘K or Ctrl+K opens the search menu; J and K step through runs in the inspector.

## Refusals

These come from the product's anti-goals and the craft floor:

- stat tiles without comparison context;
- repeated cards for content that reads more clearly as a list or table;
- ornamental labels that repeat the heading;
- gradient text and decorative charts;
- thick coloured side borders on callouts;
- emoji;
- monospace used as a "technical" costume;
- modals except for the spend confirmation, destructive actions and the ⌘K search menu.
