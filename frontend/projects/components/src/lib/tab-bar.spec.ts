import { TestBed } from '@angular/core/testing';
import type { NavigationTab, NavigationTabBar } from 'schema';
import { plain, renderScreen } from './screen-testing';
import { TabBarComponent } from './tab-bar.component';

describe('bar of links of a screen (tabBar)', () => {
  const tabs: NavigationTab[] = [
    { id: 'summary', label: "{{ t('project.summary', 'Summary') }}", icon: 'home', screen: 'test', params: {} },
    { id: 'board', label: 'Board', screen: 'board', params: { project: "{{ 'QD' }}" } },
    { id: 'reports', label: 'Reports', screen: 'reports', requires: 'projects.reports.read' },
    { id: 'archive', label: 'Archive', screen: 'archive', visibleIf: '{{ false }}' },
    { id: 'other', label: 'Same screen, other project', screen: 'test', params: { project: 'QD' } },
    { id: 'any', label: 'Same screen, any project', screen: 'test', params: { project: 'QD' }, currentBy: 'screen' },
    { id: 'empty', label: '{{ "" }}', screen: 'empty' },
  ];

  const mount = async (granted: string[] = []) => {
    const h = await renderScreen({ components: [], granted });
    const fixture = TestBed.createComponent(TabBarComponent);
    fixture.componentRef.setInput('runtime', h.fixture.componentInstance.runtime()!);
    fixture.componentRef.setInput('tabs', tabs);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { h, fixture, el, links: () => [...el.querySelectorAll<HTMLAnchorElement>('nav a')] };
  };

  it('a navigation landmark with a link per item the user may see, the item of the screen shown marked as current', async () => {
    const { h, el, links } = await mount();
    expect(el.querySelector('nav')?.getAttribute('aria-label')).toBe('Pages');
    // Reports needs a permission, Archive is hidden, the last has an empty label.
    expect(links().map((a) => [plain(a.textContent), a.getAttribute('aria-current')])).toEqual([
      ['Summary', 'page'],
      ['Board', null],
      // The same screen with other parameters is not the current one.
      ['Same screen, other project', null],
      // With currentBy screen the parameters do not matter.
      ['Same screen, any project', 'page'],
    ]);
    expect(links()[0].querySelector('lc-icon')).toBeTruthy();
    expect(h.reports).toEqual([]);
  });

  it('a permission shows its item; a click opens the screen with the parameters resolved on the screen shown', async () => {
    const { h, fixture, links } = await mount(['projects.reports.read']);
    expect(links().map((a) => plain(a.textContent))).toContain('Reports');
    links()[1].click();
    fixture.detectChanges();
    expect(h.navigations).toEqual([{ screen: 'board', params: { project: 'QD' } }]);
  });

  describe('with a menu at the end of the bar (more)', () => {
    const more: NavigationTab[] = [
      { id: 'settings', label: 'Settings', icon: 'setting', screen: 'settings', params: { project: "{{ 'QD' }}" } },
      { id: 'log', label: 'Administration log', screen: 'test', currentBy: 'screen' },
      { id: 'webhooks', label: 'Webhooks', screen: 'webhooks', requires: 'projects.webhooks.manage' },
    ];

    const mountBar = async (bar: NavigationTabBar) => {
      const h = await renderScreen({ components: [], granted: [] });
      const fixture = TestBed.createComponent(TabBarComponent);
      fixture.componentRef.setInput('runtime', h.fixture.componentInstance.runtime()!);
      fixture.componentRef.setInput('tabs', bar);
      fixture.detectChanges();
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      const until = async (condition: () => boolean, label: string): Promise<void> => {
        for (let i = 0; i < 100; i++) {
          fixture.detectChanges();
          await fixture.whenStable();
          if (condition()) return;
          await new Promise((r) => setTimeout(r, 20));
        }
        throw new Error(`timeout: ${label}`);
      };
      return { h, fixture, el, until, trigger: () => el.querySelector<HTMLButtonElement>('nav button') };
    };
    const menuItems = () => [...document.querySelectorAll<HTMLAnchorElement>('.ant-dropdown [role="menuitem"]')];

    it('a «…» button at the end of the links, named by moreLabel, marked as current when the screen shown is in the menu', async () => {
      const { el, trigger } = await mountBar({ items: tabs.slice(0, 2), more, moreLabel: "{{ 'Project settings' }}" });
      expect([...el.querySelectorAll('nav a')].map((a) => plain(a.textContent))).toEqual(['Summary', 'Board']);
      const button = trigger()!;
      expect(button.getAttribute('aria-label')).toBe('Project settings');
      expect(button.getAttribute('aria-haspopup')).toBe('menu');
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(button.querySelector('lc-icon')).toBeTruthy();
      expect(plain(button.textContent)).toBe('');
      // The Administration log is the screen shown, whatever its parameters.
      expect(button.classList.contains('current')).toBe(true);
    });

    it('the menu lists the items the user may see; a click opens the screen with the parameters resolved on the screen shown', async () => {
      const { h, fixture, until, trigger } = await mountBar({ items: tabs.slice(0, 1), more });
      expect(trigger()!.getAttribute('aria-label')).toBe('More');
      trigger()!.click();
      await until(() => menuItems().length === 2, 'menu open');
      await until(() => trigger()!.getAttribute('aria-expanded') === 'true', 'expanded');
      // Webhooks needs a permission.
      expect(menuItems().map((a) => [plain(a.textContent), a.getAttribute('aria-current')])).toEqual([
        ['Settings', null],
        ['Administration log', 'page'],
      ]);
      menuItems()[0].click();
      fixture.detectChanges();
      expect(h.navigations).toEqual([{ screen: 'settings', params: { project: 'QD' } }]);
    });

    it('no button when the user may see none of the items of the menu', async () => {
      const { trigger } = await mountBar({ items: tabs.slice(0, 1), more: [more[2]] });
      expect(trigger()).toBeNull();
    });

    it('the plain list of links has no button', async () => {
      const { el, trigger } = await mountBar(tabs.slice(0, 2));
      expect(el.querySelectorAll('nav a').length).toBe(2);
      expect(trigger()).toBeNull();
    });
  });
});
