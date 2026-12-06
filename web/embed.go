// Package web embeds the dashboard's compiled front end.
//
// The sources live beside this file and are built with Vite into dist
// (`pnpm --dir web build`). A checkout that has not been built holds only
// dist/.gitkeep, which keeps `go build` and `go test` working: the server
// then answers the dashboard pages with a note to run the build.
package web

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var dist embed.FS

// Dist is the build output: index.html, assets/ and .vite/manifest.json.
func Dist() fs.FS {
	sub, err := fs.Sub(dist, "dist")
	if err != nil {
		// Only an invalid path makes fs.Sub fail, and "dist" is not one.
		panic(err)
	}
	return sub
}
