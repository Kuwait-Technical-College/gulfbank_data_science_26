import Box from '@mui/material/Box';
import { DataGrid } from '@mui/x-data-grid';

// The data grid used for the "highest-ranked" tables. Clicking a row selects that dot in the 3D view.
export default function BankGrid({ rows, columns, selected, onSelect, height = 560 }) {
  return (
    <Box sx={{ height, width: '100%' }}>
      <DataGrid
        rows={rows}
        columns={columns}
        rowHeight={46}
        columnHeaderHeight={44}
        disableRowSelectionOnClick
        disableColumnMenu
        hideFooterSelectedRowCount
        initialState={{ pagination: { paginationModel: { pageSize: 10, page: 0 } } }}
        pageSizeOptions={[10, 25, 50]}
        onRowClick={(p) => onSelect?.(p.row.id)}
        getRowClassName={(p) => (p.row.id === selected ? 'row-pinned' : '')}
        sx={{
          border: 0,
          fontSize: '0.85rem',
          '& .MuiDataGrid-columnHeaders': { bgcolor: '#f7f9fc' },
          '& .MuiDataGrid-columnHeaderTitle': { fontWeight: 650, color: 'text.secondary', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' },
          '& .MuiDataGrid-row': { cursor: 'pointer' },
          '& .MuiDataGrid-row.row-pinned': { bgcolor: 'rgba(26,63,122,0.09)' },
          '& .MuiDataGrid-cell:focus, & .MuiDataGrid-cell:focus-within': { outline: 'none' },
        }}
      />
    </Box>
  );
}
