import { PAGE_SIZE } from "../types";

interface PaginationProps {
  page: number;
  total: number; // cantidad total de elementos (el `count` que devuelve el backend)
  onChange: (page: number) => void;
}

export function Pagination({ page, total, onChange }: PaginationProps) {
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (pageCount === 1) return null; // con una sola página no hace falta mostrar nada

  return (
    <nav className="pagination" aria-label="Paginación">
      <button
        type="button"
        className="button secondary small"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Anterior
      </button>
      <span>
        Página {page} de {pageCount}
      </span>
      <button
        type="button"
        className="button secondary small"
        disabled={page >= pageCount}
        onClick={() => onChange(page + 1)}
      >
        Siguiente
      </button>
    </nav>
  );
}
