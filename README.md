<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/png/quadrava-logo-dark.png">
    <img src="assets/brand/png/quadrava-logo.png" alt="Quadrava" width="420">
  </picture>
</h1>

<p align="center"><b>Community Edition (CE)</b></p>

<p align="center"><b>Management and administrative front ends, described in JSON.</b></p>

---

**Quadrava Community Edition (CE)** is the open-source edition of **Quadrava**, a platform for building **management and administrative front ends by describing them in JSON**.

A Quadrava application is a set of JSON documents: screens (components, data sources, actions), a theme and a navigation menu. A generic runtime reads those documents and renders a working Angular application, built on the [NG-ZORRO](https://ng.ant.design) UI library (Ant Design for Angular). Authors never write Angular code: they declare *what* a screen shows and *which* API each action calls, and the platform takes care of authentication, authorization, tracing and error handling in one place.

> **Product boundary.** On the back-end side this open-source project delivers **REST contracts (OpenAPI) and a non-production reference implementation only**. Business back ends and the identity provider belong to whoever adopts Quadrava.

Contributor documentation: [DEVELOPMENT-GUIDE.md](DEVELOPMENT-GUIDE.md). Status and next steps: [ROADMAP.md](ROADMAP.md). Design documents (functional, architecture, implementation guidelines, component catalogue) are linked from [docs/README.md](docs/README.md).

[live demo - Quadrava Studio edition](https://quadrava.onrender.com)

---

## Table of contents

1. [What you get](#what-you-get)
2. [How it works](#how-it-works)
3. [The JSON language](#the-json-language)
4. [Repository layout](#repository-layout)
5. [Technology stack](#technology-stack)
6. [Run the demo](#run-the-demo)
7. [Brand](#brand)
8. [Run the full stack](#run-the-full-stack)
9. [Run the runtime image](#run-the-runtime-image)
10. [Testing](#testing)
11. [Security model](#security-model)
12. [License](#license)

---

## What you get

| Piece | Purpose | State |
| --- | --- | --- |
| **Runtime** (`frontend/projects/runtime`) | Angular application that loads screens, theme and navigation, validates them, and renders them | Working demo, fake back end |
| **Libraries** (`schema`, `expressions`, `core`, `components`, `services`) | JSON Schema and types, expression evaluator, interpreter, NG-ZORRO component catalogue, HTTP/session/authorization/telemetry services | Working, tested |
| **CLI** (`frontend/projects/cli`) | `quadrava validate` checks a project as the runtime reads it; `quadrava publish` publishes it in a registry | Published with every version |
| **Contracts** (`contracts/`) | OpenAPI 3.1: BFF, authorization, telemetry ingestion, registry (any implementation that follows it serves the runtime) | Defined and validated, with conformance kits |
| **Reference implementation** (`reference/`) | Spring Boot BFF, authorization and telemetry services that implement the contracts | Compiles and its unit tests pass (JDK 25, Maven 3.9), in CI too |
| **Identity provider** (`idp/`) | Keycloak with a sample realm for local development | Ready |
| **Examples** (`examples/`) | Reference applications used by tests and by the demo | Working |

## How it works

```
 JSON documents (screens, theme, navigation)
          │  validated by JSON Schema (Ajv)
          ▼
 ┌────────────────────────── Runtime (Angular) ──────────────────────────┐
 │  interpreter (core)  ── looks up node types in ──►  component catalogue │
 │        │                                             (NG-ZORRO)         │
 │        ├── expressions: CEL, `{{ ... }}`, fail-closed                   │
 │        ├── actions: set, call, refresh, navigate, toast, confirm        │
 │        └── ports: Authorization, UserProvider, DataClient,              │
 │                   ScreenNavigator, Notifier, Confirmation, Diagnostics  │
 └──────────────────────────────┬──────────────────────────────────────────┘
                                │ services library implements the ports
              single HTTP client │ (token or session cookie, traceparent,
                                │  401/403 handling, redaction)
                                ▼
        BFF (OIDC, token custody) ─► customer back ends
        authorization service      (REST contract)
        telemetry ingestion        (OTLP/HTTP)
```

Key design choices:

* **The runtime interprets the JSON** (it does not generate code), so changes are immediate and previews are faithful. Safety comes from validation and from running expressions in a sandbox.
* **Everything the runtime needs from the outside is a port** (an abstract class used as a dependency-injection token). The demo plugs in fakes; production plugs in the `services` library.
* **Fail closed.** Any expression that fails to evaluate denies access or hides the component, and the failure is reported to diagnostics out of band, never during rendering.
* **One HTTP client.** Every call, business or technical, goes through it: this is where tokens, tracing, error normalisation and log redaction are applied uniformly.

## The JSON language

### Screens

```json
{
  "schemaVersion": "1.0",
  "screen": "order-list",
  "title": "Orders",
  "requires": "orders.order.read",
  "dataSources": {
    "orders": { "ref": "orders/list", "params": { "status": "{{state.filters.status}}" } },
    "approveOrder": { "ref": "orders/approve" }
  },
  "components": [
    { "type": "filterBar", "bind": "state.filters",
      "fields": [{ "name": "status", "type": "select", "label": "Status", "options": ["draft", "submitted", "approved"] }] },
    { "type": "table", "source": "orders",
      "columns": [{ "field": "number" }, { "field": "status", "format": "badge" }],
      "rowActions": [{
        "label": "Approve",
        "visibleIf": "{{can('orders.order.approve') && row.status == 'submitted'}}",
        "onClick": [
          { "confirm": "Approve order {{row.number}}?" },
          { "call": "approveOrder", "args": { "id": "{{row.id}}" }, "onError": { "toast": "Approval failed" } },
          { "refresh": "orders" },
          { "toast": "Order approved" }
        ]
      }] }
  ]
}
```

**Components** (node `type`): `section`, `box`, `grid`, `border`, `text`, `image`, `link`, `button`, `input`, `filterBar`, `table`, `dataTable`, `serverDataTable`, `form`, `tabs`, `detail`, `alert`, `stats`, `progress`, `timeline`, `kanban`, `comments`, `wizard`, `tree`, `calendar`, `chart`. Every property of every component is listed in [docs/schema-reference.md](docs/schema-reference.md) (generated from the schema).

**Display components**: `image` (mandatory alternative text; only relative, `https` or `data:image` addresses), `link` (to a screen with parameters, or to an `https` address opened in a new tab without access to the opener), `progress` (bar or circle), `timeline` (events of a data source ordered by date, coloured by a field) and `kanban` (cards in columns by a field, moved by dragging or with a keyboard-accessible *Move* menu, which runs the `onMove` steps with `row`, `from`, `to` and the neighbours `beforeId`/`afterId`; `moveIf` decides which cards can move; optional order within a column, swimlanes, work-in-progress limits, labels, avatars and footer values on the cards; columns may also come from an expression or a data source), `comments` (a thread in Markdown with a box for writing that runs the `onPost` steps with `text` and `mentions`, and @mentions suggested by a data source of people).

**Layout containers** place their children without drawing a frame:

* `box` puts them in a row (wrapping) or a column, with alignment, distribution, gap and a `grow` share per child;
* `grid` has 1–12 equal columns, each child taking `span` of them, and becomes a single column below 600 px;
* `border` is a border layout where each child picks a `region` (`north`, `south`, `west`, `east`, `center`), with fixed-width sides (draggable with the mouse or the arrow keys when `resizable`), stacking below 768 px.

The position properties live on the children, like the constraints of classic layout managers. `section` is the framed group with a title (`layout: "row"` puts its children side by side).

**Standalone fields** (`input`) are single fields outside forms (text box, dropdown, date, switch, lookup…) bound to the screen state (`bind`, default `state.<name>`), with a `default` value, `onChange` steps and a validation `group` checked by the `validate` step; data sources depending on that state reload when it changes.

**Forms and filters** support required fields, CEL validation rules, conditional visibility / read-only state, a column grid and these field types:

* `text`, `number`, `select`, `checkbox`, `date`, `textarea`, `datetime`, `radio`, `switch`, `multiselect`;
* `lookup`: search on a data source, which also resolves the label of an unloaded value through `{{ lookupKey }}`;
* `text` with `suggest`: free text (for example a query) with suggestions from a data source for the word at the cursor (`{{ word }}`);
* `file`: uploaded as multipart up to 100 MB, or base64;
* `repeater`: repeatable rows, which may contain lookups and files;
* `richtext`: a rich text editor with a toolbar (bold, italic, strikethrough, headings, bulleted and numbered lists, quotes, links).

**Tables** add sorting (in page or server side), row selection with bulk actions, row-action menus, expandable detail rows, clickable cells and a totals row. Every table has the same footer: an optional **Refresh** button on the left (`refreshable`) and the pages on the right, with first and last page buttons.

* The **data table** filters, sorts and groups the loaded rows (tens of thousands of rows).
* The **server data table** offers the same interface for archives of any size by sending a `{{ request }}` (page, sort, filters, grouping) to the service, which returns pages, groups with counts and totals.
* Table columns and detail fields support cell formats (`number`, `currency`, `percent`, `date`, `datetime`, `boolean`, `badge`, `markdown`).

**Charts** draw grouped or stacked bars, lines and doughnuts, with an optional right axis and combined bar/line series. The **tree view** is fully keyboard operable.

**Waiting for data.** Every component that reads a data source shows the same activity indicator (`lc-busy`): a spinner that appears only after 300 ms, over a reserved area on the first load and over the dimmed previous data on reloads (which stay usable), with "taking longer than usual" after 8 seconds, `aria-busy` and a live announcement for screen readers. Buttons and form actions show their own spinner while they run.

**Rich text.** `text` and `alert` with `"format": "markdown"`, and detail fields with the `markdown` format, show classic typography — paragraphs, three heading levels, nested bulleted and numbered lists, quotes, bold, italic, strikethrough, inline code and links — written in a restricted Markdown dialect; tables show the same values as plain text. The `richtext` field edits that same Markdown, so its value can be stored and shown anywhere.

Plain text keeps its line breaks. Labels (fields, columns, buttons, menu) deliberately stay plain text. The component catalogue ([docs/component-catalogue.md](docs/component-catalogue.md)) lists what exists and specifies what is being built.

**Actions** are sequences of steps:

* `set`: writes into the screen state;
* `call`: calls a data source; `onError` runs if it fails and sees `error.status`; `as` makes the response visible to the following steps;
* `if`: with `then`/`else`; a condition that cannot be evaluated stops the sequence;
* `run`: runs a named sequence from the screen's `actions`, to reuse what must happen before and after a call;
* `refresh`, `navigate`, `toast`;
* `confirm`: stops the sequence silently if the user cancels;
* `dialog`: a modal form whose submit steps see `form`; cancelling stops the sequence;
* `validate`: checks the standalone fields of a group, shows their errors and stops the sequence if one is invalid;
* `print`: the browser print dialog; the print stylesheet hides menu, header and buttons;
* `export`: downloads the rows of a GET data source as CSV (semicolon separator and UTF-8 BOM for Excel; cells starting with `=`, `+`, `-` or `@` are neutralised against formula injection).

**Data sources are defined only in data sources documents.** The calls of a service live in a **data sources document** of the project (`datasources/orders.json`, one or more data sources per file, schema `datasources.schema.json`); a screen only **refers** to them by name, as above, and the reference can add `params` and replace the `body` for that screen. The runtime loads the documents referred to when the screen opens; a reference that does not resolve leaves its data source out and is reported (fail-closed). The demo's `order-list` and `order-detail` share the calls of the orders service this way:

```json
{
  "schemaVersion": "1.0",
  "datasources": "orders",
  "sources": {
    "list": { "type": "rest", "method": "GET", "url": "/api/orders", "params": { "page": "{{state.page}}" }, "paging": "server" },
    "approve": { "type": "rest", "method": "POST", "url": "/api/orders/{{id}}/approve" }
  }
}
```

**Base address and settings of the application.** A data sources document can have a `baseUrl`, put in front of the url of each of its data sources, so they hold only the rest of the path. The base can come from the **settings** of the project: name/value pairs in `project.json`, that every expression reads as `settings.<name>` (with a registry they are `definitions.settings` of `runtime-config.json`). They reach the browser: never secrets.

```json
// project.json
"settings": { "staffApi": "/api/medical-staff" }
// datasources/medical-staff.json
"baseUrl": "{{ settings.staffApi }}",
"sources": { "get": { "type": "rest", "method": "GET", "url": "/{{params.id}}" } }
```

Every value written into a url is encoded, so data cannot add path segments; a setting written alone (`{{ settings.staffApi }}`) goes in as it is when it holds only path characters, and the url must still be a relative path.

GET data sources reload by themselves only when their resolved request (URL and parameters) changes; `refresh` on a non-GET source only notifies the components that query it themselves (such as the server data table).

A GET data source can also follow changes made by others with `live`: an event stream (Server-Sent Events) on the same origin, whose events only signal that something changed; the runtime then reads the data source again with its normal request ([ADR-19](docs/adr-19-live-data-sources.md)).

```json
"tasks": { "type": "rest", "method": "GET", "url": "/api/tasks",
           "live": { "url": "/api/streams/tasks", "events": ["tasks.changed"] } }
```

**Expressions** are written in [CEL](https://github.com/google/cel-spec) inside `{{ ... }}` and see these variables: `user` (`name`, `username`, `email`, `roles`, `tenant`), `state`, `params`, `settings`, `data` (the last answer of each GET data source of the screen, by name: `data.issue._perm.comment`, missing until it arrives; ADR-23), `row`, `form`, `value`, and the function `can('domain.resource.action')`. Visibility (`visibleIf`, `hiddenIf`), read-only (`readOnlyIf`), enablement (`enabledIf`) and permissions (`requires`) all use them.

**Permissions** always have three lowercase parts, `domain.resource.action` (for example `orders.iban.read`). The schema rejects any other shape. Record-level permissions arrive as `row._perm.update` / `form._perm.update`.

### Theme

A theme is a document of **design tokens only** (colours, typography, radius, density, light/dark mode, and the layout of the application shell: side bar tone/colours/widths, top bar, page header, content padding), validated with restrictive patterns so it cannot inject CSS. The runtime applies it as CSS variables (`--lc-*`) and a bridge translates the primary, success and error colours into NG-ZORRO's `--ant-*` variables (computing the tonal scale); a dark theme additionally loads NG-ZORRO's dark stylesheet. Themes switch at run time without reloading.

### Navigation

A navigation document lists **areas** (the functional parts of the application), each with a menu of up to three levels (group → subgroup → item). Items point to a screen with optional parameters and may carry `requires` (a permission) and `visibleIf`. Groups and areas with no visible items disappear. Quadrava has no built-in areas; those in the examples are only examples.

An optional `badges.url` (a relative GET returning `{ "<item id>": number }`) shows counters next to the items, refreshed periodically and when the page becomes visible again; a closed group shows the sum of its items.

The side menu has a search box (case- and accent-insensitive, also by group name) and full keyboard navigation (arrows, Home/End, left/right to close and open groups; group titles are focusable and announce whether they are open).

### Texts, tooltips and languages

Every text is a string that may contain `{{ … }}` expressions, and every component (and every action, field and column) accepts an optional `tooltip` (plain text, never HTML). Translations live in **catalogues**, one per language: flat JSON files in the demo (`examples/i18n/it.json`, `en.json`) and `messages` documents in the registry (versioned, reviewed and published like screens; the runtime loads them from the same source as the definitions). A screen refers to them with `t('key', 'fallback text', {params})`:

```json
{ "type": "button", "label": "{{ t('invoices.new', 'New invoice') }}", "tooltip": "{{ t('invoices.new_help', 'Creates an invoice') }}" }
```

The lookup order is: active language, default language, the fallback written in the JSON, the key itself. Messages use a subset of ICU (`{n}`, `plural`, `select`). Expressions also offer `fmtCurrency(v, 'EUR')`, `fmtNumber(v)`, `fmtDate(v)` and `plural(n, 'one', '{n} many')`, all following the active language, and `user.locale` holds the language code.

Quadrava's own strings (`lc.*`) ship in English (the default language) and Italian; an application can override any of them. Menu labels, validation messages and the "required field" message are translated the same way.

Values that come from the service (statuses, types) keep their original value and are translated only for display: a column takes `"valueKey": "values.status"` (the text shown is `t('values.status.<value>')`, with the value itself as fallback; badge colours stay bound to the original value) and a select field takes `"optionKey": "values.type"`. A value that cannot be part of a key, such as `*` for «every event», gets a key of its own: `"optionKeys": { "*": "values.events.all" }` on a field, `"valueKeys"` on a column or a stat, before the prefix.

The demo remembers the chosen language and starts from the browser language when it is supported, otherwise from English. `validate:examples` (the Quadrava CLI) checks that every language has the same keys and that every key used with `t()` exists, and a runtime test checks that no text in the example screens is left untranslated.

## Repository layout

| Folder | Content |
| --- | --- |
| `frontend/` | Angular workspace: the `runtime` app and the `cli`; libraries `schema`, `expressions`, `core`, `components`, `services` |
| `contracts/` | OpenAPI 3.1: `bff.yaml`, `authz.yaml`, `telemetry.yaml`, `registry.yaml` |
| `reference/` | Spring Boot (Maven multi-module): `bff`, `authz`, `telemetry` |
| `idp/` | Keycloak for local development (Docker Compose and sample realm) |
| `docker/` | The container image of the runtime (`docker/runtime/`, ADR-20) |
| `examples/` | The demo **project**: `project.json` (manifest: name, languages, themes), `screens/`, `datasources/`, `navigation.json`, `themes/`, `i18n/`, `assets/` (asset packs, ADR-29); used by the demo, validation and tests |
| `docs/` | Documentation entry point and architecture decision records |
| `assets/brand/` | Quadrava brand: icons, logos, colours and usage rules (`assets/brand/README.md`) |

Frontend libraries, from the bottom up:

| Library | Responsibility |
| --- | --- |
| `schema` | JSON Schemas (screen, data sources, navigation, theme, translation catalogue, project manifest) with generated TypeScript constants, Ajv validators, TypeScript types, the resolution of the data source references |
| `expressions` | CEL evaluator (cel-js) with Quadrava's operators and an isolated environment |
| `core` | Interpreter: screen runtime, action engine, formatting, navigation runtime, theme service, the abstract **ports**, and the screen shell |
| `components` | The standard component catalogue built on NG-ZORRO, the side menu, the confirmation dialog, the notifier, and the theme bridge |
| `services` | Production implementations of the ports: HTTP data client, session (BFF), authorization with permissions version, OTLP telemetry (logs and traces) |

## Technology stack

| Area | Choice |
| --- | --- |
| Front end | Angular 22.2 (standalone components, signals, zoneless-ready), TypeScript 6.0 strict |
| UI library | NG-ZORRO (`ng-zorro-antd`) 22.1 on Angular CDK, date-fns for dates, Italian locale |
| Validation | JSON Schema 2020-12 with Ajv 8 (strict) |
| Expressions | CEL via `@marcbachmann/cel-js` 8 |
| Tests (front end) | Vitest 5 through `ng test`, jsdom; Playwright for end-to-end tests in Chromium, Firefox and WebKit |
| Telemetry | OpenTelemetry-style signals sent as OTLP/HTTP JSON |
| Back end (reference) | Spring Boot 4.1.2, Java 25; BFF on authz-library with Redis |
| Identity | Keycloak 26.8, OIDC with PKCE through the BFF |
| Node.js | 24 (pinned in `.nvmrc` and in `engines` of `frontend/package.json`) |

TypeScript 7 is not usable: Angular 22.2 declares compatibility with `>=6.0 <6.1`.

## Run the demo

The demo needs only Node.js. It uses an in-memory fake back end, simulated permissions and the JSON screens in `examples/`.

```bash
cd frontend
npm ci
npm run start:runtime        # builds the libraries, copies the examples, serves on http://localhost:4200
```

In the top-right user menu (the name of the user is in the tooltip of its icon) open **Settings…** to choose theme and language (tab «General») and the simulated network speed (tab «Debug») in a dialog, or sign out after a confirmation; to change profile (`operator`, `manager`, `administrator`) sign out and choose it on the page that signs in again. The side menu is defined by `examples/navigation.json`; a selector at its top switches the area. Things to try:

* In **Settings…** → **Debug**, switch the simulated **network** (normal, slow, very slow) to see the activity indicators.
* **Settings…** → **Notifications** is a section of the application ([ADR-25](docs/adr-25-user-menu-and-settings.md)): a screen of the demo drawn in the dialog, with the preferences of the messages read from a service and saved with a PUT. The address `/?settings=notification-settings` opens it directly, as a link in a mail would. As `manager` the user menu also has **Expenses to review**, an item of the application (`userMenu` in `examples/navigation.json`).
* The **bell** before the user icon counts the unread messages ([ADR-22](docs/adr-22-user-notifications.md)); open it to read them, choose one to open its screen. Send a draft invoice: a new message arrives by itself, announced by an event stream.
* Switch users: the available areas and menu entries follow the permissions of the profile. The URL of a screen you may not open shows a denial even if typed by hand.
* *Invoice entry*: a form with validation that saves a draft and navigates to the drafts list.
* *Expense review*: two menu entries open the same screen with different parameters; Approve and Reject only appear with the review permission.
* **Component showcase** (visible to every profile): eleven screens, `examples/showcase-*.json`, exercising every component: basics and actions; forms; layout containers (box, grid, border layout); standalone fields; fields and forms (new field types, lookup, file upload, grid, repeatable rows, form dialogs); filters and tables; advanced tables (sorting, selection, action menus, expandable rows, totals); the data table; tabs, detail view and in-page messages; a dashboard (KPI tiles and charts); procedures and views (wizard, tree, calendar).
  Every example section has **JSON** (its definition with syntax highlighting, plus the data sources and named sequences it uses, with a copy button) and **Help** (what each component in it does, with its properties from the schema) in its header.
* The look follows Ant Design Pro and is entirely driven by the theme: full-height light side bar with the logo above the area selector and a round collapse button on its edge, top bar with the user menu (avatar with the name in its tooltip, settings and sign-out), page header with breadcrumb (from the menu, or declared by the screen, as in the order detail), title and description, cards on a light grey background. Thirteen themes are provided, chosen in **Settings…** of the user menu: `light`, `classic` (dark navy side bar), `dark`, `ocean`, `forest`, `sunset`, `lavender`, `slate` (compact), `sand` (serif type), `high-contrast`, `midnight`, `graphite` and `polar` (the last three dark). The round button on the side bar edge collapses it to icons (groups then open as pop-ups). *Sign out* in the user menu ends the demo session.

The libraries are not hot-reloaded: after changing anything in `frontend/projects/<library>` run `npm run build:libs` again.

## Brand

The product is **Quadrava**; this repository is its **Community Edition (CE)**.

* **Assets.** The sources live in `assets/brand/` (icons, logos, colours, usage). The PNG logos used in this README are rendered from the SVGs, with the Sora font embedded, by `node tools/brand-png.mjs`. Each app copies only what it needs into `public/brand/` (favicon in SVG with a 32 px PNG fallback, Apple touch icon, the small icon for the header).
* **Logotype.** Drawn by `lc-quadrava-wordmark` (components library): the icon plus "**Q**uadrava" with the coloured Q (and the name of a product, when given) as HTML text in the Sora typeface, bundled locally from `@fontsource/sora` (weights 300 and 600, no request to Google), because an SVG logo used as an image cannot use the page's fonts. Brand colours are fixed (light and dark variants), not theme colours.
* **Where it appears.** The demo puts the logotype in the side bar (icon only when the bar is collapsed, dark variant on a dark bar) through the side bar's `lcBrand` slot, which any application can use for its own brand.
* **Technical identifiers.** The Keycloak realm of development (`quadrava`, clients `quadrava-bff` and `quadrava-tools`) and the Java packages of `reference/` (`com.logicwarez.quadrava.reference`) carry the name, as do the schema `$id`s (`https://quadrava.logicwarez.com/schemas/`) and the telemetry of the runtime (`service.name` `quadrava-runtime`); the `lc-` prefixes of components, CSS variables and texts stay.

## Run the full stack

Prerequisites: Node.js 24, JDK 25, Maven 3.9+ with a GitHub token for authz-library ([DEVELOPMENT-GUIDE § 1](DEVELOPMENT-GUIDE.md)), Docker.

**One command:**

```bash
cd frontend && npm run stack
```

`tools/stack.mjs` starts Keycloak and Redis in Docker, builds the Java modules when their jars are missing (`-- --rebuild` forces it), starts authorization, telemetry, BFF and the demo back end waiting for each to answer, then serves the runtime (http://localhost:4200) behind the BFF with the example project from its files (`-- --services-only` skips it). Logs go to `.stack/logs/`; Ctrl+C stops everything except Keycloak and Redis (`cd idp && docker compose down`). Keycloak imports `idp/realm-quadrava.json` only when its container is created: after changing the realm, recreate it (`docker compose down`, then `up -d`). The runtime image can run in front of the same stack on port 8090 ([docker/runtime/README.md](docker/runtime/README.md)).

**Step by step:**

1. Identity provider and session store: `cd idp && docker compose up`. The Keycloak console is at http://localhost:8180 (user `admin`, password `admin`); Redis is on port 6379.
2. Reference implementation: `cd reference && mvn verify`, then `mvn -pl <module> spring-boot:run` for each module (or `java -jar <module>/target/*.jar`). Ports: bff 8080, authz 8082, telemetry 8083.
3. Demo application back end: `cd frontend && npm run demo-api` (port 8084). It serves the data of the demo screens (the same logic as the in-browser demo, `projects/runtime/src/demo/demo-backend.ts`) and accepts only access tokens signed by the local Keycloak realm (RS256, issuer, expiry); `--no-auth` switches the check off. Like a Spring Boot service with springdoc, it publishes its OpenAPI description at `/v3/api-docs` (description only, no token, CORS open) and, behind the BFF, at `/api/v3/api-docs`: a tool can import data sources from it.
4. Front end through the BFF: `npm run start:runtime:bff` (port 4200). The dev server proxies `/registry`, `/api`, `/authz`, `/telemetry`, `/bff`, `/oauth2` and `/logout` to the BFF, which keeps the session, adds the user's access token to the forwarded calls (with `traceparent` and `baggage`: screen and action, for the audit) and protects writes with CSRF (`XSRF-TOKEN` cookie, `X-XSRF-TOKEN` header). BFF routes (`quadrava.bff.routes`): `/registry` → a registry (`LC_REGISTRY_URL`, port 8081 if absent), `/telemetry` → telemetry, `/api` → the application back end. The BFF answers `/authz` itself, with the permissions of the session.
   * **Runtime** (`projects/runtime/config/bff/runtime-config.json`): without a session it goes straight to the Keycloak login and comes back; then it loads the example project, the user's permissions from the BFF (the roles of each user are in its configuration, `quadrava.bff.users`), the data from `/api`, and sends diagnostics to the telemetry service. The header shows the user menu with the name, the number of permissions and *Sign out*: logout closes the BFF session and the Keycloak session (OIDC end-session), so the next login asks for the password again.
   * After login the BFF returns only to the origins listed in `authz.bff.frontend.allowed-origins`. Without a return page it goes to `authz.bff.frontend.login-success-url` (the runtime).
   * Signing out in Keycloak (from another application or from the console) also closes the BFF session (back-channel logout).
   * **Tenants** (optional, [ADR-18](docs/adr-18-tenant-selection.md)): when the BFF lists several tenants for the user and `runtime-config.json` has `services.tenantSwitchUrl`, the user menu offers them under *Workspace*; choosing one is a POST to the BFF, then the page reloads. Applications without tenants see nothing. In the in-browser demo the *administrator* profile has two offices.
   * **Operational roles** (optional, [ADR-28](docs/adr-28-operational-roles.md)): a user who holds several roles works as one at a time. When the BFF lists several `operationalRoles` for the user and `runtime-config.json` has `services.roleSwitchUrl` (the BFF configuration of the runtime has `/bff/role`), the user menu offers them under *Role*, after the tenants; choosing one is a POST to the BFF, then the permissions are read again without a reload: the menu and the screens follow, and a screen the new role may not open gives way to the home. The active role is `user.role` in the expressions and `lc.role` in the `baggage` of the calls; the BFF sends it to the services in `X-Active-Role`. In the in-browser demo the *administrator* profile can also work as *Operator*.
5. Validate the examples against the schemas: `cd frontend && npm run validate:examples`.

**With a registry.** Quadrava CE has no registry of its own: the runtime and the CLI work with any registry that follows `contracts/registry.yaml` (`npm run conformance:registry` checks one). With a registry on port 8081, `npm run publish:examples` publishes the example project in it (`-- --user <user> --password <password>` to get the token from the local Keycloak, with the development client `quadrava-tools`) and `npm run start:runtime:registry` serves the runtime that loads its definitions from there (application `demo`, environment `development`).

Development users in Keycloak: `operator`, `manager`, `administrator` (password equal to the user name). For local development only.

## Run the runtime image

Every version of Quadrava publishes the runtime as a container image ([ADR-20](docs/adr-20-versioned-distribution.md)): an application runs it and points it at its definitions, without building Angular. Unconfigured, it is the demo; with the variables below it loads the screens published in a registry and talks to the BFF.

```bash
docker run -p 8080:8080 ghcr.io/sramaccini/quadrava-runtime:0.43.0
docker run -p 8080:8080 -e QUADRAVA_REGISTRY_APP=invoicing -e QUADRAVA_NAVIGATION=main \
  -e QUADRAVA_BFF_URL=http://bff:8080 ghcr.io/sramaccini/quadrava-runtime:0.1
```

All the variables, the mounted `runtime-config.json` and the ways to keep one origin with the BFF: [docker/runtime/README.md](docker/runtime/README.md). What changed between versions: [CHANGELOG.md](CHANGELOG.md).

A project checks itself in its own CI with the **Quadrava CLI**, published with every version on npmjs as `@logicwarez/quadrava-cli` from 0.42.0, with no token (and on GitHub Packages as `@sramaccini/quadrava-cli` from 0.2.0): `quadrava validate` applies the checks of the runtime (schemas, references, CEL expressions, translations), `quadrava publish` publishes the project in a registry ([frontend/projects/cli/README.md](frontend/projects/cli/README.md)).

```bash
npx @logicwarez/quadrava-cli@0.43.0 validate my-project
```

## Testing

```bash
cd frontend
npm run test:libs                     # schema, expressions, core, components, services
npx ng test runtime --watch=false     # end-to-end demo tests (needs `npm run demo:prepare` once)
npm run schema:check                  # generated schema constants and precompiled validators are in sync
npm run schema:docs:check             # docs/schema-reference.md is in sync (npm run schema:docs regenerates it)
npm run validate:examples             # examples are valid
npx playwright install chromium firefox webkit   # once: the browsers used by the end-to-end tests
npm run e2e                           # Playwright end-to-end tests in a real browser (needs `npm run demo:prepare`)
npm run conformance:registry -- --user operator --password operator --reviewer-user manager --reviewer-password manager
                                      # --protected-env none: a registry without protected environments
npm run conformance:authz -- --user operator --password operator --other-user manager --other-password manager
npm run conformance:authz -- --authz http://localhost:8080 --cookie "<cookies>" --other-cookie "<cookies>"
                                      # a BFF that answers /authz on the session (cookies of a signed-in browser)
npm run conformance:telemetry -- --user operator --password operator
npm run conformance:bff -- --bff http://localhost:8080 --return http://localhost:4200/
                                      # --user administrator --password administrator: signed in through Keycloak
npm run conformance                   # authorization, telemetry and BFF against the local stack (npm run stack)
                                      # conformance kits: check a service (reference or customer) against its contract
```

`npm run e2e` starts the demo itself (`ng serve runtime` on port 4300, override with `E2E_PORT`; outside CI a server already running on that port is reused) and runs the suites in `frontend/e2e/` against the in-browser fake back end.

Every push to `main` and every pull request runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml) on GitHub Actions: the front-end job (`schema:check`, `validate:examples`, `build:libs`, the tests of every project, the production build of the runtime), the end-to-end job (Playwright in Chromium, Firefox and WebKit; report uploaded as an artifact when it fails), the image job (builds the runtime image and starts it), the Java job (`mvn -B verify`) and the conformance job (Keycloak in Docker and the reference services started, then `npm run conformance`). A `v*` tag starts [`.github/workflows/release.yml`](.github/workflows/release.yml), which publishes the runtime image and the GitHub release ([ADR-20](docs/adr-20-versioned-distribution.md)).

At the time of writing there are **750 automated tests**: schema 95, expressions 46, core 200, components 243, services 44, runtime 113, CLI 9. The Java modules add 28 (`mvn verify`: authz 7, bff 15, telemetry 6).

The unit tests run in jsdom, so layout, real focus handling and pixel-level rendering are **not** covered there; see the development guide for the helpers that make NG-ZORRO overlays testable.

The Playwright suite (19 tests) checks in a real browser what jsdom cannot see: the standalone fields showcase, the rich text editor (toolbar commands are executed by the browser), the border layout at 1400 px and 375 px, and **accessibility** with axe-core (WCAG 2.1 A/AA, no serious or critical violation) on all twelve showcase screens.

The conformance kits pass against the reference services, in CI on every push: authorization 11 of 11, telemetry 6 of 6, BFF 13 of 13 (signed in, with two tenants); the registry kit (17 checks) is for any registry that follows the contract. They found real deviations in the authorization and telemetry services, now fixed: unchecked permission format and batch size, a 500 on a missing `checks`, non-OTLP bodies accepted, errors without a Problem body.

## Security model

* **No secrets in JSON.** Keys, passwords and tokens never appear in a definition; only references to configuration owned by the BFF or the environment.
* **Tokens stay out of the browser**: the BFF keeps them and the page has only an HttpOnly, Secure, SameSite cookie. There is no mode with tokens in the browser (ADR-27).
* **Expressions are sandboxed** (CEL, no `eval`), and a failing expression denies.
* **Values are always inserted as text.** `innerHTML` and sanitizer bypasses are forbidden. NG-ZORRO's modals and messages interpret strings as HTML, so Quadrava passes them text that has been neutralised or rendered through a component.
* **Rich text is never HTML.** Markdown is parsed into a tree and rendered with Angular templates, so HTML inside the text (from data or translations) stays visible text; links are accepted only with `https:`, `mailto:` or a relative `/` path. The rich text editor normalises whatever the browser produces back to the allowed Markdown (styles, scripts and unknown tags are dropped), pastes plain text only and refuses links with other schemes.
* **URLs of data sources are relative**; absolute, protocol-relative, backslash and `..` forms are rejected, and tracing headers are sent same-origin only.
* **Authorization is enforced by the back end.** The front end hides and disables for usability; permission versions (`X-Permissions-Version`) make the client refresh when permissions change.
* **Sensitive fields** marked `sensitive` never reach traces or logs; the ingestion endpoint applies a second layer of redaction.

* **Definitions are validated twice**: in the browser by validators precompiled at build time (Ajv standalone: no `new Function`, so the Content-Security-Policy does not need `unsafe-eval`) and by the registry on every save, against the same JSON Schemas (the `schema` package carries them).
* **URLs in components** are restricted: images accept relative, `https` and `data:image` addresses only; links accept screens, relative paths and `https` (opened with `noopener noreferrer`); never `javascript:` or other protocols.
* **CSV exports** neutralise cells that a spreadsheet would run as formulas.

Content-Security-Policy of the runtime, which the runtime image sends (`docker/runtime/README.md`, «Security headers»): `default-src 'self'; script-src 'self'; style-src 'self' 'nonce-…'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`, with a new nonce in every answer, also written in `index.html` as `<lc-root ngCspNonce="…">` (Angular, NG-ZORRO and the theme put it on their style elements). A deployment of the web build that cannot add a nonce sends `style-src 'self' 'unsafe-inline'` instead.

## License

Quadrava CE is open source under the [Mozilla Public License 2.0](LICENSE): it can be used, also inside closed commercial products, and changes to Quadrava's own files are shared under the same licence. Attributions are in [NOTICE](NOTICE), and the third-party packages shipped in the bundles, with their licences, in [frontend/THIRD-PARTY-NOTICES.md](frontend/THIRD-PARTY-NOTICES.md). The name and the logos are not covered by the licence: see [TRADEMARKS.md](TRADEMARKS.md). Contributions are accepted under the [CLA](CLA.md), as described in [CONTRIBUTING.md](CONTRIBUTING.md).

**Commercial use.** You can build and sell products and services on Quadrava CE, including closed ones: the MPL only asks that changes to Quadrava's own files stay open. The maintainer may also offer commercial editions, hosted services or support around the open-source core; the open-source project stays complete and usable on its own.

**Security.** Report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md).
