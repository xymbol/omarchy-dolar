// Pure helpers for the Dólar widget: parsing dolarapi's payload, Argentine
// number formatting, and the brecha. Nothing here imports QML, so every
// function can be exercised straight from node while iterating.

// Row order for the panel. dolarapi returns its own order; this one leads
// with the rates people actually quote out loud and leaves mayorista — a
// wholesale rate nobody uses in conversation — last.
var MARKET_ORDER = ["blue", "oficial", "tarjeta", "bolsa", "contadoconliqui", "cripto", "mayorista"]

// Names come from the plugin's catalogs, not dolarapi's Spanish-only
// `nombre`. The key is dolarapi's market id verbatim; translating it breaks
// the lookup.
function marketKey(market) {
  return "market." + market
}

// Strip what QML's AutoText would parse as rich text. Every string that
// reaches a Text element from shell.json goes through here first.
function plainText(value) {
  return String(value === null || value === undefined ? "" : value).replace(/[<>&]/g, "")
}

function groupThousands(whole) {
  var s = String(whole)
  var out = ""
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 === 0) out += "."
    out += s.charAt(i)
  }
  return out
}

// 1545 -> "1.545"; 1522.8 -> "1.522,80", whatever the shell language.
// Omarchy has no Argentine Spanish, and es-MX or English would write
// "1,545", which an Argentine reads as one peso and change. These are
// Argentine rates for Argentine readers, so they keep Argentine separators.
function formatPesos(value, decimals) {
  var n = Number(value)
  if (!isFinite(n)) return "—"
  var d = decimals === undefined ? (n % 1 === 0 ? 0 : 2) : decimals
  var parts = Math.abs(n).toFixed(d).split(".")
  var formatted = groupThousands(parts[0]) + (parts.length > 1 ? "," + parts[1] : "")
  return (n < 0 ? "-" : "") + formatted
}

// dolarapi returns a flat array of markets. Anything unparseable yields an
// empty list, which the panel treats as "keep showing the last good numbers"
// rather than blanking the bar.
function parseRates(raw) {
  try {
    return normalizeRates(JSON.parse(String(raw || "")))
  } catch (e) {
    return []
  }
}

// dolarapi returns seven rows; anything far past that is not its payload.
var MAX_ROWS = 32

// Shared by the network parser and the cache reader, so a tampered cache file
// cannot inject rows the network path would have rejected.
function normalizeRates(data) {
  if (!Array.isArray(data)) return []
  var out = []
  for (var i = 0; i < data.length && out.length < MAX_ROWS; i++) {
    var d = data[i]
    if (!d || typeof d !== "object") continue
    // dolarapi calls the market `casa` and the timestamp
    // `fechaActualizacion`; rows read back from the cache use `market` and
    // `fecha`. Accept either.
    var market = String(d.casa || d.market || "")
    // Number(null) is 0, which would show a missing side as a price.
    var compra = d.compra === null || d.compra === undefined ? NaN : Number(d.compra)
    var venta = d.venta === null || d.venta === undefined ? NaN : Number(d.venta)
    // venta is the side the pill shows by default, so a row without it is
    // useless; compra missing is survivable and renders as an em dash.
    if (!/^[a-z]{1,32}$/.test(market) || !isFinite(venta) || findMarket(out, market)) continue
    out.push({
      market: market,
      compra: isFinite(compra) ? compra : null,
      venta: venta,
      fecha: String(d.fechaActualizacion || d.fecha || "").slice(0, 40)
    })
  }
  return out
}

function findMarket(rateList, market) {
  for (var i = 0; i < (rateList ? rateList.length : 0); i++)
    if (rateList[i].market === market) return rateList[i]
  return null
}

