package db

import (
	"context"
	"fmt"
	"sort"
	"time"

	"gorm.io/gorm"
)

// VitalStat is one Web Vitals metric over a window. Google rates a page by
// its 75th percentile; the 99th shows the worst visits.
type VitalStat struct {
	Name  string  `json:"name"`
	P75   float64 `json:"p75"`
	P99   float64 `json:"p99"`
	Count int64   `json:"count"`
}

// VitalPoint is one metric's 75th percentile in one bucket.
type VitalPoint struct {
	Bucket string  `json:"bucket"`
	Name   string  `json:"name"`
	Value  float64 `json:"value"`
}

// VitalsPanel is everything the Web Vitals section shows.
type VitalsPanel struct {
	Window string       `json:"window"`
	Hourly bool         `json:"hourly"`
	Stats  []VitalStat  `json:"stats"`
	Series []VitalPoint `json:"series"`
}

// GetVitalsPanel returns service's Web Vitals percentiles over the window
// and their 75th percentile per bucket.
func GetVitalsPanel(ctx context.Context, d *gorm.DB, service string, w Window) (*VitalsPanel, error) {
	cutoff := w.Since()
	out := &VitalsPanel{Window: w.Name, Hourly: w.Hourly, Stats: []VitalStat{}, Series: []VitalPoint{}}
	const where = "service = ? AND created_at >= ?"

	err := d.WithContext(ctx).Model(&WebVital{}).
		Select("name, COUNT(*) AS count").
		Where(where, service, cutoff).
		Group("name").Order("name").
		Find(&out.Stats).Error
	if err != nil {
		return nil, fmt.Errorf("counting web vitals: %w", err)
	}
	byName := make(map[string]*VitalStat, len(out.Stats))
	for i := range out.Stats {
		byName[out.Stats[i].Name] = &out.Stats[i]
	}
	for _, pct := range []int{75, 99} {
		rows, err := percentiles(ctx, d, "web_vitals", "name", "''", "value", pct, where, service, cutoff)
		if err != nil {
			return nil, err
		}
		for _, r := range rows {
			stat := byName[r.G1]
			if stat == nil {
				continue
			}
			if pct == 75 {
				stat.P75 = r.Value
			} else {
				stat.P99 = r.Value
			}
		}
	}

	rows, err := percentiles(ctx, d, "web_vitals", w.bucketExpr(d), "name", "value", 75, where, service, cutoff)
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		out.Series = append(out.Series, VitalPoint{Bucket: r.G1, Name: r.G2, Value: r.Value})
	}
	sort.Slice(out.Series, func(i, j int) bool {
		if out.Series[i].Name != out.Series[j].Name {
			return out.Series[i].Name < out.Series[j].Name
		}
		return out.Series[i].Bucket < out.Series[j].Bucket
	})
	return out, nil
}

// extensionNoise holds for reports caused by a browser extension rather
// than the site: the blocked resource or the offending script lives in an
// extension. They say nothing about the site's policy and can outnumber the
// real reports. Legacy reports give only the scheme, hence no colon.
const extensionNoise = "(" +
	"blocked_uri LIKE 'chrome-extension%' OR blocked_uri LIKE 'moz-extension%' OR " +
	"blocked_uri LIKE 'safari-extension%' OR blocked_uri LIKE 'safari-web-extension%' OR " +
	"blocked_uri LIKE 'ms-browser-extension%' OR blocked_uri LIKE 'webkit-masked-url%' OR " +
	"source_file LIKE 'chrome-extension%' OR source_file LIKE 'moz-extension%' OR " +
	"source_file LIKE 'safari-extension%' OR source_file LIKE 'safari-web-extension%' OR " +
	"source_file LIKE 'ms-browser-extension%' OR source_file LIKE 'webkit-masked-url%')"

// ReportBucketCount is the count of one report type in one bucket.
type ReportBucketCount struct {
	Bucket     string `json:"bucket"`
	ReportType string `json:"report_type"`
	Count      int64  `json:"count"`
}

