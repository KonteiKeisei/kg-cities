import { keepOnSwap, mountPowerConfig } from "./power-config.mjs";
import { createSide, registerDeviceTab, sideOf } from "./device-tab.mjs";

const ID = "kg-cities";
const CHANNEL = "module.kg-cities";
const ENABLED = "batteryPower";
const OWNER = () => CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;

// The beams are the ones these flashlights already had as ATL presets, or in their descriptions.
const beam = { alpha: 0.3, attenuation: 0.9, animation: { type: "torch", speed: 1, intensity: 3 } };
const flashlight = light => ({ cell: "D", count: 2, hours: 6, mode: "continuous", utility: true, light });

const deviceProfiles = {
  "Flashlight": flashlight({ bright: 30, dim: 60, angle: 30, color: "#f0fd8b", ...beam }),
  "Fulton MX-991/U Flashlight": flashlight({ bright: 30, dim: 30, angle: 55, color: "#fd8b91", ...beam }),
  "Plastic Flashlight": flashlight({ bright: 15, dim: 45, angle: 360, color: "#f0fd8b", ...beam }),
  "Realistic TRC-217 walkie-talkie, 40 channels": { cell: "AA", count: 8, hours: 24, comm: "short" },
  "Realistic PRO-31 hand-held scanner": { cell: "AA", count: 6, hours: 24 },
  "Realistic TRC-500 headset walkie-talkie": { cell: "9V", count: 1, hours: 24, comm: "short" },
  "Tandy 102 portable computer": { cell: "AA", count: 4, hours: 20 },
  "Realistic TRC-218 walkie-talkie, 3 channels": { cell: "AA", count: 8, hours: 24, comm: "short" },
  // Plugs into a car's lighter: a switch, and no batteries.
  "Realistic TRC-412 road emergency CB": { cell: null, count: 0, hours: 1, comm: "short" },
  "Wireless FM tie-clip mike": { cell: "9V", count: 1, hours: 24 },
  "Realistic SCP-20 personal stereo cassette player": { cell: "AA", count: 2, hours: 24 },
  "Pocketvision color LCD TV": { cell: "AA", count: 5, hours: 3 },
  "Realistic DX-360 shortwave receiver": { cell: "AA", count: 4, hours: 24 },
  "Realistic SCR-19 AM/FM cassette boombox": { cell: "D", count: 6, hours: 24 },
  "\"D\" cell searchlight": { cell: "D", count: 3, hours: 3, light: { bright: 60, dim: 100, angle: 80, color: null } },
};

// Every pager, whatever its name: a year switched on.
const PAGER = { cell: "9V", count: 1, hours: 8760, comm: "long" };

const batteryProfiles = {
  "Alkaline AA batteries, 4 pack": { cell: "AA", count: 4 },
  "Duracell AA Batteries": { cell: "AA", count: 4, uses: true },
  "Alkaline 9-volt battery": { cell: "9V", count: 1 },
  "Alkaline D batteries, 2 pack": { cell: "D", count: 2 },
};

const lookup = (profiles, name) => Object.hasOwn(profiles, name) ? profiles[name] : undefined;

// A known device with a utility activity (a flashlight's Flick Switch) is switched by that activity.
function catalogDevice(item) {
  const profile = lookup(deviceProfiles, item.name) ?? (item.getFlag(ID, "pager") ? PAGER : undefined);
  if (!profile?.utility) return profile;
  const activity = [...(item.system.activities ?? [])].find(entry => entry.type === "utility");
  return { ...profile, activity: activity?.id ?? null };
}

export const device = item => item && !item.getFlag(ID, "powerDisabled") &&
  (item.getFlag(ID, "powerProfile") ?? (!item.getFlag(ID, "batteryProfile") && catalogDevice(item)));
const battery = item => item && !item.getFlag(ID, "powerDisabled") &&
  (item.getFlag(ID, "batteryProfile") ?? (!item.getFlag(ID, "powerProfile") && lookup(batteryProfiles, item.name)));
