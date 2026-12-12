use iced::widget::button as button_module;
use iced::widget::button::Status;
use iced::widget::container::Style as ContainerStyle;
use iced::widget::svg::Handle as SvgHandle;
use iced::widget::{button, column, container, row, scrollable, svg, text, text_input, Space};
use iced::{
    application, Alignment, Background, Border, Color, Element, Font, Length, Size, Subscription,
    Task, Theme,
};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use std::time::Duration;

const BG: Color = Color::from_rgb8(17, 19, 21);
const PANEL: Color = Color::from_rgb8(24, 26, 29);
const SURFACE: Color = Color::from_rgb8(32, 35, 38);
const LINE: Color = Color::from_rgb8(65, 69, 72);
const TEXT: Color = Color::from_rgb8(244, 241, 233);
const SECONDARY: Color = Color::from_rgb8(182, 176, 164);
const MUTED: Color = Color::from_rgb8(132, 130, 123);
const ACCENT: Color = Color::from_rgb8(232, 55, 8);
const WORDMARK: &[u8] = include_bytes!("../assets/noxes-wordmark-dark.svg");
const BRAND_CONTOURS: &[u8] = include_bytes!("../assets/brand-contours.svg");
const BRAND_TARGET: &[u8] = include_bytes!("../assets/brand-target.svg");
const BRAND_GLITCH: &[u8] = include_bytes!("../assets/brand-glitch.svg");
const BRAND_BRUSH: &[u8] = include_bytes!("../assets/brand-brush.svg");
const BRAND_DOTS: &[u8] = include_bytes!("../assets/brand-dots.svg");

fn inter(weight: iced::font::Weight) -> Font {
    Font {
        weight,
        ..Font::with_name("Inter")
    }
}

fn display_font() -> Font {
    Font {
        weight: iced::font::Weight::Bold,
        ..Font::with_name("Barlow Condensed")
    }
}

