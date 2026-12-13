import type { KeyboardEvent } from 'react';

/**
 * Arrow-key movement for a role="tablist" (WAI-ARIA tabs pattern, automatic activation):
 * Left/Right (and Up/Down) move to the neighbouring tab, Home/End to the first/last, and the
 * focused tab is selected. Only the selected tab sits in the Tab order (tabIndex 0).
 */
export function onTabListKey(e: KeyboardEvent<HTMLElement>) {
  const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]:not([disabled])'));
  const i = tabs.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  let next = -1;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % tabs.length;
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + tabs.length) % tabs.length;
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = tabs.length - 1;
  if (next < 0) return;
  e.preventDefault();
  tabs[next].focus();
  tabs[next].click();
}
