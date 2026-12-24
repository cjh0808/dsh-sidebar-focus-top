/**
 * Headless smoke test for the dsh-sidebar-focus-top browser bundle.
 *
 * The bundle talks to `window.__ModuleLoader__.load` and requires React plus
 * primitives from the platform seed. This harness reproduces exactly that
 * surface — a hand-written React stand-in with no renderer, no DOM library —
 * so the bundle's own code runs for real: module body, `apply`, `inject`, the
 * row derivation, and the rendered element tree.
 *
 * Because the React stand-in runs hooks eagerly (`useMemo` calls its factory,
 * `useSyncExternalStore` reads the snapshot, `useState` returns the initial
 * value), the section component can be invoked as a plain function. That makes
 * the assertions below statements about real rendered output rather than about
 * internals the plugin does not export.
 *
 * Run: node test/smoke.mjs
 */

import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import assert from "node:assert/strict"

const HERE = dirname(fileURLToPath(import.meta.url))
const BUNDLE = join(HERE, "..", "lib", "client.js")
const SOURCE = readFileSync(BUNDLE, "utf8")

/* ── React stand-in: eager hooks, plain-object elements ────────────────── */
const React = {
  createElement: (type, props, ...children) => ({
    type,
    props: {
      ...(props ?? {}),
      children:
        children.length === 0 ? undefined : children.length === 1 ? children[0] : children,
    },
  }),
  useCallback: (fn) => fn,
  useEffect: () => {},
  useMemo: (factory) => factory(),
  useState: (initial) => [typeof initial === "function" ? initial() : initial, () => {}],
  useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
}

/* ── primitives stand-in ───────────────────────────────────────────────── */
const primitives = {
  relativeTime: (updatedAt, now) => {
    const delta = Math.max(0, now - updatedAt)
    if (delta < 60_000) return { unit: "now", n: 0 }
    if (delta < 3_600_000) return { unit: "minutes", n: Math.floor(delta / 60_000) }
    if (delta < 86_400_000) return { unit: "hours", n: Math.floor(delta / 3_600_000) }
    if (delta < 30 * 86_400_000) return { unit: "days", n: Math.floor(delta / 86_400_000) }
    return { unit: "months", n: Math.floor(delta / (30 * 86_400_000)) }
  },
  StateDot: function StateDot() {
    return null
  },
  IconChevronRightOutlineRegular: function IconChevronRight() {
    return null
  },
  IconPinFillRegular: function IconPinFill() {
    return null
  },
}

/* ── DOM stand-in: the handful of surfaces the plugin touches ──────────── */
const created = { styles: [], containers: [] }

function makeNode(tag) {
  const node = {
    tagName: tag.toUpperCase(),
    dataset: {},
    textContent: "",
    children: [],
    hidden: false,
    isConnected: false,
    nextElementSibling: null,
    parentElement: null,
    removed: false,
    appendChild(child) {
      this.children.push(child)
      child.parentElement = this
    },
    remove() {
      this.removed = true
      this.isConnected = false
    },
  }
  if (tag === "style") created.styles.push(node)
  else created.containers.push(node)
  return node
}

const documentShim = {
  head: { appendChild: () => {} },
  querySelector: () => null,
  createElement: makeNode,
  body: {},
}

class MutationObserverShim {
  static all = []
  constructor(callback) {
    this.callback = callback
    this.disconnected = false
    MutationObserverShim.all.push(this)
  }
  observe() {}
  disconnect() {
    this.disconnected = true
  }
}

const windowShim = {
  localStorage: (() => {
    const store = new Map()
    return {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, value),
    }
  })(),
  setInterval: () => 1,
  clearInterval: () => {},
  requestAnimationFrame: () => 1,
  cancelAnimationFrame: () => {},
  getComputedStyle: () => ({ overflowY: "auto" }),
  MutationObserver: MutationObserverShim,
}

const navigatorShim = { language: "zh-CN" }

windowShim.__DSH_BOOT__ = { release: { version: "0.3.0-rc.5" } }

/* ── run the bundle exactly as the client loader would ─────────────────── */
let registered = null
windowShim.__ModuleLoader__ = {
  load: (row) => {
    registered = row
  },
}

const run = new Function(
  "window",
  "document",
  "navigator",
  `${SOURCE}\n//# sourceURL=dsh-sidebar-focus-top/lib/client.js`,
)
run.call(windowShim, windowShim, documentShim, navigatorShim)