fn main() -> iced::Result {
    application(App::new, App::update, App::view)
        .title("NOXES for FiveM")
        .theme(|_: &App| Theme::Dark)
        .window(iced::window::Settings {
            size: Size::new(1440.0, 900.0),
            min_size: Some(Size::new(1080.0, 680.0)),
            position: iced::window::Position::Centered,
            resizable: true,
            ..Default::default()
        })
        .font(include_bytes!("../assets/InterVariable.ttf").as_slice())
        .font(include_bytes!("../assets/BarlowCondensed-Bold.ttf").as_slice())
        .default_font(inter(iced::font::Weight::Normal))
        .subscription(App::subscription)
        .run()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Page {
    Servers,
    Resources,
    ServerSettings,
    Chat,
    Players,
    Changes,
    Errors,
    Console,
    Billing,
    Account,
    Settings,
}

impl Page {
    fn title(self) -> &'static str {
        match self {
            Self::Servers => "Servers",
            Self::Resources => "Resources",
            Self::ServerSettings => "Server settings",
            Self::Chat => "Chat",
            Self::Players => "Players",
            Self::Changes => "Changes",
            Self::Errors => "Error analysis",
            Self::Console => "Console",
            Self::Billing => "Billing",
            Self::Account => "Account",
            Self::Settings => "Settings",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Server {
    name: String,
    path: String,
    framework: String,
    resources: Vec<String>,
    has_server_cfg: bool,
}

#[derive(Debug, Clone)]
enum Message {
    Navigate(Page),
    AddServer,
    ScanComplete(u64, Result<Server, String>),
    CancelScan,
    ReloadWorkspace,
    UndoRemove,
    OpenSelectedFolder,
    OpenWorkspaceFolder,
    ResourceQueryChanged(String),
    ToggleAgentTools,
    ToggleAccount,
    NameChanged(String),
    ConfirmAdd,
    CancelAdd,
    SelectServer(usize),
    RemoveServer,
    ConfirmRemove,
    CancelRemove,
    Tick,
}

struct App {
    page: Page,
    servers: Vec<Server>,
    selected: Option<usize>,
    adding: bool,
    scanning: bool,
    scan_id: u64,
    scan_cancel: Option<Arc<AtomicBool>>,
    draft_name: String,
    pending: Option<Server>,
    error: Option<String>,
    load_error: Option<String>,
    confirm_remove: bool,
    removed: Option<(usize, Server)>,
    resource_query: String,
    agent_expanded: bool,
    account_expanded: bool,
    motion: bool,
    phase: usize,
}

impl App {
    fn new() -> (Self, Task<Message>) {
        let (servers, load_error) = match load_servers() {
            Ok(servers) => (servers, None),
            Err(error) => (Vec::new(), Some(error)),
        };
        let selected = (!servers.is_empty()).then_some(0);
        let motion = system_animations_enabled();
        (
            Self {
                page: Page::Servers,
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
                agent_expanded: selected.is_some(),
                account_expanded: false,
                motion,
                phase: 0,
            },
            Task::none(),
        )
    }

    fn subscription(&self) -> Subscription<Message> {
        if self.motion && (self.scanning || self.page == Page::Servers) {
            iced::time::every(Duration::from_millis(80)).map(|_| Message::Tick)
        } else {
            Subscription::none()
        }
    }

    fn update(&mut self, msg: Message) -> Task<Message> {
        match msg {
            Message::Navigate(page) => {
                self.page = page;
                self.error = None;
            }
            Message::ReloadWorkspace => match load_servers() {
                Ok(servers) => {
                    self.selected = (!servers.is_empty()).then_some(0);
                    self.servers = servers;
                    self.load_error = None;
                    self.error = None;
                }
                Err(error) => self.load_error = Some(error),
            },
            Message::ResourceQueryChanged(query) => self.resource_query = query,
            Message::ToggleAgentTools => self.agent_expanded = !self.agent_expanded,
            Message::ToggleAccount => self.account_expanded = !self.account_expanded,
            Message::UndoRemove => {
                if let Some((index, server)) = self.removed.take() {
                    self.servers.insert(index, server.clone());
                    if let Err(error) = save_servers(&self.servers) {
                        self.servers.remove(index);
                        self.removed = Some((index, server));
                        self.error = Some(error);
                    } else {
                        self.selected = Some(index);
                    }
                }
            }
            Message::OpenSelectedFolder => {
                if let Some(server) = self.selected.and_then(|i| self.servers.get(i)) {
                    if let Err(error) = open_in_explorer(Path::new(&server.path)) {
                        self.error = Some(error);
                    }
                }
            }
            Message::OpenWorkspaceFolder => {
                if let Some(folder) = data_path().parent() {
                    if let Err(error) = open_in_explorer(folder) {
                        self.error = Some(error);
                    }
                }
            }
            Message::CancelScan => {
                if let Some(cancel) = self.scan_cancel.take() {
                    cancel.store(true, Ordering::Relaxed);
                }
                self.scan_id = self.scan_id.wrapping_add(1);
                self.scanning = false;
                self.phase = 0;
            }
            Message::AddServer => {
                self.error = None;
                match choose_server_folder() {
                    Ok(Some(path)) => {
                        let scan_id = self.scan_id.wrapping_add(1);
                        let cancel = Arc::new(AtomicBool::new(false));
                        let worker_cancel = Arc::clone(&cancel);
                        self.scan_id = scan_id;
                        self.scan_cancel = Some(cancel);
                        self.scanning = true;
                        return Task::perform(
                            async move {
                                tokio::task::spawn_blocking(move || {
                                    inspect_server(&path, &worker_cancel)
                                })
                                .await
                                .map_err(|_| "The folder scan stopped unexpectedly.".to_owned())?
                            },
                            move |result| Message::ScanComplete(scan_id, result),
                        );
                    }
                    Ok(None) => {}
                    Err(e) => self.error = Some(e),
                }
            }
            Message::ScanComplete(scan_id, result) => {
                if scan_id != self.scan_id {
                    return Task::none();
                }
                self.scanning = false;
                self.scan_cancel = None;
                self.phase = 0;
                match result {
                    Ok(server) => {
                        if self
                            .servers
                            .iter()
                            .any(|s| s.path.eq_ignore_ascii_case(&server.path))
                        {
                            self.error = Some("That folder is already in your server list.".into());
                        } else {
                            self.draft_name = server.name.clone();
                            self.pending = Some(server);
                            self.adding = true;
                        }
                    }
                    Err(e) => self.error = Some(e),
                }
            }
            Message::NameChanged(s) => self.draft_name = s,
            Message::ConfirmAdd => {
                let name = self.draft_name.trim();
                if name.is_empty() {
                    self.error = Some("Enter a name for this server.".into());
                } else if let Some(mut server) = self.pending.take() {
                    server.name = name.to_owned();
                    self.servers.push(server);
                    self.selected = Some(self.servers.len() - 1);
                    self.agent_expanded = true;
                    self.adding = false;
                    self.draft_name.clear();
                    if let Err(e) = save_servers(&self.servers) {
                        self.servers.pop();
                        self.selected = if self.servers.is_empty() {
                            None
                        } else {
                            Some(self.servers.len() - 1)
                        };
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
                    let removed = self.servers.remove(i);
                    self.selected = if self.servers.is_empty() {
                        None
                    } else {
                        Some(i.min(self.servers.len() - 1))
                    };
                    if let Err(e) = save_servers(&self.servers) {
                        self.servers.insert(i, removed);
                        self.selected = Some(i);
                        self.error = Some(e);
                    } else {
                        self.removed = Some((i, removed));
                    }
                }
                self.confirm_remove = false;
            }
            Message::CancelRemove => self.confirm_remove = false,
            Message::Tick => self.phase = (self.phase + 1) % 100,
        }
        Task::none()
    }

    fn view(&self) -> Element<'_, Message> {
        column![
            self.top_bar(),
            row![
                self.sidebar(),
                scrollable(self.page_content())
                    .width(Length::Fill)
                    .height(Length::Fill),
                self.context_rail(),
            ]
            .width(Length::Fill)
            .height(Length::Fill)
        ]
        .width(Length::Fill)
        .height(Length::Fill)
        .into()
    }

    fn top_bar(&self) -> Element<'_, Message> {
        container(
            row![
                svg(SvgHandle::from_memory(WORDMARK.to_vec()))
                    .width(Length::Fixed(132.0))
                    .height(Length::Fixed(36.0)),
                container(Space::new())
                    .width(Length::Fixed(1.0))
                    .height(Length::Fixed(27.0))
                    .style(|_| panel_style(LINE)),
                text("FOR FIVEM")
                    .size(12)
                    .font(inter(iced::font::Weight::Semibold))
                    .color(SECONDARY),
                svg(SvgHandle::from_memory(BRAND_GLITCH.to_vec()))
                    .width(Length::Fixed(76.0))
                    .height(Length::Fixed(28.0)),
                Space::new().width(Length::Fill),
                status_tag("AGENT OFFLINE", SECONDARY),
                Space::new().width(Length::Fixed(12.0)),
                text("Windows preview").size(12).color(MUTED),
            ]
            .align_y(Alignment::Center)
            .spacing(16)
            .padding([0, 24]),
        )
        .height(Length::Fixed(62.0))
        .width(Length::Fill)
        .style(|_| bottom_rule(BG))
        .into()
    }

    fn sidebar(&self) -> Element<'_, Message> {
        let mut nav = column![
            section("Workspace"),
            self.nav(Page::Servers),
            self.nav(Page::Resources),
        ]
        .spacing(4)
        .padding([20, 12]);
        if self.selected.is_some() {
            nav = nav.push(self.nav(Page::ServerSettings));
        }
        nav = nav
            .push(Space::new().height(Length::Fixed(16.0)))
            .push(self.group_toggle(
                "Agent tools",
                self.agent_expanded,
                Message::ToggleAgentTools,
            ));
        if self.agent_expanded {
            nav = nav
                .push(self.nav(Page::Chat))
                .push(self.nav(Page::Players))
                .push(self.nav(Page::Changes))
                .push(self.nav(Page::Errors))
                .push(Space::new().height(Length::Fixed(8.0)))
                .push(section("Server output"))
                .push(self.nav(Page::Console));
        }
        nav = nav
            .push(Space::new().height(Length::Fixed(16.0)))
            .push(self.group_toggle("Account", self.account_expanded, Message::ToggleAccount));
        if self.account_expanded {
            nav = nav
                .push(self.nav(Page::Account))
                .push(self.nav(Page::Billing))
                .push(self.nav(Page::Settings));
        }
        container(
            column![
                nav,
                Space::new().height(Length::Fill),
                container(
                    column![
                        svg(SvgHandle::from_memory(BRAND_CONTOURS.to_vec()))
                            .width(Length::Fixed(142.0))
                            .height(Length::Fixed(72.0)),
                        text("Worlds in Motion.")
                            .size(14)
                            .font(display_font())
                            .color(TEXT),
                        text("Local files stay on this device.")
                            .size(11)
                            .color(MUTED),
                    ]
                    .spacing(7),
                )
                .padding([15, 18])
                .width(Length::Fill)
            ]
            .width(Length::Fill)
            .height(Length::Fill),
        )
        .width(Length::Fixed(232.0))
        .height(Length::Fill)
        .style(|_| panel_style(PANEL))
        .into()
    }

    fn nav(&self, page: Page) -> Element<'_, Message> {
        let active = self.page == page;
        let icon = nav_icon(page, if active { ACCENT } else { SECONDARY });
        let content = row![
            container(Space::new())
                .width(Length::Fixed(2.0))
                .height(Length::Fixed(20.0))
                .style(move |_| panel_style(if active { ACCENT } else { PANEL })),
            icon,
            text(page.title())
                .size(14)
                .font(inter(if active {
                    iced::font::Weight::Semibold
                } else {
                    iced::font::Weight::Normal
                }))
                .color(if active { TEXT } else { SECONDARY }),
            Space::new().width(Length::Fill),
        ]
        .spacing(12)
        .align_y(Alignment::Center)
        .width(Length::Fill);
        button(content)
            .on_press(Message::Navigate(page))
            .padding([8, 8])
            .width(Length::Fill)
            .style(move |_, status| button_style(status, active))
            .into()
    }

    fn group_toggle(
        &self,
        label: &'static str,
        expanded: bool,
        message: Message,
    ) -> Element<'static, Message> {
        button(
            row![
                text(label)
                    .size(12)
                    .font(inter(iced::font::Weight::Semibold))
                    .color(SECONDARY),
                Space::new().width(Length::Fill),
                text(if expanded { "-" } else { "+" }).size(14).color(MUTED)
            ]
            .align_y(Alignment::Center)
            .width(Length::Fill),
        )
        .on_press(message)
        .padding([9, 10])
        .width(Length::Fill)
        .style(|_, status| secondary_style(status))
        .into()
    }

    fn page_content(&self) -> Element<'_, Message> {
        match self.page {
            Page::Servers => self.servers_page(),
            Page::Resources => self.resources_page(),
            Page::ServerSettings => self.server_settings_page(),
            Page::Account => self.account_page(false),
            Page::Billing => self.account_page(true),
            Page::Settings => self.settings_page(),
            page => self.agent_page(page),
        }
    }

    fn context_rail(&self) -> Element<'_, Message> {
        let selected = self.selected.and_then(|index| self.servers.get(index));
        let primary_label = if self.scanning {
            "Cancel scan"
        } else if selected.is_some() {
            "Add another server"
        } else {
            "Add a server"
        };
        let primary_message = if self.scanning {
            Message::CancelScan
        } else {
            Message::AddServer
        };
        let mut details = column![
            section("Systems"),
            text("Local workspace")
                .size(17)
                .font(inter(iced::font::Weight::Semibold))
                .color(TEXT),
            row![
                container(Space::new())
                    .width(Length::Fixed(7.0))
                    .height(Length::Fixed(7.0))
                    .style(|_| circle_style(if self.scanning { ACCENT } else { SECONDARY })),
                text(if self.scanning {
                    "Scanning folder"
                } else {
                    "Agent offline"
                })
                .size(13)
                .color(SECONDARY)
            ]
            .spacing(9)
            .align_y(Alignment::Center),
            Space::new().height(Length::Fixed(10.0)),
            section("Selected server"),
        ]
        .spacing(11);

        if let Some(server) = selected {
            details = details
                .push(text(server.name.clone()).size(15).color(TEXT))
                .push(text(server.path.clone()).size(12).color(MUTED))
                .push(Space::new().height(Length::Fixed(4.0)))
                .push(system_row("Framework", &server.framework))
                .push(system_row("Resources", &server.resources.len().to_string()))
                .push(system_row(
                    "server.cfg",
                    if server.has_server_cfg {
                        "Found"
                    } else {
                        "Not found"
                    },
                ));
        } else if self.scanning {
            details = details.push(
                text("Reading local folder structure…")
                    .size(13)
                    .color(SECONDARY),
            );
        } else {
            details = details
                .push(text("No server selected").size(14).color(TEXT))
                .push(
                    text("Add a FiveM server data folder to inspect its local resources.")
                        .size(13)
                        .color(SECONDARY),
                )
                .push(system_row("Resources", "—"))
                .push(system_row("server.cfg", "—"));
        }

        let action = button(
            text(primary_label)
                .size(14)
                .font(inter(iced::font::Weight::Semibold))
                .color(Color::from_rgb8(0, 0, 0)),
        )
        .on_press(primary_message)
        .padding([12, 14])
        .width(Length::Fill)
        .style(|_, status| primary_style(status));

        let mut rail_content = column![details, Space::new().height(Length::Fixed(24.0)), action,]
            .spacing(12)
            .width(Length::Fill);

        if selected.is_some() {
            rail_content = rail_content.push(
                button(text("Open server folder").size(13).color(SECONDARY))
                    .on_press(Message::OpenSelectedFolder)
                    .padding([10, 12])
                    .width(Length::Fill)
                    .style(|_, status| secondary_style(status)),
            );
        }

        rail_content = rail_content
            .push(Space::new().height(Length::Fill))
            .push(
                svg(SvgHandle::from_memory(BRAND_BRUSH.to_vec()))
                    .width(Length::Fixed(136.0))
                    .height(Length::Fixed(52.0)),
            )
            .push(
                text("BUILT FOR CREATORS. NOT CONSUMERS.")
                    .size(9)
                    .font(inter(iced::font::Weight::Semibold))
                    .color(MUTED),
            )
            .push(
                svg(SvgHandle::from_memory(BRAND_DOTS.to_vec()))
                    .width(Length::Fixed(118.0))
                    .height(Length::Fixed(58.0)),
            );

        container(rail_content.padding([24, 20]))
            .width(Length::Fixed(292.0))
            .height(Length::Fill)
            .style(|_| right_rule(PANEL))
            .into()
    }

    fn servers_page(&self) -> Element<'_, Message> {
        let heading = column![
            text("Your servers")
                .size(38)
                .font(display_font())
                .color(TEXT),
            text("Connect a local FiveM server to inspect its resources and workspace status. Scanning reads files without changing them.")
                .size(15)
                .color(SECONDARY),
        ]
        .spacing(4);
        let mut content = column![heading].spacing(20).width(Length::Fill);
        if self.adding {
            content = content.push(self.add_form());
        } else {
            content = content.push(self.terrain_panel());
            if self.load_error.is_some() {
                content = content.push(self.load_error_view());
            } else if self.servers.is_empty() {
                content = content.push(
                    row![
                        text("No server is selected. Add a folder to begin.")
                            .size(14)
                            .color(SECONDARY),
                        Space::new().width(Length::Fill),
                        status_tag("LOCAL WORKSPACE", SECONDARY)
                    ]
                    .align_y(Alignment::Center)
                    .padding([8, 0]),
                );
            } else {
                content = content.push(self.server_list());
                if self.removed.is_some() {
                    content = content.push(
                        row![
                            text("Server removed from this workspace.")
                                .size(13)
                                .color(SECONDARY),
                            Space::new().width(Length::Fill),
                            button(text("Undo").size(13).color(TEXT))
                                .on_press(Message::UndoRemove)
                                .padding([8, 12])
                                .style(|_, status| secondary_style(status)),
                        ]
                        .align_y(Alignment::Center),
                    );
                }
            }
        }

        if let Some(error) = &self.error {
            content = content.push(
                text(error.clone())
                    .size(13)
                    .color(Color::from_rgb8(255, 142, 118)),
            );
        }
        container(content)
            .padding([28, 32])
            .width(Length::Fill)
            .height(Length::Fill)
            .style(|_| panel_style(BG))
            .into()
    }

    fn terrain_panel(&self) -> Element<'_, Message> {
        let selected = self.selected.and_then(|index| self.servers.get(index));
        let server_label = selected
            .map(|server| server.name.as_str())
            .unwrap_or("NO SERVER SELECTED");
        let state = if self.scanning {
            "SCANNING LOCAL FOLDER"
        } else if selected.is_some() {
            "LOCAL FOLDER"
        } else {
            "READY FOR A SERVER"
        };
        let map = svg(SvgHandle::from_memory(
            terrain_svg(self.phase, self.scanning).into_bytes(),
        ))
        .width(Length::Fill)
        .height(Length::Fixed(430.0));
        container(
            column![
                row![
                    svg(SvgHandle::from_memory(BRAND_TARGET.to_vec()))
                        .width(Length::Fixed(38.0))
                        .height(Length::Fixed(38.0)),
                    column![
                        text("TERRAIN FIELD STUDY")
                            .size(11)
                            .font(inter(iced::font::Weight::Semibold))
                            .color(SECONDARY),
                        text(server_label.to_owned())
                            .size(23)
                            .font(display_font())
                            .color(TEXT)
                    ]
                    .spacing(2),
                    Space::new().width(Length::Fill),
                    status_tag(state, if self.scanning { ACCENT } else { SECONDARY })
                ]
                .align_y(Alignment::Center)
                .padding([18, 20]),
                container(map)
                    .width(Length::Fill)
                    .height(Length::Fixed(430.0))
                    .padding([0, 12]),
                container(
                    row![
                        text("Contours, elevation, and orbit marks are NOXES brand artwork.")
                            .size(12)
                            .color(MUTED),
                        Space::new().width(Length::Fill),
                        text("WORLD / MOTION")
                            .size(10)
                            .font(inter(iced::font::Weight::Semibold))
                            .color(SECONDARY)
                    ]
                    .align_y(Alignment::Center)
                )
                .padding([12, 20])
                .width(Length::Fill)
                .style(|_| bottom_rule(SURFACE)),
            ]
            .width(Length::Fill),
        )
        .width(Length::Fill)
        .style(|_| panel_style(Color::from_rgb8(13, 15, 16)))
        .into()
    }

    fn load_error_view(&self) -> Element<'_, Message> {
        let detail = self.load_error.clone().unwrap_or_default();
        container(
            column![
                text("Saved workspace could not be loaded")
                    .size(20)
                    .font(inter(iced::font::Weight::Semibold))
                    .color(TEXT),
                text(detail).size(13).color(SECONDARY),
                text("The original file has not been changed. Correct or restore it, then try again.")
                    .size(13)
                    .color(MUTED),
                text(data_path().display().to_string())
                    .size(12)
                    .color(MUTED),
                button(
                    text("Retry loading workspace")
                        .size(14)
                        .font(inter(iced::font::Weight::Semibold))
                        .color(Color::from_rgb8(0, 0, 0))
                )
                .on_press(Message::ReloadWorkspace)
                .padding([12, 16])
                .style(|_, status| primary_style(status)),
                button(text("Open workspace storage folder").size(13).color(SECONDARY))
                    .on_press(Message::OpenWorkspaceFolder)
                    .padding([10, 12])
                    .style(|_, status| secondary_style(status))
            ]
            .spacing(14),
        )
        .padding(22)
        .width(Length::Fill)
        .style(|_| surface_style(SURFACE))
        .into()
    }
    fn add_form(&self) -> Element<'_, Message> {
        let path = self.pending.as_ref().map(|s| s.path.as_str()).unwrap_or("");
        let cfg = self
            .pending
            .as_ref()
            .map(|s| s.has_server_cfg)
            .unwrap_or(false);
        let resources = self
            .pending
            .as_ref()
            .map(|s| s.resources.len())
            .unwrap_or(0);
        let scan_state = if cfg {
            "server.cfg found"
        } else {
            "resources folder found; server.cfg not found"
        };
        column![
            text("Review this folder")
                .size(24)
                .font(inter(iced::font::Weight::Semibold))
                .color(TEXT),
            text("We checked its local structure. Confirm the name before adding it.")
                .size(14)
                .color(SECONDARY),
            text("NOXES reads the folder and server.cfg; it does not edit your server files.")
                .size(13)
                .color(MUTED),
            text_input("Server name", &self.draft_name)
                .on_input(Message::NameChanged)
                .padding(12)
                .size(14),
            text(path.to_owned()).size(12).color(SECONDARY),
            row![
                status_tag(
                    scan_state,
                    if cfg {
                        Color::from_rgb8(117, 190, 145)
                    } else {
                        SECONDARY
                    }
                ),
                status_tag(&format!("{resources} resources"), SECONDARY)
            ]
            .spacing(9),
            row![
                button(
                    text("Add to workspace")
                        .size(14)
                        .font(inter(iced::font::Weight::Semibold))
                        .color(Color::from_rgb8(0, 0, 0))
                )
                .on_press(Message::ConfirmAdd)
                .padding([12, 15])
                .style(|_, s| primary_style(s)),
                button(text("Choose another folder").size(13).color(SECONDARY))
                    .on_press(Message::CancelAdd)
                    .padding([12, 12])
                    .style(|_, s| secondary_style(s))
            ]
            .spacing(10),
        ]
        .spacing(16)
        .width(Length::Fill)
        .into()
    }

    fn server_list(&self) -> Element<'_, Message> {
        let mut list = column![].spacing(8);
        for (i, server) in self.servers.iter().enumerate() {
            let selected = self.selected == Some(i);
            let entry = button(
                row![
                    column![
                        text(server.name.clone())
                            .size(17)
                            .font(inter(iced::font::Weight::Semibold))
                            .color(TEXT),
                        text(server.path.clone()).size(12).color(MUTED)
                    ]
                    .spacing(7),
                    Space::new().width(Length::Fill),
                    status_tag(&server.framework, SECONDARY),
                    text(format!("{} resources", server.resources.len()))
                        .size(12)
                        .color(SECONDARY),
                    status_tag(
                        if server.has_server_cfg {
                            "CONFIG FOUND"
                        } else {
                            "CHECK CONFIG"
                        },
                        if server.has_server_cfg {
                            Color::from_rgb8(117, 190, 145)
                        } else {
                            SECONDARY
                        }
                    ),
                ]
                .spacing(20)
                .align_y(Alignment::Center)
                .width(Length::Fill),
            )
            .on_press(Message::SelectServer(i))
            .padding([18, 20])
            .width(Length::Fill)
            .style(move |_, s| button_style(s, selected));
            list = list.push(entry);
        }
        let selected = self.selected.and_then(|i| self.servers.get(i));
        let details: Element<'_, Message> = if let Some(server) = selected {
            let remove: Element<'_, Message> = if self.confirm_remove {
                row![
                    text("Remove this folder from NOXES?")
                        .size(13)
                        .color(SECONDARY),
                    button(text("Remove").size(13).color(TEXT))
                        .on_press(Message::ConfirmRemove)
                        .padding([8, 11])
                        .style(|_, s| danger_style(s)),
                    button(text("Keep it").size(13).color(SECONDARY))
                        .on_press(Message::CancelRemove)
                        .padding([8, 11])
                        .style(|_, s| secondary_style(s))
                ]
                .spacing(10)
                .into()
            } else {
                button(text("Remove from workspace").size(13).color(SECONDARY))
                    .on_press(Message::RemoveServer)
                    .padding([9, 12])
                    .style(|_, s| secondary_style(s))
                    .into()
            };
            column![row![text("LOCAL FOLDER").size(11).font(inter(iced::font::Weight::Semibold)).color(ACCENT), Space::new().width(Length::Fill), remove].align_y(Alignment::Center),
                    row![text(server.path.clone()).size(13).color(SECONDARY), Space::new().width(Length::Fill),
                         button(text("Open folder").size(13).color(TEXT)).on_press(Message::OpenSelectedFolder).padding([8, 11]).style(|_, s| secondary_style(s))]
                        .spacing(12).align_y(Alignment::Center),
                    text(format!("{} · {} resources · {}", server.framework, server.resources.len(), if server.has_server_cfg { "server.cfg found" } else { "server.cfg not found" })).size(13).color(TEXT),
                    text("The local folder is saved. NOXES agent features are unavailable until you connect the agent and sign in.").size(13).color(MUTED)]
                .spacing(14).padding(22).width(Length::Fill).into()
        } else {
            Space::new().height(Length::Shrink).into()
        };
        let progress: Element<'_, Message> = if self.scanning {
            let pulse = Color::from_rgb8(
                180 + ((self.phase % 9) as u8 * 8),
                35 + ((self.phase % 9) as u8 * 2),
                8,
            );
            row![
                container(Space::new())
                    .width(Length::Fixed(9.0))
                    .height(Length::Fixed(9.0))
                    .style(move |_| circle_style(pulse)),
                text("Checking the selected folder on this device…")
                    .size(13)
                    .color(SECONDARY)
            ]
            .spacing(11)
            .align_y(Alignment::Center)
            .into()
        } else {
            Space::new().height(Length::Shrink).into()
        };
        column![
            row![text("Your workspace")
                .size(22)
                .font(inter(iced::font::Weight::Semibold))
                .color(TEXT),]
            .align_y(Alignment::Center),
            progress,
            list,
            container(details)
                .padding(2)
                .width(Length::Fill)
                .style(|_| surface_style(SURFACE))
        ]
        .spacing(16)
        .width(Length::Fill)
        .into()
    }

    fn resources_page(&self) -> Element<'_, Message> {
        let heading = page_heading(
            "Resources",
            "Inspect the resource folders found in your selected server.",
        );
        let Some(server) = self.selected.and_then(|i| self.servers.get(i)) else {
            return container(
                column![
                    heading,
                    empty_callout(
                        "Choose a server first",
                        "Add a local FiveM folder to inspect its resource directories.",
                        Message::Navigate(Page::Servers),
                        "Go to servers"
                    )
                ]
                .spacing(24),
            )
            .padding([34, 38])
            .width(Length::Fill)
            .into();
        };
        let filter = text_input("Filter resources by name", &self.resource_query)
            .on_input(Message::ResourceQueryChanged)
            .padding(11)
            .size(13);
        let mut items = column![].spacing(6);
        for resource in &server.resources {
            if !self.resource_query.is_empty()
                && !resource
                    .to_lowercase()
                    .contains(&self.resource_query.to_lowercase())
            {
                continue;
            }
            items = items.push(
                container(
                    row![
                        text(resource.clone()).size(14).color(TEXT),
                        Space::new().width(Length::Fill),
                        text("FOLDER").size(11).color(MUTED)
                    ]
                    .align_y(Alignment::Center),
                )
                .padding([13, 15])
                .width(Length::Fill)
                .style(|_| bottom_rule(SURFACE)),
            );
        }
        let visible_count = server
            .resources
            .iter()
            .filter(|resource| {
                self.resource_query.is_empty()
                    || resource
                        .to_lowercase()
                        .contains(&self.resource_query.to_lowercase())
            })
            .count();
        let body: Element<'_, Message> = if server.resources.is_empty() {
            text("No resource folders were found inside this server’s resources directory.")
                .size(14)
                .color(SECONDARY)
                .into()
        } else if visible_count == 0 {
            text("No resources match this filter. Clear the field to show every resource.")
                .size(14)
                .color(SECONDARY)
                .into()
        } else {
            items.into()
        };
        container(
            column![
                heading,
                text(server.path.clone()).size(12).color(MUTED),
                filter,
                text(format!("{visible_count} resources"))
                    .size(12)
                    .color(SECONDARY),
                body
            ]
            .spacing(18),
        )
        .padding([34, 38])
        .width(Length::Fill)
        .into()
    }

    fn agent_page(&self, page: Page) -> Element<'_, Message> {
        let (title, body) = match page {
            Page::Chat => (
                "Chat",
                "Connect the NOXES agent and sign in to chat with your server.",
            ),
            Page::Players => (
                "Players",
                "Player activity appears after the NOXES agent is connected.",
            ),
            Page::Changes => (
                "Changes",
                "Proposed file changes and review history appear after the agent is connected.",
            ),
            Page::Errors => (
                "Error analysis",
                "Error summaries are available after the NOXES agent is connected.",
            ),
            Page::Console => (
                "Console",
                "Console output is available when the NOXES agent is connected.",
            ),
            _ => (
                page.title(),
                "This workspace feature needs the NOXES agent connection.",
            ),
        };
        let (detail, action, label) = if self.selected.is_some() {
            (
                "This Rust preview does not connect the NOXES agent yet. Agent-backed work continues in the current Tauri app; this workspace can still inspect local resources.",
                Message::Navigate(Page::Resources),
                "Review local resources",
            )
        } else {
            (
                "The agent connection flow is not available in this Rust preview yet. Add a folder to inspect its local resources.",
                Message::Navigate(Page::Servers),
                "Go to servers",
            )
        };
        container(
            column![
                page_heading(title, body),
                empty_callout("Agent not connected", detail, action, label)
            ]
            .spacing(27),
        )
        .padding([34, 38])
        .width(Length::Fill)
        .into()
    }

    fn settings_page(&self) -> Element<'_, Message> {
        container(
            column![
                page_heading("Settings", "Desktop behavior and workspace storage."),
                container(
                    column![
                        text("Using this preview")
                            .size(16)
                            .font(inter(iced::font::Weight::Semibold))
                            .color(TEXT),
                        text("Add a local FiveM folder from Servers, then review its resource directories here. Folder scanning does not change server files.")
                            .size(14)
                            .color(SECONDARY),
                        text("Chat, players, changes, console, account, and billing still use the current Tauri app while their Rust connection and sign-in flows are ported.")
                            .size(14)
                            .color(SECONDARY),
                        text("The scan animation follows your Windows animation preference.")
                            .size(13)
                            .color(MUTED),
                    ]
                    .spacing(12),
                )
                .padding(20)
                .width(Length::Fill)
                .style(|_| surface_style(SURFACE)),
                container(
                    column![
                        text("Workspace data")
                            .size(16)
                            .font(inter(iced::font::Weight::Semibold))
                            .color(TEXT),
                        text(data_path().display().to_string())
                            .size(12)
                            .color(SECONDARY),
                        text("Folder paths and scanned resource names are stored locally on this device.")
                            .size(13)
                            .color(MUTED),
                        button(text("Open storage folder").size(13).color(TEXT))
                            .on_press(Message::OpenWorkspaceFolder)
                            .padding([9, 12])
                            .style(|_, status| secondary_style(status)),
                    ]
                    .spacing(10),
                )
                .padding(20)
                .width(Length::Fill)
                .style(|_| surface_style(SURFACE))
            ]
            .spacing(24),
        )
        .padding([34, 38])
        .width(Length::Fill)
        .into()
    }

    fn server_settings_page(&self) -> Element<'_, Message> {
        let Some(server) = self.selected.and_then(|i| self.servers.get(i)) else {
            return container(
                column![
                    page_heading(
                        "Server settings",
                        "Review the local folder registered in this workspace."
                    ),
                    empty_callout(
                        "Choose a server first",
                        "Add a FiveM folder to see its local settings.",
                        Message::Navigate(Page::Servers),
                        "Go to servers"
                    )
                ]
                .spacing(24),
            )
            .padding([34, 38])
            .width(Length::Fill)
            .into();
        };
        container(column![
            page_heading("Server settings", "Local folder details registered on this device."),
            container(column![
                text(server.name.clone()).size(18).font(inter(iced::font::Weight::Semibold)).color(TEXT),
                text(server.path.clone()).size(13).color(SECONDARY),
                text(format!("Framework hint: {}", server.framework)).size(13).color(SECONDARY),
                text("Agent connection settings will appear here when the desktop agent flow is ported.").size(13).color(MUTED),
            ].spacing(12)).padding(20).width(Length::Fill).style(|_| surface_style(SURFACE))
        ].spacing(24)).padding([34, 38]).width(Length::Fill).into()
    }

    fn account_page(&self, billing: bool) -> Element<'_, Message> {
        let (title, description) = if billing {
            (
                "Billing",
                "Plan and subscription details appear after you sign in to NOXES.",
            )
        } else {
            (
                "Account",
                "Your NOXES account and sign-in state will appear here.",
            )
        };
        container(column![
            page_heading(title, description),
            empty_callout("Sign-in is not connected", "This Rust preview does not create a Clerk session. Use the current Tauri app for account and billing work while the browser sign-in path is being ported.", Message::Navigate(Page::Servers), "Go to servers")
        ].spacing(24)).padding([34, 38]).width(Length::Fill).into()
    }
}

