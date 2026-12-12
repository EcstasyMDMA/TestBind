"use strict";

// Only the packaged front end has this bridge, not the isolated HTML practice viewer.
(() => {
  const trigger = document.getElementById("google-account"), bridge = globalThis.CardsHtml;
  if (!trigger || typeof bridge?.hasGoogleAccount !== "function" || typeof bridge?.openGoogleAccount !== "function" ||
      typeof bridge?.finishGoogleAccountDialog !== "function" || typeof HTMLDialogElement === "undefined" ||
      typeof HTMLDialogElement.prototype.showModal !== "function") return;
  try { if (bridge.hasGoogleAccount() !== true) return; } catch (_) { return; }
  let active = null;
  const element = (tag, cls, text) => {
    const n = document.createElement(tag); if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text; return n;
  };
  const button = (text, cls) => { const b = element("button", cls, text); b.type = "button"; return b; };
  // Display text only. No identity token, persistent web copy, or profile-reading bridge method.
  globalThis.presentTestBindGoogleAccount = (request, state, name, account, error) => {
    if (active || !["signed-in", "signed-out", "error"].includes(state) || typeof request !== "string") return false;
    const {dialog} = themedDialog("Аккаунт Google", "", "google-account-sheet"), header = dialog.querySelector(".theme-modal-heading");
    header.prepend(element("span", "account-kicker", "ПРОФИЛЬ TESTBIND"));
    let note;
    if (state === "signed-in") {
      const identity = element("div", "account-identity"), lines = element("div", "account-lines");
      const main = name && name.toLocaleLowerCase() !== account.toLocaleLowerCase() ? name : account;
      const initial = element("span", "account-initial", Array.from(main.trim())[0]?.toLocaleUpperCase() || "G");
      initial.setAttribute("aria-hidden", "true");
      const appendLine = (text, cls) => { const line = element("bdi", cls, text); line.dir = "auto"; lines.append(line); };
      appendLine(main, "account-line-main"); if (main !== account && account) appendLine(account, "account-line-secondary");
      identity.append(initial, lines); dialog.append(identity); note = "Тесты хранятся на устройстве. Google Drive используется только по твоему запросу.";
    } else if (state === "signed-out") {
      note = "Выбери аккаунт в системном окне Google. Тесты останутся на этом устройстве без синхронизации.";
    } else { note = error || "Не удалось выполнить действие. Попробуй ещё раз."; }
    const description = element("p", "account-note", note);
    description.id = "testbind-google-account-description"; dialog.setAttribute("aria-describedby", description.id); dialog.append(description);
    const actions = element("div", "theme-modal-actions"), dismiss = button("Закрыть", state === "signed-out" ? "" : "primary");
    dismiss.autofocus = true; dismiss.onclick = () => dialog.close();
    const acceptAction = (text, cls) => {
      const b = button(text, cls); b.onclick = e => { if (e.isTrusted && active?.dialog === dialog) dialog.close("accept"); }; return b;
    };
    if (state === "signed-out") actions.append(dismiss, acceptAction("Войти через Google", "primary"));
    else if (state === "signed-in") {
      if(typeof bridge.authorizeDrive==="function"){
        const sync=button("Google Drive");
        sync.onclick=e=>{if(e.isTrusted&&active?.dialog===dialog)dialog.close("drive");};
        actions.append(sync);
      }
      actions.append(acceptAction("Выйти", "theme-danger"), dismiss);
    }
    else actions.append(dismiss);
    dialog.append(actions);
    dialog.addEventListener("close", () => {
      const acknowledged = active?.dialog === dialog;
      if (acknowledged) active = null;
      dialog.remove(); if (trigger.isConnected) trigger.focus({preventScroll:true});
      if (acknowledged) bridge.finishGoogleAccountDialog(request, state !== "error" && dialog.returnValue === "accept");
      if (acknowledged && dialog.returnValue==="drive")globalThis.showTestBindDrive?.();
    }, {once:true});
    active = {request, dialog};
    try { document.body.append(dialog); dialog.showModal(); dismiss.focus({preventScroll:true}); return true; }
    catch (_) { active = null; dialog.remove(); return false; }
  };
  globalThis.dismissTestBindGoogleAccount = request => {
    if (request !== active?.request || !active?.dialog.open) return false;
    active.dialog.close(); return true;
  };
  trigger.onclick = () => { if (!active) bridge.openGoogleAccount(); };
  trigger.hidden = false;
})();
