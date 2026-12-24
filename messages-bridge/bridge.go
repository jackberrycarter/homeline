package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"mime"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/rs/zerolog"
	"go.mau.fi/util/exhttp"

	"go.mau.fi/mautrix-gmessages/pkg/libgm"
	"go.mau.fi/mautrix-gmessages/pkg/libgm/events"
	"go.mau.fi/mautrix-gmessages/pkg/libgm/gmproto"
	"go.mau.fi/mautrix-gmessages/pkg/libgm/util"
)

type convRecord struct {
	View             ConvView
	OutgoingID       string
	SIMNumber        int32
	ConvType         gmproto.ConversationType
	SendMode         gmproto.ConversationSendMode
	ParticipantNames map[string]string
	ParticipantPhones map[string]string
	ParticipantIsMe  map[string]bool
}

type persistedMeta struct {
	PhoneInfo          string            `json:"phone_info,omitempty"`
	SelfParticipantIDs map[string]bool   `json:"self_participant_ids,omitempty"`
	DefaultSIMNumber   int32             `json:"default_sim_number,omitempty"`
	DefaultSIMTwo      int32             `json:"default_sim_two,omitempty"`
	DefaultSIMPartID   string            `json:"default_sim_part_id,omitempty"`
	SIMs               []persistedSIM    `json:"sims,omitempty"`
}

type persistedSIM struct {
	PartID     string `json:"part_id"`
	SIMNumber  int32  `json:"sim_number"`
	Two        int32  `json:"two"`
	RCSEnabled bool   `json:"rcs_enabled"`
	IsDefault  bool   `json:"is_default"`
}

type pairSession struct {
	mode       string // "qr" or "google"
	client     *libgm.Client
	gaiaSess   *libgm.PairingSession
	qrData     string
	emoji      string
	emojiURL   string
	step       string // "qr", "emoji", "botguard", "done", "error"
	errMsg     string
	cancel     context.CancelFunc
}

type Bridge struct {
	dataDir string
	mediaDir string
	log     zerolog.Logger

	mu          sync.RWMutex
	bgCtx       context.Context
	bgCancel    context.CancelFunc
	client      *libgm.Client
	auth        *libgm.AuthData
	meta        persistedMeta
	state       string
	stateMsg    string
	lastErr     string
	phoneOnline bool
	lastSync    time.Time

	paused       bool
	manualPause  bool
	lastActiveAt time.Time
	connectGen   uint64

	convs    map[string]*convRecord
	messages map[string][]*MsgView
	contacts []ContactView
	contactsLoadedAt time.Time
	hidden   map[string]bool

	pair *pairSession

	sseMu      sync.Mutex
	sseClients map[chan string]struct{}
}

func NewBridge(dataDir string, log zerolog.Logger) (*Bridge, error) {
	if err := os.MkdirAll(dataDir, 0o700); err != nil {
		return nil, err
	}
	mediaDir := filepath.Join(dataDir, "media")
	if err := os.MkdirAll(mediaDir, 0o700); err != nil {
		return nil, err
	}
	b := &Bridge{
		dataDir:    dataDir,
		mediaDir:   mediaDir,
		log:        log,
		state:      "unpaired",
		stateMsg:   "Not paired yet — click Connect Messages to link your phone",
		convs:      make(map[string]*convRecord),
		messages:   make(map[string][]*MsgView),
		hidden:     make(map[string]bool),
		sseClients: make(map[chan string]struct{}),
		meta: persistedMeta{
			SelfParticipantIDs: make(map[string]bool),
		},
	}
	b.loadHidden()
	b.loadMeta()
	b.loadAuth()
	return b, nil
}

func (b *Bridge) Start(ctx context.Context) {
	b.mu.Lock()
	b.bgCtx, b.bgCancel = context.WithCancel(ctx)
	hasAuth := b.auth != nil && b.auth.Browser != nil && b.auth.TachyonAuthToken != nil
	if hasAuth {
		// Start paused until the desktop reports monitors awake (or user clicks Resume),
		// so the server never holds an active Messages-for-Web session while you are away.
		b.paused = true
		b.state = "paused"
		b.stateMsg = "Paused while away from PC (phone alerts active)"
	}
	b.mu.Unlock()
	b.broadcast("status")

	// Watch the 60s active-desk lease AND run periodic gentle inbox refresh while connected.
	leaseTick := time.NewTicker(10 * time.Second)
	defer leaseTick.Stop()
	syncTick := time.NewTicker(5 * time.Minute)
	defer syncTick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-leaseTick.C:
			b.checkLeaseExpiry()
		case <-syncTick.C:
			b.mu.RLock()
			st := b.state
			cli := b.client
			paused := b.paused
			b.mu.RUnlock()
			if !paused && st == "connected" && cli != nil {
				syncCtx, cancel := context.WithTimeout(ctx, 25*time.Second)
				if err := b.syncConversations(syncCtx); err != nil {
					b.log.Warn().Err(err).Msg("Periodic conversation refresh failed")
				}
				cancel()
			}
		}
	}
}

const activeLeaseDuration = 60 * time.Second

func (b *Bridge) checkLeaseExpiry() {
	b.mu.Lock()
	shouldPause := !b.paused && b.auth != nil &&
		(b.state == "connected" || b.state == "connecting" || b.state == "disconnected") &&
		!b.lastActiveAt.IsZero() && time.Since(b.lastActiveAt) > activeLeaseDuration
	b.mu.Unlock()
	if shouldPause {
		b.log.Info().Msg("Active-desk lease expired — disconnecting so phone notifications stay active")
		b.Pause(false, "Paused while away from PC (phone alerts active)")
	}
}

func (b *Bridge) HeartbeatActive() {
	b.mu.Lock()
	b.lastActiveAt = time.Now()
	pairingNow := b.pair != nil && (b.pair.step == "qr" || b.pair.step == "emoji")
	needConnect := b.paused && !b.manualPause && b.auth != nil && !pairingNow
	if needConnect {
		b.paused = false
	}
	b.mu.Unlock()
	if needConnect {
		b.log.Info().Msg("Desktop active — reconnecting Google Messages bridge")
		go b.connectExisting()
	}
}

func (b *Bridge) ResumeManual() {
	b.mu.Lock()
	b.manualPause = false
	b.paused = false
	b.lastActiveAt = time.Now()
	hasAuth := b.auth != nil
	already := b.state == "connected" || b.state == "connecting"
	b.mu.Unlock()
	if hasAuth && !already {
		b.log.Info().Msg("Manual resume requested — reconnecting Google Messages bridge")
		go b.connectExisting()
	} else {
		b.broadcast("status")
	}
}

func (b *Bridge) Pause(manual bool, reason string) {
	b.mu.Lock()
	if b.auth == nil {
		b.mu.Unlock()
		return
	}
	wasPaused := b.paused
	b.paused = true
	if manual {
		b.manualPause = true
	} else {
		// Stepping away clears any prior manual pause so waking the PC resumes normally next time.
		b.manualPause = false
	}
	b.connectGen++
	cli := b.client
	b.client = nil
	b.phoneOnline = false
	b.state = "paused"
	if reason == "" {
		if manual {
			reason = "Paused (phone alerts active)"
		} else {
			reason = "Paused while away from PC (phone alerts active)"
		}
	}
	b.stateMsg = reason
	b.lastErr = ""
	b.mu.Unlock()

	if cli != nil {
		cli.Disconnect()
		if !wasPaused {
			b.log.Info().Bool("manual", manual).Msg("Disconnected Google Messages bridge (paused)")
		}
	}
	b.broadcast("status")
}

func (b *Bridge) Shutdown() {
	b.CancelPair()
	b.mu.Lock()
	cli := b.client
	cancel := b.bgCancel
	b.mu.Unlock()
	if cli != nil {
		cli.Disconnect()
	}
	if cancel != nil {
		cancel()
	}
}

// ---------- Persistence ----------

func (b *Bridge) authPath() string   { return filepath.Join(b.dataDir, "auth.json") }
func (b *Bridge) metaPath() string   { return filepath.Join(b.dataDir, "meta.json") }
func (b *Bridge) hiddenPath() string { return filepath.Join(b.dataDir, "hidden.json") }

