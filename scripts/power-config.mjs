const ID = "kg-cities";
const SIZES = ["AAA", "AA", "C", "D", "9V"];
const esc = value => foundry.utils.escapeHTML(String(value ?? ""));
const option = (value, label, selected) =>
  '<option value="' + esc(value) + '"' + (value === selected ? " selected" : "") + '>' + esc(label) + '</option>';

function numberField(name, title, value, min, max, step = 1) {
  return '<label><span>' + title + '</span><input type="number" name="' + name +
    '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + esc(value) + '"></label>';
}

function markup(item, device, battery, comm) {
  const kind = device ? "device" : battery || item.type === "consumable" ? "battery" : "device";
  const profile = device ?? battery ?? {};
  const mode = device?.mode ?? "continuous";
  const light = device?.light;
  const activities = [...(item.system.activities ?? [])].filter(activity => activity.type === "utility");
  return '<label class="kgc-power-enable"><input name="enabled" type="checkbox"' +
    (device || battery ? " checked" : "") + '> Enable Power Config</label>' +
    '<div class="kgc-power-config-fields"' + (device || battery ? "" : " hidden") + '>' +
    '<label><span>Item role</span><select name="kind">' + option("device", "Powered device", kind) +
    option("battery", "Battery pack", kind) + '</select></label>' +
    '<label><span>Cell size</span><select name="cell">' +
    SIZES.map(size => option(size, size, device?.cell === null ? "" : profile.cell ?? "AA")).join("") +
    option("", "None (plugs in)", device?.cell === null ? "" : null) + '</select></label>' +
    '<div data-config-battery>' + numberField("packCount", "Cells per pack", battery?.count ?? 4, 1, 100) +
    '<p>Inventory quantity counts packs. Battery packs are saved as Consumables.</p></div>' +
    '<div data-config-device><div data-config-cells>' + numberField("deviceCount", "Cells required", device?.count || 3, 1, 100) +
    numberField("hours", "Runtime with fresh cells (hours)", device?.hours ?? 3, 0.01, 10000, 0.01) + '</div>' +
    '<label data-config-drain><span>Drain</span><select name="mode">' + option("continuous", "While switched on", mode) +
    option("use", "Per use", mode) + '</select></label>' +
    '<div data-config-cost>' + numberField("useMinutes", "Minutes of charge per use", device?.useMinutes ?? 5, 0.01, 600000, 0.01) + '</div>' +
    '<label><span>Use activity</span><select name="activity">' + option("", "None", device?.activity ?? "") +
    activities.map(activity => option(activity.id, activity.name, device?.activity ?? "")).join("") +
    '</select></label><p>Create a Use activity on the Activities tab to link it here. A device that is switched on applies that activity\'s own effects until it is switched off or runs out.</p>' +
    '<label data-config-light-toggle><input name="emitLight" type="checkbox"' + (light ? " checked" : "") + '> Is light source</label>' +
    '<div data-config-light>' + numberField("bright", "Bright distance", light?.bright ?? 30, 0, 10000) +
    numberField("dim", "Dim distance", light?.dim ?? 60, 0, 10000) +
    numberField("angle", "Beam angle", light?.angle ?? 60, 1, 360) +
    '<label><span>Light color</span><input type="color" name="color" value="' + esc(light?.color ?? "#ffffff") + '"></label>' +
    '<p>White leaves the light untinted. Distances use the scene’s distance units. The beam follows token facing.</p></div>' +
    '<label data-config-comm-toggle><input name="isComm" type="checkbox"' + (comm ? " checked" : "") + '> Is communication device</label>' +
    '<div data-config-comm><label><span>Range</span><select name="comm">' + option("short", "Short range (radio)", comm ?? "short") +
    option("long", "Long range (pager)", comm ?? "short") + '</select></label>' +
    '<p>While it is switched on, its carrier\'s token has a badge, and it counts for their group\'s token.</p></div></div>' +
    '<button type="button" data-save-power-config>Save power settings</button>' +
    '<span role="status" data-power-config-status></span></div>';
}

function setVisibility(root) {
  const value = name => root.querySelector('[name="' + name + '"]');
  const device = value("kind").value === "device";
  const plugged = device && !value("cell").value;
  const continuous = plugged || value("mode").value === "continuous";
  root.querySelector(".kgc-power-config-fields").hidden = !value("enabled").checked;
  root.querySelector("[data-config-device]").hidden = !device;
  root.querySelector("[data-config-battery]").hidden = device;
  root.querySelector("[data-config-cells]").hidden = plugged;
  root.querySelector("[data-config-drain]").hidden = plugged;
  root.querySelector("[data-config-cost]").hidden = continuous;
  root.querySelector("[data-config-comm-toggle]").hidden = !continuous;
  root.querySelector("[data-config-comm]").hidden = !continuous || !value("isComm").checked;
  root.querySelector("[data-config-light-toggle]").hidden = !continuous;
  root.querySelector("[data-config-light]").hidden = !continuous || !value("emitLight").checked;
}

