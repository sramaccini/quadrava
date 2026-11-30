import type { ExpressionEngine } from 'expressions';
import type { NavigationDefinition, NavigationItem, NavigationTab, NavigationTabBar } from 'schema';
import { checkScreenExpressions } from './expression-check';

/** The parts of a bar of links, whichever its form: its links, the items of its menu (none without one) and the name of the menu. */
export function tabBarParts(bar: NavigationTabBar): { items: readonly NavigationTab[]; more: readonly NavigationTab[]; moreLabel?: string } {
  return Array.isArray(bar) ? { items: bar, more: [] } : { items: bar.items, more: bar.more ?? [], moreLabel: bar.moreLabel };
}

export interface NavigationIssue {
  path: string;
  message: string;
}

/**
 * Consistency checks the schema cannot do: unique identifiers, existing `default`,
 * existing screens (if the list of the published ones is passed, user menu, settings and top bar included) and valid `visibleIf` expressions.
 * Used at start-up and in the editor; it runs nothing.
 */
export function checkNavigation(definition: NavigationDefinition, engine: ExpressionEngine, knownScreens?: ReadonlySet<string>): NavigationIssue[] {
  const issues: NavigationIssue[] = [];
  const seen = new Map<string, string>();

  const claim = (id: string, path: string): void => {
    const previous = seen.get(id);
    if (previous) issues.push({ path, message: `duplicate identifier "${id}" (already used in ${previous})` });
    else seen.set(id, path);
  };

  const walk = (items: NavigationItem[], path: string): void => {
    items.forEach((item, i) => {
      const here = `${path}/${i}`;
      claim(item.id, here);
      if ('children' in item) {
        walk(item.children, `${here}/children`);
      } else if (knownScreens && !knownScreens.has(item.screen)) {
        issues.push({ path: `${here}/screen`, message: `unknown screen "${item.screen}"` });
      }
    });
  };

  definition.areas.forEach((area, i) => {
    const here = `/areas/${i}`;
    claim(area.id, here);
    walk(area.items, `${here}/items`);
  });
  // The items of the user menu and the sections of the settings open screens too (ADR-25).
  walk(definition.userMenu ?? [], '/userMenu');
  walk(definition.settings ?? [], '/settings');
  // So does the top bar.
  const bar = definition.topBar?.screen;
  if (bar && knownScreens && !knownScreens.has(bar)) issues.push({ path: '/topBar/screen', message: `unknown screen "${bar}"` });
  // And the items of the bars of links and of their menus: identifiers unique in their bar, screens of the application.
  for (const [name, tabBar] of Object.entries(definition.tabBars ?? {})) {
    const ids = new Map<string, string>();
    const { items, more } = tabBarParts(tabBar);
    const base = Array.isArray(tabBar) ? `/tabBars/${name}` : `/tabBars/${name}/items`;
    [...items.map((tab, i) => ({ tab, here: `${base}/${i}` })), ...more.map((tab, i) => ({ tab, here: `/tabBars/${name}/more/${i}` }))].forEach(({ tab, here }) => {
      const previous = ids.get(tab.id);
      if (previous) issues.push({ path: here, message: `duplicate identifier "${tab.id}" (already used in ${previous})` });
      else ids.set(tab.id, here);
      if (knownScreens && !knownScreens.has(tab.screen)) issues.push({ path: `${here}/screen`, message: `unknown screen "${tab.screen}"` });
    });
  }

  if (definition.default && !definition.areas.some((u) => u.id === definition.default)) {
    issues.push({ path: '/default', message: `unknown default area "${definition.default}"` });
  }

  for (const issue of checkScreenExpressions(definition, engine)) {
    issues.push({ path: issue.path, message: `invalid expression: ${issue.message}` });
  }
  return issues;
}
