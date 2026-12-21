import { Bar, Dot, Drawing, Frame, Outline, Path, Stop, Words } from '@taughtly/shared-ui';

const STEPS = ['Open', 'Type', 'Click', 'Read'];

/** A skill stays on one website, and has no way to save anything there. */
export function Limits() {
  return (
    <Drawing width={416} height={136} className="mt-10">
      <Frame x={17} y={1} width={326} height={134} radius={12} />
      <Words x={37} y={32} mono>
        portal.example
      </Words>
      <Path d="M1 80H384M211 80V42q0-14 14-14H238" />
      {STEPS.map((step, index) => (
        <g key={step}>
          <Dot x={55 + index * 78} y={80} />
          <Words x={55 + index * 78} y={110} middle>
            {step}
          </Words>
        </g>
      ))}
      <Stop x={240} y={28} />
      <Frame x={261} y={14} width={62} height={28} blank />
      <Words x={292} y={33} middle>
        Save
      </Words>
      <Dot x={386} y={80} kind="main" />
      <Words x={386} y={110} middle>
        Answer
      </Words>
    </Drawing>
  );
}

const FOLDER = 'M121 24a5 5 0 0 1 5-5h18l8 9h40a5 5 0 0 1 5 5v38a5 5 0 0 1-5 5H126a5 5 0 0 1-5-5Z';

export function Unzip() {
  return (
    <Drawing width={208} height={88}>
      <Outline d="M1 11a5 5 0 0 1 5-5h30l17 17v54a5 5 0 0 1-5 5H6a5 5 0 0 1-5-5Z" />
      <path d="M27 14V74" strokeDasharray="1 7" strokeWidth="6" className="stroke-line-strong" />
      <Outline d={FOLDER} />
      <Path d="M53 52H159" />
      <Dot x={159} y={52} kind="main" />
    </Drawing>
  );
}

export function DeveloperMode() {
  return (
    <Drawing width={208} height={88}>
      <Frame x={1} y={6} width={206} height={34} />
      <Words x={14} y={27.5} mono>
        chrome://extensions
      </Words>
      <Words x={1} y={73}>
        Developer mode
      </Words>
      <rect x="167" y="56" width="40" height="24" rx="12" className="fill-accent" />
      <circle cx="195" cy="68" r="7" className="fill-on-accent" />
    </Drawing>
  );
}

export function RightFolder() {
  return (
    <Drawing width={208} height={88}>
      <Outline d="M1 9a6 6 0 0 1 6-6h48l10 11h136a6 6 0 0 1 6 6v60a6 6 0 0 1-6 6H7a6 6 0 0 1-6-6Z" />
      <Bar x={40} y={29} width={62} height={5} />
      <Dot x={22} y={51} kind="main" />
      <Words x={40} y={55.5} mono>
        manifest.json
      </Words>
      <Bar x={40} y={69} width={84} height={5} />
    </Drawing>
  );
}

export function EnterCode() {
  return (
    <Drawing width={208} height={88}>
      <Frame x={1} y={14} width={104} height={60} />
      <Bar x={13} y={27} width={40} height={5} />
      {[0, 1, 2, 3, 5, 6, 7, 8].map((place) => (
        <Bar key={place} x={13 + place * 9} y={46} width={5} height={14} solid />
      ))}
      <Frame x={143} y={1} width={64} height={86} />
      <Bar x={149} y={7} width={52} height={18} solid />
      <Frame x={151} y={42} width={48} height={22} radius={4} blank />
      <Path d="M94 53H175" />
      <Dot x={175} y={53} kind="main" />
    </Drawing>
  );
}
