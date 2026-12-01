// اقتراح 3: أدوات الترقيم (Pagination) الموحدة للـ API
export interface PageParams { page: number; pageSize: number; offset: number }

export function parsePageParams(search: URLSearchParams, defaultSize = 25, maxSize = 200): PageParams {
  const page = Math.max(1, Math.floor(Number(search.get("page")) || 1));
  const pageSize = Math.min(maxSize, Math.max(1, Math.floor(Number(search.get("pageSize")) || defaultSize)));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export function paginate<T>(rows: T[], page: number, pageSize: number): { rows: T[]; total: number; page: number; pageSize: number; pageCount: number } {
  const total = rows.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, pageCount);
  return { rows: rows.slice((safePage - 1) * pageSize, safePage * pageSize), total, page: safePage, pageSize, pageCount };
}
