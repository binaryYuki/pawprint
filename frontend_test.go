package main

import (
	"io/fs"
	"net/http"
	"strings"
	"testing"
	"testing/fstest"

	"go.icco.me/reportd/pkg/auth"
)

// builtFrontend stands in for web/dist after `pnpm --dir web build`.
var builtFrontend = fstest.MapFS{
	"index.html":              {Data: []byte(`<!doctype html><title>ReportD</title><div id="root"></div><script type="module" src="/assets/index-abc123.js"></script>`)},
	"assets/index-abc123.js":  {Data: []byte(`console.log("app")`)},
	"assets/index-def456.css": {Data: []byte(`body{}`)},
	".vite/manifest.json":     {Data: []byte(`{"index.html":{"file":"assets/index-abc123.js","css":["assets/index-def456.css"]}}`)},
}

// Tests run against a built front end unless they swap it themselves.
func init() { frontendFS = builtFrontend }

func useFrontend(t *testing.T, dist fs.FS) {
	t.Helper()
	old := frontendFS
	frontendFS = dist
	t.Cleanup(func() { frontendFS = old })
}

func TestFrontendShellAndAssets(t *testing.T) {
	h, _, _, _ := newProjectTestRouter(t, "blog")

	for _, path := range []string{"/", "/view/blog"} {
		rec := request(h, http.MethodGet, path, "", "")
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `id="root"`) {
			t.Errorf("GET %s = %d %q, want the shell", path, rec.Code, rec.Body.String())
		}
		// The shell names hashed assets, so a cached copy would outlive a deploy.
		if cc := rec.Header().Get("Cache-Control"); cc != "no-cache" {
			t.Errorf("GET %s Cache-Control = %q, want no-cache", path, cc)
		}
	}
	if rec := request(h, http.MethodGet, "/view/nope", "", ""); rec.Code != http.StatusNotFound {
		t.Errorf("GET /view/nope = %d, want 404 for an unknown project", rec.Code)
	}

	rec := request(h, http.MethodGet, "/assets/index-abc123.js", "", "")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "console.log") {
		t.Errorf("GET asset = %d %q", rec.Code, rec.Body.String())
	}
	if cc := rec.Header().Get("Cache-Control"); !strings.Contains(cc, "immutable") {
		t.Errorf("asset Cache-Control = %q, want immutable", cc)
	}
	for _, path := range []string{"/assets/missing.js", "/assets/"} {
		if rec := request(h, http.MethodGet, path, "", ""); rec.Code != http.StatusNotFound {
			t.Errorf("GET %s = %d, want 404", path, rec.Code)
		}
	}
}

// A checkout whose front end was never built still serves ingestion and the
// APIs; the pages say what is missing instead of rendering blank.
func TestFrontendNotBuilt(t *testing.T) {
	useFrontend(t, fstest.MapFS{".gitkeep": {}})
	h, _, _, _ := newProjectTestRouter(t, "blog")

	rec := request(h, http.MethodGet, "/", "", "")
	if rec.Code != http.StatusServiceUnavailable || !strings.Contains(rec.Body.String(), "pnpm --dir web build") {
		t.Errorf("GET / = %d %q, want 503 naming the build command", rec.Code, rec.Body.String())
	}
	if rec := request(h, http.MethodGet, "/api/overview", "", ""); rec.Code != http.StatusOK {
		t.Errorf("GET /api/overview = %d, want 200 without a built front end", rec.Code)
	}
	if rec := request(h, http.MethodPost, "/analytics/blog", "application/json", testVital); rec.Code != http.StatusNoContent {
		t.Errorf("POST /analytics/blog = %d, want 204 without a built front end", rec.Code)
	}
}

// The sign-in page is rendered by the server and borrows the compiled
// stylesheet; assets are public so it can load before anyone is signed in.
func TestLoginPageUsesCompiledStylesheet(t *testing.T) {
	h := newAuthedTestRouter(t)
	body := request(h, http.MethodGet, auth.LoginPath, "", "").Body.String()
	if !strings.Contains(body, `<link rel="stylesheet" href="/assets/index-def456.css">`) {
		t.Errorf("login page does not link the compiled stylesheet: %s", body)
	}
	if rec := request(h, http.MethodGet, "/assets/index-def456.css", "", ""); rec.Code != http.StatusOK {
		t.Errorf("stylesheet for an anonymous visitor = %d, want 200", rec.Code)
	}

	useFrontend(t, fstest.MapFS{".gitkeep": {}})
	h = newAuthedTestRouter(t)
	body = request(h, http.MethodGet, auth.LoginPath, "", "").Body.String()
	if strings.Contains(body, "stylesheet") || !strings.Contains(body, "使用 GitHub 登录") {
		t.Errorf("unbuilt login page should work without a stylesheet: %s", body)
	}
}
