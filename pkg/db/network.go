package db

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"time"

	"go.icco.me/reportd/pkg/reportto"
	"gorm.io/gorm"
)

// networkWindow is how far back the index page's per-project rate looks.
const networkWindow = 30 * 24 * time.Hour

// nelWeight is how many requests one NEL report stands for. Browsers sample
// successes (success_fraction, often 1% or less) and failures
// (failure_fraction) separately and put the rate in sampling_fraction, so
// counting reports would make the success rate look far lower than it is.
const nelWeight = "CASE WHEN sampling_fraction > 0 THEN 1.0 / sampling_fraction ELSE 1 END"

// NEL reports fall into three classes.
const (
	// nelSucceeded holds for reports of requests that did not fail. Besides
	// "ok" that is "abandoned": the user left, or the page cancelled the
	// request, before the response finished, which is no fault of the
	// network or the server. It is also "http.error" with a status below
	// 400, which some reporters send for redirects and 304 Not Modified.
	nelSucceeded = "(nel_type IN ('ok', 'abandoned') OR (nel_type = 'http.error' AND status_code BETWEEN 100 AND 399))"

	// nelClientError holds for 4xx responses: the server answered, and said
	// the request was at fault (not found, not allowed, bad input). They are
	// shown apart and do not count against the success rate.
	nelClientError = "(nel_type = 'http.error' AND status_code BETWEEN 400 AND 499)"

	// nelFailed is everything else: 5xx responses and failures of DNS, the
	// connection, TLS or the protocol.
	nelFailed = "(NOT " + nelSucceeded + " AND NOT " + nelClientError + ")"
)

// NetworkBucket is one hour or day of estimated request volume.
type NetworkBucket struct {
	// Bucket is the UTC day "2006-01-02" or hour "2006-01-02T15:00:00Z".
	Bucket string `json:"bucket"`
	// Requests, Failed and ClientErrors are estimates: reports weighted by
	// 1/sampling_fraction.
	Requests     float64 `json:"requests"`
	Failed       float64 `json:"failed"`
	ClientErrors float64 `json:"client_errors"`
	// Reports is the number of reports actually received.
	Reports int64 `json:"reports"`
}

// NetworkBreakdown is the failure count for one value of a dimension.
type NetworkBreakdown struct {
	Key       string  `gorm:"column:name" json:"key"`
	Reports   int64   `json:"reports"`
	Estimated float64 `json:"estimated"`
}

// NetworkSummary is everything the network panel shows for a service.
type NetworkSummary struct {
	Window  string          `json:"window"`
	Hourly  bool            `json:"hourly"`
	Buckets []NetworkBucket `json:"buckets"`
	// Requests, Failed and ClientErrors are window totals, estimated like
	// NetworkBucket's.
	Requests     float64 `json:"requests"`
	Failed       float64 `json:"failed"`
	ClientErrors float64 `json:"client_errors"`
	// Elapsed is elapsed_time in ms of successful requests at the 50th,
	// 95th and 99th percentile; nil without any.
	Elapsed *ElapsedPercentiles `json:"elapsed"`

	// Failures by what went wrong and where. ByStatus also counts 4xx.
	ByType     []NetworkBreakdown `json:"by_type"`
	ByPhase    []NetworkBreakdown `json:"by_phase"`
	ByURL      []NetworkBreakdown `json:"by_url"`
	ByStatus   []NetworkBreakdown `json:"by_status"`
	ByServerIP []NetworkBreakdown `json:"by_server_ip"`
	ByProtocol []NetworkBreakdown `json:"by_protocol"`
	ByBrowser  []NetworkBreakdown `json:"by_browser"`
	ByReferrer []NetworkBreakdown `json:"by_referrer"`

	RecentFailures     []ReportToEntry `json:"recent_failures"`
	RecentClientErrors []ReportToEntry `json:"recent_client_errors"`
}

// ElapsedPercentiles are request durations in ms.
type ElapsedPercentiles struct {
	P50 float64 `json:"p50"`
	P95 float64 `json:"p95"`
	P99 float64 `json:"p99"`
}

// nelScope selects service's NEL reports inside the window.
func nelScope(ctx context.Context, d *gorm.DB, service string, cutoff time.Time) *gorm.DB {
	return d.WithContext(ctx).Model(&ReportToEntry{}).
		Where("service = ? AND report_type = ? AND created_at >= ?", service, ReportTypeNetworkError, cutoff)
}

// statusText is status_code as text, so it can share NetworkBreakdown's key.
func statusText(d *gorm.DB) string {
	if d.Name() == dialectMySQL {
		return "CAST(status_code AS CHAR)"
	}
	return "CAST(status_code AS TEXT)"
}

// recentNELLimit is how many rows each of the network panel's lists holds.
const recentNELLimit = 50

