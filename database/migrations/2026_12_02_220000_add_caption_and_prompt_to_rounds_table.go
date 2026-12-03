package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func addCaptionAndPromptToRoundsTable(ctx context.Context) error {
	return schema.Alter(ctx, "rounds", func(table *schema.Blueprint) {
		table.String("prompt").Nullable()
		table.Text("caption").Nullable()
	})
}
