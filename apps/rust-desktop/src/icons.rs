//! Consistent 1.5px-stroke vector SVG icons (zero emoji, zero unicode glyphs).

use iced::widget::svg::Handle as SvgHandle;
use iced::widget::svg;
use iced::{Color, Element, Length};

#[derive(Debug, Clone, Copy)]
pub enum Icon {
    Chat,
    Studio3D,
    Changes,
    Errors,
    Servers,
    Resources,
    Console,
    Players,
    Account,
    Billing,
    Settings,
    Send,
    Plus,
    Folder,
    Refresh,
    Shield,
    Check,
    Alert,
}

pub fn render<'a, M: 'a>(icon: Icon, color: Color, size: f32) -> Element<'a, M> {
    let path = match icon {
        Icon::Chat => "M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-5 4V6z",
        Icon::Studio3D => "M12 3 20.5 7.7v8.6L12 21l-8.5-4.7V7.7L12 3zM12 12l8.5-4.3M12 12v9M12 12 3.5 7.7",
        Icon::Changes => "M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9",
        Icon::Errors => "M12 3.5 21 19.5H3L12 3.5zM12 9.5v4.5M12 16.8v.2",
        Icon::Servers => "M4 5h16v5H4zM4 14h16v5H4zM8 7.5h.01M8 16.5h.01",
        Icon::Resources => "M3.5 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2V7z",
        Icon::Console => "M4 5h16v14H4zM7.5 9.5l3 2.5-3 2.5M12.5 14.5h4",
        Icon::Players => "M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 20c.5-3.3 2.8-5 7-5s6.5 1.7 7 5",
        Icon::Account => "M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5.5 20a6.5 6.5 0 0 1 13 0",
        Icon::Billing => "M3.5 6.5h17v11h-17zM3.5 10.5h17M7.5 14.5h3",
        Icon::Settings => "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4",
        Icon::Send => "M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z",
        Icon::Plus => "M12 5v14M5 12h14",
        Icon::Folder => "M3.5 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2V7z",
        Icon::Refresh => "M20 11a8 8 0 1 0 2 5.3M20 5v6h-6",
        Icon::Shield => "M12 3 20 6.5V12c0 4.6-3.3 7.8-8 9-4.7-1.2-8-4.4-8-9V6.5L12 3zM9 12l2 2 4-4",
        Icon::Check => "M5 12.5 9.5 17 19 7",
        Icon::Alert => "M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 8v4M12 15.8v.2",
    };
    let hex = format!(
        "#{:02X}{:02X}{:02X}",
        (color.r.clamp(0.0, 1.0) * 255.0) as u8,
        (color.g.clamp(0.0, 1.0) * 255.0) as u8,
        (color.b.clamp(0.0, 1.0) * 255.0) as u8
    );
    let source = format!(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"{hex}\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"{path}\"/></svg>"
    );
    svg(SvgHandle::from_memory(source.into_bytes()))
        .width(Length::Fixed(size))
        .height(Length::Fixed(size))
        .into()
}
