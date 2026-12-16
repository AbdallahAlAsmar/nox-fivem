//! Searchable local FiveM resource index with crisp 1px row hairlines.

use crate::icons::Icon;
use crate::storage::LocalServer;
use crate::theme;
use crate::widgets;
use crate::{Message, Page};
use iced::font::Weight;
use iced::widget::{column, container, row, scrollable, text, text_input, Space};
use iced::{Alignment, Element, Length};

pub fn view<'a>(server: Option<&'a LocalServer>, query: &'a str) -> Element<'a, Message> {
    let header = widgets::page_header(
        "Resources",
        "Inspect local resource directories found inside your selected FiveM server.",
    );

    let Some(srv) = server else {
        return scrollable(
            container(
                column![
                    header,
                    widgets::empty_state(
                        Icon::Resources,
                        "Choose a server first",
                        "Add a FiveM server-data folder under Servers to browse its resources.",
                        "Go to Servers",
                        Message::Navigate(Page::Servers),
                    ),
                ]
                .spacing(20),
            )
            .padding([24, 32])
            .width(Length::Fill),
        )
        .width(Length::Fill)
        .height(Length::Fill)
        .style(theme::scroll_style)
        .into();
    };

    let q_lower = query.to_lowercase();
    let matches: Vec<&String> = srv
        .resources
        .iter()
        .filter(|r| q_lower.is_empty() || r.to_lowercase().contains(&q_lower))
        .collect();

    let mut list = column![].width(Length::Fill);
    for (idx, name) in matches.iter().enumerate() {
        if idx > 0 {
            list = list.push(widgets::hairline_h());
        }
        list = list.push(
            container(
                row![
                    text((*name).clone())
                        .size(13)
                        .font(theme::mono(Weight::Normal))
                        .color(theme::TEXT),
                    Space::new().width(Length::Fill),
                    widgets::mono_tag("resource", theme::TEXT_MUTED),
                ]
                .align_y(Alignment::Center),
            )
            .padding([10, 14])
            .width(Length::Fill),
        );
    }

    let body: Element<'a, Message> = if matches.is_empty() {
        container(
            text(if srv.resources.is_empty() {
                "No resource folders found in this server."
            } else {
                "No resources match your filter."
            })
            .size(13)
            .color(theme::TEXT_MUTED),
        )
        .padding(20)
        .into()
    } else {
        container(list)
            .width(Length::Fill)
            .style(|_| theme::card(theme::SURFACE, 8.0))
            .into()
    };

    scrollable(
        container(
            column![
                header,
                row![
                    text_input("Filter resources…", query)
                        .on_input(Message::ResourceQueryChanged)
                        .padding([9, 12])
                        .size(13)
                        .style(theme::input_style)
                        .width(Length::Fill),
                    widgets::mono_tag(format!("{} shown", matches.len()), theme::TEXT_SECONDARY),
                ]
                .spacing(10)
                .align_y(Alignment::Center),
                body,
            ]
            .spacing(18),
        )
        .padding([24, 32])
        .width(Length::Fill),
    )
    .width(Length::Fill)
    .height(Length::Fill)
    .style(theme::scroll_style)
    .into()
}
