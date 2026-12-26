"use strict";

// Store only identifiers a user explicitly saves. Every open loads the channel again.
const SavedChannels = (() => {
    const key = "trendpulse.channels.v1";
    const limit = 20;
    function entry(mode, channel) {
        const name = channel?.name;
        if (typeof name !== "string" || !name.trim() || name.length > 300 ||
            channel.studio || channel.manual || channel.daily) return null;
        if (mode === "archive" && !channel.publicChannel) return {mode, name, ref:name};
        if (mode !== "public") return null;
        const id = /^https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})$/.exec(channel.publicChannel?.url)?.[1];
        if (!id) return null;
        const handle = channel.publicChannel.handle;
        return {mode, name, ref:id, handle:typeof handle === "string" && /^@[^\s]{1,64}$/.test(handle) ? handle : ""};
    }
    const same = (a, b) => a.mode === b.mode && a.ref === b.ref;
    function read(raw) {
        const items = [];
        try {
            const data = JSON.parse(raw);
            if (!Array.isArray(data)) return [];
            for (const row of data) {
                if (typeof row?.ref !== "string") continue;
                const clean = entry(row.mode, {
                    name:row.name, publicChannel:row.mode === "public" ?
                        {url:"https://www.youtube.com/channel/" + row.ref, handle:row.handle} : null
                });
                if (clean && same(clean, row) && !items.some(item => same(item, clean))) items.push(clean);
                if (items.length === limit) break;
            }
        } catch { return []; }
        return items;
    }
    function mount(root, open, button = null, message = null) {
        const box = root.querySelector(".saved-channels");
        const list = box.querySelector(".saved-list");
        const notice = box.querySelector(".saved-notice");
        let mode, current;
        const stored = () => read(localStorage.getItem(key));
        function change(item, remove, feedback) {
            try {
                const others = stored().filter(row => !same(item, row));
                if (!remove && others.length >= limit) {
                    feedback.textContent = "You have 20 saved channels. Remove one before saving another.";
                    return;
                }
                if (!remove) others.unshift(item);
                if (others.length) localStorage.setItem(key, JSON.stringify(others));
                else localStorage.removeItem(key);
                refresh();
                feedback.textContent = remove ? "Channel removed." : "Saved on this device.";
            } catch {
                feedback.textContent = "This browser blocked device storage. You can still use channel search.";
            }
        }
        function refresh() {
            let items = [];
            try { items = stored(); } catch { /* A blocked store must not prevent search. */ }
            if (button) {
                const saved = current && items.some(item => same(item, current));
                button.hidden = !current;
                button.setAttribute("aria-pressed", String(!!saved));
                button.textContent = saved ? "★ Saved" : "☆ Save channel";
                button.title = saved ? "Remove from this device" : "Save this channel on this device";
                button.onclick = () => change(current, saved, message);
            }
            const available = items.filter(item => item.mode === mode);
            box.hidden = !available.length;
            list.replaceChildren();
            for (const item of available) {
                const row = document.createElement("div");
                const use = document.createElement("button");
                use.type = "button";
                const name = document.createElement("strong");
                name.textContent = item.name;
                const detail = document.createElement("small");
                detail.textContent = item.mode === "archive" ? "India archive" : item.handle || item.ref;
                use.append(name, detail);
                use.title = item.name + " · " + detail.textContent;
                use.onclick = () => { notice.textContent = ""; open(item); };
                const remove = document.createElement("button");
                remove.type = "button";
                remove.textContent = "×";
                remove.setAttribute("aria-label", "Remove saved channel " + item.name);
                remove.onclick = () => change(item, true, notice);
                row.append(use, remove);
                list.append(row);
            }
        }
        window.addEventListener("storage", event => {
            if (event.key === key || event.key === null) refresh();
        });
        window.addEventListener("pageshow", refresh);
        return (sourceMode, item = null) => {
            current = item;
            mode = sourceMode;
            if (message) message.textContent = "";
            notice.textContent = "";
            refresh();
        };
    }
    return {entry, read, mount};
})();
if (typeof module !== "undefined") module.exports = SavedChannels;