fn page_heading(title: &str, description: &str) -> Element<'static, Message> {
    column![
        text(title.to_owned())
            .size(32)
            .font(display_font())
            .color(TEXT),
        text(description.to_owned()).size(15).color(SECONDARY)
    ]
    .spacing(8)
    .into()
}

fn empty_callout(
    title: &'static str,
    detail: &'static str,
    action: Message,
    action_label: &'static str,
) -> Element<'static, Message> {
    container(
        column![
            text(title)
                .size(21)
                .font(inter(iced::font::Weight::Semibold))
                .color(TEXT),
            text(detail).size(14).color(SECONDARY),
            button(text(action_label).size(14).color(TEXT))
                .on_press(action)
                .padding([11, 15])
                .style(|_, s| secondary_style(s))
        ]
        .spacing(14),
    )
    .padding(24)
    .width(Length::Fill)
    .style(|_| surface_style(SURFACE))
    .into()
}

fn section(label: &'static str) -> Element<'static, Message> {
    text(label)
        .size(11)
        .font(inter(iced::font::Weight::Semibold))
        .color(MUTED)
        .into()
}

fn status_tag(label: &str, color: Color) -> Element<'static, Message> {
    container(
        text(label.to_owned())
            .size(11)
            .font(inter(iced::font::Weight::Semibold))
            .color(color),
    )
    .padding([6, 9])
    .style(|_| surface_style(SURFACE))
    .into()
}

