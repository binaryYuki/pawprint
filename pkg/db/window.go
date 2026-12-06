package db

import (
	"context"
	"database/sql/driver"
	"fmt"
	"strings"
	"time"

	"gorm.io/gorm"
)

// Window is the stretch of time a dashboard panel covers and how finely it
// is cut: into hours for the short ones, days for the long.
type Window struct {
	// Name is the window's key in URLs: "24h", "7d", "30d" or "90d".
	Name   string
	Length time.Duration
	Hourly bool
}

// DefaultWindow is used when a request names none.
var DefaultWindow = Window{"30d", 30 * 24 * time.Hour, false}

var windows = []Window{
	{"24h", 24 * time.Hour, true},
	{"7d", 7 * 24 * time.Hour, true},
	DefaultWindow,
	{"90d", 90 * 24 * time.Hour, false},
}

// ParseWindow returns the window called name, or DefaultWindow.
func ParseWindow(name string) Window {
	for _, w := range windows {
		if w.Name == name {
			return w
		}
	}
	return DefaultWindow
}

// Since is where the window starts: on a bucket boundary, so the first
// bucket is whole.
func (w Window) Since() time.Time {
	now := time.Now().UTC()
	if w.Hourly {
		return now.Truncate(time.Hour).Add(-w.Length + time.Hour)
	}
	day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	return day.Add(-w.Length + 24*time.Hour)
}

// Bucket layouts: what bucketExpr yields and the front end rebuilds to lay
// out its time axis, in UTC.
const (
	bucketDay  = "2006-01-02"
	bucketHour = "2006-01-02T15:00:00Z"
)

// bucketExpr is the SQL expression for the bucket a row's created_at falls
// in, as a string in the bucket layout. No dialect shares a function for it.
func (w Window) bucketExpr(d *gorm.DB) string {
	switch d.Name() {
	case dialectMySQL:
		if w.Hourly {
			return "DATE_FORMAT(created_at, '%Y-%m-%dT%H:00:00Z')"
		}
		return "DATE_FORMAT(created_at, '%Y-%m-%d')"
	case dialectPostgres:
		if w.Hourly {
			return `to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24":00:00Z"')`
		}
		return "to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')"
	default:
		if w.Hourly {
			return "strftime('%Y-%m-%dT%H:00:00Z', created_at)"
		}
		return "strftime('%Y-%m-%d', created_at)"
	}
}

// percentileRow is one group's value at a percentile.
type percentileRow struct {
	G1    string
	G2    string
	Value float64
}

// percentiles finds, for each distinct (g1, g2) among table's live rows
// matching where, the value at the pct-th percentile (nearest rank). g1 and
// g2 are SQL expressions; pass "”" for one that is not needed.
//
// It ranks rows with window functions and keeps the one at the rank, which
// MySQL 8, Postgres and SQLite all run; none of them shares a percentile
// function with the others.
func percentiles(ctx context.Context, d *gorm.DB, table, g1, g2, value string, pct int, where string, args ...any) ([]percentileRow, error) {
	partition := g1 + ", " + g2
	query := fmt.Sprintf(
		"SELECT g1, g2, v AS value FROM ("+
			"SELECT %s AS g1, %s AS g2, %s AS v, "+
			"ROW_NUMBER() OVER (PARTITION BY %s ORDER BY %s) AS rn, "+
			"COUNT(*) OVER (PARTITION BY %s) AS cnt "+
			"FROM %s WHERE deleted_at IS NULL AND %s"+
			") ranked WHERE rn * 100 >= cnt * %d AND (rn - 1) * 100 < cnt * %d",
		g1, g2, value, partition, value, partition, table, where, pct, pct)

	var rows []percentileRow
	if err := d.WithContext(ctx).Raw(query, args...).Scan(&rows).Error; err != nil {
		return nil, fmt.Errorf("querying p%d of %s: %w", pct, table, err)
	}
	return rows, nil
}

// flexTime scans a timestamp whatever the driver hands back. SQLite returns
// MIN() and MAX() of a time column as text, which time.Time cannot scan.
type flexTime struct{ time.Time }

var flexTimeLayouts = []string{
	"2006-01-02 15:04:05.999999999-07:00",
	"2006-01-02 15:04:05.999999999Z07:00",
	time.RFC3339Nano,
	"2006-01-02 15:04:05.999999999",
	"2006-01-02T15:04:05.999999999",
}

// Value implements driver.Valuer; gorm takes a struct field for a column
// only if it has both halves.
func (t flexTime) Value() (driver.Value, error) {
	return t.Time, nil
}

// Scan implements sql.Scanner.
func (t *flexTime) Scan(v any) error {
	switch x := v.(type) {
	case nil:
		t.Time = time.Time{}
		return nil
	case time.Time:
		t.Time = x
		return nil
	case []byte:
		return t.Scan(string(x))
	case string:
		x = strings.TrimSpace(x)
		for _, layout := range flexTimeLayouts {
			if parsed, err := time.Parse(layout, x); err == nil {
				t.Time = parsed
				return nil
			}
		}
		return fmt.Errorf("parsing time %q", x)
	default:
		return fmt.Errorf("unsupported type for time: %T", v)
	}
}

// PruneOlderThan hard-deletes every ingested row created before cutoff, in
// batches, and returns how many went.
func PruneOlderThan(ctx context.Context, d *gorm.DB, cutoff time.Time) (int64, error) {
	var deleted int64
	for _, t := range retentionTables {
		for {
			var ids []uint
			err := d.WithContext(ctx).Unscoped().Model(t.model).
				Where("created_at < ?", cutoff).
				Limit(pruneBatchSize).
				Pluck("id", &ids).Error
			if err != nil {
				return deleted, fmt.Errorf("finding old rows in %s: %w", t.name, err)
			}
			if len(ids) == 0 {
				break
			}
			// Unscoped: these models soft-delete by default, which frees nothing.
			tx := d.WithContext(ctx).Unscoped().Where("id IN ?", ids).Delete(t.model)
			if tx.Error != nil {
				return deleted, fmt.Errorf("deleting old rows from %s: %w", t.name, tx.Error)
			}
			deleted += tx.RowsAffected
		}
	}
	return deleted, nil
}