func (b *Bridge) loadAuth() {
	raw, err := os.ReadFile(b.authPath())
	if err != nil {
		return
	}
	var ad libgm.AuthData
	if err := json.Unmarshal(raw, &ad); err != nil {
		b.log.Warn().Err(err).Msg("Failed to parse saved auth.json")
		return
	}
	if ad.Browser != nil && ad.TachyonAuthToken != nil {
		b.auth = &ad
		b.state = "connecting"
		b.stateMsg = "Connecting to Google Messages..."
	}
}

func (b *Bridge) saveAuthLocked() {
	if b.auth == nil {
		return
	}
	raw, err := json.MarshalIndent(b.auth, "", "  ")
	if err != nil {
		b.log.Error().Err(err).Msg("Failed to marshal auth.json")
		return
	}
	tmp := b.authPath() + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err != nil {
		b.log.Error().Err(err).Msg("Failed to write auth.json")
		return
	}
	_ = os.Rename(tmp, b.authPath())
}

func (b *Bridge) loadMeta() {
	raw, err := os.ReadFile(b.metaPath())
	if err != nil {
		return
	}
	var m persistedMeta
	if err := json.Unmarshal(raw, &m); err == nil {
		if m.SelfParticipantIDs == nil {
			m.SelfParticipantIDs = make(map[string]bool)
		}
		b.meta = m
	}
}

func (b *Bridge) saveMetaLocked() {
	raw, err := json.MarshalIndent(b.meta, "", "  ")
	if err != nil {
		return
	}
	tmp := b.metaPath() + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err == nil {
		_ = os.Rename(tmp, b.metaPath())
	}
}

func (b *Bridge) loadHidden() {
	raw, err := os.ReadFile(b.hiddenPath())
	if err != nil {
		return
	}
	var ids []string
	if err := json.Unmarshal(raw, &ids); err == nil {
		for _, id := range ids {
			b.hidden[id] = true
		}
	}
}

func (b *Bridge) saveHiddenLocked() {
	ids := make([]string, 0, len(b.hidden))
	for id, ok := range b.hidden {
		if ok {
			ids = append(ids, id)
		}
	}
	sort.Strings(ids)
	raw, err := json.MarshalIndent(ids, "", "  ")
	if err != nil {
		return
	}
	tmp := b.hiddenPath() + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err == nil {
		_ = os.Rename(tmp, b.hiddenPath())
	}
}

// ---------- SSE Broadcast ----------

func (b *Bridge) Subscribe() chan string {
	ch := make(chan string, 16)
	b.sseMu.Lock()
	b.sseClients[ch] = struct{}{}
	b.sseMu.Unlock()
	return ch
}

func (b *Bridge) Unsubscribe(ch chan string) {
	b.sseMu.Lock()
	delete(b.sseClients, ch)
	b.sseMu.Unlock()
	close(ch)
}

func (b *Bridge) broadcast(evt string) {
	b.sseMu.Lock()
	defer b.sseMu.Unlock()
	for ch := range b.sseClients {
		select {
		case ch <- evt:
		default:
		}
	}
}

// ---------- Main Connection ----------

func (b *Bridge) newClient(ad *libgm.AuthData, name string) *libgm.Client {
	return libgm.NewClient(
		ad,
		nil,
		b.log.With().Str("component", name).Logger(),
		exhttp.ClientSettings{}.WithGlobalTimeout(30 * time.Second),
	)
}

func (b *Bridge) connectExisting() {
	b.mu.Lock()
	if b.paused {
		b.mu.Unlock()
		return
	}
	b.connectGen++
	myGen := b.connectGen
	if b.client != nil {
		b.client.Disconnect()
		b.client = nil
	}
	if b.auth == nil {
		b.state = "unpaired"
		b.stateMsg = "Not paired yet — click Connect Messages to link your phone"
		b.mu.Unlock()
		b.broadcast("status")
		return
	}
	ad := b.auth
	bgCtx := b.bgCtx
	b.state = "connecting"
	b.stateMsg = "Connecting to Google Messages..."
	b.lastErr = ""
	cli := b.newClient(ad, "libgm")
	cli.SetEventHandler(func(evt any) { b.handleGMEvent(myGen, evt) })
	b.client = cli
	b.mu.Unlock()
	b.broadcast("status")

	if err := cli.Connect(bgCtx); err != nil {
		b.log.Error().Err(err).Msg("Connect failed")
		b.mu.Lock()
		if b.connectGen != myGen || b.paused {
			b.mu.Unlock()
			cli.Disconnect()
			return
		}
		b.lastErr = err.Error()
		if errors.Is(err, events.ErrInvalidCredentials) || errors.Is(err, events.ErrRequestedEntityNotFound) {
			b.state = "reauth_needed"
			b.stateMsg = "Session expired — click Reconnect Messages to re-pair"
		} else {
			b.state = "disconnected"
			b.stateMsg = "Temporarily disconnected — retrying..."
		}
		b.mu.Unlock()
		b.broadcast("status")
		return
	}

	b.mu.Lock()
	if b.connectGen != myGen || b.paused {
		b.mu.Unlock()
		cli.Disconnect()
		return
	}
	b.state = "connected"
	b.stateMsg = "Connected"
	b.phoneOnline = true
	b.lastErr = ""
	b.saveAuthLocked()
	b.mu.Unlock()
	b.broadcast("status")

	// Give libgm a moment after postConnect's SetActiveSession before listing inbox.
	go func() {
		time.Sleep(3 * time.Second)
		b.mu.RLock()
		stale := b.connectGen != myGen || b.paused
		b.mu.RUnlock()
		if stale {
			return
		}
		syncCtx, cancel := context.WithTimeout(bgCtx, 35*time.Second)
		defer cancel()
		if err := b.syncConversations(syncCtx); err != nil {
			b.log.Warn().Err(err).Msg("Initial conversation sync failed, retrying once")
			time.Sleep(5 * time.Second)
			b.mu.RLock()
			stale2 := b.connectGen != myGen || b.paused
			b.mu.RUnlock()
			if stale2 {
				return
			}
			syncCtx2, cancel2 := context.WithTimeout(bgCtx, 35*time.Second)
			defer cancel2()
			if err2 := b.syncConversations(syncCtx2); err2 != nil {
				b.log.Error().Err(err2).Msg("Second initial conversation sync failed")
			}
		}
		// Pre-warm contacts in background.
		cCtx, cCancel := context.WithTimeout(bgCtx, 30*time.Second)
		defer cCancel()
		b.syncContacts(cCtx)
	}()
}

func (b *Bridge) handleGMEvent(gen uint64, rawEvt any) {
	b.mu.RLock()
	if b.connectGen != gen || b.paused {
		b.mu.RUnlock()
		return
	}
	b.mu.RUnlock()
	switch evt := rawEvt.(type) {
	case *events.AuthTokenRefreshed:
		b.mu.Lock()
		b.saveAuthLocked()
		b.mu.Unlock()

	case *events.ListenRecovered:
		b.mu.Lock()
		b.state = "connected"
		b.stateMsg = "Connected"
		b.phoneOnline = true
		b.lastErr = ""
		b.mu.Unlock()
		b.broadcast("status")
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
			defer cancel()
			_ = b.syncConversations(ctx)
		}()

	case *events.ListenTemporaryError:
		b.log.Warn().Err(evt.Error).Msg("Long-poll temporary error")
		b.mu.Lock()
		if b.state == "connected" {
			b.state = "disconnected"
			b.stateMsg = "Reconnecting to Google Messages..."
			b.lastErr = evt.Error.Error()
		}
		b.mu.Unlock()
		b.broadcast("status")

	case *events.PhoneNotResponding:
		b.log.Warn().Msg("Phone not responding")
		b.mu.Lock()
		b.phoneOnline = false
		b.stateMsg = "Phone not responding — check phone signal or battery"
		b.mu.Unlock()
		b.broadcast("status")

	case *events.PhoneRespondingAgain:
		b.log.Info().Msg("Phone responding again")
		b.mu.Lock()
		b.phoneOnline = true
		b.state = "connected"
		b.stateMsg = "Connected"
		b.mu.Unlock()
		b.broadcast("status")

	case *events.ListenFatalError:
		b.log.Error().Err(evt.Error).Msg("Fatal libgm error")
		b.markReauthNeeded("Connection lost — click Reconnect Messages to link your phone", evt.Error.Error())

	case *events.PingFailed:
		if errors.Is(evt.Error, events.ErrRequestedEntityNotFound) {
			b.markReauthNeeded("Phone unpaired — click Reconnect Messages to link again", evt.Error.Error())
		} else if evt.ErrorCount > 2 {
			b.mu.Lock()
			b.phoneOnline = false
			b.stateMsg = "Phone unreachable — retrying..."
			b.lastErr = evt.Error.Error()
			b.mu.Unlock()
			b.broadcast("status")
		}

	case *gmproto.RevokePairData:
		b.log.Warn().Msg("Pair revoked from phone")
		b.markReauthNeeded("Unpaired on your phone — click Reconnect Messages to pair again", "revoked")

	case *events.GaiaLoggedOut:
		b.log.Warn().Msg("Google account logged out of Messages")
		b.markReauthNeeded("Google session signed out — click Reconnect Messages to re-pair", "gaia_logged_out")

	case *gmproto.Settings:
		b.handleSettings(evt)

	case *gmproto.Conversation:
		b.upsertConversation(evt)
		b.broadcast("conversations")

	case *libgm.WrappedMessage:
		if evt.Message != nil {
			b.handleIncomingMessage(evt.Message)
		}
	}
}

