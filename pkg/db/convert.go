package db

import (
	"cmp"
	"encoding/json"
	"strings"
	"time"
	"unicode/utf8"

	"go.icco.me/reportd/pkg/analytics"
	"go.icco.me/reportd/pkg/reporting"
	"go.icco.me/reportd/pkg/reportto"
)

const (
	reportTypeCSP          = "csp"           // legacy Report-To CSP type
	reportTypeCSPViolation = "csp-violation" // Reporting API v1 CSP type

	// ReportTypeNetworkError is the Report-To type of NEL reports.
	ReportTypeNetworkError = "network-error"
)

// WebVitalFromAnalytics converts an analytics.WebVital to its DB row.
func WebVitalFromAnalytics(wv *analytics.WebVital) *WebVital {
	return &WebVital{
		CreatedAt: time.Now(),
		Service:   wv.Service.StringVal,
		Name:      wv.Name,
		Value:     wv.Value,
		Delta:     wv.Delta,
		VitalID:   wv.ID,
		Label:     wv.Label.StringVal,
	}
}

// ReportToEntriesFromReport flattens r into ReportToEntry rows: one for
// CSP/Expect-CT, one per item for Reporting-API arrays.
func ReportToEntriesFromReport(r *reportto.Report) []*ReportToEntry {
	now := time.Now()
	srv := r.Service.StringVal

	if r.CSP != nil {
		raw, _ := json.Marshal(r)
		x := parseExtras(r.RawBody)
		return []*ReportToEntry{{
			Referrer:           clip(cmp.Or(r.CSP.CSPReport.Referer, x.body().Referrer), maxURLLen),
			Disposition:        clip(x.body().Disposition, 16),
			Sample:             clip(x.body().sample(), maxSampleLen),
			CreatedAt:          now,
			Service:            srv,
			ReportType:         reportTypeCSP,
			DocumentURI:        r.CSP.CSPReport.DocumentURI,
			BlockedURI:         r.CSP.CSPReport.BlockedURI,
			ViolatedDirective:  r.CSP.CSPReport.ViolatedDirective,
			EffectiveDirective: r.CSP.CSPReport.EffectiveDirective,
			OriginalPolicy:     r.CSP.CSPReport.OriginalPolicy,
			SourceFile:         r.CSP.CSPReport.SourceFile,
			LineNumber:         r.CSP.CSPReport.LineNumber,
			ColumnNumber:       r.CSP.CSPReport.ColumnNumber,
			StatusCode:         r.CSP.CSPReport.StatusCode,
			RawJSON:            JSONText(raw),
		}}
	}

	if r.ExpectCT != nil {
		raw, _ := json.Marshal(r)
		return []*ReportToEntry{{
			CreatedAt:  now,
			Service:    srv,
			ReportType: "expect-ct",
			RawJSON:    JSONText(raw),
		}}
	}

	var entries []*ReportToEntry
	for _, rt := range r.ReportTo {
		raw := []byte(rt.Raw)
		if len(raw) == 0 {
			raw, _ = json.Marshal(rt)
		}
		x := parseExtras(rt.Raw)
		entry := &ReportToEntry{
			// A report says how long ago its event happened; browsers batch
			// reports and resend them after being offline.
			CreatedAt:          eventTime(now, int64(rt.Age)),
			UserAgent:          clip(rt.UserAgent, maxUserAgentLen),
			Referrer:           clip(cmp.Or(rt.Body.Referrer, x.Body.Referrer), maxURLLen),
			Disposition:        clip(cmp.Or(rt.Body.Disposition, x.Body.Disposition), 16),
			Sample:             clip(x.Body.sample(), maxSampleLen),
			Headers:            x.Body.headers(),
			Service:            srv,
			ReportType:         rt.Type,
			DocumentURI:        rt.Body.DocumentURL,
			BlockedURI:         rt.Body.BlockedURL,
			EffectiveDirective: rt.Body.EffectiveDirective,
			OriginalPolicy:     rt.Body.OriginalPolicy,
			SourceFile:         rt.Body.SourceFile,
			LineNumber:         int(rt.Body.LineNumber),
			ColumnNumber:       int(rt.Body.ColumnNumber),
			StatusCode:         int(cmp.Or(rt.Body.StatusCode, rt.Body.Status)),
			RawJSON:            JSONText(raw),
		}
		if rt.Type == ReportTypeNetworkError {
			entry.NELType = rt.Body.Type
			entry.Phase = rt.Body.Phase
			entry.ElapsedTime = rt.Body.ElapsedTime
			entry.SamplingFraction = rt.Body.SamplingFraction
			entry.Method = rt.Body.Method
			entry.Protocol = rt.Body.Protocol
			entry.ServerIP = rt.Body.ServerIP
		}
		if rt.Body.Directive != "" {
			entry.ViolatedDirective = rt.Body.Directive
		}
		if rt.URL != "" {
			entry.DocumentURI = rt.URL
		}
		entries = append(entries, entry)
	}
	return entries
}