fn system_row(label: &'static str, value: &str) -> Element<'static, Message> {
    row![
        text(label).size(12).color(MUTED),
        Space::new().width(Length::Fill),
        text(value.to_owned()).size(12).color(SECONDARY),
    ]
    .align_y(Alignment::Center)
    .into()
}

fn nav_icon(page: Page, color: Color) -> Element<'static, Message> {
    let path = match page {
        Page::Servers => "M4 15.5 12 4l8 11.5M6.5 13v7h11v-7M10 20v-5h4v5",
        Page::Resources => "M3.5 6.5h7l2 2h8v9.5h-17zM3.5 9h17",
        Page::ServerSettings => "M12 3.5 20 7v5c0 4.5-3.5 7.5-8 9-4.5-1.5-8-4.5-8-9V7zM9 12h6M12 9v6",
        Page::Chat => "M4 5.5h16v11H9l-5 3zM8 9h8M8 13h5",
        Page::Players => "M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 20c.5-3.4 2.8-5.2 7-5.2s6.5 1.8 7 5.2",
        Page::Changes => "M5 5h14v14H5zM8 9h8M8 12h5M8 15h7M17 4v4",
        Page::Errors => "M12 3 21 19H3zM12 9v4M12 16.5v.2",
        Page::Console => "M4 5h16v14H4zM7 9l3 3-3 3M12 15h5",
        Page::Billing => "M4 6h16v12H4zM4 10h16M8 15h3",
        Page::Account => "M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 20c.5-3.4 2.8-5.2 7-5.2s6.5 1.8 7 5.2",
        Page::Settings => "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4",
    };
    let hex = format!(
        "#{:02X}{:02X}{:02X}",
        (color.r * 255.0) as u8,
        (color.g * 255.0) as u8,
        (color.b * 255.0) as u8
    );
    let source = format!(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"{hex}\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"{path}\"/></svg>"
    );
    svg(SvgHandle::from_memory(source.into_bytes()))
        .width(Length::Fixed(18.0))
        .height(Length::Fixed(18.0))
        .into()
}

