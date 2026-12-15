const dashboardTabs = ['overview', 'chat', 'experiments', 'sources'] as const;
export type DashboardTab = (typeof dashboardTabs)[number];

export function getDashboardTab(url: URL): DashboardTab {
  return dashboardTabs.find((tab) => tab === url.searchParams.get('tab')) ?? 'overview';
}

export function setDashboardTab(url: URL, tab: DashboardTab) {
  if (tab === 'overview') {
    url.searchParams.delete('tab');
  } else {
    url.searchParams.set('tab', tab);
  }
}
