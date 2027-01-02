# Changelog

Notable changes of Quadrava Community Edition (CE), per release. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html) (ADR-20).

What a version covers: the JSON languages (`frontend/projects/schema`), the libraries, the runtime and its container
image, the CLI and the contracts (`contracts/*.yaml`, which also carry their own version); up to 0.3.0 also
Quadrava Studio and the reference registry, which since 0.4.0 are the commercial edition (ADR-21). Before 1.0.0 a minor
version may break compatibility; the entry then says so under **Changed** or **Removed**, with what to do.

How to release: DEVELOPMENT-GUIDE, «Releasing a version».

## [Unreleased]

### Changed

- `graph`: a node goes in a column after all the nodes that lead forward to it, no longer after the nearest one, so that
  the last status of a workflow comes last also when there is a shortcut to it. When the distance from the start does not
  tell which way is forward, the order of the nodes in the data does.

### Fixed

- `graph`: the lines no longer pass behind the boxes of other nodes. Connections that go back run beside the columns and
  below the nodes, each on its own line; one that goes past a column has its own room in it, with its name there.

## [0.45.0] - 2026-12-30

### Added

- `toneField` and `tones` on `item` of `comments`: the colour of the status badge from another field of the row, with the
  colour of `badges` when that field has no tone.
- `lc-badge` (`BadgeComponent`) and `keepFocusInside` in the components library.

### Fixed

- `table`, `dataTable` and `serverDataTable`: a badge is at most 200 px wide, a longer text ends with «…» and the tooltip
  shows it whole, so that it no longer pushes the row actions out of view.
- `graph`: when it is larger than its box it opens with the node of `highlight` in view.
- `dialog`, `view` and screens opened in a window: the first frame of the window no longer takes the focus from a field
  the user has already reached.

## [0.44.0] - 2026-12-23

### Added

- `textField` on the columns of `table`, `dataTable` and `serverDataTable` and on the fields of `detail`: the text comes
  from another field of the row, with the value as usual when it is empty; with `format: "badge"`, `toneField` and
  `tones` pick the colour from a field of the row. Sorting, filters, groups and server requests keep using the value of
  `field`; filter options and group headers show the text of a row with that value.
- `fromTextField` and `toTextField` on `changes` of `comments`: the texts of the old and new value from fields of the
  row, with the translated value when they are empty.

### Fixed

- `menuButton`: a long label stays inside the room of the button, shortened with «…» and with the arrow visible; the
  tooltip shows it whole.
- `graph`: a long node label goes on two lines and ends with «…», with the whole text in the tooltip; long names of
  connections are shortened the same way and the room between columns fits them. Connections between the same two
  nodes no longer write their names on the same spot, and the name of a connection that goes back no longer lands on
  a box.
- `dialog`, `view` and screens opened in a window: when the opening animation ends, the focus stays in the field the
  user is already typing in instead of moving to the cross, where the next space closed the window and lost the text.

### Security

- CLI: the svgo inside it uses css-select 7, css-what 8.1 and domutils 4.1, without the known advisories on deeply
  nested documents and selectors (`assets add` reads SVG files). The development tools move to minimatch 11.0.22 and
  probe-image-size 7.5.0 for the same reason.

## [0.43.0] - 2026-12-21

### Added

- `drafts` on a `form` with `edit: "inline"`: the text not saved yet is kept when another field opens and when the source
  is read again; more fields stay open, each with its own ✓ and ✕, and a save blocks only its own field. When the saved
  value has changed under a text, a notice shows it with «Keep mine» and «Use theirs», and the field cannot be saved until
  one is chosen. Off by default.
- `sticky` on a child of `grid`: it stays in view near the top of the window while the page scrolls, with its own scroll
  when it is taller than the window; `stickyHeader` beside it keeps the first component of a `section` or of a `box` in a
  column at the top of the panel. Both are off by default, in the single column (below 600 px) and on paper.
- The CLI on npmjs as `@logicwarez/quadrava-cli`, installed with no token or `.npmrc` entry
  (`npx @logicwarez/quadrava-cli@0.42.0 validate`): 0.42.0 is there, and every release publishes it, with provenance,
  next to `@sramaccini/quadrava-cli` on GitHub Packages (ADR-20, amended).

## [0.42.0] - 2026-12-02

### Added

- `groupLabel` on the columns of `dataTable` and `serverDataTable`: the header of the groups of that column, with the
  value of the group in `value` and `text` (as shown), for example `"groupLabel": "{{ text }}"` for the value alone
  instead of «Label: value». The button that opens and closes the group is named with the same text.

## [0.41.0] - 2026-12-01

### Added

- The empty value in `valueKeys` on table columns and stats: the key `""` translates `""`, `null` and a missing field,
  for example `"valueKeys": { "": "summary.unassigned" }` to show «Unassigned» where the cell would be blank.
- `tones` and `toneField` on `chart`: a colour for each category by its value (or the value of another field of the row),
  for the slices of a pie and the bars of a bar chart with a single series; the legend follows, values not listed are neutral.
- Spacing tokens in the theme's `layout`: `pageHeader.paddingTop`, `pageHeader.paddingBottom` and `pageHeader.breadcrumbGap`,
  `content.paddingTop` (between the header and the content), `section.padding` and `section.titleHeight`, and `gap`
  (between components and panels, independent of `density`). The defaults keep the earlier measures.

### Fixed

- The items of the «…» menu of a bar of links open wherever their row is clicked: a click on the edge of a row closed
  the menu and opened nothing.

## [0.40.0] - 2026-11-30

### Added

- `maxHeight` on `comments`: past that height (in pixels) the rows scroll inside the feed, in a region the keyboard
  can reach; the filter chips, the order button and the box for writing stay outside it.

## [0.39.0] - 2026-11-30

### Added

- A menu at the end of a bar of links: a bar in `tabBars` can be an object with its links in `items`, the items of
  a «…» menu in `more` (same fields as the links) and the name of the button in `moreLabel`; the plain list keeps
  working. `tabBarParts` in `core` reads both forms.

### Changed

- `NavigationDefinition.tabBars` is typed `Record<string, NavigationTabBar>` (a list of links or the object with
  `items` and `more`), and the `tabs` input of `lc-tab-bar` takes a `NavigationTabBar`: code that reads the
  bars as arrays uses `tabBarParts`.

## [0.38.0] - 2026-11-30

### Added

- The cell format `progress`: a value from 0 to 100 drawn as a bar with the number next to it, in tables, data tables
  and the detail.
- `centerLabel` on a `pie` chart: a text under the total in the middle of the ring, also read with the total in the
  equivalent table.
- `item` and `groupBy: "day"` on `comments`, for a feed of the activity of many items: under the author the label of
  the item a row belongs to (a link to its screen with `navigate`) and its status as a badge; the rows under a
  heading for each day (Today, Yesterday, the date).
- Bars of links between screens that belong together: `tabBars` in the navigation, defined once by name, and
  `tabBar` on each screen that shows one under its title, with the current page highlighted (by screen and parameters,
  or by screen alone with `currentBy: "screen"`; `lc-tab-bar` in
  `components`, a place for it in the header of `lc-screen`). `quadrava validate` reports a bar that does not exist
  and the unknown screens of a bar.

### Fixed

- The pressed state of a toggle `button` or `menuButton` has a lighter tint (7% instead of 14%), so its text in the
  primary colour stays readable: at least 4.5:1 with the primary colour of every example theme, on surfaces and on the
  page background.

## [0.37.1] - 2026-11-30

### Fixed

- The fields of a form that is not inline take the keys typed on the keyboard: the form cancelled every keydown
  of its fields, so only pasted text arrived. The value of a field that cannot be changed in an inline form no
  longer cancels clicks, Enter and Space either.

## [0.37.0] - 2026-11-29

### Added

- `onChange` on the fields of a form: steps after every change made by the user, with `value`, `form` and `field`.
- The `set` step writes a field of a form as if the user had typed it, with the path `form.<field>`: from the steps of
  the form, or from anywhere on the screen with `form` set to the id of the form. An inline form opens the editor of the
  field with the new value. Nothing is saved until the user saves.
- The data source of `fieldsFrom` sees the values of its form as `form` (`"params": { "type": "{{ form.type }}" }`)
  and reloads when its resolved request changes, so the fields can follow a choice made in the form.
