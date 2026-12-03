package rounds

import (
	"cmp"
	"slices"

	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/web"

	"app/models"
)

type nextRound struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

type credit struct {
	Name   string `json:"name"`
	Pixels int    `json:"pixels"`
}

// Index is the gallery of finished pictures.
func Index(r *web.Request) *web.Response {
	sealed, err := model.Query[models.Round]().
		WhereEq("status", models.RoundSealed).
		Latest("id").
		Get(r)
	if err != nil {
		return web.Fail(err)
	}

	return inertia.Render("Rounds/Index", inertia.Props{"rounds": sealed})
}

// Show is a finished picture, its painters and its timelapse.
func Show(r *web.Request) *web.Response {
	id, err := r.PathInt("round")
	if err != nil {
		return web.Fail(err)
	}
	round, err := model.Find[models.Round](r, int64(id))
	if err != nil {
		return web.Fail(err)
	}
	if round.Status != models.RoundSealed {
		return web.Redirect("/")
	}

	placements, err := model.Query[models.Placement]().
		WhereEq("round_id", round.ID).
		OrderBy("id").
		Get(r)
	if err != nil {
		return web.Fail(err)
	}

	// Credit each painter with the squares of the finished picture that are theirs.
	pixels, err := model.Query[models.Pixel]().WhereEq("round_id", round.ID).Get(r)
	if err != nil {
		return web.Fail(err)
	}
	counts := map[string]int{}
	for _, p := range pixels {
		counts[p.Painter]++
	}
	credits := make([]credit, 0, len(counts))
	for name, n := range counts {
		credits = append(credits, credit{Name: name, Pixels: n})
	}
	slices.SortFunc(credits, func(a, b credit) int {
		return cmp.Or(cmp.Compare(b.Pixels, a.Pixels), cmp.Compare(a.Name, b.Name))
	})

	// The timelapse only needs where and what colour, in order: [x, y, color].
	timelapse := make([][3]int, len(placements))
	painters := map[string]bool{}
	for i, p := range placements {
		timelapse[i] = [3]int{p.X, p.Y, p.Color}
		painters[p.Painter] = true
	}

	// The next picture, once Claude has drawn it, so the page can offer to go paint it.
	var next *nextRound
	if active, err := models.ActiveRound(r); err == nil {
		next = &nextRound{ID: active.ID, Name: active.Name}
	}

	return inertia.Render("Rounds/Show", inertia.Props{
		"next":      next,
		"round":     round,
		"credits":   credits,
		"timelapse": timelapse,
		"painters":  len(painters),
		"seconds":   int(round.SealedAt.Sub(round.CreatedAt).Seconds()),
	})
}
