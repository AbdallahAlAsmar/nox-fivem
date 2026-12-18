//! NOXES for FiveM — Native Rust Studio (Precision Foundry Edition).
//!
//! Redesigned modular shell with:
//! - Deep Ink (#111315) canvas + native Windows dark titlebar
//! - Barlow Condensed + Inter bundled typography ("Worlds in Motion")
//! - Real browser OAuth via `www.noxes.dev/desktop-auth` (fixes `api.noxes.dev/sign-in` 404)
//! - Live Cloud Orchestrator Chat (`POST /api/threads/:threadId/chat`) + offline slash commands

mod icons;
mod storage;
mod theme;
mod views;
mod widgets;

use icons::Icon;
use iced::font::Weight;
use iced::widget::image as img_widget;
use iced::widget::{button, column, container, row, text, Space};
use iced::{
    application, Alignment, Element, Length, Size, Subscription, Task, Theme,
};
use iced::widget::scrollable;
use std::path::{Path, PathBuf};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use std::time::Duration;
use storage::{AssetPreviewCard, LocalServer};

fn main() -> iced::Result {
    let win_icon = iced::window::icon::from_rgba(theme::NOXES_WINDOW_ICON_RGBA.to_vec(), 64, 64).ok();
    application(App::new, App::update, App::view)
        .title("NOXES for FiveM")
        .theme(|_: &App| Theme::Dark)
        .window(iced::window::Settings {
            size: Size::new(1340.0, 780.0),
            min_size: Some(Size::new(1024.0, 620.0)),
            position: iced::window::Position::Centered,
            resizable: true,
            icon: win_icon,
            ..Default::default()
        })
        .font(theme::FONT_INTER)
        .font(theme::FONT_BARLOW_BOLD)
        .default_font(theme::sans(Weight::Normal))
        .subscription(App::subscription)
        .run()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Page {
    Chat,
    Assets,
    Changes,
    Errors,
    Servers,
    Resources,
    Console,
    Players,
    Account,
    Billing,
    Settings,
}

impl Page {
    #[allow(dead_code)]
    fn title(self) -> &'static str {
        match self {
            Self::Chat => "Chat",
            Self::Assets => "3D Studio",
            Self::Changes => "Changes",
            Self::Errors => "Error analysis",
            Self::Servers => "Servers",
            Self::Resources => "Resources",
            Self::Console => "Console",
            Self::Players => "Players",
            Self::Account => "Account",
            Self::Billing => "Billing",
            Self::Settings => "Settings",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ChatRole {
    User,
    Assistant,
    System,
}

#[derive(Debug, Clone)]
pub struct LiveToolStep {
    pub name: String,
    pub detail: String,
    pub done: bool,
    pub ok: bool,
    pub summary: String,
}

#[derive(Debug, Clone)]
pub struct ChatEntry {
    pub role: ChatRole,
    pub sender: String,
    pub body: String,
    pub tools: Vec<String>,
    pub thinking: String,
    pub tool_steps: Vec<LiveToolStep>,
}

impl ChatEntry {
    fn new(role: ChatRole, sender: impl Into<String>, body: impl Into<String>) -> Self {
        Self {
            role,
            sender: sender.into(),
            body: body.into(),
            tools: Vec::new(),
            thinking: String::new(),
            tool_steps: Vec::new(),
        }
    }
}

#[derive(Debug, Clone)]
pub enum Message {
    Navigate(Page),
    InitTheme,
    // Servers
    AddServer,
    FolderPicked(Result<Option<std::path::PathBuf>, String>),
    ScanComplete(u64, Result<LocalServer, String>),
    CancelScan,
    ReloadWorkspace,
    UndoRemove,
    OpenSelectedFolder,
    OpenWorkspaceFolder,
    ResourceQueryChanged(String),
    NameChanged(String),
    ConfirmAdd,
    CancelAdd,
    SelectServer(usize),
    RemoveServer,
    ConfirmRemove,
    CancelRemove,
    Tick,
    // Chat
    ChatDraftChanged(String),
    ChatQuickPrompt(String),
    ChatSend,
    NewChatThread,
    CycleChatModel,
    ToggleEntryThinking(usize),
    ChatStreamEnded(Result<(), noxes_core::ApiError>),
    ChatReplyFinished(Result<(String, String, String, Vec<String>), noxes_core::ApiError>),
    ThreadMessagesLoaded(Result<Vec<noxes_core::ChatMessageDto>, noxes_core::ApiError>),
    ModelsLoaded(Result<noxes_core::ModelsResponse, noxes_core::ApiError>),
    MeLoaded(Result<noxes_core::MeResponse, noxes_core::ApiError>),
    // Verify / Git / Console / Assets
    RunVerifyServer,
    VerifyPrepared(Vec<PathBuf>),
    VerifyStepDone(Option<noxes_core::VerificationReport>),
    RefreshGit,
    InitGitRepo,
    ToggleAdvancedSettings,
    CreateCheckpoint,
    ToggleChangeDiff(String),
    ApplyCloudChange(String),
    CancelCloudChange(String),
    RollbackCloudChange(String),
    CloudChangeActionDone(String, Result<noxes_core::ChangeActionResponse, noxes_core::ApiError>),
    ConsoleLogPathChanged(String),
    TailConsole,
    AssetDirChanged(String),
    RefreshAssets,
    SelectAsset(usize),
    InstallAssetToServer,
    StudioNameChanged(String),
    StudioPromptChanged(String),
    GenerateStudio3D,
    Studio3DFinished(Result<noxes_core::StudioGenerateResponse, noxes_core::ApiError>),
    // Cloud Sync & Account
    StartBrowserSignIn,
    OAuthFinished(Result<String, String>),
    ToggleManualToken,
    ManualTokenChanged(String),
    ApplyManualToken,
    SignOut,
    OpenWebBilling,
    SyncCloudServers,
    CloudServersLoaded(Result<Vec<noxes_core::RemoteServer>, noxes_core::ApiError>),
    CloudLoginSynced(String, Option<String>, Result<Vec<noxes_core::RemoteServer>, noxes_core::ApiError>),
    CloudChangesLoaded(Result<Vec<noxes_core::RemoteChange>, noxes_core::ApiError>),
    ServerScanSynced(Result<noxes_core::ScanServerResponse, noxes_core::ApiError>),
    RefreshPlayers,
    CloudPlayersLoaded(Result<Vec<noxes_core::RemotePlayer>, noxes_core::ApiError>),
    // Settings / WS Agent
    OrchestratorUrlChanged(String),
    WebUrlChanged(String),
    ServerIdChanged(String),
    DeviceIdChanged(String),
    SessionTokenChanged(String),
    SaveAgentConfig,
    AutoPairAgent,
    AutoPairFinished(Result<noxes_core::api::SessionTokenResponse, noxes_core::ApiError>),
    ConnectAgent,
    AgentConnectFinished(Result<(noxes_core::WsAgentHandle, String), String>),
    DisconnectAgent,
}

struct App {
    page: Page,
    servers: Vec<LocalServer>,
    selected: Option<usize>,
    adding: bool,
    scanning: bool,
    scan_id: u64,
    scan_cancel: Option<Arc<AtomicBool>>,
    draft_name: String,
    pending: Option<LocalServer>,
    error: Option<String>,
    load_error: Option<String>,
    confirm_remove: bool,
    removed: Option<(usize, LocalServer)>,
    resource_query: String,
    motion: bool,
    phase: usize,
    capabilities: noxes_core::CapabilityReport,
    // Config & Cloud Auth
    cfg: noxes_core::NoxesConfig,
    expected_oauth_state: Option<String>,
    oauth_signing_in: bool,
    oauth_status: Option<String>,
    manual_token_open: bool,
    manual_token_draft: String,
    cloud_servers: Vec<noxes_core::RemoteServer>,
    cloud_changes: Vec<noxes_core::RemoteChange>,
    cloud_players: Vec<noxes_core::RemotePlayer>,
    // WS Agent
    agent_handle: Option<noxes_core::WsAgentHandle>,
    agent_connecting: bool,
    agent_status_label: String,
    server_id_input: String,
    device_id_input: String,
    session_token_input: String,
    // Chat
    chat_draft: String,
    chat_sending: bool,
    chat_messages: Vec<ChatEntry>,
    expanded_thinking: Option<usize>,
    live_status: String,
    live_thinking: String,
    live_text: String,
    live_tools: Vec<LiveToolStep>,
    chat_stream_rx: Option<
        Arc<std::sync::Mutex<tokio::sync::mpsc::UnboundedReceiver<noxes_core::ChatStreamEvent>>>,
    >,
    chat_models: Vec<noxes_core::ModelOption>,
    active_model: String,
    // Tools
    verify_reports: Vec<noxes_core::VerificationReport>,
    verifying: bool,
    verify_queue: Vec<PathBuf>,
    verify_total: usize,
    verify_current: Option<String>,
    advanced_settings_open: bool,
    git_summary: String,
    git_is_repo: bool,
    git_commits: Vec<String>,
    expanded_change: Option<String>,
    busy_change: Option<String>,
    change_action_status: Option<String>,
    cloud_scan_synced: bool,
    console_log_path: String,
    console_lines: Vec<noxes_core::ConsoleLogEntry>,
    asset_dir_input: String,
    asset_cards: Vec<AssetPreviewCard>,
    selected_asset: Option<usize>,
    install_asset_status: Option<String>,
    studio_gen_name: String,
    studio_gen_prompt: String,
    studio_generating: bool,
    studio_gen_status: Option<String>,
    titlebar_applied: bool,
}

impl App {
    fn new() -> (Self, Task<Message>) {
        let (mut servers, load_error) = match storage::load_servers() {
            Ok(s) => (s, None),
            Err(e) => (Vec::new(), Some(e)),
        };
        // Re-scan stale servers whose resource list only cached bracketed [category] dirs.
        let cancel_init = AtomicBool::new(false);
        let mut updated_srv = false;
        for srv in &mut servers {
            if srv.resources.iter().any(|r| r.starts_with('[') && r.ends_with(']')) {
                if let Ok(fresh) = storage::inspect_server(Path::new(&srv.path), &cancel_init) {
                    srv.resources = fresh.resources;
                    srv.framework = fresh.framework;
                    srv.has_server_cfg = fresh.has_server_cfg;
                    updated_srv = true;
                }
            }
        }
        if updated_srv {
            let _ = storage::save_servers(&servers);
        }

        let selected = (!servers.is_empty()).then_some(0);
        let mut cfg = noxes_core::load_config(&noxes_core::config::default_config_path());
        if let Some(srv) = selected.and_then(|i| servers.get(i)) {
            if cfg.server_directory != srv.path {
                cfg.server_directory = srv.path.clone();
                let _ = noxes_core::save_config(&noxes_core::config::default_config_path(), &cfg);
            }
        }
        let server_id_input = cfg
            .server_id
            .clone()
            .or_else(|| cfg.cloud_server_id.clone())
            .unwrap_or_default();
        let device_id_input = cfg.agent_device_id.clone();
        let session_token_input = cfg.session_token.clone().unwrap_or_default();
        let active_model = cfg
            .chat_model
            .clone()
            .filter(|m| !m.trim().is_empty() && m != "auto/best-coding" && m != "agy/claude-sonnet-4-6" && m != "agy/claude-opus-4-6-thinking")
            .unwrap_or_else(|| "agy/gemini-4-hydrogen-sonar".to_string());
        let console_log_path = selected
            .and_then(|i| servers.get(i))
            .and_then(|s| storage::find_default_console_log(Path::new(&s.path)))
            .unwrap_or_default();
        let default_assets_dir = r"D:\NoxesTools\demo-weed-pack".to_string();
        let asset_cards = storage::scan_asset_previews(Path::new(&default_assets_dir));
        let selected_asset = (!asset_cards.is_empty()).then_some(0);

        let mut startup_tasks = vec![Task::done(Message::InitTheme)];
        if let Some(tok) = cfg.auth_token.clone().filter(|t| !t.trim().is_empty()) {
            let api_base = cfg.orchestrator_url.clone();
            let t_srv = tok.clone();
            let b_srv = api_base.clone();
            startup_tasks.push(Task::perform(
                async move { noxes_core::list_servers(&b_srv, &t_srv).await },
                Message::CloudServersLoaded,
            ));
            let t_mod = tok.clone();
            let b_mod = api_base.clone();
            startup_tasks.push(Task::perform(
                async move { noxes_core::list_models(&b_mod, &t_mod).await },
                Message::ModelsLoaded,
            ));
            if cfg.auth_email.as_deref().is_none_or(|e| e.trim().is_empty()) {
                let t_me = tok.clone();
                let b_me = api_base.clone();
                startup_tasks.push(Task::perform(
                    async move { noxes_core::get_me(&b_me, &t_me).await },
                    Message::MeLoaded,
                ));
            }
            if let Some(thr_id) = cfg.active_thread_id.clone() {
                let t_msg = tok.clone();
                let b_msg = api_base.clone();
                startup_tasks.push(Task::perform(
                    async move { noxes_core::get_thread_messages(&b_msg, &t_msg, &thr_id).await },
                    Message::ThreadMessagesLoaded,
                ));
            }
            if let Some(srv_id) = cfg.cloud_server_id.clone() {
                let t_chg = tok.clone();
                let b_chg = api_base.clone();
                startup_tasks.push(Task::perform(
                    async move { noxes_core::list_changes(&b_chg, &t_chg, &srv_id).await },
                    Message::CloudChangesLoaded,
                ));
            }
        }
        let initial_task = Task::batch(startup_tasks);

        let mut app = Self {
            page: Page::Chat,
            servers,
            selected,
            adding: false,
            scanning: false,
            scan_id: 0,
            scan_cancel: None,
            draft_name: String::new(),
            pending: None,
            error: None,
            load_error,
            confirm_remove: false,
            removed: None,
            resource_query: String::new(),
            motion: storage::system_animations_enabled(),
            phase: 0,
            capabilities: noxes_core::detect_capabilities(),
            cfg,
            expected_oauth_state: None,
            oauth_signing_in: false,
            oauth_status: None,
            manual_token_open: false,
            manual_token_draft: String::new(),
            cloud_servers: Vec::new(),
            cloud_changes: Vec::new(),
            cloud_players: Vec::new(),
            agent_handle: None,
            agent_connecting: false,
            agent_status_label: "Agent offline".to_string(),
            server_id_input,
            device_id_input,
            session_token_input,
            chat_draft: String::new(),
            chat_sending: false,
            chat_messages: Vec::new(),
            expanded_thinking: None,
            live_status: String::new(),
            live_thinking: String::new(),
            live_text: String::new(),
            live_tools: Vec::new(),
            chat_stream_rx: None,
            chat_models: vec![
                noxes_core::ModelOption { id: "agy/gemini-4-hydrogen-sonar".into(), label: "Gemini 4 Hydrogen Sonar".into(), tier: "google".into() },
                noxes_core::ModelOption { id: "agy/gemini-4-hydrogen-high".into(), label: "Gemini 4 Hydrogen High".into(), tier: "google".into() },
                noxes_core::ModelOption { id: "cxa/gpt-5.6-terra-high".into(), label: "GPT 5.6 Terra High".into(), tier: "openai".into() },
                noxes_core::ModelOption { id: "auto/best-coding".into(), label: "Auto · Best Coding".into(), tier: "coding".into() },
                noxes_core::ModelOption { id: "auto/best-fast".into(), label: "Auto · Fast".into(), tier: "fast".into() },
            ],
            active_model,
            verify_reports: Vec::new(),
            verifying: false,
            verify_queue: Vec::new(),
            verify_total: 0,
            verify_current: None,
            advanced_settings_open: false,
            git_summary: "Inspecting local git status…".to_string(),
            git_is_repo: false,
            git_commits: Vec::new(),
            expanded_change: None,
            busy_change: None,
            change_action_status: None,
            cloud_scan_synced: false,
            console_log_path,
            console_lines: Vec::new(),
            asset_dir_input: default_assets_dir,
            asset_cards,
            selected_asset,
            install_asset_status: None,
            studio_gen_name: "prop_noxes_custom".to_string(),
            studio_gen_prompt: String::new(),
            studio_generating: false,
            studio_gen_status: None,
            titlebar_applied: false,
        };
        app.refresh_git_panel();
        (app, initial_task)
    }

    fn is_signed_in(&self) -> bool {
        self.cfg
            .auth_token
            .as_deref()
            .is_some_and(|t| !t.trim().is_empty())
    }

    fn persist_cfg(&self) {
        let _ = noxes_core::save_config(&noxes_core::config::default_config_path(), &self.cfg);
    }

    fn subscription(&self) -> Subscription<Message> {
        if self.chat_sending || (self.motion && self.scanning) {
            iced::time::every(Duration::from_millis(60)).map(|_| Message::Tick)
        } else if self.agent_connecting {
            iced::time::every(Duration::from_secs(1)).map(|_| Message::Tick)
        } else if self.agent_handle.is_some() {
            iced::time::every(Duration::from_secs(3)).map(|_| Message::Tick)
        } else {
            Subscription::none()
        }
    }

    fn update(&mut self, msg: Message) -> Task<Message> {
        if !self.titlebar_applied {
            self.titlebar_applied = theme::apply_dark_titlebar();
        }
        match msg {
            Message::InitTheme => {
                self.titlebar_applied = theme::apply_dark_titlebar();
            }
            Message::Navigate(page) => {
                self.page = page;
                self.error = None;
                if page == Page::Changes {
                    self.refresh_git_panel();
                    if self.is_signed_in() {
                        return self.fetch_cloud_changes_task();
                    }
                }
            }
            Message::ReloadWorkspace => match storage::load_servers() {
                Ok(s) => {
                    self.selected = (!s.is_empty()).then_some(0);
                    self.servers = s;
                    self.load_error = None;
                    self.error = None;
                }
                Err(e) => self.load_error = Some(e),
            },
            Message::ResourceQueryChanged(q) => self.resource_query = q,
            Message::UndoRemove => {
                if let Some((i, srv)) = self.removed.take() {
                    self.servers.insert(i, srv.clone());
                    if let Err(e) = storage::save_servers(&self.servers) {
                        self.servers.remove(i);
                        self.removed = Some((i, srv));
                        self.error = Some(e);
                    } else {
                        self.selected = Some(i);
                    }
                }
            }
            Message::OpenSelectedFolder => {
                if let Some(srv) = self.selected.and_then(|i| self.servers.get(i)) {
                    if let Err(e) = storage::open_in_explorer(Path::new(&srv.path)) {
                        self.error = Some(e);
                    }
                }
            }
            Message::OpenWorkspaceFolder => {
                if let Some(dir) = storage::data_path().parent() {
                    if let Err(e) = storage::open_in_explorer(dir) {
                        self.error = Some(e);
                    }
                }
            }
            Message::CancelScan => {
                if let Some(c) = self.scan_cancel.take() {
                    c.store(true, Ordering::Relaxed);
                }
                self.scan_id = self.scan_id.wrapping_add(1);
                self.scanning = false;
                self.phase = 0;
            }
            Message::AddServer => {
                self.error = None;
                return Task::perform(storage::pick_server_folder_async(), |p| {
                    Message::FolderPicked(Ok(p))
                });
            }
            Message::FolderPicked(res) => match res {
                Ok(Some(path)) => {
                    let scan_id = self.scan_id.wrapping_add(1);
                    let cancel = Arc::new(AtomicBool::new(false));
                    let wc = Arc::clone(&cancel);
                    self.scan_id = scan_id;
                    self.scan_cancel = Some(cancel);
                    self.scanning = true;
                    return Task::perform(
                        async move {
                            tokio::task::spawn_blocking(move || {
                                storage::inspect_server(&path, &wc)
                            })
                            .await
                            .map_err(|_| "Folder scan stopped unexpectedly.".to_string())?
                        },
                        move |r| Message::ScanComplete(scan_id, r),
                    );
                }
                Ok(None) => {}
                Err(e) => self.error = Some(e),
            },
            Message::ScanComplete(id, res) => {
                if id != self.scan_id {
                    return Task::none();
                }
                self.scanning = false;
                self.scan_cancel = None;
                self.phase = 0;
                match res {
                    Ok(srv) => {
                        if self
                            .servers
                            .iter()
                            .any(|s| s.path.eq_ignore_ascii_case(&srv.path))
                        {
                            self.error = Some("That folder is already in your server list.".into());
                        } else {
                            self.draft_name = srv.name.clone();
                            self.pending = Some(srv);
                            self.adding = true;
                        }
                    }
                    Err(e) => self.error = Some(e),
                }
            }
            Message::NameChanged(s) => self.draft_name = s,
            Message::ConfirmAdd => {
                let name = self.draft_name.trim().to_string();
                if name.is_empty() {
                    self.error = Some("Enter a display name for this server.".into());
                } else if let Some(mut srv) = self.pending.take() {
                    srv.name = name;
                    self.servers.push(srv);
                    self.selected = Some(self.servers.len() - 1);
                    self.adding = false;
                    self.draft_name.clear();
                    if let Err(e) = storage::save_servers(&self.servers) {
                        self.servers.pop();
                        self.selected = (!self.servers.is_empty()).then_some(self.servers.len() - 1);
                        self.error = Some(e);
                    }
                }
            }
            Message::CancelAdd => {
                self.adding = false;
                self.pending = None;
                self.error = None;
            }
            Message::SelectServer(i) => {
                if i < self.servers.len() {
                    self.selected = Some(i);
                    let path = self.servers[i].path.clone();
                    self.cfg.server_directory = path.clone();
                    self.persist_cfg();
                    if self.console_log_path.trim().is_empty() {
                        if let Some(found) = storage::find_default_console_log(Path::new(&path)) {
                            self.console_log_path = found;
                        }
                    }
                    self.refresh_git_panel();
                }
            }
            Message::RemoveServer => self.confirm_remove = true,
            Message::ConfirmRemove => {
                if let Some(i) = self.selected.filter(|i| *i < self.servers.len()) {
                    let rem = self.servers.remove(i);
                    self.selected = if self.servers.is_empty() {
                        None
                    } else {
                        Some(i.min(self.servers.len() - 1))
                    };
                    if let Err(e) = storage::save_servers(&self.servers) {
                        self.servers.insert(i, rem);
                        self.selected = Some(i);
                        self.error = Some(e);
                    } else {
                        self.removed = Some((i, rem));
                    }
                }
                self.confirm_remove = false;
            }
            Message::CancelRemove => self.confirm_remove = false,
            Message::Tick => {
                self.phase = (self.phase + 1) % 100;
                if self.chat_sending {
                    if let Some(task) = self.drain_chat_stream() {
                        return task;
                    }
                }
                if let Some(handle) = &self.agent_handle {
                    let (st, label) = handle.status_snapshot();
                    self.agent_status_label = label;
                    self.agent_connecting = st == noxes_core::AgentStatus::Connecting;
                    if st == noxes_core::AgentStatus::Connected && !self.cloud_scan_synced {
                        self.cloud_scan_synced = true;
                        if let (Some(tok), Some(srv_id)) = (self.cfg.auth_token.clone(), self.active_cloud_server_id()) {
                            let base = self.cfg.orchestrator_url.clone();
                            return Task::perform(
                                async move { noxes_core::scan_server(&base, &tok, &srv_id).await },
                                Message::ServerScanSynced,
                            );
                        }
                    }
                }
            }

            // --- Chat (real Cloud Orchestrator + offline slash commands) ---
            Message::ChatDraftChanged(s) => self.chat_draft = s,
            Message::ChatQuickPrompt(prompt) => {
                self.chat_draft = prompt;
                return self.update(Message::ChatSend);
            }
            Message::NewChatThread => {
                self.chat_messages.clear();
                self.expanded_thinking = None;
                self.cfg.active_thread_id = None;
                self.persist_cfg();
            }
            Message::ToggleEntryThinking(idx) => {
                if self.expanded_thinking == Some(idx) {
                    self.expanded_thinking = None;
                } else {
                    self.expanded_thinking = Some(idx);
                }
            }
            Message::ChatStreamEnded(res) => {
                if let Some(task) = self.drain_chat_stream() {
                    if !self.chat_sending {
                        return task;
                    }
                }
                if self.chat_sending {
                    self.chat_sending = false;
                    self.chat_stream_rx = None;
                    match res {
                        Ok(()) => {
                            if !self.live_text.trim().is_empty() || !self.live_tools.is_empty() {
                                let tools: Vec<String> = self.live_tools.iter().map(|t| t.name.clone()).collect();
                                let body = if self.live_text.trim().is_empty() {
                                    "Stream completed.".into()
                                } else {
                                    std::mem::take(&mut self.live_text)
                                };
                                self.chat_messages.push(ChatEntry {
                                    role: ChatRole::Assistant,
                                    sender: "NOXES Cloud".into(),
                                    body,
                                    tools,
                                    thinking: std::mem::take(&mut self.live_thinking),
                                    tool_steps: std::mem::take(&mut self.live_tools),
                                });
                            }
                        }
                        Err(e) => {
                            if e.is_unauthorized() {
                                self.cfg.auth_token = None;
                                self.persist_cfg();
                                self.oauth_status = Some(e.message.clone());
                            }
                            self.chat_messages.push(ChatEntry::new(
                                ChatRole::System,
                                "Cloud error",
                                e.message,
                            ));
                        }
                    }
                    self.live_status.clear();
                    self.live_thinking.clear();
                    self.live_text.clear();
                    self.live_tools.clear();
                }
            }
            Message::CycleChatModel => {
                if !self.chat_models.is_empty() {
                    let cur = self
                        .chat_models
                        .iter()
                        .position(|m| m.id == self.active_model)
                        .unwrap_or(0);
                    let next = (cur + 1) % self.chat_models.len();
                    self.active_model = self.chat_models[next].id.clone();
                    self.cfg.chat_model = Some(self.active_model.clone());
                    self.persist_cfg();
                }
            }
            Message::ModelsLoaded(Ok(resp)) => {
                if !resp.models.is_empty() {
                    self.chat_models = resp.models;
                }
                if self.cfg.chat_model.is_none() && !resp.default_model.trim().is_empty() {
                    self.active_model = resp.default_model;
                }
            }
            Message::ModelsLoaded(Err(_)) => {}
            Message::MeLoaded(Ok(me)) => {
                if let Some(email) = me.email.filter(|e| !e.trim().is_empty()) {
                    self.cfg.auth_email = Some(email);
                    self.persist_cfg();
                }
            }
            Message::MeLoaded(Err(_)) => {}
            Message::ThreadMessagesLoaded(Ok(dtos)) => {
                if self.chat_messages.is_empty() {
                    self.chat_messages = dtos
                        .into_iter()
                        .filter(|m| m.role == "user" || m.role == "assistant")
                        .filter(|m| !m.content.trim().is_empty())
                        .map(|m| {
                            if m.role == "user" {
                                ChatEntry::new(ChatRole::User, "You", m.content)
                            } else {
                                ChatEntry::new(ChatRole::Assistant, "NOXES Cloud", m.content)
                            }
                        })
                        .collect();
                }
            }
            Message::ThreadMessagesLoaded(Err(_)) => {}
            Message::ChatSend => {
                if self.chat_sending {
                    return Task::none();
                }
                let prompt = self.chat_draft.trim().to_string();
                if prompt.is_empty() {
                    return Task::none();
                }
                self.chat_draft.clear();

                // Local instant slash commands
                if prompt == "/clear" {
                    self.chat_messages.clear();
                    return Task::none();
                }
                self.chat_messages.push(ChatEntry::new(
                    ChatRole::User,
                    "You",
                    prompt.clone(),
                ));

                match prompt.as_str() {
                    "/caps" => {
                        let avail: Vec<&str> = self
                            .capabilities
                            .tools
                            .iter()
                            .filter(|t| t.available)
                            .map(|t| t.id.as_str())
                            .collect();
                        self.chat_messages.push(ChatEntry::new(
                            ChatRole::Assistant,
                            "NOXES Local",
                            format!(
                                "Detected local tools: {}. Cloud-first mode active.",
                                if avail.is_empty() {
                                    "none".into()
                                } else {
                                    avail.join(", ")
                                }
                            ),
                        ));
                        return Task::none();
                    }
                    "/verify" => {
                        self.verify_reports = self.run_selected_verify();
                        let errs: usize = self
                            .verify_reports
                            .iter()
                            .flat_map(|r| &r.diagnostics)
                            .filter(|d| d.severity == noxes_core::Severity::Error)
                            .count();
                        self.chat_messages.push(ChatEntry::new(
                            ChatRole::Assistant,
                            "NOXES Local",
                            format!(
                                "Verified {} local resource(s): {errs} error(s). Open Error analysis for full diagnostics.",
                                self.verify_reports.len()
                            ),
                        ));
                        return Task::none();
                    }
                    "/assets" => {
                        self.asset_cards =
                            storage::scan_asset_previews(Path::new(&self.asset_dir_input));
                        self.selected_asset = (!self.asset_cards.is_empty()).then_some(0);
                        self.chat_messages.push(ChatEntry::new(
                            ChatRole::Assistant,
                            "NOXES Local",
                            format!(
                                "Loaded {} preview asset(s) from {}. Open 3D Studio to inspect them.",
                                self.asset_cards.len(),
                                self.asset_dir_input
                            ),
                        ));
                        return Task::none();
                    }
                    "/help" => {
                        self.chat_messages.push(ChatEntry::new(
                            ChatRole::Assistant,
                            "NOXES Local",
                            "Local commands: /caps, /verify, /assets, /clear, /help. Any other prompt streams to Noxes Cloud once signed in under Account.",
                        ));
                        return Task::none();
                    }
                    _ => {}
                }

                let Some(token) = self
                    .cfg
                    .auth_token
                    .clone()
                    .filter(|t| !t.trim().is_empty())
                else {
                    self.chat_messages.push(ChatEntry::new(
                        ChatRole::System,
                        "Auth required",
                        "Sign in under Account to send prompts to Noxes Cloud (offline commands: /caps, /verify, /assets, /help).",
                    ));
                    return Task::none();
                };

                let base_url = self.cfg.orchestrator_url.clone();
                let existing_server_id = self.cfg.cloud_server_id.clone().or_else(|| {
                    (!self.server_id_input.trim().is_empty())
                        .then(|| self.server_id_input.trim().to_string())
                });
                let existing_thread_id = self.cfg.active_thread_id.clone();
                let local_name = self
                    .selected
                    .and_then(|i| self.servers.get(i))
                    .map(|s| s.name.clone())
                    .unwrap_or_else(|| "NOXES Studio Workspace".into());

                let local_dir = self
                    .selected
                    .and_then(|i| self.servers.get(i))
                    .map(|s| s.path.clone());
                let mut wire_prompt = prompt.clone();
                let lower = prompt.to_lowercase();
                if !self.verify_reports.is_empty()
                    && (lower.contains("error") || lower.contains("fix") || lower.contains("verify"))
                {
                    let srv_prefix = local_dir
                        .as_deref()
                        .unwrap_or("")
                        .replace('\\', "/")
                        .trim_end_matches('/')
                        .to_string();
                    let mut error_lines = Vec::new();
                    let mut warn_lines = Vec::new();
                    for rep in &self.verify_reports {
                        let rel_res = rep
                            .resource_path
                            .replace('\\', "/");
                        let rel_res = rel_res
                            .strip_prefix(&srv_prefix)
                            .map(|s| s.trim_start_matches('/'))
                            .unwrap_or(&rel_res)
                            .to_string();
                        for d in &rep.diagnostics {
                            let sev = match d.severity {
                                noxes_core::Severity::Error => "ERROR",
                                noxes_core::Severity::Warning => "WARN",
                                noxes_core::Severity::Info => continue,
                            };
                            let loc = match d.line {
                                Some(ln) => format!("{}:{}", d.file, ln),
                                None => d.file.clone(),
                            };
                            let entry = format!(
                                "- [{sev}] {rel_res}/{loc} [{tool}] ({rule}): {msg}",
                                tool = d.tool,
                                rule = d.rule,
                                msg = d.message
                            );
                            if d.severity == noxes_core::Severity::Error {
                                error_lines.push(entry);
                            } else if warn_lines.len() < 10 {
                                warn_lines.push(entry);
                            }
                        }
                    }
                    let include_warnings = lower.contains("warn")
                        || lower.contains("resmon")
                        || lower.contains("perf");
                    let mut diag_lines: Vec<String> = error_lines.into_iter().take(15).collect();
                    if include_warnings {
                        for w in warn_lines {
                            if diag_lines.len() >= 20 {
                                break;
                            }
                            diag_lines.push(w);
                        }
                    }
                    if !diag_lines.is_empty() {
                        wire_prompt.push_str("\n\n[Local Error Analysis Diagnostics (use exact relative paths below)]\n");
                        wire_prompt.push_str(&diag_lines.join("\n"));
                    }
                }

                let selected_model = self.active_model.clone();
                let (tx, rx) = tokio::sync::mpsc::unbounded_channel();
                self.chat_stream_rx = Some(Arc::new(std::sync::Mutex::new(rx)));
                self.live_status = "Connecting to Noxes Cloud…".to_string();
                self.live_thinking.clear();
                self.live_text.clear();
                self.live_tools.clear();
                self.chat_sending = true;
                return Task::perform(
                    async move {
                        let srv_id = match existing_server_id {
                            Some(id) => id,
                            None => {
                                let list = noxes_core::list_servers(&base_url, &token).await?;
                                if let Some(first) = list.first() {
                                    first.id.clone()
                                } else {
                                    let created = noxes_core::create_server(
                                        &base_url,
                                        &token,
                                        &local_name,
                                        local_dir.as_deref(),
                                    )
                                    .await?;
                                    created.server.id
                                }
                            }
                        };
                        let thr_id = match existing_thread_id {
                            Some(id) => id,
                            None => {
                                let title: String = prompt.chars().take(60).collect();
                                let thr = noxes_core::create_thread(
                                    &base_url,
                                    &token,
                                    &srv_id,
                                    Some(&title),
                                )
                                .await?;
                                thr.id
                            }
                        };
                        let _ = tx.send(noxes_core::ChatStreamEvent::Resolved {
                            server_id: srv_id,
                            thread_id: thr_id.clone(),
                        });
                        noxes_core::stream_chat_message(
                            &base_url,
                            &token,
                            &thr_id,
                            &wire_prompt,
                            Some(&selected_model),
                            &tx,
                        )
                        .await
                    },
                    Message::ChatStreamEnded,
                );
            }
            Message::ChatReplyFinished(res) => {
                self.chat_sending = false;
                match res {
                    Ok((srv_id, thr_id, text_reply, tools_used)) => {
                        self.cfg.cloud_server_id = Some(srv_id.clone());
                        self.cfg.active_thread_id = Some(thr_id);
                        if self.server_id_input.trim().is_empty() {
                            self.server_id_input = srv_id.clone();
                        }
                        self.persist_cfg();
                        let had_changes = tools_used
                            .iter()
                            .any(|t| t == "propose_remote_write" || t == "propose_file_change");
                        self.chat_messages.push(ChatEntry {
                            role: ChatRole::Assistant,
                            sender: "NOXES Cloud".into(),
                            body: text_reply,
                            tools: tools_used,
                            thinking: String::new(),
                            tool_steps: Vec::new(),
                        });
                        if had_changes {
                            if let Some(tok) = self.cfg.auth_token.clone() {
                                let base = self.cfg.orchestrator_url.clone();
                                return Task::perform(
                                    async move { noxes_core::list_changes(&base, &tok, &srv_id).await },
                                    Message::CloudChangesLoaded,
                                );
                            }
                        }
                    }
                    Err(e) => {
                        if e.is_unauthorized() {
                            self.cfg.auth_token = None;
                            self.persist_cfg();
                            self.oauth_status = Some(e.message.clone());
                        }
                        self.chat_messages.push(ChatEntry::new(
                            ChatRole::System,
                            "Cloud error",
                            e.message,
                        ));
                    }
                }
            }

            // --- Local Tools ---
            Message::RunVerifyServer => {
                if self.verifying {
                    return Task::none();
                }
                let Some(srv) = self.selected.and_then(|i| self.servers.get(i)) else {
                    return Task::none();
                };
                let srv_path = srv.path.clone();
                self.verifying = true;
                self.verify_reports.clear();
                self.verify_queue.clear();
                self.verify_total = 0;
                self.verify_current = None;
                return Task::perform(
                    async move {
                        tokio::task::spawn_blocking(move || scan_verify_paths(&srv_path))
                            .await
                            .unwrap_or_default()
                    },
                    Message::VerifyPrepared,
                );
            }
            Message::VerifyPrepared(paths) => {
                if paths.is_empty() {
                    self.verifying = false;
                    self.verify_current = None;
                    return Task::none();
                }
                self.verify_total = paths.len();
                self.verify_queue = paths;
                let next = self.verify_queue.remove(0);
                self.verify_current = next
                    .file_name()
                    .and_then(|s| s.to_str())
                    .map(|s| s.to_string());
                return Task::perform(
                    async move {
                        tokio::task::spawn_blocking(move || noxes_core::verify_resource(&next))
                            .await
                            .ok()
                    },
                    Message::VerifyStepDone,
                );
            }
            Message::VerifyStepDone(report) => {
                if let Some(r) = report {
                    self.verify_reports.push(r);
                }
                if self.verify_queue.is_empty() {
                    self.verifying = false;
                    self.verify_current = None;
                    return Task::none();
                }
                let next = self.verify_queue.remove(0);
                self.verify_current = next
                    .file_name()
                    .and_then(|s| s.to_str())
                    .map(|s| s.to_string());
                return Task::perform(
                    async move {
                        tokio::task::spawn_blocking(move || noxes_core::verify_resource(&next))
                            .await
                            .ok()
                    },
                    Message::VerifyStepDone,
                );
            }
            Message::ToggleAdvancedSettings => {
                self.advanced_settings_open = !self.advanced_settings_open;
            }
            Message::RefreshGit => {
                self.refresh_git_panel();
                self.change_action_status = None;
                if self.is_signed_in() {
                    return self.fetch_cloud_changes_task();
                }
            }
            Message::InitGitRepo => {
                if let Some(srv) = self.selected.and_then(|i| self.servers.get(i)) {
                    match noxes_core::init_git_repo(Path::new(&srv.path)) {
                        Ok(cp) => {
                            self.change_action_status = Some(format!(
                                "Initialized Git on {} with initial commit {}",
                                srv.name,
                                &cp.sha[..cp.sha.len().min(10)]
                            ));
                            self.refresh_git_panel();
                        }
                        Err(e) => self.change_action_status = Some(format!("Git init failed: {e}")),
                    }
                }
            }
            Message::CreateCheckpoint => {
                if let Some(srv) = self.selected.and_then(|i| self.servers.get(i)) {
                    match noxes_core::create_checkpoint(Path::new(&srv.path), "desktop-manual", None) {
                        Ok(cp) => {
                            self.change_action_status = Some(format!(
                                "Created checkpoint {} on {}",
                                &cp.sha[..cp.sha.len().min(10)],
                                cp.branch
                            ));
                            self.refresh_git_panel();
                        }
                        Err(e) => self.change_action_status = Some(format!("Checkpoint failed: {e}")),
                    }
                }
            }
            Message::ToggleChangeDiff(id) => {
                if self.expanded_change.as_deref() == Some(id.as_str()) {
                    self.expanded_change = None;
                } else {
                    self.expanded_change = Some(id);
                }
            }
            Message::ApplyCloudChange(id) => {
                let Some(tok) = self.cfg.auth_token.clone() else {
                    self.change_action_status = Some("Sign in under Account first.".into());
                    return Task::none();
                };
                self.busy_change = Some(id.clone());
                self.change_action_status = Some(format!("Creating git checkpoint & applying {id}…"));
                let base = self.cfg.orchestrator_url.clone();
                return Task::perform(
                    async move { noxes_core::apply_change(&base, &tok, &id).await },
                    |r| Message::CloudChangeActionDone("Apply".into(), r),
                );
            }
            Message::CancelCloudChange(id) => {
                let Some(tok) = self.cfg.auth_token.clone() else {
                    return Task::none();
                };
                self.busy_change = Some(id.clone());
                let base = self.cfg.orchestrator_url.clone();
                return Task::perform(
                    async move { noxes_core::cancel_change(&base, &tok, &id).await },
                    |r| Message::CloudChangeActionDone("Reject".into(), r),
                );
            }
            Message::RollbackCloudChange(id) => {
                let Some(tok) = self.cfg.auth_token.clone() else {
                    return Task::none();
                };
                self.busy_change = Some(id.clone());
                self.change_action_status = Some(format!("Rolling back {id} to git checkpoint…"));
                let base = self.cfg.orchestrator_url.clone();
                return Task::perform(
                    async move { noxes_core::rollback_change(&base, &tok, &id).await },
                    |r| Message::CloudChangeActionDone("Rollback".into(), r),
                );
            }
            Message::CloudChangeActionDone(action, res) => {
                self.busy_change = None;
                match res {
                    Ok(r) => {
                        self.change_action_status = Some(
                            r.message
                                .unwrap_or_else(|| format!("{action} succeeded ({})", r.status)),
                        );
                        self.refresh_git_panel();
                        return self.fetch_cloud_changes_task();
                    }
                    Err(e) => {
                        self.change_action_status = Some(format!("{action} failed: {}", e.message));
                        return self.fetch_cloud_changes_task();
                    }
                }
            }
            Message::ConsoleLogPathChanged(s) => self.console_log_path = s,
            Message::TailConsole => {
                match noxes_core::tail_console_log(Path::new(self.console_log_path.trim()), 80) {
                    Ok(lines) => {
                        self.console_lines = lines;
                        self.error = None;
                    }
                    Err(e) => self.error = Some(e),
                }
            }
            Message::AssetDirChanged(s) => self.asset_dir_input = s,
            Message::RefreshAssets => {
                self.asset_cards =
                    storage::scan_asset_previews(Path::new(self.asset_dir_input.trim()));
                self.selected_asset = (!self.asset_cards.is_empty()).then_some(0);
                self.install_asset_status = None;
            }
            Message::SelectAsset(i) => {
                if i < self.asset_cards.len() {
                    self.selected_asset = Some(i);
                    self.install_asset_status = None;
                }
            }
            Message::InstallAssetToServer => {
                let Some(card) = self.selected_asset.and_then(|i| self.asset_cards.get(i)) else {
                    return Task::none();
                };
                let Some(srv) = self.selected.and_then(|i| self.servers.get(i)) else {
                    self.install_asset_status = Some("Select a FiveM server under Servers first.".into());
                    return Task::none();
                };
                match storage::install_asset_to_fivem(
                    Path::new(self.asset_dir_input.trim()),
                    card,
                    Path::new(&srv.path),
                ) {
                    Ok(msg) => {
                        self.install_asset_status = Some(msg);
                    }
                    Err(err) => {
                        self.install_asset_status = Some(err);
                    }
                }
            }
            Message::StudioNameChanged(s) => self.studio_gen_name = s,
            Message::StudioPromptChanged(s) => self.studio_gen_prompt = s,
            Message::GenerateStudio3D => {
                if self.studio_generating || self.studio_gen_prompt.trim().is_empty() {
                    return Task::none();
                }
                let Some(tok) = self.cfg.auth_token.clone() else {
                    self.studio_gen_status = Some("Sign in under Account first.".into());
                    return Task::none();
                };
                self.studio_generating = true;
                self.studio_gen_status = Some("Generating 3D prop via Noxes Cloud…".into());
                let base = self.cfg.orchestrator_url.clone();
                let name = if self.studio_gen_name.trim().is_empty() {
                    "prop_noxes_custom".to_string()
                } else {
                    self.studio_gen_name.trim().to_string()
                };
                let prompt = self.studio_gen_prompt.trim().to_string();
                return Task::perform(
                    async move { noxes_core::generate_studio_3d(&base, &tok, &name, &prompt, None).await },
                    Message::Studio3DFinished,
                );
            }
            Message::Studio3DFinished(res) => {
                self.studio_generating = false;
                match res {
                    Ok(gen) => {
                        let out_dir = PathBuf::from(self.asset_dir_input.trim());
                        match storage::save_generated_studio_asset(&out_dir, &gen) {
                            Ok(note) => {
                                self.studio_gen_status = Some(note);
                                self.asset_cards = storage::scan_asset_previews(&out_dir);
                                self.selected_asset = self
                                    .asset_cards
                                    .iter()
                                    .position(|c| c.name == gen.asset_name)
                                    .or_else(|| (!self.asset_cards.is_empty()).then_some(0));
                            }
                            Err(e) => self.studio_gen_status = Some(e),
                        }
                    }
                    Err(e) => self.studio_gen_status = Some(e.message),
                }
            }

            // --- OAuth (fixed: points at web_url/desktop-auth, never api.noxes.dev/sign-in!) ---
            Message::StartBrowserSignIn => {
                let state = uuid::Uuid::new_v4().simple().to_string();
                let web_url = self.cfg.web_url.clone();
                match noxes_core::build_desktop_auth_url(
                    &web_url,
                    noxes_core::DEFAULT_OAUTH_PORT,
                    &state,
                ) {
                    Ok(url) => {
                        if let Err(e) = noxes_core::open_system_browser(&url) {
                            self.oauth_status = Some(e);
                        } else {
                            self.expected_oauth_state = Some(state);
                            self.oauth_signing_in = true;
                            self.oauth_status = Some(format!(
                                "Browser opened ({web_url}/desktop-auth). Waiting on 127.0.0.1:18234…"
                            ));
                            return Task::perform(
                                noxes_core::await_oauth_callback(
                                    noxes_core::DEFAULT_OAUTH_PORT,
                                    Duration::from_secs(180),
                                ),
                                Message::OAuthFinished,
                            );
                        }
                    }
                    Err(e) => self.oauth_status = Some(e),
                }
            }
            Message::OAuthFinished(res) => {
                self.oauth_signing_in = false;
                let expected_state = self.expected_oauth_state.take();
                match res {
                    Ok(callback_url) => {
                        if let Some(expected) = expected_state {
                            let got = noxes_core::extract_query_param(&callback_url, "state");
                            if got.as_deref() != Some(expected.as_str()) {
                                self.oauth_status =
                                    Some("Rejected sign-in callback due to mismatched state nonce.".into());
                                return Task::none();
                            }
                        }
                        if let Some(tok) = noxes_core::extract_query_param(&callback_url, "token")
                            .or_else(|| noxes_core::extract_query_param(&callback_url, "session"))
                        {
                            let email = noxes_core::extract_query_param(&callback_url, "email");
                            self.cfg.auth_token = Some(tok.clone());
                            self.cfg.auth_email = email.clone();
                            self.persist_cfg();
                            self.oauth_status = Some(
                                email
                                    .map(|e| format!("Signed in as {e}."))
                                    .unwrap_or_else(|| "Signed in via browser.".into()),
                            );
                            let base = self.cfg.orchestrator_url.clone();
                            return Task::perform(
                                async move {
                                    let (long_tok, email) = match noxes_core::exchange_desktop_token(&base, &tok).await {
                                        Ok((t, e)) => (t, e),
                                        Err(_) => (tok, None),
                                    };
                                    let srvs = noxes_core::list_servers(&base, &long_tok).await;
                                    (long_tok, email, srvs)
                                },
                                |(t, e, r)| Message::CloudLoginSynced(t, e, r),
                            );
                        } else {
                            self.oauth_status = Some(
                                "Callback received without a token. If www.noxes.dev/desktop-auth is not deployed yet, use Paste Clerk token below.".into(),
                            );
                        }
                    }
                    Err(e) => self.oauth_status = Some(e),
                }
            }
            Message::ToggleManualToken => self.manual_token_open = !self.manual_token_open,
            Message::ManualTokenChanged(s) => self.manual_token_draft = s,
            Message::ApplyManualToken => {
                let tok = self.manual_token_draft.trim().to_string();
                if tok.is_empty() {
                    self.oauth_status = Some("Paste a non-empty Clerk session JWT first.".into());
                    return Task::none();
                }
                self.cfg.auth_token = Some(tok.clone());
                self.manual_token_draft.clear();
                self.manual_token_open = false;
                self.persist_cfg();
                self.oauth_status = Some("Token saved. Verifying against Noxes Cloud…".into());
                let base = self.cfg.orchestrator_url.clone();
                return Task::perform(
                    async move {
                        let (long_tok, email) = match noxes_core::exchange_desktop_token(&base, &tok).await {
                            Ok((t, e)) => (t, e),
                            Err(_) => (tok, None),
                        };
                        let srvs = noxes_core::list_servers(&base, &long_tok).await;
                        (long_tok, email, srvs)
                    },
                    |(t, e, r)| Message::CloudLoginSynced(t, e, r),
                );
            }
            Message::SignOut => {
                self.cfg.auth_token = None;
                self.cfg.auth_email = None;
                self.cfg.active_thread_id = None;
                self.cloud_servers.clear();
                self.cloud_changes.clear();
                self.cloud_players.clear();
                self.persist_cfg();
                self.oauth_status = Some("Signed out.".into());
            }
            Message::OpenWebBilling => {
                let url = format!("{}/dashboard/billing", self.cfg.web_url.trim_end_matches('/'));
                let _ = noxes_core::open_system_browser(&url);
            }
            Message::SyncCloudServers => {
                if let Some(tok) = self.cfg.auth_token.clone() {
                    let base = self.cfg.orchestrator_url.clone();
                    return Task::perform(
                        async move { noxes_core::list_servers(&base, &tok).await },
                        Message::CloudServersLoaded,
                    );
                }
            }
            Message::CloudLoginSynced(long_tok, email, res) => {
                self.cfg.auth_token = Some(long_tok);
                if email.is_some() {
                    self.cfg.auth_email = email;
                }
                self.persist_cfg();
                return self.update(Message::CloudServersLoaded(res));
            }
            Message::CloudServersLoaded(res) => match res {
                Ok(list) => {
                    if self.cfg.cloud_server_id.is_none() {
                        if let Some(first) = list.first() {
                            self.cfg.cloud_server_id = Some(first.id.clone());
                            if self.server_id_input.trim().is_empty() {
                                self.server_id_input = first.id.clone();
                            }
                            self.persist_cfg();
                        }
                    }
                    self.oauth_status = Some(format!(
                        "Connected to Noxes Cloud ({} server(s) synced).",
                        list.len()
                    ));
                    self.cloud_servers = list;
                    if self.agent_handle.is_none() && !self.agent_connecting && self.selected.is_some() {
                        if !self.session_token_input.trim().is_empty() {
                            return self.update(Message::ConnectAgent);
                        }
                        return self.update(Message::AutoPairAgent);
                    }
                }
                Err(e) => {
                    if e.is_unauthorized() {
                        self.cfg.auth_token = None;
                        self.persist_cfg();
                    }
                    self.oauth_status = Some(e.message);
                }
            },
            Message::CloudChangesLoaded(res) => match res {
                Ok(list) => {
                    self.cloud_changes = list;
                }
                Err(e) => {
                    self.change_action_status = Some(format!("Could not load cloud changes: {}", e.message));
                }
            }
            Message::ServerScanSynced(_) => {}
            Message::RefreshPlayers => {
                if let (Some(tok), Some(srv_id)) = (
                    self.cfg.auth_token.clone(),
                    self.cfg.cloud_server_id.clone().or_else(|| {
                        (!self.server_id_input.trim().is_empty())
                            .then(|| self.server_id_input.trim().to_string())
                    }),
                ) {
                    let base = self.cfg.orchestrator_url.clone();
                    return Task::perform(
                        async move { noxes_core::list_players(&base, &tok, &srv_id).await },
                        Message::CloudPlayersLoaded,
                    );
                }
            }
            Message::CloudPlayersLoaded(res) => match res {
                Ok(list) => self.cloud_players = list,
                Err(e) => self.error = Some(e.message),
            },

            // --- Settings & Live WS Agent ---
            Message::OrchestratorUrlChanged(s) => self.cfg.orchestrator_url = s,
            Message::WebUrlChanged(s) => self.cfg.web_url = s,
            Message::ServerIdChanged(s) => self.server_id_input = s,
            Message::DeviceIdChanged(s) => self.device_id_input = s,
            Message::SessionTokenChanged(s) => self.session_token_input = s,
            Message::SaveAgentConfig => {
                self.cfg.server_id = (!self.server_id_input.trim().is_empty())
                    .then(|| self.server_id_input.trim().to_string());
                self.cfg.agent_device_id = self.device_id_input.trim().to_string();
                self.cfg.session_token = (!self.session_token_input.trim().is_empty())
                    .then(|| self.session_token_input.trim().to_string());
                self.cfg.session_token_server_id = self.cfg.server_id.clone();
                if let Some(srv) = self.selected.and_then(|i| self.servers.get(i)) {
                    self.cfg.server_directory = srv.path.clone();
                }
                match noxes_core::save_config(
                    &noxes_core::config::default_config_path(),
                    &self.cfg,
                ) {
                    Ok(()) => {
                        self.error = None;
                        if self.agent_handle.is_none() {
                            self.agent_status_label = "Config saved".into();
                        }
                    }
                    Err(e) => self.error = Some(e),
                }
            }
            Message::AutoPairAgent => {
                let Some(tok) = self.cfg.auth_token.clone() else {
                    self.error = Some("Sign in under Account first to auto-pair.".into());
                    return Task::none();
                };
                let srv_id = if !self.server_id_input.trim().is_empty() {
                    self.server_id_input.trim().to_string()
                } else if let Some(id) = self.cfg.cloud_server_id.clone() {
                    id
                } else {
                    self.error = Some("No Cloud Server ID found yet. Sync account first.".into());
                    return Task::none();
                };
                let base = self.cfg.orchestrator_url.clone();
                return Task::perform(
                    async move { noxes_core::mint_session_token(&base, &tok, &srv_id).await },
                    Message::AutoPairFinished,
                );
            }
            Message::AutoPairFinished(res) => match res {
                Ok(pair) => {
                    self.server_id_input = pair.server_id.clone();
                    self.device_id_input = pair.agent_device_id.clone();
                    self.session_token_input = pair.session_token.clone();
                    self.cfg.server_id = Some(pair.server_id.clone());
                    self.cfg.agent_device_id = pair.agent_device_id;
                    self.cfg.session_token = Some(pair.session_token);
                    self.cfg.session_token_server_id = Some(pair.server_id);
                    self.persist_cfg();
                    self.error = None;
                    return self.update(Message::ConnectAgent);
                }
                Err(e) => self.error = Some(e.message),
            },
            Message::ConnectAgent => {
                let server_id = self.server_id_input.trim().to_string();
                let device_id = self.device_id_input.trim().to_string();
                let Some(srv) = self.selected.and_then(|i| self.servers.get(i)) else {
                    self.error = Some("Select a local FiveM server folder first.".into());
                    return Task::none();
                };
                if server_id.is_empty() || device_id.is_empty() {
                    self.error = Some("Enter Server ID and Agent Device ID (or click Auto-pair from account).".into());
                    return Task::none();
                }
                if let Some(old) = self.agent_handle.take() {
                    old.disconnect();
                }
                let cfg = noxes_core::AgentConnectionConfig {
                    orchestrator_url: self.cfg.orchestrator_url.clone(),
                    server_id,
                    agent_device_id: device_id,
                    session_token: (!self.session_token_input.trim().is_empty())
                        .then(|| self.session_token_input.trim().to_string()),
                    server_directory: PathBuf::from(&srv.path),
                    console_log_path: (!self.console_log_path.trim().is_empty())
                        .then(|| PathBuf::from(self.console_log_path.trim())),
                };
                self.agent_connecting = true;
                self.agent_status_label = "Connecting…".into();
                self.error = None;
                return Task::perform(
                    async move {
                        let handle = noxes_core::connect_ws_agent(cfg, |_st, _msg| {}).await?;
                        Ok((handle, "Agent online".to_string()))
                    },
                    Message::AgentConnectFinished,
                );
            }
            Message::AgentConnectFinished(res) => {
                self.agent_connecting = false;
                match res {
                    Ok((handle, label)) => {
                        self.agent_handle = Some(handle);
                        self.agent_status_label = label;
                        self.error = None;
                    }
                    Err(e) => {
                        self.agent_status_label = "Agent error".into();
                        self.error = Some(e);
                    }
                }
            }
            Message::DisconnectAgent => {
                if let Some(h) = self.agent_handle.take() {
                    h.disconnect();
                }
                self.agent_connecting = false;
                self.agent_status_label = "Agent offline".into();
            }
        }
        Task::none()
    }

    fn drain_chat_stream(&mut self) -> Option<Task<Message>> {
        let rx_arc = self.chat_stream_rx.clone()?;
        let mut events = Vec::new();
        if let Ok(mut rx) = rx_arc.lock() {
            while let Ok(ev) = rx.try_recv() {
                events.push(ev);
            }
        }
        let mut refresh_changes = false;
        let mut finished = false;

        for ev in events {
            match ev {
                noxes_core::ChatStreamEvent::Resolved { server_id, thread_id } => {
                    self.cfg.cloud_server_id = Some(server_id.clone());
                    self.cfg.active_thread_id = Some(thread_id);
                    if self.server_id_input.trim().is_empty() {
                        self.server_id_input = server_id;
                    }
                    self.persist_cfg();
                }
                noxes_core::ChatStreamEvent::Status(msg) => {
                    self.live_status = msg;
                }
                noxes_core::ChatStreamEvent::Thinking(chunk) => {
                    self.live_status = "Thinking…".to_string();
                    self.live_thinking.push_str(&chunk);
                }
                noxes_core::ChatStreamEvent::ToolPreparing(name) => {
                    self.live_status = format!("Preparing {name}…");
                    let already_open = self
                        .live_tools
                        .last()
                        .is_some_and(|t| t.name == name && !t.done);
                    if !already_open {
                        self.live_tools.push(LiveToolStep {
                            name,
                            detail: "preparing arguments…".to_string(),
                            done: false,
                            ok: true,
                            summary: String::new(),
                        });
                    }
                }
                noxes_core::ChatStreamEvent::ToolStart { name, detail } => {
                    self.live_status = format!("Running {name}…");
                    if let Some(last) = self
                        .live_tools
                        .iter_mut()
                        .rev()
                        .find(|t| t.name == name && !t.done)
                    {
                        last.detail = detail;
                    } else {
                        self.live_tools.push(LiveToolStep {
                            name,
                            detail,
                            done: false,
                            ok: true,
                            summary: String::new(),
                        });
                    }
                }
                noxes_core::ChatStreamEvent::ToolResult { name, ok, summary } => {
                    if let Some(last) = self
                        .live_tools
                        .iter_mut()
                        .rev()
                        .find(|t| t.name == name && !t.done)
                    {
                        last.done = true;
                        last.ok = ok;
                        last.summary = summary;
                    }
                    if name == "propose_remote_write" && ok {
                        refresh_changes = true;
                    }
                    self.live_status = "Synthesizing response…".to_string();
                }
                noxes_core::ChatStreamEvent::Text(chunk) => {
                    self.live_status = "Writing response…".to_string();
                    self.live_text.push_str(&chunk);
                }
                noxes_core::ChatStreamEvent::Done {
                    thread_id,
                    response,
                    tools_used,
                } => {
                    self.cfg.active_thread_id = Some(thread_id);
                    self.persist_cfg();
                    if tools_used.iter().any(|t| t == "propose_remote_write") {
                        refresh_changes = true;
                    }
                    self.chat_messages.push(ChatEntry {
                        role: ChatRole::Assistant,
                        sender: "NOXES Cloud".into(),
                        body: response,
                        tools: tools_used,
                        thinking: std::mem::take(&mut self.live_thinking),
                        tool_steps: std::mem::take(&mut self.live_tools),
                    });
                    self.live_text.clear();
                    self.live_status.clear();
                    finished = true;
                }
                noxes_core::ChatStreamEvent::Error { status, message } => {
                    if status == Some(401) {
                        self.cfg.auth_token = None;
                        self.persist_cfg();
                        self.oauth_status = Some(message.clone());
                    }
                    self.chat_messages.push(ChatEntry::new(
                        ChatRole::System,
                        "Cloud error",
                        message,
                    ));
                    self.live_thinking.clear();
                    self.live_text.clear();
                    self.live_tools.clear();
                    self.live_status.clear();
                    finished = true;
                }
            }
        }

        if finished {
            self.chat_sending = false;
            self.chat_stream_rx = None;
        }
        if refresh_changes {
            return Some(self.fetch_cloud_changes_task());
        }
        None
    }

    fn active_cloud_server_id(&self) -> Option<String> {
        self.cfg.cloud_server_id.clone().or_else(|| {
            (!self.server_id_input.trim().is_empty())
                .then(|| self.server_id_input.trim().to_string())
        })
    }

    fn fetch_cloud_changes_task(&self) -> Task<Message> {
        if let (Some(tok), Some(srv_id)) = (self.cfg.auth_token.clone(), self.active_cloud_server_id()) {
            let base = self.cfg.orchestrator_url.clone();
            Task::perform(
                async move { noxes_core::list_changes(&base, &tok, &srv_id).await },
                Message::CloudChangesLoaded,
            )
        } else {
            Task::none()
        }
    }

    fn run_selected_verify(&self) -> Vec<noxes_core::VerificationReport> {
        let Some(srv) = self.selected.and_then(|i| self.servers.get(i)) else {
            return Vec::new();
        };
        verify_server_path(&srv.path)
    }

    fn refresh_git_panel(&mut self) {
        let Some(srv) = self.selected.and_then(|i| self.servers.get(i)) else {
            self.git_is_repo = false;
            self.git_summary = "Select a local server under Servers first.".into();
            return;
        };
        match noxes_core::git_status(Path::new(&srv.path)) {
            Ok(st) if st.is_repo => {
                self.git_is_repo = true;
                self.git_summary = format!(
                    "Branch: {}  ·  Clean: {}",
                    st.branch.unwrap_or_else(|| "HEAD".into()),
                    st.clean.unwrap_or(false)
                );
                self.git_commits =
                    noxes_core::git_log(Path::new(&srv.path), 14).unwrap_or_default();
            }
            Ok(_) => {
                self.git_is_repo = false;
                self.git_summary =
                    "Not a git repository yet. Initialize git to enable fail-closed checkpoints."
                        .into();
                self.git_commits.clear();
            }
            Err(e) => {
                self.git_is_repo = false;
                self.git_summary = format!("Git check failed: {e}");
            }
        }
    }

    fn view(&self) -> Element<'_, Message> {
        column![
            self.top_bar(),
            widgets::hairline_h(),
            row![
                self.sidebar(),
                widgets::hairline_v(),
                container(self.active_page())
                    .width(Length::Fill)
                    .height(Length::Fill)
                    .style(|_| theme::flat(theme::CANVAS)),
            ]
            .width(Length::Fill)
            .height(Length::Fill),
        ]
        .width(Length::Fill)
        .height(Length::Fill)
        .into()
    }

    fn top_bar(&self) -> Element<'_, Message> {
        let (dot_col, status_txt) = if self.agent_handle.is_some() {
            (theme::SUCCESS, self.agent_status_label.as_str())
        } else if self.is_signed_in() {
            (theme::SUCCESS, "Cloud ready")
        } else if self.agent_connecting {
            (theme::WARNING, "Connecting…")
        } else {
            (theme::TEXT_MUTED, "Offline")
        };

        let account_btn = button(
            text(
                self.cfg
                    .auth_email
                    .as_deref()
                    .unwrap_or(if self.is_signed_in() {
                        "Signed in"
                    } else {
                        "Sign in"
                    }),
            )
            .size(12)
            .font(theme::sans(Weight::Medium))
            .color(if self.is_signed_in() {
                theme::TEXT_SECONDARY
            } else {
                theme::TEXT
            }),
        )
        .on_press(Message::Navigate(Page::Account))
        .padding([5, 10])
        .style(|_, s| theme::btn_chip(s));

        container(
            row![
                // Exact approved NOXES wordmark (aspect 2.98:1 -> 66x22px, zero distortion)
                img_widget(theme::wordmark_handle())
                    .width(Length::Fixed(78.0))
                    .height(Length::Fixed(26.0)),
                container(Space::new())
                    .width(Length::Fixed(1.0))
                    .height(Length::Fixed(16.0))
                    .style(|_| theme::flat(theme::BORDER)),
                text("FOR FIVEM")
                    .size(11)
                    .font(theme::sans(Weight::Semibold))
                    .color(theme::TEXT_SECONDARY),
                Space::new().width(Length::Fill),
                widgets::status_badge(status_txt, dot_col, theme::TEXT_BODY),
                account_btn,
            ]
            .spacing(14)
            .align_y(Alignment::Center)
            .padding([0, 20]),
        )
        .height(Length::Fixed(52.0))
        .width(Length::Fill)
        .style(|_| theme::flat(theme::CANVAS))
        .into()
    }

    fn sidebar(&self) -> Element<'_, Message> {
        let nav = column![
            widgets::group_label("Studio"),
            widgets::nav_item(
                "Chat",
                Icon::Chat,
                self.page == Page::Chat,
                Message::Navigate(Page::Chat),
            ),
            widgets::nav_item(
                "3D Studio",
                Icon::Studio3D,
                self.page == Page::Assets,
                Message::Navigate(Page::Assets),
            ),
            widgets::nav_item(
                "Changes",
                Icon::Changes,
                self.page == Page::Changes,
                Message::Navigate(Page::Changes),
            ),
            widgets::nav_item(
                "Error analysis",
                Icon::Errors,
                self.page == Page::Errors,
                Message::Navigate(Page::Errors),
            ),
            Space::new().height(Length::Fixed(10.0)),
            widgets::group_label("Workspace"),
            widgets::nav_item(
                "Servers",
                Icon::Servers,
                self.page == Page::Servers,
                Message::Navigate(Page::Servers),
            ),
            widgets::nav_item(
                "Resources",
                Icon::Resources,
                self.page == Page::Resources,
                Message::Navigate(Page::Resources),
            ),
            widgets::nav_item(
                "Console",
                Icon::Console,
                self.page == Page::Console,
                Message::Navigate(Page::Console),
            ),
            widgets::nav_item(
                "Players",
                Icon::Players,
                self.page == Page::Players,
                Message::Navigate(Page::Players),
            ),
        ]
        .spacing(2);

        let footer = column![
            widgets::hairline_h(),
            Space::new().height(Length::Fixed(6.0)),
            widgets::nav_item(
                "Account",
                Icon::Account,
                self.page == Page::Account,
                Message::Navigate(Page::Account),
            ),
            widgets::nav_item(
                "Billing",
                Icon::Billing,
                self.page == Page::Billing,
                Message::Navigate(Page::Billing),
            ),
            widgets::nav_item(
                "Settings",
                Icon::Settings,
                self.page == Page::Settings,
                Message::Navigate(Page::Settings),
            ),
        ]
        .spacing(2);

        container(
            column![
                scrollable(nav).width(Length::Fill).height(Length::Fill),
                footer,
            ]
            .width(Length::Fill)
            .height(Length::Fill)
            .padding([8, 10]),
        )
        .width(Length::Fixed(224.0))
        .height(Length::Fill)
        .style(|_| theme::flat(theme::SIDEBAR))
        .into()
    }

    fn active_page(&self) -> Element<'_, Message> {
        let selected_srv = self.selected.and_then(|i| self.servers.get(i));
        let cloud_srv_label = self.cfg.cloud_server_id.as_deref().and_then(|id| {
            self.cloud_servers
                .iter()
                .find(|s| s.id == id)
                .map(|s| s.name.as_str())
        });

        match self.page {
            Page::Chat => views::chat::view(views::chat::ChatProps {
                messages: &self.chat_messages,
                draft: &self.chat_draft,
                sending: self.chat_sending,
                signed_in: self.is_signed_in(),
                auth_email: self.cfg.auth_email.as_deref(),
                cloud_server_label: cloud_srv_label,
                active_model: &self.active_model,
                expanded_thinking: self.expanded_thinking,
                live_status: &self.live_status,
                live_thinking: &self.live_thinking,
                live_text: &self.live_text,
                live_tools: &self.live_tools,
            }),
            Page::Servers => views::servers::view(views::servers::ServersProps {
                servers: &self.servers,
                selected: self.selected,
                adding: self.adding,
                pending: self.pending.as_ref(),
                draft_name: &self.draft_name,
                scanning: self.scanning,
                phase: self.phase,
                confirm_remove: self.confirm_remove,
                has_removed: self.removed.is_some(),
                load_error: self.load_error.as_deref(),
                error: self.error.as_deref(),
            }),
            Page::Resources => views::resources::view(selected_srv, &self.resource_query),
            Page::Assets => views::studio_3d::view(views::studio_3d::Studio3dProps {
                asset_dir: &self.asset_dir_input,
                cards: &self.asset_cards,
                selected: self.selected_asset,
                selected_server_name: selected_srv.map(|s| s.name.as_str()),
                install_status: self.install_asset_status.as_deref(),
                gen_name: &self.studio_gen_name,
                gen_prompt: &self.studio_gen_prompt,
                generating: self.studio_generating,
                gen_status: self.studio_gen_status.as_deref(),
                signed_in: self.is_signed_in(),
            }),
            Page::Changes => views::changes::view(views::changes::ChangesProps {
                git_summary: &self.git_summary,
                git_is_repo: self.git_is_repo,
                git_commits: &self.git_commits,
                cloud_changes: &self.cloud_changes,
                expanded_change: self.expanded_change.as_deref(),
                busy_change: self.busy_change.as_deref(),
                action_status: self.change_action_status.as_deref(),
                selected_server_name: selected_srv.map(|s| s.name.as_str()),
                signed_in: self.is_signed_in(),
                has_server: selected_srv.is_some(),
            }),
            Page::Errors => views::errors::view(
                &self.verify_reports,
                self.verifying,
                self.verify_reports.len(),
                self.verify_total,
                self.verify_current.as_deref(),
            ),
            Page::Console => views::console::view(
                &self.console_log_path,
                &self.console_lines,
                self.error.as_deref(),
            ),
            Page::Players => views::players::view(
                &self.cloud_players,
                self.is_signed_in(),
                self.agent_handle.is_some(),
            ),
            Page::Account => views::account::view(views::account::AccountProps {
                billing: false,
                signed_in: self.is_signed_in(),
                auth_email: self.cfg.auth_email.as_deref(),
                web_url: &self.cfg.web_url,
                oauth_signing_in: self.oauth_signing_in,
                oauth_status: self.oauth_status.as_deref(),
                manual_token_open: self.manual_token_open,
                manual_token_draft: &self.manual_token_draft,
                cloud_server_count: self.cloud_servers.len(),
            }),
            Page::Billing => views::account::view(views::account::AccountProps {
                billing: true,
                signed_in: self.is_signed_in(),
                auth_email: self.cfg.auth_email.as_deref(),
                web_url: &self.cfg.web_url,
                oauth_signing_in: self.oauth_signing_in,
                oauth_status: self.oauth_status.as_deref(),
                manual_token_open: self.manual_token_open,
                manual_token_draft: &self.manual_token_draft,
                cloud_server_count: self.cloud_servers.len(),
            }),
            Page::Settings => views::settings::view(views::settings::SettingsProps {
                capabilities: &self.capabilities,
                orchestrator_url: &self.cfg.orchestrator_url,
                web_url: &self.cfg.web_url,
                server_id: &self.server_id_input,
                device_id: &self.device_id_input,
                session_token: &self.session_token_input,
                agent_connecting: self.agent_connecting,
                agent_online: self.agent_handle.is_some(),
                signed_in: self.is_signed_in(),
                advanced_open: self.advanced_settings_open,
                error: self.error.as_deref(),
            }),
        }
    }
}

fn scan_verify_paths(srv_path: &str) -> Vec<PathBuf> {
    let Ok(scan) = noxes_core::Scanner::new(PathBuf::from(srv_path)).scan_all() else {
        return Vec::new();
    };
    scan.resources
        .into_iter()
        .take(150)
        .map(|r| Path::new(srv_path).join(r.relative_path))
        .collect()
}

fn verify_server_path(srv_path: &str) -> Vec<noxes_core::VerificationReport> {
    let Ok(scan) = noxes_core::Scanner::new(PathBuf::from(srv_path)).scan_all() else {
        return Vec::new();
    };
    scan.resources
        .into_iter()
        .take(150)
        .map(|r| noxes_core::verify_resource(&Path::new(srv_path).join(r.relative_path)))
        .collect()
}