func (b *Bridge) markReauthNeeded(msg, errStr string) {
	b.mu.Lock()
	if b.client != nil {
		b.client.Disconnect()
	}
	b.state = "reauth_needed"
	b.stateMsg = msg
	b.lastErr = errStr
	b.phoneOnline = false
	b.mu.Unlock()
	b.broadcast("status")
}

func (b *Bridge) handleSettings(s *gmproto.Settings) {
	if s == nil || len(s.GetSIMCards()) == 0 {
		return
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	var sims []persistedSIM
	for _, sc := range s.GetSIMCards() {
		ps := persistedSIM{
			PartID:     sc.GetSIMParticipant().GetID(),
			SIMNumber:  sc.GetSIMData().GetSIMPayload().GetSIMNumber(),
			Two:        sc.GetSIMData().GetSIMPayload().GetTwo(),
			RCSEnabled: sc.GetRCSChats().GetEnabled(),
			IsDefault:  sc.GetSIMData().GetBool1(),
		}
		if ps.PartID != "" {
			b.meta.SelfParticipantIDs[ps.PartID] = true
		}
		sims = append(sims, ps)
		if ps.IsDefault || b.meta.DefaultSIMPartID == "" {
			b.meta.DefaultSIMNumber = ps.SIMNumber
			b.meta.DefaultSIMTwo = ps.Two
			b.meta.DefaultSIMPartID = ps.PartID
		}
	}
	b.meta.SIMs = sims
	b.saveMetaLocked()
}

// ---------- Conversation & Message Mapping ----------

func (b *Bridge) upsertConversation(conv *gmproto.Conversation) *ConvView {
	if conv == nil || conv.GetConversationID() == "" {
		return nil
	}
	// Skip deleted/spam/trash folders on inbox sync.
	switch conv.GetStatus() {
	case gmproto.ConversationStatus_DELETED, gmproto.ConversationStatus_SPAM_FOLDER,
		gmproto.ConversationStatus_BLOCKED_FOLDER, gmproto.ConversationStatus_TRASH_FOLDER:
		b.mu.Lock()
		delete(b.convs, conv.GetConversationID())
		b.mu.Unlock()
		return nil
	}

	b.mu.Lock()
	defer b.mu.Unlock()

	rec := b.convs[conv.GetConversationID()]
	if rec == nil {
		rec = &convRecord{
			ParticipantNames:  make(map[string]string),
			ParticipantPhones: make(map[string]string),
			ParticipantIsMe:   make(map[string]bool),
		}
		b.convs[conv.GetConversationID()] = rec
	}

	var parts []ParticipantView
	var primaryPhone string
	var fallbackName string
	for _, p := range conv.GetParticipants() {
		pid := p.GetID().GetParticipantID()
		name := strings.TrimSpace(p.GetFullName())
		if name == "" {
			name = strings.TrimSpace(p.GetFirstName())
		}
		phone := strings.TrimSpace(p.GetID().GetNumber())
		fPhone := strings.TrimSpace(p.GetFormattedNumber())
		if name == "" {
			if fPhone != "" {
				name = fPhone
			} else {
				name = phone
			}
		}
		if pid != "" {
			rec.ParticipantNames[pid] = name
			rec.ParticipantPhones[pid] = phone
			rec.ParticipantIsMe[pid] = p.GetIsMe()
			if p.GetIsMe() {
				b.meta.SelfParticipantIDs[pid] = true
			}
		}
		if !p.GetIsMe() && p.GetIsVisible() {
			if primaryPhone == "" && phone != "" {
				primaryPhone = phone
			}
			if fallbackName == "" && name != "" {
				fallbackName = name
			}
		}
		parts = append(parts, ParticipantView{
			ID:             pid,
			Name:           name,
			FirstName:      p.GetFirstName(),
			Phone:          phone,
			FormattedPhone: fPhone,
			IsMe:           p.GetIsMe(),
			AvatarColor:    p.GetAvatarHexColor(),
		})
	}

	title := strings.TrimSpace(conv.GetName())
	if title == "" {
		title = fallbackName
	}
	if title == "" {
		title = primaryPhone
	}
	if title == "" {
		title = "Unknown"
	}

	if conv.GetDefaultOutgoingID() != "" {
		rec.OutgoingID = conv.GetDefaultOutgoingID()
		b.meta.SelfParticipantIDs[rec.OutgoingID] = true
	}
	if conv.GetSimCard() != nil {
		rec.SIMNumber = conv.GetSimCard().GetSIMData().GetSIMPayload().GetSIMNumber()
	}
	if conv.GetType() != gmproto.ConversationType_UNKNOWN_CONVERSATION_TYPE {
		rec.ConvType = conv.GetType()
	}
	rec.SendMode = conv.GetSendMode()

	tsMs := conv.GetLastMessageTimestamp() / 1000
	if tsMs == 0 && rec.View.TimestampMs > 0 {
		tsMs = rec.View.TimestampMs
	}
	snippet := strings.TrimSpace(conv.GetLatestMessage().GetDisplayContent())
	fromMe := conv.GetLatestMessage().GetFromMe() == 1
	senderName := strings.TrimSpace(conv.GetLatestMessage().GetDisplayName())

	rec.View = ConvView{
		ID:              conv.GetConversationID(),
		Name:            title,
		Phone:           primaryPhone,
		IsGroup:         conv.GetIsGroupChat(),
		IsRCS:           rec.ConvType == gmproto.ConversationType_RCS,
		ReadOnly:        conv.GetReadOnly(),
		Unread:          conv.GetUnread(),
		Hidden:          b.hidden[conv.GetConversationID()],
		Pinned:          conv.GetPinned(),
		Snippet:         snippet,
		FromMe:          fromMe,
		SenderName:      senderName,
		TimestampMs:     tsMs,
		LatestMessageID: conv.GetLatestMessageID(),
		AvatarColor:     conv.GetAvatarHexColor(),
		Participants:    parts,
	}
	cp := rec.View
	return &cp
}

func (b *Bridge) convertMessageLocked(m *gmproto.Message, rec *convRecord) *MsgView {
	if m == nil {
		return nil
	}
	st := m.GetMessageStatus().GetStatus()
	if st == gmproto.MessageStatusType_MESSAGE_DELETED ||
		st == gmproto.MessageStatusType_OUTGOING_DELETED ||
		st == gmproto.MessageStatusType_INCOMING_DELETED {
		return nil
	}
	isSystem := st >= 200 && st < 300
	fromMe := false
	if st >= 1 && st < 100 {
		fromMe = true
	} else if st >= 100 && st < 200 {
		fromMe = false
	} else {
		pid := m.GetParticipantID()
		if pid == "1" || b.meta.SelfParticipantIDs[pid] || (rec != nil && rec.ParticipantIsMe[pid]) {
			fromMe = true
		}
	}

	var texts []string
	var media []MediaView
	for _, info := range m.GetMessageInfo() {
		switch d := info.Data.(type) {
		case *gmproto.MessageInfo_MessageContent:
			if c := strings.TrimSpace(d.MessageContent.GetContent()); c != "" {
				texts = append(texts, c)
			}
		case *gmproto.MessageInfo_LocationContent:
			if c := strings.TrimSpace(d.LocationContent.GetMessageContent().GetContent()); c != "" {
				texts = append(texts, c)
			}
		case *gmproto.MessageInfo_MediaContent:
			mc := d.MediaContent
			if mc == nil {
				continue
			}
			mime := mc.GetMimeType()
			if mime == "" {
				if mt, ok := libgm.FormatToMediaType[mc.GetFormat()]; ok && mt.Format != "" {
					mime = mt.Format
				}
			}
			mid := mc.GetMediaID()
			key := mc.GetDecryptionKey()
			if mid == "" && mc.GetThumbnailMediaID() != "" {
				mid = mc.GetThumbnailMediaID()
				key = mc.GetThumbnailDecryptionKey()
			}
			keyB64 := base64.RawURLEncoding.EncodeToString(key)
			mv := MediaView{
				MediaID:  mid,
				KeyB64:   keyB64,
				MimeType: mime,
				FileName: mc.GetMediaName(),
				Width:    mc.GetDimensions().GetWidth(),
				Height:   mc.GetDimensions().GetHeight(),
				IsImage:  strings.HasPrefix(mime, "image/"),
				IsVideo:  strings.HasPrefix(mime, "video/"),
				IsAudio:  strings.HasPrefix(mime, "audio/"),
			}
			if mid != "" && len(key) > 0 {
				mv.URL = fmt.Sprintf("/api/media?id=%s&key=%s&mime=%s",
					url.QueryEscape(mid), url.QueryEscape(keyB64), url.QueryEscape(mime))
			} else if len(mc.GetMediaData()) > 0 && mv.IsImage {
				// Inline thumbnail bytes
				if mime == "" {
					mime = "image/jpeg"
					mv.MimeType = mime
				}
				mv.URL = fmt.Sprintf("data:%s;base64,%s", mime, base64.StdEncoding.EncodeToString(mc.GetMediaData()))
			}
			media = append(media, mv)
		}
	}

	var reactions []ReactionView
	for _, r := range m.GetReactions() {
		emoji := r.GetData().GetUnicode()
		if emoji == "" {
			emoji = r.GetData().GetType().Unicode()
		}
		if emoji != "" && len(r.GetParticipantIDs()) > 0 {
			reactions = append(reactions, ReactionView{
				Emoji: emoji,
				Count: len(r.GetParticipantIDs()),
			})
		}
	}

	senderName := ""
	if fromMe {
		senderName = "You"
	} else {
		if sp := m.GetSenderParticipant(); sp != nil {
			senderName = strings.TrimSpace(sp.GetFullName())
			if senderName == "" {
				senderName = strings.TrimSpace(sp.GetFirstName())
			}
			if senderName == "" {
				senderName = strings.TrimSpace(sp.GetFormattedNumber())
			}
		}
		if senderName == "" && rec != nil {
			senderName = rec.ParticipantNames[m.GetParticipantID()]
			if senderName == "" && !rec.View.IsGroup {
				senderName = rec.View.Name
			}
		}
	}

	failed := st == gmproto.MessageStatusType_OUTGOING_FAILED_GENERIC ||
		st == gmproto.MessageStatusType_OUTGOING_FAILED_TOO_LARGE ||
		st == gmproto.MessageStatusType_OUTGOING_FAILED_NO_RETRY_NO_FALLBACK ||
		st == gmproto.MessageStatusType_OUTGOING_FAILED_EMERGENCY_NUMBER ||
		st == gmproto.MessageStatusType_OUTGOING_FAILED_TO_ENCRYPT

	return &MsgView{
		ID:           m.GetMessageID(),
		TmpID:        m.GetTmpID(),
		ConvID:       m.GetConversationID(),
		SenderID:     m.GetParticipantID(),
		SenderName:   senderName,
		FromMe:       fromMe,
		IsSystem:     isSystem,
		Text:         strings.Join(texts, "\n"),
		Subject:      m.GetSubject(),
		Media:        media,
		Reactions:    reactions,
		TimestampMs:  m.GetTimestamp() / 1000,
		Status:       st.String(),
		StatusFailed: failed,
	}
}

func (b *Bridge) handleIncomingMessage(m *gmproto.Message) {
	convID := m.GetConversationID()
	if convID == "" {
		return
	}
	b.mu.Lock()
	rec := b.convs[convID]
	mv := b.convertMessageLocked(m, rec)
	if mv == nil {
		// Handle deletion
		if m.GetMessageStatus().GetStatus() == gmproto.MessageStatusType_MESSAGE_DELETED {
			list := b.messages[convID]
			for i, existing := range list {
				if existing.ID == m.GetMessageID() {
					b.messages[convID] = append(list[:i], list[i+1:]...)
					break
				}
			}
		}
		b.mu.Unlock()
		b.broadcast("message:" + convID)
		return
	}
	if !mv.IsSystem {
		b.mergeMessageLocked(convID, mv)
		if rec != nil && mv.TimestampMs >= rec.View.TimestampMs {
			rec.View.TimestampMs = mv.TimestampMs
			rec.View.LatestMessageID = mv.ID
			rec.View.FromMe = mv.FromMe
			if mv.Text != "" {
				rec.View.Snippet = mv.Text
			} else if len(mv.Media) > 0 {
				if mv.Media[0].IsImage {
					rec.View.Snippet = "📷 Photo"
				} else if mv.Media[0].IsVideo {
					rec.View.Snippet = "🎥 Video"
				} else {
					rec.View.Snippet = "📎 Attachment"
				}
			}
			if !mv.FromMe && mv.SenderName != "" {
				rec.View.SenderName = mv.SenderName
			}
			st := m.GetMessageStatus().GetStatus()
			if !mv.FromMe && st == gmproto.MessageStatusType_INCOMING_COMPLETE {
				rec.View.Unread = true
			}
		}
	}
	needConvFetch := rec == nil
	b.mu.Unlock()

	b.broadcast("message:" + convID)
	b.broadcast("conversations")

	if needConvFetch {
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
			defer cancel()
			b.mu.RLock()
			cli := b.client
			b.mu.RUnlock()
			if cli != nil {
				if conv, err := cli.GetConversation(ctx, convID); err == nil && conv != nil {
					b.upsertConversation(conv)
					b.broadcast("conversations")
				}
			}
		}()
	}
}

