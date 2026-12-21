# Development Guide

How to work on Quadrava Community Edition (CE): set up, build, test, extend and contribute. For what the project is, read [README.md](README.md) first. Design rationale lives in the documents linked from [docs/README.md](docs/README.md).

## 1. Prerequisites and setup

* Node.js 24 and npm (pinned in `.nvmrc` and in `engines` of `frontend/package.json`; `nvm use` or `fnm use` from the repository root picks it).
* JDK 25 and Maven 3.9+ (only for `reference/`).
* Docker (only for Keycloak and Redis in `idp/`).

The reference BFF is built on [authz-library](https://github.com/sramaccini/authz-library) (ADR-26). The library is
published on GitHub Packages, which asks for a token even to read a public package. Do this once:

1. Create a classic personal access token with only the `read:packages` scope.
2. Put it in `~/.m2/settings.xml`, never in the repository:

```xml
<settings>
  <servers>
    <server>
      <id>github-authz</id>
      <username>your-github-user</username>
      <password>the-token</password>
    </server>
  </servers>
</settings>
```

CI uses the token of the workflow (`packages: read`).

```bash
cd frontend
npm ci
npm run build:libs        # mandatory before running or testing any app
```

**Why `build:libs`?** The `tsconfig` paths map each library (`core`, `components`, …) to `./dist/<name>`, so apps and their tests consume the *built* libraries. After changing a library, rebuild it (`npm run build:libs`); stale `dist` output causes confusing errors (for example NG01354 in templates).

## 2. Workspace structure

Dependency order (an arrow means "depends on"); never introduce a cycle or an upward dependency:

```
runtime ──► components ──► core ──► expressions
   │                          └───► schema
   └──► services ──► core
```

* `schema`: JSON Schemas (`screen`, `theme`, `navigation`), Ajv validators, TypeScript types. The `.schema.ts` files are **generated** from the JSON by `tools/sync-schema.mjs`.
* `expressions`: the CEL evaluator. No Angular dependency.
* `core`: interpreter, action engine, ports, theme service, screen shell. **No UI-library code except the screen shell's alert and typography.**
* `components`: everything that depends on NG-ZORRO (standard components, side menu, user menu, confirmation dialog, notifier, theme bridge).
* `services`: production implementations of the ports.
* `runtime`: the demo application; wiring only, plus `demo/` fakes.

## 3. Daily commands

| Command | What it does |
| --- | --- |
| `npm run stack` | The whole development stack with the real login in one command (Keycloak in Docker, reference services, demo back end, runtime on 4200 behind the BFF with the example project); `-- --services-only`, `-- --rebuild`; logs in `.stack/logs` |
| `npm run build:libs` | Builds all libraries in dependency order |
| `npm run test:libs` | Unit tests for every library |
| `npx ng test <project> --watch=false` | Tests of one project (`schema`, `expressions`, `core`, `components`, `services`, `runtime`) |
| `npm run demo:prepare` | Copies `examples/` into `projects/runtime/public/examples` (git-ignored), with an `index.json` of the screens and a `files.json` of the project; required by the runtime specs |
| `npm run start:runtime` | Builds libs, prepares examples and serves the demo on port 4200 |
| `npm run start:runtime:registry` | The demo with `/registry` proxied to a registry on 8081 that follows `contracts/registry.yaml` (Quadrava CE has none of its own); the runtime loads its definitions from it |
| `npm run start:runtime:bff` | The runtime behind the BFF on 8080 (needs Keycloak and the reference services): `/registry`, `/api`, `/authz`, `/telemetry`, `/bff`, `/oauth2`, `/logout` are proxied; the runtime uses the real `services` ports and the example project (`projects/runtime/config/bff/runtime-config.json`) |
| `npm run demo-api` | Demo application back end on 8084 (the `/api` route of the BFF): the in-browser demo logic (`runtime/src/demo/demo-backend.ts`, bundled with esbuild at start-up) behind RS256 token verification against the local realm; `-- --no-auth` switches it off. It also serves its OpenAPI description (`tools/demo-api.openapi.json`) at `/v3/api-docs` without a token and with CORS open, and at `/api/v3/api-docs` behind the BFF, for tools that import data sources from OpenAPI; keep it in step when demo endpoints change |
| `npm run publish:examples -- --user <u> --password <p>` | Publishes every example into a registry with a token from the development client `quadrava-tools` (local realm only); without arguments it sends no token |
| `npm run publish:examples` | Publishes every example screen, the navigation, every theme and every language catalogue (as `messages` documents) to a registry (`--registry`, `--app`, `--env`, `--token`) |
| `npm run schema:sync` / `schema:check` | Regenerate / verify the generated schema constants and the precompiled validators (`schema/validation/src/validators.generated.ts`, Ajv standalone) |
| `npm run schema:docs` / `schema:docs:check` | Regenerate / verify `docs/schema-reference.md` from the schema descriptions |
| `npm run nz:dark` / `nz:dark:check` | Regenerate / verify `components/src/lib/nz-dark-theme.generated.ts`: the rules of the NG-ZORRO dark stylesheet with its fixed colours replaced by the theme variables. Run it after updating NG-ZORRO |
| `npm run icons` / `icons:check` | Regenerate / verify `components/src/lib/ant-icon-names.generated.ts`: the names of the Ant Design icons served as static files (`assets/outline`, `assets/fill`), the only ones fetched (ADR-29). Run it after updating `@ant-design/icons-angular` |
| `npm run notices` / `notices:check` | Regenerate / verify `THIRD-PARTY-NOTICES.md` (the packages shipped in the bundles, with their licences); run it after changing the dependencies. The file is copied into the runtime build |
| `npm run conformance:registry` / `conformance:authz` / `conformance:telemetry` | Conformance kits: check a service over HTTP against its contract (`--registry`, `--authz`, `--telemetry` for the address; `--user`/`--password` or `--token`; `--reviewer-user` for the registry, `--other-user` for authorization; for a BFF that answers `/authz` on the session, `--cookie` and `--other-cookie` with the cookies of a signed-in browser, the CSRF token taken from `XSRF-TOKEN`). The authorization kit checks the operational roles (ADR-28) when `/authz/roles` answers: with a token that `role` narrows the answer, with a cookie that the BFF ignores the `role` of the page. Shared helpers in `tools/conformance-lib.mjs` |
| `npm run conformance:bff` | Conformance kit of a BFF against `contracts/bff.yaml` (`--bff` for the address, `--return` for a page of the applications). Without a session it checks the refusals, the CSRF cookie and the login; with `--cookie "<session cookies of a signed-in browser>"`, or `--user`/`--password` (it signs in through the Keycloak login page, development realm only), also the user, the tenant switch when the user lists tenants (ADR-18), the role switch and the permissions when the user lists operational roles (ADR-28, `--role-url`, `--app`) and, last, the logout (that session ends) |
| `npm run conformance` | The kits of authorization, telemetry and BFF against the local stack (`npm run stack -- --services-only`), with the users of the development realm; the CI job «conformance» runs it on every push |
| `npm run validate:examples` | Checks the example project with the Quadrava CLI (`quadrava validate ../examples`): schemas, identifiers, data source references, screens opened by `navigate`, patterns, CEL expressions, themes, languages and catalogues |
| `npm run cli:build` / `cli:test` | Builds the Quadrava CLI (`projects/cli`, bundled with esbuild) into `dist/cli`, ready for `npm publish` / checks its types, builds it and runs its tests (`node --test`, the built command on copies of the examples and a fake registry) |
| `npm run lint` | ESLint on the workspace (`eslint.config.mjs`): the recommended rules of ESLint, typescript-eslint and angular-eslint (with the accessibility rules of the templates), `OnPush`, standalone, signals, the `lc` prefix, no `any`, no HTML from strings (`innerHTML`, `bypassSecurityTrust*`), no `eval`, no network calls below `services`. An exception is an `eslint-disable-next-line <rule> -- <reason>` comment |
| `npm run deps:check` | The boundaries of the architecture (CLAUDE.md § 5) with dependency-cruiser (`.dependency-cruiser.cjs`, the libraries read from their sources through `tsconfig.deps.json`): dependencies only downwards, a library through the public API of another, no NG-ZORRO in `core` beyond the screen shell, `HttpClient` only in `services`, no development dependency in the code of a library, no cycles (a cycle closed by an `import type` is allowed) |
| `npm run cli:typecheck` | Type check of the CLI with `tsc` (`projects/cli/tsconfig.json`, strict, `@types/node`): esbuild does not check types. It reads the libraries from their sources, as the bundle does, so it needs no `build:libs` |
| `npm run release:check` | Checks that the workspace, its lock file and every library carry one semantic version and that `CHANGELOG.md` has its section (ADR-20); `node tools/release.mjs --tag v1.2.3 --notes <file>` also checks a tag and writes the notes of the release |
| `npx ng build runtime` | Production build (budgets: warning 2.5 MB, error 4 MB initial) |
| `npm run deploy:config` | Before `ng build` on a static host: writes the runtime's `studio.origins` from `RUNTIME_STUDIO_ORIGINS` (comma separated), the Studios allowed to open it with «Run project» (ADR-16); stops on an address that is not http(s) |
| `npm run e2e` | Playwright end-to-end tests (`e2e/`, including the axe-core accessibility check of every showcase screen) in Chromium, Firefox and WebKit against the demo (`--project=chromium` for one of them); starts `ng serve runtime` on port 4300 (`E2E_PORT` to change it) unless a server is already running there. Needs `npm run demo:prepare` and, once, `npx playwright install chromium firefox webkit` |

Before opening a pull request, all of these must pass: `lint`, `deps:check`, `schema:check`, `schema:docs:check`, `validate:examples`, `notices:check`, `nz:dark:check`, `icons:check`, `build:libs`, `test:libs`, runtime tests, the production build, `npm run e2e`. CI (`.github/workflows/ci.yml`) runs the same checks on every push to `main` and every pull request, in six jobs: `frontend` (which starts with `npm audit --audit-level=high`, `release:check`, `lint` and `deps:check`), `e2e`, `image` (builds the runtime image and starts it, as the demo and with a registry configuration), `java` (`mvn -B verify`), `bff-node` (its tests, `npm audit` and the two kits) and `conformance` (the kits against the reference services). A second workflow, `.github/workflows/security.yml`, runs gitleaks on the new commits, and on the whole history once a week; CodeQL runs in the default setup of the repository (JavaScript/TypeScript, Java and Actions, findings under *Security › Code scanning*), and secret scanning with push protection refuses a push that carries a known kind of secret; Dependabot (`.github/dependabot.yml`) proposes the updates of npm, Maven, Docker and GitHub Actions every week, never a major version of Angular, NG-ZORRO, TypeScript, the Node types or the Node image (Angular, NG-ZORRO and TypeScript always move together, in one pull request). When `npm audit` fails, update the dependency (`npm update <name>`, or an `overrides` entry when the fix is only in a transitive one) rather than lowering the level. When the e2e job fails, the Playwright report and traces are uploaded as the `playwright-report` artifact (open a trace with `npx playwright show-trace <trace.zip>`).

### Publishing the runtime (static hosting)

The runtime is a static site. Example on Render (a *Static Site* on the repository, *Root Directory* `frontend`, environment variable `NODE_VERSION=24.21.0`, and a *Rewrite* rule `/*` → `/index.html` for the routes of the single-page app): build command `npm ci && npm run demo:prepare && npm run deploy:config && npx ng build runtime`, publish directory `dist/runtime/browser`. With `RUNTIME_STUDIO_ORIGINS` set to the origin of a published Studio, that Studio can open the runtime with «Run project».

The runtime published this way is the demo: its data come from the in-browser back end, which knows the demo's `/api` endpoints and the staff service of `samples/medical-staff` (`runtime/src/demo/demo-medical-staff.ts`, described in `tools/demo-api.openapi.json` too).

### Releasing a version

Quadrava CE has one semantic version for the workspace and the libraries, a changelog and a release workflow ([ADR-20](docs/adr-20-versioned-distribution.md)).

1. **While working**: every change visible to users or to applications adds a line under `## [Unreleased]` in `CHANGELOG.md` (`Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`), in the same commit. Before 1.0.0 a minor version may break compatibility: say so, with what to do.
2. **The release commit**: the new version in `frontend/package.json` and in `frontend/projects/*/package.json` (also in the peer dependencies between the libraries, `^x.y.z`), then `npm install` (for the lock file); `[Unreleased]` becomes `## [x.y.z] - YYYY-MM-DD` with a new empty `[Unreleased]` above it, and the links at the bottom. `npm run release:check` must pass. Commit: `chore(release): x.y.z`.
3. **The tag**: `git tag -a vx.y.z -m "Quadrava CE x.y.z"` and `git push origin vx.y.z`. The *Release* workflow runs the checks of CI, compares the tag with the versions and the changelog, publishes `ghcr.io/<owner>/quadrava-runtime` (`x.y.z`, `x.y` and `latest`; only `x.y.z` for a pre-release such as `x.y.z-rc.1`), publishes the CLI `@sramaccini/quadrava-cli` and the five libraries (`@sramaccini/quadrava-schema`, `-expressions`, `-core`, `-components`, `-services`) on GitHub Packages (a pre-release under the `next` tag), publishes the same CLI on npmjs as `@logicwarez/quadrava-cli` (job «CLI on npmjs», with trusted publishing and provenance, while the repository variable `NPMJS_CLI` is `true`), and creates the GitHub release with the notes of the changelog section, the runtime web build (`quadrava-runtime-web-x.y.z.tar.gz`) and the SBOM of the workspace in CycloneDX (`quadrava-x.y.z.cdx.json`, the build tools marked with `cdx:npm:package:development`). The image carries its own SBOM and provenance as attestations (`docker buildx imagetools inspect ghcr.io/<owner>/quadrava-runtime:x.y.z --format '{{ json .SBOM }}'`).

**Using the libraries from another project** ([ADR-21](docs/adr-21-open-core.md)). The sources import the short names (`core`, `schema/validation`…); a consumer installs every library it uses, and those they require, under those names with npm aliases, and reads the scope from GitHub Packages (a token with `read:packages`):

```json
"dependencies": {
  "schema": "npm:@sramaccini/quadrava-schema@0.43.0",
  "expressions": "npm:@sramaccini/quadrava-expressions@0.43.0",
  "core": "npm:@sramaccini/quadrava-core@0.43.0",
  "components": "npm:@sramaccini/quadrava-components@0.43.0"
}
```

```text
# .npmrc
@sramaccini:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

All the aliases must be declared: npm would otherwise install the missing peer dependencies (`core`, `schema`) from npmjs, where those names belong to other packages. The `schema` package also carries the JSON schemas, in `schemas/*.schema.json`.

The first time, the packages on GitHub (the image and the CLI) are private: make them public in their settings if they are meant for everyone. The CLI and how a project uses it in its CI: [frontend/projects/cli/README.md](frontend/projects/cli/README.md). The image and its variables: [docker/runtime/README.md](docker/runtime/README.md).

## 4. Adding or changing a component

Example: adding a `progress` node.

1. **Schema.** Add the node definition in `projects/schema/src/lib/screen.schema.json` (properties, `required`, `additionalProperties: false`), run `npm run schema:sync`, and add the TypeScript type next to the others.
   * Columns are layered: `columnProps` (shared with detail fields) → `tableColumnProps` (`sortable`, `onClick`, `aggregate`) → `dataColumn` (`filter`, `groupable`); each closed variant uses `unevaluatedProperties: false`. State paths use `$defs/statePath`.
   * Ajv runs in strict mode: a subschema with `properties` needs `type: object`, and a `required` inside `if/then` or `anyOf` needs the property declared there too.
   * Write regex patterns from a script file, not a shell heredoc (double backslashes get collapsed).
2. **Component.** Create `projects/components/src/lib/progress.component.ts`: standalone, `ChangeDetectionStrategy.OnPush`, inputs through `input()` / `input.required()`. Resolve expressions through the screen runtime from `core`; never evaluate strings yourself. Keep data logic in pure functions (see `table-data.ts`, `chart-geometry.ts`) so it can be tested without rendering. If the node writes to the screen state (`bind`), give the state an initial value in `ScreenRuntime.seedFilters`, so expressions and data sources never see a missing key.
   * If it reads a data source, wrap its content in `<lc-busy [busy]="source().status === 'loading'" [empty]="…no data yet…">`: the shared activity indicator (delay, minimum time, "taking longer than usual", `aria-busy` and the live announcement). Do not draw a loading state of your own, and do not show "no results" while loading.
3. **Register.** Add it to `STANDARD_COMPONENTS` (and export it from `public-api.ts`). Application-specific components are registered with `provideLcComponents(extra)`.
4. **Tests.** Cover rendering, expression-driven state (`visibleIf`, `enabledIf`, `can()`), the fail-closed behaviour, and any action it triggers.
5. **Example.** Add the usage to a showcase screen in `examples/showcase-*.json` and run `npm run validate:examples`.
6. **Studio.** Quadrava Studio, the visual editor of the commercial edition, lives in its own repository and builds on the published packages: a new type needs a template and a palette entry there. Say it in the changelog line («new component `progress`»), so that the commercial edition adds them when it moves to the version. Properties need nothing: its panel reads them from the schema.
7. **Docs.** Update the component catalogue and, if the language changed, the functional document.

### 4a. Adding a validator

Field validation (ADR-15, component catalogue § 2.29) runs on validators: pure descriptors in `core` (`validators.ts`), checked by the engine in `validation.ts`, which compiles the flat constraints, `validate` and the `validation` list of a field (and the rules of a form) into one list. Components never check values themselves: `form`, `input`, `filterBar` and `repeater` call `checkValue` (`components/field-validation.ts`).

* **In an application.** `provideValidators({ name, appliesTo?, messageKey?, checksEmpty?, hints?, validate })`: `validate(value, params, { values, label })` returns `null` or a failure `{ params? }` whose parameters fill the message (`lc.validation.<name>` in the application's catalogues). Screens use it with `{ "use": "<name>", "params": {…} }`, expressions with `isValid('<name>', value, params)`. Throw `InvalidValidatorParams` for parameters that make no sense (never with the value in the message): the field becomes invalid and the reason goes to the diagnostics.
* **Remote rules and errors of the services.** `{ "remote": "<data source>" }` runs through `RemoteChecks` (`core/remote-checks.ts`), one per form or standalone field: `checkRules` asks it for the outcome of a value and it schedules the request (debounce, `ScreenRuntime.query(…, signal)`, cancelled by a newer value), so a component only passes it in `validationEnv(…, remote)` and calls `settle()` before sending. Field errors of a Problem (`contracts/problem.yaml`) are sanitised once by `fieldErrorsOf` (in `services` for `HttpDataClient`, in `ScreenRuntime` for any `DataClient` that puts `fieldErrors` on its error), travel in `CallResult.fieldErrors` and reach the form through `runSteps(…, { onFieldErrors })`. A fake back end throws `Object.assign(new Error('422'), { status: 422, fieldErrors })` (see `runtime/src/demo/demo-backend.ts`, the staff endpoints).
* **Standalone fields.** `input` registers its field with `ScreenRuntime.registerField(group, …)`: `groupValues(group)` gives the values of the group to its rules (as `form` and as the values next to the field), and `placeFieldErrors` routes the field errors of a `call` started outside a form to the fields with that name. Remote rules of the cells of a repeater use the `RemoteChecks` of the form or field that hosts it, with `ValidationEnv.slot` (`lines[0].`) keeping one check per cell.
* **Personal data in passwords.** `ValidatorContext.personal` holds the values of the text fields next to the checked one (`personalValues` in `components`), never other passwords: validators that look for personal data read it instead of `values`.
* **Built in.** Add the descriptor to `STANDARD_VALIDATORS` (a format: a pure check in `formats.ts`, with valid and invalid samples in `formats.spec.ts`, never real personal data), its messages `lc.validation.<name>` in `components/messages.ts` (Italian and English), and, so that screens can write it with its own key and the editor shows its parameters, a variant in `$defs/fieldRule` and `$defs/formRule` of `screen.schema.json` (its own properties, plus `message`, `when`, `severity` and, for forms, `fields` named with `true`: their schema is shared in `$defs/ruleOptions`; and a flat property if it is common), with `ed.variant.<key>` in the editor messages; then `schema:sync` and `schema:docs`. A new format only needs the enum of `format` and the check.

## 5. NG-ZORRO rules

1. **Import per component** (`NzCardModule`, `NzTableModule`, ...) in the standalone component; never import a whole bundle.
2. **Icons are registered, not fetched.** Add the icon to `ICON_TYPES` in `icon.component.ts` (that map also decides which JSON icon names are accepted). An unregistered icon would trigger a network request.
3. **Strings in modals and messages are HTML.** `NzModalService` and `NzMessageService` render strings as HTML. Pass dynamic text through a component (`ConfirmMessageComponent` with `NZ_MODAL_DATA`) or `escapeHtml` (see `NzNotifier`). Never pass a JSON value through unescaped.
4. **Modals need the module provider.** `NzModalService` is provided through `importProvidersFrom(NzModalModule)` in `provideLcComponents`; do not add `NzMessageModule` (it does not exist; the service is root-provided).
5. **Forms:** NG-ZORRO controls use `ngModel`, so form elements carry `ngNoForm` to avoid the NG01352 / NG01354 errors, and validation stays in the platform (CEL rules), not in Angular validators.
6. **Dates:** never create a new `Date` inside a template binding with `ngModel`; it loops change detection. Use a `computed` map (see `dates` in `filter-bar.component.ts`).
7. **Tables:** do not use `nzScroll` (it adds a measuring row); wrap in an `overflow-x: auto` container. Paginate on the server with `nz-pagination`, not the table's built-in paging.

8. **Layout trap.** `nz-layout` stacks its children in a column and switches to a row only when it contains an `nz-sider`. The side menu here is our own `lc-sidebar`, so the app shell sets `flex-direction: row` explicitly.
9. **Palette trap.** `@ant-design/colors` `generate` turns dark base colours into greyish tints; for the light theme the bridge derives success/error tag backgrounds by mixing the colour with white.
10. **Scroll containers.** An `overflow-x: auto` wrapper also shows a vertical scrollbar when its content is one pixel too tall: keep pagination outside it.
11. **Arrays in `ngModel`.** Like dates, a new array on every change detection (multi-select values, range pickers) makes NG-ZORRO re-render forever (NG0103): compute them once per value in a `computed` map.
12. **Tree titles are HTML.** The default `nz-tree` title uses `innerHTML` while searching: render titles with `nzTreeTemplate` and plain text (see `tree.component.ts`).
13. **Date picker language.** With the date-fns adapter, month and day names follow `NzDateAdapter.setLocale` (not `NzI18nService.setDateLocale`); `provide.ts` keeps it in step with the active language.
14. **Content projection.** Elements meant for a NG-ZORRO slot (for example `nz-filter-trigger` in a `th`) must be the only root node of their `@if` block; put companion elements (the dropdown menu) inside them.
15. **Sorting events.** Sorting one column makes `nz-table` emit "no sort" for the others: ignore a reset for a column that is not the sorted one.

The Italian locale is patched in `provide.ts` (`rangeQuarterPlaceholder` is missing upstream); keep that patch when upgrading.

## 6. Theming

* The theme JSON becomes `--lc-*` variables (shell, sidebar, spacing) in `core`.
* `theme-bridge.ts` converts the primary, success and error colours into the full `--ant-*` palette with `@ant-design/colors` `generate`. Only colour variables exist at run time in NG-ZORRO, so radius, density and typography tokens are not mapped.
* Dark themes add `<link id="lc-nz-dark-theme" href="nz-dark.css">`; the stylesheet is built by `angular.json` (bundle `nz-dark`, `inject: false`). Light themes remove it.
* The application shell is theme-driven too. `tokens.layout` (optional) sets `sider` (tone, background, text, mutedText, activeBackground, activeText, border, width, collapsedWidth), `header` (background, text, border, height), `pageHeader` (colours, `paddingTop`, `paddingBottom`, `breadcrumbGap`), `content` (`padding`, `paddingTop`), `section` (`padding`, `titleHeight`) and `gap`; they become `--lc-sider-*`, `--lc-header-*`, `--lc-page-header-*`, `--lc-breadcrumb-gap`, `--lc-content-padding(-top)`, `--lc-section-*` and `--lc-gap`, with fallbacks derived from the base colours and the measures of Ant Design Pro. `gap` wins over `density`, which still sets the height of the controls. For example, a tidy but compact look:

  ```json
  "layout": { "pageHeader": { "breadcrumbGap": 10, "paddingBottom": 12 }, "content": { "paddingTop": 16 },
              "section": { "padding": 16, "titleHeight": 44 }, "gap": 12 }
  ``` The side bar and page header read only those variables; `tone` merely selects the NG-ZORRO menu style.
* Never hard-code colours in components: use `var(--lc-*)` or NG-ZORRO tokens.
* **Logo of the application.** `brand` in the theme (name, logo, logoOnDark, icon, icons, showName, height) is drawn at the top left by `lc-app-brand` (`components`), in the runtime and in the previews of Studio; without it the Quadrava logo. The runtime also puts it in the browser tab (`document-brand.ts`): `name` as title and `icons` (svg, png32, appleTouch) as icons; without them, Quadrava's, and with `icons` a kind not given is left out rather than taken from Quadrava. Images are relative addresses served next to the application (`images/logo.svg`), `https://` or `data:image/…;base64` (`safeImageSrc`, as for the `image` component); a `data:` logo travels with the theme, so it also works from the registry and with «Run project». Example: the `classic` theme of the demo (Acme Office). In Studio the logos are loaded from the computer and embedded by the property panel (properties with `contentMediaType: image/*`).

## 6a. Brand

* `assets/brand/` is the single source of the Quadrava brand (read its README: colours, typeface, minimum sizes, clear space; do not recolour or distort). Apps copy what they need into `projects/<app>/public/brand/`; when the assets change, copy them again.
* The logotype is `lc-quadrava-wordmark` (`product`, `icon`, `tone`, `compact`), HTML text in Sora rather than the SVG logos, which use `<text>` and would fall back to another typeface when loaded as images. Sora comes from `@fontsource/sora` (`latin-400.css`, `latin-600.css` in the `styles` of both apps in `angular.json`).
* Brand colours are an exception to the no-hard-coded-colours rule: they are fixed by the brand, with a light and a dark variant, and never follow the theme.
* Below 32 px use the `*-icon-small.svg` variants (favicon, header, side bar).
* `lc-sidebar` takes an application brand through content projection (`<x lcBrand>`); without it, it shows `logo` (or a default icon) and `brand`.

## 6b. Texts and languages

* Never write user-facing text in a component. Texts that come from the JSON go through `runtime().text(value, scope)`, which evaluates `{{ }}` (including `t()`); this includes labels of columns, fields and actions. The platform's own strings use `inject(I18n).t('lc.something')` and a key in `components/src/lib/messages.ts` (add it to both `it` and `en`).
* `I18n` (core) holds the active language and two layers of messages: the application's (wins) and the built-in `lc.*` layer. Reading it inside a template or a `computed` is reactive: changing the language updates the screen without reloading.
* Expression functions (`t`, `fmtCurrency`, `fmtNumber`, `fmtDate`, `plural`) live in `expressions` and have no side effects. CEL cannot register namespaced functions (`fmt.currency`), so the names are flat. A map with mixed value types in `t()` needs `dyn(...)` around the values: `{'n': dyn(1), 'name': state.name}`. A plain `{n}` placeholder is not localised: write `{n, number}` for numbers. Reading a state key that does not exist yet is an error (reported to diagnostics): guard with `has(state.key)`.
* The result is always plain text. Never bind a translation to `innerHTML` or to NG-ZORRO modal/message strings without escaping.
* NG-ZORRO's own locale follows the active language (`provide.ts`); an unknown language falls back to English.

## 7. Ports and dependency injection

Everything external to the interpreter is an abstract class used as a DI token: `Authorization`, `UserProvider`, `DataClient`, `ScreenNavigator`, `Notifier`, `RuntimeDiagnostics`, `RuntimeTracer` (optional: spans `screen.open`, `action.run`, `http.client`, architecture § 8), `Confirmation`, `FormDialog` (the `dialog` step; implemented by `DialogForm` in `components`).

**Files.** `DataRequest` may carry a `file` (`field`, `name`, `type`, `blob`): `HttpDataClient` then sends a multipart body (`FormData`) with the file in its part and each body entry as a text part. `ScreenRuntime.execute(name, args, scope, file)` attaches it.

**Queries and refresh.**

* `ScreenRuntime.query(name, args, scope)` runs a data source without changing its shared state (used by lookup fields and by the server data table, so that two components on the same source do not disturb each other).
* Components that query a source themselves should watch `ScreenRuntime.refreshCount()[source]`: the `refresh` step increments it for every source, and on non-GET sources that is all it does (it returns `{ ok: true, data: null }`).
* Data source expressions always see `search`, `lookupKey` and `request` (null until a component sets them).

**Settings of the application.** Before starting, the runtime also reads the languages and the themes of the application: from `examples/project.json` with the examples (the manifest of the demo project), from `languages` and `defaultLanguage` of `definitions` with the registry (which does not hold the project); without them, English and Italian (`loadApplicationSettings`, token `APPLICATION_SETTINGS`). The **settings** of the application (`settings` of `project.json`, or `definitions.settings` with the registry) reach the expressions as `settings.<name>` through the core token `SETTINGS_VALUES` (a function, so that Studio's preview can change them); the base address of a data sources document (`baseUrl`) is joined to the url of each data source by `resolveDataSources` (`joinUrl`). The initial language is the last one chosen, otherwise the browser's if the application has it, otherwise its default one. The initial theme is the last one chosen (`lc.theme`, as the language is `lc.language`) if the application still has it, otherwise its first one.

**Run from Studio.** With `?studio=<origin>` (Studio's «Run project», ADR-16) the runtime, if `runtime-config.json` lists that origin in `studio.origins`, asks `window.opener` for the project (`core/studio-link.ts`: snapshot, messages, `SnapshotDefinitions`) and starts on it, whatever its `definitions`; the ports stay those of the configuration. The tab remembers its Studio for reloads (sessionStorage). A configuration for production should not list any Studio.

**Choosing the implementations.** The runtime chooses them at start-up from `runtime-config.json`: without `services` it plugs in the demo fakes and `DemoShellSession` (profiles chosen when signing in again, simulated network in the settings dialog); with `services: { source: 'bff', appId }` it calls `provideLcServices` and uses `BffShellSession` (user name, permission count, logout). An optional `tenantSwitchUrl` (a path of the same origin, for example `/bff/tenant`) turns on the tenant choice in the user menu for users with more than one tenant (ADR-18); an optional `roleSwitchUrl` (for example `/bff/role`) the choice of the operational role for users with more than one (ADR-28): `HttpSession.switchRole` posts it and reads the user and the permissions again, then the shell checks the `requires` of the current screen and goes to the home if the new role may not open it; an optional `logLevel` (`error`, `warn`, `info` or `off`; `warn` if absent) chooses which technical reports this environment sends to telemetry. In a `provideAppInitializer` callback call every `inject()` before the first `await`: afterwards the injection context is gone (NG0203) and the app does not start.

**Adding a port.** Declare the abstract class in `core`, inject it where needed, provide a fake in `runtime/demo`, and a real implementation in `services` (or `components` when it is UI). Components must depend on the abstraction only.

## 8. Security rules (non-negotiable)

* No `innerHTML`, `bypassSecurityTrust*` or `eval`/`new Function` in application code.
* Rich text goes through `parseMarkdown` (core) and `lc-markdown`, which renders the tree with templates. Never add raw HTML support to the Markdown dialect. In the rich text editor the DOM is built with `createElement`/`textContent` (`renderMarkdownInto`) and read back only through `domToMarkdown`, which keeps the allowed tags and checks link addresses with `safeHref`.
* No secrets, tokens or personal data in JSON, logs, URLs or storage. Tokens are never put in `localStorage` / `sessionStorage`.
* Expressions fail closed; evaluation errors go to `RuntimeDiagnostics`, never thrown during rendering.
* Data-source URLs must stay relative; trace headers are same-origin only.
* Permissions have the shape `domain.resource.action`.
* The front end is not an authorization boundary: every rule must also hold in the back end.

## 9. Testing

Vitest runs in jsdom through `ng test`. Conventions:

* One `*.spec.ts` beside the unit; describe behaviour, not implementation.
* Use `provideLcComponents()` in any test that renders NG-ZORRO components (otherwise icons and the modal service are missing).
* `settle(fixture)` flushes microtasks and change detection; prefer it to arbitrary timeouts.
* `select-testing.ts` provides `stubViewportHeight()` and `openSelect(...)`: `nz-select` options use CDK virtual scroll and render nothing in jsdom unless the viewport height is stubbed; wait for the options before clicking them.
* `components/src/lib/screen-testing.ts` renders a screen with the standard catalogue and recording fakes (`renderScreen`, with `requests`, `toasts`, `navigations`, `reports`, `settle`, `until`). `runtime/src/app/showcase-testing.ts` opens a demo screen with the showcase documents (`openShowcase`); it also stubs `Element.scrollTo`, which jsdom lacks and the select option list calls.
* Showcase tests also assert that `DemoDiagnostics` stays empty: an expression error in an example is a bug.
* Overlays: closed modals remain in the DOM during animation; select the **last** `.ant-modal-confirm`. Toasts are in `document.body .ant-message-notice`; tables exclude `.ant-table-placeholder` when counting rows.
* Test the configuration of what jsdom cannot verify (for example `nzAutofocus: 'cancel'`), and note the limit in the test.
* Runtime specs import the demo JSON, so run `npm run demo:prepare` first.

### End-to-end tests (Playwright)

What jsdom cannot see (layout, real NG-ZORRO overlays, attributes as the browser applies them) is tested with Playwright in `frontend/e2e/`, against the demo with its in-browser fake back end (`playwright.config.ts`).

* One `*.spec.ts` per showcase screen; open it by URL (`/showcase/<screen>`) after fixing the language with `page.addInitScript(() => localStorage.setItem('lc.language', 'it'))`.
* Prefer user-facing locators: `getByLabel` (field labels are `<label for>`; for `nz-select` and `nz-switch` they point at the control), `getByRole`, the visible text of `nz-option-item`. Use `data-region`, `data-node-id` and `data-node-type` when there is no accessible name.
* Check layout with `boundingBox()` at explicit viewport sizes (`page.setViewportSize`), with a tolerance of a pixel or two, not with full-page screenshots.
* Rely on Playwright's auto-waiting assertions (`toBeVisible`, `toBeEditable`, `toHaveCount`), never on fixed timeouts.

Real focus handling and the dark theme are not covered yet (the application shell follows the Ant Design Pro look, driven by the theme); check them manually with `npm run start:runtime` for UI changes.

## 10. Code style

* `npm run lint` and `npm run deps:check` must pass (CI runs them). TypeScript strict; no `any` without a comment (`// eslint-disable-next-line @typescript-eslint/no-explicit-any -- <reason>`); prefer `readonly`, signals and `computed`.
* Standalone components, `OnPush`, `input()` / `output()` functions, new control flow (`@if`, `@for`).
* Accessibility: landmarks and labels (`role`, `aria-label`), keyboard operability, no colour-only meaning.
* Everything is in English (the project is open source): code, identifiers, comments, test names, schema and contract descriptions, diagnostics, documentation and commit messages. Italian is only one of the translation catalogues of the user-facing texts.
* Keep libraries free of application knowledge: there are no built-in areas or domains.

## 11. Contracts and reference implementation

* **Contract first.** Change `contracts/*.yaml`, validate it, then change the code. Breaking changes need a new version path.
* The reference implementation (`reference/`) is non-production by design: keep it simple and clearly labelled.
* Build with `mvn verify` from `reference/`. Permission checks and the `X-Permissions-Version` header must match `authz.yaml`.
* **Two light BFFs** follow the same contract (ADR-27). The minimal Node BFF (`reference/bff-node`, Node 24 and `openid-client`, sessions in memory, operational roles of ADR-28 from the `base` flags of `permissions.json`) replaces the reference BFF on port 8080 with the same callback of the development realm: with Keycloak up (`cd idp && docker compose up -d keycloak`), `npm ci && npm start` in `reference/bff-node`, then `npm run demo-api` and `npm run start:runtime:bff` in `frontend/` instead of `npm run stack`, which starts the Java BFF. `npm test` there runs its unit tests (no Keycloak needed); CI runs them and the BFF and authorization kits against it (job «Node BFF»). Details and configuration (`BFF_*` variables): `reference/bff-node/README.md`. The oauth2-proxy and nginx one is in `docker/bff-lite-proxy/`.
* **Light BFF with oauth2-proxy and nginx** (ADR-27, [docker/bff-lite-proxy/README.md](docker/bff-lite-proxy/README.md)): configuration only, nothing to build. With the Keycloak of `idp/` running (recreated once, to import the client `quadrava-bff-lite-proxy`) and the demo API on 8084 (`node tools/demo-api.mjs` from `frontend/`): `cd docker/bff-lite-proxy && docker compose up -d`, then http://localhost:8091 (the runtime image with the examples). Its kits, from `frontend/`: `npm run conformance:bff -- --bff http://localhost:8091 --return http://localhost:8091/ --user administrator --password administrator`, and `npm run conformance:authz -- --authz http://localhost:8091 --app demo --cookie "…" --other-cookie "…"` with the cookies of two signed-in sessions. The permissions per role, with the `base` flags of the operational roles (ADR-28), are in `docker/bff-lite-proxy/role-permissions.json`, read again at every call.

## 12. Commits and pull requests

* Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`), a scope when helpful (`feat(components): ...`).
* Small, reviewable pull requests; commit generated files (`*.schema.ts`) together with their source JSON.
* Include tests and documentation updates in the same change. Describe how you verified UI changes.
* Architecture-level decisions are recorded as ADRs (see the architecture document).

## 13. Known limits

* The collapsed side menu opens groups in a popup.
* Logout from the apps is a JSON call (`Accept: application/json`, CSRF header) answered with `{"redirect": …}`: with `csrf().spa()` a form field would need the masked token.
* The Playwright suite runs in Chromium, Firefox and WebKit. On a Windows machine whose security settings block programs downloaded outside a store (Smart App Control), Playwright's Firefox does not start (`spawn UNKNOWN`): run `--project=chromium --project=webkit` there and leave Firefox to CI.
* jsdom has no `document.execCommand`: the rich text toolbar is tested end to end (`e2e/showcase-input.spec.ts`); unit tests cover the Markdown ↔ DOM conversions and the value flow.
* Inside a CEL single-quoted string a real newline is a syntax error: write `\n` in `t()` fallbacks (in screen JSON, `\\n`).
* `validate:examples` checks translation keys and CEL expressions (with `checkScreenExpressions` of `core`, as Studio does); the runtime test `i18n-examples.spec.ts` also checks that no text of the examples is left untranslated.
* Component limits that remain (no nested repeaters, no chart zoom, no row selection in the server data table) are listed in the component catalogue, § 3.
* NG-ZORRO 22's `nz-input` has its own `readonly` input and writes the attribute from it: bind `[readonly]`, never `[readOnly]` (the property binding is overwritten and the field stays editable).
* Single fields are drawn by `lc-field-control` (`components`), shared by `form`, `input` and `filterBar` (`variant="filter"`: "all" placeholder and choice, switched-off checkboxes mean no filter): a new field type goes there once.
* `DataClient.request(request, { signal })`: the runtime aborts a GET that a newer one supersedes (and all of them when the screen is left); writes are never aborted. Identical concurrent `query` GETs share one call. A custom `DataClient` should honour the signal.
* The expression engine caches compiled CEL and parsed templates (2000 entries, least recently used evicted): evaluating the same text again costs no parsing.
* NG-ZORRO parts with fixed or too light colours (tag text, select placeholders and arrows, waiting steps, out-of-month calendar days) are overridden by a stylesheet the theme bridge adds (`NZ_CONTRAST_CSS`); tag text colours are computed from the theme to reach 4.5:1. Group titles of the side menu get `tabindex`, `role` and `aria-expanded` after every render, and `nz-tree`'s hidden input and icons leave the accessibility tree: NG-ZORRO does not provide them. For the same reason the selection checkboxes of the tables are `label nz-checkbox` with a visually hidden name (`td[nzChecked]` names the wrapper, not the input), `form` writes `aria-required` and `aria-describedby` on its controls after every render, and `provideLcComponents` renames the close button of every dialog (`localizeDialogClose`), whose «Close» is fixed in the library. The focus ring is a rule of `NZ_CONTRAST_CSS` (`:focus-visible`, colour `--lc-focus-ring` computed by `themeToNzVars`): a component that draws its own ring uses the same variable. Dialogs give the focus back with `DialogOpener` and `returnFocus` (`dialog-focus.ts`): a new kind of dialog should use them too. The filter of a table column is our own `button nz-th-extra nz-dropdown` (NG-ZORRO's `nz-filter-trigger` is a span that cannot take the focus), and the title of a sortable column a `button.lc-sort` whose click reaches the `th` that sorts.
* Steps `validate`, `print` and `export` live in `core/action-engine.ts`; standalone fields register their check with `ScreenRuntime.registerValidator(group, check)` while they are on screen. Not to be confused with the field validators (`ValidatorRegistry`, `ScreenRuntime.validatorRegistry`, § 4a).
* The precompiled validators are the secondary entry point `schema/validation` (`validateScreen`, `validateTheme`…): import them from there, not from `schema`. The runtime and `core` load them with `await import('schema/validation')`, in parallel with the document they check, so they stay out of the initial bundle (about 370 kB, 24 kB transferred); the editor imports them statically.
* `validate:examples` compiles every `pattern` of the screens as the runtime does (`u` flag, whole value, at most 500 characters); `messages.pattern` is a text and is skipped.
* `DefinitionSource.messages(locale)` returns a catalogue (key → text): the demo reads `examples/i18n`, the registry the published `messages` document. A new language needs its catalogue in both places (`publish:examples` publishes the files).
* Layout containers (`box`, `grid`, `border`) read the position of each child from the child itself (`grow`, `span`, `region`, declared on every node in the schema). Inside them `--lc-input-max: none` lets fields fill the cell; a new container that holds nodes must also be added to `seedFilters` in `ScreenRuntime` (so that the state of nested fields exists before the first load) and to `LAYOUT_CONTAINERS` in the editor's `schema-info.ts`.
* After `npm run build:libs` restart the dev servers: they do not reload `dist`, and one left running while `dist` is rebuilt fails with "module 'components' could not be found" until restarted.
* `provideNzIcons` is not cumulative: a second call replaces the icons registered by `provideLcComponents`. An app that registers its own icons must repeat `Object.values(ICON_TYPES).map((i) => i.icon)` (Quadrava Studio does).
* Developer diagnostics are not translated and are written in English: schema and expression issues, the technical detail of loading errors, and the messages of the `services` library. Everything the end user reads is translatable: a screen or a menu that cannot be loaded shows `lc.screenNotFound` (404 or 403 from the definition source), `lc.screenLoadFailed` or `lc.navigationLoadFailed`, and the detail goes to `RuntimeDiagnostics`. A `DefinitionSource` puts the HTTP code in the error's `status` so that the two cases can be told apart.
* Adding a language means adding `examples/i18n/<code>.json` (same keys as `it.json`), an entry in `LANGUAGES` of the demo, and, for the platform strings, a block in `components/src/lib/messages.ts` and a NG-ZORRO locale in `provide.ts`.