// SecurityReportEntryFromReport projects sr into a SecurityReportEntry;
// whichever typed body is set drives which fields are populated.
func SecurityReportEntryFromReport(sr *reporting.SecurityReport) *SecurityReportEntry {
	x := parseExtras(sr.RawJSON)
	entry := &SecurityReportEntry{
		CreatedAt:   eventTime(time.Now(), x.Age),
		Service:     sr.Service.StringVal,
		ReportType:  sr.ReportType.StringVal,
		RawJSON:     JSONText(sr.RawJSON),
		UserAgent:   clip(x.UserAgent, maxUserAgentLen),
		Referrer:    clip(x.body().Referrer, maxURLLen),
		Disposition: clip(x.body().Disposition, 16),
		Sample:      clip(x.body().sample(), maxSampleLen),
	}

	switch {
	case sr.CSP != nil:
		entry.URL = sr.CSP.URL
		entry.DocumentURI = sr.CSP.Body.DocumentURI
		entry.BlockedURI = sr.CSP.Body.BlockedURI
		entry.ViolatedDirective = sr.CSP.Body.ViolatedDirective
		entry.EffectiveDirective = sr.CSP.Body.EffectiveDirective
		entry.SourceFile = sr.CSP.Body.SourceFile
		entry.LineNumber = int(sr.CSP.Body.LineNumber)
		entry.ColumnNumber = int(sr.CSP.Body.ColumnNumber)
	case sr.Deprecation != nil:
		entry.URL = sr.Deprecation.URL
		entry.Message = sr.Deprecation.Body.Message.StringVal
		entry.SourceFile = sr.Deprecation.Body.SourceFile
		entry.LineNumber = int(sr.Deprecation.Body.LineNumber)
		entry.ColumnNumber = int(sr.Deprecation.Body.ColumnNumber)
	case sr.PermissionsPolicy != nil:
		entry.URL = sr.PermissionsPolicy.URL
		entry.Message = sr.PermissionsPolicy.Body.Message
		entry.SourceFile = sr.PermissionsPolicy.Body.SourceFile
		entry.LineNumber = int(sr.PermissionsPolicy.Body.LineNumber)
		entry.ColumnNumber = int(sr.PermissionsPolicy.Body.ColumnNumber)
	case sr.Intervention != nil:
		entry.URL = sr.Intervention.URL
		entry.Message = sr.Intervention.Body.Message
		entry.SourceFile = sr.Intervention.Body.SourceFile
		entry.LineNumber = int(sr.Intervention.Body.LineNumber)
		entry.ColumnNumber = int(sr.Intervention.Body.ColumnNumber)
	case sr.Crash != nil:
		entry.URL = sr.Crash.URL
		entry.Message = sr.Crash.Body.Reason
	case sr.COEP != nil:
		entry.URL = sr.COEP.URL
		entry.BlockedURI = sr.COEP.Body.BlockedURL
		entry.Message = sr.COEP.Body.Disposition
	case sr.COOP != nil:
		entry.URL = sr.COOP.URL
		entry.Message = sr.COOP.Body.EffectivePolicy
	case sr.DocumentPolicy != nil:
		entry.URL = sr.DocumentPolicy.URL
		entry.Message = sr.DocumentPolicy.Body.Message
		entry.SourceFile = sr.DocumentPolicy.Body.SourceFile
		entry.LineNumber = int(sr.DocumentPolicy.Body.LineNumber)
		entry.ColumnNumber = int(sr.DocumentPolicy.Body.ColumnNumber)
	default:
		// A type this code has no struct for, such as integrity-violation:
		// take the fields the Reporting API names the same way everywhere.
		b := x.Body
		entry.URL = x.URL
		entry.DocumentURI = b.DocumentURL
		entry.BlockedURI = b.BlockedURL
		entry.SourceFile = b.SourceFile
		entry.LineNumber = b.LineNumber
		entry.ColumnNumber = b.ColumnNumber
		entry.Message = cmp.Or(b.Message, b.Reason, b.Destination)
	}

	return entry
}

