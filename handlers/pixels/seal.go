package pixels

import (
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/db"
	"go.laravel.com/event"
	"go.laravel.com/model"
	"go.laravel.com/queue"
	"go.laravel.com/web"

	"app/events"
	"app/jobs"
	"app/models"
)

// sealIfComplete freezes the round once every square matches the picture.
func sealIfComplete(r *web.Request, round models.Round) (bool, error) {
	pixels, err := model.Query[models.Pixel]().WhereEq("round_id", round.ID).Get(r)
	if err != nil {
		return false, err
	}
	if round.Matches(pixels) < round.Size() {
		return false, nil
	}

	now := time.Now()
	// Only the request that flips the status seals it, even if two final paints race.
	sealed, err := db.Table("rounds").
		Where("id", "=", round.ID).
		Where("status", "=", models.RoundActive).
		Update(r, db.Values{"status": models.RoundSealed, "sealed_at": now, "updated_at": now})
	if err != nil || sealed == 0 {
		return false, err
	}

	if err := event.Dispatch(r, events.RoundSealed{RoundID: round.ID}); err != nil {
		laravel.Report(r, err)
	}
	if _, err := queue.Dispatch(r, jobs.WriteCaption{RoundID: round.ID}); err != nil {
		laravel.Report(r, err)
	}
	if _, err := queue.Dispatch(r, jobs.DrawNextRound{}); err != nil {
		laravel.Report(r, err)
	}

	return true, nil
}
