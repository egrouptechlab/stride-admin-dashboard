/**
 * Collections pages share one shape: heading, figure cards, toolbar, then the table. Holding that
 * shape while the server reads keeps the page from jumping when it lands.
 */
export default function CollectionsLoading() {
  const block = "animate-pulse rounded-xl bg-muted";
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-4">
      <span className="sr-only">Loading the page</span>
      <div aria-hidden="true" className="flex flex-col gap-2">
        <div className={`${block} h-4 w-24`} />
        <div className={`${block} h-7 w-64`} />
      </div>
      <div aria-hidden="true" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[1, 2, 3, 4].map((card) => (
          <div key={card} className={`${block} h-24`} />
        ))}
      </div>
      <div aria-hidden="true" className="flex flex-wrap gap-2">
        <div className={`${block} h-10 w-72`} />
        <div className={`${block} h-10 w-48`} />
        <div className={`${block} ml-auto h-10 w-32`} />
      </div>
      <div aria-hidden="true" className="flex flex-col gap-3 rounded-xl surface-paper p-5">
        <div className={`${block} h-8`} />
        {[1, 2, 3, 4, 5, 6].map((row) => (
          <div key={row} className={`${block} h-10 opacity-70`} />
        ))}
      </div>
    </div>
  );
}