// "short" (a radio), "long" (a pager) or null. Settings saved before there was a choice go by the known devices.
export function commOf(item) {
  const profile = device(item);
  if (!profile || profile.mode === "use") return null;
  return profile.comm !== undefined ? profile.comm : catalogDevice(item)?.comm ?? null;
}
const quantity = item => item.system.quantity ?? 1;
export const enabled = () => game.system.id === "dnd5e" && game.settings.get(ID, ENABLED);
const esc = value => foundry.utils.escapeHTML(String(value));
const worldTime = () => game.time.worldTime;

export function batteryState(item, now = worldTime()) {
  const profile = device(item);
  if (!profile) return { cells: [], charge: 0, on: false };
  const saved = item.getFlag(ID, "powerState") ?? {};
  if (!profile.cell) return { cells: [], charge: 1, on: saved.started != null };
  const drain = saved.started == null ? 0 : Math.max(0, now - saved.started) / (profile.hours * 3600);
  const cells = (saved.cells ?? []).map(charge => Math.max(0, charge - drain));
  const charge = cells.length === profile.count ? Math.min(...cells) : 0;
  return { cells, charge, on: charge > 0 && saved.started != null };
}

// A pack's uses are its cells, whether the GM set it up or it is a known pack that came with uses.
const tracksUses = (item, profile) => !!profile.uses || Number(item.system.uses?.max) === profile.count;

export function stock(item) {
  const profile = battery(item);
  const state = item.getFlag(ID, "batteryStock");
  const available = quantity(item);
  if (!profile || available < 1) return [];
  const spent = tracksUses(item, profile) ? item.system.uses?.spent ?? 0 : 0;
  const left = Math.max(0, profile.count - spent);
  return state ? state.cells.slice(0, left) : Array.from({ length: left }, () => 1);
}

async function updateItems(actor, updates) {
  const changed = await actor.updateEmbeddedDocuments("Item", updates);
  if (changed.length !== updates.length) throw Error("Foundry did not save every inventory change. Check the inventory before retrying.");
}

async function createAndUpdate(actor, source, updates) {
  const [created] = await actor.createEmbeddedDocuments("Item", [source]);
  if (!created) throw Error("Foundry did not create the inventory item.");
  try {
    await updateItems(actor, updates);
  } catch (error) {
    // A create and an update are separate Foundry operations. Compensate only
    // when the original records still have their prior state.
    if (updates.every(update => {
      const item = actor.items.get(update._id);
      return Object.entries(update).filter(([key]) => key !== "_id")
        .every(([key, value]) => JSON.stringify(foundry.utils.getProperty(item?._source, key)) !== JSON.stringify(value));
    })) await created.delete();
    throw error;
  }
  return created.id;
}

const lightActors = new Set();
const lightItemId = effect => effect.getFlag(ID, "poweredLight");
const poweredEffects = actor => actor.effects.filter(effect => lightItemId(effect));

async function removeLight(actor, itemId) {
  const effects = poweredEffects(actor).filter(effect => lightItemId(effect) === itemId);
  if (effects.length) await actor.deleteEmbeddedDocuments("ActiveEffect", effects.map(effect => effect.id));
  if (!poweredEffects(actor).length) lightActors.delete(actor.id);
}

// What the linked activity would put on its user (goggles' night vision): the device does it instead, since
// switching takes the activity's place. A light set in Power Config wins over one in the effect.
export function activityEffects(item, profile) {
  if (!profile.activity) return [];
  const activity = [...(item.system.activities ?? [])].find(entry => entry.id === profile.activity);
  const effects = [];
  for (const { _id } of activity?._source?.effects ?? activity?.effects ?? []) {
    const data = item.effects?.get(_id)?.toObject();
    if (!data) continue;
    const changes = (data.system?.changes ?? []).filter(change => !profile.light || !/^(ATL\.preset|(ATL|token)\.light(\..*)?)$/.test(change.key));
    if (!changes.length && !data.statuses?.length) continue;
    delete data._id;
    effects.push({ ...data, disabled: false, system: { ...data.system, changes } });
  }
  return effects;
}