// `preferred` (the optional `markets` setting) both filters and orders. Without
// it MARKET_ORDER wins, and any market dolarapi adds later goes at the end
// rather than silently disappearing from the panel.
function orderRates(rateList, preferred) {
  var explicit = !!(preferred && preferred.length)
  var order = explicit ? preferred : MARKET_ORDER
  var out = []
  for (var i = 0; i < order.length; i++) {
    var m = findMarket(rateList, String(order[i]))
    if (m) out.push(m)
  }
  if (!explicit) {
    for (var j = 0; j < (rateList ? rateList.length : 0); j++)
      if (order.indexOf(rateList[j].market) === -1) out.push(rateList[j])
  }
  return out
}

// Brecha cambiaria: how far a market sits above the official rate, in percent.
// Quoted off venta because that is the side you actually pay.
function brecha(rateList, market) {
  var a = findMarket(rateList, market || "blue")
  var official = findMarket(rateList, "oficial")
  if (!a || !official || !isFinite(a.venta) || !isFinite(official.venta) || official.venta === 0)
    return null
  return (a.venta / official.venta - 1) * 100
}

function formatBrecha(value) {
  if (value === null || value === undefined || !isFinite(value)) return "—"
  var sign = value > 0 ? "+" : (value < 0 ? "-" : "")
  return sign + formatPesos(Math.abs(value), 1) + " %"
}

// The newest per-market timestamp in the payload, as a Date, or null.
// dolarapi stamps each market separately and they drift apart by hours (the
// official stops moving at 18:00 while the blue keeps ticking), so the
// newest one is the only honest thing to label the panel with.
function lastUpdated(rateList) {
  var newest = 0
  for (var i = 0; i < (rateList ? rateList.length : 0); i++) {
    var t = Date.parse(rateList[i].fecha)
    if (isFinite(t) && t > newest) newest = t
  }
  return newest ? new Date(newest) : null
}

// Bar pill text. `side` picks the side: "venta" (default), "compra", or
// "ambos" for the full "1.525 / 1.545".
function pillValue(entry, side) {
  if (!entry) return ""
  var compra = entry.compra === null ? "—" : formatPesos(entry.compra)
  if (side === "ambos") return compra + " / " + formatPesos(entry.venta)
  if (side === "compra") return compra
  return formatPesos(entry.venta)
}

// "ambos" does not fit a vertical bar, so it stacks venta. With no quote the
// stack is a dash, which keeps the button there to click.
function verticalLines(entry, side) {
  var value = entry ? (side === "compra" ? entry.compra : entry.venta) : null
  if (value === null || value === undefined || !isFinite(value)) return ["—"]
  return formatPesos(Math.round(value), 0).split(".")
}

// "1.525 / 1.545" for the panel's value column, independent of `side`:
// the panel is the detail view and always shows both sides.
function rowValue(entry) {
  if (!entry) return "—"
  var compra = entry.compra === null ? "—" : formatPesos(entry.compra)
  return compra + " / " + formatPesos(entry.venta)
}

// Floored at 60 seconds so the free, keyless API is not hammered; 0 turns
// the timer off and leaves refreshing to the panel and the middle click.
function refreshInterval(value) {
  var n = parseInt(value, 10)
  if (n === 0) return 0
  if (!isFinite(n)) return 300
  return Math.max(60, Math.min(86400, n))
}

// ---- Persisted selection ----------------------------------------------
//
// The bar entry's `market` is the *declared* identity of an instance; the state
// file records what the user has since clicked. Keying by the declared market is
// what makes this work under allowMultiple — two pills declared `blue` and
// `tarjeta` keep independent selections inside one file.

