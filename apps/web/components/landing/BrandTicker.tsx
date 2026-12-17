const PHRASES = ['PROMPTS', 'FIVEM', 'YOUR CALL'];

/** Two identical, viewport-wide halves make the loop boundary seamless. */
export default function BrandTicker() {
  return (
    <div
      aria-hidden="true"
      className="brand-ticker relative z-10 w-full border-y border-[#23262B] bg-[#0E1013] py-3.5"
    >
      <div className="brand-ticker-track">
        {[0, 1].map((group) => (
          <div key={group} className="brand-ticker-group whitespace-nowrap">
            {Array.from({ length: 4 }, (_, repetition) => (
              PHRASES.map((phrase) => (
                <span key={`${repetition}-${phrase}`} className="inline-flex shrink-0 items-center gap-8">
                  <span>{phrase}</span>
                  <span className="text-[#E83708]">/</span>
                </span>
              ))
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