async function startLight(actor, item, profile, state, now) {
  const effects = activityEffects(item, profile);
  if (profile.light) effects.push({
    name: item.name + " light",
    img: item.img,
    system: { changes: [{ key: "token.light", type: "override", value: JSON.stringify(profile.light) }] },
  });
  if (!effects.length) return;
  await removeLight(actor, item.id);
  const lasts = profile.cell && { value: Math.max(1, Math.ceil(state.charge * profile.hours * 3600)), units: "seconds" };
  const created = await actor.createEmbeddedDocuments("ActiveEffect", effects.map(effect => ({
    ...effect,
    origin: item.uuid,
    transfer: false,
    start: { time: Math.floor(now) },
    duration: lasts || {},
    flags: { ...effect.flags, [ID]: { ...effect.flags?.[ID], poweredLight: item.id } },
  })));
  if (created.length !== effects.length) {
    await removeLight(actor, item.id);
    throw Error("Foundry could not switch on the device's effects.");
  }
  lightActors.add(actor.id);
}

function expireLights() {
  if (!game.users.activeGM?.isSelf) return;
  for (const actorId of lightActors) {
    const actor = game.actors.get(actorId);
    if (!actor) {
      lightActors.delete(actorId);
      continue;
    }
    for (const effect of poweredEffects(actor)) {
      const id = lightItemId(effect);
      const item = actor.items.get(id);
      if (!item || quantity(item) < 1 || !batteryState(item).on) {
        void inActorQueue(actorId, async () => {
          const live = actor.items.get(id);
          if (live && quantity(live) > 0 && batteryState(live).on) return;
          await removeLight(actor, id);
          if (!live || live.getFlag(ID, "powerState")?.started == null) return;
          const { cells } = batteryState(live);
          await updateItems(actor, [{ _id: id, ["flags." + ID + ".powerState"]: { cells, started: null } }]);
        }).catch(error => console.error(ID + " | powered light", error));
      }
    }
    if (!poweredEffects(actor).length) lightActors.delete(actorId);
  }
}

function usable(item, state = batteryState(item)) {
  const profile = device(item);
  if (!profile) return false;
  const cost = profile.mode === "use" ? profile.useMinutes / (profile.hours * 60) : 0;
  return state.charge > 0 && state.charge >= cost - 1e-9;
}