fn terrain_svg(phase: usize, scanning: bool) -> String {
    use std::fmt::Write as _;

    let mut source = String::from(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 800 430\" preserveAspectRatio=\"xMidYMid meet\"><rect width=\"800\" height=\"430\" fill=\"#0D0F10\"/><g fill=\"none\" stroke=\"#F4F1E9\" stroke-opacity=\".44\" stroke-width=\".8\">",
    );
    let height_at = |i: usize, j: usize| {
        let x = i as f64 / 20.0;
        let y = j as f64 / 20.0;
        let ridge_a = (-(((x - 0.48).powi(2) * 17.0) + ((y - 0.40).powi(2) * 25.0))).exp();
        let ridge_b = (-(((x - 0.72).powi(2) * 33.0) + ((y - 0.65).powi(2) * 19.0))).exp();
        let ridge_c = (-(((x - 0.25).powi(2) * 22.0) + ((y - 0.72).powi(2) * 34.0))).exp();
        ridge_a * 0.88 + ridge_b * 0.48 + ridge_c * 0.28
    };
    let point = |i: usize, j: usize| {
        let z = height_at(i, j);
        let x = 400.0 + (i as f64 - j as f64) * 16.0;
        let y = 204.0 + (i as f64 + j as f64 - 20.0) * 6.6 - z * 82.0;
        (x, y)
    };
    for i in 0..=20 {
        let mut d = String::new();
        for j in 0..=20 {
            let (x, y) = point(i, j);
            let _ = write!(d, "{} {:.1},{:.1}", if j == 0 { "M" } else { "L" }, x, y);
        }
        let _ = write!(source, "<path d=\"{d}\"/>");
    }
    for j in 0..=20 {
        let mut d = String::new();
        for i in 0..=20 {
            let (x, y) = point(i, j);
            let _ = write!(d, "{} {:.1},{:.1}", if i == 0 { "M" } else { "L" }, x, y);
        }
        let _ = write!(source, "<path d=\"{d}\"/>");
    }
    let angle = phase as f64 / 100.0 * std::f64::consts::TAU;
    let marker_x = 400.0 + angle.cos() * 277.0;
    let marker_y = 204.0 + angle.sin() * 103.0;
    let sweep = if scanning {
        let sweep_x = 92.0 + phase as f64 / 100.0 * 616.0;
        format!(
            "<path d=\"M {sweep_x:.1} 106v224\" stroke=\"#E83708\" stroke-width=\"1\" stroke-opacity=\".58\"/><circle cx=\"{sweep_x:.1}\" cy=\"106\" r=\"2.5\" fill=\"#E83708\"/><circle cx=\"{sweep_x:.1}\" cy=\"330\" r=\"2.5\" fill=\"#E83708\"/>"
        )
    } else {
        String::new()
    };
    let _ = write!(
        source,
        "</g><ellipse cx=\"400\" cy=\"204\" rx=\"282\" ry=\"112\" fill=\"none\" stroke=\"#414548\" stroke-width=\"1\" stroke-dasharray=\"2 7\"/>{sweep}<path d=\"M {marker_x:.1} {marker_y:.1}h 20m-10-10v20\" stroke=\"#E83708\" stroke-width=\"1.5\"/><circle cx=\"{marker_x:.1}\" cy=\"{marker_y:.1}\" r=\"3.5\" fill=\"#E83708\"/><path d=\"M38 363h52m-52 7h28m650-14h34\" stroke=\"#E83708\" stroke-width=\"1\" stroke-opacity=\".76\"/><text x=\"38\" y=\"349\" fill=\"#83827B\" font-family=\"Inter\" font-size=\"9\" letter-spacing=\"2\">ELEVATION / FIELD 01</text><text x=\"740\" y=\"380\" fill=\"#83827B\" font-family=\"Inter\" font-size=\"9\" letter-spacing=\"1\">N</text></svg>"
    );
    source
}