// ReportIssue is every report of the same problem, counted: the same kind
// of report about the same directive, resource and source.
type ReportIssue struct {
	ReportType  string `json:"report_type"`
	Directive   string `json:"directive"`
	BlockedURI  string `json:"blocked_uri"`
	SourceFile  string `json:"source_file"`
	Message     string `json:"message"`
	Disposition string `json:"disposition"`
	Count       int64  `json:"count"`
	// FirstSeen and LastSeen are within the window.
	FirstSeen flexTime `json:"first_seen"`
	LastSeen  flexTime `json:"last_seen"`
}

// ReportsPanel is everything the browser reports section shows.
type ReportsPanel struct {
	Window         string                `json:"window"`
	Hourly         bool                  `json:"hourly"`
	Counts         []ReportBucketCount   `json:"counts"`
	Issues         []ReportIssue         `json:"issues"`
	RecentReports  []SecurityReportEntry `json:"recent_reports"`
	RecentReportTo []ReportToEntry       `json:"recent_report_to"`
	TopDirectives  []DirectiveCount      `json:"top_directives"`
	// Extensions is how many reports in the window browser extensions
	// caused; they are left out of everything above unless asked for.
	Extensions         int64 `json:"extensions"`
	IncludesExtensions bool  `json:"includes_extensions"`
}

const (
	recentReportsLimit = 50
	issuesLimit        = 50
	directiveExpr      = "COALESCE(NULLIF(violated_directive, ''), effective_directive)"
)

// GetReportsPanel aggregates service's browser reports over the window,
// across both ingestion tables. Successful NEL samples are never counted;
// reports caused by browser extensions only when includeExtensions is set.
func GetReportsPanel(ctx context.Context, d *gorm.DB, service string, w Window, includeExtensions bool) (*ReportsPanel, error) {
	cutoff := w.Since()
	out := &ReportsPanel{Window: w.Name, Hourly: w.Hourly, IncludesExtensions: includeExtensions}
	bucket := w.bucketExpr(d)

	// scope selects a table's reports in the window, minus the noise.
	scope := func(model any) *gorm.DB {
		q := d.WithContext(ctx).Model(model).Where("service = ? AND created_at >= ?", service, cutoff)
		if _, ok := model.(*ReportToEntry); ok {
			q = q.Where(notNELSuccess)
		}
		if !includeExtensions {
			q = q.Where("NOT " + extensionNoise)
		}
		return q
	}
	models := []any{&ReportToEntry{}, &SecurityReportEntry{}}

	for _, model := range models {
		var counts []ReportBucketCount
		err := scope(model).
			Select(bucket + " AS bucket, report_type, COUNT(*) AS count").
			Group(bucket + ", report_type").
			Find(&counts).Error
		if err != nil {
			return nil, fmt.Errorf("querying report counts: %w", err)
		}
		out.Counts = append(out.Counts, counts...)

		var n int64
		err = d.WithContext(ctx).Model(model).
			Where("service = ? AND created_at >= ? AND "+extensionNoise, service, cutoff).
			Count(&n).Error
		if err != nil {
			return nil, fmt.Errorf("counting extension reports: %w", err)
		}
		out.Extensions += n
	}

	// Network errors have their own panel, which breaks them down better
	// than a list of issues could.
	const issueWhere = "report_type <> '" + ReportTypeNetworkError + "'"
	const disposition = "COALESCE(disposition, '')"
	var rtIssues, srIssues []ReportIssue
	err := scope(&ReportToEntry{}).
		Select("report_type, " + directiveExpr + " AS directive, blocked_uri, source_file, " +
			disposition + " AS disposition, COUNT(*) AS count, MIN(created_at) AS first_seen, MAX(created_at) AS last_seen").
		Where(issueWhere).
		Group("report_type, " + directiveExpr + ", blocked_uri, source_file, " + disposition).
		Order("count DESC").Limit(issuesLimit).
		Find(&rtIssues).Error
	if err != nil {
		return nil, fmt.Errorf("querying report-to issues: %w", err)
	}
	err = scope(&SecurityReportEntry{}).
		Select("report_type, " + directiveExpr + " AS directive, blocked_uri, source_file, message, " +
			disposition + " AS disposition, COUNT(*) AS count, MIN(created_at) AS first_seen, MAX(created_at) AS last_seen").
		Group("report_type, " + directiveExpr + ", blocked_uri, source_file, message, " + disposition).
		Order("count DESC").Limit(issuesLimit).
		Find(&srIssues).Error
	if err != nil {
		return nil, fmt.Errorf("querying security report issues: %w", err)
	}
	out.Issues = mergeIssues(rtIssues, srIssues)

	err = scope(&SecurityReportEntry{}).Order("created_at DESC").Limit(recentReportsLimit).Find(&out.RecentReports).Error
	if err != nil {
		return nil, fmt.Errorf("querying recent reports: %w", err)
	}
	err = scope(&ReportToEntry{}).Order("created_at DESC").Limit(recentReportsLimit).Find(&out.RecentReportTo).Error
	if err != nil {
		return nil, fmt.Errorf("querying recent report-to entries: %w", err)
	}

	merged := map[string]int64{}
	for _, model := range models {
		var rows []DirectiveCount
		err := scope(model).
			Select(directiveExpr+" AS directive, COUNT(*) AS count").
			Where("report_type IN ? AND "+directiveExpr+" <> ''", []string{reportTypeCSPViolation, reportTypeCSP}).
			Group(directiveExpr).
			Find(&rows).Error
		if err != nil {
			return nil, fmt.Errorf("querying violated directives: %w", err)
		}
		for _, r := range rows {
			merged[r.Directive] += r.Count
		}
	}
	out.TopDirectives = rankDirectives(merged, 10)

	return out, nil
}