export async function operate(actor, id, operation, sourceId) {
  const item = actor.items.get(id);
  const profile = device(item);
  if (!profile || quantity(item) < 1) throw Error("The powered item is no longer in this inventory.");
  const state = batteryState(item);
  const update = (cells, started = null) => ({ _id: id, ["flags." + ID + ".powerState"]: { cells, started } });

  if (operation === "split") {
    if (quantity(item) < 2 || state.cells.length) throw Error("This item cannot be split.");
    const data = item.toObject();
    delete data._id;
    data.system.quantity = 1;
    return createAndUpdate(actor, data, [{ _id: id, "system.quantity": quantity(item) - 1 }]);
  }
  if (quantity(item) !== 1) throw Error("Separate one device from the stack first.");

  if (operation === "spend") {
    if (profile.mode !== "use" || !usable(item, state)) throw Error("No power for this use.");
    const cost = profile.useMinutes / (profile.hours * 60);
    return updateItems(actor, [update(state.cells.map(charge => Math.max(0, charge - cost)))]);
  }

  if (operation === "on" || operation === "off") {
    if (profile.mode === "use") throw Error("This device uses charge per action.");
    if (operation === "on" && !state.charge) throw Error("No power. Install a full set of usable batteries.");
    const now = worldTime();
    if (operation === "on") {
      if (state.on) return;
      await startLight(actor, item, profile, state, now);
      try { await updateItems(actor, [update(state.cells, now)]); }
      catch (error) { await removeLight(actor, id); throw error; }
    } else {
      await removeLight(actor, id);
      if (item.getFlag(ID, "powerState")?.started != null) await updateItems(actor, [update(state.cells)]);
    }
    return;
  }

  if (!profile.cell) throw Error("This device takes no batteries.");
  if (operation === "install") {
    const source = actor.items.get(sourceId);
    const sourceProfile = battery(source);
    if (!sourceProfile || sourceProfile.cell !== profile.cell) throw Error("This device takes " + profile.cell + " batteries.");
    if (state.on) throw Error("Turn the device off before handling its batteries.");
    const cells = stock(source);
    const count = Math.min(profile.count - state.cells.length, cells.length);
    if (count <= 0) throw Error("No batteries can be added. Check the bay and inventory.");
    const left = cells.slice(count);
    const sourceUpdate = { _id: source.id, ["flags." + ID + ".batteryStock"]: left.length ? { cells: left } : null };
    if (!left.length) sourceUpdate["system.quantity"] = quantity(source) - 1;
    // The last pack of the stack, now empty, is removed. Otherwise the next pack is a full one.
    const finished = !left.length && quantity(source) <= 1;
    if (tracksUses(source, sourceProfile)) {
      sourceUpdate["system.uses.spent"] = left.length || finished ? sourceProfile.count - left.length : 0;
    }
    await updateItems(actor, [sourceUpdate, update([...state.cells, ...cells.slice(0, count)])]);
    if (finished) await actor.deleteEmbeddedDocuments("Item", [source.id]);
    return;
  }

  if (operation === "eject") {
    if (!state.cells.length) throw Error("The battery bay is empty.");
    const count = state.cells.length;
    await createAndUpdate(actor, {
      name: count + " loose " + profile.cell + (count === 1 ? " battery" : " batteries"),
      type: "consumable",
      img: "icons/svg/item-bag.svg",
      system: { quantity: 1, type: { value: "trinket" }, uses: { max: String(count), spent: 0, autoDestroy: false } },
      flags: { [ID]: { batteryProfile: { cell: profile.cell, count, uses: true }, batteryStock: { cells: state.cells } } },
    }, [update([])]);
    await removeLight(actor, id);
    return;
  }
  throw Error("Unknown power action.");
}

const queues = new Map();
const requests = new Map();

function inActorQueue(actorId, task) {
  const previous = queues.get(actorId) ?? Promise.resolve();
  const pending = previous.catch(() => {}).then(task);
  queues.set(actorId, pending);
  return pending.finally(() => {
    if (queues.get(actorId) === pending) queues.delete(actorId);
  });
}

function execute(message) {
  return inActorQueue(message.actor, async () => {
    if (!enabled()) throw Error("Battery power is disabled.");
    const actor = game.actors.get(message.actor);
    const user = game.users.get(message.user);
    if (!actor || !user || !actor.testUserPermission(user, OWNER())) throw Error("You do not own this actor.");
    return operate(actor, message.item, message.operation, message.source);
  });
}

function request(item, operation, source = null) {
  const actor = item.parent;
  if (!actor?.isOwner || actor.isToken || !game.users.activeGM) throw Error("An active GM and an owned world actor are required.");
  const message = { action: "battery-power", id: foundry.utils.randomID(), user: game.user.id,
    actor: actor.id, item: item.id, operation, source };
  if (game.users.activeGM.isSelf) return execute(message);
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      requests.delete(message.id);
      reject(Error("The GM did not confirm the change. Check inventory before retrying."));
    }, 12000);
    requests.set(message.id, { resolve, reject, timeout });
    actor.update({ ["flags." + ID + ".powerRequests." + message.id]: {
      item: message.item, operation: message.operation, source: message.source,
    } }).catch(error => {
      requests.delete(message.id);
      clearTimeout(timeout);
      reject(error);
    });
  });
}