function readProfile(root, current) {
  const field = name => root.querySelector('[name="' + name + '"]');
  const value = name => field(name).value;
  function number(name) {
    const input = field(name);
    if (!input.value || !input.checkValidity()) {
      input.reportValidity();
      throw Error("Enter a valid value for " + input.closest("label").firstElementChild.textContent + ".");
    }
    return Number(input.value);
  }

  const cell = value("cell") || null;
  if (value("kind") === "battery" && !cell) throw Error("Choose the pack's cell size.");
  if (value("kind") === "battery") return { kind: "battery", profile: { cell, count: number("packCount"), uses: true } };
  const mode = cell ? value("mode") : "continuous";
  const hours = cell ? number("hours") : 1;
  const profile = { cell, count: cell ? number("deviceCount") : 0, hours, mode, activity: value("activity") || null };
  if (mode === "use") {
    profile.useMinutes = number("useMinutes");
    if (profile.useMinutes > hours * 60) throw Error("A use cannot cost more than the full runtime.");
  } else if (field("emitLight").checked) {
    // The animation has no field here: keep what the device had.
    const color = value("color").toLowerCase();
    profile.light = { ...current.device?.light, bright: number("bright"), dim: number("dim"), angle: number("angle"),
      color: color === "#ffffff" ? null : color };
    if (profile.light.dim < profile.light.bright) throw Error("Dim distance must be at least the bright distance.");
    if (!profile.light.dim) throw Error("Enter a positive light distance.");
  }
  // Always saved, so that unticking it holds for a known radio or pager too.
  profile.comm = mode !== "use" && field("isComm").checked ? value("comm") : null;
  return { kind: "device", profile };
}

export async function savePowerConfig(item, operation, current) {
  if (!game.user.isGM || !item.isOwner || item.compendium?.locked) throw Error("The GM needs an editable item to configure power.");
  const scope = "flags." + ID + ".";
  const saved = item.getFlag(ID, "powerState");
  if (current.on) throw Error("Turn the device off before changing its power settings.");
  if (saved?.cells?.length && (operation?.kind !== "device" ||
      ["cell", "count", "hours"].some(key => operation.profile[key] !== current.device?.[key]))) {
    throw Error("Eject the batteries before changing the battery bay or runtime.");
  }
  const pack = item.getFlag(ID, "batteryStock");
  const altersPack = operation?.kind !== "battery" ||
    ["cell", "count"].some(key => operation.profile[key] !== current.battery?.[key]);
  if (current.battery && altersPack && (pack?.cells?.length || item.system.uses?.spent)) {
    throw Error("Use up the open battery pack before changing its configuration.");
  }

  // Replaced whole: a merge would leave behind a light that was just turned off.
  const whole = profile => new foundry.data.operators.ForcedReplacement(profile);
  const changes = {};
  if (operation?.kind === "device") changes[scope + "powerProfile"] = whole(operation.profile);
  else if (item.getFlag(ID, "powerProfile")) changes[scope + "-=powerProfile"] = null;
  if (operation?.kind === "battery") changes[scope + "batteryProfile"] = whole(operation.profile);
  else if (item.getFlag(ID, "batteryProfile")) changes[scope + "-=batteryProfile"] = null;

  if (!operation && current.catalog) changes[scope + "powerDisabled"] = true;
  if (operation && item.getFlag(ID, "powerDisabled")) changes[scope + "-=powerDisabled"] = null;

  if (operation?.kind === "battery") {
    const uses = { max: String(operation.profile.count), spent: Number(item.system.uses?.spent) || 0, autoDestroy: false };
    if (item.type !== "consumable") {
      const data = item.toObject().system;
      data.type = { value: "trinket", subtype: "" };
      data.uses = { ...uses, recovery: [] };
      changes.type = "consumable";
      changes.system = new foundry.data.operators.ForcedReplacement(data);
    } else {
      changes["system.uses.max"] = uses.max;
      changes["system.uses.autoDestroy"] = false;
    }
  }
  if (Object.keys(changes).length) {
    const savedItem = await item.update(changes);
    // Foundry also answers with nothing when the item already had these settings.
    const stored = operation && item.getFlag(ID, operation.kind === "device" ? "powerProfile" : "batteryProfile");
    if (!savedItem && !(stored && foundry.utils.equals(stored, operation.profile))) throw Error("Foundry did not confirm the power settings update.");
  }
}

// CAT swaps in its source's copy of the whole item when the source changes or the item is updated, and
// drops flags it does not know. These stay: a shop item's Item Piles section and settings, loaded
// batteries, and power settings, unless the source brings settings of its own and nothing is loaded.
const SETTINGS = ["powerProfile", "batteryProfile", "powerDisabled"];
const CHARGE = ["powerState", "batteryStock"];

