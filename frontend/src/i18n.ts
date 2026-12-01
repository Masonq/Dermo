import { useSyncExternalStore } from 'react'

export type Lang = 'sr' | 'ru' | 'en'

const dict = {
  tagline: { sr: 'Ista krema. Druga cena.', ru: 'Тот же крем. Другая цена.', en: 'Same cream. Different price.' },
  heroSub: {
    sr: 'Uporedite cene dermokozmetike u apotekama Srbije i kupite tamo gde je najjeftinije.',
    ru: 'Сравните цены на дермокосметику в аптеках Сербии и покупайте там, где дешевле.',
    en: 'Compare skincare prices across Serbian pharmacies and buy where it is cheapest.',
  },
  searchPh: { sr: 'Krema, serum, brend ili bar-kod…', ru: 'Крем, сыворотка, бренд или штрихкод…', en: 'Cream, serum, brand or barcode…' },
  scan: { sr: 'Skeniraj', ru: 'Сканировать', en: 'Scan' },
  scanHead: { sr: 'Skener bar-koda', ru: 'Сканер штрихкода', en: 'Barcode scanner' },
  scanTitle: { sr: 'Skenirajte bar-kod sa pakovanja', ru: 'Наведите камеру на штрихкод упаковки', en: 'Point the camera at the barcode' },
  scanManual: { sr: 'ili upišite brojeve ispod bar-koda', ru: 'или введите цифры под штрихкодом', en: 'or type the digits under the barcode' },
  scanNoCam: { sr: 'Kamera nije dostupna. Dozvolite pristup kameri ili upišite broj.', ru: 'Камера недоступна. Разрешите доступ к камере или введите номер.', en: 'Camera unavailable. Allow camera access or type the number.' },
  scanNotFound: { sr: 'Ovaj proizvod još nemamo. Probajte pretragu po nazivu.', ru: 'Этого товара пока нет. Попробуйте поиск по названию.', en: 'We do not have this product yet. Try searching by name.' },
  find: { sr: 'Pronađi', ru: 'Найти', en: 'Find' },
  products: { sr: 'proizvoda', ru: 'товаров', en: 'products' },
  pharmacies: { sr: 'apoteka|apoteka|apoteke', ru: 'аптек|аптека|аптеки', en: 'pharmacies|pharmacy|pharmacies' },
  compared: { sr: 'upoređeno u 2+ apoteke', ru: 'сравнено в 2+ аптеках', en: 'compared in 2+ pharmacies' },
  updated: { sr: 'Cene ažurirane', ru: 'Цены обновлены', en: 'Prices updated' },
  deals: { sr: 'Akcije', ru: 'Акции', en: 'Deals' },
  dealsTitle: { sr: 'Najveći popusti danas', ru: 'Самые большие скидки сегодня', en: 'Biggest discounts today' },
  spreadTitle: { sr: 'Ista stvar — različita cena', ru: 'Одно и то же — разная цена', en: 'Same product — different price' },
  spreadSub: { sr: 'Koliko možete uštedeti samo izborom apoteke', ru: 'Сколько можно сэкономить, просто выбрав аптеку', en: 'How much you save just by choosing the pharmacy' },
  popularTitle: { sr: 'Najtraženije', ru: 'Популярное', en: 'Popular' },
  brands: { sr: 'Brendovi', ru: 'Бренды', en: 'Brands' },
  categories: { sr: 'Kategorije', ru: 'Категории', en: 'Categories' },
  all: { sr: 'Sve', ru: 'Все', en: 'All' },
  seeAll: { sr: 'Sve', ru: 'Все', en: 'See all' },
  from: { sr: 'od', ru: 'от', en: 'from' },
  inStores: { sr: 'u {n} apoteka|u {n} apoteci|u {n} apoteke', ru: 'в {n} аптеках', en: 'in {n} pharmacies' },
  inStore1: { sr: 'u 1 apoteci', ru: 'в 1 аптеке', en: 'in 1 pharmacy' },
  save: { sr: 'ušteda do', ru: 'экономия до', en: 'save up to' },
  sort: { sr: 'Sortiraj', ru: 'Сортировка', en: 'Sort' },
  sort_popular: { sr: 'Najbolje poređeno', ru: 'Лучше сравнено', en: 'Best compared' },
  sort_cheap: { sr: 'Najjeftinije', ru: 'Сначала дешёвые', en: 'Cheapest' },
  sort_expensive: { sr: 'Najskuplje', ru: 'Сначала дорогие', en: 'Most expensive' },
  sort_discount: { sr: 'Najveći popust', ru: 'Самая большая скидка', en: 'Biggest discount' },
  sort_spread: { sr: 'Najveća razlika', ru: 'Самая большая разница', en: 'Biggest difference' },
  onlyMulti: { sr: 'U 2+ apoteke', ru: 'В 2+ аптеках', en: 'In 2+ pharmacies' },
  onlySale: { sr: 'Na akciji', ru: 'Со скидкой', en: 'On sale' },
  results: { sr: 'rezultata|rezultat|rezultata', ru: 'результатов|результат|результата', en: 'results|result|results' },
  nothing: { sr: 'Ništa nije pronađeno', ru: 'Ничего не найдено', en: 'Nothing found' },
  nothingSub: { sr: 'Probajte kraći upit ili drugi brend.', ru: 'Попробуйте короче или другой бренд.', en: 'Try a shorter query or another brand.' },
  more: { sr: 'Prikaži još', ru: 'Показать ещё', en: 'Show more' },
  bestPrice: { sr: 'Najniža cena', ru: 'Лучшая цена', en: 'Best price' },
  offers: { sr: 'Cene po apotekama', ru: 'Цены по аптекам', en: 'Prices by pharmacy' },
  buy: { sr: 'Kupi', ru: 'Купить', en: 'Buy' },
  outOfStock: { sr: 'Nema na stanju', ru: 'Нет в наличии', en: 'Out of stock' },
  delivery: { sr: 'dostava', ru: 'доставка', en: 'delivery' },
  freeDelivery: { sr: 'besplatna dostava', ru: 'бесплатная доставка', en: 'free delivery' },
  freeFrom: { sr: 'besplatno od {x}', ru: 'бесплатно от {x}', en: 'free from {x}' },
  perPiece: { sr: '{x} po komadu', ru: '{x} за штуку', en: '{x} per piece' },
  totalWith: { sr: 'sa dostavom', ru: 'с доставкой', en: 'with delivery' },
  history: { sr: 'Kretanje najniže cene', ru: 'Динамика лучшей цены', en: 'Lowest price history' },
  low30: { sr: 'Najniža cena u 30 dana', ru: 'Минимум за 30 дней', en: '30-day low' },
  bestNow: { sr: 'Sada je najniža cena u poslednjih 30 dana', ru: 'Сейчас самая низкая цена за 30 дней', en: 'Lowest price in the last 30 days' },
  notify: { sr: 'Obavesti me kad pojeftini', ru: 'Сообщить, когда подешевеет', en: 'Notify me when cheaper' },
  notifySub: { sr: 'Poruka stiže u Telegram', ru: 'Сообщение придёт в Telegram', en: 'Message arrives in Telegram' },
  notifySoon: { sr: 'Obaveštenja uskoro', ru: 'Уведомления скоро', en: 'Alerts coming soon' },
  addBasket: { sr: 'U korpu za poređenje', ru: 'В корзину для сравнения', en: 'Add to compare basket' },
  inBasket: { sr: 'U korpi', ru: 'В корзине', en: 'In basket' },
  otherSizes: { sr: 'Druga pakovanja', ru: 'Другие объёмы', en: 'Other sizes' },
  similar: { sr: 'Slično od istog brenda', ru: 'Похожее того же бренда', en: 'More from this brand' },
  basket: { sr: 'Korpa', ru: 'Корзина', en: 'Basket' },
  basketTitle: { sr: 'Gde je cela korpa najjeftinija', ru: 'Где вся корзина дешевле', en: 'Where the whole basket is cheapest' },
  basketEmpty: { sr: 'Korpa je prazna', ru: 'Корзина пуста', en: 'Basket is empty' },
  basketEmptySub: { sr: 'Dodajte nekoliko proizvoda — izračunaćemo u kojoj apoteci je sve zajedno najjeftinije, sa dostavom.', ru: 'Добавьте несколько товаров — посчитаем, в какой аптеке всё вместе дешевле с доставкой.', en: 'Add a few products and we will find the pharmacy where everything together is cheapest, delivery included.' },
  oneStore: { sr: 'Sve u jednoj apoteci', ru: 'Всё в одной аптеке', en: 'Everything in one pharmacy' },
  split: { sr: 'Najjeftinije podeljeno', ru: 'Дешевле всего с разбивкой', en: 'Cheapest when split' },
  splitSub: { sr: 'Svaki proizvod iz apoteke gde je najjeftiniji', ru: 'Каждый товар из аптеки, где он дешевле всего', en: 'Each product from its cheapest pharmacy' },
  missing: { sr: 'nema {n} od proizvoda', ru: 'нет {n} из товаров', en: '{n} item(s) missing' },
  total: { sr: 'Ukupno', ru: 'Итого', en: 'Total' },
  remove: { sr: 'Ukloni', ru: 'Убрать', en: 'Remove' },
  deliveryUnknown: { sr: 'dostava po ceniku apoteke', ru: 'доставка по тарифу аптеки', en: 'delivery per pharmacy rates' },
  cheapest: { sr: 'Najjeftinije', ru: 'Дешевле всего', en: 'Cheapest' },
  home: { sr: 'Početna', ru: 'Главная', en: 'Home' },
  search: { sr: 'Pretraga', ru: 'Поиск', en: 'Search' },
  how1: { sr: 'Pronađite proizvod ili skenirajte bar-kod', ru: 'Найдите товар или отсканируйте штрихкод', en: 'Find a product or scan its barcode' },
  how2: { sr: 'Vidite cene u svim apotekama, od najniže', ru: 'Смотрите цены во всех аптеках, от самой низкой', en: 'See prices in all pharmacies, cheapest first' },
  how3: { sr: 'Kupite direktno na sajtu apoteke', ru: 'Покупайте прямо на сайте аптеки', en: 'Buy directly on the pharmacy website' },
  disclaimer: {
    sr: 'Cene preuzimamo sa javnih sajtova apoteka i ažuriramo ih dva puta dnevno. Konačnu cenu i dostupnost proverite kod apoteke.',
    ru: 'Цены берём с открытых сайтов аптек и обновляем дважды в день. Итоговую цену и наличие уточняйте в аптеке.',
    en: 'Prices are taken from public pharmacy websites and refreshed twice a day. Check the final price and stock with the pharmacy.',
  },
  forStores: { sr: 'Za apoteke: pošaljite nam fid sa cenama', ru: 'Для аптек: пришлите фид с ценами', en: 'For pharmacies: send us your price feed' },
  cat_lice: { sr: 'Lice', ru: 'Лицо', en: 'Face' },
  cat_telo: { sr: 'Telo', ru: 'Тело', en: 'Body' },
  cat_sunce: { sr: 'Zaštita od sunca', ru: 'Защита от солнца', en: 'Sun care' },
  cat_kosa: { sr: 'Kosa', ru: 'Волосы', en: 'Hair' },
  cat_bebe: { sr: 'Bebe i deca', ru: 'Малыши', en: 'Baby' },
  cat_ciscenje: { sr: 'Čišćenje', ru: 'Очищение', en: 'Cleansing' },
  cat_suplementi: { sr: 'Vitamini i suplementi', ru: 'Витамины и добавки', en: 'Vitamins & supplements' },
  cat_sminka: { sr: 'Šminka', ru: 'Макияж', en: 'Makeup' },
  cat_zubi: { sr: 'Nega zuba', ru: 'Уход за зубами', en: 'Oral care' },
  cat_zdravlje: { sr: 'Zdravlje i pomagala', ru: 'Здоровье и аптечка', en: 'Health & first aid' },
  cat_korea: { sr: 'Korejska nega', ru: 'Корейский уход', en: 'K-beauty' },
  cat_ostalo: { sr: 'Ostalo', ru: 'Другое', en: 'Other' },
  back: { sr: 'Nazad', ru: 'Назад', en: 'Back' },
  barcode: { sr: 'Bar-kod', ru: 'Штрихкод', en: 'Barcode' },
  checked: { sr: 'provereno', ru: 'проверено', en: 'checked' },
  diffBadge: { sr: 'razlika {x}', ru: 'разница {x}', en: '{x} difference' },
  sortingLive: { sr: 'Proveravamo cene u svim apotekama…', ru: 'Сверяем цены во всех аптеках…', en: 'Checking prices in every pharmacy…' },
  sortingLive2: { sr: 'Slažemo od najjeftinijeg…', ru: 'Раскладываем от самых дешёвых…', en: 'Sorting cheapest first…' },
  sortedLive: { sr: 'Najbolja cena je pronađena!', ru: 'Лучшая цена найдена!', en: 'Best price found!' },
  bestPriceTag: { sr: 'Najbolja cena', ru: 'Лучшая цена', en: 'Best price' },
  checking: { sr: 'Proveravamo {x}…', ru: 'Проверяем {x}…', en: 'Checking {x}…' },
  stageFor: { sr: 'Tražimo „{q}”', ru: 'Ищем «{q}»', en: 'Looking for “{q}”' },
  stageAll: { sr: 'Tražimo najniže cene', ru: 'Ищем самые низкие цены', en: 'Finding the lowest prices' },
  stageCompare: { sr: 'Upoređujemo cene i popuste…', ru: 'Сравниваем цены и скидки…', en: 'Comparing prices and discounts…' },
  foundN: { sr: 'pronađeno', ru: 'найдено', en: 'found' },
  searching: { sr: 'Pretražujemo {n} apoteka…|Pretražujemo {n} apoteku…|Pretražujemo {n} apoteke…', ru: 'Ищем в {n} аптеках…|Ищем в {n} аптеке…|Ищем в {n} аптеках…', en: 'Searching {n} pharmacies…' },
  searched: { sr: 'Pretraženo {n} apoteka|Pretražena {n} apoteka|Pretražene {n} apoteke', ru: 'Проверено {n} аптек|Проверена {n} аптека|Проверены {n} аптеки', en: '{n} pharmacies checked|{n} pharmacy checked|{n} pharmacies checked' },
  tabCheap: { sr: 'Najjeftinije', ru: 'Самое дешёвое', en: 'Cheapest' },
  tabDiscount: { sr: 'Najveći popust', ru: 'Самая большая скидка', en: 'Biggest discount' },
  tabPopular: { sr: 'Najbolje poređeno', ru: 'Лучше всего сравнено', en: 'Best compared' },
  filters: { sr: 'Filteri', ru: 'Фильтры', en: 'Filters' },
  showN: { sr: 'Prikaži {n}', ru: 'Показать {n}', en: 'Show {n}' },
  reset: { sr: 'Poništi', ru: 'Сбросить', en: 'Reset' },
  price: { sr: 'Cena', ru: 'Цена', en: 'Price' },
  priceTo: { sr: 'do {x}', ru: 'до {x}', en: 'up to {x}' },
  priceFrom: { sr: 'od {x}', ru: 'от {x}', en: 'from {x}' },
  toStore: { sr: 'U apoteku', ru: 'В аптеку', en: 'Go to store' },
  dearer: { sr: 'skuplje', ru: 'дороже', en: 'more' },
  nearMe: { sr: 'Apoteke u blizini', ru: 'Аптеки рядом', en: 'Pharmacies nearby' },
  nearShow: { sr: 'Prikaži najbliže', ru: 'Показать ближайшие', en: 'Show nearest' },
  nearSub: { sr: 'Najbliža poslovnica svake apoteke iz poređenja', ru: 'Ближайший филиал каждой аптеки из сравнения', en: 'Nearest branch of each pharmacy compared' },
  nearHomeSub: { sr: 'Najbliže apoteke i put do njih', ru: 'Ближайшие аптеки и маршрут до них', en: 'Nearest pharmacies and directions' },
  route: { sr: 'Ruta', ru: 'Маршрут', en: 'Directions' },
  locating: { sr: 'Tražim vašu lokaciju…', ru: 'Определяем местоположение…', en: 'Finding your location…' },
  geoDenied: { sr: 'Dozvolite pristup lokaciji u podešavanjima pregledača', ru: 'Разрешите доступ к геолокации в настройках браузера', en: 'Allow location access in your browser settings' },
  geoOutside: { sr: 'Pretraga radi samo u Srbiji', ru: 'Поиск работает только по Сербии', en: 'Search works in Serbia only' },
  noBranch: { sr: 'Nismo našli poslovnice u blizini', ru: 'Не нашли филиалов поблизости', en: 'No branches found nearby' },
  nearNote: { sr: 'Cene su iz online prodavnica; u samoj apoteci cena i dostupnost mogu biti drugačiji. Lokacije: © OpenStreetMap', ru: 'Цены — из интернет-магазинов; в самой аптеке цена и наличие могут отличаться. Адреса: © OpenStreetMap', en: 'Prices are from online shops; in the pharmacy itself price and stock may differ. Locations: © OpenStreetMap' },
  allNearby: { sr: 'Sve apoteke u blizini', ru: 'Все аптеки рядом', en: 'All pharmacies nearby' },
  ourShop: { sr: 'ima online prodavnicu', ru: 'есть интернет-магазин', en: 'has an online shop' },
  payCard: { sr: 'kartica', ru: 'карта', en: 'card' },
  payCod: { sr: 'pouzećem', ru: 'при получении', en: 'cash on delivery' },
  pickup: { sr: 'preuzimanje u apoteci', ru: 'самовывоз из аптеки', en: 'pick up in store' },
  orderAt: { sr: 'Naruči u {x}', ru: 'Оформить в {x}', en: 'Order at {x}' },
  orderHint: { sr: 'Otvoriće se korpa apoteke sa ovim proizvodima', ru: 'Откроется корзина аптеки с этими товарами', en: 'Opens the pharmacy cart with these products' },
  km: { sr: '{x} km', ru: '{x} км', en: '{x} km' },
  meters: { sr: '{x} m', ru: '{x} м', en: '{x} m' },
  buyFor: { sr: 'Kupi za {x}', ru: 'Купить за {x}', en: 'Buy for {x}' },
  calendar: { sr: 'Kalendar cena', ru: 'Календарь цен', en: 'Price calendar' },
  calendarSub: { sr: 'Najniža cena po danima, poslednjih 30 dana', ru: 'Лучшая цена по дням за 30 дней', en: 'Lowest price per day, last 30 days' },
  youSave: { sr: 'Uštedećete', ru: 'Вы сэкономите', en: 'You save' },
  vsExpensive: { sr: 'u odnosu na najskuplju apoteku', ru: 'по сравнению с самой дорогой аптекой', en: 'compared to the most expensive pharmacy' },
  liveTitle: { sr: 'Upravo sada najjeftinije', ru: 'Прямо сейчас дешевле всего', en: 'Cheapest right now' },
  heroFind: { sr: 'Pronađi', ru: 'Найти', en: 'Find' },
  today: { sr: 'danas', ru: 'сегодня', en: 'today' },
  orScan: { sr: 'ili skenirajte bar-kod u apoteci', ru: 'или отсканируйте штрихкод прямо в аптеке', en: 'or scan the barcode right in the pharmacy' },
} as const

