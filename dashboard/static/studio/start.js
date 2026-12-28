"use strict";
(() => {
    const get=id=>document.getElementById(id);
    const form=get("home-lookup"), input=get("home-query");
    const picker=ChannelPicker.mount(form,[input],{
        recorded:()=>[], onEdit:()=>{}, onPick:()=>form.requestSubmit()
    });
    form.onsubmit=event=>{
        event.preventDefault();
        if (!input.value.trim()) {input.focus();return;}
        const choice=picker.values(input)?.[0];
        if (!choice) {picker.find(input);return;}
        picker.close();
        location.assign(form.action+"#lookup="+encodeURIComponent(choice));
    };
    const markets=get("market"), switches=[...document.querySelectorAll("[data-switch]")];
    const shortPage=get("pulse").dataset.feed==="shorts";
    function navigate(id) {
        const next=new URL(location.href);
        next.searchParams.set("market",markets.value);
        if (markets.value.length===2 && id==="shorts") next.searchParams.set("feed","shorts");
        else next.searchParams.delete("feed");
        next.hash=id;
        location.assign(next);
    }
    function showFeed(id) {
        if (!switches.some(b=>b.dataset.switch===id)) return;
        for (const b of switches) {
            const selected=b.dataset.switch===id;
            b.setAttribute("aria-pressed",String(selected));
            get("list-"+b.dataset.switch).hidden=!selected;
            get("bars-"+b.dataset.switch).hidden=!selected;
        }
    }
    for (const b of switches) b.onclick=()=>{
        const id=b.dataset.switch;
        if (markets.value.length===2 && (id==="shorts")!==shortPage) return navigate(id);
        showFeed(id);
        history.replaceState(null,"","#"+id);
    };
    const initial=location.hash.slice(1);
    if (!shortPage && initial==="shorts" && markets.value.length===2 && switches.length) navigate("shorts");
    else showFeed(shortPage?"shorts":initial);
    markets.onchange=()=>{
        if (markets.value.length===2 && get("pulse").classList.contains("viewer-active")) return;
        navigate(switches.find(b=>b.getAttribute("aria-pressed")==="true")?.dataset.switch||(shortPage?"shorts":"videos"));
    };
    for (const menu of document.querySelectorAll(".tune")) {
        const closeOutside=event=>{if (!menu.contains(event.target)) menu.open=false;};
        document.addEventListener("click",closeOutside);
        document.addEventListener("focusin",closeOutside);
        menu.onkeydown=event=>{
            if (event.key==="Escape") {menu.open=false;menu.querySelector("summary").focus();}
        };
    }
})();
