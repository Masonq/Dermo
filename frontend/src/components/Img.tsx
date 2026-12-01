import { useState } from 'react'
import { IconBottle } from '@tabler/icons-react'

// shop images come from many hosts; a neutral placeholder covers broken ones
export default function Img({ src, alt }: { src: string; alt: string }) {
  const [bad, setBad] = useState(!src)
  if (bad) return <div className="img-ph"><IconBottle size={34} stroke={1.3} /></div>
  return <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />
}
