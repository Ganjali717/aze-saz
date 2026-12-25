package domain

import "time"

// Baku has had no summer time since 2016.
var Baku = time.FixedZone("Asia/Baku", 4*60*60)

// WeekOf returns the Monday (YYYY-MM-DD) of the week t falls in, in Baku.
func WeekOf(t time.Time) string {
	t = t.In(Baku)
	return t.AddDate(0, 0, -(int(t.Weekday())+6)%7).Format(time.DateOnly)
}
