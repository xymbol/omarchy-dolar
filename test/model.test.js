const test = require("node:test")
const assert = require("node:assert/strict")
const Model = require("../Model.js")

const payload = JSON.stringify([
  { moneda: "USD", casa: "oficial", nombre: "Oficial", compra: 1590, venta: 1640, fechaActualizacion: "2026-12-01T17:00:00.000Z" },
  { moneda: "USD", casa: "blue", nombre: "Blue", compra: 1645, venta: 1665, fechaActualizacion: "2026-12-01T19:57:00.000Z" },
  { moneda: "USD", casa: "bolsa", nombre: "Bolsa", compra: 1652.3, venta: 1659.7, fechaActualizacion: "2026-12-01T19:57:00.000Z" },
  { moneda: "USD", casa: "tarjeta", nombre: "Tarjeta", compra: null, venta: 2132, fechaActualizacion: "2026-12-01T17:00:00.000Z" }
])

test("parses dolarapi rows", () => {
  const rates = Model.parseRates(payload)
  assert.deepEqual(rates.map(r => r.market), ["oficial", "blue", "bolsa", "tarjeta"])
  assert.equal(Model.findMarket(rates, "blue").venta, 1665)
})

test("a missing compra stays missing", () => {
  const tarjeta = Model.findMarket(Model.parseRates(payload), "tarjeta")
  assert.equal(tarjeta.compra, null)
  assert.equal(Model.rowValue(tarjeta), "— / 2.132")
})

test("rejects junk instead of throwing", () => {
  assert.deepEqual(Model.parseRates("not json"), [])
  assert.deepEqual(Model.parseRates("{}"), [])
  assert.deepEqual(Model.parseRates('[{"casa":"blue"}]'), [])
  assert.deepEqual(Model.parseRates('[{"casa":"<img src=x>","venta":1}]'), [])
})

test("keeps the first of duplicate markets", () => {
  const rates = Model.parseRates('[{"casa":"blue","venta":1},{"casa":"blue","venta":2}]')
  assert.deepEqual(rates.map(r => r.venta), [1])
})

test("caps the row count", () => {
  const rows = []
  for (let i = 0; i < 100; i++) rows.push({ casa: "m" + "abcdefghij"[i % 10] + "abcdefghij"[Math.floor(i / 10)], venta: i + 1 })
  assert.equal(Model.parseRates(JSON.stringify(rows)).length, 32)
})

test("formats pesos the Argentine way", () => {
  assert.equal(Model.formatPesos(1545), "1.545")
  assert.equal(Model.formatPesos(1522.8), "1.522,80")
  assert.equal(Model.formatPesos(-1234567.891), "-1.234.567,89")
  assert.equal(Model.formatPesos(NaN), "—")
})

test("brecha against the official rate", () => {
  const rates = Model.parseRates(payload)
  assert.equal(Model.formatBrecha(Model.brecha(rates, "blue")), "+1,5 %")
  assert.equal(Model.brecha(rates, "nope"), null)
  assert.equal(Model.formatBrecha(null), "—")
})

test("pill value follows the side", () => {
  const blue = Model.findMarket(Model.parseRates(payload), "blue")
  assert.equal(Model.pillValue(blue, "venta"), "1.665")
  assert.equal(Model.pillValue(blue, "compra"), "1.645")
  assert.equal(Model.pillValue(blue, "ambos"), "1.645 / 1.665")
  assert.equal(Model.pillValue(null, "venta"), "")
})

test("pill keeps a missing compra missing", () => {
  const tarjeta = Model.findMarket(Model.parseRates(payload), "tarjeta")
  assert.equal(Model.pillValue(tarjeta, "compra"), "—")
  assert.equal(Model.pillValue(tarjeta, "ambos"), "— / 2.132")
  assert.equal(Model.pillValue(tarjeta, "venta"), "2.132")
})

test("vertical lines split at thousands", () => {
  const mep = Model.findMarket(Model.parseRates(payload), "bolsa")
  assert.deepEqual(Model.verticalLines(mep), ["1", "660"])
  assert.deepEqual(Model.verticalLines(mep, "compra"), ["1", "652"])
  assert.deepEqual(Model.verticalLines(null), ["—"])
  const tarjeta = Model.findMarket(Model.parseRates(payload), "tarjeta")
  assert.deepEqual(Model.verticalLines(tarjeta, "compra"), ["—"])
})

test("orders and filters panel rows", () => {
  const rates = Model.parseRates(payload)
  assert.deepEqual(Model.orderRates(rates).map(r => r.market), ["blue", "oficial", "tarjeta", "bolsa"])
  assert.deepEqual(Model.orderRates(rates, ["tarjeta", "blue"]).map(r => r.market), ["tarjeta", "blue"])
})

test("plainText strips markup", () => {
  assert.equal(Model.plainText('<img src="https://example.invalid/x">'), 'img src="https://example.invalid/x"')
  assert.equal(Model.plainText(null), "")
})

test("state keeps each pill's selection and the cache", () => {
  const rates = Model.parseRates(payload)
  let state = Model.parseState("")
  state = Model.withSelection(state, "blue", "bolsa")
  state = Model.withSelection(state, "tarjeta", "oficial")
  state = Model.withCache(state, rates, "2026-12-01T20:00:00.000Z")
  const back = Model.parseState(JSON.stringify(state))
  assert.equal(Model.selectedMarket(back, "blue"), "bolsa")
  assert.equal(Model.selectedMarket(back, "tarjeta"), "oficial")
  assert.equal(Model.selectedMarket(back, "cripto"), "cripto")
  assert.deepEqual(Model.cacheFromState(back), rates)
})