- `externalHref` on table columns (`table`, `dataTable`, `serverDataTable`) and on row actions: a link to an `https://`
  address from the data (`{{ row.url }}`), opened in a new tab with `noopener noreferrer`; any other address opens
  nothing (ADR-24, amended).

### Changed

- A `set` path that starts with `form.` now writes a field of a form. Before, it wrote `state.form.…`; a screen that
  kept values there should write `state.form.…` explicitly.
- The data source of `fieldsFrom` loads once its form is drawn, not when the screen opens, and is no longer part of
  the `screen.open` span.

## [0.36.0] - 2026-11-29

### Added

- `starters` on `comments`: suggested starts of a comment («Status update…», «Thanks…») as buttons under the empty
  writing box; a click puts their text in the box with the cursor at the end, without publishing.

### Changed

- The reference BFF moves to authz-library 2.8.0: `GET /authz/roles?app=` answers from the session with the roles of
  the user, the base roles first with their labels from `quadrava.bff.roles`, as the authorization contract 0.2.0 says
  (ADR-28). Building `reference/` needs the 2.8.0 package from GitHub Packages.

## [0.35.0] - 2026-11-28

### Added

- `zone: "offset"` on a `datetime` field: an instant instead of a time without zone. The field reads a value with an
  offset or `Z`, shows it in the time zone of the browser and sends `YYYY-MM-DDTHH:mm:ss±hh:mm`; the date limits and
  `after` / `before` compare such values as instants.

- `workLog.onEdit` and `workLog.onDelete` on `comments`: the Edit and Delete buttons of a work log in the activity
  feed run steps of the screen with the row in `row` (for example a window with the form of the time logged), instead
  of the text box of a comment, which could not save a work log without text.

### Changed

- The `focus` step on a `comments` node puts the cursor in its writing box (also as `field: "text"`) instead of the
  first button of the thread; with no box (no `onPost`, or `postIf` false) it is reported. A component can choose
  what `focus` reaches with `ScreenRuntime.registerFocus`.

## [0.34.0] - 2026-11-28

### Added

- A top bar for the application: `topBar` in the navigation names a screen whose components are drawn after the
  breadcrumb. The new `search` component asks a GET data source while the user types (the text in `search`) and lists
  the results (`labelField`, `secondaryField`, `iconField`); picking one runs `onPick` with it in `row`, Enter runs
  `onSubmit` with the text. The `openScreen` step opens any screen in a window, through the new `ScreenDialog` port, and
  goes on when that screen runs `close` (`ScreenDialogHost`).

- Attachments: a file field with `multiple` takes several files, each checked and uploaded on its own with a progress
  bar and its own error (`maxItems` the most); the `image` cell format draws a thumbnail from an address; the
  `preview` step shows the images and PDFs of the rows of a data source in a window as large as the page, with next and
  previous, through the new `FilePreview` port. `DataRequestOptions.onProgress` reports the progress of an upload
  (`HttpDataClient` with the XMLHttpRequest backend of `HttpClient`).

- Keyboard shortcuts of a screen: `shortcuts` gives keys (`m`, `shift+e`, `ctrl+k`) that run steps, with
  `visibleIf` and `enabledIf`; they are off while the user types in a field or a window is open over the screen, and
  `?` lists those available. The list is drawn by the new `ShortcutHelp` port, provided by `provideLcComponents()`.

- A `focus` step: `{ "focus": "link-form" }` brings a component into view and focuses its first field, `{ "focus":
  { "component": "content", "field": "description" } }` a field of a form, opening its editor in an inline form. It
  waits a moment for a component the steps before have just shown; a target not found goes to the diagnostics.

- An activity feed in `comments`: with `kindField` the rows of `changes` are drawn as «changed Status from To do to
  Done» (field names and values translated with `fieldKey` and `valueKey`) and those of `workLog` as «logged 2 hrs»
  with their text; `filters` adds chips (the standard All, Comments, History, Work log, or the chips of the screen with
  the kinds they show) and `orderToggle` a button that turns the order, kept in `orderBind` when given.

- The cell format `relative` for tables and the detail: a date shown as its distance from now («3 days ago»,
  «yesterday»), in the language of the user, with the full date as tooltip and for screen readers.

### Changed

- `detail` lays out its fields by its own width instead of the window's: in a narrow side column (under 480 px) the
  fields go one under the other, the label above the value, instead of overflowing.

## [0.33.0] - 2026-11-27

### Added

- `actions` on a field of a form: small links under the field, such as «Assign to me». An action puts a value in the
  field (`value`, saved at once through `onSave` in an inline form) or runs steps (`onClick`); its expressions see
  `form`, `field` and `value`.

- `visibleIf` on the items of a screen's `breadcrumb`: an item is in the path only while it is true (an error leaves
  it out), for example the parent of an issue that has one.

### Changed

- An item of a screen's `breadcrumb` whose label resolves to empty text is left out of the path instead of being drawn
  as an empty step (for example while the data of its label loads).

## [0.32.0] - 2026-11-27

### Added

- `highlight` on `dataTable` and `serverDataTable`, as on `table` and `kanban`: the rows for which `when` is true take
  the tone and a mark with a name in their first cell; group rows are never highlighted.

### Fixed

- `quadrava assets add` no longer optimises SVG images: it removed only scripts and links in name, but also rounded
  numbers and applied transforms, which changed outlined lettering at the edges. An SVG image now keeps its drawing
  exactly; icons are still reduced to their geometry.

## [0.31.0] - 2026-11-27

### Added

- Asset packs (ADR-29, phase 2): a new document kind `assets` (`assets.schema.json`, registry contract 0.8, folder
  `assets/` of a project, checked by `quadrava validate` and published before the screens by `quadrava publish`). Its
  icons are named `pack/name` (`logistics/truck`) in the screens and the navigation, and are drawn from their geometry,
  filled when pressed. `DefinitionSource` gains `assets(name)`, with a default that answers 404, so existing sources
  still compile; `RegistryDefinitions` and `SnapshotDefinitions` (a `ProjectSnapshot` may carry `assets`) read them,
  and the new `AssetPacks` loads and validates each pack once.
- `quadrava assets add pack.zip` (ADR-29, phase 3): a zip with `pack.json` and SVG and image files becomes
  `assets/<name>.json`, cleaned with svgo (icons as geometry only, images in base64; strokes, text, masks are refused
  with the reason). `quadrava validate` reports an icon or image of a pack that is not there and notes (`NOTICE`) the
  entries nobody uses; `quadrava publish` publishes a pack with only the entries the project uses, and skips a pack
  nobody uses.
- Images of asset packs (ADR-29, phase 4): `image` takes `src: "asset:pack/name"` and the brand of a theme takes the
  same addresses for `logo`, `logoOnDark`, `icon` and `icons`; the runtime gives them as `data:` addresses from the
  pack. `AssetPacks.image` and `AssetPacks.withImages` in `core`. The classic theme of the demo has its brand in the
  pack `examples/assets/brand.json`.

### Changed

- The CLI bundles svgo and fflate (MIT), listed in its third-party notices; the package still has no dependencies.

### Fixed

- The icon of a menu group named after an Ant Design icon outside the built-in set is now fetched and drawn, as on the
  buttons; NG-ZORRO no longer tries to load it by itself.

## [0.30.0] - 2026-11-27

### Added

- `highlight` on `table` and `kanban`: the rows or cards for which `when` is true take a tone (`warning` by default,
  `danger`, `success`, `primary`) and a mark, an icon whose `label` is read by screen readers and shown as its tooltip,
  so the highlight is not told by colour alone. An expression in error highlights nothing.

### Changed

- The Ant Design icons are no longer all in the bundle (ADR-29): the short names of the built-in set still are, any other
  icon is fetched the first time it is drawn from the static files of the runtime (`assets/outline/<name>.svg`,
  `assets/fill/<name>.svg`) and kept by the browser. The initial bundle goes back to about 500 kB gzip (620 kB in 0.29.0).
  The names do not change. An application that embeds the components in its own build must serve those files: add to
  the `assets` of `angular.json` `{ "glob": "{outline,fill}/*.svg", "input": "node_modules/@ant-design/icons-angular/src/inline-svg", "output": "assets" }`.

