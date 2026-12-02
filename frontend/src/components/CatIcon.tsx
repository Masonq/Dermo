import { IconHanger, IconJacket, IconShirt, IconShirtSport, IconShoe, IconSunglasses, IconSwimming } from '@tabler/icons-react'

/** Line icons for categories, drawn in the same 24px / round-stroke style as Tabler. */
const PATHS: Record<string, string[]> = {
  cizme: ['M7 3h6v10l5 2.2a2 2 0 0 1 1.2 1.8V19H7z', 'M7 19H5', 'M7 15h12.2'],
  sandale: ['M9 3C6.5 3 5 5.6 5 10s1.2 11 4 11 4-6.6 4-11-1.5-7-4-7z', 'M6.2 9.5 9 7.5l2.8 2', 'M15 6.5c1.8 0 3 2 3 5.5s-.9 8.5-3 8.5'],
  cipele: ['M3 15.5c0-2.2.7-4 1.6-5.5l3.6 2.2 4.3 1.1 5.6.8c1.8.3 2.9 1.4 2.9 2.9V18H3z', 'M3 18h18', 'M10 12.5l1-2'],
  farmerke: ['M7 3h10l1 18h-4.6L12 10l-1.4 11H6z', 'M7 6.5h10', 'M14.5 6.5c0 1.5.8 2.5 2.4 2.7'],
  pantalone: ['M7 3h10l1 18h-4.6L12 9l-1.4 12H6z', 'M7 6h10', 'M12 3v6'],
  sortsevi: ['M6 5h12l1 11h-5.2L12 10l-1.8 6H5z', 'M6 8h12'],
  haljine: ['M9.5 3h5l-.5 4.5L19 21H5l5-13.5z', 'M10 7.5h4'],
  suknje: ['M7.5 5h9L20 19H4z', 'M7 8.5h10'],
  duksevi: ['M9 4.5a3 3 0 0 0 6 0', 'M9 4.5 4 7.5 5.5 12 7 11v9h10v-9l1.5 1L20 7.5l-5-3', 'M11 8v3', 'M13 8v3', 'M9.5 16h5'],
  dzemperi: ['M9 4h6l5 3-1 8.5h-2V20H7v-4.5H5L4 7z', 'M9 4c0 1.4 1.3 2.4 3 2.4S15 5.4 15 4', 'M7 18h10'],
  kosulje: ['M9 3l3 3.5L15 3l5 3-2 5h-2v10H8V11H6L4 6z', 'M12 6.5V21', 'M9 3l-1 4 4-.5', 'M15 3l1 4-4-.5'],
  sakoi: ['M8 3h8l4 3v15H4V6z', 'M8 3l4 8.5L16 3', 'M12 11.5V21', 'M7 15h2.5'],
  torbe: ['M5 8h14l-1.2 13H6.2z', 'M9 10V6.5a3 3 0 0 1 6 0V10'],
  donji_ves: ['M4 7.5c2.6 0 4.6 1.4 5.4 4.3L12 11l2.6.8c.8-2.9 2.8-4.3 5.4-4.3V12c0 2.4-1.9 4.3-4.2 4.3-1.6 0-2.8-.8-3.8-2-1 1.2-2.2 2-3.8 2C5.9 16.3 4 14.4 4 12z'],
}

const TABLER: Record<string, typeof IconShoe> = {
  patike: IconShoe,
  jakne: IconJacket,
  trenerke: IconShirtSport,
  majice: IconShirt,
  kupaci: IconSwimming,
  aksesoari: IconSunglasses,
}

export default function CatIcon({ k, size = 20 }: { k: string; size?: number }) {
  const T = TABLER[k]
  if (T) return <T size={size} stroke={1.8} />
  const p = PATHS[k]
  if (!p) return <IconHanger size={size} stroke={1.8} />
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {p.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}
