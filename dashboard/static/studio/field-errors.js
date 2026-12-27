"use strict";

// Keep each message next to the input, including rows added after page load.
const FieldErrors = (() => {
    const notices = new WeakMap();
    let serial = 0;
    function set(field, message = "") {
        let notice = notices.get(field);
        if (!notice && !message) return;
        const descriptions = new Set((field.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean));
        if (message) {
            if (!notice) {
                notice = document.createElement("span");
                notice.id = "field-error-" + (++serial);
                notice.className = "field-error";
                notice.setAttribute("role", "alert");
                field.after(notice);
                notices.set(field, notice);
            }
            if (notice.textContent !== message) notice.textContent = message;
            descriptions.add(notice.id);
            field.setAttribute("aria-invalid", "true");
        } else {
            descriptions.delete(notice.id);
            notice.remove();
            notices.delete(field);
            field.removeAttribute("aria-invalid");
        }
        if (descriptions.size) field.setAttribute("aria-describedby", [...descriptions].join(" "));
        else field.removeAttribute("aria-describedby");
    }
    function show(form, issues, focus = false) {
        let first;
        for (const field of form.elements) {
            const error = issues.get(field);
            if (error && !first) first = field;
            set(field, error);
        }
        if (first && focus) first.focus();
        return !first;
    }
    // Dynamic fields use the same marker as server-rendered labels. Place it
    // before the input, inside its label, so inline errors stay below it.
    function markRequired(field, required, showMark = required) {
        field.setAttribute("aria-required", String(required));
        let mark = field.previousElementSibling;
        if (!mark?.classList.contains("required-mark")) {
            if (!showMark) return;
            mark = document.createElement("span");
            mark.className = "required-mark";
            mark.setAttribute("aria-hidden", "true");
            mark.textContent = "*";
            field.before(mark);
        }
        mark.hidden = !showMark;
    }
    function message(field) {
        if (!field.willValidate) return "";
        const value = field.type === "password" ? field.value : field.value.trim();
        if (field.required && (!value || field.validity.valueMissing)) {
            return field.dataset.missing || ({
                username:"Enter your username.",
                password:"Enter your password.",
                password1:"Enter a password.",
                password2:"Confirm your password.",
                question:"Enter a question.",
                query:"Enter a title, topic or channel.",
                source:"Select a video.",
                role:"Select your role."
            })[field.name] || (field.tagName === "SELECT" ? "Select an option." : "Fill in this field.");
        }
        if (value && field.minLength > 0 && value.length < field.minLength)
            return "Enter at least " + field.minLength + " characters.";
        return field.validationMessage;
    }
    function bind(form) {
        const fields = Array.from(form.elements).filter(el => el.matches("input,select,textarea"));
        // Keep native browser validation as the fallback if this script does not load.
        form.noValidate = true;
        form.addEventListener("submit", event => {
            if (event.submitter?.formNoValidate) return;
            const errors = new Map(fields.map(field => [field, message(field)]));
            if (!show(form, errors, true)) {
                event.preventDefault();
                event.stopImmediatePropagation();
            }
        }, true);
        for (const field of fields) {
            const update = () => {
                if (notices.has(field)) set(field, message(field));
            };
            field.addEventListener("input", update);
            field.addEventListener("change", update);
            field.addEventListener("blur", event => {
                if (event.relatedTarget?.form === form && event.relatedTarget.type !== "submit")
                    set(field, message(field));
            });
        }
        form.addEventListener("reset", () => show(form, new Map()));
    }
    if (typeof document !== "undefined") {
        // Django renders bound errors directly under their inputs on a failed POST.
        for (const field of document.querySelectorAll('main [aria-invalid="true"]')) {
            const error = field.nextElementSibling;
            if (error?.matches(".errorlist, .field-error") && error.id) notices.set(field, error);
        }
        for (const form of document.querySelectorAll("main form")) {
            if (form.querySelector("[required]")) bind(form);
        }
    }
    return {set, show, message, markRequired};
})();
if (typeof module !== "undefined") module.exports = FieldErrors;
