/**
 * dsh-sidebar-focus-top — browser bundle.
 *
 * A "Latest / 最新" block at the top of the sidebar's session list holding every
 * session that has new content the reader has not dealt with yet:
 *
 *   - running            (the ongoing spinner dot)
 *   - pendingInteraction (approval / plan review / question — the warning dot)
 *   - completionUnread   (finished while unwatched — the done dot)
 *
 * The block is additive: those rows keep their usual place inside their
 * Workspace, so nothing is moved out from under the reader. A row leaves the
 * block on the tick its status returns to idle — the same instant its dot
 * disappears.
 *
 * Why DOM attachment: `sidebar.workspaces` is a `single` slot owned by
 * `@deepseek-ai/dsh-client-ui-workspace`, and that package renders no seat above
 * its list. The owner's list body is therefore the only place a block can sit
 * above every Workspace group, so this plugin mounts its own React root there
 * and drives it from the same services the owner reads. The owner marks that
 * body with the stable `data-sidebar-list-area` attribute since DSH
 * 0.3.0-rc.4 — the anchor this plugin attaches to.
 *
 * Data comes from Cordis services, never from copied state:
 *   sessions.list           → Session summaries (title / recency / blank / origin)
 *   workspaces.list         → Workspace membership, pin set, archive set
 *   uiSession.sessionStatus → live running / pending / unread per Session
 *   uiWorkspace.openSession → row navigation
 */

