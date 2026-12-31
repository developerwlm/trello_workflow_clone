export default function SkylineBackdrop({ compact = false }) {
  return (
    <svg
      viewBox="0 0 800 320"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        display: 'block',
      }}
    >
      <defs>
        <linearGradient id={compact ? 'skyGlowCompact' : 'skyGlowFull'} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0954A8" stopOpacity="0.18" />
          <stop offset="62%" stopColor="#0C74C4" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#081426" stopOpacity="0.72" />
        </linearGradient>
      </defs>

      {/* Twilight horizon wash */}
      <rect width="800" height="320" fill={`url(#${compact ? 'skyGlowCompact' : 'skyGlowFull'})`} />

      {/* Distant mid-layer city silhouettes */}
      <path
        d="M0 320V232H34V205H72V238H110V188H148V225H190V174H224V222H260V194H298V230H344V198H384V234H422V186H460V215H510V172H546V218H590V192H634V226H680V196H726V228H762V206H800V320Z"
        fill="#0A213F"
        opacity="0.75"
      />

      {/* Signature spire & twin towers silhouette */}
      <g fill="#081931" opacity="0.92">
        {/* Left tall tower */}
        <rect x="134" y="96" width="26" height="224" rx="2" />
        <polygon points="147,56 141,96 153,96" />

        {/* Observation tower */}
        <rect x="278" y="132" width="6" height="188" />
        <ellipse cx="281" cy="128" rx="14" ry="7" />
        <rect x="280" y="98" width="2" height="26" />

        {/* Twin towers center-right */}
        <rect x="444" y="108" width="20" height="212" rx="2" />
        <polygon points="454,78 447,108 461,108" />
        <rect x="478" y="108" width="20" height="212" rx="2" />
        <polygon points="488,78 481,108 495,108" />
        <rect x="464" y="164" width="14" height="5" />

        {/* Right supertall */}
        <rect x="738" y="72" width="38" height="248" rx="3" />
        <polygon points="757,36 746,72 768,72" />
      </g>

      {/* Foreground skyline blocks */}
      <path
        d="M0 320V256H52V226H96V260H156V216H202V252H248V212H292V248H346V208H396V246H438V220H498V254H544V204H598V242H648V218H698V248H744V224H800V320Z"
        fill="#061224"
        opacity="0.96"
      />

      {/* Subtle warm & cyan skyline window lights */}
      <g fill="#7CC4FF" opacity="0.55">
        <rect x="142" y="114" width="4" height="3" />
        <rect x="148" y="128" width="5" height="3" />
        <rect x="140" y="148" width="6" height="3" />
        <rect x="256" y="226" width="8" height="3" />
        <rect x="358" y="222" width="10" height="3" />
        <rect x="450" y="124" width="4" height="3" />
        <rect x="484" y="124" width="4" height="3" />
        <rect x="450" y="142" width="5" height="3" />
        <rect x="484" y="142" width="5" height="3" />
        <rect x="556" y="220" width="9" height="3" />
        <rect x="748" y="92" width="6" height="3" />
        <rect x="758" y="106" width="6" height="3" />
        <rect x="746" y="122" width="8" height="3" />
        <rect x="752" y="144" width="10" height="3" />
      </g>
      <g fill="#FCD34D" opacity="0.45">
        <rect x="64" y="242" width="6" height="2" />
        <rect x="166" y="234" width="7" height="2" />
        <rect x="312" y="262" width="8" height="2" />
        <rect x="410" y="260" width="7" height="2" />
        <rect x="614" y="252" width="8" height="2" />
        <rect x="668" y="236" width="6" height="2" />
        <rect x="750" y="168" width="7" height="2" />
      </g>
    </svg>
  );
}
