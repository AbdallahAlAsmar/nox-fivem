//! Settings & Server Pairing view — Cloud endpoints, one-click Auto-Pair,
//! WS agent controls, toolchain capabilities, escrow safety policy, and storage.

use crate::storage;
use crate::theme;
use crate::widgets;
use crate::Message;
use iced::font::Weight;
use iced::widget::{button, column, container, row, scrollable, text, Space};
use iced::{Alignment, Element, Length};

pub struct SettingsProps<'a> {
    pub capabilities: &'a noxes_core::CapabilityReport,
    pub orchestrator_url: &'a str,
    pub web_url: &'a str,
    pub server_id: &'a str,
    pub device_id: &'a str,
    pub session_token: &'a str,
    pub agent_connecting: bool,
    pub agent_online: bool,
    pub signed_in: bool,
    pub error: Option<&'a str>,
}

pub fn view<'a>(p: SettingsProps<'a>) -> Element<'a, Message> {
    let mut content = column![
        widgets::page_header(
            "Settings",
            "Configure Cloud Studio endpoints, WS agent pairing, toolchain detection, and local storage.",
        ),
    ]
    .spacing(20)
    .max_width(860)
    .width(Length::Fill);

    if let Some(err) = p.error {
        content = content.push(widgets::inline_banner(
            err,
            theme::ERROR_BG,
            theme::ERROR_BORDER,
            theme::TEXT,
            None,
        ));
    }

    // --- Cloud endpoints & WS agent pairing ---
    let mut pairing_actions = row![
        button(
            text("Save config")
                .size(13)
                .color(theme::TEXT),
        )
        .on_press(Message::SaveAgentConfig)
        .padding([8, 14])
        .style(|_, s| theme::btn_secondary(s)),
        button(
            text(if p.agent_connecting {
                "Connecting…"
            } else if p.agent_online {
                "Reconnect agent"
            } else {
                "Connect agent"
            })
            .size(13)
            .font(theme::sans(Weight::Medium))
            .color(theme::CANVAS),
        )
        .on_press(Message::ConnectAgent)
        .padding([8, 14])
        .style(|_, s| theme::btn_primary(s)),
    ]
    .spacing(8)
    .align_y(Alignment::Center);

    if p.signed_in {
        pairing_actions = pairing_actions.push(
            button(
                text("Auto-pair from account")
                    .size(13)
                    .color(theme::TEXT),
            )
            .on_press(Message::AutoPairAgent)
            .padding([8, 14])
            .style(|_, s| theme::btn_secondary(s)),
        );
    }

    if p.agent_online {
        pairing_actions = pairing_actions.push(
            button(text("Disconnect").size(13).color(theme::TEXT_SECONDARY))
                .on_press(Message::DisconnectAgent)
                .padding([8, 14])
                .style(|_, s| theme::btn_ghost(s)),
        );
    }

    content = content.push(
        container(
            column![
                text("Cloud & agent connection")
                    .size(15)
                    .font(theme::sans(Weight::Medium))
                    .color(theme::TEXT),
                row![
                    widgets::field_block(
                        "Orchestrator API URL",
                        "https://api.noxes.dev",
                        p.orchestrator_url,
                        Message::OrchestratorUrlChanged,
                        false,
                    ),
                    widgets::field_block(
                        "Web Sign-In URL",
                        "https://www.noxes.dev",
                        p.web_url,
                        Message::WebUrlChanged,
                        false,
                    ),
                ]
                .spacing(12),
                row![
                    widgets::field_block(
                        "Cloud Server ID",
                        "srv_...",
                        p.server_id,
                        Message::ServerIdChanged,
                        false,
                    ),
                    widgets::field_block(
                        "Agent Device ID",
                        "dev_...",
                        p.device_id,
                        Message::DeviceIdChanged,
                        false,
                    ),
                ]
                .spacing(12),
                widgets::field_block(
                    "WS Device Session Token (separate from Account sign-in JWT)",
                    "Auto-filled by Auto-pair from account",
                    p.session_token,
                    Message::SessionTokenChanged,
                    true,
                ),
                pairing_actions,
            ]
            .spacing(12),
        )
        .padding(20)
        .width(Length::Fill)
        .style(|_| theme::card(theme::SURFACE, 8.0)),
    );

    // --- Toolchain & policy matrix ---
    let mut tools = column![].spacing(0).width(Length::Fill);
    for (idx, t) in p.capabilities.tools.iter().enumerate() {
        if idx > 0 {
            tools = tools.push(widgets::hairline_h());
        }
        let (badge, color) = if t.available {
            ("local", theme::SUCCESS)
        } else if t.cloud_managed {
            ("cloud", theme::TEXT_BODY)
        } else {
            ("optional", theme::TEXT_MUTED)
        };
        tools = tools.push(
            container(
                row![
                    container(widgets::mono_tag(badge, color)).width(Length::Fixed(86.0)),
                    text(t.label.clone())
                        .size(13)
                        .color(theme::TEXT)
                        .width(Length::Fixed(210.0)),
                    text(t.note.clone()).size(12).color(theme::TEXT_MUTED),
                ]
                .spacing(12)
                .align_y(Alignment::Center),
            )
            .padding([9, 0]),
        );
    }

    content = content.push(
        container(
            column![
                row![
                    text("Studio toolchain & safety policy")
                        .size(15)
                        .font(theme::sans(Weight::Medium))
                        .color(theme::TEXT),
                    Space::new().width(Length::Fill),
                    widgets::mono_tag(
                        if p.capabilities.escrow_blocked {
                            "escrow blocked"
                        } else {
                            "escrow check"
                        },
                        theme::SUCCESS,
                    ),
                ]
                .align_y(Alignment::Center),
                text("FiveM Escrow (.fxap) inspection is strictly blocked. CodeWalker and PyMateria are never bundled in Noxes Cloud.")
                    .size(12)
                    .color(theme::TEXT_SECONDARY),
                widgets::hairline_h(),
                tools,
            ]
            .spacing(12),
        )
        .padding(20)
        .width(Length::Fill)
        .style(|_| theme::card(theme::SURFACE, 8.0)),
    );

    // --- Local storage ---
    content = content.push(
        container(
            row![
                column![
                    text("Local workspace storage")
                        .size(14)
                        .font(theme::sans(Weight::Medium))
                        .color(theme::TEXT),
                    text(storage::data_path().display().to_string())
                        .size(12)
                        .font(theme::mono(Weight::Normal))
                        .color(theme::TEXT_MUTED),
                ]
                .spacing(4),
                Space::new().width(Length::Fill),
                button(text("Open folder").size(13).color(theme::TEXT))
                    .on_press(Message::OpenWorkspaceFolder)
                    .padding([8, 14])
                    .style(|_, s| theme::btn_secondary(s)),
            ]
            .align_y(Alignment::Center),
        )
        .padding(20)
        .width(Length::Fill)
        .style(|_| theme::card(theme::SURFACE, 8.0)),
    );

    scrollable(
        container(content)
            .padding([24, 32])
            .width(Length::Fill),
    )
    .width(Length::Fill)
    .height(Length::Fill)
    .style(theme::scroll_style)
    .into()
}
