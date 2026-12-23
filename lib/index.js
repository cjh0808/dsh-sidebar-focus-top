/**
 * dsh-sidebar-focus-top — host half.
 *
 * The whole feature is browser-side: this package exists so the Loader has a
 * Node entry to mount, which is what makes `dsh.client` discoverable and the
 * bundle servable. There is deliberately no host behavior.
 */

/** Host plugin body — no host-side behavior for the sidebar focus section. */
export function apply() {}

export default { apply }
