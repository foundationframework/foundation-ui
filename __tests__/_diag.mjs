import { createElement } from 'react';
import { render } from '@testing-library/react';
import { ThemeProvider } from '../src/theme.js';
import * as data from '../src/data.js';
const cols = [{ id: 'name', header: 'Name', cell: (r) => r.name, sortable: true }];
const rows = [{ name: 'Ada' }];
const rowKey = (r) => r.name;
try {
  const { container } = render(createElement(ThemeProvider, { children: createElement(data.DataGrid, { columns: cols, rows, rowKey }) }));
  console.log('OK', container.innerHTML.slice(0, 200));
} catch (e) {
  console.log('ERR', e.message);
  // walk the component tree to find undefined
  let cur = e;
  while (cur) { console.log('  at', cur.stack?.split('\n')[1]?.trim()); cur = cur.cause; }
}
// check what is undefined
for (const k of ['ErrorState','EmptyState','Pagination','Skeleton','StatusPill','Glyph','Heading','classNames']) {
  console.log(k, typeof data[k]);
}
