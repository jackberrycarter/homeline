package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	qrcode "github.com/skip2/go-qrcode"
)

//go:embed pair.html
var pairHTML string

func (b *Bridge) Handler() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" || r.URL.Path == "/pair" {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Cache-Control", "no-store")
			_, _ = w.Write([]byte(pairHTML))
			return
		}
		http.NotFound(w, r)
	})

	mux.HandleFunc("/api/status", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, b.GetStatus())
	})

	mux.HandleFunc("/api/active", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "POST required")
			return
		}
		b.HeartbeatActive()
		writeJSON(w, http.StatusOK, b.GetStatus())
	})

	mux.HandleFunc("/api/pause", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "POST required")
			return
		}
		manual := r.URL.Query().Get("manual") == "1" || r.URL.Query().Get("manual") == "true"
		b.Pause(manual, "")
		writeJSON(w, http.StatusOK, b.GetStatus())
	})

	mux.HandleFunc("/api/resume", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "POST required")
			return
		}
		b.ResumeManual()
		writeJSON(w, http.StatusOK, b.GetStatus())
	})

	mux.HandleFunc("/api/events", b.handleSSE)

	mux.HandleFunc("/api/conversations", func(w http.ResponseWriter, r *http.Request) {
		incHidden := r.URL.Query().Get("include_hidden") == "1" || r.URL.Query().Get("include_hidden") == "true"
		if r.URL.Query().Get("refresh") == "1" {
			ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
			_ = b.syncConversations(ctx)
			cancel()
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"status":        b.GetStatus(),
			"conversations": b.ListConversationsView(incHidden),
		})
	})

	mux.HandleFunc("/api/conversations/new", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "POST required")
			return
		}
		var req struct {
			Phone string `json:"phone"`
			Text  string `json:"text"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeErr(w, http.StatusBadRequest, "invalid JSON")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
		defer cancel()
		conv, err := b.StartConversation(ctx, req.Phone, req.Text)
		if err != nil {
			writeErr(w, http.StatusBadGateway, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "conversation": conv})
	})

	mux.HandleFunc("/api/conversations/", b.handleConvAction)

	mux.HandleFunc("/api/contacts", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
		defer cancel()
		writeJSON(w, http.StatusOK, map[string]any{
			"contacts": b.GetContacts(ctx),
		})
	})

	mux.HandleFunc("/api/media", func(w http.ResponseWriter, r *http.Request) {
		id := r.URL.Query().Get("id")
		key := r.URL.Query().Get("key")
		mime := r.URL.Query().Get("mime")
		ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
		defer cancel()
		data, ct, err := b.GetMedia(ctx, id, key, mime)
		if err != nil {
			writeErr(w, http.StatusBadGateway, err.Error())
			return
		}
		w.Header().Set("Content-Type", ct)
		w.Header().Set("Cache-Control", "public, max-age=86400")
		if name := strings.TrimSpace(filepath.Base(r.URL.Query().Get("name"))); name != "" && name != "." && name != "/" {
			clean := strings.Map(func(c rune) rune {
				if c == '"' || c == '\\' || c == '\r' || c == '\n' {
					return '_'
				}
				return c
			}, name)
			w.Header().Set("Content-Disposition", fmt.Sprintf("inline; filename=%q", clean))
		}
		_, _ = w.Write(data)
	})

	mux.HandleFunc("/api/pair/qr/start", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "POST required")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
		defer cancel()
		if _, err := b.StartQRPair(ctx); err != nil {
			writeErr(w, http.StatusBadGateway, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, b.GetStatus())
	})

	mux.HandleFunc("/api/pair/qr.png", func(w http.ResponseWriter, r *http.Request) {
		qr := b.CurrentQR()
		if qr == "" {
			http.Error(w, "no active QR code", http.StatusNotFound)
			return
		}
		png, err := qrcode.Encode(qr, qrcode.Medium, 320)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(png)
	})

	mux.HandleFunc("/api/pair/botguard-js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write([]byte(b.BotGuardJS()))
	})

	mux.HandleFunc("/api/pair/google/start", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "POST required")
			return
		}
		var req struct {
			Cookies  string `json:"cookies"`
			BotGuard string `json:"botguard"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeErr(w, http.StatusBadRequest, "invalid JSON")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
		defer cancel()
		st, err := b.StartGooglePair(ctx, req.Cookies, req.BotGuard)
		if err != nil {
			writeErr(w, http.StatusBadGateway, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, st)
	})

	mux.HandleFunc("/api/pair/cancel", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "POST required")
			return
		}
		b.CancelPair()
		writeJSON(w, http.StatusOK, b.GetStatus())
	})

	mux.HandleFunc("/api/unpair", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "POST required")
			return
		}
		_ = b.Unpair(r.Context())
		writeJSON(w, http.StatusOK, b.GetStatus())
	})

	return corsMiddleware(mux)
}

