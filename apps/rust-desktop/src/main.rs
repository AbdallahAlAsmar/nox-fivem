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
            size: Size::new(1440.0, 900.0),
            min_size: Some(Size::new(1080.0, 680.0)),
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
pub struct ChatEntry {
    pub role: ChatRole,
    pub sender: String,
    pub body: String,
    pub tools: Vec<String>,
}

impl ChatEntry {
    fn new(role: ChatRole, sender: impl Into<String>, body: impl Into<String>) -> Self {
        Self {
            role,
            sender: sender.into(),
            body: body.into(),
            tools: Vec::new(),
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
    ChatReplyFinished(Result<(String, String, String, Vec<String>), noxes_core::ApiError>),
    // Verify / Git / Console / Assets
    RunVerifyServer,
    VerifyPrepared(Vec<PathBuf>),
    VerifyStepDone(Option<noxes_core::VerificationReport>),
    RefreshGit,
    ToggleAdvancedSettings,
    CreateCheckpoint,
    ConsoleLogPathChanged(String),
    TailConsole,
    AssetDirChanged(String),
    RefreshAssets,
    SelectAsset(usize),
    InstallAssetToServer,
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
    CloudLoginSynced(String, Result<Vec<noxes_core::RemoteServer>, noxes_core::ApiError>),
    CloudChangesLoaded(Result<Vec<noxes_core::RemoteChange>, noxes_core::ApiError>),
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
    // Tools
    verify_reports: Vec<noxes_core::VerificationReport>,
    verifying: bool,
    verify_queue: Vec<PathBuf>,
    verify_total: usize,
    verify_current: Option<String>,
    advanced_settings_open: bool,
    git_summary: String,
    git_commits: Vec<String>,
    console_log_path: String,
    console_lines: Vec<noxes_core::ConsoleLogEntry>,
    asset_dir_input: String,
    asset_cards: Vec<AssetPreviewCard>,
    selected_asset: Option<usize>,
    install_asset_status: Option<String>,
    titlebar_applied: bool,
}

impl App {
    fn new() -> (Self, Task<Message>) {
        let (servers, load_error) = match storage::load_servers() {
            Ok(s) => (s, None),
            Err(e) => (Vec::new(), Some(e)),
        };
        let selected = (!servers.is_empty()).then_some(0);
        let cfg = noxes_core::load_config(&noxes_core::config::default_config_path());
        let server_id_input = cfg
            .server_id
            .clone()
            .or_else(|| cfg.cloud_server_id.clone())
            .unwrap_or_default();
        let device_id_input = cfg.agent_device_id.clone();
        let session_token_input = cfg.session_token.clone().unwrap_or_default();
        let default_assets_dir = r"D:\NoxesTools\demo-weed-pack".to_string();
        let asset_cards = storage::scan_asset_previews(Path::new(&default_assets_dir));
        let selected_asset = (!asset_cards.is_empty()).then_some(0);

        let initial_task = if let Some(tok) = cfg.auth_token.clone().filter(|t| !t.trim().is_empty()) {
            let api_base = cfg.orchestrator_url.clone();
            Task::batch([
                Task::done(Message::InitTheme),
                Task::perform(
                    async move { noxes_core::list_servers(&api_base, &tok).await },
                    Message::CloudServersLoaded,
                ),
            ])
        } else {
            Task::done(Message::InitTheme)
        };

        (
            Self {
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
                verify_reports: Vec::new(),
                verifying: false,
                verify_queue: Vec::new(),
                verify_total: 0,
                verify_current: None,
                advanced_settings_open: false,
                git_summary: "Click Refresh to inspect local git status.".to_string(),
                git_commits: Vec::new(),
                console_log_path: String::new(),
                console_lines: Vec::new(),
                asset_dir_input: default_assets_dir,
                asset_cards,
                selected_asset,
                install_asset_status: None,
                titlebar_applied: false,
            },
            initial_task,
        )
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
        if self.motion && self.scanning {
            iced::time::every(Duration::from_millis(60)).map(|_| Message::Tick)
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
                if page == Page::Changes && self.is_signed_in() {
                    if let (Some(tok), Some(srv_id)) = (
                        self.cfg.auth_token.clone(),
                        self.cfg.cloud_server_id.clone().or_else(|| {
                            (!self.server_id_input.trim().is_empty())
                                .then(|| self.server_id_input.trim().to_string())
                        }),
                    ) {
                        let base = self.cfg.orchestrator_url.clone();
                        return Task::perform(
                            async move { noxes_core::list_changes(&base, &tok, &srv_id).await },
                            Message::CloudChangesLoaded,
                        );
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
            Message::Tick => self.phase = (self.phase + 1) % 100,

            // --- Chat (real Cloud Orchestrator + offline slash commands) ---
            Message::ChatDraftChanged(s) => self.chat_draft = s,
            Message::ChatQuickPrompt(prompt) => {
                self.chat_draft = prompt;
                return self.update(Message::ChatSend);
            }
            Message::NewChatThread => {
                self.chat_messages.clear();
                self.cfg.active_thread_id = None;
                self.persist_cfg();
            }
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

                let mut wire_prompt = prompt.clone();
                let lower = prompt.to_lowercase();
                if !self.verify_reports.is_empty()
                    && (lower.contains("error") || lower.contains("fix") || lower.contains("verify"))
                {
                    let mut diag_lines = Vec::new();
                    for rep in &self.verify_reports {
                        for d in rep.diagnostics.iter().take(5) {
                            diag_lines.push(format!(
                                "- {} [{}] {} ({}): {}",
                                rep.resource_path, d.tool, d.file, d.rule, d.message
                            ));
                            if diag_lines.len() >= 15 {
                                break;
                            }
                        }
                        if diag_lines.len() >= 15 {
                            break;
                        }
                    }
                    if !diag_lines.is_empty() {
                        wire_prompt.push_str("\n\n[Local Error Analysis Diagnostics]\n");
                        wire_prompt.push_str(&diag_lines.join("\n"));
                    }
                }
                let local_dir = self
                    .selected
                    .and_then(|i| self.servers.get(i))
                    .map(|s| s.path.clone());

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
                        let reply = noxes_core::send_chat_message(
                            &base_url,
                            &token,
                            &thr_id,
                            &wire_prompt,
                        )
                        .await?;
                        Ok((srv_id, thr_id, reply.response, reply.tools_used))
                    },
                    Message::ChatReplyFinished,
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
                        let had_changes = tools_used.iter().any(|t| t == "propose_file_change");
                        self.chat_messages.push(ChatEntry {
                            role: ChatRole::Assistant,
                            sender: "NOXES Cloud".into(),
                            body: text_reply,
                            tools: tools_used,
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
            Message::RefreshGit => self.refresh_git_panel(),
            Message::CreateCheckpoint => {
                if let Some(srv) = self.selected.and_then(|i| self.servers.get(i)) {
                    match noxes_core::create_checkpoint(Path::new(&srv.path), "desktop-manual", None) {
                        Ok(cp) => {
                            self.git_summary = format!(
                                "Checkpoint {} on {}",
                                &cp.sha[..cp.sha.len().min(10)],
                                cp.branch
                            );
                            self.refresh_git_panel();
                        }
                        Err(e) => self.git_summary = format!("Checkpoint failed: {e}"),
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
                                    let long_tok = noxes_core::exchange_desktop_token(&base, &tok)
                                        .await
                                        .unwrap_or(tok);
                                    let srvs = noxes_core::list_servers(&base, &long_tok).await;
                                    (long_tok, srvs)
                                },
                                |(t, r)| Message::CloudLoginSynced(t, r),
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
                        let long_tok = noxes_core::exchange_desktop_token(&base, &tok)
                            .await
                            .unwrap_or(tok);
                        let srvs = noxes_core::list_servers(&base, &long_tok).await;
                        (long_tok, srvs)
                    },
                    |(t, r)| Message::CloudLoginSynced(t, r),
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
            Message::CloudLoginSynced(long_tok, res) => {
                self.cfg.auth_token = Some(long_tok);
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
            Message::CloudChangesLoaded(res) => {
                if let Ok(list) = res {
                    self.cloud_changes = list;
                }
            }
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

    fn run_selected_verify(&self) -> Vec<noxes_core::VerificationReport> {
        let Some(srv) = self.selected.and_then(|i| self.servers.get(i)) else {
            return Vec::new();
        };
        verify_server_path(&srv.path)
    }

    fn refresh_git_panel(&mut self) {
        let Some(srv) = self.selected.and_then(|i| self.servers.get(i)) else {
            self.git_summary = "Select a local server under Servers first.".into();
            return;
        };
        match noxes_core::git_status(Path::new(&srv.path)) {
            Ok(st) if st.is_repo => {
                self.git_summary = format!(
                    "Branch: {}  ·  Clean: {}",
                    st.branch.unwrap_or_else(|| "HEAD".into()),
                    st.clean.unwrap_or(false)
                );
                self.git_commits =
                    noxes_core::git_log(Path::new(&srv.path), 14).unwrap_or_default();
            }
            Ok(_) => {
                self.git_summary =
                    "Not a git repository yet. Initialize git to enable fail-closed checkpoints."
                        .into();
                self.git_commits.clear();
            }
            Err(e) => self.git_summary = format!("Git check failed: {e}"),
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
                img_widget(img_widget::Handle::from_bytes(theme::NOXES_WORDMARK.to_vec()))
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
            column![nav, Space::new().height(Length::Fill), footer]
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
            Page::Assets => views::studio_3d::view(
                &self.asset_dir_input,
                &self.asset_cards,
                self.selected_asset,
                selected_srv.map(|s| s.name.as_str()),
                self.install_asset_status.as_deref(),
            ),
            Page::Changes => views::changes::view(views::changes::ChangesProps {
                git_summary: &self.git_summary,
                git_commits: &self.git_commits,
                cloud_changes: &self.cloud_changes,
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
        .take(15)
        .map(|r| Path::new(srv_path).join(r.relative_path))
        .collect()
}

fn verify_server_path(srv_path: &str) -> Vec<noxes_core::VerificationReport> {
    let Ok(scan) = noxes_core::Scanner::new(PathBuf::from(srv_path)).scan_all() else {
        return Vec::new();
    };
    scan.resources
        .into_iter()
        .take(15)
        .map(|r| noxes_core::verify_resource(&Path::new(srv_path).join(r.relative_path)))
        .collect()
}
