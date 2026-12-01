import { IconHeart } from '@tabler/icons-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, rsdShort, type Card } from '../api'
import ProductCard, { CardSkeleton } from '../components/ProductCard'
import { sizeParams, useFavs, useProfile } from '../state'

export default function Favorites() {
  const favs = useFavs()
  const profile = useProfile()
  const [items, setItems] = useState<Card[] | null>(null)
  const ids = useMemo(() => favs.map((f) => f.id), [favs])
  const idKey = ids.join(',')

  useEffect(() => {
    if (!ids.length) return setItems([])
    api
      .items(ids, sizeParams(profile))
      .then((r) => {
        const by = new Map(r.map((c) => [c.id, c]))
        setItems(ids.map((i) => by.get(i)).filter(Boolean) as Card[])
      })
      .catch(() => setItems([]))
  }, [idKey, profile]) // eslint-disable-line react-hooks/exhaustive-deps

  const saved = new Map(favs.map((f) => [f.id, f.p]))
  const cheaper = (items ?? []).filter((c) => (saved.get(c.id) ?? 0) > c.p)
  const totalSave = cheaper.reduce((a, c) => a + ((saved.get(c.id) ?? 0) - c.p), 0)

  return (
    <div className="feed">
      <section className="feed-head">
        <h1>Omiljeno</h1>
        <p className="sub">
          {favs.length ? (
            <>
              <b>{favs.length}</b> sačuvano
              {cheaper.length > 0 && (
                <span className="good">
                  {' · '}
                  {cheaper.length} pojeftinilo, −{rsdShort(totalSave)} RSD
                </span>
              )}
            </>
          ) : (
            'Ovde čuvaš stvari i vidiš kad pojeftine.'
          )}
        </p>
      </section>
      {favs.length === 0 && (
        <div className="empty rise">
          <div className="empty-ic">
            <IconHeart size={30} />
          </div>
          <h3>Još ništa nije sačuvano</h3>
          <p>Pritisni srce na stvari — ovde ćeš videti da li je cena pala od trenutka kad si je sačuvao.</p>
          <Link to="/" className="primary">
            Na ponude
          </Link>
        </div>
      )}
      <section className="grid">
        {items === null && favs.length > 0 && <CardSkeleton n={Math.min(8, favs.length)} />}
        {items?.map((c, i) => (
          <ProductCard key={c.id} c={c} i={i} savedPrice={saved.get(c.id)} />
        ))}
      </section>
    </div>
  )
}