window.__ModuleLoader__.load({
  id: "dsh-sidebar-focus-top",
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" })

    const React = require("react")
    const { createRoot } = require("react-dom/client")
    const primitives = require("@deepseek-ai/dsh-client-ui-primitives")

    const { createElement: h, useCallback, useEffect, useMemo, useState, useSyncExternalStore } = React

    //#region dictionaries
    const zh = {
      title: "最新",
      count: "{n} 条",
      expand: "展开最新分区",
      collapse: "收起最新分区",
      more: "还有 {n} 条",
      aria: "有新内容的会话",
      untitled: "未命名",
      pinned: "已置顶",
      running: "进行中",
      waitingApproval: "等待审批",
      planReview: "计划待审",
      waitingAnswer: "等待回答",
      completed: "已完成",
      idle: "空闲",
      approval: "待审批",
      answer: "待回答",
      now: "刚刚",
      minutes: "{n}分钟",
      hours: "{n}小时",
      days: "{n}天",
      months: "{n}个月",
      years: "{n}年",
      compatTitle: "插件需要更新",
      compatMessage: "当前 DSH {actual} 超出本插件已验证范围 {range}，置顶功能可能失效。请更新「侧边栏最新置顶」插件。",
    }

    const en = {
      title: "Latest",
      count: "{n}",
      expand: "Expand the latest section",
      collapse: "Collapse the latest section",
      more: "{n} more",
      aria: "Sessions with new content",
      untitled: "Untitled",
      pinned: "Pinned",
      running: "Running",
      waitingApproval: "Waiting for approval",
      planReview: "Plan review",
      waitingAnswer: "Waiting for an answer",
      completed: "Completed",
      idle: "Idle",
      approval: "Approval",
      answer: "Answer",
      now: "now",
      minutes: "{n}min",
      hours: "{n}h",
      days: "{n}d",
      months: "{n}mo",
      years: "{n}y",
      compatTitle: "Plugin update needed",
      compatMessage: "DSH {actual} is outside the verified range {range} for this plugin. The Latest section may stop working — please update the Sidebar Focus Top plugin.",
    }
    //#endregion

    //#region styles
    const STYLE_TAG = "dsh-sidebar-focus-top/focus-top.css"
    const CSS = `
/* The section reads as one block against the list below it. Three cues stack,
   because the sidebar background is flat in the light theme (bg-layer-1/2/3 all
   resolve to the same white there), so a tint alone would be invisible:
     1. a faint tinted panel        — carries the block in the dark theme
     2. a warm hairline at the top   — marks where the block starts
     3. a warm rule at the foot      — the hard boundary against the sessions
   Both rules use the amber state token on purpose: a neutral grey hairline
   proved too easy to miss against the flat light background, and amber reads as
   "attention" without the failure connotation a red line would carry. Every
   colour is an alias token, so both themes resolve it correctly. */
.sftRoot{box-sizing:border-box;display:flex;flex-direction:column;gap:2px;
  margin:0 0 6px;padding:4px 4px 6px;flex:none;
  border-radius:var(--dsw-radius-lg,8px);
  background:var(--dsw-alias-interactive-bg-hover);
  box-shadow:inset 0 1px 0 0 var(--dsw-alias-state-warn-secondary)}
.sftRoot:after{content:"";display:block;height:2px;margin:6px 4px 0;
  background:var(--dsw-alias-state-warn-primary);border-radius:1px;flex:none}
.sftHeader{box-sizing:border-box;display:flex;align-items:center;gap:4px;height:26px;padding:0 6px;
  border-radius:var(--dsw-radius-md);color:var(--dsw-alias-label-secondary);background:0 0;border:none;
  cursor:pointer;font:inherit;font-size:12px;font-weight:500;line-height:18px;text-align:left;width:100%}
.sftHeader:hover{background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary)}
.sftHeader:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}
.sftChevron{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;
  transition:transform .15s var(--ds-ease-in-out,ease)}
.sftChevronOpen{transform:rotate(90deg)}
.sftLabel{flex:none;white-space:nowrap;color:var(--dsw-alias-state-warn-primary);font-weight:600}
.sftCount{flex:none;color:var(--dsw-alias-label-tertiary);font-size:11px;
  font-variant-numeric:tabular-nums;margin-left:2px}
.sftRule{flex:1;min-width:8px;height:1px;background:var(--dsw-alias-state-warn-secondary);margin-left:6px;opacity:.6}
.sftRows{display:flex;flex-direction:column;gap:2px}
.sftRow{box-sizing:border-box;display:flex;align-items:center;height:32px;padding:0 6px;
  border-radius:var(--dsw-radius-md);cursor:pointer;user-select:none;outline:none;
  color:var(--dsw-alias-label-primary);background:0 0;font:inherit;text-align:left;width:100%}
.sftRow:hover{background:var(--dsw-alias-interactive-bg-active)}
.sftRow:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}
.sftRowCurrent{background:var(--dsw-alias-interactive-bg-active)}
.sftSlot{width:16px;height:20px;flex:none;display:inline-flex;align-items:center;justify-content:center;
  color:var(--dsw-alias-label-tertiary)}
.sftTitle{text-overflow:ellipsis;white-space:nowrap;min-width:0;overflow:hidden;flex:1;
  font-size:14px;line-height:20px;margin:0 6px 0 4px}
.sftTitleUrgent{font-weight:500}
.sftTime{flex:none;color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:16px}
.sftMore{box-sizing:border-box;display:block;width:100%;height:26px;padding:0 6px 0 26px;
  color:var(--dsw-alias-label-tertiary);background:0 0;border:none;font:inherit;font-size:12px;
  line-height:26px;text-align:left;border-radius:var(--dsw-radius-md);cursor:default}
.sftSr{clip:rect(0 0 0 0);white-space:nowrap;width:1px;height:1px;position:absolute;overflow:hidden}
.sftWarn{box-sizing:border-box;display:flex;flex-direction:column;gap:4px;margin:0 0 6px;padding:8px 10px;
  border-radius:var(--dsw-radius-lg,8px);
  background:var(--dsw-alias-state-warn-secondary);
  border-left:3px solid var(--dsw-alias-state-warn-primary);
  color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px}
.sftWarn[hidden]{display:none}
.sftWarnTitle{font-weight:600;color:var(--dsw-alias-state-warn-primary)}
.sftWarnText{color:var(--dsw-alias-label-primary)}
`

    function installStyle() {
      if (typeof document === "undefined") return
      if (document.querySelector(`style[data-plugin-css=${JSON.stringify(STYLE_TAG)}]`) !== null) return
      const tag = document.createElement("style")
      tag.dataset.plugin = "dsh-sidebar-focus-top"
      tag.dataset.pluginCss = STYLE_TAG
      tag.textContent = CSS
      document.head.appendChild(tag)
    }
    //#endregion

    //#region persisted preference
    const PREF_KEY = "dsh.sidebar.focus-top.v1"

    function readCollapsed() {
      try {
        const raw = window.localStorage.getItem(PREF_KEY)
        return raw !== null && JSON.parse(raw)?.collapsed === true
      } catch {
        return false
      }
    }

    function writeCollapsed(collapsed) {
      try {
        window.localStorage.setItem(PREF_KEY, JSON.stringify({ collapsed }))
      } catch {
        /* Private mode, or a locked-down profile: the section still works, it just forgets. */
      }
    }
    //#endregion

    //#region compatibility self-check
    /**
     * Verified DSH range. `engines.dsh` in package.json is intentionally wider
     * (`>=0.3.0-rc.4`) so DSH still loads this bundle on a future release; this
     * constant is the range the code was actually tested against. Keep the two
     * in sync whenever the supported range changes.
     */
    const SUPPORTED_DSH = "^0.3.0-rc.4"

    function parseSemver(value) {
      const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(String(value ?? "").trim())
      if (match === null) return null
      return {
        major: Number(match[1]),
        minor: Number(match[2]),
        patch: Number(match[3]),
        pre: match[4] === undefined ? [] : match[4].split("."),
      }
    }

    function compareIdentifiers(left, right) {
      const leftNumeric = /^\d+$/.test(left)
      const rightNumeric = /^\d+$/.test(right)
      if (leftNumeric && rightNumeric) return Number(left) - Number(right)
      if (leftNumeric) return -1
      if (rightNumeric) return 1
      return left < right ? -1 : left > right ? 1 : 0
    }

    function compareSemver(left, right) {
      for (const key of ["major", "minor", "patch"]) {
        if (left[key] !== right[key]) return left[key] - right[key]
      }
      if (left.pre.length === 0 && right.pre.length === 0) return 0
      if (left.pre.length === 0) return 1
      if (right.pre.length === 0) return -1
      const shared = Math.min(left.pre.length, right.pre.length)
      for (let index = 0; index < shared; index += 1) {
        const diff = compareIdentifiers(left.pre[index], right.pre[index])
        if (diff !== 0) return diff
      }
      return left.pre.length - right.pre.length
    }

    /** SemVer caret check for one declared range such as `^0.3.0-rc.4`. */
    function satisfiesCaret(version, range) {
      const actual = parseSemver(version)
      const match = /^\^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(String(range ?? "").trim())
      if (actual === null || match === null) return false
      const lower = parseSemver(match[0].slice(1))
      const major = Number(match[1])
      const minor = Number(match[2])
      const patch = Number(match[3])
      const upper =
        major > 0
          ? { major: major + 1, minor: 0, patch: 0, pre: ["0"] }
          : minor > 0
            ? { major: 0, minor: minor + 1, patch: 0, pre: ["0"] }
            : { major: 0, minor: 0, patch: patch + 1, pre: ["0"] }
      return compareSemver(actual, lower) >= 0 && compareSemver(actual, upper) < 0
    }

    /** Host release label published in the boot graph; absent on older Hosts. */
    function hostVersion() {
      return window.__DSH_BOOT__?.release?.version
    }
    //#endregion

    //#region derivation
    /** Cap on rendered rows; the surplus collapses into one summary line. */
    const MAX_ROWS = 5

    /** Precedence: things that need the reader first, then live work, then unread completions. */
    const RANK_URGENT = 0
    const RANK_RUNNING = 1
    const RANK_DONE = 2

    /** Status dot state plus wording for one Session, mirroring the owner's precedence. */
    function describeStatus(status, dictionary) {
      if (status === undefined || status === null) return { state: "idle", label: dictionary.idle }
      switch (status.pendingInteraction?.kind) {
        case "approval":
          return { state: "warning", label: dictionary.waitingApproval, compact: dictionary.approval }
        case "plan-review":
          return { state: "warning", label: dictionary.planReview, compact: dictionary.planReview }
        case "question":
          return { state: "warning", label: dictionary.waitingAnswer, compact: dictionary.answer }
        default:
          break
      }
      if (status.running === true) return { state: "ongoing", label: dictionary.running }
      if (status.completionUnread === true) return { state: "done", label: dictionary.completed }
      return { state: "idle", label: dictionary.idle }
    }

    const EMPTY_ROWS = Object.freeze([])

    /**
     * Collect every Session with new content.
     *
     * A row qualifies when its live status is anything other than idle and the
     * row is openable: not a subagent child, not the provisional blank New
     * Session, not archived.
     *
     * @param sessions - `sessions.list` snapshot.
     * @param statuses - `uiSession.sessionStatus` snapshot.
     * @param workspaces - `workspaces.list` snapshot.
     * @returns rows in display order.
     */
    function deriveRows(sessions, statuses, workspaces) {
      if (sessions === undefined || sessions === null) return EMPTY_ROWS
      if (statuses === undefined || statuses === null || typeof statuses.get !== "function") return EMPTY_ROWS
      const archived = new Set(workspaces?.archivedSessionIds ?? [])
      const pinned = new Set(workspaces?.pinnedSessionIds ?? [])
      const rows = []
      for (const id of sessions.ids ?? []) {
        const session = sessions.byId?.[id]
        if (session === undefined) continue
        if (session.origin === "subagent") continue
        if (session.blank === true) continue
        if (archived.has(id)) continue
        const status = statuses.get(id)
        if (status === undefined) continue
        const urgent = status.pendingInteraction !== undefined && status.pendingInteraction !== null
        const running = status.running === true
        const unread = status.completionUnread === true
        if (!urgent && !running && !unread) continue
        rows.push({
          id,
          title: (session.title ?? "").trim(),
          updatedAt: Number(session.updatedAt) || 0,
          pinned: pinned.has(id),
          status,
          rank: urgent ? RANK_URGENT : running ? RANK_RUNNING : RANK_DONE,
        })
      }
      if (rows.length === 0) return EMPTY_ROWS
      rows.sort((left, right) => {
        if (left.rank !== right.rank) return left.rank - right.rank
        if (left.updatedAt !== right.updatedAt) return right.updatedAt - left.updatedAt
        return left.id < right.id ? -1 : 1
      })
      return rows
    }
    //#endregion

    //#region component
    /** Subscribe a React component to one Cordis snapshot source. */
    function useSnapshot(source) {
      const subscribe = useCallback(
        (onChange) =>
          source === undefined || typeof source.subscribe !== "function"
            ? () => {}
            : source.subscribe(onChange),
        [source],
      )
      const getSnapshot = useCallback(
        () => (source === undefined || typeof source.getSnapshot !== "function" ? undefined : source.getSnapshot()),
        [source],
      )
      return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
    }

    /** Compact relative time, matching the owner's sidebar row. */
    function relativeLabel(dictionary, updatedAt, now) {
      const relative = primitives.relativeTime(updatedAt === 0 ? now : updatedAt, now)
      switch (relative.unit) {
        case "minutes":
          return dictionary.minutes.replace("{n}", relative.n)
        case "hours":
          return dictionary.hours.replace("{n}", relative.n)
        case "days":
          return dictionary.days.replace("{n}", relative.n)
        case "months":
          return dictionary.months.replace("{n}", relative.n)
        case "years":
          return dictionary.years.replace("{n}", relative.n)
        default:
          return dictionary.now
      }
    }

    /**
     * The section itself.
     *
     * @param props.sources - the three Cordis snapshot sources.
     * @param props.dictionary - active-language strings.
     * @param props.openSession - navigation callback.
     */
    function Section({ sources, dictionary, openSession }) {
      const sessions = useSnapshot(sources.sessions)
      const statuses = useSnapshot(sources.statuses)
      const workspaces = useSnapshot(sources.workspaces)
      const [collapsed, setCollapsed] = useState(readCollapsed)
      const [now, setNow] = useState(() => Date.now())

      /* Relative times only move on a minute scale; no need to wake on every frame. */
      useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 30_000)
        return () => window.clearInterval(timer)
      }, [])

      const rows = useMemo(
        () => deriveRows(sessions, statuses, workspaces),
        [sessions, statuses, workspaces],
      )

      const currentId = useMemo(() => {
        for (const session of Object.values(sessions?.byId ?? {})) {
          if ((session.retainedBy?.mainView ?? 0) > 0) return session.id
        }
        return undefined
      }, [sessions])

      if (sessions?.phase !== "ready") return null
      if (workspaces?.phase !== "ready") return null
      if (rows.length === 0) return null

      const toggle = () => {
        const next = !collapsed
        setCollapsed(next)
        writeCollapsed(next)
      }

      const visible = collapsed ? EMPTY_ROWS : rows.slice(0, MAX_ROWS)
      const hidden = collapsed ? 0 : rows.length - visible.length
      const header = h(
        "button",
        {
          type: "button",
          className: "sftHeader",
          "aria-expanded": collapsed ? "false" : "true",
          "aria-label": collapsed ? dictionary.expand : dictionary.collapse,
          onClick: toggle,
        },
        h(
          "span",
          { className: `sftChevron${collapsed ? "" : " sftChevronOpen"}`, "aria-hidden": "true" },
          h(primitives.IconChevronRightOutlineRegular, { size: 14 }),
        ),
        h("span", { className: "sftLabel" }, dictionary.title),
        h("span", { className: "sftCount" }, dictionary.count.replace("{n}", rows.length)),
        h("span", { className: "sftRule", "aria-hidden": "true" }),
      )

      const body = collapsed
        ? null
        : h(
            "div",
            { className: "sftRows", role: "group", "aria-label": dictionary.aria },
            visible.map((row) => {
              const status = describeStatus(row.status, dictionary)
              return h(
                "div",
                {
                  key: row.id,
                  role: "treeitem",
                  "aria-selected": row.id === currentId ? "true" : "false",
                  "aria-label": row.title === "" ? dictionary.untitled : row.title,
                  tabIndex: 0,
                  className: `sftRow${row.id === currentId ? " sftRowCurrent" : ""}`,
                  "data-row-key": `focus:${row.id}`,
                  onClick: () => openSession(row.id),
                  onKeyDown: (event) => {
                    if (event.key !== "Enter" && event.key !== " ") return
                    event.preventDefault()
                    openSession(row.id)
                  },
                },
                h("span", { className: "sftSlot" }, h(primitives.StateDot, { state: status.state })),
                h(
                  "span",
                  { className: `sftTitle${status.state === "warning" ? " sftTitleUrgent" : ""}` },
                  row.title === "" ? dictionary.untitled : row.title,
                ),
                h(
                  "span",
                  { className: "sftTime", "aria-hidden": status.compact === undefined ? undefined : "true" },
                  status.compact ?? relativeLabel(dictionary, row.updatedAt, now),
                ),
                row.pinned
                  ? h(
                      "span",
                      { className: "sftSlot", role: "img", "aria-label": dictionary.pinned },
                      h(primitives.IconPinFillRegular, { size: 14 }),
                    )
                  : null,
                h("span", { className: "sftSr" }, status.label),
              )
            }),
            hidden > 0
              ? h("div", { className: "sftMore", role: "status" }, dictionary.more.replace("{n}", hidden))
              : null,
          )

      return h(
        "div",
        { className: "sftRoot", role: "region", "aria-label": dictionary.aria },
        header,
        body,
      )
    }
    //#endregion

    //#region DOM attachment
    /**
     * Locate the list body that should host the section.
     *
     * Since DSH 0.3.0-rc.4 the owner's list area carries the stable
     * `data-sidebar-list-area` attribute. The area is also the section's own
     * vertical scroller, so inserting before it parks the block between the
     * section header and the list: above every Workspace group, fixed while
     * the rows scroll. (The previous anchor, the `data-slot=
     * "sidebar.workspaces"` DOM attribute, no longer exists in this build —
     * the slot survives only as a name.)
     *
     * The area is always mounted, but it hosts real rows only in the wide
     * list modes; its rows carry `data-row-key` prefixes (`session:…`,
     * `workspace:…`). Search results render without any such prefix, so the
     * same check keeps the section hidden while searching — search results
     * stay unobstructed, as on earlier builds.
     *
     * @returns the mount point, or null when the owner is not showing a list.
     */
    function locateHost() {
      const area = document.querySelector('[data-sidebar-list-area]')
      if (area === null) return null
      if (area.querySelector('[data-row-key^="session:"], [data-row-key^="workspace:"]') === null) return null
      const body = area.parentElement
      if (body === null) return null
      return { scroller: area, body }
    }
    /**
     * Keep one container mounted above the list, reinserting it whenever the
     * owner swaps list bodies (grouped ⇄ flat, or a view-option change rebuilds
     * the subtree).
     *
     * @param container - the node holding this plugin's React root.
     * @returns a disposer that stops observing and detaches the node.
     */
    function attach(container) {
      let frame = 0
      let stopped = false

      const place = () => {
        if (stopped) return
        /* Fast path: still parked directly above the list area, so nothing to
        * relayout. The marker is read from the attribute rather than through
        * a fresh locateHost() call, which would query the document on every
        * streaming mutation. */
        if (container.isConnected && container.nextElementSibling?.hasAttribute("data-sidebar-list-area") === true) return
        const host = locateHost()
        if (host === null) {
          if (container.isConnected) container.remove()
          return
        }
        host.body.insertBefore(container, host.scroller)
      }

      const schedule = () => {
        if (stopped || frame !== 0) return
        frame = window.requestAnimationFrame(() => {
          frame = 0
          place()
        })
      }

      /* A missing MutationObserver is not fatal: the section still mounts, it
      * just will not follow a later list rebuild on its own. */
      const Observer = window.MutationObserver
      const observer = typeof Observer === "function" ? new Observer(schedule) : null
      /* Only structural churn matters. Watching the whole body subtree is the
      * price of reacting to list swaps, and the rAF-coalesced `place()` above
      * keeps that cheap: it does no work while the container stays parked. */
      observer?.observe(document.body, { childList: true, subtree: true })
      place()

      return () => {
        stopped = true
        observer?.disconnect()
        if (frame !== 0) window.cancelAnimationFrame(frame)
        container.remove()
      }
    }
    //#endregion

    //#region plugin
    /**
     * Services this plugin reads; the client loader waits for all of them.
     *
     * Since DSH 0.2.2-rc.2 the status table is its own Cordis service. Reading
     * `ctx.uiSession.sessionStatus` without declaring both `uiSession` and
     * `uiSession.sessionStatus` is refused with
     * `cannot get property "uiSession.sessionStatus" without inject`.
     */
    const inject = [
      "sessions",
      "workspaces",
      "uiSession",
      "uiSession.sessionStatus",
      "uiWorkspace",
      "locale",
    ]

    /**
     * Mount the section above the sidebar's session list.
     *
     * @param ctx - client root Cordis context.
     */
    function apply(ctx) {
      if (typeof document === "undefined") return
      installStyle()

      const locale = ctx.get("locale")
      const sources = Object.freeze({
        sessions: ctx.get("sessions")?.list,
        statuses: ctx.get("uiSession")?.sessionStatus,
        workspaces: ctx.get("workspaces")?.list,
      })

      /* One wrapper holds a plain-DOM compatibility banner above the React
       * root: the banner must stay visible even when Section renders nothing,
       * and React must keep sole ownership of its own child container. */
      const container = document.createElement("div")
      container.dataset.sftRoot = ""
      const banner = document.createElement("div")
      banner.dataset.sftWarn = ""
      banner.className = "sftWarn"
      banner.hidden = true
      const bannerTitle = document.createElement("div")
      bannerTitle.className = "sftWarnTitle"
      const bannerText = document.createElement("div")
      bannerText.className = "sftWarnText"
      banner.appendChild(bannerTitle)
      banner.appendChild(bannerText)
      const sectionHost = document.createElement("div")
      container.appendChild(banner)
      container.appendChild(sectionHost)

      let dictionary = pickDictionary(locale)
      const root = createRoot(sectionHost)

      const updateCompatibility = () => {
        const version = hostVersion()
        if (version === undefined || version === null || String(version).trim() === "") {
          banner.hidden = true
          return
        }
        const actual = String(version).trim()
        if (satisfiesCaret(actual, SUPPORTED_DSH)) {
          banner.hidden = true
          return
        }
        bannerTitle.textContent = dictionary.compatTitle
        bannerText.textContent = dictionary.compatMessage
          .replace("{actual}", actual)
          .replace("{range}", SUPPORTED_DSH)
        banner.hidden = false
      }

      const paint = () => {
        root.render(
          h(Section, {
            sources,
            dictionary,
            openSession: (sessionId) => {
              ctx.get("uiWorkspace")?.openSession(sessionId)
            },
          }),
        )
      }

      ctx.effect(() => {
        paint()
        updateCompatibility()
        const detach = attach(container)
        /* A Host that publishes a release requires a page reload to apply it,
         * but a tab restored from bfcache (pageshow) or refocused can observe a
         * new boot graph; re-check cheaply on those events. */
        window.document?.addEventListener?.("visibilitychange", updateCompatibility)
        window.addEventListener?.("pageshow", updateCompatibility)
        return () => {
          detach()
          window.document?.removeEventListener?.("visibilitychange", updateCompatibility)
          window.removeEventListener?.("pageshow", updateCompatibility)
          root.unmount()
        }
      }, "sidebar-focus-top: mount")

      ctx.effect(
        () =>
          locale?.subscribe?.(() => {
            dictionary = pickDictionary(locale)
            paint()
            updateCompatibility()
          }),
        "sidebar-focus-top: language",
      )
    }

    /** Pick the dictionary for the active language. */
    function pickDictionary(locale) {
      const active = String(locale?.getSnapshot?.().active ?? navigator.language ?? "en").toLowerCase()
      return active.startsWith("zh") ? zh : en
    }

    exports.apply = apply
    exports.inject = inject
    return module.exports
  },
})
