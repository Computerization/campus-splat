import { useI18n } from '../i18n'

type Height = 'high' | 'mid' | 'low'

const poses = {
  high: {
    x: 68, y: 17, tilt: 30, elbow: '49 28', wrist: '64 19',
    zh: '高机位，手举过头顶，竖屏手机向下俯拍约 30°',
    en: 'High position. Hold the phone vertically above your head and aim down about 30 degrees.',
  },
  mid: {
    x: 77, y: 63, tilt: 0, elbow: '59 76', wrist: '73 65',
    zh: '中机位，手机竖握在胸前，镜头水平朝前',
    en: 'Middle position. Hold the phone vertically at chest height and aim straight ahead.',
  },
  low: {
    x: 70, y: 93, tilt: -30, elbow: '53 83', wrist: '68 96',
    zh: '低机位，手机竖握在胯部，镜头向上仰拍约 30°',
    en: 'Low position. Hold the phone vertically at hip height and aim up about 30 degrees.',
  },
} as const

export function CaptureHeightFigure({ height }: { height: Height }) {
  const { lang } = useI18n()
  const pose = poses[height]
  const ink = 'var(--text, #242424)'
  const paper = 'var(--surface, #fff)'
  const accent = 'var(--accent-ink, #414141)'
  const arm = `M43 59 L${pose.elbow} L${pose.wrist}`

  return (
    <svg viewBox="0 0 150 140" width="150" height="140" role="img"
      aria-label={pose[lang]} style={{ display: 'block', maxWidth: '100%', height: 'auto' }}
      strokeLinejoin="round" strokeLinecap="round">
      {/* The dashed horizontal stays fixed as the phone and sightline tilt together. */}
      <g transform={`translate(${pose.x} ${pose.y})`}>
        {pose.tilt !== 0 && <path d="M8 0 H65" stroke="var(--muted, #666)" strokeDasharray="3 4" />}
        <g transform={`rotate(${pose.tilt})`}>
          <path d="M3 0 L60 -12 L60 12 Z" fill={accent} opacity=".14" />
          <path d="M7 0 H57 m-6 -4 6 4 -6 4" fill="none" stroke={accent} strokeWidth="2.4" />
        </g>
      </g>

      {/* Side profile faces the same way as the camera. */}
      <g fill="var(--surface-alt, #eee)" stroke={ink} strokeWidth="2">
        <path d="M32 50 L32 46 Q25 42 26 35 Q26 27 34 26 Q43 25 45 33
          L45 35 L49 40 L45 41 Q46 46 41 47 L41 53 Z" />
        <path d="M29 33 Q27 38 30 41 Q24 39 25 33 Q26 25 34 25
          Q42 24 45 31 Q40 30 37 33 Q35 36 32 35 Z" fill={ink} />
        <path d="M31 50 Q37 53 41 50 Q49 52 49 63 L46 83 L47 92
          Q38 96 27 92 L29 78 L27 65 Q25 55 31 50 Z" />
        <path d="M28 92 Q38 95 46 91 L44 111 L48 130 L53 133 L43 133
          L36 112 L34 103 L31 115 L28 130 L33 133 L22 133 L23 114 Z" />
      </g>
      <path d={arm} fill="none" stroke={ink} strokeWidth="8" />
      <path d={arm} fill="none" stroke={paper} strokeWidth="4" />
      <g transform={`translate(${pose.x} ${pose.y}) rotate(${pose.tilt})`}>
        <rect x="-4" y="-10" width="8" height="20" rx="2" fill={ink} />
        <path d="M-1 -6 V-3" stroke={paper} strokeWidth="1.5" />
        <path d="M-4 2 L-1 3 L-1 6 L-4 6" fill={paper} stroke={ink} strokeWidth="1.4" />
      </g>
    </svg>
  )
}
