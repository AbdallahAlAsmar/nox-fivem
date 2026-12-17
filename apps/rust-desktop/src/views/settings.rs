//! Settings view — clean workspace & agent connection status, local storage,
//! and an optional collapsed-by-default Advanced section.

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
    pub advanced_open: bool,
    pub error: Option<&'a str>,
}

pub fn view<'a>(p: SettingsProps<'a>) -> Element<'a, Message> {
    let _ = p.capabilities;
    let mut content = column![
        widgets::page_header(
            "Settings",
            "Workspace connection, automatic agent pairing, and local storage.",
        ),
    ]
    .spacing(20)
    .max_width(780)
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

    let status_badge = if p.agent_online {
        widgets::status_badge("Agent online", theme::SUCCESS, theme::TEXT_BODY)
    } else if p.agent_connecting {
        widgets::status_badge("Connecting…", theme::WARNING, theme::TEXT_BODY)
    } else if p.signed_in {
        widgets::status_badge("Cloud ready", theme::TEXT_MUTED, theme::TEXT_SECONDARY)
    } else {
        widgets::status_badge("Sign in required", theme::TEXT_MUTED, theme::TEXT_SECONDARY)
    };

    let mut actions = row![].spacing(8).align_y(Alignment::Center);
    if p.signed_in {
        actions = actions.push(
            button(
                text("Auto-pair workspace")
                    .size(13)
                    .font(theme::sans(Weight::Medium))
                    .color(theme::CANVAS),
            )
            .on_press(Message::AutoPairAgent)
            .padding([8, 14])
            .style(|_, s| theme::btn_primary(s)),
        );
    }
    actions = actions.push(
        button(
            text(if p.agent_connecting {
                "Connecting…"
            } else if p.agent_online {
                "Reconnect"
            } else {
                "Connect"
            })
            .size(13)
            .color(theme::TEXT),
        )
        .on_press(Message::ConnectAgent)
        .padding([8, 14])
        .style(|_, s| theme::btn_secondary(s)),
    );
    if p.agent_online {
        actions = actions.push(
            button(text("Disconnect").size(13).color(theme::TEXT_SECONDARY))
                .on_press(Message::DisconnectAgent)
                .padding([8, 14])
                .style(|_, s| theme::btn_ghost(s)),
        );
    }
    actions = actions.push(Space::new().width(Length::Fill)).push(
        button(
            text(if p.advanced_open {
                "Hide advanced"
            } else {
                "Advanced"
            })
            .size(12)
            .color(theme::TEXT_MUTED),
        )
        .on_press(Message::ToggleAdvancedSettings)
        .padding([6, 10])
        .style(|_, s| theme::btn_ghost(s)),
    );

    let mut cloud_card = column![
        row![
            text("Noxes Cloud & Agent")
                .size(15)
                .font(theme::sans(Weight::Medium))
                .color(theme::TEXT),
            Space::new().width(Length::Fill),
            status_badge,
        ]
        .align_y(Alignment::Center),
        text("Sign in under Account to pair your FiveM server automatically. Escrow (.fxap) files are protected and never inspected.")
            .size(13)
            .color(theme::TEXT_SECONDARY),
        actions,
    ]
    .spacing(12);

    if p.advanced_open {
        cloud_card = cloud_card.push(widgets::hairline_h()).push(
            column![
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
                    "Device Session Token",
                    "Auto-filled by Auto-pair workspace",
                    p.session_token,
                    Message::SessionTokenChanged,
                    true,
                ),
                button(text("Save advanced config").size(12).color(theme::TEXT))
                    .on_press(Message::SaveAgentConfig)
                    .padding([7, 12])
                    .style(|_, s| theme::btn_secondary(s)),
            ]
            .spacing(10),
        );
    }

    content = content.push(
        container(cloud_card)
            .padding(20)
            .width(Length::Fill)
            .style(|_| theme::card(theme::SURFACE, 8.0)),
    );

    let data_file = storage::data_path().display().to_string();
    content = content.push(
        container(
            column![
                text("Local storage")
                    .size(15)
                    .font(theme::sans(Weight::Medium))
                    .color(theme::TEXT),
                text(format!("Saved server list: {data_file}"))
                    .size(12)
                    .font(theme::mono(Weight::Normal))
                    .color(theme::TEXT_MUTED),
                button(text("Open workspace folder").size(13).color(theme::TEXT))
                    .on_press(Message::OpenWorkspaceFolder)
                    .padding([8, 14])
                    .style(|_, s| theme::btn_secondary(s)),
            ]
            .spacing(10),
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