func (b *Bridge) handleConvAction(w http.ResponseWriter, r *http.Request) {
	rest := strings.TrimPrefix(r.URL.Path, "/api/conversations/")
	parts := strings.Split(strings.Trim(rest, "/"), "/")
	if len(parts) < 2 {
		http.NotFound(w, r)
		return
	}
	convID, action := parts[0], parts[1]

	switch action {
	case "messages":
		count, _ := strconv.ParseInt(r.URL.Query().Get("count"), 10, 64)
		refresh := r.URL.Query().Get("refresh") == "1"
		ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
		defer cancel()
		msgs, err := b.GetMessages(ctx, convID, count, refresh)
		if err != nil {
			writeErr(w, http.StatusBadGateway, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"messages": msgs})

	case "send":
		if r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "POST required")
			return
		}
		var req struct {
			Text string `json:"text"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeErr(w, http.StatusBadRequest, "invalid JSON")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
		defer cancel()
		mv, err := b.SendText(ctx, convID, req.Text)
		if err != nil {
			writeErr(w, http.StatusBadGateway, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "message": mv})

	case "send-media":
		if r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "POST required")
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 26<<20)
		if err := r.ParseMultipartForm(12 << 20); err != nil {
			writeErr(w, http.StatusBadRequest, "invalid upload: "+err.Error())
			return
		}
		defer func() {
			if r.MultipartForm != nil {
				_ = r.MultipartForm.RemoveAll()
			}
		}()
		f, hdr, err := r.FormFile("file")
		if err != nil {
			writeErr(w, http.StatusBadRequest, "missing file field")
			return
		}
		defer f.Close()
		const maxBytes = 25 << 20
		data, err := io.ReadAll(io.LimitReader(f, maxBytes+1))
		if err != nil {
			writeErr(w, http.StatusBadRequest, "failed reading file: "+err.Error())
			return
		}
		if len(data) == 0 {
			writeErr(w, http.StatusBadRequest, "file is empty")
			return
		}
		if len(data) > maxBytes {
			writeErr(w, http.StatusRequestEntityTooLarge, "file exceeds 25 MB limit")
			return
		}
		mimeType := strings.TrimSpace(r.FormValue("mime"))
		if mimeType == "" {
			mimeType = strings.TrimSpace(hdr.Header.Get("Content-Type"))
		}
		caption := r.FormValue("text")
		ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
		defer cancel()
		mv, err := b.SendMedia(ctx, convID, data, hdr.Filename, mimeType, caption)
		if err != nil {
			writeErr(w, http.StatusBadGateway, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "message": mv})

	case "read":
		if r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "POST required")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()
		if err := b.MarkRead(ctx, convID); err != nil {
			writeErr(w, http.StatusBadGateway, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})

	case "hide":
		if r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "POST required")
			return
		}
		var req struct {
			Hidden bool `json:"hidden"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeErr(w, http.StatusBadRequest, "invalid JSON")
			return
		}
		b.SetHidden(convID, req.Hidden)
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "hidden": req.Hidden})

	default:
		http.NotFound(w, r)
	}
}

func (b *Bridge) handleSSE(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	ch := b.Subscribe()
	defer b.Unsubscribe(ch)

	_, _ = fmt.Fprintf(w, "data: connected\n\n")
	flusher.Flush()

	ping := time.NewTicker(25 * time.Second)
	defer ping.Stop()
	for {
		select {
		case evt := <-ch:
			_, _ = fmt.Fprintf(w, "data: %s\n\n", evt)
			flusher.Flush()
		case <-ping.C:
			_, _ = fmt.Fprintf(w, ": ping\n\n")
			flusher.Flush()
		case <-r.Context().Done():
			return
		}
	}
}

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]any{"error": msg})
}
