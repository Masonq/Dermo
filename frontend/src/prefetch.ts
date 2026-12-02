import { api } from './api'
import { getProfile, sizeParams } from './state'

/** Touching a card starts loading its page: code, data and the first photo are ready before the finger lifts. */
export const loadProduct = () => import('./pages/Product')

const done = new Set<number>()
export function prefetchItem(id: number) {
  loadProduct()
  if (done.has(id)) return
  done.add(id)
  api
    .item(id, sizeParams(getProfile()))
    .then((it) => {
      const src = it.imgs?.[0]
      if (src) new Image().src = src
    })
    .catch(() => done.delete(id))
}