function listen() {
  game.socket.on(CHANNEL, message => {
    if (message?.action !== "battery-power" || !message.reply || message.user !== game.user.id) return;
    const pending = requests.get(message.id);
    if (!pending) return;
    requests.delete(message.id);
    clearTimeout(pending.timeout);
    if (message.error) pending.reject(Error(message.error));
    else pending.resolve(message.result);
  });

  // Actor updates go through Foundry's document permissions. Use the user ID
  // supplied by the update hook, rather than an identity claimed over a socket.
  Hooks.on("updateActor", (actor, changes, _options, user) => {
    if (!game.users.activeGM?.isSelf || !enabled()) return;
    const incoming = changes.flags?.[ID]?.powerRequests;
    if (!incoming) return;
    for (const [id, payload] of Object.entries(incoming)) {
      if (!/^[A-Za-z0-9]{16}$/.test(id) || !payload) continue;
      const reply = { action: "battery-power", id, user, reply: true };
      execute({ actor: actor.id, user, item: payload.item, operation: payload.operation, source: payload.source })
        .then(result => { reply.result = result; }, error => { reply.error = error.message; })
        .finally(() => {
          game.socket.emit(CHANNEL, reply);
          actor.update({ ["flags." + ID + ".powerRequests.-=" + id]: null }).catch(console.error);
        });
    }
  });
}

const roots = new Map();
const owned = actor => !!actor?.isOwner && !actor.isToken;
const devicesOn = actor => [...actor.items].filter(item => device(item) && quantity(item) > 0);
const block = '<div class="kgc-power"></div>';
const indicator = state => '<span class="kgc-power-light' + (state.on ? ' is-on' : '') + '" aria-hidden="true"></span>';

// A nearly flat battery reads 1%, not 0%, while it still works.
export const percentOf = charge => charge > 0 ? Math.max(1, Math.floor(charge * 100 + 1e-9)) : 0;

// A pager's year reads in days.
export function durationText(minutes) {
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return hours + " h " + minutes % 60 + " min";
  const days = Math.floor(hours / 24);
  return days + " d" + (days < 14 && hours % 24 ? " " + hours % 24 + " h" : "");
}

export function statusText(state, ready, plugged = false) {
  if (plugged) return state.on ? "On" : "Off";
  if (!state.charge) return "No power";
  return (state.on ? "On" : ready ? "Off" : "Low") + " · " + percentOf(state.charge) + "%";
}

function itemHtml(item) {
  const profile = device(item);
  const state = batteryState(item);
  const percent = percentOf(state.charge);
  const minutes = Math.ceil(state.charge * profile.hours * 60);
  const ready = usable(item, state);
  const label = state.on ? "On" : ready ? "Off" : "No power";
  const action = profile.mode === "use" ? "spend" : state.on ? "off" : "on";
  const verb = profile.mode === "use" ? "Use " : state.on ? "Deactivate " : "Activate ";
  if (quantity(item) > 1) {
    return '<p>This stack has ' + quantity(item) + ' devices.</p><button type="button" data-action-power="split">Separate one device</button>';
  }
  if (!profile.cell) {
    return '<div class="kgc-power-bay"><strong>No batteries needed</strong><span>' + indicator(state) + esc(label) + '</span></div>' +
      '<div class="kgc-power-actions"><button type="button" data-action-power="' + action + '">' + verb + esc(item.name) + '</button></div>';
  }
  const sources = [...item.parent.items].filter(source => battery(source)?.cell === profile.cell && stock(source).length);
  return '<div class="kgc-power-bay" data-power-drop><strong>' + profile.cell + ' battery bay</strong>' +
    '<span>' + indicator(state) + esc(label) + ' · ' + state.cells.length + ' / ' + profile.count + ' cells installed</span>' +
    '<meter min="0" max="100" value="' + percent + '" aria-label="Battery charge"></meter>' +
    '<span>' + percent + '% · ' + durationText(minutes) + ' left</span>' +
    '<span>Drop matching batteries here or choose from inventory.</span></div>' +
    '<div class="kgc-power-actions"><button type="button" data-action-power="' + action + '"' + (ready ? '' : ' disabled') + '>' +
    verb + esc(item.name) + '</button>' +
    '<button type="button" data-action-power="eject"' + (state.cells.length ? '' : ' disabled') + '>Eject batteries</button></div>' +
    (sources.length ? '<label>Battery pack <select data-power-stock>' + sources.map(source =>
      '<option value="' + esc(source.id) + '">' + esc(source.name) + ' (' + stock(source).length + ' cells available in current pack)</option>').join('') +
      '</select></label><button type="button" data-action-power="install"' +
      (state.on || state.cells.length >= profile.count ? ' disabled' : '') + '>Install batteries</button>' : '');
}