fn panel_style(color: Color) -> ContainerStyle {
    ContainerStyle {
        background: Some(Background::Color(color)),
        text_color: Some(TEXT),
        ..ContainerStyle::default()
    }
}
fn right_rule(color: Color) -> ContainerStyle {
    ContainerStyle {
        background: Some(Background::Color(color)),
        border: Border {
            color: LINE,
            width: 1.0,
            radius: 0.0.into(),
        },
        ..panel_style(color)
    }
}
fn surface_style(color: Color) -> ContainerStyle {
    ContainerStyle {
        background: Some(Background::Color(color)),
        border: Border {
            color: LINE,
            width: 1.0,
            radius: 3.0.into(),
        },
        ..panel_style(color)
    }
}
fn bottom_rule(color: Color) -> ContainerStyle {
    ContainerStyle {
        background: Some(Background::Color(color)),
        border: Border {
            color: LINE,
            width: 0.0,
            radius: 0.0.into(),
        },
        ..panel_style(color)
    }
}
fn circle_style(color: Color) -> ContainerStyle {
    ContainerStyle {
        background: Some(Background::Color(color)),
        border: Border {
            color,
            width: 0.0,
            radius: 50.0.into(),
        },
        ..ContainerStyle::default()
    }
}
fn button_style(status: Status, selected: bool) -> button_module::Style {
    let bg = if selected {
        Color::from_rgba8(232, 55, 8, 0.13)
    } else if matches!(status, Status::Hovered) {
        SURFACE
    } else {
        PANEL
    };
    button_module::Style {
        background: Some(Background::Color(bg)),
        text_color: BG,
        border: Border {
            color: if selected { ACCENT } else { bg },
            width: if selected { 1.0 } else { 0.0 },
            radius: 3.0.into(),
        },
        ..button_module::Style::default()
    }
}
fn primary_style(status: Status) -> button_module::Style {
    button_module::Style {
        background: Some(Background::Color(if matches!(status, Status::Hovered) {
            Color::from_rgb8(243, 82, 32)
        } else {
            ACCENT
        })),
        text_color: Color::from_rgb8(0, 0, 0),
        border: Border {
            color: ACCENT,
            width: 1.0,
            radius: 3.0.into(),
        },
        ..button_module::Style::default()
    }
}
fn secondary_style(status: Status) -> button_module::Style {
    button_module::Style {
        background: Some(Background::Color(if matches!(status, Status::Hovered) {
            SURFACE
        } else {
            PANEL
        })),
        text_color: SECONDARY,
        border: Border {
            color: LINE,
            width: 1.0,
            radius: 3.0.into(),
        },
        ..button_module::Style::default()
    }
}
fn danger_style(status: Status) -> button_module::Style {
    button_module::Style {
        background: Some(Background::Color(if matches!(status, Status::Hovered) {
            Color::from_rgb8(156, 42, 27)
        } else {
            Color::from_rgb8(112, 38, 29)
        })),
        text_color: TEXT,
        border: Border {
            color: Color::from_rgb8(156, 62, 45),
            width: 1.0,
            radius: 3.0.into(),
        },
        ..button_module::Style::default()
    }
}