func (b *Bridge) mergeMessageLocked(convID string, mv *MsgView) {
	list := b.messages[convID]
	replaced := false
	for i, ex := range list {
		if (mv.ID != "" && ex.ID == mv.ID) || (mv.TmpID != "" && ex.TmpID != "" && ex.TmpID == mv.TmpID) {
			list[i] = mv
			replaced = true
			break
		}
	}
	if !replaced {
		list = append(list, mv)
	}
	sort.Slice(list, func(i, j int) bool {
		if list[i].TimestampMs != list[j].TimestampMs {
			return list[i].TimestampMs < list[j].TimestampMs
		}
		return list[i].ID < list[j].ID
	})
	if len(list) > 150 {
		list = list[len(list)-150:]
	}
	b.messages[convID] = list
}

// ---------- Sync / Actions ----------

func (b *Bridge) syncConversations(ctx context.Context) error {
	b.mu.RLock()
	cli := b.client
	b.mu.RUnlock()
	if cli == nil {
		return errors.New("not connected")
	}
	resp, err := cli.ListConversations(ctx, &gmproto.ListConversationsRequest{
		Count:  40,
		Folder: gmproto.ListConversationsRequest_INBOX,
	})
	if err != nil {
		return err
	}
	for _, conv := range resp.GetConversations() {
		b.upsertConversation(conv)
	}
	b.mu.Lock()
	b.lastSync = time.Now()
	b.saveMetaLocked()
	b.mu.Unlock()
	b.broadcast("conversations")
	b.broadcast("status")
	return nil
}