function parseState(raw) {
  var empty = { version: 1, selection: {}, cache: null, history: {} }
  try {
    var data = JSON.parse(String(raw || ""))
    if (!data || typeof data !== "object") return empty
    var sel = (data.selection && typeof data.selection === "object") ? data.selection : {}
    var clean = {}
    for (var k in sel)
      if (/^[a-z]{1,32}$/.test(k) && typeof sel[k] === "string" && /^[a-z]{1,32}$/.test(sel[k])) clean[k] = sel[k]
    var cache = null
    if (data.cache && typeof data.cache === "object") {
      var rows = normalizeRates(data.cache.rates)
      if (rows.length) cache = { savedAt: String(data.cache.savedAt || "").slice(0, 40), rates: rows }
    }
    var history = {}
    if (data.history && typeof data.history === "object") {
      for (var m in data.history) {
        var h = data.history[m]
        if (!/^[a-z]{1,32}$/.test(m) || !h || typeof h !== "object") continue
        var points = normalizeHistory(h.points, HISTORY_DAYS)
        if (points.length) history[m] = { fetchedAt: String(h.fetchedAt || "").slice(0, 40), points: points }
      }
    }
    return { version: 1, selection: clean, cache: cache, history: history }
  } catch (e) {
    return empty
  }
}

// Cache the last good payload inside the same state file. It belongs there
// because it is the same kind of thing as the selection: local, disposable,
// and rebuilt from the network the moment one is available.
function withCache(persisted, rates, iso) {
  var base = parseState(JSON.stringify(persisted || { version: 1, selection: {} }))
  base.cache = { savedAt: String(iso || ""), rates: rates || [] }
  return base
}

function cacheFromState(persisted) {
  if (!persisted || !persisted.cache) return []
  return normalizeRates(persisted.cache.rates)
}

function selectedMarket(persisted, declared) {
  var d = String(declared || "blue")
  if (persisted && persisted.selection && typeof persisted.selection[d] === "string" && persisted.selection[d])
    return persisted.selection[d]
  return d
}

// A new persisted with this instance's selection set. Built by merging into the
// last-loaded object rather than rewriting the file wholesale, so a sibling
// pill's selection survives. Two pills clicked in the same instant could still
// race; the loser self-corrects on its next click, which is proportionate.
function withSelection(persisted, declared, market) {
  var base = parseState(JSON.stringify(persisted || { version: 1, selection: {} }))
  base.selection[String(declared || "blue")] = String(market || "")
  return base
}

// ---- History ----------------------------------------------------------
//
// dolarapi only knows today. argentinadatos.com, by the same author, keeps a
// daily close per market since 2011, which is half a megabyte a market and
// has no date filter, so the panel asks for it only when it opens, at most
// every few hours, and keeps the last month.

var HISTORY_DAYS = 30
var HISTORY_MAX_AGE_MS = 6 * 3600 * 1000

function historyUrl(market) {
  if (!/^[a-z]{1,32}$/.test(String(market || ""))) return ""
  return "https://api.argentinadatos.com/v1/cotizaciones/dolares/" + market
}

function normalizeHistory(data, days) {
  if (!Array.isArray(data)) return []
  var byDay = {}
  for (var i = 0; i < data.length; i++) {
    var d = data[i]
    if (!d || typeof d !== "object") continue
    var fecha = String(d.fecha || "")
    var venta = d.venta === null || d.venta === undefined ? NaN : Number(d.venta)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !isFinite(venta) || venta <= 0) continue
    byDay[fecha] = venta
  }
  var keys = Object.keys(byDay).sort()
  keys = keys.slice(Math.max(0, keys.length - (days || HISTORY_DAYS)))
  var out = []
  for (var k = 0; k < keys.length; k++) out.push({ fecha: keys[k], venta: byDay[keys[k]] })
  return out
}

function parseHistory(raw, days) {
  try {
    return normalizeHistory(JSON.parse(String(raw || "")), days)
  } catch (e) {
    return []
  }
}

function historyFor(persisted, market) {
  var h = persisted && persisted.history ? persisted.history[market] : null
  return h ? h.points : []
}

function historyStale(persisted, market, nowMs) {
  var h = persisted && persisted.history ? persisted.history[market] : null
  if (!h) return true
  var t = Date.parse(h.fetchedAt)
  return !isFinite(t) || nowMs - t > HISTORY_MAX_AGE_MS || t > nowMs
}