function leftText(profile, state) {
  const minutes = Math.ceil(state.charge * profile.hours * 60);
  if (profile.mode !== "use") return durationText(minutes).replace("min", "m") + " left";
  const uses = Math.floor(state.charge * profile.hours * 60 / profile.useMinutes + 1e-9);
  return uses + (uses === 1 ? " use left" : " uses left");
}

function actorHtml(actor) {
  return devicesOn(actor).map(item => {
    const profile = device(item);
    const state = batteryState(item);
    const stacked = quantity(item) > 1;
    const ready = usable(item, state);
    const action = stacked || !ready ? "open" : profile.mode === "use" ? "spend" : state.on ? "off" : "on";
    const status = stacked ? quantity(item) + " in stack" : statusText(state, ready, !profile.cell);
    const label = { open: "Set up ", spend: "Use ", on: "Activate ", off: "Deactivate " }[action] + item.name;
    const short = item.getFlag(ID, "powerProfile")?.label ?? item.name.replace(/^Realistic /, "").split(",")[0];
    const id = '" data-power-item="' + esc(item.id) + '"';
    return '<div class="kgc-gear-row"><button type="button" class="kgc-gear" data-action-power="' + action + id +
      ' aria-label="' + esc(label + ", " + status) + '" title="' + esc(label) + '">' + indicator(state) +
      '<span class="kgc-gear-name">' + esc(short) + '</span><span class="kgc-gear-status">' + esc(status) + '</span>' +
      (stacked || !state.charge || !profile.cell ? "" : '<span class="kgc-gear-left">' + leftText(profile, state) + '</span>' +
        '<span class="kgc-gear-bar"><i style="width:' + percentOf(state.charge) + '%"></i></span>') + '</button>' +
      '<button type="button" class="kgc-gear-open" data-action-power="open' + id + ' aria-label="' + esc("Open " + item.name) +
      '" title="' + (profile.cell ? "Open item: batteries" : "Open item") + '"><i class="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i></button></div>';
  }).join("");
}

function mountSide(app, sheet) {
  const actor = app.actor ?? app.document;
  if (!owned(actor) || actor.type !== "character" || !enabled()) return;
  if (!sheet?.matches(".tidy5e-sheet.quadrone")) return;
  let side = sideOf(sheet);
  if (!devicesOn(actor).length) {
    if (side) roots.delete(side.list);
    side?.remove();
    return;
  }
  side ??= createSide(app, sheet);
  side.list.kgcPowerDrawn = side.update;
  mount(side.list, actor);
  side.update();
}