fn data_path() -> PathBuf {
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join("Noxes")
        .join("rust-servers.json")
}
fn load_servers() -> Result<Vec<Server>, String> {
    let path = data_path();
    let data = match std::fs::read(&path) {
        Ok(data) => data,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => {
            return Err(format!("Could not read {}: {error}", path.display()));
        }
    };
    serde_json::from_slice(&data)
        .map_err(|error| format!("Saved workspace data is invalid: {error}"))
}
fn save_servers(servers: &[Server]) -> Result<(), String> {
    let path = data_path();
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Could not save the workspace: {e}"))?;
    }
    let data = serde_json::to_vec_pretty(servers)
        .map_err(|e| format!("Could not save the workspace: {e}"))?;
    std::fs::write(path, data).map_err(|e| format!("Could not save the workspace: {e}"))
}

#[cfg(windows)]
fn open_in_explorer(path: &Path) -> Result<(), String> {
    std::process::Command::new("explorer.exe")
        .arg(path)
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("Could not open this folder in File Explorer: {error}"))
}

#[cfg(not(windows))]
fn open_in_explorer(_path: &Path) -> Result<(), String> {
    Err("File Explorer is available in the Windows build.".into())
}

fn inspect_server(path: &Path, cancel: &AtomicBool) -> Result<Server, String> {
    if !path.is_dir() {
        return Err("Choose a folder that still exists and is accessible.".into());
    }
    if cancel.load(Ordering::Relaxed) {
        return Err("Folder scan cancelled.".into());
    }
    let resource_dir = [path.join("resources"), path.join("server-data/resources")]
        .into_iter()
        .find(|p| p.is_dir());
    let cfg_path = [path.join("server.cfg"), path.join("server-data/server.cfg")]
        .into_iter()
        .find(|p| p.is_file());
    if resource_dir.is_none() && cfg_path.is_none() {
        return Err("This folder has no server.cfg or resources directory. Choose the FiveM server data folder.".into());
    }
    let mut resources = Vec::new();
    if let Some(dir) = resource_dir.as_ref() {
        let entries = std::fs::read_dir(dir)
            .map_err(|error| format!("Could not read the resources folder: {error}"))?;
        for entry in entries {
            if cancel.load(Ordering::Relaxed) {
                return Err("Folder scan cancelled.".into());
            }
            let entry = entry.map_err(|error| format!("Could not inspect a resource: {error}"))?;
            if entry
                .file_type()
                .map_err(|error| format!("Could not inspect a resource: {error}"))?
                .is_dir()
            {
                if let Some(name) = entry.file_name().to_str() {
                    resources.push(name.to_owned());
                }
            }
        }
        resources.sort_unstable_by_key(|name| name.to_lowercase());
    }
    let has_server_cfg = cfg_path.is_some();
    let cfg = cfg_path
        .map(|p| {
            std::fs::read_to_string(p)
                .map_err(|error| format!("Could not read server.cfg: {error}"))
        })
        .transpose()?
        .unwrap_or_default()
        .to_lowercase();
    let framework = if cfg.contains("qb-core") || cfg.contains("qbcore") {
        "QBCore"
    } else if cfg.contains("es_extended") {
        "ESX"
    } else {
        "Unknown"
    };
    let name = path
        .file_name()
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("FiveM server")
        .to_owned();
    Ok(Server {
        name,
        path: path.to_string_lossy().into_owned(),
        framework: framework.into(),
        resources,
        has_server_cfg,
    })
}