assert.ok(registered !== null, "bundle must register a row with __ModuleLoader__")
assert.equal(registered.id, "dsh-sidebar-focus-top", "row id must be the package name")
assert.equal(typeof registered.factory, "function", "row must expose a factory")

const requireSeed = (name) => {
  if (name === "react") return React
  if (name === "react-dom/client") {
    return {
      createRoot: () => ({ render: () => {}, unmount: () => {} }),
    }
  }
  if (name === "@deepseek-ai/dsh-client-ui-primitives") return primitives
  throw new Error(`unexpected require: ${name}`)
}

const plugin = registered.factory(requireSeed)
assert.equal(typeof plugin.apply, "function", "factory must export apply")
assert.ok(Array.isArray(plugin.inject), "factory must export an inject list")
assert.deepEqual(
  [...plugin.inject].sort(),
  ["locale", "sessions", "uiSession", "uiSession.sessionStatus", "uiWorkspace", "workspaces"].sort(),
  "inject must name exactly the services the plugin reads",
)
// DSH 0.2.2-rc.2 made the status table a separate service. Reading it without
// declaring both names is refused with "cannot get property ... without inject".
assert.ok(
  plugin.inject.includes("uiSession.sessionStatus"),
  "the status service must be injected since DSH 0.2.2-rc.2",
)

