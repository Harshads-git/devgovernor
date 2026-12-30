/**
 * DevGovernor — Shared Client State
 */
export const state = {
  processData: null,
  actionsData: [],
  csrfToken: null,
  sortColumn: "cpu_percent",
  sortAscending: false,
  autoRefreshTimer: null,
  isAutoRefresh: true,
  expandedParentPids: new Set(),
  currentPerfMode: "before"
};
