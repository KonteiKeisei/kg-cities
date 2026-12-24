// The Devices tab on the side of a Tidy character sheet: a handle with a light and a count, and a panel
// that slides out beside the sheet. It is held to the sheet's edge, and each user keeps their own spot.

const ID = "kg-cities";
const SPOT = "deviceTab";
const HANDLE = 34;
const PANEL = 246;
const HEADER = 40;
const START = { left: false, top: 0, locked: true };

const sides = new Set();
let spot = { ...START };

// Which edge the tab takes, and how far it must slide over the sheet to stay on screen. `room` is the
// free space on each side of the sheet, in pixels.
export function fit(left, room, open) {
  const order = left ? ["left", "right"] : ["right", "left"];
  const edge = [HANDLE + PANEL, HANDLE].map(size => order.find(side => room[side] >= size)).find(Boolean) ?? order[0];
  return {
    edge,
    shift: Math.max(0, (open ? HANDLE + PANEL : HANDLE) - room[edge]),
    covers: room[edge] < HANDLE,
  };
}

function placeAll() {
  for (const side of sides) {
    if (side.element.isConnected) side.place();
    else sides.delete(side);
  }
}

const save = () => game.settings.set(ID, SPOT, { ...spot });

export function registerDeviceTab() {
  const read = value => { spot = { ...START, ...value }; };
  game.settings.register(ID, SPOT, {
    scope: "user", config: false, type: Object, default: START,
    onChange: value => { read(value); placeAll(); },
  });
  Hooks.once("ready", () => read(game.settings.get(ID, SPOT)));
}

export function sideOf(sheet) {
  return [...sides].find(side => side.element.parentElement === sheet) ?? null;
}

export function createSide(app, sheet) {
  const element = document.createElement("aside");
  element.className = "kgc-gear-side";
  element.setAttribute("aria-label", "Devices");
  element.innerHTML = '<div class="kgc-gear-panel"><div class="kgc-gear-list"></div></div>' +
    '<div class="kgc-gear-hold"><button type="button" class="kgc-gear-handle">' +
    '<span class="kgc-power-light" aria-hidden="true"></span><i class="fa-solid fa-battery-half" aria-hidden="true"></i>' +
    '<span class="kgc-gear-count"></span><i class="fa-solid fa-chevron-right kgc-gear-chevron" aria-hidden="true"></i></button>' +
    '<button type="button" class="kgc-gear-lock"><i aria-hidden="true"></i></button></div>';
  sheet.append(element);

  const find = name => element.querySelector(".kgc-gear-" + name);
  const panel = find("panel"), list = find("list"), hold = find("hold"), handle = find("handle"), lock = find("lock");
  const isOpen = () => element.classList.contains("is-open");

  function place() {
    if (!element.isConnected || !sheet.clientHeight) return;
    const box = sheet.getBoundingClientRect();
    const width = sheet.ownerDocument.defaultView.innerWidth;
    const { edge, shift, covers } = fit(spot.left, { left: box.left, right: width - box.right }, isOpen());
    const height = sheet.clientHeight;
    // Over the sheet, it stays below the window's own buttons.
    const top = Math.max(covers ? HEADER : 0, Math.min(spot.top, height - hold.offsetHeight));
    element.classList.toggle("is-left", edge === "left");
    element.classList.toggle("is-unlocked", !spot.locked);
    element.style.top = top + "px";
    element.style.setProperty("--kgc-shift", (edge === "left" ? shift : -shift) + "px");
    element.style.setProperty("--kgc-sheet", getComputedStyle(sheet).backgroundColor);
    panel.style.minHeight = hold.offsetHeight + "px";
    panel.style.maxHeight = height + "px";
    // Low on the sheet, the panel grows upward so it stays level with the sheet.
    panel.style.marginTop = Math.min(0, height - top - panel.offsetHeight) + "px";
    lock.firstElementChild.className = "fa-solid " + (spot.locked ? "fa-lock" : "fa-lock-open");
    lock.title = spot.locked ? "Locked in place. Click to move the tab." : "Unlocked: drag the tab. Click to lock it here.";
    lock.setAttribute("aria-label", spot.locked ? "Unlock the Devices tab to move it" : "Lock the Devices tab here");
  }

  function update() {
    const count = list.querySelectorAll(".kgc-gear-row").length;
    const on = list.querySelectorAll(".kgc-power-light.is-on").length;
    const summary = count + (count === 1 ? " device, " : " devices, ") + on + " on";
    handle.querySelector(".kgc-power-light").classList.toggle("is-on", on > 0);
    find("count").textContent = count;
    handle.title = summary;
    handle.setAttribute("aria-expanded", isOpen());
    handle.setAttribute("aria-label", (isOpen() ? "Hide " : "Show ") + summary);
    place();
  }

  let drag = null, dragged = false;
  handle.addEventListener("pointerdown", event => {
    dragged = false;
    if (event.button || spot.locked) return;
    drag = { x: event.clientX, y: event.clientY, top: element.offsetTop };
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener("pointermove", event => {
    if (!drag || (!dragged && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5)) return;
    dragged = true;
    element.classList.add("is-dragging");
    const box = sheet.getBoundingClientRect();
    spot.top = Math.round(Math.max(0, Math.min(drag.top + event.clientY - drag.y, sheet.clientHeight - hold.offsetHeight)));
    spot.left = event.clientX < box.left + box.width / 2;
    placeAll();
  });
  const drop = () => {
    if (drag && dragged) void save();
    drag = null;
    element.classList.remove("is-dragging");
  };
  handle.addEventListener("pointerup", drop);
  handle.addEventListener("pointercancel", drop);
  handle.addEventListener("click", event => {
    event.preventDefault();
    if (dragged) {
      dragged = false;
      return;
    }
    element.classList.toggle("is-open");
    update();
  });
  handle.addEventListener("keydown", event => {
    if (spot.locked) return;
    if (event.key === "ArrowUp") spot.top = Math.max(0, element.offsetTop - 20);
    else if (event.key === "ArrowDown") spot.top = Math.min(sheet.clientHeight - hold.offsetHeight, element.offsetTop + 20);
    else if (event.key === "ArrowLeft") spot.left = true;
    else if (event.key === "ArrowRight") spot.left = false;
    else return;
    event.preventDefault();
    event.stopPropagation();
    placeAll();
    void save();
  });
  lock.addEventListener("click", event => {
    event.preventDefault();
    spot.locked = !spot.locked;
    placeAll();
    void save();
  });

  const side = { element, list, place, update, remove() {
    app.removeEventListener("position", place);
    sides.delete(side);
    element.remove();
  } };
  app.addEventListener("position", place);
  sides.add(side);
  return side;
}
