"use strict";
(() => {
    const menu = document.querySelector(".topbar .menu");
    if (!menu) return;
    const closeOutside = event => {
        if (menu.open && !menu.contains(event.target)) menu.open = false;
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", event => {
        if (menu.open && event.key === "Escape") {
            menu.open = false;
            menu.querySelector("summary").focus();
        }
    });
    menu.addEventListener("click", event => {
        if (event.target.closest("a")) menu.open = false;
    });
    // Keep a failed thumbnail from obscuring a title or showing a broken image icon.
    for (const img of document.querySelectorAll(".video-cover")) {
        if (img.complete && !img.naturalWidth) img.hidden = true;
        else img.addEventListener("error", () => { img.hidden = true; }, {once: true});
    }
})();
