//! Error analysis view — native static verifier (fxmanifest, CfxLua, SQL, NUI, Selene, luac54).

use crate::icons::{self, Icon};
use crate::theme;
use crate::widgets;
use crate::Message;
use iced::font::Weight;
use iced::widget::{button, column, container, row, scrollable, text, Space};
use iced::{Alignment, Element, Length};

pub fn view<'a>(reports: &'a [noxes_core::VerificationReport]) -> Element<'a, Message> {
    let total_errors: usize = reports
        .iter()
        .flat_map(|r| &r.diagnostics)
        .filter(|d| d.severity == noxes_core::Severity::Error)
        .count();
    let total_warns: usize = reports
        .iter()
        .flat_map(|r| &r.diagnostics)
        .filter(|d| d.severity == noxes_core::Severity::Warning)
        .count();
    let passed_count = reports.iter().filter(|r| r.passed).count();

    let mut content = column![
        row![
            widgets::page_header(
                "Error analysis",
                "Run static verification (fxmanifest, CfxLua, SQL, NUI, Selene, luac54) across your server.",
            ),
            Space::new().width(Length::Fill),
            button(
                row![
                    icons::render(Icon::Shield, theme::CANVAS, 14.0),
                    text("Run verification")
                        .size(13)
                        .font(theme::sans(Weight::Medium))
                        .color(theme::CANVAS),
                ]
                .spacing(7)
                .align_y(Alignment::Center),
            )
            .on_press(Message::RunVerifyServer)
            .padding([8, 14])
            .style(|_, s| theme::btn_primary(s)),
        ]
        .align_y(Alignment::Center),
    ]
    .spacing(18)
    .width(Length::Fill);

    if reports.is_empty() {
        content = content.push(widgets::empty_state(
            Icon::Errors,
            "No verification run yet",
            "Click Run verification to scan up to 15 local resources in your selected FiveM server without editing any files.",
            "Run verification",
            Message::RunVerifyServer,
        ));
    } else {
        content = content.push(
            row![
                widgets::status_badge(
                    format!("{passed_count}/{} passed", reports.len()),
                    theme::SUCCESS,
                    theme::TEXT_BODY,
                ),
                widgets::status_badge(
                    format!("{total_errors} errors"),
                    if total_errors == 0 {
                        theme::SUCCESS
                    } else {
                        theme::DANGER
                    },
                    theme::TEXT_BODY,
                ),
                widgets::status_badge(
                    format!("{total_warns} warnings"),
                    if total_warns == 0 {
                        theme::TEXT_MUTED
                    } else {
                        theme::WARNING
                    },
                    theme::TEXT_BODY,
                ),
            ]
            .spacing(8),
        );

        let mut list = column![].spacing(10).width(Length::Fill);
        for rep in reports {
            let mut block = column![
                row![
                    icons::render(
                        if rep.passed { Icon::Check } else { Icon::Alert },
                        if rep.passed {
                            theme::SUCCESS
                        } else {
                            theme::DANGER
                        },
                        15.0
                    ),
                    text(rep.resource_path.clone())
                        .size(13)
                        .font(theme::mono(Weight::Medium))
                        .color(theme::TEXT),
                    Space::new().width(Length::Fill),
                    widgets::mono_tag(
                        if rep.passed { "passed" } else { "failed" },
                        if rep.passed {
                            theme::SUCCESS
                        } else {
                            theme::DANGER
                        },
                    ),
                ]
                .spacing(8)
                .align_y(Alignment::Center),
                text(rep.summary.clone())
                    .size(12)
                    .color(theme::TEXT_SECONDARY),
            ]
            .spacing(6);

            for d in rep.diagnostics.iter().take(8) {
                let d_color = match d.severity {
                    noxes_core::Severity::Error => theme::DANGER,
                    noxes_core::Severity::Warning => theme::WARNING,
                    noxes_core::Severity::Info => theme::TEXT_SECONDARY,
                };
                block = block.push(
                    text(format!(
                        "[{}] {} · {} — {}",
                        d.tool, d.file, d.rule, d.message
                    ))
                    .size(11)
                    .font(theme::mono(Weight::Normal))
                    .color(d_color),
                );
            }

            list = list.push(
                container(block)
                    .padding(14)
                    .width(Length::Fill)
                    .style(|_| theme::card(theme::SURFACE, 8.0)),
            );
        }
        content = content.push(list);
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