export function bindActivity() {
  const linked = activity => {
    const source = activity.item;
    const item = source?.parent?.items.get(source.id) ?? source;
    const profile = device(item);
    return profile?.activity && profile.activity === activity.id ? { item, profile } : null;
  };
  const warn = error => ui.notifications.warn(error.message);

  Hooks.on("dnd5e.preUseActivity", activity => {
    const { item, profile } = linked(activity) ?? {};
    if (!item) return;
    const state = batteryState(item);
    const problem = quantity(item) !== 1 ? "Separate one device from the stack first."
      : !usable(item, state) ? "No power for this use."
      : !game.users.activeGM ? "An active GM is required to use battery power." : null;
    if (problem) {
      ui.notifications.warn(problem);
      return false;
    }
    // A per-use device is used as normal, with its own costs. The battery pays once that is done.
    if (profile.mode === "use") return;
    void (async () => request(item, state.on ? "off" : "on"))().catch(warn);
    return false;
  });

  Hooks.on("dnd5e.postUseActivity", activity => {
    const { item, profile } = linked(activity) ?? {};
    if (profile?.mode === "use") void (async () => request(item, "spend"))().catch(warn);
  });
}

function draw(root, document) {
  if (!enabled()) return;
  const select = root.querySelector("[data-power-stock]");
  const existing = select?.value;
  const markup = document.documentName === "Item" ? (device(document) ? itemHtml(document) : "") : actorHtml(document);
  if (root.kgcPowerMarkup === markup) return;
  root.kgcPowerMarkup = markup;
  // A keyboard user keeps their place when the charge ticks down.
  const focused = root.contains(globalThis.document.activeElement) ? globalThis.document.activeElement : null;
  const again = focused?.dataset.powerItem && [...focused.classList].map(name => "." + name).join("") +
    '[data-power-item="' + focused.dataset.powerItem + '"]';
  root.innerHTML = markup;
  if (again) root.querySelector(again)?.focus();
  root.kgcPowerDrawn?.();
  const replacement = root.querySelector("[data-power-stock]");
  if (replacement && [...replacement.options].some(option => option.value === existing)) replacement.value = existing;
}

function refresh(actorId = null, { clock = false } = {}) {
  for (const [root, document] of roots) {
    if (!root.isConnected) roots.delete(root);
    else if (!root.kgcPowerBusy && (!clock || (root.querySelector(".is-on") && (document.documentName === "Actor" || root.getClientRects().length))) &&
        (!actorId || (document.parent ?? document).id === actorId)) {
      const live = document.documentName === "Item" ? document.parent?.items.get(document.id) : document;
      if (live) draw(root, live);
      else roots.delete(root);
    }
  }
}

async function openItem(item) {
  await item.sheet.render({ force: true });
  item.sheet.element.querySelector('[data-tab-id="kgc-power-item"]')?.click();
}

function mount(root, document) {
  if (!root || !document) return;
  roots.set(root, document);
  draw(root, document);
  if (root.kgcPowerBound) return;
  root.kgcPowerBound = true;

  async function perform(item, operation, source) {
    if (root.kgcPowerBusy || !item) return;
    root.kgcPowerBusy = true;
    try {
      if (operation === "open") await openItem(item);
      else if (operation === "spend" && device(item)?.activity && item.system.activities.get(device(item).activity)) {
        await item.system.activities.get(device(item).activity).use();
      } else {
        const result = await request(item, operation, source);
        if (operation === "split" && result) await openItem(item.parent.items.get(result));
      }
    } catch (error) { ui.notifications.warn(error.message); }
    finally {
      root.kgcPowerBusy = false;
      refresh((item.parent ?? item).id);
    }
  }

  root.addEventListener("click", event => {
    const button = event.target.closest("[data-action-power]");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    const current = roots.get(root);
    const item = current.documentName === "Actor" ? current.items.get(button.dataset.powerItem) : current;
    void perform(item, button.dataset.actionPower, root.querySelector("[data-power-stock]")?.value);
  });
  root.addEventListener("dragover", event => {
    if (event.target.closest("[data-power-drop]")) event.preventDefault();
  });
  root.addEventListener("drop", async event => {
    if (!event.target.closest("[data-power-drop]")) return;
    event.preventDefault();
    event.stopPropagation();
    const item = roots.get(root);
    try {
      const editor = foundry.applications.ux.TextEditor.implementation ?? globalThis.TextEditor;
      const data = editor.getDragEventData(event);
      const source = data.type === "Item" && data.uuid ? await fromUuid(data.uuid) : null;
      if (!source || source.parent?.uuid !== item.parent?.uuid) throw Error("Drop a battery item from this actor's inventory.");
      await perform(item, "install", source.id);
    } catch (error) { ui.notifications.warn(error.message); }
  });
}

