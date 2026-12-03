package pixels

import (
	"math"
	"time"

	"go.laravel.com/date"
	"go.laravel.com/web"
)

// Every painter has an ink tank: each square painted costs one drop, and the tank
// refills on its own. It keeps painting fast and continuous while stopping any one
// person from painting the whole picture, or wrecking it, alone.
const (
	InkMax     = 50.0
	InkPerSec  = 2.0
	inkKey     = "ink"
	inkTimeKey = "ink_at"
)

// Ink returns how many drops this painter has right now, refill included.
func Ink(r *web.Request) float64 {
	level, ok := r.Session().Value[float64](inkKey)
	if !ok {
		return InkMax
	}
	at, _ := r.Session().Value[int64](inkTimeKey)
	elapsed := time.Duration(date.Now(r).UnixMilli()-at) * time.Millisecond
	refilled := elapsed.Seconds() * InkPerSec
	return math.Min(InkMax, level+math.Max(0, refilled))
}

func setInk(r *web.Request, level float64) {
	r.Session().Put(inkKey, level)
	r.Session().Put(inkTimeKey, date.Now(r).UnixMilli())
}
