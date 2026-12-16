//! FXServer console log tailing viewer with SCRIPT ERROR highlighting.

use crate::icons::Icon;
use crate::theme;
use crate::widgets;
use crate::Message;
use iced::font::Weight;
use iced::widget::{button, column, container, row, scrollable, text, text_input};
use iced::{Element, Length};

pub fn view<'a>(
    log_path: &'a str,
    lines: &'a [noxes_core::ConsoleLogEntry],
    error: Option<&'a str>,
) -> Element<'a, Message> {
    let mut content = column![
        widgets::page_header(
            "Console",
            "Tail a local FXServer console log file with SCRIPT ERROR classification.",
        ),
        row![
            text_input(r"D:\FiveM\server-data\fxserver.log", log_path)
                .on_input(Message::ConsoleLogPathChanged)
                .on_submit(Message::TailConsole)
                .padding([9, 12])
                .size(13)
                .font(theme::mono(Weight::Normal))
                .style(theme::input_style)
                .width(Length::Fill),
            button(
                text("Tail log")
                    .size(13)
                    .font(theme::sans(Weight::Medium))
                    .color(theme::CANVAS),
            )
            .on_press(Message::TailConsole)
            .padding([9, 16])
            .style(|_, s| theme::btn_primary(s)),
        ]
        .spacing(10),
    ]
    .spacing(18)
    .width(Length::Fill);

    if let Some(err) = error {
        content = content.push(widgets::inline_banner(
            err,
            theme::ERROR_BG,
            theme::ERROR_BORDER,
            theme::TEXT,
            None,
        ));
    }

    if lines.is_empty() {
        content = content.push(widgets::empty_state(
            Icon::Console,
            "No log lines loaded",
            "Paste the path to an FXServer console log file and click Tail log to inspect the latest 80 lines.",
            "Load log",
            Message::TailConsole,
        ));
    } else {
        let mut log_col = column![].spacing(4).width(Length::Fill);
        for entry in lines {
            let color = match entry.level {
                noxes_core::LogLevel::Error => theme::DANGER,
                noxes_core::LogLevel::Warn => theme::WARNING,
                _ => theme::TEXT_BODY,
            };
            log_col = log_col.push(
                text(entry.message.clone())
                    .size(12)
                    .font(theme::mono(Weight::Normal))
                    .color(color),
            );
        }
        content = content.push(
            container(log_col)
                .padding(16)
                .width(Length::Fill)
                .style(|_| theme::card(theme::SIDEBAR, 8.0)),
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
