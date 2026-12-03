package feature_test

import (
	"testing"

	"app/tests"
)

func TestTheBoardRenders(t *testing.T) {
	client := tests.New(t)
	client.Seed("rounds")

	client.Get("/").AssertOK().AssertInertia("Board").AssertProp("round.name", "Golden hour")
}
