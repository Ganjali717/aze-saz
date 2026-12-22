package domain

// publicPrefix is the portal URL of each kind's detail page; it mirrors
// frontend/src/app/paths.ts and the sitemap.
var publicPrefix = map[Kind]string{
	KindAshiq:       "/ashiq/",
	KindInstrument:  "/ashiq-aletleri/",
	KindHava:        "/hava/",
	KindPoem:        "/seir/",
	KindPublication: "/kitabxana/",
	KindMedia:       "/media/",
	KindArchive:     "/arxiv/",
	KindPlace:       "/yer/",
	KindLesson:      "/tedris/",
	KindNews:        "/xeberler/",
}

// PublicPath is the portal page of an item, ok=false for kinds without a
// detail page of their own (sources, glossary, text pages).
func PublicPath(k Kind, slug string) (string, bool) {
	p, ok := publicPrefix[k]
	if !ok || slug == "" {
		return "", false
	}
	return p + slug, true
}
