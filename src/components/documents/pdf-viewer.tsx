/** The browser's own PDF viewer, opened at the cited page. The file route is same-origin (frame-ancestors 'self'). */
export function PdfViewer({
  documentId,
  name,
  page,
  framed = false,
}: {
  documentId: string;
  name: string;
  page: number | null;
  framed?: boolean;
}) {
  return (
    <iframe
      title={name}
      src={`/api/documents/${documentId}/file${page ? `#page=${page}` : ""}`}
      className={`w-full bg-card ${framed ? "min-h-0 flex-1" : "h-[calc(100svh-10rem)] rounded-md border"}`}
    />
  );
}
