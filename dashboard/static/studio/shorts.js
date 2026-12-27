"use strict";

const ShortPlans=(()=>{
    const stages=["Idea","In progress","Ready","Published"];
    const fields=["title","channel","stage","date","url","notes"];
    const limits=[160,120,20,10,500,1500];
    function videoLink(raw) {
        if (!raw) return true;
        try {
            const u=new URL(raw);
            return u.protocol==="https:" && !u.username && !u.password && !u.port &&
                (u.hostname==="youtu.be" && /^\/[\w-]{11}\/?$/.test(u.pathname) ||
                ["youtube.com","www.youtube.com","m.youtube.com"].includes(u.hostname) &&
                (/^\/shorts\/[\w-]{11}\/?$/.test(u.pathname) ||
                u.pathname==="/watch" && /^[\w-]{11}$/.test(u.searchParams.get("v")||"")));
        } catch {return false;}
    }
    function valid(item) {
        return typeof item?.id==="string" && /^[\w-]{1,64}$/.test(item.id) &&
            fields.every((f,i)=>typeof item[f]==="string" && item[f].length<=limits[i]) &&
            !!item.title.trim() && stages.includes(item.stage) && videoLink(item.url) &&
            (!item.date || /^\d{4}-\d{2}-\d{2}$/.test(item.date));
    }
    function csv(rows) {
        const cell=v=>'"'+(/^\s*[=+\-@]/.test(v)?"'":"")+v.replaceAll('"','""')+'"';
        return "\uFEFFTitle,Channel,Stage,Target date,YouTube URL,Notes\r\n"+
            rows.map(row=>fields.map(f=>cell(row[f])).join(",")).join("\r\n");
    }
    function select(rows,query,filter) {
        const term=query.trim().toLowerCase();
        return rows.filter(row=>(filter==="All" || row.stage===filter) &&
            (row.title+" "+row.channel).toLowerCase().includes(term))
            .sort((a,b)=>Number(a.stage==="Published")-Number(b.stage==="Published") ||
                (a.date||"9999-12-31").localeCompare(b.date||"9999-12-31"));
    }
    return {fields,stages,valid,select,csv,videoLink};
})();
if (typeof module!=="undefined") module.exports=ShortPlans;
else (() => {
    const get=id=>document.getElementById("short-"+id);
    const {fields,stages,valid,select,csv,videoLink}=ShortPlans;
    const key="trendpulse.shorts.v1";
    const node=(tag,text,cls="")=>{const el=document.createElement(tag);el.textContent=text;el.className=cls;return el;};
    const channel=(new URLSearchParams(location.search).get("channel")||"").slice(0,120);
    const dialog=get("editor"),form=get("form"),search=get("search");
    let plans=[],filter="All",editing=null,deleted=null,readable=false;
    const status=text=>{get(dialog.open?"issue":"status").textContent=text;};
    function load() {
        try {
            const list=JSON.parse(localStorage.getItem(key)||"[]");
            if (!Array.isArray(list) || !list.every(valid)) throw new Error();
            plans=list;
            readable=true;
        } catch {
            readable=false;
            status("Saved plans could not be read. Check browser storage before editing.");
        }
    }
    function save(next) {
        if (!readable) {status("Cannot access saved plans. Check browser storage.");return false;}
        if (!next.every(valid)) {status("Check the title, link and date.");return false;}
        try {
            localStorage.setItem(key,JSON.stringify(next));
            plans=next;
            return true;
        } catch {
            status("Could not save. Check available space and browser permissions.");
            return false;
        }
    }
    function edit(plan) {
        form.reset();
        editing=plan?.id;
        get("heading").textContent=plan?"Edit Short":"Add Short";
        get("issue").textContent="";
        for (const f of fields) get(f).value=plan?.[f]??({stage:"Idea",channel}[f]||"");
        dialog.showModal();
    }
    form.onsubmit=event=>{
        event.preventDefault();
        const next={id:editing||crypto.randomUUID()};
        for (const f of fields) next[f]=get(f).value.trim();
        if (!videoLink(next.url)) {
            FieldErrors.set(get("url"),"Use an HTTPS YouTube video or Shorts link.");
            get("url").focus();
            return;
        }
        if (editing && !plans.some(p=>p.id===editing)) {status("This plan was removed in another tab.");return;}
        if (!save(editing?plans.map(p=>p.id===editing?next:p):[next,...plans])) return;
        dialog.close();
        filter="All";search.value="";deleted=null;
        status("Saved on this device.");
        render();
    };
    const today=()=>{
        const now=new Date();
        return new Date(+now-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
    };
    function card(item) {
        const row=node("article","","plan"),info=node("div","","plan-info");
        info.append(node("h3",item.title));
        if (item.channel) info.append(node("span",item.channel));
        if (item.date) {
            const overdue=item.stage!=="Published" && item.date<today();
            const date=new Date(item.date+"T00:00:00").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"});
            info.append(node("span",(overdue?"Overdue · ":"Target · ")+date,overdue?"overdue":""));
        }
        if (item.url) {
            const link=node("a","Watch ↗");link.href=item.url;link.target="_blank";link.rel="noopener noreferrer";info.append(link);
        }
        if (item.notes) {
            const note=node("details","");note.append(node("summary","Notes"),node("p",item.notes));info.append(note);
        }
        const actions=node("div","","short-buttons");
        const stage=node("select","");
        stage.setAttribute("aria-label","Stage for "+item.title);
        for (const option of stages) stage.add(new Option(option,option));
        stage.value=item.stage;
        stage.onchange=()=>{
            if (!save(plans.map(p=>p===item?{...p,stage:stage.value}:p))) {stage.value=item.stage;return;}
            deleted=null;
            status("Moved to "+stage.value+".");render();
        };
        const change=node("button","Edit","quiet"),remove=node("button","Remove","quiet");
        change.onclick=()=>edit(item);
        remove.onclick=()=>{
            if (!save(plans.filter(p=>p!==item))) return;
            deleted=item;status("Short removed.");render();
        };
        actions.append(stage,change,remove);row.append(info,actions);return row;
    }
    function render() {
        const shown=select(plans,search.value,filter);
        get("undo").hidden=!deleted;
        get("empty").hidden=!!plans.length;
        if (!plans.length) search.value="";
        get("export").hidden=!plans.length;
        get("list").replaceChildren(...shown.map(card));
        if (plans.length && !shown.length) get("list").append(node("p","No matching Shorts. Change the stage or search."));
        get("filter").replaceChildren(...["All",...stages].map(name=>{
            const count=plans.filter(p=>name==="All" || p.stage===name).length;
            const button=node("button",name+" "+count,"quiet");
            button.setAttribute("aria-pressed",String(filter===name));
            button.onclick=()=>{filter=name;render();};
            return button;
        }));
    }
    get("add").onclick=get("first").onclick=()=>edit();
    get("cancel").onclick=()=>dialog.close();
    get("undo").onclick=()=>{
        if (!deleted || !save([deleted,...plans])) return;
        deleted=null;status("Restored.");render();
    };
    get("export").onclick=()=>{
        const link=node("a","");
        link.href=URL.createObjectURL(new Blob([csv(plans)],{type:"text/csv;charset=utf-8"}));
        link.download="TrendPulse-Shorts.csv";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
    };
    search.value=channel;
    search.oninput=render;
    window.addEventListener("storage",event=>{
        if (event.key===key || event.key===null) {deleted=null;load();render();}
    });
    load();render();
})();
