"use strict";
(()=>{
    const get=id=>document.getElementById(id);
    const start=get("present"),stage=get("stage");
    const overview=get("pulse"),channel=get("creator"),compare=get("cx");
    const report=overview || channel || compare;
    if (!start || !report) return;
    const root=document.documentElement;
    const reset=get(overview?"preset":channel?"cr-reset":"cx-reset");
    let active=false,owned=false,position=0;
    function update() {
        const ready=overview?!overview.classList.contains("simple") && get("pboard") && !get("pboard").hidden && !get("ppdf").disabled:
            channel?!get("cr-report").hidden && !get("cr-board").hidden:
            !get("cx-results").hidden && !get("cx-ask").disabled;
        start.hidden=!ready;
        if (!active) return;
        // Keep channel names and the scope visible when the setup form is hidden.
        const title=overview?"YouTube "+overview.dataset.source+" · "+get("pscope").textContent:
            channel?get("cr-name").textContent+" · "+get("cr-caption").textContent:
            Array.from(get("cx-chips").querySelectorAll(".cx-chip span"),n=>n.textContent).join("  /  ");
        get("stage-title").textContent=title;
        get("stage-title").title=title;
    }
    const observer=new MutationObserver(update);
    observer.observe(report,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden","disabled","class"]});
    function leave() {
        if (!active) return;
        active=false;
        root.classList.remove("presenting");
        stage.hidden=true;
        if (owned && document.fullscreenElement===root) document.exitFullscreen().catch(()=>{});
        owned=false;
        window.scrollTo(0,position);
        start.focus({preventScroll:true});
    }
    start.onclick=async()=>{
        position=window.scrollY;
        active=true;
        const toggle=get("ask-toggle");
        if (toggle?.getAttribute("aria-expanded")==="true") toggle.click();
        root.classList.add("presenting");
        stage.hidden=false;
        update();
        window.scrollTo(0,0);
        get("stage-exit").focus({preventScroll:true});
        if (document.fullscreenEnabled && !document.fullscreenElement) {
            try {
                await root.requestFullscreen();
                owned=true;
                if (!active && document.fullscreenElement===root) await document.exitFullscreen();
            } catch { /* The focused layout is also available inside a browser tab. */ }
        }
    };
    get("stage-exit").onclick=leave;
    get("stage-reset").onclick=()=>reset?.click();
    document.addEventListener("fullscreenchange",()=>{
        if (active && !document.fullscreenElement) leave();
    });
    document.addEventListener("keydown",e=>{
        if (active && e.key==="Escape") leave();
    });
    update();
})();
