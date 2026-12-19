import type { ERPState } from './types';

export function fmtNum(n: unknown, decimals = 0): string {
  const val = Number(n) || 0;
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

export function fmtCurr(n: unknown): string {
  return 'Rs. ' + fmtNum(n, 0);
}

export function fmtExactNum(n: unknown, maxDecimals = 6): string {
  const val = Number(n);
  if (!Number.isFinite(val)) return '0';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals
  });
}

export function fmtRate(n: unknown): string {
  return 'Rs. ' + fmtExactNum(n, 6);
}

export function nextId(prefix: string, list: Array<Record<string, any>>, field = 'id'): string {
  const nums = (list || []).map(x => {
    const m = String(x[field] || '').match(/(\d+)$/);
    return m ? parseInt(m[1], 10) : 0;
  });
  const max = nums.length ? Math.max(...nums) : 0;
  return `${prefix}-${String(max + 1).padStart(3, '0')}`;
}

export function matchesDateRange(dateStr: unknown, dateFrom?: string, dateTo?: string): boolean {
  if (!dateFrom && !dateTo) return true;
  const d = String(dateStr || '').slice(0, 10);
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  if (dateFrom && d < dateFrom) return false;
  if (dateTo && d > dateTo) return false;
  return true;
}

export function matchesSearch(query: string | undefined, fields: Array<unknown>): boolean {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  return fields.map(v => String(v ?? '')).join(' ').toLowerCase().includes(q);
}

export function computePrevMonthSameDay(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!m) return '';
  let year = Number(m[1]);
  let month = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (month < 1) {
    month = 12;
    year -= 1;
  }
  const maxDayInPrevMonth = new Date(year, month, 0).getDate();
  const clampedDay = Math.min(day, maxDayInPrevMonth);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function isSystemBlank(state: ERPState): boolean {
  return (
    state.items.length === 0 &&
    state.customers.length === 0 &&
    state.vendors.length === 0 &&
    state.accounts.length === 0 &&
    state.rawMaterials.length === 0 &&
    state.productions.length === 0 &&
    state.sales.length === 0
  );
}

export function downloadCSV(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  onNotify?: (msg: string) => void
) {
  const escapeCsv = (val: unknown) => {
    const s = String(val ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows.map(r => r.map(escapeCsv).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  onNotify?.(`Exported ${filename} (${rows.length} row(s))`);
}

export function downloadSpreadsheet(
  filenameBase: string,
  sheetTitle: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  format: 'xls' | 'csv' = 'xls',
  onNotify?: (msg: string) => void
) {
  const safeBase = String(filenameBase || 'Export').replace(/\.(csv|xls|xlsx)$/i, '');
  if (format === 'csv') {
    downloadCSV(`${safeBase}.csv`, headers, rows, onNotify);
    return;
  }
  const escXml = (val: unknown) =>
    String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const headerCells = headers
    .map(
      h =>
        `<th style="background:#1e324a;color:#ffffff;font-weight:bold;padding:6px 10px;border:1px solid #cbd5e1;text-align:left;">${escXml(h)}</th>`
    )
    .join('');

  const bodyRows = rows
    .map((r, idx) => {
      const bg = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
      const cells = r
        .map(val => {
          const isNum = typeof val === 'number' && Number.isFinite(val);
          const style = isNum
            ? `background:${bg};padding:5px 8px;border:1px solid #cbd5e1;text-align:right;mso-number-format:'#,##0.##';`
            : `background:${bg};padding:5px 8px;border:1px solid #cbd5e1;mso-number-format:'\\@';`;
          return `<td style="${style}">${escXml(val)}</td>`;
        })
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  const safeSheetName = escXml(
    String(sheetTitle || 'Sheet1')
      .replace(/[\\/?*\[\]:]/g, ' ')
      .trim()
      .slice(0, 31) || 'Sheet1'
  );
  const xlsHtml = `\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>${safeSheetName}</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
</head>
<body>
<table>
  <thead><tr>${headerCells}</tr></thead>
  <tbody>${bodyRows}</tbody>
</table>
</body>
</html>`;

  const filename = `${safeBase}.xls`;
  const blob = new Blob([xlsHtml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  onNotify?.(`Exported spreadsheet ${filename} (${rows.length} row(s))`);
}