export type Key = keyof typeof dict

const LS = 'dermo.lang'
function initial(): Lang {
  try {
    const v = localStorage.getItem(LS)
    if (v === 'sr' || v === 'ru' || v === 'en') return v
  } catch { /* storage unavailable */ }
  const n = (navigator.language || '').toLowerCase()
  if (n.startsWith('ru') || n.startsWith('uk') || n.startsWith('be')) return 'ru'
  if (n.startsWith('sr') || n.startsWith('hr') || n.startsWith('bs') || n.startsWith('me')) return 'sr'
  return 'sr'
}

let lang: Lang = initial()
const subs = new Set<() => void>()
export function setLang(l: Lang) {
  lang = l
  try { localStorage.setItem(LS, l) } catch { /* ignore */ }
  document.documentElement.lang = l
  subs.forEach((f) => f())
}
export function useLang(): Lang {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => lang)
}
// "many|one|few" forms: 5 apoteka / 1 apoteka / 3 apoteke (Serbian and Russian rules are the same)
export function pform(n: number, forms: string): string {
  const f = forms.split('|')
  if (f.length < 3) return f[0]
  const a = Math.abs(Math.round(n)) % 100, b = a % 10
  if (a >= 11 && a <= 14) return f[0]
  if (b === 1) return f[1]
  if (b >= 2 && b <= 4) return f[2]
  return f[0]
}

export function t(k: Key, vars?: Record<string, string | number>): string {
  let s: string = dict[k][lang] ?? dict[k].sr
  if (s.includes('|')) {
    const n = vars && typeof vars.n === 'number' ? vars.n : vars && 'n' in vars ? Number(String(vars.n).replace(/\D/g, '')) : 5
    s = pform(n, s)
  }
  if (vars) for (const [a, b] of Object.entries(vars)) s = s.replace(`{${a}}`, String(b))
  return s
}
export function useT() {
  useLang()
  return t
}

export function rsd(x: number | null | undefined): string {
  if (x == null) return '—'
  return Math.round(x).toLocaleString('de-DE') + ' RSD'
}
export function num(x: number): string {
  return Math.round(x).toLocaleString('de-DE')
}
