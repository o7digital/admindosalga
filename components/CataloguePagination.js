export default function CataloguePagination({ page, pageCount, total, pageSize, onPage }) {
  const first = total ? (page - 1) * pageSize + 1 : 0;
  const last = Math.min(page * pageSize, total);
  return <nav className="catalogue-pagination" aria-label="Paginación de productos">
    <span role="status">{first}–{last} de {total} productos</span>
    <div>
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Anterior</button>
      <span>Página {page} / {pageCount}</span>
      <button type="button" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>Siguiente</button>
    </div>
  </nav>;
}
