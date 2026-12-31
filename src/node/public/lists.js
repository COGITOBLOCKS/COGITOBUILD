// Lists of 20 with buttons to turn the page: Cogita Scan, AI miners and Teams.
(() => {
  const PER_PAGE = 20;
  const n = (x) => Number(x ?? 0).toLocaleString('en-US');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const button = (page, label, name, on) => `<button type="button" class="cg-pg" data-page="${page}" aria-label="${name}"${on ? '' : ' disabled'}>${label}</button>`;

  /** The buttons under a list of `total` rows. `what` names them, as in "miners". */
  function pager(page, total, what) {
    const pages = Math.max(1, Math.ceil(total / PER_PAGE));
    const from = (page - 1) * PER_PAGE + 1;
    const text = total ? `${n(from)}–${n(Math.min(total, from + PER_PAGE - 1))} of ${n(total)} ${what}` : `No ${what}`;
    if (pages < 2) return total ? `<div class="cg-pager"><span class="t">${n(total)} ${what}</span></div>` : '';
    return `<div class="cg-pager" role="group" aria-label="Pages of ${what}"><span class="t" aria-live="polite">${text}</span><span class="b">${button(1, '«', 'First page', page > 1)}${button(page - 1, '← Previous', 'Previous page', page > 1)}<span class="p">${n(page)} / ${n(pages)}</span>${button(page + 1, 'Next →', 'Next page', page < pages)}${button(pages, '»', 'Last page', page < pages)}</span></div>`;
  }

  /** Calls `go(page)` when a page button inside `el` is pressed. */
  function onPage(el, go) {
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-page]');
      if (b && !b.disabled) go(Number(b.dataset.page));
    });
  }

  /** For rows that are already here (the transactions of one block): a table that shows 20 at a time. */
  const waiting = [];
  function table(head, rows, what, empty, cls = '') {
    const id = `cg-list-${Math.random().toString(36).slice(2)}`;
    waiting.push([id, head, rows, what, empty, cls]);
    return `<div id="${id}"></div>`;
  }
  /** Fills the tables made by table(), once their HTML is on the page. */
  function fill() {
    for (const [id, head, rows, what, empty, cls] of waiting.splice(0)) {
      const el = document.getElementById(id);
      if (!el) continue;
      const draw = (page) => {
        const from = (page - 1) * PER_PAGE;
        el.innerHTML = `<div class="tblw"><table class="tbl ${cls}"><thead>${head}</thead><tbody>${rows.length ? rows.slice(from, from + PER_PAGE).join('') : `<tr><td colspan="9" class="muted">${empty}</td></tr>`}</tbody></table></div>${pager(page, rows.length, what)}`;
      };
      onPage(el, draw);
      draw(1);
    }
  }

  window.CogitaLists = { PER_PAGE, n, esc, pager, onPage, table, fill };
})();