func (b *Bridge) syncContacts(ctx context.Context) {
	b.mu.RLock()
	cli := b.client
	b.mu.RUnlock()
	if cli == nil {
		return
	}
	seen := make(map[string]ContactView)
	addContact := func(c *gmproto.Contact) {
		num := strings.TrimSpace(c.GetNumber().GetNumber())
		if num == "" {
			return
		}
		name := strings.TrimSpace(c.GetName())
		if name == "" {
			name = strings.TrimSpace(c.GetNameAgain())
		}
		if name == "" {
			name = num
		}
		seen[num] = ContactView{
			Name:           name,
			Phone:          num,
			FormattedPhone: c.GetNumber().GetFormattedNumber(),
			AvatarColor:    c.GetAvatarHexColor(),
		}
	}
	if top, err := cli.ListTopContacts(ctx); err == nil {
		for _, c := range top.GetContacts() {
			addContact(c)
		}
	}
	pageToken := ""
	for page := 0; page < 5; page++ {
		resp, err := cli.ListContacts(ctx, pageToken)
		if err != nil {
			break
		}
		for _, c := range resp.GetContacts() {
			addContact(c)
		}
		pageToken = resp.GetNextPageToken()
		if pageToken == "" {
			break
		}
	}
	// Also include visible participants from existing conversations so contacts are never missing.
	b.mu.RLock()
	for _, rec := range b.convs {
		if !rec.View.IsGroup && rec.View.Phone != "" {
			if _, ok := seen[rec.View.Phone]; !ok {
				seen[rec.View.Phone] = ContactView{
					Name:        rec.View.Name,
					Phone:       rec.View.Phone,
					AvatarColor: rec.View.AvatarColor,
				}
			}
		}
	}
	b.mu.RUnlock()

	list := make([]ContactView, 0, len(seen))
	for _, c := range seen {
		list = append(list, c)
	}
	sort.Slice(list, func(i, j int) bool {
		return strings.ToLower(list[i].Name) < strings.ToLower(list[j].Name)
	})

	b.mu.Lock()
	b.contacts = list
	b.contactsLoadedAt = time.Now()
	b.mu.Unlock()
}

func (b *Bridge) GetStatus() StatusResp {
	b.mu.RLock()
	defer b.mu.RUnlock()
	unread := 0
	visible := 0
	hiddenCount := 0
	for id, rec := range b.convs {
		if b.hidden[id] {
			hiddenCount++
			continue
		}
		visible++
		if rec.View.Unread {
			unread++
		}
	}
	resp := StatusResp{
		State:       b.state,
		Message:     b.stateMsg,
		Error:       b.lastErr,
		PhoneInfo:   b.meta.PhoneInfo,
		PhoneOnline: b.phoneOnline,
		Paused:      b.paused,
		ManualPause: b.manualPause,
		UnreadCount: unread,
		TotalConvs:  visible,
		HiddenCount: hiddenCount,
	}
	if !b.lastSync.IsZero() {
		resp.LastSyncMs = b.lastSync.UnixMilli()
	}
	if b.pair != nil {
		resp.PairMode = b.pair.mode
		resp.PairStep = b.pair.step
		resp.PairEmoji = b.pair.emoji
		resp.PairEmojiURL = b.pair.emojiURL
		resp.PairHasQR = b.pair.qrData != ""
		if b.pair.errMsg != "" {
			resp.Error = b.pair.errMsg
		}
		if b.pair.step == "botguard" {
			resp.BotGuardJS = libgm.BotGuardExtractJS
		}
	}
	return resp
}

func (b *Bridge) ListConversationsView(includeHidden bool) []ConvView {
	b.mu.RLock()
	defer b.mu.RUnlock()
	out := make([]ConvView, 0, len(b.convs))
	for id, rec := range b.convs {
		isHid := b.hidden[id]
		if isHid && !includeHidden {
			continue
		}
		v := rec.View
		v.Hidden = isHid
		out = append(out, v)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Pinned != out[j].Pinned {
			return out[i].Pinned
		}
		return out[i].TimestampMs > out[j].TimestampMs
	})
	return out
}

func (b *Bridge) GetMessages(ctx context.Context, convID string, count int64, forceRefresh bool) ([]*MsgView, error) {
	if count <= 0 || count > 100 {
		count = 40
	}
	b.mu.RLock()
	cli := b.client
	cached := b.messages[convID]
	b.mu.RUnlock()

	if cli != nil && (forceRefresh || len(cached) == 0) {
		resp, err := cli.FetchMessages(ctx, convID, count, nil)
		if err != nil {
			if len(cached) > 0 {
				return cached, nil
			}
			return nil, err
		}
		b.mu.Lock()
		rec := b.convs[convID]
		for _, m := range resp.GetMessages() {
			if mv := b.convertMessageLocked(m, rec); mv != nil && !mv.IsSystem {
				b.mergeMessageLocked(convID, mv)
			}
		}
		cached = append([]*MsgView(nil), b.messages[convID]...)
		b.mu.Unlock()
		return cached, nil
	}
	out := make([]*MsgView, len(cached))
	copy(out, cached)
	return out, nil
}

func (b *Bridge) resolveSendTarget(convID string) (*libgm.Client, string, *gmproto.SIMPayload, bool) {
	b.mu.RLock()
	defer b.mu.RUnlock()
	cli := b.client
	rec := b.convs[convID]
	var outgoingID string
	var simPayload *gmproto.SIMPayload
	var forceRCS bool
	if rec != nil {
		outgoingID = rec.OutgoingID
		if rec.ConvType == gmproto.ConversationType_RCS && rec.SendMode == gmproto.ConversationSendMode_SEND_MODE_AUTO {
			forceRCS = true
		}
		for _, s := range b.meta.SIMs {
			if (outgoingID != "" && s.PartID == outgoingID) || (rec.SIMNumber != 0 && s.SIMNumber == rec.SIMNumber) {
				simPayload = &gmproto.SIMPayload{Two: s.Two, SIMNumber: s.SIMNumber}
				if !s.RCSEnabled {
					forceRCS = false
				}
				break
			}
		}
	}
	if outgoingID == "" {
		outgoingID = b.meta.DefaultSIMPartID
	}
	if outgoingID == "" {
		outgoingID = "1"
	}
	if simPayload == nil && b.meta.DefaultSIMNumber != 0 {
		simPayload = &gmproto.SIMPayload{Two: b.meta.DefaultSIMTwo, SIMNumber: b.meta.DefaultSIMNumber}
	}
	return cli, outgoingID, simPayload, forceRCS
}

func (b *Bridge) SendText(ctx context.Context, convID, text string) (*MsgView, error) {
	text = strings.TrimSpace(text)
	if text == "" {
		return nil, errors.New("message text is empty")
	}
	cli, outgoingID, simPayload, forceRCS := b.resolveSendTarget(convID)
	if cli == nil {
		return nil, errors.New("not connected to Google Messages")
	}

	tmpID := util.GenerateTmpID()
	req := &gmproto.SendMessageRequest{
		ConversationID: convID,
		MessagePayload: &gmproto.MessagePayload{
			TmpID:          tmpID,
			ConversationID: convID,
			ParticipantID:  outgoingID,
			TmpID2:         tmpID,
			MessageInfo: []*gmproto.MessageInfo{{
				Data: &gmproto.MessageInfo_MessageContent{
					MessageContent: &gmproto.MessageContent{Content: text},
				},
			}},
		},
		SIMPayload: simPayload,
		TmpID:      tmpID,
		ForceRCS:   forceRCS,
	}

	resp, err := cli.SendMessage(ctx, req)
	if err != nil {
		return nil, err
	}
	if resp.GetStatus() != gmproto.SendMessageResponse_SUCCESS {
		return nil, fmt.Errorf("phone rejected message (%s)", resp.GetStatus().String())
	}

	nowMs := time.Now().UnixMilli()
	mv := &MsgView{
		ID:          tmpID,
		TmpID:       tmpID,
		ConvID:      convID,
		SenderName:  "You",
		FromMe:      true,
		Text:        text,
		TimestampMs: nowMs,
		Status:      "OUTGOING_SENDING",
	}

	b.mu.Lock()
	b.mergeMessageLocked(convID, mv)
	if r := b.convs[convID]; r != nil {
		r.View.Snippet = text
		r.View.FromMe = true
		r.View.TimestampMs = nowMs
		r.View.Unread = false
	}
	b.mu.Unlock()

	b.broadcast("message:" + convID)
	b.broadcast("conversations")
	return mv, nil
}

