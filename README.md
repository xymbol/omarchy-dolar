# Dólar

Argentine dollar rates in the Omarchy bar. A pill shows the rate you follow;
click it for the last month of that rate, every other rate, and the gap
against the official one.

![The Dólar panel open under its pill, in Spanish: the blue rate, a chart of its last 30 days, and every other rate](preview.png)

No API key, no account, nothing to configure to start. The panel follows the
shell's language, in English or Spanish.

## Install

```bash
omarchy plugin add https://github.com/xymbol/omarchy-dolar.git --enable
```

Needs Omarchy 4.6 or later. Move the pill with
`omarchy bar move io.github.xymbol.dolar`.

## Update

```bash
omarchy plugin update io.github.xymbol.dolar
```

## Remove

```bash
omarchy plugin remove io.github.xymbol.dolar
rm -f ~/.local/state/omarchy/settings/dolar.json
```

## Use

**Left click** the pill to open the panel, **middle click** to refresh, and
**scroll** over it to switch rates. Click a row in the panel to put that rate
on the pill; it stays there after a restart.

In the panel, `j` and `k` or the arrows move, `Enter` picks, `r` refreshes and
`Esc` closes.

## Settings

All optional, on the widget's entry in `~/.config/omarchy/shell.json`:

```json
{
  "id": "io.github.xymbol.dolar",
  "market": "blue",
  "showSide": "venta",
  "refreshSeconds": 300,
  "showBrecha": true
}
```

| Key | Default | Meaning |
|---|---|---|
| `market` | `"blue"` | The rate the pill starts on: `blue`, `oficial`, `tarjeta`, `bolsa` (MEP), `contadoconliqui` (CCL), `cripto` or `mayorista`. |
| `showSide` | `"venta"` | `venta`, `compra`, or `ambos` for both. |
| `refreshSeconds` | `300` | Seconds between refreshes, at least 60. `0` refreshes only when you open the panel or middle click. |
| `showBrecha` | `true` | Show the gap against the official rate. |
| `markets` | all | Rates to list in the panel, in order, such as `["blue", "tarjeta"]`. |
| `icon` | none | A glyph to show on the pill instead of the rate's name. |

Add the widget twice with different `market` values to watch two rates side
by side.

## Data

Rates from [dolarapi.com](https://dolarapi.com) and history from
[argentinadatos.com](https://argentinadatos.com), free services this plugin
is not affiliated with.

## License

MIT. See [LICENSE](LICENSE).