// mergeIssues joins the two tables' issues: the legacy and current CSP
// formats report the same violation under different type names.
func mergeIssues(lists ...[]ReportIssue) []ReportIssue {
	type key struct{ kind, directive, blocked, source, message, disposition string }
	byKey := map[key]*ReportIssue{}
	var order []key
	for _, list := range lists {
		for _, issue := range list {
			kind := issue.ReportType
			if kind == reportTypeCSP {
				kind = reportTypeCSPViolation
			}
			k := key{kind, issue.Directive, issue.BlockedURI, issue.SourceFile, issue.Message, issue.Disposition}
			have := byKey[k]
			if have == nil {
				issue.ReportType = kind
				byKey[k] = &issue
				order = append(order, k)
				continue
			}
			have.Count += issue.Count
			if issue.FirstSeen.Before(have.FirstSeen.Time) {
				have.FirstSeen = issue.FirstSeen
			}
			if issue.LastSeen.After(have.LastSeen.Time) {
				have.LastSeen = issue.LastSeen
			}
		}
	}
	out := make([]ReportIssue, 0, len(order))
	for _, k := range order {
		out = append(out, *byKey[k])
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Count != out[j].Count {
			return out[i].Count > out[j].Count
		}
		return out[i].LastSeen.After(out[j].LastSeen.Time)
	})
	if len(out) > issuesLimit {
		out = out[:issuesLimit]
	}
	return out
}

// rankDirectives returns the limit most-counted directives, ties by name.
func rankDirectives(counts map[string]int64, limit int) []DirectiveCount {
	out := make([]DirectiveCount, 0, len(counts))
	for directive, count := range counts {
		out = append(out, DirectiveCount{Directive: directive, Count: count})
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Count != out[j].Count {
			return out[i].Count > out[j].Count
		}
		return out[i].Directive < out[j].Directive
	})
	if len(out) > limit {
		out = out[:limit]
	}
	return out
}

// GetAllServicesHealth returns each service's trailing-28-day 75th
// percentile per metric, keyed by service.
func GetAllServicesHealth(ctx context.Context, d *gorm.DB) (map[string][]ServiceHealth, error) {
	cutoff := time.Now().AddDate(0, 0, -28)
	rows, err := percentiles(ctx, d, "web_vitals", "service", "name", "value", 75, "created_at >= ?", cutoff)
	if err != nil {
		return nil, err
	}
	sort.Slice(rows, func(i, j int) bool {
		if rows[i].G1 != rows[j].G1 {
			return rows[i].G1 < rows[j].G1
		}
		return rows[i].G2 < rows[j].G2
	})
	out := make(map[string][]ServiceHealth)
	for _, r := range rows {
		out[r.G1] = append(out[r.G1], ServiceHealth{Service: r.G1, Metric: r.G2, P75: r.Value})
	}
	return out, nil
}
