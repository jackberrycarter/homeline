package main

type StatusResp struct {
	State          string `json:"state"` // unpaired, pairing_qr, pairing_emoji, paused, connecting, connected, disconnected, reauth_needed
	Message        string `json:"message"`
	Error          string `json:"error,omitempty"`
	PhoneInfo      string `json:"phone_info,omitempty"`
	PhoneOnline    bool   `json:"phone_online"`
	Paused         bool   `json:"paused"`
	ManualPause    bool   `json:"manual_pause,omitempty"`
	UnreadCount    int    `json:"unread_count"`
	TotalConvs     int    `json:"total_convs"`
	HiddenCount    int    `json:"hidden_count"`
	LastSyncMs     int64  `json:"last_sync_ms"`
	PairMode       string `json:"pair_mode,omitempty"`
	PairEmoji      string `json:"pair_emoji,omitempty"`
	PairEmojiURL   string `json:"pair_emoji_url,omitempty"`
	PairHasQR      bool   `json:"pair_has_qr,omitempty"`
	PairStep       string `json:"pair_step,omitempty"`
	BotGuardJS     string `json:"botguard_js,omitempty"`
}

type ParticipantView struct {
	ID              string `json:"id"`
	Name            string `json:"name"`
	FirstName       string `json:"first_name,omitempty"`
	Phone           string `json:"phone,omitempty"`
	FormattedPhone  string `json:"formatted_phone,omitempty"`
	IsMe            bool   `json:"is_me"`
	AvatarColor     string `json:"avatar_color,omitempty"`
}

type ConvView struct {
	ID              string            `json:"id"`
	Name            string            `json:"name"`
	Phone           string            `json:"phone,omitempty"`
	IsGroup         bool              `json:"is_group"`
	IsRCS           bool              `json:"is_rcs"`
	ReadOnly        bool              `json:"read_only"`
	Unread          bool              `json:"unread"`
	Hidden          bool              `json:"hidden"`
	Pinned          bool              `json:"pinned"`
	Snippet         string            `json:"snippet"`
	FromMe          bool              `json:"from_me"`
	SenderName      string            `json:"sender_name,omitempty"`
	TimestampMs     int64             `json:"timestamp_ms"`
	LatestMessageID string            `json:"latest_message_id,omitempty"`
	AvatarColor     string            `json:"avatar_color,omitempty"`
	Participants    []ParticipantView `json:"participants,omitempty"`
}

type MediaView struct {
	MediaID     string `json:"media_id"`
	KeyB64      string `json:"key_b64,omitempty"`
	MimeType    string `json:"mime_type"`
	FileName    string `json:"file_name,omitempty"`
	Width       int64  `json:"width,omitempty"`
	Height      int64  `json:"height,omitempty"`
	IsImage     bool   `json:"is_image"`
	IsVideo     bool   `json:"is_video"`
	IsAudio     bool   `json:"is_audio"`
	URL         string `json:"url"`
}

type ReactionView struct {
	Emoji string `json:"emoji"`
	Count int    `json:"count"`
}

type MsgView struct {
	ID           string         `json:"id"`
	TmpID        string         `json:"tmp_id,omitempty"`
	ConvID       string         `json:"conv_id"`
	SenderID     string         `json:"sender_id,omitempty"`
	SenderName   string         `json:"sender_name,omitempty"`
	FromMe       bool           `json:"from_me"`
	IsSystem     bool           `json:"is_system,omitempty"`
	Text         string         `json:"text"`
	Subject      string         `json:"subject,omitempty"`
	Media        []MediaView    `json:"media,omitempty"`
	Reactions    []ReactionView `json:"reactions,omitempty"`
	TimestampMs  int64          `json:"timestamp_ms"`
	Status       string         `json:"status,omitempty"`
	StatusFailed bool           `json:"status_failed,omitempty"`
}

type ContactView struct {
	Name           string `json:"name"`
	Phone          string `json:"phone"`
	FormattedPhone string `json:"formatted_phone,omitempty"`
	AvatarColor    string `json:"avatar_color,omitempty"`
}
