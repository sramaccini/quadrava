import { TestBed } from '@angular/core/testing';
import type { NavigationTab } from 'schema';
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
});
