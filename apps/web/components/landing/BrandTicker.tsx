const PHRASES = [
  'WORLDS IN MOTION',
  'COMPLEXITY MOVES · CLARITY IS AUTHORED',
  'BUILT FOR CREATORS. NOT CONSUMERS.',
];

function TickerGroup() {
  return (
    <div className="brand-ticker-group">
      {PHRASES.map((phrase) => (
        <span key={phrase} className="inline-flex items-center gap-8 whitespace-nowrap">
          <span>{phrase}</span>
          <span aria-hidden="true" className="text-[#E83708]">/</span>
        </span>
      ))}
    </div>
  );
}

/** Continuous left-to-right ticker strip. */
export default function BrandTicker() {
  return (
    <div
      aria-hidden="true"
      className="brand-ticker relative z-10 border-y border-[#23262B] bg-[#0E1013] py-3.5"
    >
      <div className="brand-ticker-track">
        <TickerGroup />
        <TickerGroup />
      </div>
    </div>
  );
}