#[cfg(windows)]
fn choose_server_folder() -> Result<Option<PathBuf>, String> {
    use windows_sys::Win32::System::Com::CoTaskMemFree;
    use windows_sys::Win32::UI::Shell::{
        SHBrowseForFolderW, SHGetPathFromIDListW, BIF_NEWDIALOGSTYLE, BIF_RETURNONLYFSDIRS,
        BROWSEINFOW,
    };
    let title: Vec<u16> = "Choose the FiveM server data folder"
        .encode_utf16()
        .chain(Some(0))
        .collect();
    let mut display = [0u16; 260];
    let mut info = BROWSEINFOW {
        pszDisplayName: display.as_mut_ptr(),
        lpszTitle: title.as_ptr(),
        ulFlags: BIF_NEWDIALOGSTYLE | BIF_RETURNONLYFSDIRS,
        ..Default::default()
    };
    unsafe {
        let pidl = SHBrowseForFolderW(&mut info);
        if pidl.is_null() {
            return Ok(None);
        }
        let mut buffer = [0u16; 32768];
        let ok = SHGetPathFromIDListW(pidl, buffer.as_mut_ptr());
        CoTaskMemFree(pidl.cast());
        if ok == 0 {
            return Err("Windows could not read that folder path. Please choose it again.".into());
        }
        let len = buffer.iter().position(|c| *c == 0).unwrap_or(buffer.len());
        Ok(Some(PathBuf::from(String::from_utf16_lossy(
            &buffer[..len],
        ))))
    }
}
#[cfg(not(windows))]
fn choose_server_folder() -> Result<Option<PathBuf>, String> {
    Err("The native folder picker is available in the Windows build.".into())
}

#[cfg(windows)]
fn system_animations_enabled() -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SystemParametersInfoW, SPI_GETCLIENTAREAANIMATION,
    };
    let mut enabled = 1u32;
    unsafe {
        SystemParametersInfoW(
            SPI_GETCLIENTAREAANIMATION,
            0,
            (&mut enabled as *mut u32).cast(),
            0,
        );
    }
    enabled != 0
}
#[cfg(not(windows))]
fn system_animations_enabled() -> bool {
    true
}
