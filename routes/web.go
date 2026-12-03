package routes

import (
	"net/http"

	"go.laravel.com/config"
	"go.laravel.com/routing"
	"go.laravel.com/web"

	"app/handlers/board"
	"app/handlers/painters"
	"app/handlers/pixels"
	"app/handlers/rounds"
)

func Web(route *routing.Router, cfg *config.Config) {
	route.Get("/", board.Show)
	route.Post("/painters", painters.Store)
	route.Post("/pixels", pixels.Store)
	route.Get("/rounds", rounds.Index)
	route.Get("/rounds/{round}", rounds.Show)

	route.Fallback(func(*web.Request) *web.Response {
		return web.Abort(http.StatusNotFound)
	})
}
