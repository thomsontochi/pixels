package feature_test

import (
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/httpclienttest"
	"go.laravel.com/model"

	"app/models"
	"app/tests"
)

func TestTheThreeByThreeBrushPaintsNineSquares(t *testing.T) {
	client := tests.New(t)
	client.Seed("rounds")

	client.PostJSON("/painters", map[string]string{"nickname": "alex"})
	client.PostJSON("/pixels", stroke(4, "brush", [2]int{10, 10})).AssertSuccessful()

	client.AssertDatabaseCount("pixels", 9)
	client.AssertDatabaseCount("placements", 9)
	client.AssertDatabaseHas("pixels", db.Values{"x": 9, "y": 9, "color": 4})
	client.AssertDatabaseHas("pixels", db.Values{"x": 11, "y": 11, "color": 4})
}

func TestTheBrushIsClippedAtTheEdge(t *testing.T) {
	client := tests.New(t)
	client.Seed("rounds")

	client.PostJSON("/painters", map[string]string{"nickname": "alex"})
	client.PostJSON("/pixels", stroke(4, "brush", [2]int{0, 0})).AssertSuccessful()

	client.AssertDatabaseCount("pixels", 4)
}

func TestSplashOnlyFillsSquaresThatShouldBeTheSameColour(t *testing.T) {
	client := tests.New(t)
	client.Seed("rounds")
	round, _ := models.ActiveRound(client.Context())

	client.PostJSON("/painters", map[string]string{"nickname": "alex"})
	// The top rows of Golden hour are all navy sky.
	client.PostJSON("/pixels", stroke(8, "splash", [2]int{20, 0})).AssertSuccessful()

	pixels, err := model.Query[models.Pixel]().Get(client.Context())
	if err != nil {
		t.Fatal(err)
	}
	if len(pixels) != 24 {
		t.Fatalf("splash painted %d squares, want 24", len(pixels))
	}
	for _, p := range pixels {
		if round.TargetAt(p.X, p.Y) != 8 {
			t.Fatalf("splash spilled onto (%d, %d), which should be colour %d", p.X, p.Y, round.TargetAt(p.X, p.Y))
		}
	}
}

func TestUnknownBrushesAreRejected(t *testing.T) {
	client := tests.New(t)
	client.Seed("rounds")

	client.PostJSON("/painters", map[string]string{"nickname": "alex"})
	client.PostJSON("/pixels", stroke(4, "bazooka", [2]int{1, 1})).AssertUnprocessable()
	client.AssertDatabaseEmpty("pixels")
}

const fakeDrawing = `<title>Sleeping cat</title>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 30" width="48" height="30">
<rect x="0" y="0" width="48" height="30" fill="#29366f"/>
<rect x="0" y="22" width="48" height="8" fill="#566c86"/>
<ellipse cx="24" cy="20" rx="12" ry="6" fill="#ef7d57"/>
<circle cx="34" cy="16" r="5" fill="#ef7d57"/>
<circle cx="8" cy="6" r="3" fill="#ffcd75"/>
<rect x="14" y="18" width="4" height="2" fill="#f4f4f4"/>
</svg>`

func TestSealingARoundLetsClaudeDrawTheNextOne(t *testing.T) {
	t.Setenv("ANTHROPIC_API_KEY", "test-key")
	client := tests.New(t)
	client.Seed("rounds")
	claude := httpclienttest.New(client).Respond("api.anthropic.com/*", httpclienttest.JSON(map[string]any{
		"content": []map[string]string{{"type": "text", "text": fakeDrawing}},
	}))
	round := fillAllBut(t, client, 5, 5)

	client.PostJSON("/painters", map[string]string{"nickname": "alex"})
	client.PostJSON("/pixels", stroke(round.TargetAt(5, 5), "pixel", [2]int{5, 5})).AssertSuccessful()

	next, err := models.ActiveRound(client.Context())
	if err != nil {
		t.Fatalf("no new round after sealing: %v", err)
	}
	if next.ID == round.ID || next.Name != "Sleeping cat" {
		t.Fatalf("next round = %d %q, want a new round called Sleeping cat", next.ID, next.Name)
	}
	claude.AssertSent(func(r *httpclienttest.Request) bool { return r.Header.Get("x-api-key") == "test-key" })
}