// GetNetworkSummary aggregates service's NEL reports over the window.
func GetNetworkSummary(ctx context.Context, d *gorm.DB, service string, w Window) (*NetworkSummary, error) {
	cutoff := w.Since()
	out := &NetworkSummary{Window: w.Name, Hourly: w.Hourly}
	bucket := w.bucketExpr(d)

	err := nelScope(ctx, d, service, cutoff).
		Select(bucket + " AS bucket, " +
			"SUM(" + nelWeight + ") AS requests, " +
			"SUM(CASE WHEN " + nelFailed + " THEN " + nelWeight + " ELSE 0 END) AS failed, " +
			"SUM(CASE WHEN " + nelClientError + " THEN " + nelWeight + " ELSE 0 END) AS client_errors, " +
			"COUNT(*) AS reports").
		Group(bucket).
		Order(bucket).
		Find(&out.Buckets).Error
	if err != nil {
		return nil, fmt.Errorf("querying network buckets: %w", err)
	}
	for _, b := range out.Buckets {
		out.Requests += b.Requests
		out.Failed += b.Failed
		out.ClientErrors += b.ClientErrors
	}

	elapsed := ElapsedPercentiles{}
	found := false
	for _, p := range []struct {
		pct int
		dst *float64
	}{{50, &elapsed.P50}, {95, &elapsed.P95}, {99, &elapsed.P99}} {
		rows, err := percentiles(ctx, d, "report_to_entries", "''", "''", "elapsed_time", p.pct,
			"service = ? AND report_type = ? AND created_at >= ? AND nel_type = 'ok'",
			service, ReportTypeNetworkError, cutoff)
		if err != nil {
			return nil, err
		}
		if len(rows) > 0 {
			*p.dst = rows[0].Value
			found = true
		}
	}
	if found {
		out.Elapsed = &elapsed
	}

	for _, dim := range []struct {
		column string
		where  string
		dst    *[]NetworkBreakdown
	}{
		{"nel_type", nelFailed, &out.ByType},
		{"phase", nelFailed, &out.ByPhase},
		{"document_uri", nelFailed, &out.ByURL},
		{statusText(d), "NOT " + nelSucceeded + " AND status_code > 0", &out.ByStatus},
		{"server_ip", nelFailed + " AND server_ip <> ''", &out.ByServerIP},
		{"protocol", nelFailed + " AND protocol <> ''", &out.ByProtocol},
		{"browser", nelFailed + " AND browser <> ''", &out.ByBrowser},
		{"referrer", nelFailed + " AND referrer <> ''", &out.ByReferrer},
	} {
		err := nelScope(ctx, d, service, cutoff).
			Select(dim.column + " AS name, COUNT(*) AS reports, SUM(" + nelWeight + ") AS estimated").
			Where(dim.where).
			Group(dim.column).
			Order("reports DESC").
			Limit(10).
			Find(dim.dst).Error
		if err != nil {
			return nil, fmt.Errorf("querying network failures by %s: %w", dim.column, err)
		}
	}

	for _, list := range []struct {
		where string
		dst   *[]ReportToEntry
	}{{nelFailed, &out.RecentFailures}, {nelClientError, &out.RecentClientErrors}} {
		err := nelScope(ctx, d, service, cutoff).
			Where(list.where).
			Order("created_at DESC").
			Limit(recentNELLimit).
			Find(list.dst).Error
		if err != nil {
			return nil, fmt.Errorf("querying recent network failures: %w", err)
		}
	}

	return out, nil
}

// NetworkRate is one service's estimated request volume over the window.
// Failed leaves out 4xx responses, like the network panel's success rate.
type NetworkRate struct {
	Service  string  `json:"service"`
	Requests float64 `json:"requests"`
	Failed   float64 `json:"failed"`
}

// GetAllServicesNetwork returns trailing-30-day estimated volume and
// failures keyed by service, for services with NEL reports.
func GetAllServicesNetwork(ctx context.Context, d *gorm.DB) (map[string]NetworkRate, error) {
	var rows []NetworkRate
	err := d.WithContext(ctx).Model(&ReportToEntry{}).
		Select("service, SUM("+nelWeight+") AS requests, "+
			"SUM(CASE WHEN "+nelFailed+" THEN "+nelWeight+" ELSE 0 END) AS failed").
		Where("report_type = ? AND created_at >= ?", ReportTypeNetworkError, time.Now().Add(-networkWindow)).
		Group("service").
		Find(&rows).Error
	if err != nil {
		return nil, fmt.Errorf("querying network rates: %w", err)
	}
	out := make(map[string]NetworkRate, len(rows))
	for _, r := range rows {
		out[r.Service] = r
	}
	return out, nil
}

// BackfillNELFields fills the NEL columns of network-error rows stored
// before those columns existed, from each row's raw JSON. It returns how
// many rows it updated.
func BackfillNELFields(ctx context.Context, d *gorm.DB) (int, error) {
	updated := 0
	var lastID uint
	for {
		var rows []ReportToEntry
		err := d.WithContext(ctx).
			Select("id", "raw_json").
			Where("report_type = ? AND nel_type = '' AND id > ?", ReportTypeNetworkError, lastID).
			Order("id").Limit(pruneBatchSize).
			Find(&rows).Error
		if err != nil {
			return updated, fmt.Errorf("finding NEL rows to backfill: %w", err)
		}
		if len(rows) == 0 {
			return updated, nil
		}
		for _, row := range rows {
			lastID = row.ID
			var e reportto.Entry
			if json.Unmarshal([]byte(row.RawJSON), &e) != nil || e.Body.Type == "" {
				continue
			}
			err := d.WithContext(ctx).Model(&ReportToEntry{}).Where("id = ?", row.ID).Updates(map[string]any{
				"nel_type":          e.Body.Type,
				"phase":             e.Body.Phase,
				"elapsed_time":      e.Body.ElapsedTime,
				"sampling_fraction": e.Body.SamplingFraction,
				"method":            e.Body.Method,
				"protocol":          e.Body.Protocol,
				"server_ip":         e.Body.ServerIP,
				"status_code":       cmp.Or(e.Body.StatusCode, e.Body.Status),
			}).Error
			if err != nil {
				return updated, fmt.Errorf("backfilling NEL row %d: %w", row.ID, err)
			}
			updated++
		}
	}
}