/* ── snapshot stores, matching the DSH client store contract ───────────── */
function snapshotStore(initial) {
  let value = initial
  const listeners = new Set()
  return {
    getSnapshot: () => value,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

const NOW = 10 * 60_000

const sessionList = snapshotStore({
  ids: [
    "s-running",
    "s-unread",
    "s-approval",
    "s-idle",
    "s-archived",
    "s-subagent",
    "s-blank",
    "s-titled-pinned",
  ],
  byId: {
    "s-running": { id: "s-running", title: "Running one", updatedAt: NOW - 1_000, blank: false },
    "s-unread": { id: "s-unread", title: "Finished one", updatedAt: NOW - 5_000, blank: false },
    "s-approval": { id: "s-approval", title: "Needs approval", updatedAt: NOW - 9_000, blank: false },
    "s-idle": { id: "s-idle", title: "Quiet one", updatedAt: NOW - 2_000, blank: false },
    "s-archived": { id: "s-archived", title: "Archived", updatedAt: NOW - 3_000, blank: false },
    "s-subagent": { id: "s-subagent", title: "Child", updatedAt: NOW - 4_000, blank: false, origin: "subagent" },
    "s-blank": { id: "s-blank", title: "", updatedAt: NOW - 6_000, blank: true },
    "s-titled-pinned": { id: "s-titled-pinned", title: "Pinned running", updatedAt: NOW - 7_000, blank: false },
  },
  phase: "ready",
  projectionsBySession: {},
})

const statusStore = snapshotStore(
  new Map([
    ["s-running", { running: true }],
    ["s-unread", { completionUnread: true }],
    ["s-approval", { pendingInteraction: { kind: "approval" } }],
    ["s-idle", {}],
    ["s-archived", { running: true }],
    ["s-subagent", { running: true }],
    ["s-titled-pinned", { running: true }],
  ]),
)

const workspaceStore = snapshotStore({
  items: [],
  archivedSessionIds: ["s-archived"],
  pinnedSessionIds: ["s-titled-pinned"],
  state: "ready",
  phase: "ready",
  error: null,
})

const localeStore = snapshotStore({ active: "zh", locales: [], revision: 1 })

/* ── drive apply() against a fake Cordis context ───────────────────────── */
const effects = []
const opened = []

const ctx = {
  get(name) {
    switch (name) {
      case "sessions":
        return { list: sessionList }
      case "workspaces":
        return { list: workspaceStore }
      case "uiSession":
        return { sessionStatus: statusStore }
      case "uiWorkspace":
        return { openSession: (id) => opened.push(id) }
      case "locale":
        return {
          getSnapshot: localeStore.getSnapshot,
          subscribe: localeStore.subscribe,
        }
      default:
        return undefined
    }
  },
  effect(fn, label) {
    const dispose = fn()
    effects.push({ label, dispose })
    return dispose
  },
}

plugin.apply(ctx)

assert.equal(created.styles.length, 1, "apply must install the stylesheet exactly once")
assert.equal(
  created.containers.filter((node) => node.dataset.sftRoot === "").length,
  1,
  "apply must create exactly one root container",
)
assert.equal(
  created.containers.filter((node) => node.dataset.sftWarn === "").length,
  1,
  "apply must create exactly one compatibility banner",
)
assert.ok(MutationObserverShim.all.length >= 1, "apply must observe the DOM for list swaps")
assert.ok(effects.length >= 2, "apply must register its mount and language effects")

/* ── invoke the section for real ──────────────────────────────────────── */
/**
 * The bundle keeps its component private, so it is reached the way the plugin
 * itself reaches it: by intercepting the element handed to `root.render`. The
 * element's `type` is the component function, which the eager React stand-in
 * can then be called with directly.
 */
function renderSection() {
  let element = null
  const capture = {
    createRoot: () => ({
      render: (node) => {
        element = node
      },
      unmount: () => {},
    }),
  }

  let row = null
  windowShim.__ModuleLoader__.load = (candidate) => {
    row = candidate
  }
  run.call(windowShim, windowShim, documentShim, navigatorShim)

  const captured = row.factory((name) => {
    if (name === "react") return React
    if (name === "react-dom/client") return capture
    if (name === "@deepseek-ai/dsh-client-ui-primitives") return primitives
    throw new Error(`unexpected require: ${name}`)
  })

  let now = NOW
  const ctx2 = {
    get: ctx.get,
    effect(fn) {
      return fn()
    },
  }
  captured.apply(ctx2)

  assert.ok(element !== null, "apply must render the section through createRoot")
  assert.equal(typeof element.type, "function", "the rendered element must be the component")

  // The component reads `Date.now()` for its relative-time tick.
  const realNow = Date.now
  Date.now = () => now
  try {
    return { tree: element.type(element.props), stop: () => (Date.now = realNow) }
  } catch (error) {
    Date.now = realNow
    throw error
  }
}

/** Walk an element tree, collecting every node that satisfies a predicate. */
function collect(node, predicate, out = []) {
  if (node === null || node === undefined) return out
  if (Array.isArray(node)) {
    for (const child of node) collect(child, predicate, out)
    return out
  }
  if (typeof node !== "object") return out
  if (predicate(node)) out.push(node)
  collect(node.props?.children, predicate, out)
  return out
}

/**
 * Run the bundle against one fixture set and return the rendered tree.
 *
 * Each call re-executes the bundle body so no state leaks between cases; the
 * component is reached by intercepting the element handed to `root.render`,
 * which is exactly the path the plugin itself uses.
 */
function renderTree(fixture) {
  let element = null
  const capture = {
    createRoot: () => ({
      render: (node) => {
        element = node
      },
      unmount: () => {},
    }),
  }

  let row = null
  windowShim.__ModuleLoader__.load = (candidate) => {
    row = candidate
  }
  run.call(windowShim, windowShim, documentShim, navigatorShim)

  const captured = row.factory((name) => {
    if (name === "react") return React
    if (name === "react-dom/client") return capture
    if (name === "@deepseek-ai/dsh-client-ui-primitives") return primitives
    throw new Error(`unexpected require: ${name}`)
  })

  captured.apply({
    get(name) {
      switch (name) {
        case "sessions":
          return { list: snapshotStore(fixture.sessions) }
        case "workspaces":
          return { list: snapshotStore(fixture.workspaces) }
        case "uiSession":
          return { sessionStatus: snapshotStore(fixture.statuses) }
        case "uiWorkspace":
          return { openSession: () => {} }
        case "locale":
          return {
            getSnapshot: () => ({ active: fixture.language }),
            subscribe: () => () => {},
          }
        default:
          return undefined
      }
    },
    effect(fn) {
      return fn()
    },
  })

  assert.ok(element !== null, "apply must render the section through createRoot")
  return element.type(element.props)
}

const { tree, stop } = renderSection()
stop()

assert.ok(tree !== null && tree !== undefined, "the section must render when rows qualify")

const rowNodes = collect(tree, (node) => String(node.props?.["data-row-key"] ?? "").startsWith("focus:"))
const renderedIds = rowNodes.map((node) => node.props["data-row-key"].slice("focus:".length))

/* Membership: status, not position. */
assert.deepEqual(
  [...renderedIds].sort(),
  ["s-approval", "s-running", "s-titled-pinned", "s-unread"].sort(),
  "exactly the non-idle, openable sessions appear",
)

/* Exclusions carry the reason each filter exists. */
assert.ok(!renderedIds.includes("s-idle"), "an idle session must not appear")
assert.ok(!renderedIds.includes("s-archived"), "an archived session must not appear")
assert.ok(!renderedIds.includes("s-subagent"), "a subagent child must not appear")
assert.ok(!renderedIds.includes("s-blank"), "the provisional blank session must not appear")

/* Order: needs-you first, then running, then finished-unread. */
assert.deepEqual(
  renderedIds,
  ["s-approval", "s-running", "s-titled-pinned", "s-unread"],
  "rows order by precedence, then recency",
)

/* Presentation: title fallback, status dot state, pin marker. */
const titles = rowNodes.map((node) => {
  const titleNode = collect(node, (child) => child.props?.className?.includes("sftTitle"))[0]
  return titleNode?.props?.children
})
assert.deepEqual(titles, ["Needs approval", "Running one", "Pinned running", "Finished one"])

const urgent = rowNodes.map((node) =>
  Boolean(collect(node, (child) => String(child.props?.className ?? "").includes("sftTitleUrgent")).length),
)
assert.deepEqual(
  urgent,
  [true, false, false, false],
  "only the approval row is emphasised",
)

const pinnedMarkers = rowNodes.map((node) =>
  collect(node, (child) => child.props?.role === "img" && child.props?.["aria-label"] === "已置顶").length,
)
assert.deepEqual(pinnedMarkers, [0, 0, 1, 0], "the pinned row carries a pin marker")

/* The header reports the full count, independent of the visible cap. */
const header = collect(tree, (node) => node.props?.className === "sftHeader")[0]
assert.ok(header !== undefined, "the section renders a header")
const countNode = collect(header, (node) => node.props?.className === "sftCount")[0]
assert.equal(countNode.props.children, "4 条", "the header counts every qualifying session")

/* A click navigates through the injected service, not through a copied id map. */
rowNodes[0].props.onClick()
assert.deepEqual(opened, ["s-approval"], "a row click opens that session")

/* ── an all-idle workspace renders nothing at all ──────────────────────── */
{
  let element = null
  const capture = {
    createRoot: () => ({ render: (node) => { element = node }, unmount: () => {} }),
  }
  let row = null
  windowShim.__ModuleLoader__.load = (candidate) => {
    row = candidate
  }
  run.call(windowShim, windowShim, documentShim, navigatorShim)
  row
    .factory((name) => {
      if (name === "react") return React
      if (name === "react-dom/client") return capture
      if (name === "@deepseek-ai/dsh-client-ui-primitives") return primitives
      throw new Error(`unexpected require: ${name}`)
    })
    .apply({
      get(name) {
        switch (name) {
          case "sessions":
            return {
              list: snapshotStore({
                ids: ["only-idle"],
                byId: { "only-idle": { id: "only-idle", title: "Quiet", updatedAt: NOW, blank: false } },
                phase: "ready",
                projectionsBySession: {},
              }),
            }
          case "workspaces":
            return {
              list: snapshotStore({
                items: [],
                archivedSessionIds: [],
                pinnedSessionIds: [],
                state: "ready",
                phase: "ready",
                error: null,
              }),
            }
          case "uiSession":
            return { sessionStatus: snapshotStore(new Map([["only-idle", {}]])) }
          case "locale":
            return { getSnapshot: () => ({ active: "en" }), subscribe: () => () => {} }
          default:
            return undefined
        }
      },
      effect(fn) {
        return fn()
      },
    })
  assert.equal(element.type(element.props), null, "with nothing new the section renders nothing")
}

/* ── the English dictionary is reachable ──────────────────────────────── */
assert.equal(typeof plugin.inject, "object", "inject stays a plain list")

/* ── the five-row cap collapses the surplus into one line ─────────────── */
{
  const many = {}
  const manyIds = []
  for (let index = 0; index < 7; index += 1) {
    const id = `cap-${index}`
    manyIds.push(id)
    many[id] = { id, title: `Cap ${index}`, updatedAt: NOW - index * 1_000, blank: false }
  }
  const capped = renderTree({
    sessions: {
      ids: manyIds,
      byId: many,
      phase: "ready",
      projectionsBySession: {},
    },
    statuses: new Map(manyIds.map((id) => [id, { running: true }])),
    workspaces: {
      items: [],
      archivedSessionIds: [],
      pinnedSessionIds: [],
      state: "ready",
      phase: "ready",
      error: null,
    },
    language: "zh",
  })

  const cappedRows = collect(capped, (node) => String(node.props?.["data-row-key"] ?? "").startsWith("focus:"))
  assert.equal(cappedRows.length, 5, "at most five rows render")

  const moreLine = collect(capped, (node) => node.props?.className === "sftMore")[0]
  assert.ok(moreLine !== undefined, "the surplus is announced")
  assert.equal(moreLine.props.children, "还有 2 条", "the surplus line counts the hidden rows")

  const headerCount = collect(capped, (node) => node.props?.className === "sftCount")[0]
  assert.equal(headerCount.props.children, "7 条", "the header counts all qualifying rows, not the capped view")
}

/* ── the English dictionary renders through the same code path ────────── */
{
  const englishTree = renderTree({
    sessions: {
      ids: ["en-1"],
      byId: { "en-1": { id: "en-1", title: "Hello", updatedAt: NOW, blank: false } },
      phase: "ready",
      projectionsBySession: {},
    },
    statuses: new Map([["en-1", { running: true }]]),
    workspaces: {
      items: [],
      archivedSessionIds: [],
      pinnedSessionIds: [],
      state: "ready",
      phase: "ready",
      error: null,
    },
    language: "en-US",
  })
  const label = collect(englishTree, (node) => node.props?.className === "sftLabel")[0]
  assert.equal(label.props.children, "Latest", "the English dictionary is selected by locale")
  const count = collect(englishTree, (node) => node.props?.className === "sftCount")[0]
  assert.equal(count.props.children, "1", "the English count template omits the noun")
}

/* ── the section is visually separated from the list below it ─────────── */
{
  const css = created.styles[created.styles.length - 1].textContent

  // The sidebar background is flat in the light theme, so a tint alone would
  // be invisible there; the block needs a rule as well as a surface.
  assert.match(
    css,
    /\.sftRoot\{[^}]*background:var\(--dsw-alias-interactive-bg-hover\)/,
    "the section paints a distinct surface",
  )
  assert.match(
    css,
    /\.sftRoot:after\{[^}]*background:var\(--dsw-alias-state-warn-primary\)/,
    "the section closes with a warm rule against the list",
  )
  assert.match(
    css,
    /\.sftRoot\{[^}]*box-shadow:inset 0 1px 0 0 var\(--dsw-alias-state-warn-secondary\)/,
    "the section opens with a warm hairline against anything above it",
  )

  // Both themes must resolve these, so a bare hex colour is a bug: it would
  // freeze the block to one theme's palette.
  for (const block of css.match(/\.sft[A-Za-z]*\{[^}]*\}/g) ?? []) {
    for (const property of ["color", "background", "box-shadow", "border"]) {
      const declaration = new RegExp(`(?:^|[;{\\s])${property}:([^;}]+)`)
      const match = declaration.exec(block)
      if (match === null) continue
      assert.ok(
        !/#[0-9a-fA-F]{3,8}\b/.test(match[1]),
        `hard-coded colour in "${match[1].trim()}" — use a --dsw alias token so both themes work`,
      )
    }
  }
}

/* ── the section mounts above the owner's list area (DSH 0.3.0-rc.4) ──── */
/**
 * The bundle locates its host through the DOM, so the mount path needs a
 * document fixture. The area mirrors the owner's 0.3.0-rc.4 shape: a
 * `[data-sidebar-list-area]` element whose list rows carry `data-row-key`
 * prefixes; its parent is the body the container is inserted into.
 */
function mountAgainstArea(areaHasRows) {
  const containerBox = { node: null }
  const area = {
    tagName: "DIV",
    querySelector: (selector) => (areaHasRows && selector.includes("data-row-key") ? { match: true } : null),
  }
  const body = {
    tagName: "DIV",
    inserted: null,
    insertBefore(node, reference) {
      this.inserted = { node, reference }
      node.parentElement = this
      node.nextElementSibling = reference
      node.isConnected = true
    },
  }
  area.parentElement = body
  const fixtureDocument = {
    head: { appendChild: () => {} },
    querySelector: (selector) => (selector === '[data-sidebar-list-area]' ? area : null),
    createElement: (tag) => {
      const node = {
        tagName: tag.toUpperCase(),
        dataset: {},
        children: [],
        hidden: false,
        isConnected: false,
        nextElementSibling: null,
        parentElement: null,
        appendChild(child) {
          this.children.push(child)
          child.parentElement = this
        },
        remove() { this.isConnected = false },
      }
      if (containerBox.node === null) containerBox.node = node
      return node
    },
    body: {},
  }

  let element = null
  const capture = {
    createRoot: () => ({ render: (node) => { element = node }, unmount: () => {} }),
  }
  let row = null
  windowShim.__ModuleLoader__.load = (candidate) => { row = candidate }
  run.call(windowShim, windowShim, fixtureDocument, navigatorShim)
  row
    .factory((name) => {
      if (name === "react") return React
      if (name === "react-dom/client") return capture
      if (name === "@deepseek-ai/dsh-client-ui-primitives") return primitives
      throw new Error(`unexpected require: ${name}`)
    })
    .apply({
      get: () => undefined,
      effect(fn) {
        return fn()
      },
    })
  assert.ok(element !== null, "apply must still render the section element")
  return body.inserted?.node ?? containerBox.node
}

{
  const container = mountAgainstArea(true)
  assert.ok(container.parentElement !== null, "a visible list hosts the container above it")
  assert.equal(
    container.nextElementSibling?.tagName,
    "DIV",
    "the container parks directly above the list area element",
  )
}

{
  const container = mountAgainstArea(false)
  assert.equal(container.parentElement, null, "search results (no data-row-key rows) keep the section hidden")
}

/* ── compatibility self-check against window.__DSH_BOOT__.release.version ─ */
/**
 * The host publishes its release version in `__DSH_BOOT__.release.version`.
 * Every DSH upgrade requires a page reload, so checking at mount is enough;
 * the banner must stay hidden inside the verified range and show the actual
 * version plus the required range outside it.
 */
function renderCompatibility(version) {
  windowShim.__DSH_BOOT__ = version === undefined ? undefined : { release: { version } }
  const local = { styles: [], containers: [] }
  const doc = {
    head: { appendChild: () => {} },
    querySelector: () => null,
    body: {},
    createElement: (tag) => {
      const node = {
        tagName: tag.toUpperCase(),
        dataset: {},
        textContent: "",
        children: [],
        hidden: false,
        isConnected: false,
        nextElementSibling: null,
        parentElement: null,
        appendChild(child) {
          this.children.push(child)
          child.parentElement = this
        },
        remove() {},
      }
      local.containers.push(node)
      return node
    },
  }
  let row = null
  windowShim.__ModuleLoader__.load = (candidate) => { row = candidate }
  run.call(windowShim, windowShim, doc, navigatorShim)
  row
    .factory((name) => {
      if (name === "react") return React
      if (name === "react-dom/client") return { createRoot: () => ({ render: () => {}, unmount: () => {} }) }
      if (name === "@deepseek-ai/dsh-client-ui-primitives") return primitives
      throw new Error(`unexpected require: ${name}`)
    })
    .apply({ get: () => undefined, effect(fn) { return fn() } })
  const banner = local.containers.find((node) => node.dataset.sftWarn === "")
  assert.ok(banner !== undefined, "apply must create the compatibility banner")
  return banner
}

{
  const banner = renderCompatibility("0.3.0-rc.5")
  assert.equal(banner.hidden, true, "a supported DSH version stays completely silent")
}

{
  const banner = renderCompatibility("0.3.9")
  assert.equal(banner.hidden, true, "a later 0.3.x release stays silent")
}

{
  const banner = renderCompatibility("0.3.0-rc.4")
  assert.equal(banner.hidden, true, "the lower bound itself is supported")
}

{
  const banner = renderCompatibility("0.4.0")
  assert.equal(banner.hidden, false, "an out-of-range DSH version shows the warning")
  const text = banner.children.map((child) => child.textContent).join(" ")
  assert.match(text, /0\.4\.0/, "the warning names the actual DSH version")
  assert.match(text, /\^0\.3\.0-rc\.4/, "the warning names the verified range")
}

{
  const banner = renderCompatibility("0.4.0-rc.1")
  assert.equal(banner.hidden, false, "a prerelease of the next minor is outside ^0.3.0-rc.4")
}

{
  const banner = renderCompatibility("0.3.0-rc.3")
  assert.equal(banner.hidden, false, "a version below the lower bound is outside the verified range")
}

{
  const banner = renderCompatibility(undefined)
  assert.equal(banner.hidden, true, "a host without a release label does not raise a false warning")
}

{
  const manifest = JSON.parse(readFileSync(join(HERE, "..", "package.json"), "utf8"))
  assert.equal(
    manifest.engines.dsh,
    ">=0.3.0-rc.4",
    "engines.dsh is wide enough for the warning to load on a future major/minor",
  )
}

console.log("smoke: bundle registers, exports apply/inject, mounts once")
console.log(`smoke: effects=${effects.length} observers=${MutationObserverShim.all.length} styles=${created.styles.length}`)
console.log(`smoke: rendered rows = ${renderedIds.join(", ")}`)
console.log("smoke: compatibility self-check OK")
console.log("smoke: OK")
