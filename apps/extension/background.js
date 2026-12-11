// Clicking the toolbar icon opens the wallet in the side panel (Chrome, Edge, Brave).
// Firefox shows it in the sidebar from the manifest's sidebar_action, and the icon toggles it.
const api = globalThis.browser ?? globalThis.chrome;
if (api?.sidePanel?.setPanelBehavior) {
  api.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
} else if (api?.action?.onClicked && api?.sidebarAction?.toggle) {
  api.action.onClicked.addListener(() => api.sidebarAction.toggle());
}
