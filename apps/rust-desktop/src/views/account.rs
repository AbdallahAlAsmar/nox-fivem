//! Account & Billing view — fixed browser OAuth via `www.noxes.dev/desktop-auth`
//! plus optional manual token paste fallback (kept cleanly separated from the WS device token).

use crate::theme;
use crate::widgets;
use crate::Message;
use iced::font::Weight;
use iced::widget::{button, column, container, row, scrollable, text, Space};
use iced::{Alignment, Element, Length};

pub struct AccountProps<'a> {
    pub billing: bool,
    pub signed_in: bool,
    pub auth_email: Option<&'a str>,
    pub web_url: &'a str,
    pub oauth_signing_in: bool,
    pub oauth_status: Option<&'a str>,
    pub manual_token_open: bool,
    pub manual_token_draft: &'a str,
    pub cloud_server_count: usize,
}

pub fn view<'a>(p: AccountProps<'a>) -> Element<'a, Message> {
    let (title, subtitle) = if p.billing {
        (
            "Billing",
            "Cloud compute usage and plan status are tied to your NOXES web account.",
        )
    } else {
        (
            "Account",
            "Sign in via your browser using the NOXES web bridge (www.noxes.dev/desktop-auth).",
        )
    };

    let status_badge = if p.signed_in {
        widgets::status_badge(
            p.auth_email.unwrap_or("Signed in"),
            theme::SUCCESS,
            theme::TEXT_BODY,
        )
    } else if p.oauth_signing_in {
        widgets::status_badge("Waiting for browser…", theme::WARNING, theme::TEXT_BODY)
    } else {
        widgets::status_badge("Signed out", theme::TEXT_MUTED, theme::TEXT_SECONDARY)
    };

    let mut auth_card = column![
        row![
            column![
                text(if p.signed_in {
                    p.auth_email.unwrap_or("Signed in to Noxes Cloud")
                } else {
                    "Sign in to Noxes Cloud"
                })
                .size(16)
                .font(theme::sans(Weight::Medium))
                .color(theme::TEXT),
                text(if p.signed_in {
                    "Active Noxes Cloud account"
                } else {
                    "Connect your browser session to use Noxes Cloud"
                })
                .size(12)
                .color(theme::TEXT_MUTED),
            ]
            .spacing(3),
            Space::new().width(Length::Fill),
            status_badge,
        ]
        .align_y(Alignment::Center),
        text(if p.signed_in {
            format!(
                "Live Cloud chat, server sync, and auto-pairing are active ({} cloud server(s) found).",
                p.cloud_server_count
            )
        } else {
            format!(
                "Opens {}/desktop-auth in your default browser and securely hands your session back to 127.0.0.1:18234.",
                p.web_url.trim_end_matches('/')
            )
        })
        .size(13)
        .color(theme::TEXT_SECONDARY),
    ]
    .spacing(12);

    if let Some(msg) = p.oauth_status {
        auth_card = auth_card.push(
            text(msg.to_owned())
                .size(12)
                .font(theme::mono(Weight::Normal))
                .color(theme::TEXT_BODY),
        );
    }

    let mut actions = row![].spacing(10).align_y(Alignment::Center);
    if p.signed_in {
        actions = actions
            .push(
                button(
                    text("Sync cloud servers")
                        .size(13)
                        .font(theme::sans(Weight::Medium))
                        .color(theme::CANVAS),
                )
                .on_press(Message::SyncCloudServers)
                .padding([9, 14])
                .style(|_, s| theme::btn_primary(s)),
            )
            .push(
                button(text("Sign out").size(13).color(theme::TEXT_SECONDARY))
                    .on_press(Message::SignOut)
                    .padding([9, 14])
                    .style(|_, s| theme::btn_secondary(s)),
            );
    } else {
        actions = actions
            .push(
                button(
                    text(if p.oauth_signing_in {
                        "Waiting for browser…"
                    } else {
                        "Sign in with browser"
                    })
                    .size(13)
                    .font(theme::sans(Weight::Medium))
                    .color(theme::CANVAS),
                )
                .on_press(Message::StartBrowserSignIn)
                .padding([9, 16])
                .style(|_, s| theme::btn_primary(s)),
            )
            .push(
                button(
                    text(if p.manual_token_open {
                        "Hide token input"
                    } else {
                        "Paste Clerk token"
                    })
                    .size(13)
                    .color(theme::TEXT_SECONDARY),
                )
                .on_press(Message::ToggleManualToken)
                .padding([9, 14])
                .style(|_, s| theme::btn_secondary(s)),
            );
    }
    auth_card = auth_card.push(actions);

    if !p.signed_in && p.manual_token_open {
        auth_card = auth_card.push(widgets::hairline_h()).push(
            column![
                widgets::field_block(
                    "Clerk session JWT (fallback if web bridge is unavailable)",
                    "eyJhbGciOiJSUzI1NiIs…",
                    p.manual_token_draft,
                    Message::ManualTokenChanged,
                    true,
                ),
                button(
                    text("Save token & connect")
                        .size(12)
                        .font(theme::sans(Weight::Medium))
                        .color(theme::TEXT),
                )
                .on_press(Message::ApplyManualToken)
                .padding([7, 14])
                .style(|_, s| theme::btn_secondary(s)),
            ]
            .spacing(10),
        );
    }

    let mut content = column![
        widgets::page_header(title, subtitle),
        container(auth_card)
            .padding(22)
            .width(Length::Fill)
            .style(|_| theme::card(theme::SURFACE, 8.0)),
    ]
    .spacing(20)
    .max_width(760)
    .width(Length::Fill);

    if p.billing {
        content = content.push(
            container(
                column![
                    text("Manage subscription")
                        .size(14)
                        .font(theme::sans(Weight::Medium))
                        .color(theme::TEXT),
                    text("Plan tiers, monthly AI cost caps, and invoices live on the web dashboard.")
                        .size(13)
                        .color(theme::TEXT_SECONDARY),
                    button(
                        text("Open billing in browser")
                            .size(13)
                            .color(theme::TEXT),
                    )
                    .on_press(Message::OpenWebBilling)
                    .padding([8, 14])
                    .style(|_, s| theme::btn_secondary(s)),
                ]
                .spacing(10),
            )
            .padding(20)
            .width(Length::Fill)
            .style(|_| theme::card(theme::SURFACE, 8.0)),
        );
    }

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
