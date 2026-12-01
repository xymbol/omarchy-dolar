import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Networking
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Model.js" as Model

// Detail view and data owner: fetches, caches, and formats the rates. The
// bar pill renders `pillText`.
Panel {
  id: root
  moduleName: "io.github.xymbol.dolar"
  manageIpc: false

  property var anchorItem: null

  // The bar tracks the widget mounted in its slot — BarWidget.qml — not this
  // nested panel, so everything the bar identifies a panel by has to be that
  // widget.
  property var hostWidget: null
  readonly property var barIdentity: hostWidget || root

  readonly property color fg: root.bar ? root.bar.foreground : Commons.Color.foreground
  readonly property color fgDim: Qt.darker(fg, 1.5)
  readonly property string fontName: root.bar ? root.bar.fontFamily : Style.font.family

  // The declared identity of this instance. Under allowMultiple this is what
  // separates one pill's persisted selection from another's, so it is read
  // from shell.json and never reassigned.
  readonly property string declaredMarket: Model.plainText(setting("market", "blue"))
  // What the pill actually shows: the clicked selection when there is one,
  // otherwise the declared market.
  readonly property string market: Model.selectedMarket(root.persisted, root.declaredMarket)
  readonly property bool showBrecha: setting("showBrecha", true) === true
  // Which side of the spread the pill shows: "venta" (default), "compra", or
  // "ambos" for both.
  readonly property string showSide: Model.plainText(setting("showSide", "venta"))
  // Optional list restricting and reordering the panel rows.
  readonly property var visibleMarkets: setting("markets", null)
  readonly property int refreshSeconds: Model.refreshInterval(setting("refreshSeconds", 300))

  // ---- Persisted selection ----
  property var persisted: ({ version: 1, selection: {} })
  readonly property string statePath: Quickshell.env("HOME") + "/.local/state/omarchy/settings/dolar.json"

  FileView {
    id: stateFile
    path: root.statePath
    watchChanges: true
    atomicWrites: true
    printErrors: false
    onLoaded: root.persisted = Model.parseState(text())
    onLoadFailed: root.persisted = Model.parseState("")
    // Watching means a sibling pill's write lands here too, so two instances
    // stay consistent without either knowing about the other.
    onFileChanged: reload()
  }

  // setText will not create the directory, and it may not exist on a fresh
  // install. Same guard the notifications service uses.
  Process {
    id: mkdirProc
    running: true
    command: ["mkdir", "-p", Quickshell.env("HOME") + "/.local/state/omarchy/settings"]
  }

  // Keyboard cursor. Mouse hover writes to the same property rather than
  // keeping its own highlight, so the pointer and the keyboard can never
  // disagree about which row is current.
  property int cursorIndex: 0

  function indexOfMarket(market) {
    for (var i = 0; i < root.rows.length; i++)
      if (root.rows[i].market === market) return i
    return 0
  }

  function moveCursor(dy) {
    var n = root.rows.length
    if (!n) return
    root.cursorIndex = ((root.cursorIndex + dy) % n + n) % n
  }

  function activateCursor() {
    if (root.cursorIndex < 0 || root.cursorIndex >= root.rows.length) return
    root.selectMarket(root.rows[root.cursorIndex].market)
  }

  // `markets` can shrink the list at runtime, and a stale index would otherwise
  // point past the end until the next keypress.
  onRowsChanged: if (root.cursorIndex >= root.rows.length) root.cursorIndex = 0

  // Seed from the cached payload the moment the state file loads, so a cold
  // start with no network shows last-known rates instead of an empty pill. The
  // fetch is already in flight and will overwrite these as soon as it lands.
  onPersistedChanged: {
    if (root.rates.length === 0) {
      var cached = Model.cacheFromState(root.persisted)
      if (cached.length) {
        root.rates = cached
        root.fromCache = true
      }
    }
  }

  function saveCache(rateList) {
    // Only write when the payload actually changed: two pills share this file
    // and the refresh timer fires every five minutes.
    if (JSON.stringify(Model.cacheFromState(root.persisted)) === JSON.stringify(rateList)) return
    var updated = Model.withCache(root.persisted, rateList, new Date().toISOString())
    root.persisted = updated
    stateFile.setText(JSON.stringify(updated, null, 2) + "\n")
  }

  function selectMarket(nueva) {
    if (!nueva || nueva === root.market) return
    var updated = Model.withSelection(root.persisted, root.declaredMarket, nueva)
    root.persisted = updated
    stateFile.setText(JSON.stringify(updated, null, 2) + "\n")
  }

  // Wheel over the pill steps through the same list the panel shows, so the
  // two affordances never disagree about what comes next.
  function cycleMarket(delta) {
    var order = []
    for (var i = 0; i < root.rows.length; i++) order.push(root.rows[i].market)
    if (!order.length) return
    root.selectMarket(Model.nextMarket(order, root.market, delta))
  }

  // Last good payload, deliberately kept across failed refreshes: a dropped
  // network should leave the previous number on the bar, not blank it.
  property var rates: []
  property int retries: 0
  property bool offline: false
  // True while the numbers on screen came from disk rather than the network.
  property bool fromCache: false

  readonly property var barEntry: Model.findMarket(rates, root.market)
  readonly property string pillText: Model.pillValue(barEntry, root.showSide)
  readonly property var rows: Model.orderRates(rates, root.visibleMarkets)
  // The time follows the Omarchy language rather than the system locale,
  // which only catches up at the next login.
  readonly property string updatedAt: {
    var d = Model.lastUpdated(rates)
    return d ? d.toLocaleTimeString(Qt.locale(Commons.I18n.formatLocale), Locale.ShortFormat) : ""
  }
  readonly property var brechaValue: Model.brecha(rates, root.market)
  // Prefix shown on the pill: the market name, or the configured glyph.
  readonly property string icon: Model.plainText(setting("icon", ""))
  readonly property string label: icon !== "" ? icon : (barEntry ? marketName(barEntry.market) : strings.t("dollar"))
  readonly property string title: barEntry ? strings.t("dollar.market").arg(marketName(barEntry.market)) : strings.t("dollar")
  readonly property string tooltipLabel: title + (updatedAt ? " · " + updatedAt : "")

  Commons.Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  function marketName(market) {
    return strings.t(Model.marketKey(market), market)
  }

  function open() {
    root.cursorIndex = root.indexOfMarket(root.market)
    root.controller.show()
    root.refresh()
  }
  function openFromHotkey() {
    root.cursorIndex = root.indexOfMarket(root.market)
    root.controller.show()
    root.refresh()
  }
  function close() { root.controller.hide() }
  function toggle() { if (root.opened) root.close(); else root.open() }

  function switchPanel(direction) {
    if (root.bar && typeof root.bar.switchPanelFrom === "function")
      return root.bar.switchPanelFrom(root.barIdentity, direction)
    return false
  }

  function refresh() {
    if (fetchProc.running) return
    fetchProc.running = true
  }

  Process {
    id: fetchProc
    command: ["curl", "-fsS", "--proto", "=https", "--max-time", "8", "--max-filesize", "65536", "https://dolarapi.com/v1/dolares"]
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        var parsed = Model.parseRates(text)
        if (parsed.length) {
          root.rates = parsed
          root.offline = false
          root.fromCache = false
          root.retries = 0
          root.saveCache(parsed)
        } else {
          root.scheduleRetry()
        }
      }
    }
  }

  // A failed fetch on a laptop is usually a suspended-and-resumed machine whose
  // wifi has not reassociated yet, so retry a few times before falling back to
  // the ordinary refresh interval.
  function scheduleRetry() {
    root.offline = true
    if (root.retries >= 3) return
    root.retries++
    retryTimer.restart()
  }

  Timer {
    id: retryTimer
    interval: 4000
    onTriggered: if (!fetchProc.running) fetchProc.running = true
  }

  // Refetch the moment NetworkManager reports full connectivity, so a slow
  // Wi-Fi join after a resume does not leave stale numbers up until the next
  // scheduled refresh. Restarting the timer fetches at once.
  readonly property bool online: Networking.connectivity === NetworkConnectivity.Full
  onOnlineChanged: if (online && refreshTimer.running) refreshTimer.restart()

  // With the timer off the pill still fetches once at load, then only when
  // the panel opens or on a middle click.
  Component.onCompleted: if (root.refreshSeconds === 0) root.refresh()

  Timer {
    id: refreshTimer
    interval: Math.max(1, root.refreshSeconds) * 1000
    running: root.refreshSeconds > 0
    repeat: true
    triggeredOnStart: true
    onTriggered: root.refresh()
  }

  KeyboardPanel {
    id: panel
    anchorItem: root.anchorItem
    owner: root.barIdentity
    bar: root.bar
    open: root.opened
    focusTarget: keyCatcher
    contentWidth: panel.fittedContentWidth(Style.space(300))
    contentHeight: panel.fittedContentHeight(content.implicitHeight)

    PanelKeyCatcher {
      id: keyCatcher
      anchors.fill: parent
      onCloseRequested: root.close()
      onTabRequested: function(direction) { root.switchPanel(direction) }
      // Return and Space both arrive as activateRequested, so wiring it alone
      // covers each without acting twice on Return.
      onMoveRequested: function(dx, dy) { if (dy !== 0) root.moveCursor(dy) }
      onActivateRequested: root.activateCursor()
      onTextKey: function(t) { if (t === "r") root.refresh() }

      Column {
        id: content
        width: parent.width
        spacing: Style.space(12)

        // ---- Hero: the market this pill is configured for ----
        Item {
          width: parent.width
          height: heroColumn.implicitHeight

          Column {
            id: heroColumn
            anchors.left: parent.left
            anchors.leftMargin: Style.space(16)
            spacing: Style.space(2)

            Text {
              text: root.title
              textFormat: Text.PlainText
              color: root.fgDim
              font.family: root.fontName
              font.pixelSize: Style.font.bodySmall
              renderType: Text.NativeRendering
            }

            Text {
              text: root.pillText === "" ? "—" : root.pillText
              textFormat: Text.PlainText
              color: root.fg
              font.family: root.fontName
              font.pixelSize: Style.font.display
              renderType: Text.NativeRendering
            }
          }

          // Hidden when the pill is the official, where it always reads +0,0 %.
          Column {
            anchors.right: parent.right
            anchors.rightMargin: Style.space(16)
            anchors.bottom: heroColumn.bottom
            spacing: Style.space(2)
            visible: root.showBrecha && root.market !== "oficial" && root.brechaValue !== null

            Text {
              text: strings.t("brecha")
              textFormat: Text.PlainText
              color: root.fgDim
              font.family: root.fontName
              font.pixelSize: Style.font.caption
              renderType: Text.NativeRendering
              anchors.right: parent.right
            }

            Text {
              text: Model.formatBrecha(root.brechaValue)
              textFormat: Text.PlainText
              color: Commons.Color.accent
              font.family: root.fontName
              font.pixelSize: Style.font.title
              renderType: Text.NativeRendering
              anchors.right: parent.right
            }
          }
        }

        PanelSeparator { foreground: root.fg }

        // ---- Every market dolarapi reports ----
        Repeater {
          model: root.rows

          Item {
            id: row
            required property var modelData
            required property int index
            width: content.width
            height: Style.space(24)

            readonly property bool isActive: modelData.market === root.market
            readonly property bool underCursor: row.index === root.cursorIndex

            // Hover fill sits inside the panel's text margins so the highlight
            // reads as a row, not as a full-bleed band.
            Rectangle {
              anchors.fill: parent
              anchors.leftMargin: Style.space(8)
              anchors.rightMargin: Style.space(8)
              radius: Style.cornerRadius
              color: row.underCursor ? Style.hoverFillFor(root.fg, Commons.Color.accent) : "transparent"
            }

            // Declared before the labels so the text paints over the fill;
            // Text takes no input, so the whole row stays clickable.
            MouseArea {
              id: rowMouse
              anchors.fill: parent
              hoverEnabled: true
              cursorShape: Qt.PointingHandCursor
              // Hover drives the shared cursor instead of a separate highlight.
              onEntered: root.cursorIndex = row.index
              onClicked: root.selectMarket(row.modelData.market)
            }

            Text {
              anchors.left: parent.left
              anchors.leftMargin: Style.space(16)
              anchors.verticalCenter: parent.verticalCenter
              text: root.marketName(row.modelData.market)
              textFormat: Text.PlainText
              color: row.underCursor ? Style.hoverStateColor(root.fg, Commons.Color.accent)
                                     : (row.isActive ? Commons.Color.accent : root.fgDim)
              font.family: root.fontName
              font.pixelSize: Style.font.body
              renderType: Text.NativeRendering
            }

            Text {
              anchors.right: parent.right
              anchors.rightMargin: Style.space(16)
              anchors.verticalCenter: parent.verticalCenter
              text: Model.rowValue(row.modelData)
              textFormat: Text.PlainText
              color: row.underCursor ? Style.hoverStateColor(root.fg, Commons.Color.accent)
                                     : (row.isActive ? Commons.Color.accent : root.fg)
              font.family: root.fontName
              font.pixelSize: Style.font.body
              renderType: Text.NativeRendering
            }
          }
        }

        PanelSeparator { foreground: root.fg }

        Item {
          width: parent.width
          height: footer.implicitHeight

          Text {
            id: footer
            anchors.left: parent.left
            anchors.leftMargin: Style.space(16)
            text: {
              if (root.rates.length === 0) return root.offline ? strings.t("offline") : strings.t("loading")
              if (root.offline) return strings.t("offline.lastRate").arg(root.updatedAt)
              if (root.fromCache) return strings.t("lastRate").arg(root.updatedAt)
              return strings.t("updated").arg(root.updatedAt)
            }
            textFormat: Text.PlainText
            color: root.fgDim
            font.family: root.fontName
            font.pixelSize: Style.font.caption
            renderType: Text.NativeRendering
          }

          // The column hint is decorative; a status message is not. Hide it
          // rather than let the two collide, which they do as soon as the
          // footer says anything longer than "updated HH:MM".
          Text {
            anchors.right: parent.right
            anchors.rightMargin: Style.space(16)
            anchors.baseline: footer.baseline
            visible: !root.offline && !root.fromCache
            text: strings.t("columns")
            textFormat: Text.PlainText
            color: root.fgDim
            font.family: root.fontName
            font.pixelSize: Style.font.caption
            renderType: Text.NativeRendering
          }
        }
      }
    }
  }
}
