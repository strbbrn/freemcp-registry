import { escapeHtml as escape } from './seo.js';

const compactCount = 5;
const searchThreshold = 10;

function toolRow({name,description}) {
  const label = `<code>${escape(name)}</code>`;
  return typeof description==='string'&&description.trim()
    ? `<details class="tool-item"><summary>${label}</summary><p>${escape(description)}</p></details>`
    : `<div class="tool-item tool-name-only">${label}</div>`;
}

export function toolsHaveSearch(tools, submissionPreview) {
  return !submissionPreview && tools.length > searchThreshold;
}

export const toolsHaveDisclosure = tools => tools.length > compactCount;

export function renderTools(tools, searchable) {
  if (!tools.length) return '';
  const count=tools.length;
  const overflow=toolsHaveDisclosure(tools)?`<details class="tool-overflow">
    <summary class="button"><span class="tools-more">View all ${count} tools (+${count-compactCount})</span><span class="tools-fewer">Show fewer tools</span></summary>
    ${tools.slice(compactCount).map(toolRow).join('')}
  </details>
  <button class="tools-collapse" type="button" hidden>Show fewer tools</button>`:'';
  const search=searchable?`<div class="tools-search" hidden>
    <label for="tool-search">Search tools</label>
    <div class="tools-search-controls">
      <input id="tool-search" type="search" placeholder="Search names and descriptions" autocomplete="off" aria-controls="tool-list">
      <button type="button" data-clear-tools hidden>Clear search</button>
    </div>
    <p role="status" data-tool-results></p>
  </div>`:'';
  return `<section class="panel" id="tools">
    <h2 class="panel-head">Documented tools <span class="section-count">${count}</span></h2>
    <div class="panel-body">
      <p class="muted">Capabilities provided in the listing metadata. Check upstream documentation for current availability and parameters.</p>
      ${search}<div id="tool-list" class="tool-list">${tools.slice(0,compactCount).map(toolRow).join('')}${overflow}</div>
    </div>
  </section>`;
}

export const toolControlsScript = `(() => {
  const tools = document.getElementById('tools');
  const overflow = tools.querySelector('.tool-overflow');
  const toggle = overflow.querySelector('summary');
  const collapse = tools.querySelector('.tools-collapse');
  let beforeSearch;

  function syncDisclosure() {
    const expanded = overflow.open && !beforeSearch;
    const moveFocus = expanded && document.activeElement === toggle;
    toggle.hidden = expanded || Boolean(beforeSearch);
    collapse.hidden = !expanded;
    if (moveFocus) {
      const first = overflow.querySelector('.tool-item');
      const target = first.querySelector('summary') || first;
      if (target === first) target.tabIndex = -1;
      target.focus({preventScroll:true});
    }
  }

  overflow.dataset.enhanced = '';
  overflow.addEventListener('toggle', syncDisclosure);
  collapse.addEventListener('click', () => {
    overflow.open = false;
    syncDisclosure();
    toggle.focus();
  });
  syncDisclosure();

  const search = tools.querySelector('.tools-search');
  if (!search) return;
  const input = search.querySelector('input');
  const clear = search.querySelector('[data-clear-tools]');
  const results = search.querySelector('[data-tool-results]');
  const rows = [...tools.querySelectorAll('.tool-item')].map(row => ({
    row,
    text: (row.querySelector('code').textContent + ' ' + (row.querySelector('p')?.textContent ?? '')).toLowerCase(),
    extra: overflow.contains(row),
  }));
  function update() {
    const query = input.value.trim().toLowerCase();
    clear.hidden = !input.value;
    if (query) {
      if (!beforeSearch) beforeSearch = {expanded: overflow.open, opened: rows.map(({row}) => row.open)};
      let matches = 0;
      let hasExtraMatches = false;
      for (const {row,text,extra} of rows) {
        const match = text.includes(query);
        row.hidden = !match;
        if (match) {
          matches++;
          hasExtraMatches ||= extra;
        }
      }
      overflow.hidden = !hasExtraMatches;
      overflow.open = hasExtraMatches;
      results.textContent = matches
        ? matches + ' of ' + rows.length + ' tools match.'
        : '0 of ' + rows.length + ' tools match. No tools match your search.';
    } else if (beforeSearch) {
      rows.forEach(({row}, index) => {
        row.hidden = false;
        if (beforeSearch.opened[index] !== undefined) row.open = beforeSearch.opened[index];
      });
      overflow.hidden = false;
      overflow.open = beforeSearch.expanded;
      beforeSearch = undefined;
      results.textContent = '';
    }
    syncDisclosure();
  }
  input.addEventListener('input', update);
  clear.addEventListener('click', () => {
    input.value = '';
    update();
    input.focus();
  });
  search.hidden = false;
  update();
})();`;

export const toolControlsTag = `<script>${toolControlsScript}</script>`;

export const toolStyles = `
.tool-item {border-bottom:1px solid var(--border)}
.tool-item code {font-size:13px;color:var(--accent);overflow-wrap:anywhere}
.tool-item p {color:var(--muted);margin:0;padding:0 10px 10px 24px;font-size:13px;line-height:1.6}
.tool-item>summary,.tool-name-only {padding:9px 8px;min-height:40px}
.tool-item>summary {display:flex;align-items:center;gap:9px;list-style:none;cursor:pointer}
.tool-item>summary::-webkit-details-marker,.tool-overflow>summary::-webkit-details-marker {display:none}
.tool-item>summary::before {content:'';flex:0 0 5px;width:5px;height:5px;border:solid var(--muted);border-width:0 1px 1px 0;transform:rotate(-45deg)}
.tool-item[open]>summary::before {transform:rotate(45deg)}
.tool-item>summary:focus-visible,.tool-overflow>summary:focus-visible,.tools-search input:focus-visible {outline:2px solid var(--accent);outline-offset:2px}
.tool-overflow>summary,.tools-collapse {list-style:none;margin:10px 0 2px;min-height:40px}
.tool-overflow[open]:not([data-enhanced]) {position:relative;padding-bottom:52px}
.tool-overflow[open]:not([data-enhanced])>summary {position:absolute;bottom:0;inset-inline-start:0}
.tool-overflow:not([open]) .tools-fewer,.tool-overflow[open] .tools-more {display:none}
.tools-search {margin-bottom:8px}
.tools-search label {display:block;margin-bottom:4px;font-weight:600}
.tools-search-controls {display:flex;gap:8px;flex-wrap:wrap}
.tools-search input {flex:1 1 160px;min-width:0;min-height:40px;padding:8px 10px;border:1px solid var(--border);border-radius:7px;background:var(--bg);color:var(--text);font:inherit}
.tools-search input::placeholder {color:var(--muted)}
.tools-search [role=status] {color:var(--muted);margin:6px 0 0}
.tools-search [role=status]:empty {margin:0}
`;