test("state rejects tampered selections", () => {
  const back = Model.parseState(JSON.stringify({ selection: { blue: "<b>x</b>", "../x": "oficial" } }))
  assert.deepEqual(back.selection, {})
})

test("next market wraps both ways", () => {
  const order = ["blue", "oficial", "tarjeta"]
  assert.equal(Model.nextMarket(order, "tarjeta", 1), "blue")
  assert.equal(Model.nextMarket(order, "blue", -1), "tarjeta")
})

test("last updated is the newest stamp", () => {
  assert.equal(Model.lastUpdated(Model.parseRates(payload)).toISOString(), "2026-12-01T19:57:00.000Z")
  assert.equal(Model.lastUpdated([]), null)
})

test("market names come from the catalogs", () => {
  const en = require("../i18n/en.json")
  const es = require("../i18n/es.json")
  for (const market of Model.MARKET_ORDER) {
    assert.ok(en[Model.marketKey(market)], market)
    assert.ok(es[Model.marketKey(market)], market)
  }
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
})

test("refresh interval is floored, capped, and can be off", () => {
  assert.equal(Model.refreshInterval(300), 300)
  assert.equal(Model.refreshInterval(5), 60)
  assert.equal(Model.refreshInterval(10 ** 9), 86400)
  assert.equal(Model.refreshInterval(0), 0)
  assert.equal(Model.refreshInterval("nope"), 300)
  assert.equal(Model.refreshInterval(undefined), 300)
})

const history = JSON.stringify([
  { casa: "blue", compra: 4, venta: 4, fecha: "2011-01-03" },
  { casa: "blue", compra: 1640, venta: 1660, fecha: "2026-11-28" },
  { casa: "blue", compra: 1675, venta: 1695, fecha: "2026-11-30" },
  { casa: "blue", compra: 1675, venta: 1690, fecha: "2026-11-29" },
  { casa: "blue", compra: 1660, venta: 1680, fecha: "2026-12-01" },
  { casa: "blue", venta: null, fecha: "2026-12-02" },
  { casa: "blue", venta: 1, fecha: "not a date" }
])

test("history keeps the last days, oldest first", () => {
  const points = Model.parseHistory(history, 3)
  assert.deepEqual(points.map(p => p.fecha), ["2026-11-29", "2026-11-30", "2026-12-01"])
  assert.deepEqual(Model.parseHistory("nope"), [])
})

test("history url only takes market ids", () => {
  assert.equal(Model.historyUrl("blue"), "https://api.argentinadatos.com/v1/cotizaciones/dolares/blue")
  assert.equal(Model.historyUrl("../x"), "")
})

test("chart columns span the low to the high", () => {
  const cols = Model.chartColumns(Model.parseHistory(history, 4))
  assert.equal(cols[0].level, 0.15)
  assert.equal(cols[2].level, 1)
  assert.deepEqual(Model.chartColumns([{ fecha: "2026-12-01", venta: 5 }, { fecha: "2026-12-02", venta: 5 }]).map(c => c.level), [0.5, 0.5])
})

test("change and range over the month", () => {
  const points = Model.parseHistory(history, 4)
  assert.equal(Model.formatBrecha(Model.historyChange(points)), "+1,2 %")
  assert.deepEqual(Model.historyRange(points), { low: 1660, high: 1695 })
  assert.equal(Model.historyChange(points.slice(0, 1)), null)
})

test("history is cached per market and goes stale", () => {
  const now = Date.parse("2026-12-01T20:00:00Z")
  const points = Model.parseHistory(history)
  let state = Model.withHistory(Model.parseState(""), "blue", points, "2026-12-01T18:00:00Z")
  state = Model.parseState(JSON.stringify(state))
  assert.deepEqual(Model.historyFor(state, "blue"), points)
  assert.deepEqual(Model.historyFor(state, "oficial"), [])
  assert.equal(Model.historyStale(state, "blue", now), false)
  assert.equal(Model.historyStale(state, "blue", now + 7 * 3600 * 1000), true)
  assert.equal(Model.historyStale(state, "oficial", now), true)
})

test("the live quote is the point for its own Argentine day", () => {
  const points = Model.parseHistory(history, 4)
  const live = { venta: 1665, fecha: "2026-12-01T19:57:00.000Z" }
  assert.deepEqual(Model.withLive(points, live).slice(-2), [{ fecha: "2026-11-30", venta: 1695 }, { fecha: "2026-12-01", venta: 1665 }])
  // 01:00 UTC on the 2nd is still the 1st in Buenos Aires.
  assert.equal(Model.argentineDay("2026-12-02T01:00:00Z"), "2026-12-01")
  assert.equal(Model.withLive(points, { venta: 1700, fecha: "2026-12-02T15:00:00Z" }).at(-1).fecha, "2026-12-02")
  assert.equal(Model.withLive(points, { venta: 1, fecha: "2026-11-29T15:00:00Z" }), points)
  assert.equal(Model.withLive(points, null), points)
  assert.deepEqual(Model.withLive([], live), [])
})