func (b *Bridge) SendMedia(ctx context.Context, convID string, data []byte, fileName, mimeType, caption string) (*MsgView, error) {
	if len(data) == 0 {
		return nil, errors.New("attachment is empty")
	}
	if len(data) > 25*1024*1024 {
		return nil, errors.New("attachment exceeds 25 MB limit")
	}

	cli, outgoingID, simPayload, forceRCS := b.resolveSendTarget(convID)
	if cli == nil {
		return nil, errors.New("not connected to Google Messages")
	}

	fileName = strings.TrimSpace(filepath.Base(fileName))
	if fileName == "" || fileName == "." || fileName == "/" {
		fileName = "attachment"
	}

	mimeType = strings.ToLower(strings.TrimSpace(strings.Split(mimeType, ";")[0]))
	if mimeType == "" || mimeType == "application/octet-stream" {
		if ext := filepath.Ext(fileName); ext != "" {
			if byExt := mime.TypeByExtension(ext); byExt != "" {
				mimeType = strings.ToLower(strings.TrimSpace(strings.Split(byExt, ";")[0]))
			}
		}
	}
	if mimeType == "" || mimeType == "application/octet-stream" {
		detected := http.DetectContentType(data)
		mimeType = strings.ToLower(strings.TrimSpace(strings.Split(detected, ";")[0]))
	}
	if mimeType == "image/jpg" {
		mimeType = "image/jpeg"
	}

	mc, err := cli.UploadMedia(ctx, data, fileName, mimeType)
	if err != nil {
		return nil, fmt.Errorf("upload failed: %w", err)
	}

	var width, height int64
	if strings.HasPrefix(mimeType, "image/") {
		if cfg, _, decErr := image.DecodeConfig(bytes.NewReader(data)); decErr == nil && cfg.Width > 0 && cfg.Height > 0 {
			width = int64(cfg.Width)
			height = int64(cfg.Height)
			mc.Dimensions = &gmproto.Dimensions{Width: width, Height: height}
		}
	}

	infos := []*gmproto.MessageInfo{{
		Data: &gmproto.MessageInfo_MediaContent{MediaContent: mc},
	}}
	caption = strings.TrimSpace(caption)
	if caption != "" {
		infos = append(infos, &gmproto.MessageInfo{
			Data: &gmproto.MessageInfo_MessageContent{
				MessageContent: &gmproto.MessageContent{Content: caption},
			},
		})
	}

	tmpID := util.GenerateTmpID()
	req := &gmproto.SendMessageRequest{
		ConversationID: convID,
		MessagePayload: &gmproto.MessagePayload{
			TmpID:          tmpID,
			ConversationID: convID,
			ParticipantID:  outgoingID,
			TmpID2:         tmpID,
			MessageInfo:    infos,
		},
		SIMPayload: simPayload,
		TmpID:      tmpID,
		ForceRCS:   forceRCS,
	}

	resp, err := cli.SendMessage(ctx, req)
	if err != nil {
		return nil, err
	}
	if resp.GetStatus() != gmproto.SendMessageResponse_SUCCESS {
		return nil, fmt.Errorf("phone rejected attachment (%s)", resp.GetStatus().String())
	}

	keyB64 := base64.RawURLEncoding.EncodeToString(mc.GetDecryptionKey())
	if mc.GetMediaID() != "" && keyB64 != "" {
		h := sha256.Sum256([]byte(mc.GetMediaID() + "|" + keyB64))
		cacheFile := filepath.Join(b.mediaDir, hex.EncodeToString(h[:16]))
		_ = os.WriteFile(cacheFile, data, 0o600)
		go b.pruneMediaCache()
	}

	isImg := strings.HasPrefix(mimeType, "image/")
	isVid := strings.HasPrefix(mimeType, "video/")
	isAud := strings.HasPrefix(mimeType, "audio/")
	mediaURL := ""
	if mc.GetMediaID() != "" && keyB64 != "" {
		mediaURL = fmt.Sprintf("/api/media?id=%s&key=%s&mime=%s",
			url.QueryEscape(mc.GetMediaID()), url.QueryEscape(keyB64), url.QueryEscape(mimeType))
	}

	nowMs := time.Now().UnixMilli()
	mv := &MsgView{
		ID:          tmpID,
		TmpID:       tmpID,
		ConvID:      convID,
		SenderName:  "You",
		FromMe:      true,
		Text:        caption,
		Media: []MediaView{{
			MediaID:  mc.GetMediaID(),
			KeyB64:   keyB64,
			MimeType: mimeType,
			FileName: fileName,
			Width:    width,
			Height:   height,
			IsImage:  isImg,
			IsVideo:  isVid,
			IsAudio:  isAud,
			URL:      mediaURL,
		}},
		TimestampMs: nowMs,
		Status:      "OUTGOING_SENDING",
	}

	snippet := caption
	if snippet == "" {
		switch {
		case isImg:
			snippet = "📷 Photo"
		case isVid:
			snippet = "🎬 Video"
		case isAud:
			snippet = "🎵 Audio"
		default:
			snippet = "📎 " + fileName
		}
	}

	b.mu.Lock()
	b.mergeMessageLocked(convID, mv)
	if r := b.convs[convID]; r != nil {
		r.View.Snippet = snippet
		r.View.FromMe = true
		r.View.TimestampMs = nowMs
		r.View.Unread = false
	}
	b.mu.Unlock()

	b.broadcast("message:" + convID)
	b.broadcast("conversations")
	return mv, nil
}

func (b *Bridge) MarkRead(ctx context.Context, convID string) error {
	b.mu.Lock()
	cli := b.client
	rec := b.convs[convID]
	msgID := ""
	if rec != nil {
		msgID = rec.View.LatestMessageID
		rec.View.Unread = false
	}
	if msgID == "" {
		if msgs := b.messages[convID]; len(msgs) > 0 {
			msgID = msgs[len(msgs)-1].ID
		}
	}
	b.mu.Unlock()
	b.broadcast("conversations")
	b.broadcast("status")

	if cli == nil || msgID == "" {
		return nil
	}
	return cli.MarkRead(ctx, convID, msgID)
}

func (b *Bridge) SetHidden(convID string, hidden bool) {
	b.mu.Lock()
	if hidden {
		b.hidden[convID] = true
	} else {
		delete(b.hidden, convID)
	}
	if rec := b.convs[convID]; rec != nil {
		rec.View.Hidden = hidden
	}
	b.saveHiddenLocked()
	b.mu.Unlock()
	b.broadcast("conversations")
	b.broadcast("status")
}

var nonDigitsRe = regexp.MustCompile(`[^\d+]`)

func normalizePhone(raw string) string {
	s := strings.TrimSpace(raw)
	s = nonDigitsRe.ReplaceAllString(s, "")
	if s == "" {
		return ""
	}
	if strings.HasPrefix(s, "+") {
		return s
	}
	if len(s) == 10 {
		return "+1" + s
	}
	if len(s) == 11 && strings.HasPrefix(s, "1") {
		return "+" + s
	}
	return s
}

func (b *Bridge) StartConversation(ctx context.Context, phone, initialText string) (*ConvView, error) {
	b.mu.RLock()
	cli := b.client
	b.mu.RUnlock()
	if cli == nil {
		return nil, errors.New("not connected to Google Messages")
	}
	clean := normalizePhone(phone)
	if clean == "" {
		return nil, errors.New("invalid phone number")
	}
	resp, err := cli.GetOrCreateConversation(ctx, &gmproto.GetOrCreateConversationRequest{
		Numbers: []*gmproto.ContactNumber{{
			MysteriousInt: 2,
			Number:        clean,
			Number2:       clean,
		}},
	})
	if err != nil {
		return nil, err
	}
	if resp.GetConversation() == nil || resp.GetConversation().GetConversationID() == "" {
		return nil, fmt.Errorf("could not open conversation for %s (status: %s)", clean, resp.GetStatus().String())
	}
	view := b.upsertConversation(resp.GetConversation())
	if view == nil {
		return nil, errors.New("failed to store conversation")
	}
	// Ensure not hidden
	b.SetHidden(view.ID, false)

	if strings.TrimSpace(initialText) != "" {
		if _, err := b.SendText(ctx, view.ID, initialText); err != nil {
			return view, err
		}
	}
	b.broadcast("conversations")
	return view, nil
}

