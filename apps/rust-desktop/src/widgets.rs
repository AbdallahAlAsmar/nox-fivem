//! Reusable Precision Foundry UI primitives.

use crate::icons::{self, Icon};
use crate::theme;
use iced::font::Weight;
use iced::widget::{button, column, container, row, text, text_input, Space};
use iced::{Alignment, Color, Element, Length};

pub fn page_header<'a, M: 'a>(title: &str, subtitle: &str) -> Element<'a, M> {
    column![
        text(title.to_owned().to_uppercase())
            .size(30)
            .font(theme::display())
            .color(theme::TEXT),
        text(subtitle.to_owned())
            .size(14)
            .font(theme::sans(Weight::Normal))
            .color(theme::TEXT_SECONDARY),
    ]
    .spacing(4)
    .into()
}

pub fn nav_item<'a, M: Clone + 'a>(
    label: &'static str,
    icon: Icon,
    active: bool,
    on_press: M,
) -> Element<'a, M> {
    let icon_color = if active { theme::ACCENT } else { theme::TEXT_SECONDARY };
    let text_color = if active { theme::TEXT } else { theme::TEXT_SECONDARY };
    let weight = if active { Weight::Medium } else { Weight::Normal };

    let indicator = container(Space::new())
        .width(Length::Fixed(3.0))
        .height(Length::Fixed(18.0))
        .style(move |_| {
            theme::flat(if active {
                theme::ACCENT
            } else {
                Color::TRANSPARENT
            })
        });

    button(
        row![
            indicator,
            icons::render(icon, icon_color, 16.0),
            text(label).size(13).font(theme::sans(weight)).color(text_color),
            Space::new().width(Length::Fill),
        ]
        .spacing(10)
        .align_y(Alignment::Center)
        .width(Length::Fill),
    )
    .on_press(on_press)
    .padding([7, 8])
    .width(Length::Fill)
    .style(move |_, status| theme::btn_nav(status, active))
    .into()
}

pub fn group_label<'a, M: 'a>(label: &'static str) -> Element<'a, M> {
    container(
        text(label.to_uppercase())
            .size(11)
            .font(theme::sans(Weight::Semibold))
            .color(theme::TEXT_MUTED),
    )
    .padding([12, 12])
    .into()
}

pub fn status_badge<'a, M: 'a>(
    label: impl Into<String>,
    dot_color: Color,
    text_color: Color,
) -> Element<'a, M> {
    container(
        row![
            container(Space::new())
                .width(Length::Fixed(6.0))
                .height(Length::Fixed(6.0))
                .style(move |_| theme::dot(dot_color)),
            text(label.into())
                .size(11)
                .font(theme::mono(Weight::Medium))
                .color(text_color),
        ]
        .spacing(7)
        .align_y(Alignment::Center),
    )
    .padding([5, 10])
    .style(|_| theme::pill(theme::SURFACE, theme::BORDER, 6.0))
    .into()
}

pub fn mono_tag<'a, M: 'a>(label: impl Into<String>, color: Color) -> Element<'a, M> {
    container(
        text(label.into())
            .size(11)
            .font(theme::mono(Weight::Medium))
            .color(color),
    )
    .padding([3, 8])
    .style(|_| theme::pill(theme::ELEVATED, theme::BORDER, 4.0))
    .into()
}

pub fn kv_row<'a, M: 'a>(key: &'static str, value: impl Into<String>) -> Element<'a, M> {
    row![
        text(key).size(12).color(theme::TEXT_MUTED),
        Space::new().width(Length::Fill),
        text(value.into())
            .size(12)
            .font(theme::mono(Weight::Normal))
            .color(theme::TEXT_BODY),
    ]
    .align_y(Alignment::Center)
    .width(Length::Fill)
    .into()
}

pub fn field_block<'a, M: Clone + 'a>(
    label: &'static str,
    placeholder: &'static str,
    value: &str,
    on_input: impl Fn(String) -> M + 'a,
    secure: bool,
) -> Element<'a, M> {
    column![
        text(label)
            .size(12)
            .font(theme::sans(Weight::Medium))
            .color(theme::TEXT_SECONDARY),
        text_input(placeholder, value)
            .on_input(on_input)
            .secure(secure)
            .padding([9, 12])
            .size(13)
            .font(theme::mono(Weight::Normal))
            .style(theme::input_style),
    ]
    .spacing(6)
    .width(Length::Fill)
    .into()
}

pub fn empty_state<'a, M: Clone + 'a>(
    icon: Icon,
    title: &'static str,
    detail: &'static str,
    action_label: &'static str,
    on_action: M,
) -> Element<'a, M> {
    container(
        column![
            icons::render(icon, theme::TEXT_MUTED, 22.0),
            text(title)
                .size(15)
                .font(theme::sans(Weight::Semibold))
                .color(theme::TEXT),
            text(detail).size(13).color(theme::TEXT_SECONDARY),
            Space::new().height(Length::Fixed(4.0)),
            button(
                text(action_label)
                    .size(13)
                    .font(theme::sans(Weight::Medium))
                    .color(theme::TEXT),
            )
            .on_press(on_action)
            .padding([8, 14])
            .style(|_, s| theme::btn_secondary(s)),
        ]
        .spacing(8)
        .max_width(480),
    )
    .padding(24)
    .width(Length::Fill)
    .style(|_| theme::card(theme::SURFACE, 8.0))
    .into()
}

pub fn inline_banner<'a, M: Clone + 'a>(
    message: impl Into<String>,
    bg: Color,
    border: Color,
    text_color: Color,
    action: Option<(&'static str, M)>,
) -> Element<'a, M> {
    let mut r = row![
        text(message.into()).size(12).color(text_color),
        Space::new().width(Length::Fill),
    ]
    .spacing(12)
    .align_y(Alignment::Center);

    if let Some((label, msg)) = action {
        r = r.push(
            button(
                text(label)
                    .size(12)
                    .font(theme::sans(Weight::Medium))
                    .color(theme::TEXT),
            )
            .on_press(msg)
            .padding([6, 12])
            .style(|_, s| theme::btn_secondary(s)),
        );
    }

    container(r)
        .padding([10, 14])
        .width(Length::Fill)
        .style(move |_| theme::card_border(bg, border, 6.0))
        .into()
}

pub fn hairline_v<'a, M: 'a>() -> Element<'a, M> {
    container(Space::new())
        .width(Length::Fixed(1.0))
        .height(Length::Fill)
        .style(|_| theme::flat(theme::BORDER))
        .into()
}

pub fn hairline_h<'a, M: 'a>() -> Element<'a, M> {
    container(Space::new())
        .width(Length::Fill)
        .height(Length::Fixed(1.0))
        .style(|_| theme::flat(theme::BORDER))
        .into()
}