function withHistory(persisted, market, points, iso) {
  var base = parseState(JSON.stringify(persisted || {}))
  base.history[String(market)] = { fetchedAt: String(iso || ""), points: points || [] }
  return base
}

// The calendar day of a timestamp in Argentina, which is UTC-3 all year.
function argentineDay(iso) {
  var t = Date.parse(iso)
  if (!isFinite(t)) return ""
  return new Date(t - 3 * 3600 * 1000).toISOString().slice(0, 10)
}

// The live quote becomes the point for its own day, so the chart ends where
// the hero does; the two sources stamp the same day minutes or hours apart.
// A quote older than the newest close (a stale cache) leaves the chart alone.
function withLive(points, entry) {
  var day = entry ? argentineDay(entry.fecha) : ""
  if (!day || !points || !points.length || day < points[points.length - 1].fecha) return points || []
  var out = []
  for (var i = 0; i < points.length; i++)
    if (points[i].fecha < day) out.push(points[i])
  out.push({ fecha: day, venta: entry.venta })
  return out.slice(Math.max(0, out.length - HISTORY_DAYS))
}

// One column per day, its height between the month's low and high. The low
// keeps a sliver so every day still shows, and a flat month sits at half.
function chartColumns(points) {
  var lo = Infinity, hi = -Infinity
  for (var i = 0; i < (points ? points.length : 0); i++) {
    lo = Math.min(lo, points[i].venta)
    hi = Math.max(hi, points[i].venta)
  }
  var out = []
  for (var j = 0; j < (points ? points.length : 0); j++) {
    var p = points[j]
    var level = hi > lo ? 0.15 + 0.85 * (p.venta - lo) / (hi - lo) : 0.5
    out.push({ fecha: p.fecha, venta: p.venta, level: level })
  }
  return out
}

function historyChange(points) {
  if (!points || points.length < 2 || !(points[0].venta > 0)) return null
  return (points[points.length - 1].venta / points[0].venta - 1) * 100
}

function historyRange(points) {
  if (!points || !points.length) return null
  var lo = Infinity, hi = -Infinity
  for (var i = 0; i < points.length; i++) {
    lo = Math.min(lo, points[i].venta)
    hi = Math.max(hi, points[i].venta)
  }
  return { low: lo, high: hi }
}

// Next market in `order`, wrapping. Positive delta moves down the panel's list,
// matching the direction the rows are read.
function nextMarket(order, current, delta) {
  if (!order || !order.length) return current
  var i = order.indexOf(current)
  if (i === -1) i = 0
  var n = ((i + (delta > 0 ? 1 : -1)) % order.length + order.length) % order.length
  return order[n]
}

if (typeof module !== "undefined") {
  module.exports = {
    MARKET_ORDER: MARKET_ORDER,
    marketKey: marketKey,
    plainText: plainText,
    formatPesos: formatPesos,
    parseRates: parseRates,
    normalizeRates: normalizeRates,
    findMarket: findMarket,
    orderRates: orderRates,
    brecha: brecha,
    formatBrecha: formatBrecha,
    lastUpdated: lastUpdated,
    pillValue: pillValue,
    verticalLines: verticalLines,
    rowValue: rowValue,
    refreshInterval: refreshInterval,
    parseState: parseState,
    withCache: withCache,
    cacheFromState: cacheFromState,
    selectedMarket: selectedMarket,
    withSelection: withSelection,
    nextMarket: nextMarket,
    HISTORY_DAYS: HISTORY_DAYS,
    historyUrl: historyUrl,
    parseHistory: parseHistory,
    historyFor: historyFor,
    historyStale: historyStale,
    withHistory: withHistory,
    argentineDay: argentineDay,
    withLive: withLive,
    chartColumns: chartColumns,
    historyChange: historyChange,
    historyRange: historyRange
  }
}