func (b *Bridge) GetContacts(ctx context.Context) []ContactView {
	b.mu.RLock()
	stale := len(b.contacts) == 0 || time.Since(b.contactsLoadedAt) > 30*time.Minute
	list := append([]ContactView(nil), b.contacts...)
	b.mu.RUnlock()
	if stale {
		b.syncContacts(ctx)
		b.mu.RLock()
		list = append([]ContactView(nil), b.contacts...)
		b.mu.RUnlock()
	}
	return list
}

// ---------- Media Download + Disk Cache ----------

func (b *Bridge) GetMedia(ctx context.Context, mediaID, keyB64, mime string) ([]byte, string, error) {
	if mediaID == "" || keyB64 == "" {
		return nil, "", errors.New("missing media id or key")
	}
	h := sha256.Sum256([]byte(mediaID + "|" + keyB64))
	cacheFile := filepath.Join(b.mediaDir, hex.EncodeToString(h[:16]))
	if data, err := os.ReadFile(cacheFile); err == nil && len(data) > 0 {
		if mime == "" {
			mime = http.DetectContentType(data)
		}
		return data, mime, nil
	}

	key, err := base64.RawURLEncoding.DecodeString(keyB64)
	if err != nil {
		key, err = base64.StdEncoding.DecodeString(keyB64)
		if err != nil {
			return nil, "", fmt.Errorf("invalid key: %w", err)
		}
	}

	b.mu.RLock()
	cli := b.client
	b.mu.RUnlock()
	if cli == nil {
		return nil, "", errors.New("not connected")
	}

	stream, _, err := cli.DownloadMedia(ctx, mediaID, key)
	if err != nil {
		return nil, "", err
	}
	defer stream.Close()

	var buf bytes.Buffer
	if _, err := io.Copy(&buf, io.LimitReader(stream, 20*1024*1024)); err != nil {
		return nil, "", err
	}
	data := buf.Bytes()
	if mime == "" {
		mime = http.DetectContentType(data)
	}
	_ = os.WriteFile(cacheFile, data, 0o600)
	go b.pruneMediaCache()
	return data, mime, nil
}

func (b *Bridge) pruneMediaCache() {
	entries, err := os.ReadDir(b.mediaDir)
	if err != nil {
		return
	}
	type fInfo struct {
		path string
		size int64
		mod  time.Time
	}
	var files []fInfo
	var total int64
	for _, e := range entries {
		if info, err := e.Info(); err == nil && !info.IsDir() {
			files = append(files, fInfo{filepath.Join(b.mediaDir, e.Name()), info.Size(), info.ModTime()})
			total += info.Size()
		}
	}
	const limit = 50 * 1024 * 1024
	if total <= limit {
		return
	}
	sort.Slice(files, func(i, j int) bool { return files[i].mod.Before(files[j].mod) })
	for _, f := range files {
		if total <= limit {
			break
		}
		if os.Remove(f.path) == nil {
			total -= f.size
		}
	}
}

// ---------- Pairing Flows (QR + Google Account) ----------

func (b *Bridge) CancelPair() {
	b.mu.Lock()
	ps := b.pair
	b.pair = nil
	if b.state == "pairing_qr" || b.state == "pairing_emoji" {
		if b.auth != nil && b.client != nil && b.client.IsConnected() {
			b.state = "connected"
			b.stateMsg = "Connected"
		} else {
			b.state = "unpaired"
			b.stateMsg = "Not paired yet — click Connect Messages to link your phone"
		}
	}
	b.mu.Unlock()
	if ps != nil {
		if ps.gaiaSess != nil && ps.client != nil {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			_ = ps.client.CancelGaiaPairing(ctx, ps.gaiaSess)
			cancel()
		}
		if ps.client != nil {
			ps.client.Disconnect()
		}
		if ps.cancel != nil {
			ps.cancel()
		}
	}
	b.broadcast("status")
}

func (b *Bridge) StartQRPair(reqCtx context.Context) (string, error) {
	b.CancelPair()

	ad := libgm.NewAuthData()
	cli := b.newClient(ad, "libgm-qr")
	cli.SetEventHandler(func(evt any) {
		b.log.Debug().Type("evt", evt).Msg("QR pairing event")
	})

	if err := cli.FetchConfig(reqCtx); err != nil {
		return "", fmt.Errorf("failed to contact Google Messages: %w", err)
	}

	b.mu.RLock()
	parentCtx := b.bgCtx
	b.mu.RUnlock()
	if parentCtx == nil {
		parentCtx = context.Background()
	}
	pCtx, pCancel := context.WithCancel(parentCtx)

	pairedCh := make(chan *gmproto.PairedData, 1)
	cb := func(data *gmproto.PairedData) {
		select {
		case pairedCh <- data:
		default:
		}
	}
	cli.PairCallback.Store(&cb)

	qr, err := cli.StartLogin(pCtx)
	if err != nil {
		pCancel()
		cli.Disconnect()
		return "", fmt.Errorf("failed to start QR login: %w", err)
	}

	ps := &pairSession{
		mode:   "qr",
		client: cli,
		qrData: qr,
		step:   "qr",
		cancel: pCancel,
	}
	b.mu.Lock()
	b.pair = ps
	b.state = "pairing_qr"
	b.stateMsg = "Waiting for QR scan..."
	b.lastErr = ""
	b.mu.Unlock()
	b.broadcast("status")

	go b.waitQRPair(pCtx, ps, pairedCh)
	return qr, nil
}

func (b *Bridge) waitQRPair(ctx context.Context, ps *pairSession, pairedCh chan *gmproto.PairedData) {
	ticker := time.NewTicker(25 * time.Second)
	defer ticker.Stop()
	refreshes := 0
	for {
		select {
		case data := <-pairedCh:
			b.log.Info().Str("phone_id", data.GetMobile().GetSourceID()).Msg("QR pairing succeeded!")
			ps.client.Disconnect()
			ps.cancel()
			// Crucial: give the phone 2s to persist the pairing before connecting.
			time.Sleep(2 * time.Second)

			b.mu.Lock()
			b.auth = ps.client.AuthData
			b.meta.PhoneInfo = data.GetMobile().GetSourceID()
			b.paused = false
			b.manualPause = false
			b.lastActiveAt = time.Now()
			b.saveAuthLocked()
			b.saveMetaLocked()
			b.pair = &pairSession{mode: "qr", step: "done"}
			b.mu.Unlock()

			b.connectExisting()
			return

		case <-ticker.C:
			refreshes++
			if refreshes > 8 {
				ps.client.Disconnect()
				ps.cancel()
				b.mu.Lock()
				if b.pair == ps {
					ps.step = "error"
					ps.errMsg = "QR code timed out — click Generate QR Code to try again"
					ps.qrData = ""
					b.state = "unpaired"
					b.stateMsg = ps.errMsg
				}
				b.mu.Unlock()
				b.broadcast("status")
				return
			}
			newQR, err := ps.client.RefreshPhoneRelay()
			if err != nil {
				b.log.Warn().Err(err).Msg("QR refresh failed")
				continue
			}
			b.mu.Lock()
			if b.pair == ps {
				ps.qrData = newQR
			}
			b.mu.Unlock()
			b.broadcast("status")

		case <-ctx.Done():
			return
		}
	}
}

func (b *Bridge) BotGuardJS() string {
	return libgm.BotGuardExtractJS
}

func (b *Bridge) CurrentQR() string {
	b.mu.RLock()
	defer b.mu.RUnlock()
	if b.pair != nil {
		return b.pair.qrData
	}
	return ""
}

