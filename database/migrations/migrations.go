package migrations

import "go.laravel.com/db"

var All = []db.Migration{
	{Name: "0001_01_01_000000_create_users_table", Run: createUsersTable},
	{Name: "0001_01_01_000001_create_cache_table", Run: createCacheTable},
	{Name: "0001_01_01_000002_create_jobs_table", Run: createJobsTable},
	{Name: "2026_12_02_200101_create_rounds_table", Run: createRoundsTable},
	{Name: "2026_12_02_200648_create_pixels_table", Run: createPixelsTable},
	{Name: "2026_12_02_201045_create_placements_table", Run: createPlacementsTable},
	{Name: "2026_12_02_220000_add_caption_and_prompt_to_rounds_table", Run: addCaptionAndPromptToRoundsTable},
}
