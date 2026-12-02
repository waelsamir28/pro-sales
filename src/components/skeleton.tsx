// اقتراح 45: هياكل تحميل بدلاً من الفراغ أو المؤشر الدوّار
export function Skeleton({ width = "100%", height = 14 }: { width?: string | number; height?: number }) {
  return <span className="skeleton" style={{ width, height }} aria-hidden="true" />;
}

export function TableSkeleton({ rows = 6, columns = 5, label = "جارٍ تحميل البيانات" }: { rows?: number; columns?: number; label?: string }) {
  return <div className="skeleton-table" role="status" aria-busy="true" aria-label={label}>
    <span className="sr-only">{label}</span>
    <table className="data-table" aria-hidden="true"><tbody>
      {Array.from({ length: rows }, (_, r) => <tr key={r}>{Array.from({ length: columns }, (_, c) => <td key={c}><Skeleton width={c === 0 ? "70%" : "85%"} height={12} /></td>)}</tr>)}
    </tbody></table>
  </div>;
}
