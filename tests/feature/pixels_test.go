package feature_test

import (
	"testing"
	"time"

	"go.laravel.com/db"

	"app/tests"
)

// stroke builds a paint request: the brush pressed at each [x, y] point.
func stroke(color int, brush string, points ...[2]int) map[string]any {
	return map[string]any{"points": points, "color": color, "brush": brush}
}

func TestPaintingNeedsANickname(t *testing.T) {
	client := tests.New(t)
	client.Seed("rounds")

	client.PostJSON("/pixels", stroke(4, "pixel", [2]int{1, 1})).AssertUnprocessable()
	client.AssertDatabaseEmpty("pixels")
}

func TestPaintingSavesThePixelAndLogsIt(t *testing.T) {
	client := tests.New(t)
	client.Seed("rounds")
	client.TravelTo(client.Now()) // freeze time so the tank doesn't refill mid-test

	client.PostJSON("/painters", map[string]string{"nickname": "alex"}).AssertSuccessful()
	client.PostJSON("/pixels", stroke(4, "pixel", [2]int{3, 2})).AssertOK().AssertJSONPath("ink", 49.0)

	client.AssertDatabaseHas("pixels", db.Values{"x": 3, "y": 2, "color": 4, "painter": "alex"})
	client.AssertDatabaseCount("placements", 1)
}

func TestADragPaintsEverySquareItCrosses(t *testing.T) {
	client := tests.New(t)
	client.Seed("rounds")

	client.PostJSON("/painters", map[string]string{"nickname": "alex"})
	client.PostJSON("/pixels", stroke(4, "pixel", [2]int{1, 1}, [2]int{2, 1}, [2]int{3, 1}, [2]int{3, 1})).AssertOK()

	client.AssertDatabaseCount("pixels", 3)
}

func TestPaintingOverASquareUpdatesItButKeepsHistory(t *testing.T) {
	client := tests.New(t)
	client.Seed("rounds")

	client.PostJSON("/painters", map[string]string{"nickname": "alex"})
	client.PostJSON("/pixels", stroke(4, "pixel", [2]int{3, 2})).AssertOK()
	client.PostJSON("/pixels", stroke(9, "pixel", [2]int{3, 2})).AssertOK()

	client.AssertDatabaseCount("pixels", 1)
	client.AssertDatabaseHas("pixels", db.Values{"x": 3, "y": 2, "color": 9})
	client.AssertDatabaseCount("placements", 2)
}

func TestTheInkTankLimitsAStrokeAndRefills(t *testing.T) {
	client := tests.New(t)
	client.Seed("rounds")
	client.TravelTo(client.Now())

	client.PostJSON("/painters", map[string]string{"nickname": "alex"})

	// 60 squares asked for, but the tank only holds 50.
	var row [][2]int
	for x := 0; x < 30; x++ {
		row = append(row, [2]int{x, 1}, [2]int{x, 2})
	}
	client.PostJSON("/pixels", stroke(4, "pixel", row...)).AssertOK()
	client.AssertDatabaseCount("pixels", 50)

	client.PostJSON("/pixels", stroke(4, "pixel", [2]int{40, 5})).AssertUnprocessable()

	// Two drops a second: after 3 seconds there's ink for 6 more squares.
	client.Travel(3 * time.Second)
	client.PostJSON("/pixels", stroke(4, "pixel", [2]int{40, 5})).AssertOK()
	client.AssertDatabaseCount("pixels", 51)
}

func TestSquaresOutsideTheBoardAreRejected(t *testing.T) {
	client := tests.New(t)
	client.Seed("rounds")

	client.PostJSON("/painters", map[string]string{"nickname": "alex"})
	client.PostJSON("/pixels", stroke(4, "pixel", [2]int{48, 0})).AssertUnprocessable()
	client.AssertDatabaseEmpty("pixels")
}

func TestGoingOverYourOwnColourIsFree(t *testing.T) {
	client := tests.New(t)
	client.Seed("rounds")
	client.TravelTo(client.Now()) // freeze time so the tank doesn't refill mid-test

	client.PostJSON("/painters", map[string]string{"nickname": "alex"})
	client.PostJSON("/pixels", stroke(4, "pixel", [2]int{3, 2})).AssertOK().AssertJSONPath("ink", 49.0)
	client.PostJSON("/pixels", stroke(4, "pixel", [2]int{3, 2})).AssertOK().AssertJSONPath("ink", 49.0)

	client.AssertDatabaseCount("placements", 1)
}
