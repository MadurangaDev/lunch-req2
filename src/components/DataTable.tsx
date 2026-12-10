import React from 'react';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  headerStyle?: React.CSSProperties;
  renderCell: (row: T, index: number) => React.ReactNode;
}

export interface DataTableProps<T> {
  rows: readonly T[];
  columns: readonly DataTableColumn<T>[];
  getRowKey: (row: T, index: number) => string;
  footer?: React.ReactNode;
  emptyMessage?: string;
  printStyle?: boolean;
}

export function DataTable<T>({
  rows,
  columns,
  getRowKey,
  footer,
  emptyMessage = 'No records found.',
  printStyle = false,
}: DataTableProps<T>) {
  return (
    <div className="table-wrap">
      <table className={`data-table${printStyle ? ' print-table' : ''}`}>
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                style={{
                  textAlign: col.align ?? 'left',
                  ...col.headerStyle,
                }}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} style={{ color: 'var(--text-muted)', padding: '16px 10px' }}>
                {emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((row, idx) => (
              <tr key={getRowKey(row, idx)}>{columns.map((col) => col.renderCell(row, idx))}</tr>
            ))
          )}
        </tbody>
        {footer ? <tfoot>{footer}</tfoot> : null}
      </table>
    </div>
  );
}