// ParseCookiesInput accepts JSON map, raw Cookie header string, or pasted curl/fetch command.
func ParseCookiesInput(raw string) map[string]string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil
	}
	// 1. Try JSON object {"SID":"...", ...}
	if strings.HasPrefix(raw, "{") {
		var m map[string]string
		if err := json.Unmarshal([]byte(raw), &m); err == nil && len(m) > 0 {
			return m
		}
	}
	// Collapse bash line continuations (\ followed by newline) and unescape '\'' in single-quoted bash strings.
	norm := strings.ReplaceAll(raw, "\\\r\n", " ")
	norm = strings.ReplaceAll(norm, "\\\n", " ")

	// 2. Match single-quoted or double-quoted -b / -H cookie arguments separately so quotes inside values don't break matching.
	cookieLine := ""
	patterns := []string{
		`(?i)-b\s+'((?:[^']|'\\'')+)'`,
		`(?i)-b\s+"([^"]+)"`,
		`(?i)-H\s+'cookie:\s*((?:[^']|'\\'')+)'`,
		`(?i)-H\s+"cookie:\s*([^"]+)"`,
		`(?i)"cookie"\s*:\s*"([^"]+)"`,
		`(?im)^cookie:\s*(.+)$`,
	}
	for _, pat := range patterns {
		re := regexp.MustCompile(pat)
		if m := re.FindStringSubmatch(norm); len(m) > 1 {
			cookieLine = strings.ReplaceAll(m[1], `'\''`, `'`)
			break
		}
	}
	if cookieLine == "" {
		// Fall back to whole input (e.g. user pasted raw "SID=...; HSID=...")
		cookieLine = norm
	}

	out := make(map[string]string)
	for _, part := range strings.Split(cookieLine, ";") {
		part = strings.TrimSpace(part)
		k, v, ok := strings.Cut(part, "=")
		if !ok {
			continue
		}
		k = strings.TrimSpace(k)
		v = strings.TrimSpace(v)
		// Strip trailing quote/backslash artifacts if fallback parsed raw curl
		v = strings.Trim(v, `"' `)
		if k != "" && v != "" && !strings.ContainsAny(k, " \t\r\n:'\"") {
			out[k] = v
		}
	}
	return out
}

func (b *Bridge) StartGooglePair(reqCtx context.Context, rawCookies, botGuardRaw string) (*StatusResp, error) {
	cookies := ParseCookiesInput(rawCookies)
	required := []string{"SID", "HSID", "OSID", "SSID", "APISID", "SAPISID"}
	var missing []string
	for _, k := range required {
		if cookies[k] == "" {
			missing = append(missing, k)
		}
	}
	if len(missing) > 0 {
		foundNames := make([]string, 0, len(cookies))
		for k := range cookies {
			foundNames = append(foundNames, k)
		}
		sort.Strings(foundNames)
		b.log.Warn().Strs("found_cookie_names", foundNames).Strs("missing", missing).Int("input_len", len(rawCookies)).Msg("Cookie parse incomplete")
		return nil, fmt.Errorf("missing Google cookies (%s) — make sure you copied the config request from messages.google.com/web/config while signed in", strings.Join(missing, ", "))
	}

	var bgToken *libgm.BotGuardToken
	if rawBG := strings.TrimSpace(botGuardRaw); rawBG != "" {
		// Accept either the inner JSON or {"botguard_token":"..."} wrapper.
		var wrapper struct {
			BotGuardToken string `json:"botguard_token"`
		}
		if json.Unmarshal([]byte(rawBG), &wrapper) == nil && wrapper.BotGuardToken != "" {
			rawBG = wrapper.BotGuardToken
		}
		var err error
		bgToken, err = libgm.ParseBotGuardToken(rawBG)
		if err != nil {
			return nil, fmt.Errorf("invalid BotGuard token: %w", err)
		}
	}

	b.CancelPair()

	ad := libgm.NewAuthData()
	ad.SetCookies(cookies)
	cli := b.newClient(ad, "libgm-gaia")
	cli.SetEventHandler(func(evt any) {
		b.log.Debug().Type("evt", evt).Msg("Gaia pairing event")
	})

	if err := cli.FetchConfig(reqCtx); err != nil {
		return nil, fmt.Errorf("failed to verify Google cookies: %w", err)
	}
	email := cli.Config.GetDeviceInfo().GetEmail()
	if email == "" {
		return nil, errors.New("cookies aren't signed into a Google account — sign into messages.google.com first")
	}

	b.mu.RLock()
	parentCtx := b.bgCtx
	b.mu.RUnlock()
	if parentCtx == nil {
		parentCtx = context.Background()
	}
	pCtx, pCancel := context.WithCancel(parentCtx)

	emoji, sess, err := cli.StartGaiaPairing(reqCtx, pCtx, bgToken)
	if err != nil {
		pCancel()
		cli.Disconnect()
		if errors.Is(err, events.ErrAttestationRequired) && bgToken == nil {
			ps := &pairSession{
				mode:   "google",
				step:   "botguard",
				errMsg: "Google asked for a quick browser check — run the snippet in your browser console and paste the result below",
			}
			b.mu.Lock()
			b.pair = ps
			b.mu.Unlock()
			st := b.GetStatus()
			return &st, nil
		}
		return nil, friendlyPairErr(err)
	}

	ps := &pairSession{
		mode:     "google",
		client:   cli,
		gaiaSess: sess,
		emoji:    emoji,
		emojiURL: libgm.GetEmojiSVG(emoji),
		step:     "emoji",
		cancel:   pCancel,
	}
	b.mu.Lock()
	b.pair = ps
	b.state = "pairing_emoji"
	b.stateMsg = fmt.Sprintf("Tap %s on your phone to finish pairing", emoji)
	b.lastErr = ""
	b.mu.Unlock()
	b.broadcast("status")

	go b.waitGooglePair(pCtx, ps, email)
	st := b.GetStatus()
	return &st, nil
}

func (b *Bridge) waitGooglePair(ctx context.Context, ps *pairSession, email string) {
	waitCtx, cancel := context.WithTimeout(ctx, 3*time.Minute)
	defer cancel()
	phoneID, err := ps.client.FinishGaiaPairing(waitCtx, ps.gaiaSess)
	ps.cancel()
	ps.client.Disconnect()
	if err != nil {
		msg := friendlyPairErr(err).Error()
		b.log.Warn().Err(err).Msg("Google pairing failed")
		b.mu.Lock()
		if b.pair == ps {
			ps.step = "error"
			ps.errMsg = msg
			b.state = "unpaired"
			b.stateMsg = msg
			b.lastErr = msg
		}
		b.mu.Unlock()
		b.broadcast("status")
		return
	}
	b.log.Info().Str("phone_id", phoneID).Str("email", email).Msg("Google account pairing succeeded!")
	b.mu.Lock()
	b.auth = ps.client.AuthData
	if email != "" {
		b.meta.PhoneInfo = email
	} else {
		b.meta.PhoneInfo = phoneID
	}
	b.paused = false
	b.manualPause = false
	b.lastActiveAt = time.Now()
	b.saveAuthLocked()
	b.saveMetaLocked()
	b.pair = &pairSession{mode: "google", step: "done"}
	b.mu.Unlock()

	b.connectExisting()
}

func friendlyPairErr(err error) error {
	switch {
	case errors.Is(err, libgm.ErrNoDevicesFound):
		return errors.New("no phone found on that Google account — open Google Messages → Device pairing on your phone")
	case errors.Is(err, libgm.ErrPhoneNotFound):
		return errors.New("phone isn't ready for pairing — open Google Messages on your phone and try again")
	case errors.Is(err, libgm.ErrPhoneInactive):
		return errors.New("Google Messages on your phone hasn't checked in recently — open the app on your phone and try again")
	case errors.Is(err, libgm.ErrPairingInitTimeout):
		return errors.New("phone didn't respond in time — keep Google Messages open on your phone and try again")
	case errors.Is(err, libgm.ErrIncorrectEmoji):
		return errors.New("wrong emoji tapped on phone — try again")
	case errors.Is(err, libgm.ErrPairingCancelled):
		return errors.New("pairing cancelled on phone")
	case errors.Is(err, libgm.ErrPairingTimeout):
		return errors.New("pairing timed out — try again")
	case errors.Is(err, events.ErrCallerNoPermission):
		return errors.New("Google didn't allow pairing on this account")
	default:
		return err
	}
}

func (b *Bridge) Unpair(ctx context.Context) error {
	b.CancelPair()
	b.mu.Lock()
	cli := b.client
	b.client = nil
	b.auth = nil
	b.convs = make(map[string]*convRecord)
	b.messages = make(map[string][]*MsgView)
	b.contacts = nil
	b.state = "unpaired"
	b.stateMsg = "Unpaired — click Connect Messages to link your phone"
	b.lastErr = ""
	b.phoneOnline = false
	_ = os.Remove(b.authPath())
	b.mu.Unlock()
	if cli != nil {
		uCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
		_ = cli.Unpair(uCtx)
		cancel()
		cli.Disconnect()
	}
	b.broadcast("status")
	b.broadcast("conversations")
	return nil
}
