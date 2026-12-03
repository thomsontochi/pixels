package feature_test

import (
	"context"
	"testing"

	"go.laravel.com/model"

	"app/models"
	"app/tests"
)

// fillAllBut paints every square of the active round correctly except (skipX, skipY).
func fillAllBut(t *testing.T, client interface{ Context() context.Context }, skipX, skipY int) models.Round {
	t.Helper()
	ctx := client.Context()
	round, err := models.ActiveRound(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var pixels []models.Pixel
	for y := 0; y < round.Height; y++ {
		for x := 0; x < round.Width; x++ {
			if x == skipX && y == skipY {
				continue
			}
			pixels = append(pixels, models.Pixel{RoundID: round.ID, X: x, Y: y, Color: round.TargetAt(x, y), Painter: "ada"})
		}
	}
	if err := model.InsertMany(ctx, pixels); err != nil {
		t.Fatal(err)
	}
	return round
}

func TestTheLastCorrectPixelSealsTheRound(t *testing.T) {
	client := tests.New(t)
	client.Seed("rounds")
	round := fillAllBut(t, client, 5, 5)

	client.PostJSON("/painters", map[string]string{"nickname": "alex"})
	client.PostJSON("/pixels", stroke(round.TargetAt(5, 5), "pixel", [2]int{5, 5})).AssertOK().AssertJSONPath("sealed", true)

	sealed, err := model.Find[models.Round](client.Context(), round.ID)
	if err != nil {
		t.Fatal(err)
	}
	if sealed.Status != models.RoundSealed || sealed.SealedAt == nil {
		t.Fatalf("round status = %q, want sealed", sealed.Status)
	}

	client.Get("/rounds/1").AssertOK().AssertInertia("Rounds/Show").AssertProp("credits.0.name", "ada")
	client.Get("/rounds").AssertOK().AssertInertia("Rounds/Index")
}

func TestAWrongLastPixelDoesNotSeal(t *testing.T) {
	client := tests.New(t)
	client.Seed("rounds")
	round := fillAllBut(t, client, 5, 5)

	client.PostJSON("/painters", map[string]string{"nickname": "alex"})
	client.PostJSON("/pixels", stroke((round.TargetAt(5, 5)+1)%16, "pixel", [2]int{5, 5})).AssertOK().AssertJSONPath("sealed", false)

	again, _ := model.Find[models.Round](client.Context(), round.ID)
	if again.Status != models.RoundActive {
		t.Fatalf("round status = %q, want active", again.Status)
	}
}