export function keepOnSwap(item, changes, options) {
  if (options?.recursive !== false || !changes.flags?.cat?.automation?.source) return;
  const flags = item._source?.flags ?? {};
  if (flags["item-piles"]) changes.flags["item-piles"] = structuredClone(flags["item-piles"]);
  const own = flags[ID];
  if (!own) return;
  const incoming = changes.flags[ID] ?? {};
  const loaded = own.powerState?.cells?.length || own.batteryStock?.cells?.length;
  const keepSettings = loaded || !SETTINGS.some(key => incoming[key] != null);
  const merged = { ...own, ...incoming };
  for (const [keys, from] of [[SETTINGS, keepSettings ? own : incoming], [CHARGE, own]]) {
    for (const key of keys) {
      if (from[key] == null) delete merged[key];
      else merged[key] = from[key];
    }
  }
  changes.flags[ID] = structuredClone(merged);
  // An opened pack keeps the cells already taken from it.
  const spent = item._source.system?.uses?.spent;
  if (own.batteryStock && spent && changes.system?.uses) changes.system.uses.spent = spent;
}

// Tidy redraws this tab from the item whenever the item changes (another module's save, for one). Edits
// not saved yet are kept on the tab's own element, which lasts as long as the sheet is open.
export function keepEdit(holder, itemId, field) {
  if (holder.kgcPowerDraft?.itemId !== itemId) holder.kgcPowerDraft = { itemId, values: {} };
  holder.kgcPowerDraft.values[field.name] = field.type === "checkbox" ? field.checked : field.value;
}

export function restoreEdits(holder, itemId, fieldNamed) {
  const draft = holder.kgcPowerDraft;
  if (draft?.itemId !== itemId) return false;
  for (const [name, value] of Object.entries(draft.values)) {
    const field = fieldNamed(name);
    if (!field) continue;
    if (field.type === "checkbox") field.checked = value;
    else field.value = value;
  }
  return true;
}

export function mountPowerConfig(root, item, getCurrent) {
  if (!root || !item) return;
  root.kgcPowerConfigItem = item;
  if (root.kgcPowerConfigBound) return;
  root.kgcPowerConfigBound = true;
  const initial = getCurrent(item);
  root.innerHTML = markup(item, initial.device, initial.battery, initial.comm);
  const holder = root.parentElement ?? root;
  const showUnsaved = () => { root.querySelector("[data-power-config-status]").textContent = "Not saved yet."; };
  if (restoreEdits(holder, item.id, name => root.querySelector('[name="' + name + '"]'))) showUnsaved();
  setVisibility(root);

  async function persist(operation) {
    if (root.kgcPowerConfigSaving) return;
    root.kgcPowerConfigSaving = true;
    const status = root.querySelector("[data-power-config-status]");
    const save = root.querySelector("[data-save-power-config]");
    const checkbox = root.querySelector('[name="enabled"]');
    save.disabled = true;
    checkbox.disabled = true;
    // Saving redraws the tab: the edits are the item's from here on, unless the save fails.
    const draft = holder.kgcPowerDraft;
    delete holder.kgcPowerDraft;
    try {
      const currentItem = root.kgcPowerConfigItem;
      await savePowerConfig(currentItem, operation, getCurrent(currentItem));
      status.textContent = "Saved.";
      if (operation) ui.notifications.info("Power settings saved.");
    } catch (error) {
      if (operation && draft) holder.kgcPowerDraft = draft;
      if (!operation) {
        checkbox.checked = true;
        setVisibility(root);
      }
      ui.notifications.warn(error.message);
    } finally {
      save.disabled = false;
      checkbox.disabled = false;
      root.kgcPowerConfigSaving = false;
    }
  }

  for (const type of ["input", "change", "submit"]) root.addEventListener(type, event => event.stopPropagation());
  for (const type of ["input", "change"]) root.addEventListener(type, event => {
    if (!event.target.name) return;
    keepEdit(holder, root.kgcPowerConfigItem.id, event.target);
    showUnsaved();
  });
  root.addEventListener("change", event => {
    setVisibility(root);
    if (event.target.name !== "enabled" || event.target.checked) return;
    const current = getCurrent(root.kgcPowerConfigItem);
    if (current.device || current.battery) void persist(null);
  });
  root.addEventListener("click", event => {
    if (!event.target.closest("[data-save-power-config]")) return;
    event.stopPropagation();
    event.preventDefault();
    try { void persist(readProfile(root, getCurrent(root.kgcPowerConfigItem))); } catch (error) { ui.notifications.warn(error.message); }
  });
  root.addEventListener("keydown", event => {
    if (event.key !== "Enter" || !event.target.matches("input, select")) return;
    event.preventDefault();
    event.stopPropagation();
    if (root.querySelector('[name="enabled"]').checked) root.querySelector("[data-save-power-config]")?.click();
  });
}
