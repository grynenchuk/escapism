/** The page's only h1. Also names the browser tab. */
export function PageHeading({ title, tab = title }: { title: string; tab?: string }) {
  return (
    <>
      <title>{`${tab} · Escapism`}</title>
      <h1 className="text-title font-medium">{title}</h1>
    </>
  );
}
