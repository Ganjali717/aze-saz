// Readable label of a source URL: host and decoded path, without the
// scheme ("az.wikipedia.org/w/index.php?title=Göyçə_mahalı&oldid=…").
export function sourceLabel(url: string): string {
  try {
    const u = new URL(url);
    let path = u.pathname;
    try {
      path = decodeURIComponent(path);
    } catch {
      // keep the encoded path
    }
    let query = u.search;
    try {
      query = decodeURIComponent(query);
    } catch {
      // keep the encoded query
    }
    return `${u.host}${path === '/' ? '' : path}${query}`;
  } catch {
    return url;
  }
}