export function registerPower() {
  Hooks.once("init", () => {
    game.settings.register(ID, ENABLED, {
      scope: "world", config: true, type: Boolean, default: true, requiresReload: true,
      name: "Battery power", hint: "Track batteries and passive device power on Tidy 5e sheets.",
    });
    registerDeviceTab();
  });
  Hooks.on("preUpdateItem", keepOnSwap);
  Hooks.once("ready", () => {
    if (!enabled()) return;
    listen();
    bindActivity();
    for (const actor of game.actors) if (poweredEffects(actor).length) lightActors.add(actor.id);
    expireLights();
    Hooks.on("updateWorldTime", () => {
      refresh(null, { clock: true });
      expireLights();
    });
    Hooks.on("userConnected", () => expireLights());
    Hooks.on("createActiveEffect", effect => {
      if (effect.parent?.documentName === "Actor" && lightItemId(effect)) lightActors.add(effect.parent.id);
    });
    Hooks.on("renderApplicationV2", app => {
      if (app.document?.documentName === "Actor" && app.element instanceof HTMLElement) mountSide(app, app.element);
    });
    Hooks.on("closeApplicationV2", () => {
      for (const root of roots.keys()) if (!root.isConnected) roots.delete(root);
    });
    for (const event of ["updateItem", "createItem", "deleteItem"]) {
      Hooks.on(event, item => {
        if (item.parent?.documentName !== "Actor") return;
        if (roots.size) refresh(item.parent.id);
        const sheet = item.parent.sheet;
        if (sheet?.rendered && (device(item) || sideOf(sheet.element))) mountSide(sheet, sheet.element);
        if (event === "deleteItem" && lightActors.has(item.parent.id)) expireLights();
      });
    }
  });
  Hooks.once("tidy5e-sheet.ready", api => {
    const itemOf = context => context?.item ?? context?.document;
    function tab(tabId, iconClass, enabledFor, documentOf) {
      return new api.models.HtmlTab({
        title: "Power", tabId, iconClass, html: block, enabled: enabledFor,
        onRender: params => mount(params.tabContentsElement?.querySelector(".kgc-power") ??
          params.element?.querySelector(".kgc-power"), documentOf(params.app ?? params.data)),
      });
    }
    api.registerItemTab(tab("kgc-power-item", "fa-solid fa-battery-half",
      context => enabled() && owned(itemOf(context)?.parent) && !!device(itemOf(context)), itemOf), { layout: "all" });
    api.registerItemTab(new api.models.HtmlTab({
      title: "Power Config", tabId: "kgc-power-config", iconClass: "fa-solid fa-battery-full",
      html: '<div class="kgc-power-config"></div>',
      enabled: context => enabled() && game.user.isGM && !!itemOf(context)?.isOwner,
      onRender: params => {
        const root = params.tabContentsElement?.querySelector(".kgc-power-config") ??
          params.element?.querySelector(".kgc-power-config");
        mountPowerConfig(root, itemOf(params.app ?? params.data), item => ({
          device: device(item), battery: battery(item), on: batteryState(item).on, comm: commOf(item),
          catalog: !!(catalogDevice(item) || lookup(batteryProfiles, item.name)),
        }));
      },
    }), { layout: "all" });
  });
}
