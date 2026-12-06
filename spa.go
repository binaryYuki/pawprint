package main

import (
	"encoding/json"
	"html/template"
	"io/fs"
	"net/http"
	"strings"

	"go.icco.me/reportd/templates"
)

// viteEntry is the page the front end is built from, which is also its key
// in Vite's manifest.
const viteEntry = "index.html"

// frontend serves the dashboard's compiled front end: the page shell every
// dashboard route answers with, the hashed assets it loads, and the
// server-rendered sign-in page, which shares the stylesheet.
type frontend struct {
	// shell is index.html; nil when the front end has not been built.
	shell []byte
	// stylesheet is the URL of the compiled CSS, "" when not built.
	stylesheet string
	assets     http.Handler
	login      *template.Template
}

// newFrontend reads the build output from dist.
func newFrontend(dist fs.FS) (*frontend, error) {
	login, err := template.ParseFS(templates.FS, "login.tmpl")
	if err != nil {
		return nil, err
	}
	f := &frontend{
		assets: http.FileServerFS(dist),
		login:  login,
	}
	if shell, err := fs.ReadFile(dist, viteEntry); err == nil {
		f.shell = shell
	}

	// The manifest maps the entry to its hashed files.
	var manifest map[string]struct {
		CSS []string `json:"css"`
	}
	if raw, err := fs.ReadFile(dist, ".vite/manifest.json"); err == nil {
		if err := json.Unmarshal(raw, &manifest); err != nil {
			return nil, err
		}
		if css := manifest[viteEntry].CSS; len(css) > 0 {
			f.stylesheet = "/" + css[0]
		}
	}
	return f, nil
}

// serveShell answers a dashboard page. Which page is the browser's business:
// the front end reads the URL and fetches what it needs from the read APIs.
func (f *frontend) serveShell(w http.ResponseWriter, _ *http.Request) {
	if f.shell == nil {
		http.Error(w, "the dashboard front end is not built: run `pnpm --dir web install && pnpm --dir web build`, then rebuild the server", http.StatusServiceUnavailable)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	// The shell names the current hashed assets, so it must not be reused
	// across deploys.
	w.Header().Set("Cache-Control", "no-cache")
	_, _ = w.Write(f.shell)
}

// serveAsset answers /assets/*. File names carry a content hash, so they
// never change and can be cached for good.
func (f *frontend) serveAsset(w http.ResponseWriter, r *http.Request) {
	if strings.HasSuffix(r.URL.Path, "/") {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	f.assets.ServeHTTP(w, r)
}

// renderLogin writes the sign-in page.
func (f *frontend) renderLogin(w http.ResponseWriter, status int, next, errCode string) error {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	return f.login.Execute(w, struct {
		Next, Error, Stylesheet string
	}{next, errCode, f.stylesheet})
}
