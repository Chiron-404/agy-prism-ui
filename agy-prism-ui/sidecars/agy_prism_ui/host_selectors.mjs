// Centralized Antigravity Desktop host DOM selector registry.
// Shared between Node sidecar bundles and browser-serialized renderers via globalThis.__agyPrismHostSelectors.
import { createHash } from 'node:crypto';

const HOST_SELECTOR_ENTRIES = Object.freeze({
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

export const HOST_SELECTORS_VERSION = createHash('sha256')
  .update(JSON.stringify(HOST_SELECTOR_ENTRIES))
  .digest('hex')
  .slice(0, 12);

export const HOST_SELECTORS = Object.freeze({
  version: HOST_SELECTORS_VERSION,
  ...HOST_SELECTOR_ENTRIES,
});

export function getHostSelectorsScript() {
  return `if (globalThis.__agyPrismHostSelectors?.version !== ${JSON.stringify(HOST_SELECTORS_VERSION)}) globalThis.__agyPrismHostSelectors = Object.freeze(${JSON.stringify(HOST_SELECTORS)});`;
}
