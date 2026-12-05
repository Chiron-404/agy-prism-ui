// Centralized Antigravity Desktop host DOM selector registry.
// Shared between Node sidecar bundles and browser-serialized renderers via globalThis.__agyPrismHostSelectors.

export const HOST_SELECTORS_VERSION = 1;

export const HOST_SELECTORS = Object.freeze({
  version: HOST_SELECTORS_VERSION,
  composerFooterLeft: '.agy-composer-footer > div:first-child',
  composerSurface: '.surface-composer',
  composerCard: '.surface-composer-card',
  permissionsTrigger: '[data-testid="permissions-selector-trigger"]',
  cancelButton: '[data-testid="input-cancel-button"]',
  queuedMessagesCard: '[data-testid="queued-messages-card"]',
  overviewPanel: '[data-testid="overview-panel"]',
  overviewToggle: '[data-testid="toggle-overview-panel"]',
  sidebarNavItems: '[data-testid="sidebar-navigation-items"]',
  sidebarPluginAnchors: 'a[href="/customizations"], a[href="/plugins"], a, button',
  conversationRow: '[data-testid="conversation-row-sidebar"]',
  newConversationBtn: '[data-testid="new-conversation-button"]',
  insetShell: '.agy-inset-shell',
  agentResponse: '[data-testid="agent-response"], [data-testid="planner-response-text"]',
  browserHoleBody: 'body[data-has-browser-hole="true"]',
});

export function getHostSelectorsScript() {
  return `if (globalThis.__agyPrismHostSelectors?.version !== ${HOST_SELECTORS_VERSION}) globalThis.__agyPrismHostSelectors = Object.freeze(${JSON.stringify(HOST_SELECTORS)});`;
}