const (
	maxUserAgentLen = 512
	maxURLLen       = 2048
	maxSampleLen    = 512
	maxHeadersLen   = 4096
	// maxReportAge bounds how far back a report's own age may place it, so a
	// bogus value cannot file a report outside the retention window.
	maxReportAge = 7 * 24 * time.Hour
)

// eventTime is when a report's event happened: its arrival less the age in
// milliseconds the browser gave it.
func eventTime(arrived time.Time, ageMS int64) time.Time {
	age := time.Duration(ageMS) * time.Millisecond
	if ageMS <= 0 || age > maxReportAge {
		return arrived
	}
	return arrived.Add(-age)
}

// clip cuts s to at most n bytes without splitting a UTF-8 sequence.
func clip(s string, n int) string {
	if len(s) <= n {
		return s
	}
	for n > 0 && !utf8.RuneStart(s[n]) {
		n--
	}
	return s[:n]
}

// reportExtras are the fields of a report that the typed parsers leave out,
// read from the bytes the browser sent.
type reportExtras struct {
	Age       int64       `json:"age"`
	URL       string      `json:"url"`
	UserAgent string      `json:"user_agent"`
	Body      extrasBody  `json:"body"`
	Legacy    *extrasBody `json:"csp-report"`
}

type extrasBody struct {
	Referrer        string         `json:"referrer"`
	Disposition     string         `json:"disposition"`
	Sample          string         `json:"sample"`
	ScriptSample    string         `json:"script-sample"`
	ScriptSampleAlt string         `json:"script_sample"`
	RequestHeaders  map[string]any `json:"request_headers"`
	ResponseHeaders map[string]any `json:"response_headers"`

	DocumentURL  string `json:"documentURL"`
	BlockedURL   string `json:"blockedURL"`
	SourceFile   string `json:"sourceFile"`
	LineNumber   int    `json:"lineNumber"`
	ColumnNumber int    `json:"columnNumber"`
	Message      string `json:"message"`
	Reason       string `json:"reason"`
	Destination  string `json:"destination"`
}

// parseExtras never fails: a report that does not decode has no extras.
func parseExtras(raw string) reportExtras {
	var x reportExtras
	if raw != "" {
		_ = json.Unmarshal([]byte(raw), &x)
	}
	return x
}

// body is the report body whichever envelope carried it.
func (x reportExtras) body() extrasBody {
	if x.Legacy != nil {
		return *x.Legacy
	}
	return x.Body
}

func (b extrasBody) sample() string {
	return cmp.Or(b.Sample, b.ScriptSample, b.ScriptSampleAlt)
}

// headers encodes the NEL request and response headers as one JSON object,
// or "" when the report carries none or they are too large to keep.
func (b extrasBody) headers() string {
	if len(b.RequestHeaders) == 0 && len(b.ResponseHeaders) == 0 {
		return ""
	}
	out, err := json.Marshal(map[string]any{"request": b.RequestHeaders, "response": b.ResponseHeaders})
	if err != nil || len(out) > maxHeadersLen {
		return ""
	}
	return string(out)
}

// BrowserName reduces a User-Agent to a family and major version, such as
// "Chrome 131", for grouping. Order matters: Edge, Opera and Samsung
// Internet all also claim to be Chrome, and Chrome claims to be Safari.
func BrowserName(ua string) string {
	if ua == "" {
		return ""
	}
	for _, b := range []struct{ token, name string }{
		{"Edg/", "Edge"}, {"EdgA/", "Edge"}, {"EdgiOS/", "Edge"},
		{"OPR/", "Opera"},
		{"SamsungBrowser/", "Samsung Internet"},
		{"Firefox/", "Firefox"}, {"FxiOS/", "Firefox"},
		{"CriOS/", "Chrome"}, {"Chrome/", "Chrome"},
		{"Version/", "Safari"},
	} {
		i := strings.Index(ua, b.token)
		if i < 0 {
			continue
		}
		if b.name == "Safari" && !strings.Contains(ua, "Safari/") {
			continue
		}
		major := ua[i+len(b.token):]
		if end := strings.IndexFunc(major, func(r rune) bool { return r < '0' || r > '9' }); end >= 0 {
			major = major[:end]
		}
		if major == "" {
			return b.name
		}
		return b.name + " " + major
	}
	return "其他"
}