### Removed

- `ANT_ICONS` (added in 0.29.0), the list of every Ant Design icon: the icons are no longer in the bundle. `iconType`,
  `hasFilledForm` and `ICON_TYPES` stay; the others are read through the new port `IconFiles` (core), provided by
  `provideLcServices` (`HttpIconFiles`). Without it only the short names are drawn.

## [0.29.0] - 2026-11-27

### Added

- Steps `copy` (a text) and `copyLink` (the full address of a screen, the current one with `{}`) write to the
  clipboard, with a notice (`copied` or «Copied to the clipboard») and `onError` when the browser refuses. New port
  `ClipboardWriter` (the browser's by default).
- Icons: besides the short names of the built-in set, every Ant Design icon by its name (`share-alt`, `team`,
  `calendar`), registered statically with the bundle (outlined and filled; no icon is fetched from the network). A pressed
  toggle draws the filled form of any icon that has one, not only `flag` and `like`. New short name `share`.

### Changed

- Forms: an emptied number (and any other field that is not text: a date, a choice) is null in `form`, as in the filter
  bar, the standalone fields and the repeatable rows; before it was empty text. Text fields still give empty text.

## [0.28.0] - 2026-11-26

### Added

- Inline forms: `lookup` fields show the label of their value and open with their list; a `select` or a `lookup` is
  confirmed by choosing a value (no ✓). Checkboxes and switches save at every change and go back if saving fails.

### Fixed

- Inline forms: an emptied number (or any other non-text field) is saved as null, not as empty text; Escape after a
  failed check shows the old value again instead of the rejected one.

## [0.27.0] - 2026-11-26

### Added

- Inline editing in the form (`edit: "inline"`): the values as text, one field at a time opened with a click, Enter or
  Space, confirmed with ✓ / Enter or Save / Ctrl+Enter and cancelled with ✕ / Cancel / Escape; `onSave` runs with
  `field` and `value` after the checks of the field. Fields get `display: "heading"` and `emptyText`.

## [0.26.0] - 2026-11-26

### Added

- File fields shown as a drop zone (`display: "dropzone"`): an area with a dashed border across the cell, the button in
  the middle with the label as its text and `hint` under it; dropped files are checked and uploaded as chosen ones.
- `box` with `variant: "dashed"`: a quiet dashed frame with some padding.

## [0.25.1] - 2026-11-26

### Fixed

- The release writes its SBOM from the lockfile (`npm sbom --package-lock-only`), and CI checks that it can: with Angular
  22.3 the installed tree holds chokidar 5 (of sass) against the optional ^6 of `@angular-devkit/core`, which `npm sbom`
  refuses. Because of it 0.25.0 has its runtime image and packages but no GitHub release (notes, web build, SBOM).

## [0.25.0] - 2026-11-26

### Added

- Icons `flag` and `like` in the built-in set, with a filled form drawn while a toggle is pressed.
- `button` takes `tone`, as `menuButton`: on a toggle it is the colour of the pressed state (`danger` for a red flag),
  otherwise it fills the button. On a `menuButton` toggle the tone colours the pressed state too.
- `popover` step: a small panel with a form under the button that ran it (or the «…» button of a menu item), with
  `title`, `icon`, `tone`, `fields`, `submitLabel`, `submitEnabledIf` and `onSubmit`; the cross, Esc or a click outside
  close it and stop the sequence. New port `FormPopover` in `core`; without it the step opens as a `dialog` window.
  `components` declares `@angular/cdk` (already required by NG-ZORRO) as a peer dependency.

### Changed

- `components` accepts `@ant-design/colors` 8 besides 7 as a peer dependency: the palettes of the theme bridge are the
  same in both.

## [0.24.0] - 2026-11-26

### Added

- `button` and `menuButton`: `display: "icon"` shows the icon alone (the text becomes the accessible name and the
  tooltip; a menu button drops its arrow), `count` adds a number (also in the accessible name, «Watchers: 2») and
  `pressed` makes a toggle (`aria-pressed`, highlighted). The schema refuses `display: "icon"` without `icon`. A fixed
  item of a `menuButton` takes `tone: "danger"`. Studio shows the new properties in the panel generated from the schema.

## [0.23.0] - 2026-11-26

### Added

- Every release carries the SBOM of the workspace in CycloneDX (`quadrava-x.y.z.cdx.json`), and the runtime image its
  SBOM and provenance as attestations.
- New component `menuButton`: a button that opens a menu of fixed items, items made from the rows of a data source
  (with a coloured badge, the steps see the row as `item`) and dividers; its label and tone are expressions. Studio
  needs its template and palette entry.
- New step `view`: a window that shows components (tables, details, charts, buttons) with the data sources and the
  state of the screen; the sequence goes on when the user closes it. Sizes `small`, `medium`, `large`, `full`. New core
  port `ViewDialog`, implemented in `components` by `DialogView` and provided by `provideLcComponents()`. Studio needs the
  step in its step editor.
- New component `graph`: nodes and connections read from one data source and laid out from left to right (a pure
  `layoutGraph` function), with a highlighted node, a start node, connections «from any node», zoom, names of the
  connections that can be switched off and a text alternative for screen readers. Read-only. Studio needs its template
  and palette entry.

- `filterBar`: remote rules (`{ "remote": "<data source>" }`) work in its fields as in forms: pause without typing,
  spinner, a newer value cancels the request, answers kept per value, translated message. The value reaches the state,
  and so starts the search, only once the service accepts it. Until now such a rule made the filter invalid and was
  reported to the diagnostics. No change to the schema.
- `input`: `errorPath`, the JSON Pointer of the value in the body of a `call` started outside a form (for example
  `/customer/address/city`). The field errors of the service with that path go to the field, besides those with
  `/<field name>`, as before. In `core`, `GroupField` gains the same optional `errorPath`.
- `form`: `errorPath`, where the values of the form are in the body its actions send, for a body that wraps them
  (`/order` for `{ "order": "{{ form }}" }`): the field errors of the service are matched to the fields below it.
- Both are new optional properties of the screen schema: Quadrava Studio shows them in the property panel of the
  `input` and `form` nodes once it takes the new schema package.
- A light BFF made of configuration only (ADR-27), `docker/bff-lite-proxy/`: oauth2-proxy for the login, the session
  and the tokens, nginx with a short njs script for the CSRF cookie and header, `/bff/user`, `/authz/capabilities` and
  `/authz/check` (permissions per role from a mounted JSON file), `/api` with the user's token and event streams. It
  follows `contracts/bff.yaml` 0.5.0 and passes the BFF and authorization kits; an example to start from, not meant
  for production as it is. The development realm has its client (`quadrava-bff-lite-proxy`, port 8091): recreate
  Keycloak to import it.
- A minimal BFF in Node (`reference/bff-node`, ADR-27): the BFF contract without tenants and the `/authz` part of the
  authorization contract, with login through Keycloak (Authorization Code with PKCE, `openid-client`), sessions in
  memory, CSRF, permissions per role from a JSON file and forwarding of `/api` with the user's token, event streams
  included. An example to start from, not for production as it is; CI runs its tests and the BFF and authorization
  kits against it.
- Working with one operational role at a time (ADR-28), as optional parts of two contracts. Authorization contract
  0.2.0: `GET /authz/roles` lists the roles of the user with their `base` flag, and an optional `role` on
  `/authz/capabilities` and `/authz/check` answers for the base roles plus that role (without it, as before).
  BFF contract 0.6.0: `operationalRoles` and `currentRole` in the user, `POST /bff/role` to switch, the active
  role in `X-Active-Role` towards the services, and any `role` or `X-Active-Role` sent by the page overridden.
- The reference authorization service follows authorization contract 0.2.0: `/authz/roles` and `role`, with the
  label and the `base` flag of each role in `quadrava.authz.roles`. The development realm gains a base role `user`
  (with `showcase.components.read`, which leaves the other roles of the service) held by every user, and the
  administrator also holds `manager`: recreate Keycloak to import it (`docker compose up -d --force-recreate` in
  `idp/`).
- The conformance kits check the operational roles where they are implemented, skipped otherwise: the
  authorization kit `/authz/roles` and `role` (with a cookie, that a BFF ignores the `role` of the page), the BFF
  kit the user's `operationalRoles` and `currentRole`, `POST /bff/role` and that a `role` or `X-Active-Role` sent
  by the page does not change the permissions. `npm run conformance` runs the authorization kit as the administrator,
  who has two operational roles.
- `services`: operational roles of the BFF (ADR-28). `roleSwitchUrl` in `LcServicesConfig`; `HttpSession` gains
  `operationalRoles`, `currentRole`, `canSwitchRole` and `switchRole(id)`, a POST to the BFF followed by a new read of
  the user and of the permissions, without reloading the page; the type `SessionRole`. The active role is
  `user.role` in the expressions (empty without roles) and goes in the W3C `baggage` of every call as `lc.role`.
- `components`: `lc-user-menu` shows several groups of choices, each under its heading: `choices` also takes a list of
  groups, a group may have an `id`, and the new output `choiceIn` gives the group and the choice (`choice` still
  gives the choice alone). Groups without items are left out. New texts `lc.role` and `lc.roleSwitchFailed`.
- Runtime: the choice of the operational role in the user menu (ADR-28), under *Role* after the tenants, with
  `services.roleSwitchUrl` in `runtime-config.json` (`QUADRAVA_ROLE_SWITCH_URL` in the runtime image) and two
  operational roles or more. No reload: the permissions of the new role are read again and a screen it may not open
  gives way to the home. The BFF configuration of the runtime has `/bff/role`. In the in-browser demo the
  administrator profile can also work as operator.
- The Node BFF (`reference/bff-node`) has the operational roles of BFF contract 0.6.0: a role of `permissions.json` may
  be an object with `label`, `base` and `permissions` (a list, as before, is an operational role); the session opens on
  the last role used or the first, `/bff/user` lists `operationalRoles` and `currentRole`, `POST /bff/role` switches,
  `/authz/roles` answers, `/authz` ignores the `role` of the page and `/api` gets `X-Active-Role`. Its
  `permissions.json` gains the base role `user`.
- The light BFF with oauth2-proxy and nginx (`docker/bff-lite-proxy`) has the operational roles of BFF contract 0.6.0,
  in the same format of `role-permissions.json` (which gains the base role `user`). Having no session store of its
  own, it keeps the active role in an HttpOnly cookie set by `POST /bff/role` and checked against the roles of the
  token at every call, so it only chooses among the user's own roles. The BFF kit now keeps the cookies set by a role
  switch, as a browser does.
- The reference BFF moves to authz-library 2.7.0 and has the operational roles of BFF contract 0.6.0: the label and the
  base flag of each role in `quadrava.bff.roles`, the base role `user` (with `showcase.components.read`) for every
  user and `manager` for the administrator too; the session opens on the last role used or the first, and the services
  receive the active role in `X-Active-Role`. Building `reference/` needs the 2.7.0 package from GitHub Packages.

### Fixed

- `form`: a field error of a service on a cell that is not drawn (a row past the last one, a column that is not a
  field of the rows) or on a hidden field was counted in `error.fields` and turned the failure message into «Check
  the highlighted fields», though nothing was highlighted. Such paths now count as unmatched, like deeper or unknown
  ones.

## [0.22.1] - 2026-11-25

### Fixed

- Dark themes: menus and drop-downs (the «Move» menu of the kanban, row actions, filters) opened higher than
  their trigger by the scroll of the page, often out of sight, once the dark theme was chosen after a pop-up had been
  shown. The NG-ZORRO dark stylesheet, loaded later, carries an old copy of the CDK overlay rules that undid the
  `position: fixed` of the CDK popovers; the theme bridge restores it.

## [0.22.0] - 2026-11-25

### Added

- Kanban: `moveAcrossLanes: true` (with `laneField`) lets a card move to another lane, which changes its value of the
  lane field: it is dropped in any cell of the board, or moved with the new «Move to row» group of the «Move» menu,
  which keeps the column. `onMove` and `moveIf` see the lanes in `fromLane`, `fromLaneLabel`, `lane` and
  `laneLabel` (null for the lane of the cards without a value and for the board without lanes); `moveIf` is asked for
  each target lane. The announcement for screen readers names the lane on such a board. Off by default: a card still
  moves only within its lane. The second board of the «Tasks» showcase uses it.

## [0.21.0] - 2026-11-25

### Added

- Screens: an optional `breadcrumb`, the path shown above the title in place of the one taken from the menu. Each item
  has a `label` (text or expression, such as `{{ has(data.project) ? data.project.name : '' }}`) and, to be a link,
  `navigate` with optional `params`, as in the navigate step; the last item is the screen itself
  (`aria-current="page"`). A plain click navigates inside the application, a click with a modifier opens the address
  in a new tab. Without the property the path from the menu stays as before. The order detail of the examples uses it.
- `ScreenNavigator` has an optional `href(screen, params)`, the address of a screen for the links of the breadcrumb;
  the runtime implements it. A navigator without it still navigates, with `#` as the address.
- `quadrava validate` checks that the screens opened by `navigate` (steps and breadcrumb items) are in `screens/`.
  Before, only the screens of the menu were checked.

## [0.20.1] - 2026-11-25

### Fixed

- Kanban badges: the text on the fill of a tone is the colour the theme computes to read on it (4.5:1: `onPrimary`,
  or black or white, whichever reads better; new variable `--lc-on-muted` for the neutral tone) instead of NG-ZORRO's
  white, which on the light fills of dark themes read at 2.56:1 (neutral) and 2.77:1 (danger).
- Runtime: the chosen theme is remembered like the language (`lc.theme` in the browser storage), so a reload, a new
  tab or the next sign-in keep it; a theme the application no longer has falls back to its first one.

## [0.20.0] - 2026-11-24

### Added

- `core`: `ScreenTitle`, the resolved title of the screen on display (a signal, empty between screens). The runtime
  uses it for the browser tab, which now reads «Screen title · Brand».

### Fixed

- Accessibility: the selection checkboxes of `table` and `serverDataTable` have a name («Select F-1», «Select all
  rows», «Select the visible rows»); required fields of `form` carry `aria-required` and a field with an error or a
  warning points to its message with `aria-describedby`; the close button of the dialogs is named in the language of
  the user instead of the English «Close» of NG-ZORRO.
- Focus: whatever takes the focus from the keyboard shows a ring in a colour derived from the theme
  (`--lc-focus-ring`, the primary colour changed if needed to reach 3:1 on the background and on the surfaces), also on
  selects, dates, numbers, checkboxes and radios, where NG-ZORRO showed only a pale shadow. When a dialog or a
  confirmation closes, the focus goes back to the control that opened it, also when that button was disabled while its
  action ran or when it was an item of the «⋯» menu of a row (the focus goes to the «⋯» button); before, it was lost.
- Tables from the keyboard: in `table`, `dataTable` and `serverDataTable` the title of a sortable column is a button
  (Enter or Space sorts; the header keeps `aria-sort`), and the filter of a column is a button named after it
  («Filter Status») instead of an icon that could not take the focus. Its panel opens with the focus on the first field
  and Esc closes it, with the focus back on the button.
- Dark themes: the colours of the theme win over those written in the NG-ZORRO dark stylesheet. Primary, success,
  warning and danger (buttons, links, tabs, checkboxes, switches, pagination, menus, alerts, form messages…) are those of
  the theme; text in those colours is made readable (4.5:1) on the background and the surfaces, text and marks on a
  coloured fill use the theme's `onPrimary` (or black or white, whichever reads better); the page has the background of
  the theme instead of black. Before, white on the primary colour was 4.20:1 and the danger text 2.31:1.

## [0.19.1] - 2026-11-24

### Fixed

- Selected rows of `table` and `serverDataTable`: a background from the theme (`--lc-selected-row-bg`, and
  `--lc-selected-row-hover-bg` on hover, tints of the primary colour on the surface) instead of the default of the
  table, which with some themes was dark and made the text hard to read.

## [0.19.0] - 2026-11-24

### Added

- `serverDataTable`: row selection and bulk actions (`selection`, `bulkActions`), as in the `table`. The selection
  stays across pages, sorting and groups; a change of the filters empties it; «Clear selection» empties it by hand.
- Buttons and actions: an optional `icon` before the text, on `button`, the actions of `form`, the `bulkActions` and the
  `rowActions` of the tables (also in the «⋯» menu). New icons in the set: `save`, `edit`, `link`, `eye`,
  `eye-invisible`, `user-add`, `back`, `play`, `download`.
- Fields: `width: "full"`, the whole line of a `flow` form with no limit (a field without `width` stops at 560px), for
  long texts such as a description.
- Runtime image: `QUADRAVA_TRUST_FORWARDED=true` passes the `X-Forwarded-Proto` and `X-Forwarded-Host` of a TLS
  terminator in front to the BFF. Before, the BFF always got the scheme of the image (`http`), and built the login
  callback on http behind https.

### Changed

- The reference BFF uses authz-library 2.6.0: `/bff/user` has the e-mail of the user again, from the token of Keycloak.

### Fixed

- Group rows of `dataTable` and `serverDataTable`: a background of their own (`--lc-group-row-bg`, a light tint of the
  primary colour on the surface), no longer the active background of the side bar, which with a dark side bar made
  them dark with dark text.

## [0.18.0] - 2026-11-19

### Added

- The `download` step saves as a file the answer of a GET data source (request Q24 of OpenDevTrack):
  `{ "download": "exportUser", "args": {...}, "fileName": "..." }`.
  - It is called like `call`, so an expired session, a recent login and `onError` work as for any action. A link with
    `href` cannot do this.
  - The name comes from `Content-Disposition`, else from `fileName`, else from the address, made safe.
  - Screen readers hear «Download started».
  - `DataRequestOptions.download` and `DownloadedFile` are new in the public API of `core`. A data client that ignores
    them still works: its answer is saved as JSON.
- The services read the Problem of an error that arrives as a file, so a 401 that asks for a recent login also works
  on a download.

### Changed

- A 401 no longer runs the `onError` of a step, nor its default message: the session already signs the user in again
  and says so. OpenDevTrack noticed a «Saving failed» under the request to sign in again (Q23).

### Changed

- The reference BFF is built on authz-library 2.5 (ADR-26).
  - Sessions are kept in Redis, so they survive a restart.
  - Keycloak closes them with the back-channel logout.
  - The user's access token stays in the session and is renewed (token relay).
  - The roles of each user (`quadrava.bff.users`) and the permissions of each role (`quadrava.bff.role-permissions`)
    are in its configuration. A user who is not listed cannot sign in.
  - `/authz` is answered by the BFF from the session, so it is no longer forwarded.
  - `quadrava.bff.frontend-origins` and `quadrava.bff.home` become `authz.bff.frontend.allowed-origins` and
    `authz.bff.frontend.login-success-url`.
  - `/bff/user` adds `roles` and no longer has the e-mail.
  - The BFF root no longer redirects.
- `reference/` needs Java 25 (Spring Boot 4.1.2) and a GitHub token to read authz-library from GitHub Packages.
  `idp/docker-compose.yml` also starts Redis.

## [0.17.0] - 2026-11-18

### Added

- A call refused because the login is too old for it (`401` with the Problem `urn:problem:authz:recent-login-required`,
  as authz-library 2.4.0 answers on the paths of `authz.bff.recent-login`) no longer reads as an expired session: the
  runtime asks «For this action, sign in again» (`lc.session.recentLogin`) and goes to `/bff/login` with `max_age`, so
  the identity provider asks for the password even inside its own session, then back to the page. What the user was
  typing is not kept (it would have to be saved in the browser): the action is done again. BFF contract 0.5:
  `max_age` on `/bff/login` and the Problem type; the reference BFF ignores `max_age` (request Q23 of OpenDevTrack).

## [0.16.0] - 2026-11-18

### Added

- `formFields` in the expressions of a form: only the values of its fields (`fields`, and `fieldsFrom` in its `into`
  object), without the rest of the record read by `source`, so `"body": "{{ formFields }}"` sends only what the form
  edits (request Q22 of OpenDevTrack). `{{ form }}` does not change; `as` cannot take the name `formFields`. The
  order form of the examples uses it.

## [0.15.0] - 2026-11-13

### Changed

- The Content-Security-Policy of the runtime image is tighter (request Q21 of OpenDevTrack): images only from the same
  origin and `data:` addresses, plus the new `QUADRAVA_CSP_IMG_SRC` (`https://cdn.example.com`, `https:` for any); an
  installation that shows images from other hosts sets it. Style elements need the nonce of the answer, which nginx
  writes in `index.html` (`ngCspNonce`, served with `no-store`); style attributes stay allowed for NG-ZORRO
  (`style-src-attr 'unsafe-inline'`, the reason is in `docker/runtime/README.md`).

### Fixed

- The style elements of the theme (contrast rules, dark surfaces) carry the nonce of the page (`CSP_NONCE`), so a
  policy without `'unsafe-inline'` allows them.

## [0.14.0] - 2026-11-13

### Changed

- The runtime image runs nginx as the user `nginx` (101, group 0), not root, still on port 8080: it works with
  `runAsNonRoot` in Kubernetes and with any user id in group 0 (OpenShift). A configuration mounted at
  `/etc/quadrava/runtime-config.json` must be readable by that user (request Q20 of OpenDevTrack).

### Added

- `optionKeys` on fields and `valueKeys` on table columns and stats: the catalogue key of a single value that cannot be
  part of a key, such as `*` for every event (`{ "*": "values.events.all" }`), before `optionKey` and `valueKey`
  (request Q16 of OpenDevTrack). The «Sent by» field of the flow form in the showcase «Forms» has one.
- The runtime image sends a Content-Security-Policy with the files of the runtime (scripts, data and frames from the same
  origin only) and, with `QUADRAVA_HSTS` (`max-age=31536000`), `Strict-Transport-Security` on every answer; the
  answers of the BFF keep their own headers (request Q18 of OpenDevTrack). The production build of the runtime no
  longer inlines the critical CSS, whose loader was an inline script that such a policy blocks.

### Fixed

- The buttons of a form, of a wizard and of a comment wrap when they do not fit instead of widening the page
  (WCAG 1.4.10, reflow; request Q17 of OpenDevTrack). The flow form of the showcase «Forms» has a row of four.
- A select, multiselect, radio, checkbox, date or text field that cannot be changed (`readOnlyIf`, `enabledIf`) keeps
  the colour of its text instead of the pale grey of NG-ZORRO, so the value stays readable (WCAG 1.4.3, contrast;
  request Q19 of OpenDevTrack). The flow form of the showcase «Forms» has three read-only fields.

## [0.13.1] - 2026-11-12

### Fixed

- A `select`, `multiselect` or `radio` field whose value is not among its `options` (a status added by the service,
  for example) showed an empty field, «—» when read only. The value is now shown as it is, after the options, translated
  with `optionKey` like them (request of OpenDevTrack).

## [0.13.0] - 2026-11-08

### Added

- Fields: `width` (`xs`, `s`, `m`, `l`: about 8, 16, 32 and 48 characters) makes an input narrower than its cell, in
  `form`, `input` and `filterBar`; the theme can change the sizes (`--lc-field-width-xs` … `-l`). Without it nothing
  changes.
- Form: `layout: "flow"` places the fields one after the other on the same line while they fit, each as wide as its
  `width`, a field without `width` on a line of its own; `columns` and `span` are not used there. The showcase «Forms»
  has an example. Quadrava Studio: the two properties appear in the property panel from the schema.

## [0.12.1] - 2026-11-07

### Added

- An address opens the settings dialog on a tab: `?settings=<tab>` (`general`, the `id` of a section of the
  application, `debug` in the demo), for example `/?settings=notification-settings` from a mail (ADR-25, request Q15 of
  OpenDevTrack). It works after the sign-in and from the root (over the default screen), a reload keeps the dialog
  open, changing tab updates the address and closing removes it. `settings` is now a parameter of the shell: a screen
  no longer receives a query parameter with that name.

## [0.12.0] - 2026-11-07

### Added

- **Items of the application in the user menu and sections in the settings dialog** (ADR-25): `userMenu` and
  `settings` in the navigation, with the shape of a menu item (label, icon, screen with parameters, `requires`,
  `visibleIf`). An item opens its screen; a section is a tab of the settings that draws a screen of the application,
  for example a form read with a GET and saved with a PUT. `NavigationRuntime` gains `userMenu()` and `settings()`,
  and `checkNavigation` checks their identifiers and screens. The demo has «Notifications» in the settings and
  «Expenses to review» in the user menu.
- **The chosen language reaches the services**: the interceptor of `services` sends `Accept-Language` with the language
  of the user on every call to the same origin (BFF contract 0.4: the BFF forwards it; the reference BFF already did).
- Chart: with many categories the labels that do not fit are left out of the axis, keeping the first, the last and
  others at an even step between, and dates that do not fit pass to a short form («7 Oct»); the tooltip and the table
  for screen readers keep the full label (request Q14 of OpenDevTrack). The showcase dashboard has a thirty-day chart.
- `npm run conformance:bff` signs in by itself with `--user` and `--password` (through the Keycloak login page of the
  development realm) instead of the cookies of a signed-in browser. `npm run conformance` runs the kits of
  authorization, telemetry and BFF against the local stack, and CI runs it on every push against the reference
  services (job «conformance»).

### Fixed

- `quadrava validate` checks the navigation as the runtime does at start-up: unique identifiers, a `default` that is
  an area, screens that are in the project (user menu and settings included). Before, a `default` naming a screen
  passed and the runtime then refused the whole menu.

## [0.11.1] - 2026-11-07

### Added

- Kanban: `onOpen` opens a card. Its title becomes a button that runs the steps with the row in `row` (usually
  `navigate` to the detail screen); a click elsewhere on the card does the same, the «Move» button and dragging do not.
- Kanban: `badges[].valueKey` translates the shown value, as in table columns (`values.priority` shows
  `t('values.priority.high')` instead of `high`); the tones stay tied to the stored value.
- Kanban: `laneField` and `lanes` can be expressions, so one board can be grouped in several ways
  (`"laneField": "{{ state.groupBy }}"`). An empty text gives the board without lanes, an empty list the lanes found in
  the data; an expression that fails shows no cards.

### Fixed

- The round button that collapses the side menu is back on the edge of the menu: in 0.11.0 it ended up at the top
  right of the page, which became a little wider than the window. It still stays in view while the page scrolls.

## [0.11.0] - 2026-11-06

### Changed

- **Breaking.** The word «lowcode» is gone from the code: names, tokens, telemetry attributes and environment variables
  use `lc`, the prefix already used by tags, CSS variables and message keys. Old names are not kept as aliases.

  | Before | After |
  | --- | --- |
  | `provideLowcodeComponents`, `provideLowcodeServices` | `provideLcComponents`, `provideLcServices` |
  | `LowcodeServicesConfig` | `LcServicesConfig` |
  | `LOWCODE_SERVICES_CONFIG`, `LOWCODE_REDIRECT`, `LOWCODE_TRACE` | `LC_SERVICES_CONFIG`, `LC_REDIRECT`, `LC_TRACE` |
  | `lowcodeHttpInterceptor` | `lcHttpInterceptor` |
  | span and baggage attributes `lowcode.screen`, `lowcode.action`, `lowcode.datasource`, `lowcode.datasources`, `lowcode.cancelled`, `lowcode.interrupted`; OTLP scope `lowcode.runtime` | `lc.screen`, `lc.action`, `lc.datasource`, `lc.datasources`, `lc.cancelled`, `lc.interrupted`; `lc.runtime` |
  | reference BFF variables `LOWCODE_REGISTRY_URL`, `LOWCODE_AUTHZ_URL`, `LOWCODE_TELEMETRY_URL`, `LOWCODE_API_URL`, `LOWCODE_HOME` | `LC_REGISTRY_URL`, `LC_AUTHZ_URL`, `LC_TELEMETRY_URL`, `LC_API_URL`, `LC_HOME` |
  | session cookie named in the contracts `LOWCODE_SESSION` | `LC_SESSION` |

  Dashboards and queries on the telemetry attributes, and deployments that set the BFF variables, need the new names.

### Added

- Context for the audit of the services (RF-AUD-02): every data-source call carries a W3C `baggage` header with
  `lc.screen` and, for the calls of an action, `lc.action` (its steps, as in the traces), never data values.
  `DataRequestOptions` has a new optional `baggage`; the reference BFF forwards the header.
- Redaction at the source (RF-TEL-06): the current values of the fields marked `sensitive`, and of passwords, are
  replaced by `[sensitive]` in the technical reports of the screen (an expression error, the text of a failed call).
  New `ScreenRuntime.markSensitive`, called by every field.
- Log level per environment (RF-TEL-07): the technical reports have a weight (`error`, `warn` for a missing
  translation key or a table sorted only on the current page, `info`), sent as the OTLP severity; `logLevel` in
  `provideLcServices` and `services.logLevel` in `runtime-config.json` (`QUADRAVA_LOG_LEVEL` in the image) leave
  out the lighter ones (`warn` if absent, `off` for none). `RuntimeDiagnostics.report` receives an optional `severity`.

### Changed

- Every property of the JSON schemas has a description (about a hundred had none: the navigation, the theme, the
  common properties of the components and of the fields, several steps); a test keeps it so. They are the help of the
  property panel of an editor, of «Aiuto» in the showcase and of `docs/schema-reference.md`.
- The last developer diagnostics still in Italian are in English: the error of a failed call (`Request failed (status)`),
  of a cancelled one (`Request cancelled`; `CallResult.error` is `cancelled`) and of a plural or select message without a
  body (`missing body`).

### Fixed

- The column of the side menu runs the whole height of the page: a full-page capture or a print showed it only one
  window tall, with an empty gap below. The menu still stays in view while the page scrolls.

## [0.10.0] - 2026-11-06

### Added

- `comments`: changing and deleting a single comment, with `onEdit`, `editIf`, `onDelete` and `deleteIf` (the comment in
  `row`, conditions fail-closed), and `editedField` to show «edited» next to the date.
- Field type `tags`: a free list of short texts (the labels of an issue), with suggestions from `options` and from a
  data source (`suggest`), `minItems` and `maxItems`; in the form, the filter bar, `input` and `fieldsFrom`.

### Changed

- A list of texts or numbers in a table cell or in the detail is shown as its items separated by commas and a space
  (`bug, ui`), each formatted and translated as a single value; it was `bug,ui`.

### Fixed

- `dataTable` and `serverDataTable` ignored `onClick` on a column, which their schema accepts: the value is now a link
  that runs the steps with the row in `row`, as in `table`.

## [0.9.0] - 2026-11-06

### Added

- Links from the rows of a table ([ADR-24](docs/adr-24-links-from-the-rows.md)): `href` on a column of `table`,
  `dataTable` and `serverDataTable` and on a row action, a relative path of the application built from the row, for
  example to download an attachment (request Q10 of OpenDevTrack). The values are encoded and the address must stay a
  path of the same origin; one that does not resolve opens nothing and is reported. `ScreenRuntime.href()` resolves
  them. Example in the «Filters and tables» showcase.

### Changed

- The items of `rowActions` have their own schema (`rowAction`: `onClick` or `href`) and type
  (`RowActionDefinition`); the actions of forms, of the selection and of toolbars keep `onClick` required. Code that
  read `onClick` of a row action must handle its absence.
- The description of an expression in the screen schema lists the variables and functions it sees today.

### Fixed

- The runtime image forwarded to the BFF request bodies of at most 1 MB, the default of nginx, so a larger upload from a
  `file` field got 413 though `maxSizeKb` allows up to 100 MB. `QUADRAVA_MAX_BODY_SIZE` sets the limit (`100m` if
  absent; request Q11 of OpenDevTrack).

## [0.8.0] - 2026-11-06

### Added

- The data of the screen's data sources in expressions ([ADR-23](docs/adr-23-data-in-expressions.md)): `data.<name>`
  is the last answer of a GET data source of the screen, the same the components show, so a component outside a form
  can depend on what the form loaded (`postIf: "{{ data.issue._perm.comment }}"`). Missing until it arrives, so a
  condition on it grants nothing meanwhile, without a technical report; `has(data.issue)` tells. Example: a message
  of the dashboard of the demo. Request Q9 of OpenDevTrack.

### Changed

- `data` is a reserved name: the `as` of a `call` step cannot be `data` any more (no published example used it).

- `SHELL_MESSAGES` in the public API of `components`: the built-in texts of the runtime shell (`app.*`, English and
  Italian), until now inside the runtime application. An editor can list the keys a project may override, for example
  to translate the shell into another language. Renaming or removing one of them is from now on a breaking change.

### Fixed

- Confirmation window: the icon is level with the first line of the message (the space NG-ZORRO keeps for a title
  pushed the text 8px lower).
- User menu: its items are a menu for screen readers (roles menu, menuitem, separator) and work from the keyboard.
  Opening it moves the focus to the first item; arrows, Home and End move, Enter or Space chooses, Esc closes, and the
  focus goes back to the icon. A submenu opens with Enter or the right arrow and closes with the left arrow. Before,
  the items could not be reached without a mouse.

## [0.7.0] - 2026-11-05

### Added

- Messages for the user ([ADR-22](docs/adr-22-user-notifications.md)): with `notifications` in the navigation the top bar
  shows a bell, before the user menu, with the number of unread messages and their list. The service of the
  application lists them with a GET, marks them read with an optional POST (`readUrl`) and announces new ones with an
  optional event stream (`live`, as in ADR-19). Choosing a message marks it read and opens its screen. Without
  `notifications` there is no bell. New component `lc-notification-bell` in `components`. The demo has an inbox:
  sending an invoice adds a message.
- `squareChart`, a compact chart of square columns for dense time series on dashboards, with an equivalent table for
  assistive technology.
- A user menu in the top bar of the runtime (`lc-user-menu` in `components`): the name of the user in the tooltip of
  the icon («User: Administrator»), «Settings…» and «Sign out», which asks for confirmation. «Settings…» opens a dialog
  of fixed size: «General» with the theme and the language, applied at once, and, only in the demo, «Debug» with the
  simulated network.

### Changed

- The theme, language and network controls leave the top bar of the runtime for the settings dialog. The demo no longer
  changes profile from the top bar: one signs out and chooses the profile on the page that signs in again.
- Screen header: the breadcrumbs are smaller (10px, spaced letters), with `›` separators and the current screen in the
  primary colour of the theme.

## [0.6.0] - 2026-11-04

### Added

- The texts of the runtime shell (`app.*`: sign-in, settings, language, theme, invalid menu or screen, technical
  reports) are built into the runtime in English and Italian. A project no longer copies them into its catalogues: a key
  it defines still overrides the built-in text. Only `app.title` and the names of its themes stay in the project.
- The browser tab shows the brand of the theme: `brand.name` as title and the new `brand.icons` (`svg`, `png32`,
  `appleTouch`) as icons, in place of Quadrava's. An application that deploys the runtime image no longer needs to mount
  its files over `brand/quadrava-icon-*`. Example: the `classic` theme of the demo.

## [0.5.0] - 2026-11-04

### Added

- Sample project `samples/sandbox-store`: a back office generated from the OpenAPI of the API Learning Sandbox
  (users, products, orders: dashboard, paged lists, details, forms, order board, session), in English and Italian, with
  the store adapter it needs behind the BFF (session per user, response and error mapping, business rules) and its tests.

### Changed

- Registry contract 0.7 (compatible with 0.6): protected environments, and so the approval before publishing, are a choice of each registry's configuration, not an obligation of the contract. A registry without protected environments publishes every version anywhere, and `quadrava publish` needs nothing else. The conformance kit takes `--protected-env none` for such a registry, and checks the approval apart from the publication in a protected environment.

## [0.4.1] - 2026-11-01

The first published version of Quadrava Community Edition (CE): the changes of 0.4.0, below, with these.

### Fixed

- The accessibility check of the end-to-end tests measures contrast once loading has visually ended (the primary button
  of a form still turning from grey to its colour made the CI of 0.4.0 fail on a slower machine).

### Security

- The Angular packages at their latest 22.2 patch and the audited transitive packages of the development tools (vite,
  zod, undici, fast-uri): `npm audit` finds no vulnerability. Nothing of this reaches the browser bundles.

## [0.4.0] - 2026-11-01

Tagged but not published: the CI checks of the release failed (see 0.4.1).

### Removed

- **Quadrava Studio, its desktop app and the reference registry** leave this repository for the commercial edition
  (ADR-21): `frontend/projects/editor`, `frontend/desktop`, `reference/registry`, the Desktop workflow, the scripts
  `start:editor`, `start:editor:registry`, `start:editor:bff`, `desktop:dev`, `desktop:build`, the Studio settings
  of `deploy:config` (`STUDIO_RUNTIME_ADDRESS`, `STUDIO_REGISTRY`) and `docs/editor.md`, ADR-17. What was published up
  to 0.3.0 stays under MPL-2.0. The registry contract (`contracts/registry.yaml`), its conformance kit, the support of
  registries in the runtime and in the CLI, and the «Run project» protocol (ADR-16) stay.

### Changed

- **The project is Quadrava Community Edition (CE)**: README, guides and notices carry the name.
- **Local stack without a registry**: `npm run stack` starts Keycloak, authorization, telemetry, the BFF and the demo
  back end, and the runtime behind the BFF loads the example project from its files (`config/bff/runtime-config.json`:
  `definitions.source` `examples`). To use a registry, start one that follows `registry.yaml` on port 8081 (the BFF
  forwards `/registry` to `LOWCODE_REGISTRY_URL`), then `npm run publish:examples` and `start:runtime:registry`.
- `npm run demo:prepare` copies the examples into the runtime only; its `examples/files.json` lists the files of the
  project, as before.

## [0.3.0] - 2026-11-01

### Added

- **The libraries as packages** (ADR-21): every release publishes `@sramaccini/quadrava-schema`, `-expressions`, `-core`,
  `-components` and `-services` on GitHub Packages, at the version of the release; another project installs them with
  npm aliases under the names the sources import (DEVELOPMENT-GUIDE, «Releasing a version»). The `schema` package carries
  the JSON schemas too (`schemas/*.schema.json`).
- **The runtime web build** attached to every GitHub release (`quadrava-runtime-web-x.y.z.tar.gz`): the build that goes
  into the image, examples included, for serving the runtime without the image.

### Changed

- The libraries require each other at the same version (peer dependencies `^x.y.z`, checked by `npm run release:check`);
  until now they asked for `^0.0.1`.

## [0.2.1] - 2026-11-01

### Fixed

- **Release workflow**: the CLI is published from `./dist/cli`; with `dist/cli` npm took the folder for a GitHub
  repository and the release of 0.2.0 stopped after the runtime image, without the CLI and the GitHub release.

## [0.2.0] - 2026-11-01

The runtime image `0.2.0` was published; the CLI and the GitHub release were not (see 0.2.1).

### Added

- **Quadrava CLI** (`@sramaccini/quadrava-cli` on GitHub Packages, from this version): `quadrava validate` checks a
  project as the runtime and Studio read it, CEL expressions included; `quadrava publish` publishes it in a registry.
- **Form**: fields from a data source (`fieldsFrom`), for forms whose fields are data, like the custom fields of a
  project. One row per field with name, label, type, options and required; labels and options are shown as they are;
  `types` maps a type of the data to a model field (a lookup, for example); with `into` the values travel in an object
  of their own (`custom`), and the field errors of the service land on them (`/custom/contract`).
- **Studio and `quadrava validate`** check every data source a screen names, not only the `source` of the nodes:
  lookups, suggestions, `columnsFrom`, `fieldsFrom`, mentions, export, steps, remote rules and uploads. Renaming a
  data source in Studio updates all of them.
- `npm run conformance:authz` with `--cookie` and `--other-cookie`: checks a BFF that answers `/authz` itself on the
  session (the `cookieAuth` of `contracts/authz.yaml`), with the CSRF token on writes.

### Changed

- **Reference implementation** (`reference/`): groupId `com.logicwarez.quadrava.reference`, artifacts
  `quadrava-reference-authz`, `-bff`, `-registry` and `-telemetry`, Java packages `com.logicwarez.quadrava.reference.*`.
  Its configuration moves from `lowcode.*` to `quadrava.*` (for example `quadrava.registry.storage-dir`,
  `quadrava.bff.frontend-origins`) and the secret of the BFF client from `LOWCODE_BFF_CLIENT_SECRET` to
  `QUADRAVA_BFF_CLIENT_SECRET`: rename them in your own configuration. Rebuild with `mvn clean` (or `npm run stack --
  --rebuild`), so that the jars with the old names are gone.
- **Development realm**: `quadrava` instead of `lowcode` (`idp/realm-quadrava.json`), clients `quadrava-bff` and
  `quadrava-tools`; the issuer of the reference services and of the tools is `http://localhost:8180/realms/quadrava`.
  Recreate Keycloak: `cd idp && docker compose down && docker compose up -d`.
- **JSON schemas**: `$id` under `https://quadrava.logicwarez.com/schemas/` instead of `https://lowcode.example/schemas/`
  (the documents do not carry it, nothing to change in a project). The workspace is called `quadrava`.
- **Telemetry of the runtime**: `service.name` is `quadrava-runtime` and the application goes in the attribute
  `quadrava.app` (was `lowcode-runtime` and `lowcode.app`): update the filters of your collector.

### Fixed

- **Form**: after a call or a lookup of the same screen (a save refused by the service, for example) the form went
  back to the values loaded from its data source while still showing what the user had typed, so the next save sent
  the old values. Now only new data of the form's own source replaces them.
- **Runtime**: a BFF that answers `401` again right after a login (a call that always refuses the session, cookies
  blocked) no longer sends the page round in a circle with the identity provider: within 30 seconds of a login the
  runtime does not start another one and shows that signing in did not work, with the button to try again. Two new
  texts in the catalogue of the application: `app.loginRefusedTitle` and `app.loginRefusedText`.

## [0.1.0] - 2026-10-31

The first versioned release.

### Added

- **Runtime**: screens, data sources, navigation, themes and translations defined in JSON, validated with the JSON
  Schemas and rendered with the standard component catalogue (forms, fields, tables, the data table for large volumes,
  charts, KPI tiles, wizard, tree, calendar, kanban, comments and more: `docs/component-catalogue.md`).
- **Expressions** in CEL, fail-closed, with permissions, the user, the state of the screen and the settings of the
  application.
- **Definitions** from the examples or from a registry (`contracts/registry.yaml`); services through a BFF
  (`contracts/bff.yaml`): session, permissions (`contracts/authz.yaml`), data, telemetry (`contracts/telemetry.yaml`).
- **Kanban**: order within columns, swimlanes, WIP limits, rich cards, columns from an expression or a data source.
- **Fields**: text fields with suggestions from a data source.
- **Comments**: a thread of comments with Markdown and mentions.
- **Live data sources** (ADR-19): a GET data source read again when an event stream on the same origin signals a change.
- **Tenant selection** in the shell, optional (ADR-18).
- **Quadrava Studio**: the visual editor of projects, screens, navigation, themes and translations, with previews
  rendered by the real runtime, the registry workflow and a desktop app for Windows, Linux and macOS (ADR-17).
- **Reference implementation** (`reference/`, not for production): BFF, registry, authorization and telemetry services
  in Spring Boot, with conformance kits for the contracts.
- **Distribution** (ADR-20): semantic versions, this changelog, a release workflow on GitHub Actions and a container
  image of the runtime (`ghcr.io/sramaccini/quadrava-runtime`) configured when it starts; the development realm and
  the reference BFF accept the image on `http://localhost:8090` for trying it against the local stack.
- **Demo back end of the stack**: the event stream `/api/streams/tasks`, so that behind the BFF the live boards of the
  showcase follow the changes of other users.

[Unreleased]: https://github.com/sramaccini/quadrava/compare/v0.45.0...HEAD
[0.45.0]: https://github.com/sramaccini/quadrava/compare/v0.44.0...v0.45.0
[0.44.0]: https://github.com/sramaccini/quadrava/compare/v0.43.0...v0.44.0
[0.43.0]: https://github.com/sramaccini/quadrava/compare/v0.42.0...v0.43.0
[0.42.0]: https://github.com/sramaccini/quadrava/compare/v0.41.0...v0.42.0
[0.41.0]: https://github.com/sramaccini/quadrava/compare/v0.40.0...v0.41.0
[0.40.0]: https://github.com/sramaccini/quadrava/compare/v0.39.0...v0.40.0
[0.39.0]: https://github.com/sramaccini/quadrava/compare/v0.38.0...v0.39.0
[0.38.0]: https://github.com/sramaccini/quadrava/compare/v0.37.1...v0.38.0
[0.37.1]: https://github.com/sramaccini/quadrava/compare/v0.37.0...v0.37.1
[0.37.0]: https://github.com/sramaccini/quadrava/compare/v0.36.0...v0.37.0
[0.36.0]: https://github.com/sramaccini/quadrava/compare/v0.35.0...v0.36.0
[0.35.0]: https://github.com/sramaccini/quadrava/compare/v0.34.0...v0.35.0
[0.34.0]: https://github.com/sramaccini/quadrava/compare/v0.33.0...v0.34.0
[0.33.0]: https://github.com/sramaccini/quadrava/compare/v0.32.0...v0.33.0
[0.32.0]: https://github.com/sramaccini/quadrava/compare/v0.31.0...v0.32.0
[0.31.0]: https://github.com/sramaccini/quadrava/compare/v0.30.0...v0.31.0
[0.30.0]: https://github.com/sramaccini/quadrava/compare/v0.29.0...v0.30.0
[0.29.0]: https://github.com/sramaccini/quadrava/compare/v0.28.0...v0.29.0
[0.28.0]: https://github.com/sramaccini/quadrava/compare/v0.27.0...v0.28.0
[0.27.0]: https://github.com/sramaccini/quadrava/compare/v0.26.0...v0.27.0
[0.26.0]: https://github.com/sramaccini/quadrava/compare/v0.25.1...v0.26.0
[0.25.1]: https://github.com/sramaccini/quadrava/compare/v0.25.0...v0.25.1
[0.25.0]: https://github.com/sramaccini/quadrava/compare/v0.24.0...v0.25.0
[0.24.0]: https://github.com/sramaccini/quadrava/compare/v0.23.0...v0.24.0
[0.23.0]: https://github.com/sramaccini/quadrava/compare/v0.22.1...v0.23.0
[0.22.1]: https://github.com/sramaccini/quadrava/compare/v0.22.0...v0.22.1
[0.22.0]: https://github.com/sramaccini/quadrava/compare/v0.21.0...v0.22.0
[0.21.0]: https://github.com/sramaccini/quadrava/compare/v0.20.1...v0.21.0
[0.20.1]: https://github.com/sramaccini/quadrava/compare/v0.20.0...v0.20.1
[0.20.0]: https://github.com/sramaccini/quadrava/compare/v0.19.1...v0.20.0
[0.19.1]: https://github.com/sramaccini/quadrava/compare/v0.19.0...v0.19.1
[0.19.0]: https://github.com/sramaccini/quadrava/compare/v0.18.0...v0.19.0
[0.18.0]: https://github.com/sramaccini/quadrava/compare/v0.17.0...v0.18.0
[0.17.0]: https://github.com/sramaccini/quadrava/compare/v0.16.0...v0.17.0
[0.16.0]: https://github.com/sramaccini/quadrava/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/sramaccini/quadrava/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/sramaccini/quadrava/compare/v0.13.1...v0.14.0
[0.13.1]: https://github.com/sramaccini/quadrava/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/sramaccini/quadrava/compare/v0.12.1...v0.13.0
[0.12.1]: https://github.com/sramaccini/quadrava/compare/v0.12.0...v0.12.1
[0.12.0]: https://github.com/sramaccini/quadrava/compare/v0.11.1...v0.12.0
[0.11.1]: https://github.com/sramaccini/quadrava/compare/v0.11.0...v0.11.1
[0.11.0]: https://github.com/sramaccini/quadrava/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/sramaccini/quadrava/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/sramaccini/quadrava/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/sramaccini/quadrava/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/sramaccini/quadrava/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/sramaccini/quadrava/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/sramaccini/quadrava/compare/v0.4.1...v0.5.0
[0.4.1]: https://github.com/sramaccini/quadrava/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/sramaccini/quadrava/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/sramaccini/quadrava/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/sramaccini/quadrava/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/sramaccini/quadrava/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/sramaccini/quadrava/releases/tag/v0.1.0
