export function applyIndexPolicy(request: Request, response: Response): Response {
  const url = new URL(request.url);
  if (["/", "/buy", "/rent"].includes(url.pathname) && !url.search && response.status === 200)
    return response;
  // Area reports and their sitemap are handled separately. All normal private, listing,
  // filtered, unknown and failed routes fail closed, regardless of existing meta tags.
  const headers = new Headers(response.headers);
  headers.set("X-Robots-Tag", "noindex, nofollow");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
