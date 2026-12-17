//! Live Cloud Players view backed by `GET /api/servers/:serverId/players`.

use crate::icons::{self, Icon};
use crate::theme;
use crate::widgets;
use crate::{Message, Page};
use iced::font::Weight;
use iced::widget::{button, column, container, row, scrollable, text, Space};
use iced::{Alignment, Element, Length};

pub fn view<'a>(
    players: &'a [noxes_core::RemotePlayer],
    signed_in: bool,
    agent_online: bool,
) -> Element<'a, Message> {
    let mut header = row![
        widgets::page_header(
            "Players",
            "Inspect live players synced from your paired FiveM agent via Noxes Cloud.",
        ),
        Space::new().width(Length::Fill),
    ]
    .align_y(Alignment::Center);

    if signed_in && !players.is_empty() {
        header = header.push(
            button(
                row![
                    icons::render(Icon::Refresh, theme::TEXT, 14.0),
                    text("Refresh").size(13).color(theme::TEXT),
                ]
                .spacing(7)
                .align_y(Alignment::Center),
            )
            .on_press(Message::RefreshPlayers)
            .padding([8, 12])
            .style(|_, s| theme::btn_secondary(s)),
        );
    }

    let mut content = column![header].spacing(18).width(Length::Fill);

    if !signed_in {
        content = content.push(widgets::empty_state(
            Icon::Players,
            "Sign in to view live players",
            "Player rosters come from your paired Cloud agent. Sign in under Account to query your server.",
            "Go to Account",
            Message::Navigate(Page::Account),
        ));
    } else if players.is_empty() {
        let msg = if agent_online {
            "No active players reported right now. Click Refresh to query the server."
        } else {
            "Connect your live WS agent under Settings to stream player activity from FXServer."
        };
        content = content.push(widgets::empty_state(
            Icon::Players,
            "No player entries",
            msg,
            if agent_online {
                "Refresh players"
            } else {
                "Open Settings"
            },
            if agent_online {
                Message::RefreshPlayers
            } else {
                Message::Navigate(Page::Settings)
            },
        ));
    } else {
        let mut table = column![].width(Length::Fill);
        for (idx, p) in players.iter().enumerate() {
            if idx > 0 {
                table = table.push(widgets::hairline_h());
            }
            table = table.push(
                container(
                    row![
                        column![
                            text(p.name.clone())
                                .size(13)
                                .font(theme::sans(Weight::Medium))
                                .color(theme::TEXT),
                            text(p.player_id.clone())
                                .size(11)
                                .font(theme::mono(Weight::Normal))
                                .color(theme::TEXT_MUTED),
                        ]
                        .spacing(2),
                        Space::new().width(Length::Fill),
                        widgets::mono_tag(
                            if p.is_banned { "banned" } else { "active" },
                            if p.is_banned {
                                theme::DANGER
                            } else {
                                theme::SUCCESS
                            },
                        ),
                    ]
                    .align_y(Alignment::Center),
                )
                .padding([12, 16]),
            );
        }
        content = content.push(
            container(table)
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
