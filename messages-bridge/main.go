package main

import (
	"context"
	"flag"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/rs/zerolog"
)

func main() {
	addr := flag.String("addr", "0.0.0.0:8795", "HTTP listen address")
	dataDir := flag.String("data", "./data", "State & cache directory")
	debug := flag.Bool("debug", false, "Enable debug logging")
	flag.Parse()

	level := zerolog.InfoLevel
	if *debug {
		level = zerolog.DebugLevel
	}
	logger := zerolog.New(zerolog.ConsoleWriter{
		Out:        os.Stdout,
		TimeFormat: time.RFC3339,
	}).Level(level).With().Timestamp().Logger()

	br, err := NewBridge(*dataDir, logger)
	if err != nil {
		logger.Fatal().Err(err).Msg("Failed to initialize bridge")
	}

	ctx, cancel := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer cancel()

	go br.Start(ctx)

	srv := &http.Server{
		Addr:              *addr,
		Handler:           br.Handler(),
		ReadHeaderTimeout: 15 * time.Second,
	}

	go func() {
		<-ctx.Done()
		logger.Info().Msg("Shutting down...")
		shutCtx, shutCancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer shutCancel()
		_ = srv.Shutdown(shutCtx)
		br.Shutdown()
	}()

	logger.Info().Str("addr", *addr).Str("data", *dataDir).Msg("gmessages-bridge listening")
	if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		logger.Fatal().Err(err).Msg("HTTP server failed")
	}
}
