package commands

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/console"
	"go.laravel.com/model"

	"app/art"
	"app/models"
)

// DraftRound lets you hand Claude a prompt yourself, preview the result, and start it.
// Normally Claude picks the next picture on its own when a round seals.
type DraftRound struct{}

func (*DraftRound) Name() string { return "rounds:draft" }
func (*DraftRound) Description() string {
	return "Ask Claude to draw a picture from your prompt, then approve it"
}

func (*DraftRound) Arguments() []laravel.Argument {
	return []laravel.Argument{{Name: "PROMPT", Description: "What Claude should draw (leave out to let Claude choose)", Many: true}}
}

func (*DraftRound) Run(ctx context.Context, c *console.Console) error {
	prompt := strings.Join(c.Args, " ")
	c.Info("Asking Claude to draw...")

	title, target, err := art.Board(ctx, prompt, nil)
	if errors.Is(err, art.ErrRefused) {
		c.Error("Claude declined to draw that. Try a different prompt.")
		return console.Exit(1)
	}
	if err != nil {
		return err
	}

	c.NewLine()
	for y := 0; y < art.Height; y++ {
		var row strings.Builder
		for x := 0; x < art.Width; x++ {
			color, _ := strconv.ParseUint(target[y*art.Width+x:y*art.Width+x+1], 16, 8)
			row.WriteString("<bg=" + art.Palette[color].Hex + ">  </>")
		}
		c.Markup(row.String())
	}
	c.NewLine()
	c.Successf("Claude drew: %s", title)

	start, err := c.Confirm(ctx, "Start this as the next round?", false)
	if err != nil || !start {
		return err
	}

	round := models.Round{Name: title, Width: art.Width, Height: art.Height, Target: target, EndsAt: time.Now().Add(24 * time.Hour)}
	if prompt != "" {
		round.Prompt = &prompt
	}
	if err := model.Create(ctx, &round); err != nil {
		return err
	}

	c.Successf("Round %d is live. Everyone on the board now paints %q.", round.ID, round.Name)
	return nil
}
